/* 引用权限、撤回引用状态、群聊/私聊隔离测试 */
const BASE = process.env.LCHAT_BASE || 'http://127.0.0.1:8788';
const stamp = Date.now().toString().slice(-6);
const password = 'TestPass123';

function client(name) {
  let cookie = '';
  const deviceId = `perm-${name}-${stamp}`;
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

async function expectError(promise, status, code, label) {
  let error = null;
  try { await promise; } catch (e) { error = e; }
  check(error && error.status === status && (!code || (error.data && error.data.code === code)), label, error && error.data);
  return error;
}

const a = client('G');
const b = client('H');
const regA = await a.req('/register', { method: 'POST', body: { nickname: `权限A${stamp}`, password } });
const regB = await b.req('/register', { method: 'POST', body: { nickname: `权限B${stamp}`, password } });

await a.req('/friend-requests', { method: 'POST', body: { qqId: regB.user.qqId, message: '权限测试' } });
const requests = await b.req('/friend-requests');
const incoming = requests.requests.find((item) => item.direction === 'incoming' && item.user.qqId === regA.user.qqId);
const accepted = await b.req(`/friend-requests/${incoming.id}/accept`, { method: 'POST', body: {} });
const directId = accepted.conversationId;

const directMessage = await a.req(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: '私聊原消息', clientId: `g-${stamp}-direct` }
});

const group = await a.req('/conversations/group', {
  method: 'POST', body: { name: `权限群${stamp}`, memberIds: [regB.user.id] }
});
const groupId = group.conversationId;
const groupMessage = await a.req(`/conversations/${groupId}/messages`, {
  method: 'POST', body: { body: '群聊原消息', clientId: `g-${stamp}-group` }
});
const groupReply = await b.req(`/conversations/${groupId}/messages`, {
  method: 'POST',
  body: { body: '群聊引用成功', clientId: `h-${stamp}-group-reply`, replyToMessageId: groupMessage.message.id }
});
check(groupReply.message.replyTo && groupReply.message.replyTo.messageId === groupMessage.message.id, '群聊内引用成功');

await expectError(
  b.req(`/conversations/${groupId}/messages`, {
    method: 'POST',
    body: { body: '跨会话引用', clientId: `h-${stamp}-cross`, replyToMessageId: directMessage.message.id }
  }),
  403, null, '禁止把私聊消息引用到群聊'
);
await expectError(
  a.req(`/conversations/${directId}/messages`, {
    method: 'POST',
    body: { body: '反向跨会话', clientId: `g-${stamp}-cross2`, replyToMessageId: groupMessage.message.id }
  }),
  403, null, '禁止把群聊消息引用到私聊'
);

const reply = await b.req(`/conversations/${directId}/messages`, {
  method: 'POST',
  body: { body: '我先回复，随后原消息被撤回', clientId: `h-${stamp}-reply`, replyToMessageId: directMessage.message.id }
});
const replyId = reply.message.id;
await a.req(`/messages/${directMessage.message.id}/recall`, { method: 'POST', body: {} });

const listB = await b.req(`/conversations/${directId}/messages?limit=40`);
const replyAfter = listB.messages.find((item) => item.id === replyId);
check(replyAfter.replyTo.recalled === true, '原消息撤回后引用标记 recalled');
check(replyAfter.replyTo.body === '', '原消息撤回后不再返回原文');

const cursor = Math.floor(Date.now() / 1000) - 2;
const syncB = await b.req(`/sync?conversationId=${directId}&after=${replyId}&updatesAfter=${cursor}`);
check(
  syncB.messageUpdates && syncB.messageUpdates.some((item) => item.id === directMessage.message.id && item.recalled),
  '接收方同步到原消息撤回'
);

await expectError(
  b.req(`/messages/${directMessage.message.id}/recall`, { method: 'POST', body: {} }),
  403, null, '非发送者不能撤回'
);
await expectError(
  b.req(`/messages/${directMessage.message.id}/reedit`, {
    method: 'POST', body: { body: '越权', clientId: `h-${stamp}-reedit` }
  }),
  403, null, '非撤回者不能重编辑'
);

const reedit = await a.req(`/messages/${directMessage.message.id}/reedit`, {
  method: 'POST', body: { body: '撤回后重编辑的私聊消息', clientId: `g-${stamp}-reedit` }
});
const listB2 = await b.req(`/conversations/${directId}/messages?limit=40`);
check(listB2.messages.some((item) => item.id === reedit.message.id), '重编辑消息同步可见');
check(
  listB2.messages.find((item) => item.id === directMessage.message.id).canEditRecall === false,
  '其他账号看不到重编辑入口'
);

console.log(JSON.stringify({ ok: true, directId, groupId, replyId, reeditId: reedit.message.id }));
