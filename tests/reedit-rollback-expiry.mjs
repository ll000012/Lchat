/* 重新编辑事务回滚 + 5 分钟过期测试（本地 D1） */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.LCHAT_BASE || 'http://127.0.0.1:8788';
const stamp = Date.now().toString().slice(-6);
const password = 'TestPass123';

function client(name) {
  let cookie = '';
  const deviceId = `rollback-${name}-${stamp}`;
  async function req(path, options = {}) {
    const response = await fetch(`${BASE}/api${path}`, {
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
    if (!response.ok) {
      const error = new Error(`${name} ${path} -> ${response.status} ${data && data.error || raw}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }
  return { req };
}

function check(condition, label, detail) {
  if (!condition) throw new Error(`FAIL: ${label}${detail ? ` | ${JSON.stringify(detail)}` : ''}`);
  console.log(`PASS: ${label}`);
}

function d1(command) {
  const sqlFile = path.join(os.tmpdir(), `lchat-test-${stamp}-${Date.now()}.sql`);
  fs.writeFileSync(sqlFile, `${command}\n`, 'utf8');
  const result = spawnSync(
    'cmd.exe',
    ['/d', '/s', '/c', `npx wrangler d1 execute luojf-chat --local --file="${sqlFile}"`],
    { cwd: 'D:\\espchat\\Lchat', encoding: 'utf8', timeout: 60000 }
  );
  fs.rmSync(sqlFile, { force: true });
  if (result.status !== 0) {
    throw new Error(`D1 命令失败 (${result.status}): ${result.stdout}\n${result.stderr}\n${result.error || ''}`);
  }
  return result.stdout;
}

const a = client('C');
const b = client('D');
const regA = await a.req('/register', {
  method: 'POST',
  body: { nickname: `回滚A${stamp}`, password }
});
const regB = await b.req('/register', {
  method: 'POST',
  body: { nickname: `回滚B${stamp}`, password }
});
await a.req('/friend-requests', {
  method: 'POST',
  body: { qqId: regB.user.qqId, message: '事务测试' }
});
const requests = await b.req('/friend-requests');
const incoming = requests.requests.find((item) => item.direction === 'incoming' && item.user.qqId === regA.user.qqId);
const accepted = await b.req(`/friend-requests/${incoming.id}/accept`, { method: 'POST', body: {} });
const conversationId = accepted.conversationId;

const triggerName = `force_fail_${stamp}`;
d1(`CREATE TRIGGER ${triggerName} BEFORE INSERT ON messages WHEN NEW.body = 'TRIGGER_FAIL' BEGIN SELECT RAISE(ABORT, 'forced test failure'); END;`);
try {
  const target = await a.req(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: { body: '事务回滚目标', clientId: `c-${stamp}-target` }
  });
  await a.req(`/messages/${target.message.id}/recall`, { method: 'POST', body: {} });

  let failError = null;
  try {
    await a.req(`/messages/${target.message.id}/reedit`, {
      method: 'POST',
      body: { body: 'TRIGGER_FAIL', clientId: `c-${stamp}-fail` }
    });
  } catch (error) { failError = error; }
  check(failError && failError.status === 500, '写入失败被服务端拒绝');

  const afterFail = await a.req(`/conversations/${conversationId}/messages?limit=40`);
  const original = afterFail.messages.find((item) => item.id === target.message.id);
  check(original.reeditStatus === 'available', '失败后资格未被消耗');
  check(original.canEditRecall === true, '失败后仍可重新编辑');

  const retry = await a.req(`/messages/${target.message.id}/reedit`, {
    method: 'POST',
    body: { body: '修复后重新提交', clientId: `c-${stamp}-fail-retry` }
  });
  check(retry.message.body === '修复后重新提交', '失败后用新 clientId 提交成功');
} finally {
  d1(`DROP TRIGGER IF EXISTS ${triggerName};`);
}

const expiredTarget = await a.req(`/conversations/${conversationId}/messages`, {
  method: 'POST',
  body: { body: '准备过期', clientId: `c-${stamp}-expired` }
});
await a.req(`/messages/${expiredTarget.message.id}/recall`, { method: 'POST', body: {} });
d1(`UPDATE message_recalls SET recalled_at = recalled_at - 301 WHERE message_id = ${expiredTarget.message.id};`);
let expiredError = null;
try {
  await a.req(`/messages/${expiredTarget.message.id}/reedit`, {
    method: 'POST',
    body: { body: '过期提交', clientId: `c-${stamp}-expired-reedit` }
  });
} catch (error) { expiredError = error; }
check(expiredError && expiredError.status === 403 && expiredError.data.code === 'REEDIT_EXPIRED', '超过 5 分钟拒绝重新编辑');

const expiredList = await a.req(`/conversations/${conversationId}/messages?limit=40`);
const expiredMessage = expiredList.messages.find((item) => item.id === expiredTarget.message.id);
check(expiredMessage.reeditStatus === 'expired', '列表返回 expired 状态');
check(expiredMessage.canEditRecall === false, '过期后前端入口关闭');

console.log(JSON.stringify({ ok: true, conversationId, rollbackMessageId: expiredTarget.message.id }));
