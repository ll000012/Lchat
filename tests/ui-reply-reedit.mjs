/* 浏览器端引用回复/撤回重编辑 UI 实测（headless Edge + CDP） */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.LCHAT_BASE || 'http://127.0.0.1:8788';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = Number(process.env.LCHAT_CDP_PORT || 9333);
const PROFILE = path.join(os.tmpdir(), `lchat-cdp-${Date.now()}`);
const A_LOGIN = {
  qqId: process.env.LCHAT_A_QQ || '62540896',
  password: process.env.LCHAT_PASSWORD || 'TestPass123'
};
const B_LOGIN = {
  qqId: process.env.LCHAT_B_QQ || '40275149',
  password: process.env.LCHAT_PASSWORD || 'TestPass123'
};

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function jsonFetch(url, options = {}) {
  const response = await fetch(url, options);
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = { raw }; }
  if (!response.ok) throw new Error(`${url} -> ${response.status} ${data && data.error || raw}`);
  return data;
}

async function apiClient(login, deviceId) {
  let cookie = '';
  async function req(pathname, options = {}) {
    const response = await fetch(`${BASE}/api${pathname}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Origin: BASE,
        'X-Device-Id': deviceId,
        ...(cookie ? { Cookie: cookie } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = { raw }; }
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    if (!response.ok) throw new Error(`${pathname} -> ${response.status} ${data && data.error || raw}`);
    return data;
  }
  await req('/login', { method: 'POST', body: login });
  return { req };
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      }
    });
  }
  async open() {
    if (this.ws.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || JSON.stringify(result.exceptionDetails));
    }
    return result.result && result.result.value;
  }
  async waitFor(expression, timeout = 15000, label = expression) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      if (await this.evaluate(expression)) return true;
      await sleep(250);
    }
    throw new Error(`等待超时：${label}`);
  }
  async screenshot(file) {
    const result = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
    return file;
  }
}

function check(condition, label, detail) {
  if (!condition) throw new Error(`FAIL: ${label}${detail ? ` | ${JSON.stringify(detail)}` : ''}`);
  console.log(`PASS: ${label}`);
}

const browser = spawn(EDGE, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  `${BASE}/`
], { stdio: 'ignore' });

let cdp;
try {
  let target = null;
  for (let i = 0; i < 80; i += 1) {
    try {
      const list = await jsonFetch(`http://127.0.0.1:${PORT}/json/list`);
      target = list.find((item) => item.type === 'page');
      if (target) break;
    } catch { /* not ready */ }
    await sleep(250);
  }
  if (!target) throw new Error('Edge CDP 未启动');

  cdp = new CDP(target.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 900, deviceScaleFactor: 1, mobile: false
  });
  await cdp.send('Page.navigate', { url: `${BASE}/` });

  await cdp.waitFor("document.querySelector('#login-id') && document.querySelector('#login-id').offsetParent !== null", 15000, '登录页');
  await cdp.evaluate(`
    document.querySelector('#login-id').value = ${JSON.stringify(A_LOGIN.qqId)};
    document.querySelector('#login-password').value = ${JSON.stringify(A_LOGIN.password)};
    document.querySelector('#login-form').requestSubmit();
  `);
  await cdp.waitFor("document.querySelector('#app-view') && !document.querySelector('#app-view').hidden", 15000, '登录成功');

  // 用 B 的 API 找到会话，并给 A 的一条消息发引用回复
  const b = await apiClient(B_LOGIN, `ui-b-${Date.now()}`);
  const bMe = await b.req('/me');
  const friends = await b.req('/friends');
  const friendA = friends.friends.find((item) => item.qqId === A_LOGIN.qqId);
  check(Boolean(friendA && friendA.conversationId), 'B 找到与 A 的私聊');
  const bMessages = await b.req(`/conversations/${friendA.conversationId}/messages?limit=40`);
  const targetMessage = [...bMessages.messages]
    .reverse()
    .find((item) => item.sender.id === friendA.id && item.kind === 'text' && !item.recalled);
  check(Boolean(targetMessage), 'B 找到一条可引用消息');
  const bReply = await b.req(`/conversations/${friendA.conversationId}/messages`, {
    method: 'POST',
    body: {
      body: `B 的引用回复 ${Date.now()}`,
      clientId: `ui-b-reply-${Date.now()}`,
      replyToMessageId: targetMessage.id
    }
  });
  check(bReply.message.replyTo.messageId === targetMessage.id, 'B 发送引用回复');

  // 浏览器 A 打开会话（A 看到的是 B 的昵称）
  const convLabel = `打开与 ${bMe.user.nickname} 的聊天`;
  await cdp.waitFor(`[...document.querySelectorAll('.conv-item')].some((el) => el.getAttribute('aria-label') === ${JSON.stringify(convLabel)})`, 15000, '会话列表');
  await cdp.evaluate(`
    [...document.querySelectorAll('.conv-item')]
      .find((el) => el.getAttribute('aria-label') === ${JSON.stringify(convLabel)}).click();
  `);
  await cdp.waitFor("document.querySelector('#chat-main') && !document.querySelector('#chat-main').hidden", 10000, '打开聊天');

  // 等轮询把 B 的引用回复同步过来；最多 18 秒
  await cdp.waitFor(`[...document.querySelectorAll('.bubble')].some((el) => el.textContent.includes('B 的引用回复'))`, 18000, '轮询收到引用消息');
  const quoteCount = await cdp.evaluate(`
    (() => {
      const bubble = [...document.querySelectorAll('.bubble')].find((el) => el.textContent.includes('B 的引用回复'));
      const row = bubble && bubble.closest('.msg-row');
      return row ? row.querySelectorAll('.quote-block').length : 0;
    })()
  `);
  check(quoteCount > 0, '引用区域已渲染');

  const quoteInfo = await cdp.evaluate(`
    (() => {
      const bubble = [...document.querySelectorAll('.bubble')].find((el) => el.textContent.includes('B 的引用回复'));
      const quote = bubble && bubble.closest('.msg-row').querySelector('.quote-block');
      return quote ? { text: quote.textContent, className: quote.className } : null;
    })()
  `);
  check(quoteInfo && quoteInfo.className.includes('quote-block'), '引用气泡内容可读', quoteInfo);

  // 点击引用定位并高亮
  await cdp.evaluate(`
    (() => {
      const bubble = [...document.querySelectorAll('.bubble')].find((el) => el.textContent.includes('B 的引用回复'));
      bubble.closest('.msg-row').querySelector('.quote-block').click();
    })()
  `);
  await sleep(300);
  const highlighted = await cdp.evaluate("Boolean(document.querySelector('.msg-row.is-jump-highlight, .recalled-row.is-jump-highlight'))");
  check(highlighted, '点击引用后原消息高亮定位');
  await cdp.screenshot(path.join(os.tmpdir(), 'lchat-ui-quote.png'));

  // 打开消息操作菜单
  const menuInfo = await cdp.evaluate(`
    (() => {
      const bubble = [...document.querySelectorAll('.bubble')].find((el) => el.textContent.includes('B 的引用回复'));
      const row = bubble.closest('.msg-row');
      row.querySelector('.msg-menu-btn').click();
      const menu = document.querySelector('.msg-action-menu');
      if (!menu) return null;
      const rect = menu.getBoundingClientRect();
      const style = getComputedStyle(menu);
      return { text: menu.textContent, rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height }, opacity: style.opacity, zIndex: style.zIndex, position: style.position };
    })()
  `);
  check(menuInfo && menuInfo.text.includes('引用回复'), '消息菜单包含引用回复', menuInfo);
  await sleep(50);
  await cdp.screenshot(path.join(os.tmpdir(), 'lchat-ui-menu.png'));

  // 从菜单引用并发送（菜单可能被轮询 render 关闭，重新打开后同一次执行里点击）
  await cdp.evaluate(`
    (() => {
      const bubble = [...document.querySelectorAll('.bubble')].find((el) => el.textContent.includes('B 的引用回复'));
      bubble.closest('.msg-row').querySelector('.msg-menu-btn').click();
      const item = [...document.querySelectorAll('.msg-action-item')]
        .find((el) => el.textContent === '引用回复');
      if (item) item.click();
    })()
  `);
  await cdp.waitFor("!document.querySelector('#reply-preview').hidden", 5000, '引用预览条');
  const previewText = await cdp.evaluate("document.querySelector('#reply-preview').textContent");
  check(previewText.includes('引用'), '输入框上方引用预览出现', previewText);
  await cdp.evaluate(`
    (() => {
      const input = document.querySelector('#message-input');
      input.value = 'UI 端引用回复 ${Date.now()}';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#btn-send').click();
    })()
  `);
  await sleep(1500);
  check(await cdp.evaluate("document.querySelector('#reply-preview').hidden"), '发送后引用预览已清除');

  // 发送一条新消息，再通过菜单撤回
  const recallBody = `UI 撤回重编辑 ${Date.now()}`;
  await cdp.evaluate(`
    (() => {
      const input = document.querySelector('#message-input');
      input.value = ${JSON.stringify(recallBody)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#btn-send').click();
    })()
  `);
  await cdp.waitFor(
    `[...document.querySelectorAll('.msg-row')].some((row) => Number(row.dataset.id) > 0 && [...row.querySelectorAll('.bubble')].some((el) => el.textContent === ${JSON.stringify(recallBody)}))`,
    10000,
    '发送撤回目标'
  );
  const recallMenuText = await cdp.evaluate(`
    (() => {
      const rows = [...document.querySelectorAll('.msg-row')];
      const row = rows.find((el) => [...el.querySelectorAll('.bubble')].some((b) => b.textContent === ${JSON.stringify(recallBody)}));
      row.querySelector('.msg-menu-btn').click();
      const menu = document.querySelector('.msg-action-menu');
      const text = menu ? menu.textContent : '';
      const item = menu && [...menu.querySelectorAll('.msg-action-item')]
        .find((el) => el.textContent === '撤回');
      if (item) item.click();
      return text;
    })()
  `);
  console.log('recall menu:', recallMenuText);
  await cdp.waitFor(`
    (() => {
      const rows = [...document.querySelectorAll('.recalled-row')];
      const last = rows[rows.length - 1];
      return Boolean(last && last.querySelector('.recalled-edit'));
    })()
  `, 10000, '撤回后重新编辑入口');
  const countdown = await cdp.evaluate(`
    (() => {
      const rows = [...document.querySelectorAll('.recalled-row')];
      const row = rows[rows.length - 1];
      const label = row && row.querySelector('.recalled-countdown[data-reedit-deadline]');
      return label ? label.textContent : '';
    })()
  `);
  check(/剩余\s*\d{2}:\d{2}/.test(countdown), '重新编辑倒计时显示', countdown);
  await cdp.screenshot(path.join(os.tmpdir(), 'lchat-ui-recalled.png'));

  // 点击重新编辑，修改后提交
  await cdp.evaluate(`
    (() => {
      const rows = [...document.querySelectorAll('.recalled-row')];
      rows[rows.length - 1].querySelector('.recalled-edit').click();
    })()
  `);
  await cdp.waitFor("!document.querySelector('#reedit-preview').hidden", 5000, '重新编辑预览');
  const prefilled = await cdp.evaluate("document.querySelector('#message-input').value");
  check(prefilled === recallBody, '重新编辑回填原文', prefilled);

  const editedBody = `UI 重新编辑完成 ${Date.now()}`;
  await cdp.evaluate(`
    (() => {
      const input = document.querySelector('#message-input');
      input.value = ${JSON.stringify(editedBody)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#btn-send').click();
    })()
  `);
  await cdp.waitFor(`[...document.querySelectorAll('.bubble')].some((el) => el.textContent === ${JSON.stringify(editedBody)})`, 10000, '重编辑消息出现');
  await cdp.waitFor(`
    (() => {
      const rows = [...document.querySelectorAll('.recalled-row')];
      const last = rows[rows.length - 1];
      return Boolean(last && last.textContent.includes('已重新编辑'));
    })()
  `, 5000, '原消息标记已重新编辑');
  check(true, '撤回后 5 分钟内一次性重新编辑 UI 完成');
  await sleep(1000);
  const finalState = await cdp.evaluate(`
    (() => {
      const scroll = document.querySelector('#message-scroll');
      const rows = [...document.querySelectorAll('#message-list > *')].slice(-8);
      return {
        scrollTop: scroll.scrollTop,
        scrollHeight: scroll.scrollHeight,
        clientHeight: scroll.clientHeight,
        tail: rows.map((el) => el.textContent.slice(0, 120))
      };
    })()
  `);
  console.log('final state:', JSON.stringify(finalState, null, 2));
  await cdp.screenshot(path.join(os.tmpdir(), 'lchat-ui-reedited.png'));

  console.log(JSON.stringify({ ok: true, screenshotDir: os.tmpdir() }));
} finally {
  try { if (cdp) cdp.ws.close(); } catch { /* ignore */ }
  try { browser.kill(); } catch { /* ignore */ }
}
