/* 登录 / 好友 / 群组 / 聊天 / 分页 / 同步 / 安全边界冒烟测试（本地或生产） */
const BASE = process.env.LCHAT_BASE || 'http://127.0.0.1:8788';
const stamp = Date.now().toString().slice(-6);
const password = 'TestPass123';

function makeClient(label) {
  let cookie = '';
  const deviceId = `smoke-${label}-${stamp}`;
  async function raw(pathname, options = {}) {
    const response = await fetch(`${BASE}/api${pathname}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        Origin: options.origin || BASE,
        'X-Device-Id': deviceId,
        ...(cookie ? { Cookie: cookie } : {}),
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return { response, data, text };
  }
  async function req(pathname, options = {}) {
    const result = await raw(pathname, options);
    if (!result.response.ok) {
      const error = new Error(`${label} ${pathname} -> ${result.response.status} ${result.data && result.data.error || result.text}`);
      error.status = result.response.status;
      error.data = result.data;
      throw error;
    }
    return result.data;
  }
  return { req, raw, label, get cookie() { return cookie; } };
}

function check(condition, label, detail) {
  if (!condition) throw new Error(`FAIL: ${label}${detail ? ` | ${JSON.stringify(detail)}` : ''}`);
  console.log(`PASS: ${label}`);
}

async function expectStatus(fn, status, label) {
  try {
    await fn();
    throw new Error(`FAIL: ${label} | 预期 ${status}，实际成功`);
  } catch (error) {
    if (error.status !== status) {
      throw new Error(`FAIL: ${label} | 预期 ${status}，实际 ${error.status || error.message} ${JSON.stringify(error.data || {})}`);
    }
    console.log(`PASS: ${label}`);
  }
}

async function register(client, nickname) {
  const data = await client.req('/register', { method: 'POST', body: { nickname, password } });
  return data.user;
}

async function becomeFriends(from, to) {
  const target = await to.req('/me');
  await from.req('/friend-requests', { method: 'POST', body: { qqId: target.user.qqId, message: '冒烟测试' } });
  const requests = await to.req('/friend-requests');
  const incoming = requests.requests.find((item) =>
    item.direction === 'incoming' && item.user.id === (from.me && from.me.id)
  );
  if (!incoming) throw new Error('好友申请没有到达');
  const accepted = await to.req(`/friend-requests/${incoming.id}/accept`, { method: 'POST', body: {} });
  return accepted.conversationId;
}

const a = makeClient('A');
const b = makeClient('B');
const c = makeClient('C');

const userA = await register(a, `冒烟A${stamp}`);
const userB = await register(b, `冒烟B${stamp}`);
const userC = await register(c, `冒烟C${stamp}`);
a.me = userA; b.me = userB; c.me = userC;
console.log(`accounts A=${userA.id}/${userA.qqId} B=${userB.id}/${userB.qqId} C=${userC.id}/${userC.qqId}`);

// 1. 登录与会话
await expectStatus(
  () => makeClient('bad').req('/login', { method: 'POST', body: { qqId: userA.qqId, password: 'wrong-password' } }),
  401,
  '错误密码登录被拒'
);
await expectStatus(
  () => makeClient('anon').req('/me'),
  401,
  '未登录访问 /me 被拒'
);

// 2. 好友申请 / 接受 / 双向好友 / 备注
const directId = await becomeFriends(a, b);
const directCTest = await becomeFriends(a, c);
console.log(`A-C 私聊 ${directCTest}`);
const friendsA = await a.req('/friends');
const friendsB = await b.req('/friends');
check(friendsA.friends.some((item) => item.id === userB.id), 'A 好友列表包含 B');
check(friendsB.friends.some((item) => item.id === userA.id), 'B 好友列表包含 A');
const remark = await a.req(`/friends/${userB.id}/remark`, { method: 'PATCH', body: { remark: '冒烟备注' } });
check(remark.remark === '冒烟备注', '好友备注写入成功');
const friendsAfterRemark = await a.req('/friends');
check(friendsAfterRemark.friends.find((item) => item.id === userB.id).remark === '冒烟备注', '好友列表读到备注');

// 3. 私聊消息 / 分页 / 幂等
const directBaseline = await a.req(`/conversations/${directId}/messages?limit=100`);
const baselineCount = directBaseline.messages.length;
const first = await a.req(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: '分页消息 1', clientId: `smoke-${stamp}-1` }
});
await b.req(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: '分页消息 2', clientId: `smoke-${stamp}-2` }
});
const second = await a.req(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: '分页消息 3', clientId: `smoke-${stamp}-3` }
});
const duplicate = await a.req(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: '分页消息 3', clientId: `smoke-${stamp}-3` }
});
check(duplicate.duplicate === true && duplicate.message.id === second.message.id, '重复 clientId 返回同一条消息');
const full = await a.req(`/conversations/${directId}/messages?limit=100`);
check(full.messages.length === baselineCount + 3, '幂等没有写入重复消息');
const latestPage = await a.req(`/conversations/${directId}/messages?limit=2`);
check(latestPage.messages.length === 2 && latestPage.messages[1].id === second.message.id, 'limit 返回最新两条');
const olderPage = await a.req(`/conversations/${directId}/messages?before=${second.message.id}&limit=2`);
check(olderPage.messages.length === 2 && olderPage.messages.every((item) => item.id < second.message.id), 'before 分页返回更早消息');
await expectStatus(
  () => a.req(`/conversations/${directId}/messages?after=1&before=2`),
  400,
  'after/before 同时传被拒'
);
await expectStatus(
  () => a.req(`/conversations/${directId}/messages`, { method: 'POST', body: { body: '   ' } }),
  400,
  '空消息被拒'
);

// 4. 同步与断线重连（after=0 能补齐当前窗口，updatesAfter 能拿到状态变化）
const beforeSync = await a.req(`/conversations/${directId}/messages?limit=100`);
await b.req(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: '断线期间的新消息', clientId: `smoke-${stamp}-offline` }
});
const sync = await a.req(`/sync?conversationId=${directId}&after=${beforeSync.latestId}&updatesAfter=0`);
check(sync.messages.some((item) => item.body === '断线期间的新消息'), 'sync 增量拉到断线期间消息');
check(Number.isSafeInteger(sync.updatesThrough), 'sync 返回 updatesThrough');
const reconnect = await a.req(`/sync?conversationId=${directId}&after=0&updatesAfter=0`);
check(reconnect.messages.length >= 3, 'after=0 可重新拉取当前窗口（模拟重连）');

// 5. 群组：创建、邀请、管理员、踢人、加入、权限
const groupCreated = await a.req('/conversations/group', {
  method: 'POST', body: { name: `冒烟群${stamp}`, memberIds: [userB.id] }
});
const groupId = groupCreated.conversationId;
await a.req(`/conversations/${groupId}/invite`, { method: 'POST', body: { userIds: [userC.id] } });
const groupDetail = await a.req(`/conversations/${groupId}`);
check(groupDetail.conversation.members.some((item) => item.id === userC.id), '群成员包含被邀请的 C');
const groupMessage = await a.req(`/conversations/${groupId}/messages`, {
  method: 'POST', body: { body: '群消息', clientId: `smoke-${stamp}-group` }
});
check(Boolean(groupMessage.message.id), '群聊发消息成功');
await a.req(`/conversations/${groupId}/admins`, { method: 'POST', body: { userId: userB.id } });
await expectStatus(
  () => c.req(`/conversations/${groupId}/kick`, { method: 'POST', body: { userId: userB.id } }),
  403,
  '普通成员不能踢管理员'
);
await b.req(`/conversations/${groupId}/kick`, { method: 'POST', body: { userId: userC.id } });
await expectStatus(
  () => c.req(`/conversations/${groupId}/messages?limit=10`),
  404,
  '被踢成员不能继续读群消息（按不存在处理）'
);
await c.req(`/conversations/${groupId}/join`, { method: 'POST', body: {} });
const groupDetail2 = await a.req(`/conversations/${groupId}`);
check(groupDetail2.conversation.members.some((item) => item.id === userC.id), '被踢成员可通过群号重新加入');

// 6. 权限与安全边界
await expectStatus(
  () => c.req(`/conversations/${directId}/messages?limit=10`),
  404,
  '非会话成员不能读取私聊（按不存在处理）'
);
await expectStatus(
  () => c.req(`/conversations/${directId}/messages`, { method: 'POST', body: { body: '越权发送' } }),
  404,
  '非会话成员不能发送私聊（按不存在处理）'
);
const evil = await a.raw(`/conversations/${directId}/messages`, {
  method: 'POST', body: { body: 'CSRF 测试' }, origin: 'https://evil.example'
});
check(evil.response.status === 403, '跨站 Origin 被拒', evil.data);

// 7. 登录 / 退出 / 单点登录
const loginA = makeClient('loginA');
await loginA.req('/login', { method: 'POST', body: { qqId: userA.qqId, password } });
const meAfterLogin = await loginA.req('/me');
check(meAfterLogin.user.id === userA.id, '正确密码登录成功');
const oldSession = await a.raw('/me');
check(oldSession.response.status === 401 && oldSession.data && oldSession.data.reason === 'ACCOUNT_LOGGED_IN_ELSEWHERE', '新登录踢掉旧会话');
await loginA.req('/logout', { method: 'POST', body: {} });
console.log('PASS: 主动退出成功');
const afterLogout = await loginA.raw('/me');
check(afterLogout.response.status === 401, '退出后会话失效');

console.log(JSON.stringify({
  ok: true,
  accounts: { a: userA.id, b: userB.id, c: userC.id },
  directId,
  groupId,
  groupMessageId: groupMessage.message.id
}));
