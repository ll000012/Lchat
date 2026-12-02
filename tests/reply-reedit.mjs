/* 引用回复 + 撤回重新编辑双账号集成测试（本地 D1 / Pages dev） */
const BASE = process.env.LCHAT_BASE || 'http://127.0.0.1:8788';
const stamp = Date.now().toString().slice(-6);
const password = 'TestPass123';

function client(name) {
  let cookie = '';
  let deviceId = `test-${name}-${stamp}`;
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
  return { req, get deviceId() { return deviceId; }, set deviceId(v) { deviceId = v; } };
}

function check(condition, label, detail) {
  if (!condition) throw new Error(`FAIL: ${label}${detail ? ` | ${JSON.stringify(detail)}` : ''}`);
  console.log(`PASS: ${label}`);
}

const a = client('A');
const b = client('B');

const regA = await a.req('/register', {
  method: 'POST',
  body: { nickname: `测试A${stamp}`, password }
});
const regB = await b.req('/register', {
  method: 'POST',
  body: { nickname: `测试B${stamp}`, password }
});
console.log(`accounts A=${regA.user.id}/${regA.user.qqId} B=${regB.user.id}/${regB.user.qqId}`);

await a.req('/friend-requests', {
  method: 'POST',
  body: { qqId: regB.user.qqId, message: '集成测试' }
});
const requests = await b.req('/friend-requests');
const incoming = requests.requests.find((item) => item.direction === 'incoming' && item.user.qqId === regA.user.qqId);
check(Boolean(incoming), '好友申请到达 B');
const accepted = await b.req(`/friend-requests/${incoming.id}/accept`, { method: 'POST', body: {} });
const conversationId = accepted.conversationId;
check(Boolean(conversationId), '建立私聊会话');

const first = await a.req(`/conversations/${conversationId}/messages`, {
  method: 'POST',
  body: { body: '今晚一起开黑吗？', clientId: `a-${stamp}-1` }
});
const aMessageId = first.message.id;

const reply = await b.req(`/conversations/${conversationId}/messages`, {
  method: 'POST',
  body: { body: '当然可以', clientId: `b-${stamp}-reply`, replyToMessageId: aMessageId }
});
check(reply.message.replyTo && reply.message.replyTo.messageId === aMessageId, '引用关系落库并返回');
check(reply.message.replyTo.body === '今晚一起开黑吗？', '引用摘要正确');
check(reply.message.replyTo.sender.nickname === regA.user.nickname, '引用发送者正确');

const listForA = await a.req(`/conversations/${conversationId}/messages?limit=40`);
const received = listForA.messages.find((item) => item.id === reply.message.id);
check(received && received.replyTo && received.replyTo.body === '今晚一起开黑吗？', '接收方列表拿到引用');

const around = await a.req(`/conversations/${conversationId}/messages?around=${aMessageId}&limit=20`);
check(around.messages.some((item) => item.id === aMessageId), 'around 参数定位原消息');

let crossError = null;
try {
  await b.req(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: { body: '跨会话伪造', clientId: `b-${stamp}-cross`, replyToMessageId: 999999999 }
  });
} catch (error) { crossError = error; }
check(crossError && crossError.status === 400, '不存在消息的引用被拒绝', crossError && crossError.data);

const recallTarget = await a.req(`/conversations/${conversationId}/messages`, {
  method: 'POST',
  body: { body: '这条要被撤回', clientId: `a-${stamp}-recall` }
});
const recallId = recallTarget.message.id;
const recalled = await a.req(`/messages/${recallId}/recall`, { method: 'POST', body: {} });
check(recalled.message.recalled === true, '撤回成功');
check(recalled.message.canEditRecall === true, '撤回后 5 分钟内可重新编辑');
check(recalled.message.reeditDeadline > Date.now(), '返回服务端截止时间');

const reeditOne = await a.req(`/messages/${recallId}/reedit`, {
  method: 'POST',
  body: { body: '改好后的内容', clientId: `a-${stamp}-reedit-1` }
});
check(reeditOne.message.reeditOfMessageId === recallId, '重新编辑生成新消息');
check(reeditOne.message.body === '改好后的内容', '重新编辑正文正确');
const afterEdit = await a.req(`/conversations/${conversationId}/messages?limit=40`);
const originalAfter = afterEdit.messages.find((item) => item.id === recallId);
check(originalAfter.reeditStatus === 'used', '原撤回消息变为 used');
check(originalAfter.canEditRecall === false, '原撤回消息入口失效');
check(originalAfter.reeditMessageId === reeditOne.message.id, '原撤回消息回填新消息 ID');

const duplicate = await a.req(`/messages/${recallId}/reedit`, {
  method: 'POST',
  body: { body: '改好后的内容', clientId: `a-${stamp}-reedit-1` }
});
check(duplicate.duplicate === true && duplicate.message.id === reeditOne.message.id, '同 clientId 重试幂等');

let usedError = null;
try {
  await a.req(`/messages/${recallId}/reedit`, {
    method: 'POST',
    body: { body: '第二次', clientId: `a-${stamp}-reedit-2` }
  });
} catch (error) { usedError = error; }
check(usedError && usedError.status === 409 && usedError.data.code === 'REEDIT_ALREADY_USED', '一次性资格不可重复使用');

let otherError = null;
try {
  await b.req(`/messages/${recallId}/reedit`, {
    method: 'POST',
    body: { body: '越权', clientId: `b-${stamp}-reedit` }
  });
} catch (error) { otherError = error; }
check(otherError && otherError.status === 403, '非发送者不能重新编辑');

const recallEdited = await a.req(`/messages/${reeditOne.message.id}/recall`, { method: 'POST', body: {} });
check(recallEdited.message.reeditStatus === 'unavailable', '重新编辑后的消息再撤回不支持再次重编辑');
let reeditAgainError = null;
try {
  await a.req(`/messages/${reeditOne.message.id}/reedit`, {
    method: 'POST',
    body: { body: '再次', clientId: `a-${stamp}-reedit-3` }
  });
} catch (error) { reeditAgainError = error; }
check(reeditAgainError && reeditAgainError.status === 409, '重新编辑消息再次撤回后不可重编辑');

// 用第一条撤回的服务端时间做游标：测试跨秒执行时，不能拿“当前时间-2秒”假设还在同一秒
const cursor = Math.floor((recalled.message.recalledAt || Date.now()) / 1000) - 1;
const syncB = await b.req(`/sync?conversationId=${conversationId}&after=${reeditOne.message.id}&updatesAfter=${cursor}`);
check(
  syncB.messageUpdates && syncB.messageUpdates.some((item) => item.id === recallId),
  '同步更新包含撤回/重编辑状态'
);
check(
  syncB.messageUpdates.some((item) => item.id === reeditOne.message.id && item.recalled),
  '同步更新包含重新编辑消息的撤回状态'
);

console.log(JSON.stringify({
  ok: true,
  accounts: { a: regA.user.id, b: regB.user.id },
  conversationId,
  recallId,
  reeditId: reeditOne.message.id,
  replyId: reply.message.id
}));
