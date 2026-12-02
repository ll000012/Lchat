/* 引用边界：历史消息 around、引用消息被撤回后重编辑仍保留引用、原消息丢失显示 */
const BASE = process.env.LCHAT_BASE || 'http://127.0.0.1:8788';
const A = { qqId: process.env.LCHAT_A_QQ, password: process.env.LCHAT_PASSWORD || 'TestPass123' };
const B = { qqId: process.env.LCHAT_B_QQ, password: process.env.LCHAT_PASSWORD || 'TestPass123' };
const conversationId = Number(process.env.LCHAT_CONVERSATION || 0);
const stamp = Date.now().toString().slice(-6);

function client(label) {
  let cookie = '';
  const deviceId = `edge-${label}-${stamp}`;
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
    if (!response.ok) {
      const error = new Error(`${label} ${pathname} -> ${response.status} ${data && data.error || raw}`);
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

const a = client('A');
const b = client('B');
await a.req('/login', { method: 'POST', body: A });
await b.req('/login', { method: 'POST', body: B });

// 45 条历史消息，确保第一次引用的消息不在最新 40 条窗口里
let firstId = 0;
for (let i = 0; i < 45; i += 1) {
  const sent = await a.req(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: { body: `历史定位消息 ${i + 1}`, clientId: `edge-hist-${stamp}-${i}` }
  });
  if (i === 0) firstId = sent.message.id;
}
const around = await a.req(`/conversations/${conversationId}/messages?around=${firstId}&limit=40`);
check(around.messages.some((item) => item.id === firstId), 'around 能定位不在最新窗口的历史消息');
check(around.messages.length <= 41, `around 返回条数受 limit 约束（${around.messages.length}）`);

// B 引用第一条历史消息；A 引用回复后撤回，再由 A 重新编辑并保留引用关系
const oldReply = await b.req(`/conversations/${conversationId}/messages`, {
  method: 'POST',
  body: { body: '引用最早历史消息', clientId: `edge-reply-${stamp}`, replyToMessageId: firstId }
});
check(oldReply.message.replyTo && oldReply.message.replyTo.messageId === firstId, '历史消息可被引用');

const quoteOwnerSend = await a.req(`/conversations/${conversationId}/messages`, {
  method: 'POST', body: { body: '这条引用消息稍后撤回重编辑', clientId: `edge-owner-${stamp}`, replyToMessageId: firstId }
});
const quoteOwnerId = quoteOwnerSend.message.id;
await a.req(`/messages/${quoteOwnerId}/recall`, { method: 'POST', body: {} });
const reedit = await a.req(`/messages/${quoteOwnerId}/reedit`, {
  method: 'POST', body: { body: '引用消息重编辑后仍保留引用', clientId: `edge-reedit-${stamp}` }
});
check(reedit.message.reeditOfMessageId === quoteOwnerId, '引用消息可撤回重编辑');
check(reedit.message.replyTo && reedit.message.replyTo.messageId === firstId, '重编辑消息保留原引用关系');

console.log(JSON.stringify({
  ok: true,
  conversationId,
  firstId,
  oldReplyId: oldReply.message.id,
  reeditId: reedit.message.id
}));
