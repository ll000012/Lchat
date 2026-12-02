/**
 * LChat API — Cloudflare Pages 高级模式
 * 单文件 Worker：/api/* 走这里，其余请求交给静态资源 ASSETS
 * 依赖绑定：DB (D1)
 */

import {
  loadSparkSnapshot,
  toggleSpark,
  recordSparkMessage,
  listSparkSnapshots
} from './spark-service.js';

const SESSION_COOKIE = 'lchat_session';const SESSION_TTL = 60 * 60 * 24 * 30;
const DEFAULT_PBKDF2_ITERATIONS = 25000;
const MAX_GROUP_MEMBERS = 50;
const HMS_OAUTH_URL = 'https://oauth-login.cloud.huawei.com/oauth2/v3/token';
const HMS_PUSH_URL = 'https://push-api.cloud.huawei.com/v1';
const PUSH_TITLE = 'LChat';
const PUSH_BODY = '收到一条新消息';
let hmsTokenCache = { clientId: '', token: '', expiresAt: 0 };
const AVATAR_COLORS = [
  '#12b7f5', '#5b8ff9', '#7c6cf5', '#f06a9d', '#ff8f3c',
  '#f2b01e', '#2fbf8f', '#38a3a5', '#e05a5a', '#8b6f47'
];

const encoder = new TextEncoder();
const jsonHeaders = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff'
};

class ApiError extends Error {
  constructor(status, message, data = null) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

/* -------------------------------------------------------------------------- */
/* 基础工具                                                                    */
/* -------------------------------------------------------------------------- */

const nowSec = () => Math.floor(Date.now() / 1000);

// 仅本地测试环境启用：通过请求头模拟服务端时间，用于验证跨天/重燃窗口。
// 生产环境不设置 SPARK_TEST_MODE，请求头会被完全忽略。
function sparkNow(ctx) {
  if (String(ctx.env.SPARK_TEST_MODE || '') === '1') {
    const raw = Number(ctx.request.headers.get('x-spark-test-now'));
    if (Number.isFinite(raw) && raw > 1700000000 && raw < 2200000000) {
      return Math.floor(raw);
    }
  }
  return nowSec();
}
const clampInt = (value, min, max, fallback) => {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...jsonHeaders, ...extraHeaders }
  });
}

function fail(status, message) {
  return json({ ok: false, error: message }, status);
}

function cfg(env) {
  return {
    pbkdf2Iterations: clampInt(
      env.PBKDF2_ITERATIONS, 10000, 200000, DEFAULT_PBKDF2_ITERATIONS
    )
  };
}

function byteLength(value) {
  return encoder.encode(value).length;
}

function truncateChars(value, max) {
  const chars = Array.from(String(value));
  return chars.length > max ? chars.slice(0, max).join('') : chars.join('');
}

function cleanText(value, max, { trim = true } = {}) {
  let s = String(value ?? '');
  s = s.replace(/\u0000/g, '').replace(/\r\n/g, '\n');
  if (trim) s = s.trim();
  return truncateChars(s, max);
}

function requireText(value, label, min, max, { trim = true } = {}) {
  const s = cleanText(value, max, { trim });
  if (Array.from(s).length < min) {
    throw new ApiError(400, `${label}至少需要 ${min} 个字符`);
  }
  if (Array.from(s).length > max) {
    throw new ApiError(400, `${label}不能超过 ${max} 个字符`);
  }
  return s;
}

function parsePositiveInt(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function escapeLike(value) {
  return value.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function randomBytes(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomToken(length = 32) {
  return bytesToBase64Url(randomBytes(length));
}

function randomAvatarColor(seed) {
  let hash = 0;
  for (const ch of String(seed)) hash = (hash * 31 + ch.codePointAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* -------------------------------------------------------------------------- */
/* 密码与会话                                                                  */
/* -------------------------------------------------------------------------- */

async function derivePasswordHash(password, saltBytes, iterations) {
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return bytesToBase64(new Uint8Array(bits));
}

async function makePasswordHash(password, iterations) {
  const salt = randomBytes(16);
  const hash = await derivePasswordHash(password, salt, iterations);
  return `pbkdf2-sha256$${iterations}$${bytesToBase64(salt)}$${hash}`;
}

async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;
  const iterations = clampInt(parts[1], 1000, 1000000, 0);
  if (!iterations) return false;
  try {
    const salt = base64ToBytes(parts[2]);
    const candidate = await derivePasswordHash(password, salt, iterations);
    return timingSafeEqual(candidate, parts[3]);
  } catch {
    return false;
  }
}

function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const chunk of header.split(';')) {
    const index = chunk.indexOf('=');
    if (index === -1) continue;
    if (chunk.slice(0, index).trim() === name) {
      return decodeURIComponent(chunk.slice(index + 1).trim());
    }
  }
  return null;
}

function sessionCookie(token, requestUrl) {
  const secure = requestUrl.protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL}${secure}`;
}

function clearSessionCookie(requestUrl) {
  const secure = requestUrl.protocol === 'https:' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function clientIp(request) {
  const raw = request.headers.get('cf-connecting-ip')
    || request.headers.get('x-real-ip')
    || (request.headers.get('x-forwarded-for') || '').split(',')[0]
    || '';
  return String(raw).trim().slice(0, 64);
}

function normalizeDeviceId(value) {
  const text = String(value || '').trim();
  // 只接受 UUID / 固件生成的短 ID，防止客户端塞入任意长文本
  return /^[A-Za-z0-9_-]{8,64}$/.test(text) ? text : '';
}

function describeUserAgent(ua) {
  const text = String(ua || '');
  let os = '未知系统';
  if (/iPhone|iPad|iPod/i.test(text)) os = 'iOS';
  else if (/Android/i.test(text)) os = 'Android';
  else if (/Windows/i.test(text)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(text)) os = 'macOS';
  else if (/Linux/i.test(text)) os = 'Linux';

  let browser = '浏览器';
  if (/LChat-Mini/i.test(text)) browser = 'LChat Mini';
  else if (/Edg\//i.test(text)) browser = 'Edge';
  else if (/Chrome\//i.test(text) && !/Chromium/i.test(text)) browser = 'Chrome';
  else if (/Firefox\//i.test(text)) browser = 'Firefox';
  else if (/Safari\//i.test(text)) browser = 'Safari';

  return `${browser} · ${os}`.slice(0, 40);
}

function maskIp(ip) {
  const text = String(ip || '');
  if (!text) return '未知 IP';
  if (text.includes(':')) {
    const parts = text.split(':').filter(Boolean);
    return `${parts.slice(0, 3).join(':')}:*`;
  }
  const parts = text.split('.');
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.*` : text;
}

function isIpAddress(value) {
  const text = String(value || '').trim();
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(text)) {
    return text.split('.').every((part) => Number(part) <= 255);
  }
  return /^[0-9a-fA-F:]{3,45}$/.test(text) && text.includes(':');
}

async function resolveDeviceInfo(request, body = {}) {
  const userAgent = String(request.headers.get('user-agent') || '').slice(0, 200);
  const ip = clientIp(request);
  let deviceId = normalizeDeviceId(body.deviceId)
    || normalizeDeviceId(request.headers.get('x-device-id'))
    || normalizeDeviceId(getCookie(request, 'lchat_device'));
  if (!deviceId) {
    // 旧客户端（含固件）没有设备 ID：用 UA + IP 生成稳定的兜底标识
    deviceId = `srv_${(await sha256Hex(`${userAgent}|${ip}`)).slice(0, 24)}`;
  }
  const deviceName = cleanText(body.deviceName, 40) || describeUserAgent(userAgent);
  return { deviceId, deviceName, userAgent, ip };
}

async function writeLoginAudit(env, userId, action, device, detail = '') {
  try {
    await env.DB.prepare(`
      INSERT INTO login_audit (user_id, action, device_id, ip, detail, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      userId,
      action,
      (device && device.deviceId) || '',
      (device && device.ip) || '',
      String(detail || '').slice(0, 200),
      nowSec()
    ).run();
  } catch (err) {
    // 审计失败不能影响主流程
  }
}

async function findLoginBlock(env, userId, deviceId, ip) {
  return env.DB.prepare(`
    SELECT id, block_type, block_value, reason
    FROM login_blocklist
    WHERE user_id = ? AND (
      (block_type = 'device' AND block_value = ?) OR
      (block_type = 'ip' AND block_value = ?)
    )
    ORDER BY id DESC
    LIMIT 1
  `).bind(userId, deviceId || '', ip || '').first();
}

async function createSession(env, userId, device = {}) {
  const token = randomToken(32);
  const hash = await sha256Hex(token);
  const now = nowSec();
  const info = {
    deviceId: device.deviceId || '',
    deviceName: device.deviceName || '',
    userAgent: device.userAgent || '',
    ip: device.ip || ''
  };
  // 单点登录：先撤销该账号所有 active 会话，再插入新会话并把 current_session_id 指向它。
  // D1 的 batch 是同一事务内顺序执行，并发登录时由数据库串行化，最后成功的登录生效。
  await env.DB.batch([
    env.DB.prepare(`
      UPDATE sessions
      SET status = 'revoked', revoked_at = ?, revoked_reason = 'replaced'
      WHERE user_id = ? AND status = 'active'
    `).bind(now, userId),
    env.DB.prepare(`
      INSERT INTO sessions (
        user_id, token_hash, created_at, expires_at,
        device_id, device_name, user_agent, ip, login_at, last_active_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `).bind(
      userId, hash, now, now + SESSION_TTL,
      info.deviceId, info.deviceName, info.userAgent, info.ip, now, now
    ),
    env.DB.prepare(`
      UPDATE users
      SET current_session_id = (SELECT id FROM sessions WHERE token_hash = ?)
      WHERE id = ?
    `).bind(hash, userId),
    // 顺带清理 30 天前的已撤销/已登出会话，避免 sessions 表无限增长
    env.DB.prepare(`
      DELETE FROM sessions
      WHERE user_id = ? AND status IN ('revoked', 'logged_out')
        AND revoked_at IS NOT NULL AND revoked_at < ?
    `).bind(userId, now - 30 * 86400)
  ]);
  return token;
}

async function getAuth(env, request) {
  const token = getCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const hash = await sha256Hex(token);
  const row = await env.DB.prepare(`
    SELECT s.id AS session_id, s.expires_at, s.device_id, s.device_name,
           s.user_agent, s.ip, s.login_at, s.last_active_at,
           s.status AS session_status, s.revoked_reason,
           u.id, u.qq_id, u.nickname, u.avatar_color, u.avatar_media_id, u.bio, u.created_at,
           u.current_session_id,
           pr.role, pf.must_change, ub.user_id AS banned_user_id,
           be.expires_at AS ban_expires_at, ur.salt AS recovery_salt
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    LEFT JOIN platform_roles pr ON pr.user_id = u.id
    LEFT JOIN password_flags pf ON pf.user_id = u.id
    LEFT JOIN user_bans ub ON ub.user_id = u.id
    LEFT JOIN ban_expirations be ON be.user_id = u.id
    LEFT JOIN user_recovery ur ON ur.user_id = u.id
    WHERE s.token_hash = ?
  `).bind(hash).first();
  if (!row) return null;
  if (row.expires_at <= nowSec()) {
    await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
    return null;
  }
  if (row.banned_user_id) {
    if (row.ban_expires_at && row.ban_expires_at <= nowSec()) {
      await removeBan(env, row.id);
    } else {
      await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(row.session_id).run();
      return null;
    }
  }

  // 单点登录校验：被替换/被用户下线的旧会话在这里被拦截。
  // 旧版本会话的 current_session_id = 0，迁移时宽限保留；该账号下一次登录后就会收紧。
  if (row.session_status === 'revoked' || row.session_status === 'logged_out') {
    const replaced = row.revoked_reason === 'replaced';
    throw new ApiError(
      401,
      replaced ? '你的账号在其他设备登录，你已下线' : '你的登录会话已被下线',
      {
        code: replaced ? 'SESSION_REPLACED' : 'SESSION_REVOKED',
        reason: replaced ? 'ACCOUNT_LOGGED_IN_ELSEWHERE' : 'DEVICE_REVOKED'
      }
    );
  }
  if (row.current_session_id && row.current_session_id !== row.session_id) {
    throw new ApiError(
      401,
      '你的账号在其他设备登录，你已下线',
      { code: 'SESSION_REPLACED', reason: 'ACCOUNT_LOGGED_IN_ELSEWHERE' }
    );
  }

  // last_active_at 节流：最多每分钟写一次，避免每个请求都产生一次 D1 写
  const now = nowSec();
  let lastActiveAt = Number(row.last_active_at) || 0;
  if (now - lastActiveAt >= 60) {
    try {
      await env.DB.prepare('UPDATE sessions SET last_active_at = ? WHERE id = ?')
        .bind(now, row.session_id).run();
      lastActiveAt = now;
    } catch (err) {
      /* 活跃时间更新失败不影响鉴权 */
    }
  }

  return {
    sessionId: row.session_id,
    deviceId: row.device_id || '',
    deviceName: row.device_name || '',
    ip: row.ip || '',
    loginAt: row.login_at || row.expires_at - SESSION_TTL,
    lastActiveAt,
    currentSessionId: row.current_session_id || 0,
    user: {
      id: row.id,
      qqId: row.qq_id,
      nickname: row.nickname,
      avatarColor: row.avatar_color,
      bio: row.bio,
      createdAt: row.created_at,
      role: row.role || 'user',
      mustChangePassword: Boolean(row.must_change),
      recoverySalt: row.recovery_salt || null
    }
  };
}

function userAvatarUrl(id, mediaId) {
  const mid = Number(mediaId) || 0;
  return mid > 0 ? `/api/users/${id}/avatar?v=${mid}` : '';
}

function publicUser(row) {
  return {
    id: row.id,
    qqId: row.qq_id,
    nickname: row.nickname,
    avatarColor: row.avatar_color,
    avatarUrl: userAvatarUrl(row.id, row.avatar_media_id),
    bio: row.bio || '',
    createdAt: row.created_at,
    banned: Boolean(row.banned)
  };
}

function randomDigits(length, firstNonZero = true) {
  let value = '';
  for (let i = 0; i < length; i += 1) {
    const byte = randomBytes(1)[0];
    value += i === 0 && firstNonZero ? String(1 + (byte % 9)) : String(byte % 10);
  }
  return value;
}

function recoveryMaskDigit(prefix, index) {
  const a = Number(prefix[index % 10]);
  const b = Number(prefix[(index * 3 + 1) % 10]);
  return (a + b + index * 3 + 7) % 10;
}

function encodeRecoveryCode(prefix, code) {
  return code.split('').map((digit, index) =>
    String((Number(digit) + recoveryMaskDigit(prefix, index)) % 10)
  ).join('');
}

function makeRecoverySalt() {
  const prefix = randomDigits(10);
  const code = randomDigits(8);
  return prefix + encodeRecoveryCode(prefix, code);
}

function decodeRecoveryCode(salt) {
  if (!/^\d{18}$/.test(salt)) throw new ApiError(400, '恢复盐必须是 18 位数字');
  const prefix = salt.slice(0, 10);
  const encoded = salt.slice(10);
  return encoded.split('').map((digit, index) => {
    const decoded = (Number(digit) - recoveryMaskDigit(prefix, index) + 10) % 10;
    return String(decoded);
  }).join('');
}

function formatRecoverySalt(salt) {
  return salt.replace(/(\d{6})(?=\d)/g, '$1 ');
}

function rollingRecoveryCode(salt, counter) {
  const base = Number(decodeRecoveryCode(salt));
  const value = (base + counter * 7919) % 100000000;
  return String(value).padStart(8, '0');
}

async function nextRecoveryCode(env, userId) {
  const salt = await ensureRecoverySalt(env, userId);
  const row = await env.DB.prepare(
    'SELECT counter FROM recovery_counters WHERE user_id = ?'
  ).bind(userId).first();
  const counter = (row ? row.counter : 0) + 1;
  await env.DB.prepare(`
    INSERT INTO recovery_counters (user_id, counter, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      counter = excluded.counter, updated_at = excluded.updated_at
  `).bind(userId, counter, nowSec()).run();
  return {
    salt,
    formattedSalt: formatRecoverySalt(salt),
    code: rollingRecoveryCode(salt, counter),
    counter
  };
}

async function currentRecoveryCode(env, userId) {
  const salt = await ensureRecoverySalt(env, userId);
  const row = await env.DB.prepare(
    'SELECT counter FROM recovery_counters WHERE user_id = ?'
  ).bind(userId).first();
  if (!row || row.counter < 1) return null;
  return {
    salt,
    code: rollingRecoveryCode(salt, row.counter),
    counter: row.counter
  };
}

async function ensureRecoverySalt(env, userId) {
  const existing = await env.DB.prepare(
    'SELECT salt FROM user_recovery WHERE user_id = ?'
  ).bind(userId).first();
  if (existing) return existing.salt;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const salt = makeRecoverySalt();
    try {
      await env.DB.prepare(
        'INSERT INTO user_recovery (user_id, salt, created_at) VALUES (?, ?, ?)'
      ).bind(userId, salt, nowSec()).run();
      return salt;
    } catch (err) {
      if (!String(err).includes('UNIQUE')) throw err;
      const raced = await env.DB.prepare(
        'SELECT salt FROM user_recovery WHERE user_id = ?'
      ).bind(userId).first();
      if (raced) return raced.salt;
    }
  }
  throw new ApiError(503, '恢复盐生成失败，请稍后重试');
}

function makeResetNickname(qqId) {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const bytes = randomBytes(2);
  const suffix = `${letters[bytes[0] % 26]}${letters[bytes[1] % 26]}`;
  return `abc_${suffix}_${qqId}`;
}

async function takeProfileReset(env, userId) {
  const row = await env.DB.prepare(`
    SELECT pr.id, pr.reason, pr.old_nickname, pr.old_bio, pr.new_nickname,
           pr.created_at, moderator.nickname AS reset_by_nickname
    FROM profile_resets pr
    LEFT JOIN users moderator ON moderator.id = pr.reset_by
    WHERE pr.user_id = ? AND pr.seen_at IS NULL
    ORDER BY pr.id DESC
    LIMIT 1
  `).bind(userId).first();
  if (!row) return null;
  await env.DB.prepare('UPDATE profile_resets SET seen_at = ? WHERE id = ?')
    .bind(nowSec(), row.id).run();
  return {
    reason: row.reason,
    oldNickname: row.old_nickname || '',
    oldBio: row.old_bio || '',
    newNickname: row.new_nickname,
    resetBy: row.reset_by_nickname || '平台管理员',
    createdAt: row.created_at * 1000
  };
}

async function getPlatformRole(env, userId) {
  const row = await env.DB.prepare(
    'SELECT role FROM platform_roles WHERE user_id = ?'
  ).bind(userId).first();
  return row ? row.role : 'user';
}

async function getPasswordFlag(env, userId) {
  const row = await env.DB.prepare(
    'SELECT must_change FROM password_flags WHERE user_id = ?'
  ).bind(userId).first();
  return row ? Boolean(row.must_change) : false;
}

function isDeveloper(user) {
  return Boolean(user && user.role === 'developer');
}

function isStaff(user) {
  return Boolean(user && (user.role === 'admin' || user.role === 'developer'));
}

function requireStaff(ctx) {
  const user = requireAuth(ctx);
  if (!isStaff(user)) throw new ApiError(403, '需要平台管理员权限');
  return user;
}

function requireDeveloper(ctx) {
  const user = requireAuth(ctx);
  if (!isDeveloper(user)) throw new ApiError(403, '需要开发者权限');
  return user;
}

async function isFriend(env, userId, otherId) {
  if (userId === otherId) return true;
  const row = await env.DB.prepare(
    'SELECT 1 AS ok FROM friendships WHERE user_id = ? AND friend_id = ?'
  ).bind(userId, otherId).first();
  return Boolean(row);
}

async function getActiveBan(env, userId) {
  const row = await env.DB.prepare(`
    SELECT ub.user_id, ub.reason, ub.banned_by, ub.created_at,
           be.expires_at
    FROM user_bans ub
    LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
    WHERE ub.user_id = ?
  `).bind(userId).first();
  if (!row) return null;
  if (row.expires_at && row.expires_at <= nowSec()) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM user_bans WHERE user_id = ?').bind(userId),
      env.DB.prepare('DELETE FROM ban_expirations WHERE user_id = ?').bind(userId)
    ]);
    return null;
  }
  return row;
}

async function isBanned(env, userId) {
  return getActiveBan(env, userId);
}

async function applyBan(env, userId, reason, bannedBy, expiresAt = null) {
  const now = nowSec();
  const statements = [
    env.DB.prepare(`
      INSERT INTO user_bans (user_id, reason, banned_by, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        reason = excluded.reason,
        banned_by = excluded.banned_by,
        created_at = excluded.created_at
    `).bind(userId, reason, bannedBy, now)
  ];
  if (expiresAt) {
    statements.push(env.DB.prepare(`
      INSERT INTO ban_expirations (user_id, expires_at, created_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        expires_at = excluded.expires_at,
        created_at = excluded.created_at
    `).bind(userId, expiresAt, now));
  } else {
    statements.push(env.DB.prepare(
      'DELETE FROM ban_expirations WHERE user_id = ?'
    ).bind(userId));
  }
  statements.push(env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId));
  await env.DB.batch(statements);
}

async function removeBan(env, userId) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM user_bans WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM ban_expirations WHERE user_id = ?').bind(userId)
  ]);
}

/* -------------------------------------------------------------------------- */
/* 数据查询                                                                    */
/* -------------------------------------------------------------------------- */

async function requireConversation(env, conversationId, userId) {
  const row = await env.DB.prepare(`
    SELECT c.id, c.type, c.name, c.owner_id, c.direct_key, c.created_at,
           COALESCE(c.status, 'active') AS status,
           cm.last_read_message_id
    FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
    WHERE c.id = ?
  `).bind(userId, conversationId).first();
  if (!row) throw new ApiError(404, '会话不存在或你不在该会话中');
  return row;
}

/* 个人侧可见性：清空边界 + 单条删除状态，所有消息读写都必须走这里 */
async function getClearBoundary(env, conversationId, userId) {
  if (!conversationId || !userId) return 0;
  const row = await env.DB.prepare(
    `SELECT cleared_through_message_id AS boundary
     FROM conversation_clear_states WHERE conversation_id = ? AND user_id = ?`
  ).bind(conversationId, userId).first();
  return row ? Number(row.boundary) || 0 : 0;
}

async function logChatOperation(env, {
  userId, operationType, conversationId = null, affectedCount = 0,
  status = 'success', errorCode = null
}) {
  try {
    await env.DB.prepare(`
      INSERT INTO chat_operation_logs (
        operator_user_id, operation_type, conversation_id, affected_count,
        operation_status, error_code, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      userId, operationType, conversationId, affectedCount,
      status, errorCode, nowSec()
    ).run();
  } catch (err) {
    // 审计写入失败不影响主流程，但不能把失败伪装成成功
    console.error('chat_operation_log_failed', String(err));
  }
}

function assertGroupActive(conversation) {
  if (conversation && conversation.status === 'dissolved') {
    throw new ApiError(410, '该群聊已由群主解散，无法继续操作');
  }
}

async function getMembers(env, conversationIds) {
  if (!conversationIds.length) return new Map();
  const placeholders = conversationIds.map(() => '?').join(',');
  const rows = await env.DB.prepare(`
    SELECT cm.conversation_id, cm.joined_at,
           u.id, u.qq_id, u.nickname, u.avatar_color, u.avatar_media_id
    FROM conversation_members cm
    JOIN users u ON u.id = cm.user_id
    WHERE cm.conversation_id IN (${placeholders})
    ORDER BY cm.joined_at ASC
  `).bind(...conversationIds).all();
  const list = rows.results || [];
  // 封禁状态一次性批量查（原来是每个成员一条 EXISTS 子查询）
  const banned = await loadBannedSenderIds(env, list.map((row) => row.id));
  const map = new Map();
  for (const row of list) {
    if (!map.has(row.conversation_id)) map.set(row.conversation_id, []);
    map.get(row.conversation_id).push({
      id: row.id,
      qqId: row.qq_id,
      nickname: row.nickname,
      avatarColor: row.avatar_color,
      avatarUrl: userAvatarUrl(row.id, row.avatar_media_id),
      banned: banned.has(row.id)
    });
  }
  return map;
}

/* -------------------------------------------------------------------------- */
/* 推送：设备登记 + 华为 HMS / UnifiedPush 发送                                 */
/* -------------------------------------------------------------------------- */

function pushProvider(value) {
  const provider = String(value || '').trim().toLowerCase();
  if (provider !== 'huawei' && provider !== 'unifiedpush') {
    throw new ApiError(400, 'provider 必须是 huawei 或 unifiedpush');
  }
  return provider;
}

function pushDeviceId(value) {
  const deviceId = cleanText(value, 128);
  if (!deviceId || deviceId.length < 8) {
    throw new ApiError(400, 'deviceId 参数无效');
  }
  return deviceId;
}

function pushToken(value, provider) {
  const token = cleanText(value, 8192);
  if (!token || token.length < 8) throw new ApiError(400, '推送 token 参数无效');
  // UnifiedPush endpoint 是服务端将要 POST 的地址，只允许 HTTPS，避免把 token 发到明文地址。
  if (provider === 'unifiedpush') {
    let url;
    try {
      url = new URL(token);
    } catch (err) {
      throw new ApiError(400, 'UnifiedPush endpoint 不是合法 URL');
    }
    if (url.protocol !== 'https:') {
      throw new ApiError(400, 'UnifiedPush endpoint 必须使用 HTTPS');
    }
  }
  return token;
}

function fetchWithTimeout(url, options = {}, timeoutMs = 9000) {
  let signal = options.signal;
  if (!signal && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    signal = AbortSignal.timeout(timeoutMs);
  }
  return fetch(url, signal ? { ...options, signal } : options);
}

function huaweiClickIntent(conversationId) {
  const id = String(conversationId);
  return `intent://com.lchat.app/open?conversationId=${encodeURIComponent(id)}#Intent;scheme=lchat;package=com.lchat.app;component=com.lchat.app/.MainActivity;S.conversationId=${id};end`;
}

async function getHmsAccessToken(env) {
  const clientId = String(env.HMS_CLIENT_ID || '').trim();
  const clientSecret = String(env.HMS_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) throw new Error('HMS 服务端未配置');
  const now = Date.now();
  if (
    hmsTokenCache.clientId === clientId
    && hmsTokenCache.token
    && hmsTokenCache.expiresAt > now + 60_000
  ) {
    return hmsTokenCache.token;
  }
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: clientId,
    client_secret: clientSecret
  });
  const response = await fetchWithTimeout(HMS_OAUTH_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw new Error(`HMS OAuth 失败（HTTP ${response.status}）`);
  }
  const expiresIn = Math.max(300, Number(data.expires_in || 3600));
  hmsTokenCache = {
    clientId,
    token: data.access_token,
    expiresAt: now + (expiresIn - 120) * 1000
  };
  return hmsTokenCache.token;
}

async function sendHuaweiPush(env, tokens, conversationId, messageId) {
  if (!tokens.length) return;
  const clientId = String(env.HMS_CLIENT_ID || '').trim();
  const accessToken = await getHmsAccessToken(env);
  const intent = huaweiClickIntent(conversationId);
  for (let offset = 0; offset < tokens.length; offset += 1000) {
    const chunk = tokens.slice(offset, offset + 1000);
    const body = {
      validate_only: false,
      message: {
        notification: { title: PUSH_TITLE, body: PUSH_BODY },
        android: {
          notification: {
            title: PUSH_TITLE,
            body: PUSH_BODY,
            channel_id: 'lchat_messages',
            click_action: { type: 1, intent }
          }
        },
        token: chunk
      }
    };
    const response = await fetchWithTimeout(
      `${HMS_PUSH_URL}/${encodeURIComponent(clientId)}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json; charset=utf-8'
        },
        body: JSON.stringify(body)
      }
    );
    const data = await response.json().catch(() => ({}));
    if (!response.ok || (String(data.code) !== '80000000' && String(data.code) !== '80100000')) {
      // 不打印 token / 用户信息；HMS 的 msg 里可能带 illegal_tokens，连 msg 也不打。
      console.warn('[push:huawei]', response.status, data.code || '-', messageId);
    }
  }
}

async function sendUnifiedPush(endpoints, conversationId, messageId) {
  if (!endpoints.length) return;
  const body = JSON.stringify({
    v: 1,
    type: 'lchat_message',
    conversationId,
    messageId
  });
  await Promise.allSettled(endpoints.map(async (endpoint) => {
    let host = '';
    try { host = new URL(endpoint).host; } catch { /* endpoint 已在注册时校验 */ }
    const response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        title: PUSH_TITLE,
        priority: '4',
        tags: 'speech_balloon',
        // 如果分发器直接展示通知，点击也能回到 LChat 对应会话。
        click: `lchat://open?conversationId=${encodeURIComponent(conversationId)}`
      },
      body
    });
    if (!response.ok) {
      console.warn('[push:unifiedpush]', host, response.status, messageId);
    }
  }));
}

async function getPushTargets(env, conversationId, senderId) {
  const rows = await env.DB.prepare(`
    SELECT pd.provider, pd.token
    FROM conversation_members cm
    JOIN push_devices pd ON pd.user_id = cm.user_id
    JOIN sessions s ON s.user_id = pd.user_id
      AND s.status = 'active'
    WHERE cm.conversation_id = ?
      AND cm.user_id != ?
      AND pd.enabled = 1
      AND pd.invalid_at IS NULL
  `).bind(conversationId, senderId).all();
  return rows.results || [];
}

async function sendPushNotifications(env, conversationId, messageId) {
  const targets = await getPushTargets(env, conversationId, messageId.senderId);
  if (!targets.length) return;
  const huaweiTokens = [];
  const unifiedEndpoints = [];
  const seen = new Set();
  for (const target of targets) {
    const token = String(target.token || '');
    if (!token || seen.has(token)) continue;
    seen.add(token);
    if (target.provider === 'huawei') huaweiTokens.push(token);
    else if (target.provider === 'unifiedpush') unifiedEndpoints.push(token);
  }
  const jobs = [];
  if (huaweiTokens.length) {
    jobs.push(sendHuaweiPush(env, huaweiTokens, conversationId, messageId.id));
  }
  if (unifiedEndpoints.length) {
    jobs.push(sendUnifiedPush(unifiedEndpoints, conversationId, messageId.id));
  }
  const results = await Promise.allSettled(jobs);
  for (const result of results) {
    if (result.status === 'rejected') {
      // 推送失败绝不能冒泡到聊天接口；只保留脱敏错误。
      console.warn('[push] provider failed', result.reason && result.reason.message);
    }
  }
}

function queueNewMessagePush(ctx, conversationId, message, senderId) {
  if (!conversationId || !message || !message.id) return;
  const actualSenderId = senderId || (message.sender && message.sender.id);
  if (!actualSenderId) return;
  const task = sendPushNotifications(ctx.env, conversationId, {
    id: message.id,
    senderId: actualSenderId
  }).catch((err) => {
    console.warn('[push] notify failed', err && err.message);
  });
  if (ctx.waitUntil) ctx.waitUntil(task);
  else void task;
}

async function handleRegisterPushDevice(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const provider = pushProvider(body.provider);
  const deviceId = pushDeviceId(body.deviceId);
  const token = pushToken(body.token, provider);
  if (provider === 'huawei' && (!ctx.env.HMS_CLIENT_ID || !ctx.env.HMS_CLIENT_SECRET)) {
    throw new ApiError(503, '华为推送服务端未配置', { code: 'HMS_NOT_CONFIGURED' });
  }
  const now = nowSec();
  await ctx.env.DB.prepare(`
    INSERT INTO push_devices (
      user_id, device_id, provider, token, enabled,
      created_at, token_updated_at, last_seen_at, invalid_at
    )
    VALUES (?, ?, ?, ?, 1, ?, ?, ?, NULL)
    ON CONFLICT(device_id) DO UPDATE SET
      user_id = excluded.user_id,
      provider = excluded.provider,
      token = excluded.token,
      enabled = 1,
      token_updated_at = excluded.token_updated_at,
      last_seen_at = excluded.last_seen_at,
      invalid_at = NULL
  `).bind(user.id, deviceId, provider, token, now, now, now).run();
  return json({ ok: true, provider, registeredAt: now });
}

async function handleUnregisterPushDevice(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const deviceId = pushDeviceId(body.deviceId);
  await ctx.env.DB.prepare(
    'DELETE FROM push_devices WHERE user_id = ? AND device_id = ?'
  ).bind(user.id, deviceId).run();
  return json({ ok: true });
}

async function handleListPushDevices(ctx) {
  const user = requireAuth(ctx);
  const rows = await ctx.env.DB.prepare(`
    SELECT provider, enabled, token_updated_at, last_seen_at
    FROM push_devices
    WHERE user_id = ?
    ORDER BY token_updated_at DESC
    LIMIT 20
  `).bind(user.id).all();
  return json({
    ok: true,
    devices: (rows.results || []).map((row) => ({
      provider: row.provider,
      enabled: Boolean(row.enabled),
      updatedAt: row.token_updated_at,
      lastSeenAt: row.last_seen_at
    }))
  });
}

async function listConversations(env, userId, { slim = false } = {}) {
  // 原来用「GROUP BY conversation_id + MAX(id)」求每个会话的最后一条消息，
  // 这会把整张 messages 表扫一遍（D1 按 rows_read 计费，轮询一次就爆量）。
  // 改成按 (conversation_id, id) 索引做相关子查询求 MAX(id)，每个会话只读 1~2 行；
  // 并且让驱动表变成 conversation_members（命中 idx_members_user），不再从 conversations 全表起手。
  const rows = await env.DB.prepare(`
    SELECT c.id, c.type, c.name, c.owner_id, c.created_at, c.updated_at,
           COALESCE(c.status, 'active') AS status, c.dissolved_at,
           cm.last_read_message_id, cm.unread_count AS unread,
           (SELECT gc.group_no FROM group_codes gc
            WHERE gc.conversation_id = c.id) AS group_no,
           (SELECT ccs.cleared_through_message_id FROM conversation_clear_states ccs
            WHERE ccs.conversation_id = c.id AND ccs.user_id = ?1) AS clear_boundary,
           (SELECT 1 FROM message_user_states mus
            WHERE mus.message_id = c.last_message_id AND mus.user_id = ?1) AS last_hidden,
           lm.id AS last_id, lm.kind AS last_kind, lm.body AS last_body,
           mr.recalled_at AS last_recalled_at, lm.sender_id AS last_sender_id,
           lm.created_at AS last_at
    FROM conversation_members cm
    JOIN conversations c ON c.id = cm.conversation_id
    LEFT JOIN messages lm ON lm.id = c.last_message_id
    LEFT JOIN message_recalls mr ON mr.message_id = lm.id
    WHERE cm.user_id = ?1
    ORDER BY COALESCE(lm.created_at, c.created_at) DESC
    LIMIT 100
  `).bind(userId).all();

  const base = rows.results || [];
  let memberMap;
  let remarkMap;
  if (slim) {
    // 设备端只用 title / memberCount / lastMessage，不需要整份成员名单。
    // 这里只查「私聊对端」一个人（每个会话 1 行），跳过全员 JOIN 和逐人封禁判断。
    memberMap = new Map();
    remarkMap = new Map();
    const directIds = base.filter((r) => r.type === 'direct').map((r) => r.id);
    if (directIds.length) {
      const placeholders = directIds.map(() => '?').join(',');
      const peers = await env.DB.prepare(`
        SELECT cm.conversation_id, u.id, u.qq_id, u.nickname, u.avatar_color, u.avatar_media_id,
               COALESCE(fr.remark, '') AS remark
        FROM conversation_members cm
        JOIN users u ON u.id = cm.user_id
        LEFT JOIN friend_remarks fr ON fr.user_id = ? AND fr.friend_id = u.id
        WHERE cm.conversation_id IN (${placeholders}) AND cm.user_id != ?
      `).bind(userId, ...directIds, userId).all();
      for (const row of peers.results || []) {
        memberMap.set(row.conversation_id, [{
          id: row.id,
          qqId: row.qq_id,
          nickname: row.nickname,
          avatarColor: row.avatar_color,
          avatarUrl: userAvatarUrl(row.id, row.avatar_media_id),
          remark: row.remark || ''
        }]);
      }
    }
  } else {
    memberMap = await getMembers(env, base.map((r) => r.id));
    const remarkRows = await env.DB.prepare(
      'SELECT friend_id, remark FROM friend_remarks WHERE user_id = ?'
    ).bind(userId).all();
    remarkMap = new Map(
      (remarkRows.results || []).map((row) => [row.friend_id, row.remark])
    );
  }

  const sparkMap = await listSparkSnapshots(env, base, memberMap, userId, nowSec());

  return base.map((row) => {
    const members = memberMap.get(row.id) || [];
    // 设备端不渲染成员人数，slim 模式直接省掉 COUNT(*)（每个群要读一遍成员表，是轮询的主要成本之一）
    const memberCount = slim ? 0 : members.length;
    const rawPeer = row.type === 'direct'
      ? members.find((m) => m.id !== userId) || null
      : null;
    const peer = rawPeer
      ? { ...rawPeer, remark: rawPeer.remark || remarkMap.get(rawPeer.id) || '' }
      : null;
    const preview = row.last_recalled_at ? '撤回了一条消息' : (row.last_body || '');
    // 个人侧清空或单条删除后，列表预览不能继续展示已经对本人隐藏的消息
    const boundary = Number(row.clear_boundary || 0);
    const lastId = Number(row.last_id) || 0;
    const lastHidden = lastId > 0 && (lastId <= boundary || Number(row.last_hidden) === 1);

    const lastSender = row.last_sender_id
      ? members.find((m) => m.id === row.last_sender_id) || null
      : null;

    return {
      id: row.id,
      type: row.type,
      title: row.type === 'direct'
        ? (peer ? (peer.remark || peer.nickname) : '私聊')
        : (row.name || '群聊'),
      peer,
      avatarColor: row.type === 'direct'
        ? (peer ? peer.avatarColor : '#12b7f5')
        : '#5b8ff9',
      members,
      memberCount,
      ownerId: row.owner_id,
      status: row.status === 'dissolved' ? 'dissolved' : 'active',
      dissolvedAt: row.dissolved_at ? row.dissolved_at * 1000 : null,
      groupNo: row.group_no || null,
      lastMessage: lastId && !lastHidden
        ? {
            id: row.last_id,
            kind: row.last_kind,
            body: preview,
            recalled: Boolean(row.last_recalled_at),
            senderId: row.last_sender_id,
            senderName: lastSender ? lastSender.nickname : '',
            createdAt: (row.last_at || row.created_at) * 1000
          }
        : null,
      lastAt: (row.last_at || row.created_at) * 1000,
      unread: row.unread || 0,
      lastReadMessageId: row.last_read_message_id || 0,
      spark: row.type === 'direct' ? (sparkMap.get(row.id) || null) : null
    };
  });
}

function formatMessageRow(row, viewerId, bannedIds) {
  const mine = row.sender_id === viewerId;
  const recalled = Boolean(row.recalled_at);
  const now = nowSec();
  const canRecall = mine
    && !recalled
    && row.kind === 'text'
    && now - row.created_at <= 120;

  // 撤回后的重新编辑资格完全由服务端时间与数据库状态决定，前端倒计时只负责展示
  let reeditStatus = 'none';
  let reeditDeadline = null;
  if (recalled && mine) {
    if (Number(row.reedit_allowed) === 0) reeditStatus = 'unavailable';
    else if (row.reedit_used) reeditStatus = 'used';
    else if (now - row.recalled_at > 300) reeditStatus = 'expired';
    else {
      reeditStatus = 'available';
      reeditDeadline = (row.recalled_at + 300) * 1000;
    }
  }

  const replyTo = row.reply_to_message_id
    ? {
        messageId: row.reply_to_message_id,
        available: Boolean(row.reply_id),
        recalled: Boolean(row.reply_recalled_at),
        kind: row.reply_kind || 'text',
        body: row.reply_recalled_at ? '' : truncateChars(row.reply_body || '', 120),
        createdAt: row.reply_created_at ? row.reply_created_at * 1000 : null,
        sender: row.reply_id
          ? {
              id: row.reply_sender_id,
              qqId: row.reply_qq_id,
              nickname: row.reply_nickname,
              avatarColor: row.reply_avatar_color,
              banned: Boolean(bannedIds && bannedIds.has(row.reply_sender_id))
            }
          : null
      }
    : null;

  // 一条消息最多挂一个媒体文件；撤回后不再下发媒体元数据
  const media = row.media_id && !recalled
    ? {
        id: row.media_id,
        mediaType: row.media_type,
        mimeType: row.media_mime,
        fileSize: row.media_size,
        width: row.media_width || 0,
        height: row.media_height || 0,
        durationMs: row.media_duration || 0,
        moderationStatus: row.media_moderation,
        expiresAt: row.media_expires_at ? row.media_expires_at * 1000 : null
      }
    : null;

  return {
    id: row.id,
    conversationId: row.conversation_id,
    kind: row.kind,
    body: recalled ? '' : (row.body || ''),
    media,
    clientId: row.client_id || null,
    createdAt: row.created_at * 1000,
    recalled,
    recalledAt: row.recalled_at ? row.recalled_at * 1000 : null,
    canRecall,
    canEditRecall: reeditStatus === 'available',
    reeditStatus,
    reeditDeadline,
    reeditMessageId: row.reedit_message_id || null,
    reeditOfMessageId: row.reedit_of_message_id || null,
    originalBody: reeditStatus === 'available' ? (row.original_body || '') : '',
    replyTo,
    sender: {
      id: row.sender_id,
      qqId: row.qq_id,
      nickname: row.nickname,
      avatarColor: row.avatar_color,
      avatarUrl: userAvatarUrl(row.sender_id, row.avatar_media_id),
      banned: Boolean(bannedIds && bannedIds.has(row.sender_id))
    }
  };
}

const MESSAGE_SELECT = `
  SELECT m.id, m.conversation_id, m.kind, m.body, m.client_id, m.created_at,
         m.sender_id, u.qq_id, u.nickname, u.avatar_color, u.avatar_media_id,
         m.reply_to_message_id, m.reedit_of_message_id,
         mr.recalled_at, mr.original_body, mr.recalled_by,
         mr.reedit_used, mr.reedit_allowed, mr.reedit_message_id, mr.reedit_at,
         rm.id AS reply_id, rm.kind AS reply_kind, rm.body AS reply_body,
         rm.created_at AS reply_created_at, rm.sender_id AS reply_sender_id,
         ru.qq_id AS reply_qq_id, ru.nickname AS reply_nickname,
         ru.avatar_color AS reply_avatar_color,
         rmr.recalled_at AS reply_recalled_at,
         mf.id AS media_id, mf.media_type AS media_type, mf.mime_type AS media_mime,
         mf.file_size AS media_size, mf.width AS media_width, mf.height AS media_height,
         mf.duration_ms AS media_duration, mf.media_status AS media_status,
         mf.moderation_status AS media_moderation, mf.expires_at AS media_expires_at
  FROM messages m
  JOIN users u ON u.id = m.sender_id
  LEFT JOIN message_recalls mr ON mr.message_id = m.id
  LEFT JOIN messages rm ON rm.id = m.reply_to_message_id
  LEFT JOIN users ru ON ru.id = rm.sender_id
  LEFT JOIN message_recalls rmr ON rmr.message_id = rm.id
  LEFT JOIN media_files mf ON mf.id = (
    SELECT id FROM media_files WHERE message_id = m.id ORDER BY id DESC LIMIT 1
  )
`;

// 一次查出这页消息里所有「仍在封禁期」的发送者，替代原来每行一次 EXISTS 子查询（N+1）。
async function loadBannedSenderIds(env, senderIds) {
  const ids = [...new Set(senderIds)].filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) return new Set();
  const placeholders = ids.map(() => '?').join(',');
  const rows = await env.DB.prepare(`
    SELECT ub.user_id AS id
    FROM user_bans ub
    LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
    WHERE ub.user_id IN (${placeholders})
      AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
  `).bind(...ids).all();
  return new Set((rows.results || []).map((row) => row.id));
}

async function getMessageById(env, messageId, viewerId) {
  const row = await env.DB.prepare(`${MESSAGE_SELECT} WHERE m.id = ?`)
    .bind(messageId).first();
  if (!row) return null;
  const banned = await loadBannedSenderIds(env, [row.sender_id, row.reply_sender_id].filter(Boolean));
  return formatMessageRow(row, viewerId, banned);
}

async function listRecentMessageUpdates(env, conversationId, since, viewerId) {
  if (!since || since < 0) return [];
  const boundary = await getClearBoundary(env, conversationId, viewerId);
  const rows = await env.DB.prepare(`
    SELECT DISTINCT mr.message_id AS id
    FROM message_recalls mr
    JOIN messages m ON m.id = mr.message_id
    WHERE m.conversation_id = ?
      AND m.id > ?
      AND NOT EXISTS (
        SELECT 1 FROM message_user_states mus
        WHERE mus.message_id = m.id AND mus.user_id = ?
      )
      AND (mr.recalled_at >= ? OR (mr.reedit_at IS NOT NULL AND mr.reedit_at >= ?))
    ORDER BY mr.message_id DESC
    LIMIT 50
  `).bind(conversationId, boundary, viewerId, since, since).all();
  const ids = (rows.results || []).map((row) => row.id);
  if (!ids.length) return [];
  const placeholders = ids.map(() => '?').join(',');
  const messages = await env.DB.prepare(
    `${MESSAGE_SELECT} WHERE m.id IN (${placeholders}) ORDER BY m.id ASC`
  ).bind(...ids).all();
  const list = messages.results || [];
  const banned = await loadBannedSenderIds(
    env,
    list.flatMap((row) => [row.sender_id, row.reply_sender_id]).filter(Boolean)
  );
  return list.map((row) => formatMessageRow(row, viewerId, banned));
}

async function listMessages(env, conversationId, {
  limit = 40, after = null, before = null, around = null, viewerId
} = {}) {
  const safeLimit = clampInt(limit, 1, 100, 40);
  // 个人侧可见性过滤：清空边界之前、以及被本人选择性删除的消息，一律不下发。
  // 只影响 viewerId 自己，不改变其他成员的可见状态。
  const boundary = await getClearBoundary(env, conversationId, viewerId);
  const visibleFilter = `
    AND m.id > ?
    AND NOT EXISTS (
      SELECT 1 FROM message_user_states mus
      WHERE mus.message_id = m.id AND mus.user_id = ?
    )`;
  let rows;
  let reverse = true;
  if (around !== null) {
    // 点击引用跳转时使用：以原消息为中心，前后各取一部分，避免整页重置后找不到上下文
    const half = Math.max(5, Math.floor(safeLimit / 2));
    const older = await env.DB.prepare(`
      ${MESSAGE_SELECT}
      WHERE m.conversation_id = ? AND m.id <= ? ${visibleFilter}
      ORDER BY m.id DESC LIMIT ?
    `).bind(conversationId, around, boundary, viewerId, half + 1).all();
    const newer = await env.DB.prepare(`
      ${MESSAGE_SELECT}
      WHERE m.conversation_id = ? AND m.id > ? ${visibleFilter}
      ORDER BY m.id ASC LIMIT ?
    `).bind(conversationId, around, boundary, viewerId, Math.max(1, safeLimit - half)).all();
    rows = {
      results: (older.results || []).reverse().concat(newer.results || [])
    };
    reverse = false;
  } else if (after !== null) {
    rows = await env.DB.prepare(`
      ${MESSAGE_SELECT}
      WHERE m.conversation_id = ? AND m.id > ? ${visibleFilter}
      ORDER BY m.id ASC LIMIT ?
    `).bind(conversationId, after, boundary, viewerId, safeLimit).all();
    reverse = false;
  } else if (before !== null) {
    rows = await env.DB.prepare(`
      ${MESSAGE_SELECT}
      WHERE m.conversation_id = ? AND m.id < ? ${visibleFilter}
      ORDER BY m.id DESC LIMIT ?
    `).bind(conversationId, before, boundary, viewerId, safeLimit).all();
  } else {
    rows = await env.DB.prepare(`
      ${MESSAGE_SELECT}
      WHERE m.conversation_id = ? ${visibleFilter}
      ORDER BY m.id DESC LIMIT ?
    `).bind(conversationId, boundary, viewerId, safeLimit).all();
  }
  const list = rows.results || [];
  const banned = await loadBannedSenderIds(
    env,
    list.flatMap((row) => [row.sender_id, row.reply_sender_id]).filter(Boolean)
  );
  const mapped = list.map((row) => formatMessageRow(row, viewerId, banned));
  return reverse ? mapped.reverse() : mapped;
}

async function insertMessage(env, {
  conversationId, senderId, kind, body, clientId = null, replyToMessageId = null
}) {
  const now = nowSec();
  const result = await env.DB.prepare(`
    INSERT INTO messages (
      conversation_id, sender_id, kind, body, client_id, created_at, reply_to_message_id
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    conversationId, senderId, kind, body, clientId, now, replyToMessageId
  ).run();
  // 未读数在写消息时就累加（排除发送者自己），同时把会话的最后一条消息 id 落库，
  // 轮询时直接读列/读主键，不再每轮 MAX(id) 探一次消息索引、COUNT 一遍消息。
  await env.DB.batch([
    env.DB.prepare('UPDATE conversations SET updated_at = ?, last_message_id = ? WHERE id = ?')
      .bind(now, result.meta.last_row_id, conversationId),
    env.DB.prepare(`UPDATE conversation_members SET unread_count = unread_count + 1
      WHERE conversation_id = ? AND user_id != ?`)
      .bind(conversationId, senderId)
  ]);
  return result.meta.last_row_id;
}

function directKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

async function ensureDirectConversation(env, userA, userB) {
  const key = directKey(userA, userB);
  let conversation = await env.DB.prepare(
    'SELECT id FROM conversations WHERE direct_key = ?'
  ).bind(key).first();
  if (!conversation) {
    const now = nowSec();
    await env.DB.prepare(`
      INSERT OR IGNORE INTO conversations (type, name, owner_id, direct_key, created_at, updated_at)
      VALUES ('direct', '', NULL, ?, ?, ?)
    `).bind(key, now, now).run();
    conversation = await env.DB.prepare(
      'SELECT id FROM conversations WHERE direct_key = ?'
    ).bind(key).first();
  }
  if (!conversation) throw new ApiError(500, '创建会话失败');
  await env.DB.batch([
    env.DB.prepare(
      'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)'
    ).bind(conversation.id, userA, nowSec()),
    env.DB.prepare(
      'INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)'
    ).bind(conversation.id, userB, nowSec())
  ]);
  return conversation.id;
}

async function listFriendRequests(env, userId) {
  // 原来 WHERE (from_user_id = ? OR to_user_id = ?) 的 OR 会让 SQLite 放弃
  // idx_friend_requests_to / idx_friend_requests_from 两个索引，退化成扫全表。
  // 拆成两段 UNION ALL，各自命中 (user_id, status) 索引；封禁状态改为一次性批量查。
  const selectCore = `
    SELECT fr.id, fr.message, fr.status, fr.created_at,
           fr.from_user_id, fr.to_user_id,
           uf.id AS from_id, uf.qq_id AS from_qq_id, uf.nickname AS from_nickname,
           uf.avatar_color AS from_avatar_color,
           ut.id AS to_id, ut.qq_id AS to_qq_id, ut.nickname AS to_nickname,
           ut.avatar_color AS to_avatar_color
    FROM friend_requests fr
    JOIN users uf ON uf.id = fr.from_user_id
    JOIN users ut ON ut.id = fr.to_user_id
  `;
  const rows = await env.DB.prepare(`
    ${selectCore}
    WHERE fr.status = 'pending' AND fr.to_user_id = ?1
    UNION ALL
    ${selectCore}
    WHERE fr.status = 'pending' AND fr.from_user_id = ?1
    ORDER BY 4 DESC
  `).bind(userId).all();

  const list = rows.results || [];
  const banned = await loadBannedSenderIds(
    env, list.flatMap((row) => [row.from_id, row.to_id])
  );

  return list.map((row) => {
    const incoming = row.to_user_id === userId;
    const other = incoming
      ? {
          id: row.from_id, qqId: row.from_qq_id,
          nickname: row.from_nickname, avatarColor: row.from_avatar_color,
          banned: banned.has(row.from_id)
        }
      : {
          id: row.to_id, qqId: row.to_qq_id,
          nickname: row.to_nickname, avatarColor: row.to_avatar_color,
          banned: banned.has(row.to_id)
        };
    return {
      id: row.id,
      direction: incoming ? 'incoming' : 'outgoing',
      message: row.message || '',
      status: row.status,
      createdAt: row.created_at * 1000,
      user: other
    };
  });
}

async function listFriends(env, userId) {
  const rows = await env.DB.prepare(`
    SELECT u.id, u.qq_id, u.nickname, u.avatar_color, u.avatar_media_id, u.bio, f.created_at,
           r.remark,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = u.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS banned
    FROM friendships f
    JOIN users u ON u.id = f.friend_id
    LEFT JOIN friend_remarks r ON r.user_id = ? AND r.friend_id = u.id
    WHERE f.user_id = ?
    ORDER BY COALESCE(r.remark, u.nickname) COLLATE NOCASE ASC
  `).bind(userId, userId).all();

  const convRows = await env.DB.prepare(`
    SELECT c.id, c.direct_key
    FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
    WHERE c.type = 'direct'
  `).bind(userId).all();
  const conversationByKey = new Map(
    (convRows.results || []).map((row) => [row.direct_key, row.id])
  );

  return (rows.results || []).map((row) => ({
    id: row.id,
    qqId: row.qq_id,
    nickname: row.nickname,
    avatarColor: row.avatar_color,
    avatarUrl: userAvatarUrl(row.id, row.avatar_media_id),
    bio: row.bio || '',
    remark: row.remark || '',
    banned: Boolean(row.banned),
    friendSince: row.created_at * 1000,
    conversationId: conversationByKey.get(directKey(userId, row.id)) || null
  }));
}

/* -------------------------------------------------------------------------- */
/* 请求辅助                                                                    */
/* -------------------------------------------------------------------------- */

async function readJson(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!type.includes('application/json')) {
    throw new ApiError(415, '请求格式必须是 JSON');
  }
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, '请求内容不是有效的 JSON');
  }
}

function assertSameOrigin(request) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
  const origin = request.headers.get('Origin');
  if (!origin) return;
  try {
    if (new URL(origin).origin !== new URL(request.url).origin) {
      throw new ApiError(403, '跨站请求已被拒绝');
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw new ApiError(403, '请求来源无效');
  }
}

function requireAuth(ctx) {
  if (!ctx.auth) throw new ApiError(401, '登录已过期，请重新登录');
  return ctx.auth.user;
}

function optionsResponse() {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400'
    }
  });
}

/* -------------------------------------------------------------------------- */
/* 登录限流（单实例内存，挡一下暴力破解）                                       */
/* -------------------------------------------------------------------------- */

const loginBuckets = new Map();
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 12;

function loginBucketKey(request, qqId) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  return `${ip}|${qqId}`;
}

function checkLoginRate(request, qqId) {
  const key = loginBucketKey(request, qqId);
  const now = Date.now();
  const bucket = loginBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    loginBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    if (loginBuckets.size > 5000) {
      for (const [k, v] of loginBuckets) {
        if (v.resetAt < now) loginBuckets.delete(k);
      }
    }
    return;
  }
  bucket.count += 1;
  if (bucket.count > LOGIN_MAX_ATTEMPTS) {
    throw new ApiError(429, '尝试次数过多，请 10 分钟后再试');
  }
}

function clearLoginRate(request, qqId) {
  loginBuckets.delete(loginBucketKey(request, qqId));
}

const resetBuckets = new Map();

function checkResetRate(request, qqId) {
  const key = loginBucketKey(request, qqId);
  const now = Date.now();
  const bucket = resetBuckets.get(key);
  if (!bucket || bucket.resetAt < now) {
    resetBuckets.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return;
  }
  bucket.count += 1;
  if (bucket.count > LOGIN_MAX_ATTEMPTS) {
    throw new ApiError(429, '找回密码尝试次数过多，请稍后再试');
  }
}

function clearResetRate(request, qqId) {
  resetBuckets.delete(loginBucketKey(request, qqId));
}

/* -------------------------------------------------------------------------- */
/* 路由处理                                                                    */
/* -------------------------------------------------------------------------- */

async function handleRegister(ctx) {
  const body = await readJson(ctx.request);
  const nickname = requireText(body.nickname, '昵称', 1, 20);
  const password = String(body.password ?? '');
  if (nickname.length > 40 || byteLength(nickname) > 120) {
    throw new ApiError(400, '昵称过长');
  }
  if (password.length < 6) throw new ApiError(400, '密码至少需要 6 位');
  if (password.length > 72) throw new ApiError(400, '密码不能超过 72 位');

  let qqId = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = String(10000000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90000000));
    const exists = await ctx.env.DB.prepare('SELECT 1 FROM users WHERE qq_id = ?')
      .bind(candidate).first();
    if (!exists) { qqId = candidate; break; }
  }
  if (!qqId) throw new ApiError(503, '注册人数较多，请稍后重试');

  const { pbkdf2Iterations } = cfg(ctx.env);
  const passwordHash = await makePasswordHash(password, pbkdf2Iterations);
  const now = nowSec();
  const avatarColor = randomAvatarColor(qqId);
  let userId;
  try {
    const result = await ctx.env.DB.prepare(`
      INSERT INTO users (qq_id, nickname, password_hash, avatar_color, bio, created_at)
      VALUES (?, ?, ?, ?, '', ?)
    `).bind(qqId, nickname, passwordHash, avatarColor, now).run();
    userId = result.meta.last_row_id;
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new ApiError(409, '账号创建冲突，请重试');
    throw err;
  }

  // 所有新账号自动添加开发者为好友
  const developer = await ctx.env.DB.prepare(
    "SELECT id FROM users WHERE qq_id = '58898622'"
  ).first();
  if (developer && developer.id !== userId) {
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        'INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)'
      ).bind(userId, developer.id, now),
      ctx.env.DB.prepare(
        'INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)'
      ).bind(developer.id, userId, now)
    ]);
  }

  const recoverySalt = await ensureRecoverySalt(ctx.env, userId);
  const device = await resolveDeviceInfo(ctx.request, body);
  const token = await createSession(ctx.env, userId, device);
  const row = await ctx.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(userId).first();
  return json(
    {
      ok: true,
      user: {
        ...publicUser(row),
        role: 'user',
        mustChangePassword: false,
        recoverySalt
      },
      justRegistered: true
    },
    201,
    { 'Set-Cookie': sessionCookie(token, new URL(ctx.request.url)) }
  );
}

async function handleLogin(ctx) {
  const body = await readJson(ctx.request);
  const qqId = cleanText(body.qqId, 20);
  const password = String(body.password ?? '');
  if (!qqId || !password) throw new ApiError(400, '请输入账号和密码');
  checkLoginRate(ctx.request, qqId);

  const row = await ctx.env.DB.prepare('SELECT * FROM users WHERE qq_id = ?')
    .bind(qqId).first();
  const valid = row ? await verifyPassword(password, row.password_hash) : false;
  if (!valid) throw new ApiError(401, '账号或密码错误');
  const ban = await isBanned(ctx.env, row.id);
  if (ban) {
    throw new ApiError(403, '账号已被封禁', {
      banReason: ban.reason || '违反平台规则',
      banExpiresAt: ban.expires_at ? ban.expires_at * 1000 : null
    });
  }

  const device = await resolveDeviceInfo(ctx.request, body);
  const blocked = await findLoginBlock(ctx.env, row.id, device.deviceId, device.ip);
  if (blocked) {
    await writeLoginAudit(
      ctx.env, row.id, 'login_blocked', device,
      `${blocked.block_type}:${blocked.block_value} ${blocked.reason || ''}`.trim()
    );
    throw new ApiError(403, '该设备已被你禁止登录此账号', {
      code: 'LOGIN_BLOCKED',
      blockType: blocked.block_type,
      reason: blocked.reason || ''
    });
  }

  clearLoginRate(ctx.request, qqId);
  const role = await getPlatformRole(ctx.env, row.id);
  const mustChangePassword = await getPasswordFlag(ctx.env, row.id);
  const recoverySalt = await ensureRecoverySalt(ctx.env, row.id);
  const token = await createSession(ctx.env, row.id, device);
  await writeLoginAudit(ctx.env, row.id, 'login', device, '密码登录成功');
  return json(
    {
      ok: true,
      user: { ...publicUser(row), role, mustChangePassword, recoverySalt },
      deviceId: device.deviceId
    },
    200,
    { 'Set-Cookie': sessionCookie(token, new URL(ctx.request.url)) }
  );
}

async function handleLogout(ctx) {
  if (ctx.auth) {
    const now = nowSec();
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(`
        UPDATE sessions
        SET status = 'logged_out', revoked_at = ?, revoked_reason = 'logout'
        WHERE id = ?
      `).bind(now, ctx.auth.sessionId),
      ctx.env.DB.prepare(`
        UPDATE users SET current_session_id = 0
        WHERE id = ? AND current_session_id = ?
      `).bind(ctx.auth.user.id, ctx.auth.sessionId),
      // 退出登录后立刻停止向这台设备推送，避免下一位登录者收到上一位账号的通知。
      ctx.env.DB.prepare(
        'DELETE FROM push_devices WHERE user_id = ? AND device_id = ?'
      ).bind(ctx.auth.user.id, ctx.auth.deviceId || '')
    ]);
    await writeLoginAudit(ctx.env, ctx.auth.user.id, 'logout', ctx.auth, '主动退出登录');
  }
  return json(
    { ok: true },
    200,
    { 'Set-Cookie': clearSessionCookie(new URL(ctx.request.url)) }
  );
}

async function handleUpdateMe(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const sets = [];
  const values = [];
  if (body.nickname !== undefined) {
    sets.push('nickname = ?');
    values.push(requireText(body.nickname, '昵称', 1, 20));
  }
  if (body.bio !== undefined) {
    sets.push('bio = ?');
    values.push(cleanText(body.bio, 80));
  }
  if (body.avatarColor !== undefined) {
    const color = String(body.avatarColor);
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) throw new ApiError(400, '头像颜色格式不正确');
    sets.push('avatar_color = ?');
    values.push(color.toLowerCase());
  }
  if (!sets.length) throw new ApiError(400, '没有要修改的内容');
  values.push(user.id);
  await ctx.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`)
    .bind(...values).run();
  const row = await ctx.env.DB.prepare('SELECT * FROM users WHERE id = ?')
    .bind(user.id).first();
  return json({
    ok: true,
    user: {
      ...publicUser(row),
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      recoverySalt: user.recoverySalt || await ensureRecoverySalt(ctx.env, user.id)
    }
  });
}

async function handleDeleteMe(ctx) {
  const user = requireAuth(ctx);
  if (isDeveloper(user)) throw new ApiError(403, '开发者账号不能注销');
  const body = await readJson(ctx.request);
  const password = String(body.password ?? '');
  if (!password) throw new ApiError(400, '请输入密码确认注销');
  const row = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(user.id).first();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    throw new ApiError(400, '密码不正确');
  }

  const ownedGroups = await ctx.env.DB.prepare(`
    SELECT c.id FROM conversations c
    WHERE c.type = 'group' AND c.owner_id = ?
  `).bind(user.id).all();
  for (const group of ownedGroups.results || []) {
    const admin = await ctx.env.DB.prepare(`
      SELECT ga.user_id FROM group_admins ga
      JOIN conversation_members cm ON cm.conversation_id = ga.conversation_id
        AND cm.user_id = ga.user_id
      WHERE ga.conversation_id = ? AND ga.user_id != ?
      ORDER BY ga.created_at ASC LIMIT 1
    `).bind(group.id, user.id).first();
    let next = admin;
    if (!next) {
      next = await ctx.env.DB.prepare(`
        SELECT user_id FROM conversation_members
        WHERE conversation_id = ? AND user_id != ?
        ORDER BY joined_at ASC LIMIT 1
      `).bind(group.id, user.id).first();
    }
    if (next) {
      await ctx.env.DB.prepare('UPDATE conversations SET owner_id = ? WHERE id = ?')
        .bind(next.user_id, group.id).run();
    } else {
      await ctx.env.DB.prepare('DELETE FROM conversations WHERE id = ?')
        .bind(group.id).run();
    }
  }

  const directRows = await ctx.env.DB.prepare(`
    SELECT c.id FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id
    WHERE c.type = 'direct' AND cm.user_id = ?
  `).bind(user.id).all();
  for (const direct of directRows.results || []) {
    await ctx.env.DB.prepare('DELETE FROM conversations WHERE id = ?')
      .bind(direct.id).run();
  }

  await ctx.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id).run();
  return json(
    { ok: true },
    200,
    { 'Set-Cookie': clearSessionCookie(new URL(ctx.request.url)) }
  );
}

async function handleChangePassword(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const currentPassword = String(body.currentPassword ?? '');
  const newPassword = String(body.newPassword ?? '');
  if (!currentPassword) throw new ApiError(400, '请输入当前密码');
  if (newPassword.length < 6) throw new ApiError(400, '新密码至少需要 6 位');
  if (newPassword.length > 72) throw new ApiError(400, '新密码不能超过 72 位');
  if (newPassword === currentPassword) throw new ApiError(400, '新密码不能和当前密码相同');

  const row = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(user.id).first();
  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    throw new ApiError(400, '当前密码不正确');
  }

  const { pbkdf2Iterations } = cfg(ctx.env);
  const passwordHash = await makePasswordHash(newPassword, pbkdf2Iterations);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .bind(passwordHash, user.id),
    ctx.env.DB.prepare(`
      INSERT INTO password_flags (user_id, must_change, updated_at)
      VALUES (?, 0, ?)
      ON CONFLICT(user_id) DO UPDATE SET must_change = 0, updated_at = excluded.updated_at
    `).bind(user.id, nowSec()),
    ctx.env.DB.prepare(`
      UPDATE sessions
      SET status = 'revoked', revoked_at = ?, revoked_reason = 'password_changed'
      WHERE user_id = ? AND id != ? AND status = 'active'
    `).bind(nowSec(), user.id, ctx.auth.sessionId)
  ]);

  return json({
    ok: true,
    user: {
      ...publicUser(row),
      role: user.role,
      mustChangePassword: false,
      recoverySalt: user.recoverySalt || await ensureRecoverySalt(ctx.env, user.id)
    }
  });
}

/* -------------------------------------------------------------------------- */
/* 登录设备管理                                                                */
/* -------------------------------------------------------------------------- */

function devicePublicRow(row, currentSessionId) {
  return {
    id: row.id,
    deviceName: row.device_name || (row.device_id ? '未知设备' : '旧版会话'),
    userAgent: row.user_agent || '',
    ip: maskIp(row.ip),
    loginAt: row.login_at || row.created_at,
    lastActiveAt: row.last_active_at || row.created_at,
    status: row.status,
    revokedReason: row.revoked_reason || '',
    isCurrent: row.id === currentSessionId,
    canBlockDevice: Boolean(row.device_id),
    canBlockIp: Boolean(row.ip),
    isLegacy: !row.device_id
  };
}

async function listBlocklistRows(env, userId) {
  const result = await env.DB.prepare(`
    SELECT b.id, b.block_type, b.block_value, b.reason, b.created_at,
           (
             SELECT s.device_name FROM sessions s
             WHERE s.user_id = b.user_id AND s.device_id = b.block_value
             ORDER BY s.id DESC LIMIT 1
           ) AS device_name
    FROM login_blocklist b
    WHERE b.user_id = ?
    ORDER BY b.id DESC
    LIMIT 100
  `).bind(userId).all();
  return (result.results || []).map((row) => ({
    id: row.id,
    blockType: row.block_type,
    value: row.block_type === 'ip'
      ? maskIp(row.block_value)
      : (row.device_name || '未知设备'),
    reason: row.reason || '',
    createdAt: row.created_at
  }));
}

async function handleListDevices(ctx) {
  const user = requireAuth(ctx);
  const now = nowSec();
  const result = await ctx.env.DB.prepare(`
    SELECT id, device_id, device_name, user_agent, ip, created_at,
           login_at, last_active_at, status, revoked_at, revoked_reason
    FROM sessions
    WHERE user_id = ? AND (status = 'active' OR created_at >= ?)
    ORDER BY CASE WHEN status = 'active' THEN 0 ELSE 1 END,
             last_active_at DESC, id DESC
    LIMIT 100
  `).bind(user.id, now - 90 * 86400).all();
  return json({
    ok: true,
    currentSessionId: ctx.auth.sessionId,
    devices: (result.results || []).map((row) => devicePublicRow(row, ctx.auth.sessionId)),
    blocklist: await listBlocklistRows(ctx.env, user.id)
  });
}

async function handleListBlocklist(ctx) {
  const user = requireAuth(ctx);
  return json({ ok: true, blocklist: await listBlocklistRows(ctx.env, user.id) });
}

async function requireOwnSession(ctx, sessionId) {
  const user = requireAuth(ctx);
  const row = await ctx.env.DB.prepare(`
    SELECT id, user_id, device_id, device_name, ip, status
    FROM sessions WHERE id = ? AND user_id = ?
  `).bind(sessionId, user.id).first();
  if (!row) throw new ApiError(404, '设备不存在或不属于当前账号', { code: 'DEVICE_NOT_FOUND' });
  return row;
}

async function handleRevokeDevice(ctx, sessionId) {
  const user = requireAuth(ctx);
  const row = await requireOwnSession(ctx, sessionId);
  const now = nowSec();
  const statements = [
    ctx.env.DB.prepare(`
      UPDATE sessions
      SET status = 'revoked', revoked_at = ?, revoked_reason = 'device_revoked'
      WHERE id = ? AND user_id = ? AND status = 'active'
    `).bind(now, row.id, user.id)
  ];
  if (row.device_id) {
    statements.push(ctx.env.DB.prepare(
      'DELETE FROM push_devices WHERE user_id = ? AND device_id = ?'
    ).bind(user.id, row.device_id));
  }
  const loggedOut = row.id === ctx.auth.sessionId;
  if (loggedOut) {
    statements.push(ctx.env.DB.prepare(
      'UPDATE users SET current_session_id = 0 WHERE id = ? AND current_session_id = ?'
    ).bind(user.id, row.id));
  }
  await ctx.env.DB.batch(statements);
  await writeLoginAudit(ctx.env, user.id, 'revoke_device', ctx.auth, `session=${row.id}`);
  return json(
    { ok: true, loggedOut },
    200,
    loggedOut ? { 'Set-Cookie': clearSessionCookie(new URL(ctx.request.url)) } : {}
  );
}

async function handleBlockDevice(ctx, sessionId) {
  const user = requireAuth(ctx);
  const row = await requireOwnSession(ctx, sessionId);
  const body = await readJson(ctx.request);
  const includeIp = Boolean(body.includeIp);

  if (!row.device_id && !(includeIp && row.ip)) {
    throw new ApiError(400, '该会话没有可识别的设备信息，无法禁止登录');
  }

  const isCurrent = row.id === ctx.auth.sessionId
    || (row.device_id && row.device_id === ctx.auth.deviceId);
  const blocksCurrentIp = includeIp && row.ip && row.ip === ctx.auth.ip;
  if ((isCurrent || blocksCurrentIp) && body.confirmCurrent !== true) {
    throw new ApiError(400, '禁止当前设备或当前 IP 需要二次确认', {
      code: 'CONFIRM_REQUIRED'
    });
  }

  const reason = cleanText(body.reason, 80) || '用户在登录设备管理中禁止';
  const now = nowSec();
  const statements = [];
  if (row.device_id) {
    statements.push(ctx.env.DB.prepare(`
      INSERT INTO login_blocklist (user_id, block_type, block_value, reason, created_at)
      VALUES (?, 'device', ?, ?, ?)
      ON CONFLICT(user_id, block_type, block_value)
      DO UPDATE SET reason = excluded.reason
    `).bind(user.id, row.device_id, reason, now));
  }
  if (includeIp && row.ip) {
    statements.push(ctx.env.DB.prepare(`
      INSERT INTO login_blocklist (user_id, block_type, block_value, reason, created_at)
      VALUES (?, 'ip', ?, ?, ?)
      ON CONFLICT(user_id, block_type, block_value)
      DO UPDATE SET reason = excluded.reason
    `).bind(user.id, row.ip, reason, now));
  }
  // 禁止登录后立刻踢掉这个设备上所有活着的会话
  statements.push(ctx.env.DB.prepare(`
    UPDATE sessions
    SET status = 'revoked', revoked_at = ?, revoked_reason = 'device_revoked'
    WHERE user_id = ? AND status = 'active' AND (
      id = ? OR (device_id != '' AND device_id = ?)
    )
  `).bind(now, user.id, row.id, row.device_id || ''));
  if (isCurrent) {
    statements.push(ctx.env.DB.prepare(
      'UPDATE users SET current_session_id = 0 WHERE id = ? AND current_session_id = ?'
    ).bind(user.id, ctx.auth.sessionId));
  }
  if (row.device_id) {
    statements.push(ctx.env.DB.prepare(
      'DELETE FROM push_devices WHERE user_id = ? AND device_id = ?'
    ).bind(user.id, row.device_id));
  }
  await ctx.env.DB.batch(statements);
  await writeLoginAudit(
    ctx.env, user.id, 'block_device', ctx.auth,
    `session=${row.id} device=${row.device_id || '-'} ip=${includeIp ? (row.ip || '-') : '-'}`
  );
  return json(
    { ok: true, loggedOut: isCurrent },
    200,
    isCurrent ? { 'Set-Cookie': clearSessionCookie(new URL(ctx.request.url)) } : {}
  );
}

async function handleCreateBlock(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const blockType = String(body.blockType || '').trim();
  if (!['ip', 'device'].includes(blockType)) {
    throw new ApiError(400, '禁止类型只能是 ip 或 device', { code: 'INVALID_BLOCK_TYPE' });
  }
  const rawValue = String(body.blockValue || '').trim();
  const blockValue = blockType === 'device' ? normalizeDeviceId(rawValue) : rawValue;
  if (blockType === 'device' && !blockValue) {
    throw new ApiError(400, '设备 ID 格式不正确', { code: 'INVALID_BLOCK_VALUE' });
  }
  if (blockType === 'ip' && !isIpAddress(blockValue)) {
    throw new ApiError(400, 'IP 地址格式不正确', { code: 'INVALID_BLOCK_VALUE' });
  }

  const currentDevice = ctx.auth.deviceId && ctx.auth.deviceId === blockValue;
  const currentIp = ctx.auth.ip && ctx.auth.ip === blockValue;
  if ((currentDevice || currentIp) && body.confirmCurrent !== true) {
    throw new ApiError(400, '禁止当前设备或当前 IP 需要二次确认', {
      code: 'CONFIRM_REQUIRED'
    });
  }

  const reason = cleanText(body.reason, 80) || '用户手动禁止登录';
  const now = nowSec();
  const statements = [
    ctx.env.DB.prepare(`
      INSERT INTO login_blocklist (user_id, block_type, block_value, reason, created_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id, block_type, block_value)
      DO UPDATE SET reason = excluded.reason
    `).bind(user.id, blockType, blockValue, reason, now)
  ];
  if (blockType === 'device') {
    statements.push(ctx.env.DB.prepare(`
      UPDATE sessions
      SET status = 'revoked', revoked_at = ?, revoked_reason = 'device_revoked'
      WHERE user_id = ? AND status = 'active' AND device_id = ?
    `).bind(now, user.id, blockValue));
  }
  if (currentDevice) {
    statements.push(ctx.env.DB.prepare(
      'UPDATE users SET current_session_id = 0 WHERE id = ? AND current_session_id = ?'
    ).bind(user.id, ctx.auth.sessionId));
  }
  await ctx.env.DB.batch(statements);
  await writeLoginAudit(
    ctx.env, user.id, 'block', ctx.auth, `${blockType}:${blockValue}`
  );
  return json(
    { ok: true, loggedOut: currentDevice },
    200,
    currentDevice ? { 'Set-Cookie': clearSessionCookie(new URL(ctx.request.url)) } : {}
  );
}

async function handleDeleteBlock(ctx, blockId) {
  const user = requireAuth(ctx);
  const row = await ctx.env.DB.prepare(
    'SELECT id FROM login_blocklist WHERE id = ? AND user_id = ?'
  ).bind(blockId, user.id).first();
  if (!row) throw new ApiError(404, '禁止记录不存在', { code: 'BLOCK_NOT_FOUND' });
  await ctx.env.DB.prepare('DELETE FROM login_blocklist WHERE id = ? AND user_id = ?')
    .bind(blockId, user.id).run();
  await writeLoginAudit(ctx.env, user.id, 'unblock', ctx.auth, `block=${blockId}`);
  return json({ ok: true });
}

async function handleSearchUsers(ctx) {
  const user = requireAuth(ctx);
  const q = cleanText(new URL(ctx.request.url).searchParams.get('q'), 40);
  if (!q) return json({ ok: true, users: [] });

  const exact = /^\d{5,12}$/.test(q);
  const like = `%${escapeLike(q)}%`;
  const rows = await ctx.env.DB.prepare(`
    SELECT id, qq_id, nickname, avatar_color, bio, created_at,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = users.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS banned
    FROM users
    WHERE qq_id = ? OR nickname LIKE ? ESCAPE '\\'
    ORDER BY CASE WHEN qq_id = ? THEN 0 ELSE 1 END, nickname COLLATE NOCASE ASC
    LIMIT 20
  `).bind(q, like, q).all();
  const list = rows.results || [];
  if (!list.length) return json({ ok: true, users: [] });

  const ids = list.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const friendRows = await ctx.env.DB.prepare(
    `SELECT friend_id FROM friendships WHERE user_id = ? AND friend_id IN (${placeholders})`
  ).bind(user.id, ...ids).all();
  const friendSet = new Set((friendRows.results || []).map((r) => r.friend_id));

  const requestRows = await ctx.env.DB.prepare(`
    SELECT from_user_id, to_user_id FROM friend_requests
    WHERE status = 'pending' AND (
      (from_user_id = ? AND to_user_id IN (${placeholders}))
      OR (to_user_id = ? AND from_user_id IN (${placeholders}))
    )
  `).bind(user.id, ...ids, user.id, ...ids).all();
  const outgoing = new Set();
  const incoming = new Set();
  for (const row of requestRows.results || []) {
    if (row.from_user_id === user.id) outgoing.add(row.to_user_id);
    else incoming.add(row.from_user_id);
  }

  return json({
    ok: true,
    users: list.map((row) => ({
      ...publicUser(row),
      relation: row.id === user.id
        ? 'self'
        : friendSet.has(row.id)
          ? 'friend'
          : outgoing.has(row.id)
            ? 'outgoing'
            : incoming.has(row.id)
              ? 'incoming'
              : 'none'
    }))
  });
}

async function handleUserHome(ctx, targetUserId) {
  const viewer = requireAuth(ctx);
  const row = await ctx.env.DB.prepare(`
    SELECT u.*, pr.role,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = u.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS banned
    FROM users u
    LEFT JOIN platform_roles pr ON pr.user_id = u.id
    WHERE u.id = ?
  `).bind(targetUserId).first();
  if (!row) throw new ApiError(404, '用户不存在');
  const isSelf = row.id === viewer.id;
  const friend = isSelf || await isFriend(ctx.env, viewer.id, row.id);
  if (!friend) throw new ApiError(403, '只能查看好友的个人主页');
  const friendCount = await ctx.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM friendships WHERE user_id = ?'
  ).bind(row.id).first();
  const momentCount = await ctx.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM moments WHERE author_id = ?'
  ).bind(row.id).first();
  const remarkRow = isSelf
    ? null
    : await ctx.env.DB.prepare(
        'SELECT remark FROM friend_remarks WHERE user_id = ? AND friend_id = ?'
      ).bind(viewer.id, row.id).first();
  return json({
    ok: true,
    user: {
      ...publicUser(row),
      role: row.role || 'user',
      remark: remarkRow ? remarkRow.remark : ''
    },
    isSelf,
    isFriend: !isSelf,
    canDeleteFriend: !isSelf && row.role !== 'developer',
    friendCount: friendCount.n || 0,
    momentCount: momentCount.n || 0
  });
}

async function handleSetFriendRemark(ctx, targetUserId) {
  const user = requireAuth(ctx);
  const target = await ctx.env.DB.prepare(
    'SELECT id, qq_id, nickname FROM users WHERE id = ?'
  ).bind(targetUserId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  const friend = await ctx.env.DB.prepare(
    'SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?'
  ).bind(user.id, target.id).first();
  if (!friend) throw new ApiError(403, '只能给自己的好友设置备注');
  const body = await readJson(ctx.request);
  const remark = cleanText(body.remark, 24);
  if (!remark) {
    await ctx.env.DB.prepare(
      'DELETE FROM friend_remarks WHERE user_id = ? AND friend_id = ?'
    ).bind(user.id, target.id).run();
    return json({ ok: true, remark: '' });
  }
  await ctx.env.DB.prepare(`
    INSERT INTO friend_remarks (user_id, friend_id, remark, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, friend_id) DO UPDATE SET
      remark = excluded.remark, updated_at = excluded.updated_at
  `).bind(user.id, target.id, remark, nowSec()).run();
  return json({ ok: true, remark });
}

async function handleDeleteFriend(ctx, targetUserId) {
  const user = requireAuth(ctx);
  if (targetUserId === user.id) throw new ApiError(400, '不能删除自己');
  const target = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(targetUserId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  if (await getPlatformRole(ctx.env, target.id) === 'developer') {
    throw new ApiError(403, '开发者账号不能被删除好友');
  }
  const friend = await ctx.env.DB.prepare(
    'SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?'
  ).bind(user.id, target.id).first();
  if (!friend) throw new ApiError(409, '你们还不是好友');
  await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      'DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)'
    ).bind(user.id, target.id, target.id, user.id),
    ctx.env.DB.prepare(`
      DELETE FROM friend_requests
      WHERE (from_user_id = ? AND to_user_id = ?) OR (from_user_id = ? AND to_user_id = ?)
    `).bind(user.id, target.id, target.id, user.id),
    ctx.env.DB.prepare(`
      DELETE FROM friend_remarks
      WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
    `).bind(user.id, target.id, target.id, user.id)
  ]);
  return json({ ok: true, target: publicUser(target) });
}

async function handleListFriends(ctx) {
  const user = requireAuth(ctx);
  return json({ ok: true, friends: await listFriends(ctx.env, user.id) });
}

async function handleListRequests(ctx) {
  const user = requireAuth(ctx);
  return json({ ok: true, requests: await listFriendRequests(ctx.env, user.id) });
}

async function handleCreateRequest(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const qqId = cleanText(body.qqId, 20);
  const message = cleanText(body.message, 50);
  if (!qqId) throw new ApiError(400, '请输入对方的 L 号');

  const target = await ctx.env.DB.prepare(
    'SELECT id, qq_id, nickname, avatar_color FROM users WHERE qq_id = ?'
  ).bind(qqId).first();
  if (!target) throw new ApiError(404, '没有找到这个 L 号');
  if (target.id === user.id) throw new ApiError(400, '不能添加自己为好友');
  if (await isBanned(ctx.env, target.id)) {
    throw new ApiError(409, '该账号已被封禁，无法添加好友');
  }

  const friend = await ctx.env.DB.prepare(
    'SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?'
  ).bind(user.id, target.id).first();
  if (friend) throw new ApiError(409, '你们已经是好友了');

  const outgoing = await ctx.env.DB.prepare(
    "SELECT id FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = 'pending'"
  ).bind(user.id, target.id).first();
  if (outgoing) throw new ApiError(409, '好友申请已发送，请等待对方通过');

  const inverse = await ctx.env.DB.prepare(
    "SELECT id FROM friend_requests WHERE from_user_id = ? AND to_user_id = ? AND status = 'pending'"
  ).bind(target.id, user.id).first();
  if (inverse) {
    const conversationId = await acceptRequest(ctx.env, inverse.id, user.id, target.id);
    return json({
      ok: true,
      status: 'accepted',
      autoAccepted: true,
      conversationId,
      message: '对方正好也申请加你为好友，已直接成为好友'
    });
  }

  const now = nowSec();
  await ctx.env.DB.prepare(`
    INSERT INTO friend_requests
      (from_user_id, to_user_id, message, status, created_at, updated_at)
    VALUES (?, ?, ?, 'pending', ?, ?)
    ON CONFLICT(from_user_id, to_user_id) DO UPDATE SET
      message = excluded.message, status = 'pending',
      created_at = excluded.created_at, updated_at = excluded.updated_at
  `).bind(user.id, target.id, message, now, now).run();

  return json({ ok: true, status: 'pending', message: '好友申请已发送' }, 201);
}

async function acceptRequest(env, requestId, userId, otherId) {
  const request = await env.DB.prepare(`
    SELECT * FROM friend_requests
    WHERE id = ? AND to_user_id = ? AND status = 'pending'
  `).bind(requestId, userId).first();
  if (!request) throw new ApiError(404, '这条好友申请不存在或已经处理过了');
  const fromId = request.from_user_id;
  const now = nowSec();
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE friend_requests SET status = 'accepted', updated_at = ? WHERE id = ?"
    ).bind(now, requestId),
    env.DB.prepare(
      'INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)'
    ).bind(fromId, userId, now),
    env.DB.prepare(
      'INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)'
    ).bind(userId, fromId, now)
  ]);
  const conversationId = await ensureDirectConversation(env, fromId, userId);
  return conversationId;
}

async function handleAcceptRequest(ctx, requestId) {
  const user = requireAuth(ctx);
  const conversationId = await acceptRequest(ctx.env, requestId, user.id);
  return json({ ok: true, conversationId });
}

async function handleRejectRequest(ctx, requestId) {
  const user = requireAuth(ctx);
  const result = await ctx.env.DB.prepare(`
    UPDATE friend_requests SET status = 'rejected', updated_at = ?
    WHERE id = ? AND to_user_id = ? AND status = 'pending'
  `).bind(nowSec(), requestId, user.id).run();
  if (!result.meta.changes) throw new ApiError(404, '这条好友申请不存在或已经处理过了');
  return json({ ok: true });
}

async function handleCreateDirect(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const targetId = parsePositiveInt(body.userId);
  if (!targetId) throw new ApiError(400, '请选择好友');
  if (targetId === user.id) throw new ApiError(400, '不能和自己聊天');
  const friend = await ctx.env.DB.prepare(
    'SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?'
  ).bind(user.id, targetId).first();
  if (!friend) throw new ApiError(403, '请先添加对方为好友');
  const conversationId = await ensureDirectConversation(ctx.env, user.id, targetId);
  return json({ ok: true, conversationId });
}

async function handleCreateGroup(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const name = requireText(body.name, '群名称', 1, 30);
  const memberIds = Array.isArray(body.memberIds)
    ? [...new Set(body.memberIds.map(parsePositiveInt).filter(Boolean))]
      .filter((id) => id !== user.id)
    : [];
  if (!memberIds.length) throw new ApiError(400, '请至少选择一位好友');
  if (memberIds.length + 1 > MAX_GROUP_MEMBERS) {
    throw new ApiError(400, `群成员不能超过 ${MAX_GROUP_MEMBERS} 人`);
  }
  const placeholders = memberIds.map(() => '?').join(',');
  const friends = await ctx.env.DB.prepare(
    `SELECT friend_id FROM friendships WHERE user_id = ? AND friend_id IN (${placeholders})`
  ).bind(user.id, ...memberIds).all();
  const allowed = new Set((friends.results || []).map((r) => r.friend_id));
  if (allowed.size !== memberIds.length) throw new ApiError(403, '群成员必须都是你的好友');

  const now = nowSec();
  const result = await ctx.env.DB.prepare(`
    INSERT INTO conversations (type, name, owner_id, direct_key, created_at, updated_at)
    VALUES ('group', ?, ?, NULL, ?, ?)
  `).bind(name, user.id, now, now).run();
  const conversationId = result.meta.last_row_id;

  const statements = [user.id, ...memberIds].map((id) =>
    ctx.env.DB.prepare(
      'INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)'
    ).bind(conversationId, id, now)
  );
  await ctx.env.DB.batch(statements);
  let groupNo;
  try {
    groupNo = await ensureGroupCode(ctx.env, conversationId);
  } catch (err) {
    await ctx.env.DB.prepare('DELETE FROM conversations WHERE id = ?')
      .bind(conversationId).run().catch(() => {});
    throw err;
  }
  const messageId = await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${user.nickname} 创建了群聊「${name}」`
  });
  return json({ ok: true, conversationId, groupNo, messageId }, 201);
}

function randomGroupNo() {
  let value = '';
  for (let i = 0; i < 10; i += 1) {
    const byte = randomBytes(1)[0];
    value += i === 0 ? String(1 + (byte % 9)) : String(byte % 10);
  }
  return value;
}

async function ensureGroupCode(env, conversationId) {
  const existing = await env.DB.prepare(
    'SELECT group_no FROM group_codes WHERE conversation_id = ?'
  ).bind(conversationId).first();
  if (existing) return existing.group_no;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const groupNo = randomGroupNo();
    try {
      await env.DB.prepare(
        'INSERT INTO group_codes (conversation_id, group_no, created_at) VALUES (?, ?, ?)'
      ).bind(conversationId, groupNo, nowSec()).run();
      return groupNo;
    } catch (err) {
      if (!String(err).includes('UNIQUE')) throw err;
      const raced = await env.DB.prepare(
        'SELECT group_no FROM group_codes WHERE conversation_id = ?'
      ).bind(conversationId).first();
      if (raced) return raced.group_no;
    }
  }
  throw new ApiError(503, '群号生成失败，请稍后重试');
}

async function getGroupAccess(env, conversationId, userId) {
  const row = await env.DB.prepare(`
    SELECT c.owner_id, c.type, COALESCE(c.status, 'active') AS status, c.dissolved_at,
           EXISTS(
             SELECT 1 FROM group_admins ga
             WHERE ga.conversation_id = c.id AND ga.user_id = ?
           ) AS is_admin
    FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
    WHERE c.id = ?
  `).bind(userId, userId, conversationId).first();
  if (!row || row.type !== 'group') throw new ApiError(404, '群聊不存在或你不在群中');
  return {
    ownerId: row.owner_id,
    status: row.status === 'dissolved' ? 'dissolved' : 'active',
    dissolvedAt: row.dissolved_at || null,
    isOwner: row.owner_id === userId,
    isAdmin: Boolean(row.is_admin),
    canManage: row.status !== 'dissolved' && (row.owner_id === userId || Boolean(row.is_admin))
  };
}

async function getGroupDetail(env, conversationId) {
  const conversation = await env.DB.prepare(`
    SELECT c.id, c.type, c.name, c.owner_id, c.created_at, c.updated_at,
           COALESCE(c.status, 'active') AS status, c.dissolved_at, c.dissolved_by,
           COALESCE(gs.searchable, 1) AS searchable
    FROM conversations c
    LEFT JOIN group_settings gs ON gs.conversation_id = c.id
    WHERE c.id = ? AND c.type = 'group'
  `).bind(conversationId).first();
  if (!conversation) throw new ApiError(404, '群聊不存在');
  const rows = await env.DB.prepare(`
    SELECT u.id, u.qq_id, u.nickname, u.avatar_color, cm.joined_at,
           CASE
             WHEN c.owner_id = u.id THEN 'owner'
             WHEN ga.user_id IS NOT NULL THEN 'admin'
             ELSE 'member'
           END AS role
    FROM conversation_members cm
    JOIN users u ON u.id = cm.user_id
    JOIN conversations c ON c.id = cm.conversation_id
    LEFT JOIN group_admins ga
      ON ga.conversation_id = cm.conversation_id AND ga.user_id = cm.user_id
    WHERE cm.conversation_id = ?
    ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
             cm.joined_at ASC
  `).bind(conversationId).all();
  const members = (rows.results || []).map((row) => ({
    id: row.id,
    qqId: row.qq_id,
    nickname: row.nickname,
    avatarColor: row.avatar_color,
    role: row.role
  }));
  return {
    ...conversation,
    status: conversation.status === 'dissolved' ? 'dissolved' : 'active',
    dissolvedAt: conversation.dissolved_at ? conversation.dissolved_at * 1000 : null,
    searchable: Boolean(conversation.searchable),
    groupNo: await ensureGroupCode(env, conversationId),
    members,
    memberCount: members.length,
    admins: members.filter((member) => member.role === 'admin')
  };
}

async function handleAddGroupAdmin(ctx, conversationId, targetUserId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);
  assertGroupActive(access);
  if (!access.isOwner) throw new ApiError(403, '只有群主可以设置管理员');
  if (!targetUserId || targetUserId === user.id) throw new ApiError(400, '请选择其他群成员');
  const member = await ctx.env.DB.prepare(
    'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
  ).bind(conversationId, targetUserId).first();
  if (!member) throw new ApiError(404, '该用户不在群中');
  const count = await ctx.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM group_admins WHERE conversation_id = ?'
  ).bind(conversationId).first();
  if ((count.n || 0) >= 3) throw new ApiError(400, '每个群最多设置 3 个管理员');
  await ctx.env.DB.prepare(`
    INSERT OR IGNORE INTO group_admins (conversation_id, user_id, added_by, created_at)
    VALUES (?, ?, ?, ?)
  `).bind(conversationId, targetUserId, user.id, nowSec()).run();
  const target = await ctx.env.DB.prepare('SELECT nickname FROM users WHERE id = ?')
    .bind(targetUserId).first();
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${target.nickname} 被设为群管理员`
  });
  return json({ ok: true, conversation: await getGroupDetail(ctx.env, conversationId) });
}

async function handleRemoveGroupAdmin(ctx, conversationId, targetUserId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);
  assertGroupActive(access);
  if (!access.isOwner) throw new ApiError(403, '只有群主可以取消管理员');
  if (targetUserId === access.ownerId) throw new ApiError(400, '不能取消群主');
  const result = await ctx.env.DB.prepare(
    'DELETE FROM group_admins WHERE conversation_id = ? AND user_id = ?'
  ).bind(conversationId, targetUserId).run();
  if (!result.meta.changes) throw new ApiError(404, '该用户不是管理员');
  const target = await ctx.env.DB.prepare('SELECT nickname FROM users WHERE id = ?')
    .bind(targetUserId).first();
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${target.nickname} 被取消群管理员`
  });
  return json({ ok: true, conversation: await getGroupDetail(ctx.env, conversationId) });
}

async function handleKickMember(ctx, conversationId, targetUserId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);
  assertGroupActive(access);
  if (!access.canManage) throw new ApiError(403, '只有群主或管理员可以移出成员');
  if (!targetUserId || targetUserId === access.ownerId) {
    throw new ApiError(400, '不能移出群主');
  }
  if (targetUserId === user.id) throw new ApiError(400, '请使用退出群聊');
  const targetIsAdmin = await ctx.env.DB.prepare(
    'SELECT 1 FROM group_admins WHERE conversation_id = ? AND user_id = ?'
  ).bind(conversationId, targetUserId).first();
  if (targetIsAdmin && !access.isOwner) {
    throw new ApiError(403, '管理员不能移出其他管理员');
  }
  if (!isDeveloper(user) && (await getPlatformRole(ctx.env, targetUserId)) === 'developer') {
    throw new ApiError(403, '开发者账号不受群管理控制');
  }
  const target = await ctx.env.DB.prepare(
    'SELECT u.id, u.nickname FROM users u JOIN conversation_members cm ON cm.user_id = u.id WHERE cm.conversation_id = ? AND u.id = ?'
  ).bind(conversationId, targetUserId).first();
  if (!target) throw new ApiError(404, '该用户不在群中');
  await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
    ).bind(conversationId, targetUserId),
    ctx.env.DB.prepare(
      'DELETE FROM group_admins WHERE conversation_id = ? AND user_id = ?'
    ).bind(conversationId, targetUserId)
  ]);
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${target.nickname} 已被移出群聊`
  });
  return json({ ok: true });
}

async function handleLeaveGroup(ctx, conversationId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);

  // 已解散群聊：允许成员主动退出列表，但只删除自己的成员关系，不动历史消息
  if (access.status === 'dissolved') {
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
      ).bind(conversationId, user.id),
      ctx.env.DB.prepare(
        'DELETE FROM group_admins WHERE conversation_id = ? AND user_id = ?'
      ).bind(conversationId, user.id)
    ]);
    await logChatOperation(ctx.env, {
      userId: user.id, operationType: 'group_leave_dissolved',
      conversationId, affectedCount: 1
    });
    return json({ ok: true, left: true, dissolved: true });
  }

  if (access.isOwner) {
    const successor = await ctx.env.DB.prepare(`
      SELECT u.id, u.nickname
      FROM conversation_members cm
      JOIN users u ON u.id = cm.user_id
      LEFT JOIN group_admins ga
        ON ga.conversation_id = cm.conversation_id AND ga.user_id = cm.user_id
      WHERE cm.conversation_id = ? AND cm.user_id != ?
      ORDER BY CASE WHEN ga.user_id IS NOT NULL THEN 0 ELSE 1 END, cm.joined_at ASC
      LIMIT 1
    `).bind(conversationId, user.id).first();
    if (!successor) {
      // 群主是最后一人：按解散处理（软解散，不删除历史），不再物理删除会话
      const now = nowSec();
      await ctx.env.DB.prepare(`
        UPDATE conversations SET status = 'dissolved', dissolved_at = ?, dissolved_by = ?
        WHERE id = ?
      `).bind(now, user.id, conversationId).run();
      await insertMessage(ctx.env, {
        conversationId,
        senderId: user.id,
        kind: 'system',
        body: '群主退出了群聊，群聊已解散'
      });
      await logChatOperation(ctx.env, {
        userId: user.id, operationType: 'group_dissolve',
        conversationId, affectedCount: 1
      });
      return json({ ok: true, dissolved: true });
    }
    await ctx.env.DB.batch([
      ctx.env.DB.prepare('UPDATE conversations SET owner_id = ? WHERE id = ?')
        .bind(successor.id, conversationId),
      ctx.env.DB.prepare(
        'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
      ).bind(conversationId, user.id),
      ctx.env.DB.prepare(
        'DELETE FROM group_admins WHERE conversation_id = ? AND user_id IN (?, ?)'
      ).bind(conversationId, user.id, successor.id)
    ]);
    await insertMessage(ctx.env, {
      conversationId,
      senderId: successor.id,
      kind: 'system',
      body: `群主已转让给 ${successor.nickname}，${user.nickname} 退出了群聊`
    });
    await logChatOperation(ctx.env, {
      userId: user.id, operationType: 'group_leave', conversationId, affectedCount: 1
    });
    return json({ ok: true, transferred: true });
  }

  await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      'DELETE FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
    ).bind(conversationId, user.id),
    ctx.env.DB.prepare(
      'DELETE FROM group_admins WHERE conversation_id = ? AND user_id = ?'
    ).bind(conversationId, user.id)
  ]);
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${user.nickname} 退出了群聊`
  });
  await logChatOperation(ctx.env, {
    userId: user.id, operationType: 'group_leave', conversationId, affectedCount: 1
  });
  return json({ ok: true, left: true });
}

async function handleSearchGroups(ctx) {
  const user = requireAuth(ctx);
  const q = cleanText(new URL(ctx.request.url).searchParams.get('q'), 40);
  if (!q) return json({ ok: true, groups: [] });
  const rows = await ctx.env.DB.prepare(`
    SELECT c.id, c.name, c.owner_id, gc.group_no,
           u.nickname AS owner_nickname, u.avatar_color AS owner_color,
           (SELECT COUNT(*) FROM conversation_members cm
            WHERE cm.conversation_id = c.id) AS member_count,
           EXISTS(SELECT 1 FROM conversation_members cm2
                  WHERE cm2.conversation_id = c.id AND cm2.user_id = ?) AS joined
    FROM conversations c
    JOIN group_codes gc ON gc.conversation_id = c.id
    JOIN users u ON u.id = c.owner_id
    LEFT JOIN group_settings gs ON gs.conversation_id = c.id
    WHERE c.type = 'group'
      AND COALESCE(c.status, 'active') = 'active'
      AND COALESCE(gs.searchable, 1) = 1
      AND (gc.group_no = ? OR c.name LIKE ? ESCAPE '\\')
    ORDER BY CASE WHEN gc.group_no = ? THEN 0 ELSE 1 END, c.id DESC
    LIMIT 20
  `).bind(user.id, q, `%${escapeLike(q)}%`, q).all();
  return json({
    ok: true,
    groups: (rows.results || []).map((row) => ({
      id: row.id,
      name: row.name,
      groupNo: row.group_no,
      memberCount: row.member_count || 0,
      joined: Boolean(row.joined),
      owner: {
        id: row.owner_id,
        nickname: row.owner_nickname,
        avatarColor: row.owner_color
      }
    }))
  });
}

async function assertUserCanJoinGroup(env, conversationId, userId) {
  const group = await env.DB.prepare(`
    SELECT c.id, c.name, COALESCE(c.status, 'active') AS status,
           COALESCE(gs.searchable, 1) AS searchable
    FROM conversations c
    LEFT JOIN group_settings gs ON gs.conversation_id = c.id
    WHERE c.id = ? AND c.type = 'group'
  `).bind(conversationId).first();
  if (!group) throw new ApiError(404, '群聊不存在');
  if (group.status === 'dissolved') {
    throw new ApiError(410, '该群聊已由群主解散，无法加入');
  }
  const banned = await env.DB.prepare(`
    SELECT 1 FROM user_bans ub
    LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
    WHERE ub.user_id = ? AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
  `).bind(userId).first();
  if (banned) throw new ApiError(403, '账号已被封禁，无法加入群聊');
  const existing = await env.DB.prepare(
    'SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?'
  ).bind(conversationId, userId).first();
  const count = await env.DB.prepare(
    'SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ?'
  ).bind(conversationId).first();
  if (!existing && (count.n || 0) >= MAX_GROUP_MEMBERS) {
    throw new ApiError(400, `群成员不能超过 ${MAX_GROUP_MEMBERS} 人`);
  }
  return { ...group, alreadyJoined: Boolean(existing) };
}

async function handleJoinGroup(ctx, conversationId) {
  const user = requireAuth(ctx);
  const group = await assertUserCanJoinGroup(ctx.env, conversationId, user.id);
  if (group.alreadyJoined) return json({ ok: true, conversationId, alreadyJoined: true });
  if (!group.searchable) throw new ApiError(403, '该群聊没有开放搜索和加入');
  await ctx.env.DB.prepare(
    'INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)'
  ).bind(conversationId, user.id, nowSec()).run();
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${user.nickname} 加入了群聊`
  });
  await logChatOperation(ctx.env, {
    userId: user.id, operationType: 'group_join', conversationId, affectedCount: 1
  });
  return json({ ok: true, conversationId });
}

async function handleJoinGroupByCode(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const groupNo = String(body.groupNo || '').replace(/\D/g, '');
  if (!/^\d{10}$/.test(groupNo)) throw new ApiError(400, '请输入 10 位群号');
  const row = await ctx.env.DB.prepare(
    'SELECT conversation_id FROM group_codes WHERE group_no = ?'
  ).bind(groupNo).first();
  if (!row) throw new ApiError(404, '群号不存在');
  return await handleJoinGroup(ctx, row.conversation_id);
}

async function handleInviteToGroup(ctx, conversationId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);
  assertGroupActive(access);
  const body = await readJson(ctx.request);
  const requested = Array.isArray(body.userIds)
    ? [...new Set(body.userIds.map(parsePositiveInt).filter(Boolean))]
    : [];
  if (!requested.length) throw new ApiError(400, '请选择要邀请的好友');
  if (requested.length > 20) throw new ApiError(400, '一次最多邀请 20 位好友');
  const placeholders = requested.map(() => '?').join(',');
  const bannedRows = await ctx.env.DB.prepare(
    `SELECT ub.user_id FROM user_bans ub
     LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
     WHERE ub.user_id IN (${placeholders})
       AND (be.expires_at IS NULL OR be.expires_at > unixepoch())`
  ).bind(...requested).all();
  if ((bannedRows.results || []).length) {
    throw new ApiError(409, '已封禁账号不能加入群聊');
  }
  const friendRows = await ctx.env.DB.prepare(
    `SELECT friend_id FROM friendships WHERE user_id = ? AND friend_id IN (${placeholders})`
  ).bind(user.id, ...requested).all();
  const allowed = new Set((friendRows.results || []).map((row) => row.friend_id));
  if (allowed.size !== requested.length) {
    throw new ApiError(403, '只能邀请自己的好友进群');
  }
  const existingRows = await ctx.env.DB.prepare(
    `SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id IN (${placeholders})`
  ).bind(conversationId, ...requested).all();
  const already = new Set((existingRows.results || []).map((row) => row.user_id));
  const toAdd = requested.filter((id) => !already.has(id) && id !== user.id);
  if (!toAdd.length) return json({ ok: true, added: 0 });
  const count = await ctx.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM conversation_members WHERE conversation_id = ?'
  ).bind(conversationId).first();
  if ((count.n || 0) + toAdd.length > MAX_GROUP_MEMBERS) {
    throw new ApiError(400, `群成员不能超过 ${MAX_GROUP_MEMBERS} 人`);
  }
  await ctx.env.DB.batch(toAdd.map((id) =>
    ctx.env.DB.prepare(
      'INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES (?, ?, ?)'
    ).bind(conversationId, id, nowSec())
  ));
  const placeholders2 = toAdd.map(() => '?').join(',');
  const names = await ctx.env.DB.prepare(
    `SELECT nickname FROM users WHERE id IN (${placeholders2}) ORDER BY nickname`
  ).bind(...toAdd).all();
  const invitedNames = (names.results || []).map((row) => row.nickname).join('、');
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: `${user.nickname} 邀请 ${invitedNames} 加入了群聊`
  });
  return json({
    ok: true,
    added: toAdd.length,
    conversation: await getGroupDetail(ctx.env, conversationId)
  });
}

async function handleUpdateGroupSettings(ctx, conversationId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);
  assertGroupActive(access);
  if (!access.isOwner) throw new ApiError(403, '只有群主可以修改群设置');
  const body = await readJson(ctx.request);
  const searchable = body.searchable ? 1 : 0;
  await ctx.env.DB.prepare(`
    INSERT INTO group_settings (conversation_id, searchable, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(conversation_id) DO UPDATE SET
      searchable = excluded.searchable, updated_at = excluded.updated_at
  `).bind(conversationId, searchable, nowSec()).run();
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: searchable ? '群主开启了群号搜索' : '群主关闭了群号搜索'
  });
  return json({
    ok: true,
    conversation: await getGroupDetail(ctx.env, conversationId)
  });
}

/**
 * 解散群聊（软解散）
 * - 只改 conversations.status，不删除任何消息、附件或成员个人状态
 * - 解散后所有成员仍可查看历史，但不能继续发送/邀请/改设置
 */
async function handleDissolveGroup(ctx, conversationId) {
  const user = requireAuth(ctx);
  const access = await getGroupAccess(ctx.env, conversationId, user.id);
  if (!access.isOwner) throw new ApiError(403, '只有群主可以解散群聊');
  if (access.status === 'dissolved') throw new ApiError(409, '该群聊已经解散');
  const conversation = await ctx.env.DB.prepare(
    'SELECT id, name FROM conversations WHERE id = ? AND type = ?'
  ).bind(conversationId, 'group').first();
  if (!conversation) throw new ApiError(404, '群聊不存在');
  const now = nowSec();
  await ctx.env.DB.prepare(`
    UPDATE conversations SET status = 'dissolved', dissolved_at = ?, dissolved_by = ?
    WHERE id = ? AND COALESCE(status, 'active') = 'active'
  `).bind(now, user.id, conversationId).run();
  await insertMessage(ctx.env, {
    conversationId,
    senderId: user.id,
    kind: 'system',
    body: '群主解散了群聊，群聊已停止使用，历史记录仍会保留'
  });
  await logChatOperation(ctx.env, {
    userId: user.id, operationType: 'group_dissolve',
    conversationId, affectedCount: 1
  });
  return json({
    ok: true,
    dissolved: true,
    conversationId,
    dissolvedAt: now * 1000
  });
}

async function countVisibleMessages(env, conversationId, userId) {
  const boundary = await getClearBoundary(env, conversationId, userId);
  const row = await env.DB.prepare(`
    SELECT COUNT(*) AS n FROM messages m
    WHERE m.conversation_id = ? AND m.id > ?
      AND NOT EXISTS (
        SELECT 1 FROM message_user_states mus
        WHERE mus.message_id = m.id AND mus.user_id = ?
      )
  `).bind(conversationId, boundary, userId).first();
  return row ? Number(row.n) || 0 : 0;
}

async function recomputeUnread(env, conversationId, userId) {
  const boundary = await getClearBoundary(env, conversationId, userId);
  const row = await env.DB.prepare(`
    SELECT cm.last_read_message_id AS last_read,
           (SELECT COUNT(*) FROM messages m
            WHERE m.conversation_id = cm.conversation_id
              AND m.id > cm.last_read_message_id
              AND m.id > ?
              AND m.sender_id != ?
              AND NOT EXISTS (
                SELECT 1 FROM message_user_states mus
                WHERE mus.message_id = m.id AND mus.user_id = ?
              )) AS n
    FROM conversation_members cm
    WHERE cm.conversation_id = ? AND cm.user_id = ?
  `).bind(boundary, userId, userId, conversationId, userId).first();
  if (!row) return;
  await env.DB.prepare(
    'UPDATE conversation_members SET unread_count = ? WHERE conversation_id = ? AND user_id = ?'
  ).bind(Number(row.n) || 0, conversationId, userId).run();
}

/**
 * 个人侧清空：只移动「我」的可见边界，不动 messages / media_files 里的任何共享数据。
 * 返回本次实际清除的可见消息数，便于前端如实展示结果。
 */
async function clearConversationForUser(env, conversationId, userId) {
  const visible = await countVisibleMessages(env, conversationId, userId);
  const maxRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(id), 0) AS max_id FROM messages WHERE conversation_id = ?'
  ).bind(conversationId).first();
  const boundary = Number(maxRow && maxRow.max_id) || 0;
  const now = nowSec();
  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO conversation_clear_states (
        conversation_id, user_id, cleared_through_message_id, cleared_at
      ) VALUES (?, ?, ?, ?)
      ON CONFLICT(conversation_id, user_id) DO UPDATE SET
        cleared_through_message_id = excluded.cleared_through_message_id,
        cleared_at = excluded.cleared_at
    `).bind(conversationId, userId, boundary, now),
    // 清空后，早于边界的单条删除记录已无意义，顺手清理，避免状态表无限增长
    env.DB.prepare(
      'DELETE FROM message_user_states WHERE conversation_id = ? AND user_id = ?'
    ).bind(conversationId, userId),
    env.DB.prepare(`
      UPDATE conversation_members
      SET unread_count = 0, last_read_message_id = MAX(last_read_message_id, ?)
      WHERE conversation_id = ? AND user_id = ?
    `).bind(boundary, conversationId, userId)
  ]);
  return { boundary, cleared: visible };
}

async function handleClearPreview(ctx, conversationId) {
  const user = requireAuth(ctx);
  await requireConversation(ctx.env, conversationId, user.id);
  return json({
    ok: true,
    visibleCount: await countVisibleMessages(ctx.env, conversationId, user.id)
  });
}

async function handleClearConversation(ctx, conversationId) {
  const user = requireAuth(ctx);
  await requireConversation(ctx.env, conversationId, user.id);
  const result = await clearConversationForUser(ctx.env, conversationId, user.id);
  await logChatOperation(ctx.env, {
    userId: user.id, operationType: 'conversation_clear',
    conversationId, affectedCount: result.cleared
  });
  return json({
    ok: true,
    cleared: result.cleared,
    clearedThroughMessageId: result.boundary
  });
}

async function handleClearBatch(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const ids = Array.isArray(body.conversationIds)
    ? [...new Set(body.conversationIds.map(parsePositiveInt).filter(Boolean))]
    : [];
  if (!ids.length) throw new ApiError(400, '请选择要清空的聊天');
  if (ids.length > 50) throw new ApiError(400, '一次最多清空 50 个会话');

  const results = [];
  let successCount = 0;
  let failedCount = 0;
  let clearedTotal = 0;
  for (const conversationId of ids) {
    try {
      // 逐个会话重新做权限校验，不能因为批量请求就跳过
      await requireConversation(ctx.env, conversationId, user.id);
      const result = await clearConversationForUser(ctx.env, conversationId, user.id);
      successCount += 1;
      clearedTotal += result.cleared;
      results.push({
        conversationId, ok: true, cleared: result.cleared
      });
    } catch (error) {
      failedCount += 1;
      results.push({
        conversationId,
        ok: false,
        error: error instanceof ApiError ? error.message : '清空失败，请稍后重试'
      });
    }
  }
  await logChatOperation(ctx.env, {
    userId: user.id, operationType: 'conversation_clear_batch',
    affectedCount: clearedTotal,
    status: failedCount ? 'partial' : 'success',
    errorCode: failedCount ? `failed_${failedCount}` : null
  });
  return json({
    ok: true,
    successCount,
    failedCount,
    clearedTotal,
    results
  });
}

async function handleDeleteMessagesForMe(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const conversationId = parsePositiveInt(body.conversationId);
  if (!conversationId) throw new ApiError(400, 'conversationId 参数无效');
  const ids = Array.isArray(body.messageIds)
    ? [...new Set(body.messageIds.map(parsePositiveInt).filter(Boolean))]
    : [];
  if (!ids.length) throw new ApiError(400, '请选择要删除的消息');
  if (ids.length > 200) throw new ApiError(400, '一次最多删除 200 条消息');
  await requireConversation(ctx.env, conversationId, user.id);

  const placeholders = ids.map(() => '?').join(',');
  const rows = await ctx.env.DB.prepare(
    `SELECT id FROM messages WHERE conversation_id = ? AND id IN (${placeholders})`
  ).bind(conversationId, ...ids).all();
  const valid = new Set((rows.results || []).map((row) => row.id));
  if (!valid.size) throw new ApiError(404, '选中的消息不存在或不属于该会话');

  const now = nowSec();
  await ctx.env.DB.batch([...valid].map((messageId) =>
    ctx.env.DB.prepare(`
      INSERT OR IGNORE INTO message_user_states (
        message_id, user_id, conversation_id, deleted_at
      ) VALUES (?, ?, ?, ?)
    `).bind(messageId, user.id, conversationId, now)
  ));
  await recomputeUnread(ctx.env, conversationId, user.id);
  await logChatOperation(ctx.env, {
    userId: user.id, operationType: 'message_delete_for_me',
    conversationId, affectedCount: valid.size
  });
  return json({
    ok: true,
    deleted: valid.size,
    skipped: ids.length - valid.size
  });
}

async function handleGetSpark(ctx, conversationId) {
  const user = requireAuth(ctx);
  const spark = await loadSparkSnapshot(ctx.env, conversationId, user.id, sparkNow(ctx));
  return json({ ok: true, spark });
}

async function handleToggleSpark(ctx, conversationId) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  if (typeof body.enabled !== 'boolean') throw new ApiError(400, 'enabled 必须是布尔值');
  const spark = await toggleSpark(ctx.env, conversationId, user.id, body.enabled, sparkNow(ctx));
  return json({ ok: true, spark });
}

async function handleListMessages(ctx, conversationId) {
  const user = requireAuth(ctx);
  await requireConversation(ctx.env, conversationId, user.id);
  const url = new URL(ctx.request.url);
  const limit = clampInt(url.searchParams.get('limit'), 1, 100, 40);
  const afterRaw = url.searchParams.get('after');
  const beforeRaw = url.searchParams.get('before');
  const aroundRaw = url.searchParams.get('around');
  const after = afterRaw !== null ? parsePositiveInt(afterRaw) : null;
  const before = beforeRaw !== null ? parsePositiveInt(beforeRaw) : null;
  const around = aroundRaw !== null ? parsePositiveInt(aroundRaw) : null;
  if (afterRaw !== null && after === null) throw new ApiError(400, 'after 参数无效');
  if (beforeRaw !== null && before === null) throw new ApiError(400, 'before 参数无效');
  if (aroundRaw !== null && around === null) throw new ApiError(400, 'around 参数无效');
  if ([afterRaw, beforeRaw, aroundRaw].filter((v) => v !== null).length > 1) {
    throw new ApiError(400, 'after、before、around 只能选择一个');
  }
  const messages = await listMessages(ctx.env, conversationId, {
    limit, after, before, around, viewerId: user.id
  });
  return json({
    ok: true,
    messages,
    latestId: messages.length ? messages[messages.length - 1].id : (after || 0),
    hasMore: messages.length >= limit
  });
}

async function handleSendMessage(ctx, conversationId) {
  const user = requireAuth(ctx);
  const conversation = await requireConversation(ctx.env, conversationId, user.id);
  if (conversation.type === 'group' && conversation.status === 'dissolved') {
    throw new ApiError(410, '该群聊已由群主解散，无法继续发送消息。');
  }
  const body = await readJson(ctx.request);

  // 多媒体消息：先校验 mediaId 归属与状态，再决定正文占位文案
  let mediaId = 0;
  let mediaKind = '';
  if (body.mediaId !== undefined && body.mediaId !== null && body.mediaId !== '') {
    mediaId = parsePositiveInt(body.mediaId);
    if (!mediaId) throw new ApiError(400, 'mediaId 参数无效');
    const media = await ctx.env.DB.prepare(
      `SELECT id, sender_id, conversation_id, media_type, message_id,
              moderation_status, media_status, expires_at
       FROM media_files WHERE id = ?`
    ).bind(mediaId).first();
    if (!media) throw new ApiError(404, '媒体文件不存在');
    if (media.sender_id !== user.id) throw new ApiError(403, '不能发送他人上传的文件');
    if (media.conversation_id !== conversationId) throw new ApiError(403, '媒体文件不属于该会话');
    if (media.message_id) throw new ApiError(409, '该文件已经发送过了');
    if (media.moderation_status === 'rejected') throw new ApiError(422, '该文件未通过审核');
    if (media.expires_at && media.expires_at <= nowSec()) throw new ApiError(410, '文件已过期');
    mediaKind = media.media_type;
  }
  const MEDIA_FALLBACK_TEXT = { image: '[图片]', flash: '[闪照]', voice: '[语音]', avatar: '[头像]' };
  const text = requireText(
    mediaId ? (body.body || MEDIA_FALLBACK_TEXT[mediaKind] || '[附件]') : body.body,
    '消息',
    1,
    4000
  );
  const clientId = body.clientId ? cleanText(body.clientId, 80) : null;

  // 引用回复：只接受同一会话内的文字消息，避免跨会话越权读取或伪造引用
  let replyToMessageId = null;
  const replyRaw = body.replyToMessageId;
  if (replyRaw !== undefined && replyRaw !== null && replyRaw !== '') {
    replyToMessageId = parsePositiveInt(replyRaw);
    if (!replyToMessageId) throw new ApiError(400, 'replyToMessageId 参数无效');
    const target = await ctx.env.DB.prepare(
      'SELECT id, conversation_id, kind FROM messages WHERE id = ?'
    ).bind(replyToMessageId).first();
    if (!target) throw new ApiError(400, '引用的原消息不存在');
    if (target.conversation_id !== conversationId) {
      throw new ApiError(403, '不能引用其他会话的消息');
    }
    if (target.kind !== 'text') throw new ApiError(400, '只能引用文字消息');
  }

  if (clientId) {
    const existing = await ctx.env.DB.prepare(
      'SELECT id FROM messages WHERE conversation_id = ? AND client_id = ?'
    ).bind(conversationId, clientId).first();
    if (existing) {
      return json({
        ok: true,
        message: await getMessageById(ctx.env, existing.id, user.id),
        duplicate: true
      });
    }
  }

  let messageId;
  try {
    messageId = await insertMessage(ctx.env, {
      conversationId,
      senderId: user.id,
      kind: 'text',
      body: text,
      clientId,
      replyToMessageId
    });
  } catch (err) {
    if (String(err).includes('UNIQUE') && clientId) {
      const existing = await ctx.env.DB.prepare(
        'SELECT id FROM messages WHERE conversation_id = ? AND client_id = ?'
      ).bind(conversationId, clientId).first();
      if (existing) {
        return json({
          ok: true,
          message: await getMessageById(ctx.env, existing.id, user.id),
          duplicate: true
        });
      }
    }
    throw err;
  }
  if (mediaId) {
    await ctx.env.DB.prepare(
      "UPDATE media_files SET message_id = ?, media_status = 'active' WHERE id = ? AND sender_id = ?"
    ).bind(messageId, mediaId, user.id).run();
  }
  let spark = null;
  if (conversation.type === 'direct') {
    try {
      spark = await recordSparkMessage(ctx.env, {
        conversationId,
        senderId: user.id,
        now: sparkNow(ctx)
      });
    } catch (err) {
      // 火花计算失败不能导致聊天消息发送失败；错误会在维护日志/测试中暴露。
      console.error('spark record failed', err);
    }
  }
  const message = await getMessageById(ctx.env, messageId, user.id);
  queueNewMessagePush(ctx, conversationId, message, user.id);
  return json({
    ok: true,
    message,
    spark
  }, 201);
}

async function handleRecallMessage(ctx, messageId) {
  const user = requireAuth(ctx);
  const message = await ctx.env.DB.prepare(
    'SELECT * FROM messages WHERE id = ?'
  ).bind(messageId).first();
  if (!message) throw new ApiError(404, '消息不存在');
  await requireConversation(ctx.env, message.conversation_id, user.id);
  if (message.sender_id !== user.id) throw new ApiError(403, '只能撤回自己发送的消息');
  if (message.kind !== 'text') throw new ApiError(400, '只能撤回文字消息');
  if (nowSec() - message.created_at > 120) {
    throw new ApiError(403, '只能撤回 2 分钟以内的消息');
  }
  const already = await ctx.env.DB.prepare(
    'SELECT 1 FROM message_recalls WHERE message_id = ?'
  ).bind(messageId).first();
  if (already) throw new ApiError(409, '这条消息已经撤回过了');
  try {
    await ctx.env.DB.prepare(`
      INSERT INTO message_recalls (
        message_id, recalled_by, original_body, recalled_at, reedit_allowed
      )
      VALUES (?, ?, ?, ?, ?)
    `).bind(
      messageId,
      user.id,
      message.body || '',
      nowSec(),
      // 重新编辑生成的消息再被撤回时，不允许再次使用重新编辑机制
      message.reedit_of_message_id ? 0 : 1
    ).run();
  } catch (err) {
    if (String(err).includes('UNIQUE')) {
      throw new ApiError(409, '这条消息已经撤回过了');
    }
    throw err;
  }
  // 撤回即撤销媒体：删对象 + 落库标记，避免撤回后仍能凭旧 token 读到文件
  const media = await ctx.env.DB.prepare(
    `SELECT id, storage_bucket, storage_path FROM media_files
     WHERE message_id = ? AND media_status != 'deleted' ORDER BY id DESC LIMIT 1`
  ).bind(messageId).first();
  if (media) {
    try {
      await mediaStorage(ctx.env).remove(media.storage_bucket, media.storage_path);
    } catch (err) {
      // 对象删除失败不回滚撤回动作，靠后续清理任务兜底
    }
    await ctx.env.DB.prepare(
      `UPDATE media_files SET media_status = 'deleted', moderation_status = 'deleted', deleted_at = ?
       WHERE id = ?`
    ).bind(nowSec(), media.id).run();
  }

  return json({
    ok: true,
    message: await getMessageById(ctx.env, messageId, user.id)
  });
}

async function handleReeditMessage(ctx, messageId) {
  const user = requireAuth(ctx);
  const message = await ctx.env.DB.prepare(
    'SELECT * FROM messages WHERE id = ?'
  ).bind(messageId).first();
  if (!message) throw new ApiError(404, '消息不存在');
  await requireConversation(ctx.env, message.conversation_id, user.id);
  if (message.sender_id !== user.id) throw new ApiError(403, '只能重新编辑自己发送的消息');
  if (message.kind !== 'text') throw new ApiError(400, '只能重新编辑文字消息');

  const body = await readJson(ctx.request);
  const text = requireText(body.body, '消息', 1, 4000);
  const clientId = body.clientId ? cleanText(body.clientId, 80) : null;
  if (!clientId) throw new ApiError(400, 'clientId 不能为空');

  const recall = await ctx.env.DB.prepare(`
    SELECT message_id, recalled_by, recalled_at, reedit_used, reedit_allowed, reedit_message_id
    FROM message_recalls WHERE message_id = ?
  `).bind(messageId).first();
  if (!recall) throw new ApiError(409, '这条消息还没有撤回');
  if (recall.recalled_by !== user.id) throw new ApiError(403, '只能重新编辑自己撤回的消息');

  // 幂等：同一条撤回消息 + 同一个 clientId 的重复请求直接返回第一次生成的消息，
  // 即使第一次的响应在中途丢失，也不会消耗第二次资格或生成第二条消息。
  const existing = await ctx.env.DB.prepare(
    'SELECT id, reedit_of_message_id FROM messages WHERE conversation_id = ? AND client_id = ?'
  ).bind(message.conversation_id, clientId).first();
  if (existing) {
    if (existing.reedit_of_message_id === messageId) {
      return json({
        ok: true,
        message: await getMessageById(ctx.env, existing.id, user.id),
        duplicate: true
      });
    }
    throw new ApiError(409, '这个 clientId 已经被其他消息占用', {
      code: 'CLIENT_ID_CONFLICT'
    });
  }

  if (!recall.reedit_allowed) {
    throw new ApiError(409, '这条消息不支持重新编辑', {
      code: 'REEDIT_NOT_AVAILABLE'
    });
  }
  if (recall.reedit_used) {
    throw new ApiError(409, '这条消息的重新编辑资格已经使用过', {
      code: 'REEDIT_ALREADY_USED'
    });
  }
  const now = nowSec();
  if (now - recall.recalled_at > 300) {
    throw new ApiError(403, '重新编辑已超过 5 分钟', {
      code: 'REEDIT_EXPIRED'
    });
  }

  const deadline = now - 300;
  // D1 batch 是同一个事务：先原子占用资格，再写新消息，最后回填 reedit_message_id。
  // 任一步失败（比如 clientId 唯一索引冲突）整个事务回滚，资格不会被消耗。
  let results;
  try {
    results = await ctx.env.DB.batch([
    ctx.env.DB.prepare(`
      UPDATE message_recalls
      SET reedit_used = 1, reedit_at = ?
      WHERE message_id = ? AND recalled_by = ? AND reedit_used = 0
        AND reedit_allowed = 1 AND recalled_at >= ?
    `).bind(now, messageId, user.id, deadline),
    ctx.env.DB.prepare(`
      INSERT INTO messages (
        conversation_id, sender_id, kind, body, client_id, created_at,
        reply_to_message_id, reedit_of_message_id
      )
      SELECT ?, ?, 'text', ?, ?, ?, m.reply_to_message_id, ?
      FROM message_recalls mr
      JOIN messages m ON m.id = mr.message_id
      WHERE mr.message_id = ?
        AND mr.reedit_used = 1
        AND mr.reedit_allowed = 1
        AND mr.reedit_message_id IS NULL
        AND mr.recalled_at >= ?
        AND mr.recalled_by = ?
        AND m.conversation_id = ?
        AND m.sender_id = ?
        AND m.kind = 'text'
    `).bind(
      message.conversation_id, user.id, text, clientId, now, messageId,
      messageId, deadline, user.id, message.conversation_id, user.id
    ),
    ctx.env.DB.prepare(`
      UPDATE message_recalls
      SET reedit_message_id = (
        SELECT id FROM messages WHERE conversation_id = ? AND client_id = ?
      )
      WHERE message_id = ? AND reedit_message_id IS NULL
    `).bind(message.conversation_id, clientId, messageId),
    ctx.env.DB.prepare(`
      UPDATE conversations
      SET updated_at = ?, last_message_id = (
        SELECT id FROM messages WHERE conversation_id = ? AND client_id = ?
      )
      WHERE id = ? AND EXISTS (
        SELECT 1 FROM messages WHERE conversation_id = ? AND client_id = ?
      )
    `).bind(
      now, message.conversation_id, clientId,
      message.conversation_id, message.conversation_id, clientId
    ),
    ctx.env.DB.prepare(`
      UPDATE conversation_members SET unread_count = unread_count + 1
      WHERE conversation_id = ? AND user_id != ?
    `).bind(message.conversation_id, user.id)
  ]);
  } catch (err) {
    if (String(err).includes('UNIQUE')) {
      const dup = await ctx.env.DB.prepare(
        'SELECT id, reedit_of_message_id FROM messages WHERE conversation_id = ? AND client_id = ?'
      ).bind(message.conversation_id, clientId).first();
      if (dup && dup.reedit_of_message_id === messageId) {
        return json({
          ok: true,
          message: await getMessageById(ctx.env, dup.id, user.id),
          duplicate: true
        });
      }
      throw new ApiError(409, '这条消息的重新编辑资格已经使用过', {
        code: 'REEDIT_ALREADY_USED'
      });
    }
    throw err;
  }

  const inserted = results[1] && results[1].meta && results[1].meta.changes;
  if (!inserted) {
    const current = await ctx.env.DB.prepare(`
      SELECT recalled_at, reedit_used, reedit_allowed, reedit_message_id
      FROM message_recalls WHERE message_id = ?
    `).bind(messageId).first();
    if (current && current.reedit_message_id) {
      throw new ApiError(409, '这条消息的重新编辑资格已经使用过', {
        code: 'REEDIT_ALREADY_USED'
      });
    }
    if (current && !current.reedit_allowed) {
      throw new ApiError(409, '这条消息不支持重新编辑', {
        code: 'REEDIT_NOT_AVAILABLE'
      });
    }
    if (current && !current.reedit_used && now - current.recalled_at > 300) {
      throw new ApiError(403, '重新编辑已超过 5 分钟', {
        code: 'REEDIT_EXPIRED'
      });
    }
    // 极端情况下占用成功但消息没写进去：没有生成任何新消息时释放资格，
    // 让用户还能重试，符合“发送失败不消耗资格”。
    if (current && current.reedit_allowed && current.reedit_used && !current.reedit_message_id) {
      await ctx.env.DB.prepare(`
        UPDATE message_recalls
        SET reedit_used = 0, reedit_at = NULL
        WHERE message_id = ? AND reedit_allowed = 1 AND reedit_message_id IS NULL
      `).bind(messageId).run();
    }
    throw new ApiError(409, '重新编辑失败，请重试', { code: 'REEDIT_CONFLICT' });
  }

  const created = await ctx.env.DB.prepare(
    'SELECT id FROM messages WHERE conversation_id = ? AND client_id = ?'
  ).bind(message.conversation_id, clientId).first();
  if (!created) throw new ApiError(500, '重新编辑消息写入后读取失败');
  const createdMessage = await getMessageById(ctx.env, created.id, user.id);
  queueNewMessagePush(ctx, message.conversation_id, createdMessage, user.id);
  return json({
    ok: true,
    message: createdMessage,
    reeditedFrom: messageId
  }, 201);
}

async function handleMarkRead(ctx, conversationId) {
  const user = requireAuth(ctx);
  await requireConversation(ctx.env, conversationId, user.id);
  const body = await readJson(ctx.request);
  const messageId = parsePositiveInt(body.messageId) || 0;
  await ctx.env.DB.prepare(`
    UPDATE conversation_members
    SET last_read_message_id = MAX(last_read_message_id, ?), unread_count = 0
    WHERE conversation_id = ? AND user_id = ?
  `).bind(messageId, conversationId, user.id).run();
  return json({ ok: true });
}

/* -------------------------------------------------------------------------- */
/* 文字朋友圈                                                                  */
/* -------------------------------------------------------------------------- */

const MOMENT_VISIBILITIES = new Set(['public', 'friends', 'self']);

function momentVisibility(value) {
  const visibility = String(value || '');
  if (!MOMENT_VISIBILITIES.has(visibility)) {
    throw new ApiError(400, '朋友圈可见范围无效');
  }
  return visibility;
}

function formatMomentRow(row, viewer, { staff = false, friend = false, liked = false } = {}) {
  const isAuthor = row.author_id === viewer.id;
  const banned = Boolean(row.banned_at);
  const protectedDeveloper = row.author_role === 'developer' && !isDeveloper(viewer);
  const canInteract = !banned && (
    row.visibility === 'public'
    || (row.visibility === 'friends' && (isAuthor || friend))
  );
  return {
    id: row.id,
    body: row.body,
    visibility: row.visibility,
    createdAt: row.created_at * 1000,
    updatedAt: row.updated_at * 1000,
    author: {
      id: row.author_id,
      qqId: row.qq_id,
      nickname: row.nickname,
      avatarColor: row.avatar_color,
      banned: Boolean(row.author_banned)
    },
    likeCount: row.like_count || 0,
    commentCount: row.comment_count || 0,
    liked: Boolean(liked),
    isAuthor,
    banned,
    bannedReason: row.ban_reason || '',
    canDelete: isAuthor || (staff && !protectedDeveloper),
    canBan: staff && !banned && !protectedDeveloper,
    canUnban: staff && banned && !protectedDeveloper,
    canChangeVisibility: isAuthor && row.visibility !== 'self' && !banned,
    canInteract
  };
}

async function canViewMoment(env, row, viewer) {
  if (row.banned_at && !isStaff(viewer)) return false;
  if (isStaff(viewer)) return true;
  if (row.author_id === viewer.id) return true;
  if (row.visibility === 'public') return true;
  if (row.visibility === 'friends') return isFriend(env, viewer.id, row.author_id);
  return false;
}

async function getMomentRow(env, momentId) {
  return env.DB.prepare(`
    SELECT m.id, m.author_id, m.body, m.visibility, m.created_at, m.updated_at,
           u.qq_id, u.nickname, u.avatar_color, apr.role AS author_role,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = u.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS author_banned,
           mb.banned_by, mb.reason AS ban_reason, mb.created_at AS banned_at,
           (SELECT COUNT(*) FROM moment_likes l WHERE l.moment_id = m.id) AS like_count,
           (SELECT COUNT(*) FROM moment_comments c WHERE c.moment_id = m.id) AS comment_count
    FROM moments m
    JOIN users u ON u.id = m.author_id
    LEFT JOIN platform_roles apr ON apr.user_id = m.author_id
    LEFT JOIN moment_bans mb ON mb.moment_id = m.id
    WHERE m.id = ?
  `).bind(momentId).first();
}

async function getMomentForViewer(env, momentId, viewer) {
  const row = await getMomentRow(env, momentId);
  if (!row || !(await canViewMoment(env, row, viewer))) {
    throw new ApiError(404, '朋友圈不存在或你无权查看');
  }
  const liked = await env.DB.prepare(
    'SELECT 1 FROM moment_likes WHERE moment_id = ? AND user_id = ?'
  ).bind(momentId, viewer.id).first();
  const friend = row.author_id !== viewer.id
    ? await isFriend(env, viewer.id, row.author_id)
    : false;
  return {
    row,
    staff: isStaff(viewer),
    friend,
    liked: Boolean(liked),
    moment: formatMomentRow(row, viewer, {
      staff: isStaff(viewer), friend, liked: Boolean(liked)
    })
  };
}

async function handleMomentFeed(ctx) {
  const user = requireAuth(ctx);
  const url = new URL(ctx.request.url);
  const limit = clampInt(url.searchParams.get('limit'), 1, 30, 20);
  const beforeRaw = url.searchParams.get('before');
  const before = beforeRaw !== null ? parsePositiveInt(beforeRaw) : null;
  if (beforeRaw !== null && before === null) throw new ApiError(400, 'before 参数无效');
  const staffFlag = isStaff(user) ? 1 : 0;
  const sql = `
    SELECT m.id, m.author_id, m.body, m.visibility, m.created_at, m.updated_at,
           u.qq_id, u.nickname, u.avatar_color, apr.role AS author_role,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = u.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS author_banned,
           mb.banned_by, mb.reason AS ban_reason, mb.created_at AS banned_at,
           (SELECT COUNT(*) FROM moment_likes l WHERE l.moment_id = m.id) AS like_count,
           (SELECT COUNT(*) FROM moment_comments c WHERE c.moment_id = m.id) AS comment_count,
           EXISTS(SELECT 1 FROM moment_likes l2 WHERE l2.moment_id = m.id AND l2.user_id = ?) AS liked,
           EXISTS(SELECT 1 FROM friendships f WHERE f.user_id = ? AND f.friend_id = m.author_id) AS is_friend
    FROM moments m
    JOIN users u ON u.id = m.author_id
    LEFT JOIN platform_roles apr ON apr.user_id = m.author_id
    LEFT JOIN moment_bans mb ON mb.moment_id = m.id
    WHERE (
      ? = 1
      OR m.visibility = 'public'
      OR (m.visibility = 'friends' AND (
        m.author_id = ?
        OR EXISTS(SELECT 1 FROM friendships f2 WHERE f2.user_id = ? AND f2.friend_id = m.author_id)
      ))
      OR (m.visibility = 'self' AND m.author_id = ?)
    )
    AND (mb.moment_id IS NULL OR ? = 1)
    ${before ? 'AND m.id < ?' : ''}
    ORDER BY m.id DESC
    LIMIT ?
  `;
  const binds = [user.id, user.id, staffFlag, user.id, user.id, user.id, staffFlag];
  if (before) binds.push(before);
  binds.push(limit + 1);
  const rows = await ctx.env.DB.prepare(sql).bind(...binds).all();
  const list = rows.results || [];
  const hasMore = list.length > limit;
  const page = hasMore ? list.slice(0, limit) : list;
  return json({
    ok: true,
    moments: page.map((row) => formatMomentRow(row, user, {
      staff: isStaff(user),
      friend: Boolean(row.is_friend),
      liked: Boolean(row.liked)
    })),
    hasMore,
    nextBefore: page.length ? page[page.length - 1].id : null
  });
}

async function handleCreateMoment(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const text = requireText(body.body, '朋友圈内容', 1, 1000);
  const visibility = momentVisibility(body.visibility);
  const now = nowSec();
  const result = await ctx.env.DB.prepare(`
    INSERT INTO moments (author_id, body, visibility, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `).bind(user.id, text, visibility, now, now).run();
  const row = await getMomentRow(ctx.env, result.meta.last_row_id);
  return json({
    ok: true,
    moment: formatMomentRow(row, user, { staff: isStaff(user) })
  }, 201);
}

async function handleUpdateMoment(ctx, momentId) {
  const user = requireAuth(ctx);
  const row = await getMomentRow(ctx.env, momentId);
  if (!row) throw new ApiError(404, '朋友圈不存在');
  if (row.author_id !== user.id) throw new ApiError(403, '只能修改自己的朋友圈');
  if (row.visibility === 'self') throw new ApiError(400, '仅自己可见的内容不能更改范围');
  const body = await readJson(ctx.request);
  const visibility = momentVisibility(body.visibility);
  if (visibility === 'self') {
    // 允许从公开/好友范围收回为仅自己可见
  }
  await ctx.env.DB.prepare(
    'UPDATE moments SET visibility = ?, updated_at = ? WHERE id = ?'
  ).bind(visibility, nowSec(), momentId).run();
  const updated = await getMomentForViewer(ctx.env, momentId, user);
  return json({ ok: true, moment: updated.moment });
}

async function handleDeleteMoment(ctx, momentId) {
  const user = requireAuth(ctx);
  const row = await getMomentRow(ctx.env, momentId);
  if (!row) throw new ApiError(404, '朋友圈不存在');
  if (row.author_id !== user.id && !isStaff(user)) {
    throw new ApiError(403, '没有权限删除这条朋友圈');
  }
  if (row.author_role === 'developer' && !isDeveloper(user)) {
    throw new ApiError(403, '开发者内容不受管理员控制');
  }
  await ctx.env.DB.prepare('DELETE FROM moments WHERE id = ?').bind(momentId).run();
  return json({ ok: true });
}

async function handleBanMoment(ctx, momentId) {
  const user = requireStaff(ctx);
  const row = await getMomentRow(ctx.env, momentId);
  if (!row) throw new ApiError(404, '朋友圈不存在');
  if (row.author_role === 'developer' && !isDeveloper(user)) {
    throw new ApiError(403, '开发者内容不受管理员控制');
  }
  const body = await readJson(ctx.request);
  const reason = requireText(body.reason, '封禁理由', 5, 300);
  await ctx.env.DB.prepare(`
    INSERT INTO moment_bans (moment_id, banned_by, reason, created_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(moment_id) DO UPDATE SET
      banned_by = excluded.banned_by, reason = excluded.reason, created_at = excluded.created_at
  `).bind(momentId, user.id, reason, nowSec()).run();
  return json({ ok: true });
}

async function handleUnbanMoment(ctx, momentId) {
  const user = requireStaff(ctx);
  const row = await getMomentRow(ctx.env, momentId);
  if (!row) throw new ApiError(404, '朋友圈不存在');
  if (row.author_role === 'developer' && !isDeveloper(user)) {
    throw new ApiError(403, '开发者内容不受管理员控制');
  }
  await ctx.env.DB.prepare('DELETE FROM moment_bans WHERE moment_id = ?')
    .bind(momentId).run();
  return json({ ok: true });
}

async function handleToggleMomentLike(ctx, momentId) {
  const user = requireAuth(ctx);
  const row = await getMomentRow(ctx.env, momentId);
  if (!row) throw new ApiError(404, '朋友圈不存在');
  if (!(await canViewMoment(ctx.env, row, user))) throw new ApiError(403, '无权查看这条朋友圈');
  if (row.banned_at) throw new ApiError(403, '该帖子已被封禁');
  const friend = row.author_id !== user.id
    ? await isFriend(ctx.env, user.id, row.author_id)
    : false;
  const canInteract = row.visibility === 'public'
    || (row.visibility === 'friends' && (row.author_id === user.id || friend));
  if (!canInteract) throw new ApiError(403, '这条朋友圈不允许点赞');
  const exists = await ctx.env.DB.prepare(
    'SELECT 1 FROM moment_likes WHERE moment_id = ? AND user_id = ?'
  ).bind(momentId, user.id).first();
  if (exists) {
    await ctx.env.DB.prepare(
      'DELETE FROM moment_likes WHERE moment_id = ? AND user_id = ?'
    ).bind(momentId, user.id).run();
  } else {
    await ctx.env.DB.prepare(
      'INSERT INTO moment_likes (moment_id, user_id, created_at) VALUES (?, ?, ?)'
    ).bind(momentId, user.id, nowSec()).run();
  }
  const count = await ctx.env.DB.prepare(
    'SELECT COUNT(*) AS n FROM moment_likes WHERE moment_id = ?'
  ).bind(momentId).first();
  return json({ ok: true, liked: !exists, likeCount: count.n || 0 });
}

async function handleMomentComments(ctx, momentId) {
  const user = requireAuth(ctx);
  const { row } = await getMomentForViewer(ctx.env, momentId, user);
  const rows = await ctx.env.DB.prepare(`
    SELECT c.id, c.body, c.created_at, c.user_id,
           u.qq_id, u.nickname, u.avatar_color, cpr.role AS commenter_role,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = u.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS commenter_banned
    FROM moment_comments c
    JOIN users u ON u.id = c.user_id
    LEFT JOIN platform_roles cpr ON cpr.user_id = c.user_id
    WHERE c.moment_id = ?
    ORDER BY c.id ASC
  `).bind(momentId).all();
  return json({
    ok: true,
    comments: (rows.results || []).map((comment) => ({
      id: comment.id,
      body: comment.body,
      createdAt: comment.created_at * 1000,
      user: {
        id: comment.user_id,
        qqId: comment.qq_id,
        nickname: comment.nickname,
        avatarColor: comment.avatar_color,
        banned: Boolean(comment.commenter_banned)
      },
      canDelete: comment.user_id === user.id
        || (row.author_id === user.id && row.author_role !== 'developer')
        || (isStaff(user)
          && row.author_role !== 'developer'
          && comment.commenter_role !== 'developer')
    }))
  });
}

async function handleCreateMomentComment(ctx, momentId) {
  const user = requireAuth(ctx);
  const { row } = await getMomentForViewer(ctx.env, momentId, user);
  const friend = row.author_id !== user.id
    ? await isFriend(ctx.env, user.id, row.author_id)
    : false;
  const canInteract = row.visibility === 'public'
    || (row.visibility === 'friends' && (row.author_id === user.id || friend));
  if (row.banned_at || !canInteract) throw new ApiError(403, '这条朋友圈不允许评论');
  const body = await readJson(ctx.request);
  const text = requireText(body.body, '评论', 1, 500);
  const result = await ctx.env.DB.prepare(`
    INSERT INTO moment_comments (moment_id, user_id, body, created_at)
    VALUES (?, ?, ?, ?)
  `).bind(momentId, user.id, text, nowSec()).run();
  return json({
    ok: true,
    comment: {
      id: result.meta.last_row_id,
      body: text,
      createdAt: Date.now(),
      user: {
        id: user.id,
        qqId: user.qqId,
        nickname: user.nickname,
        avatarColor: user.avatarColor
      },
      canDelete: true
    }
  }, 201);
}

async function handleDeleteMomentComment(ctx, momentId, commentId) {
  const user = requireAuth(ctx);
  const moment = await getMomentRow(ctx.env, momentId);
  if (!moment) throw new ApiError(404, '朋友圈不存在');
  const comment = await ctx.env.DB.prepare(
    `SELECT c.*, pr.role AS commenter_role
     FROM moment_comments c
     LEFT JOIN platform_roles pr ON pr.user_id = c.user_id
     WHERE c.id = ? AND c.moment_id = ?`
  ).bind(commentId, momentId).first();
  if (!comment) throw new ApiError(404, '评论不存在');
  if (comment.user_id !== user.id && moment.author_id !== user.id && !isStaff(user)) {
    throw new ApiError(403, '没有权限删除这条评论');
  }
  if (!isDeveloper(user) && (
    moment.author_role === 'developer' || comment.commenter_role === 'developer'
  )) {
    throw new ApiError(403, '开发者内容不受管理员控制');
  }
  await ctx.env.DB.prepare('DELETE FROM moment_comments WHERE id = ?')
    .bind(commentId).run();
  return json({ ok: true });
}

/* -------------------------------------------------------------------------- */
/* 平台管理 / 封号                                                             */
/* -------------------------------------------------------------------------- */

async function handleAdminSummary(ctx) {
  const user = requireStaff(ctx);
  const admins = await ctx.env.DB.prepare(`
    SELECT u.id, u.qq_id, u.nickname, u.avatar_color, pr.created_at,
           EXISTS(
             SELECT 1 FROM user_bans ub
             LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
             WHERE ub.user_id = u.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())
           ) AS banned
    FROM platform_roles pr
    JOIN users u ON u.id = pr.user_id
    WHERE pr.role = 'admin'
    ORDER BY pr.created_at ASC
  `).all();
  const requestSql = isDeveloper(user)
    ? `SELECT br.*, target.qq_id AS target_qq_id, target.nickname AS target_nickname,
              requester.qq_id AS requester_qq_id, requester.nickname AS requester_nickname,
              EXISTS(SELECT 1 FROM user_bans ub LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
                     WHERE ub.user_id = target.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())) AS target_banned,
              EXISTS(SELECT 1 FROM user_bans ub LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
                     WHERE ub.user_id = requester.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())) AS requester_banned
       FROM ban_requests br
       JOIN users target ON target.id = br.target_user_id
       JOIN users requester ON requester.id = br.requested_by
       ORDER BY CASE br.status WHEN 'pending' THEN 0 ELSE 1 END, br.id DESC
       LIMIT 100`
    : `SELECT br.*, target.qq_id AS target_qq_id, target.nickname AS target_nickname,
              requester.qq_id AS requester_qq_id, requester.nickname AS requester_nickname,
              EXISTS(SELECT 1 FROM user_bans ub LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
                     WHERE ub.user_id = target.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())) AS target_banned,
              EXISTS(SELECT 1 FROM user_bans ub LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
                     WHERE ub.user_id = requester.id AND (be.expires_at IS NULL OR be.expires_at > unixepoch())) AS requester_banned
       FROM ban_requests br
       JOIN users target ON target.id = br.target_user_id
       JOIN users requester ON requester.id = br.requested_by
       WHERE br.requested_by = ?
       ORDER BY br.id DESC
       LIMIT 100`;
  const requests = isDeveloper(user)
    ? await ctx.env.DB.prepare(requestSql).all()
    : await ctx.env.DB.prepare(requestSql).bind(user.id).all();
  const bans = isDeveloper(user)
    ? await ctx.env.DB.prepare(`
        SELECT ub.user_id, ub.reason, ub.created_at, be.expires_at,
               u.qq_id, u.nickname, u.avatar_color
        FROM user_bans ub
        JOIN users u ON u.id = ub.user_id
        LEFT JOIN ban_expirations be ON be.user_id = ub.user_id
        WHERE be.expires_at IS NULL OR be.expires_at > unixepoch()
        ORDER BY ub.created_at DESC
        LIMIT 100
      `).all()
    : { results: [] };
  return json({
    ok: true,
    role: user.role,
    bans: (bans.results || []).map((row) => ({
      userId: row.user_id,
      qqId: row.qq_id,
      nickname: row.nickname,
      avatarColor: row.avatar_color,
      reason: row.reason,
      createdAt: row.created_at * 1000,
      expiresAt: row.expires_at ? row.expires_at * 1000 : null
    })),
    admins: (admins.results || []).map((row) => ({
      id: row.id,
      qqId: row.qq_id,
      nickname: row.nickname,
      avatarColor: row.avatar_color,
      banned: Boolean(row.banned),
      createdAt: row.created_at * 1000
    })),
    maxAdmins: 5,
    requests: (requests.results || []).map((row) => ({
      id: row.id,
      target: {
        id: row.target_user_id,
        qqId: row.target_qq_id,
        nickname: row.target_nickname,
        banned: Boolean(row.target_banned)
      },
      requester: {
        id: row.requested_by,
        qqId: row.requester_qq_id,
        nickname: row.requester_nickname,
        banned: Boolean(row.requester_banned)
      },
      reason: row.reason,
      status: row.status,
      createdAt: row.created_at * 1000
    }))
  });
}

async function handleAdminSearchUsers(ctx) {
  const staff = requireStaff(ctx);
  const q = cleanText(new URL(ctx.request.url).searchParams.get('q'), 40);
  if (!q) return json({ ok: true, users: [] });
  const rows = await ctx.env.DB.prepare(`
    SELECT u.id, u.qq_id, u.nickname, u.avatar_color, u.bio, u.created_at,
           pr.role, ub.reason AS ban_reason, be.expires_at AS ban_expires_at
    FROM users u
    LEFT JOIN platform_roles pr ON pr.user_id = u.id
    LEFT JOIN user_bans ub ON ub.user_id = u.id
    LEFT JOIN ban_expirations be ON be.user_id = u.id
    WHERE u.qq_id = ? OR u.nickname LIKE ? ESCAPE '\\'
    ORDER BY CASE WHEN u.qq_id = ? THEN 0 ELSE 1 END, u.nickname
    LIMIT 20
  `).bind(q, `%${escapeLike(q)}%`, q).all();
  const developer = isDeveloper(staff);
  const users = await Promise.all((rows.results || []).map(async (row) => {
    const active = Boolean(row.ban_reason)
      && (!row.ban_expires_at || row.ban_expires_at > nowSec());
    let recoverySalt = null;
    if (developer) {
      recoverySalt = await ensureRecoverySalt(ctx.env, row.id);
    }
    return {
      ...publicUser(row),
      role: row.role || 'user',
      banned: active,
      banReason: active ? row.ban_reason : '',
      banExpiresAt: active && row.ban_expires_at ? row.ban_expires_at * 1000 : null,
      recoverySalt
    };
  }));
  return json({ ok: true, users });
}

async function handleAddAdmin(ctx) {
  const developer = requireDeveloper(ctx);
  const body = await readJson(ctx.request);
  const qqId = cleanText(body.qqId, 20);
  const target = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE qq_id = ?'
  ).bind(qqId).first();
  if (!target) throw new ApiError(404, '找不到这个 L 号');
  if (await isBanned(ctx.env, target.id)) {
    throw new ApiError(409, '已封禁账号不能设为管理员');
  }
  if (target.id === developer.id) throw new ApiError(400, '开发者不能被重复添加');
  const existing = await ctx.env.DB.prepare(
    'SELECT role FROM platform_roles WHERE user_id = ?'
  ).bind(target.id).first();
  if (existing) throw new ApiError(409, existing.role === 'developer' ? '该账号是开发者' : '该账号已经是管理员');
  const count = await ctx.env.DB.prepare(
    "SELECT COUNT(*) AS n FROM platform_roles WHERE role = 'admin'"
  ).first();
  if ((count.n || 0) >= 5) throw new ApiError(400, '平台管理员最多 5 人');
  await ctx.env.DB.prepare(
    "INSERT INTO platform_roles (user_id, role, created_at) VALUES (?, 'admin', ?)"
  ).bind(target.id, nowSec()).run();
  return json({ ok: true, user: publicUser(target) });
}

async function handleRemoveAdmin(ctx, targetUserId) {
  const developer = requireDeveloper(ctx);
  const role = await ctx.env.DB.prepare(
    'SELECT role FROM platform_roles WHERE user_id = ?'
  ).bind(targetUserId).first();
  if (!role) throw new ApiError(404, '该账号不是管理员');
  if (role.role === 'developer') throw new ApiError(400, '不能移除开发者');
  await ctx.env.DB.prepare(
    "DELETE FROM platform_roles WHERE user_id = ? AND role = 'admin'"
  ).bind(targetUserId).run();
  return json({ ok: true });
}

async function handleCreateBanRequest(ctx) {
  const user = requireStaff(ctx);
  const body = await readJson(ctx.request);
  const targetId = parsePositiveInt(body.userId);
  const reason = requireText(body.reason, '封号理由', 5, 300);
  if (!targetId) throw new ApiError(400, '请选择要处理的用户');
  if (targetId === user.id) throw new ApiError(400, '不能对自己提交封号申请');
  const target = await ctx.env.DB.prepare(`
    SELECT u.id, u.qq_id, u.nickname, pr.role
    FROM users u
    LEFT JOIN platform_roles pr ON pr.user_id = u.id
    WHERE u.id = ?
  `).bind(targetId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  if (target.role === 'developer') throw new ApiError(403, '开发者账号不受封禁');
  if (await isBanned(ctx.env, targetId)) {
    throw new ApiError(409, '该账号已经被封禁');
  }
  if (!isDeveloper(user) && target.role === 'admin') {
    throw new ApiError(403, '管理员不能封禁其他管理员');
  }
  const pending = await ctx.env.DB.prepare(
    "SELECT 1 FROM ban_requests WHERE target_user_id = ? AND status = 'pending'"
  ).bind(targetId).first();
  if (pending) throw new ApiError(409, '该用户已有一条待处理的封号申请');
  const result = await ctx.env.DB.prepare(`
    INSERT INTO ban_requests (target_user_id, requested_by, reason, status, created_at)
    VALUES (?, ?, ?, 'pending', ?)
  `).bind(targetId, user.id, reason, nowSec()).run();
  return json({ ok: true, requestId: result.meta.last_row_id }, 201);
}

async function handleBanUser(ctx) {
  const developer = requireDeveloper(ctx);
  const body = await readJson(ctx.request);
  const qqId = cleanText(body.qqId, 20);
  const reason = requireText(body.reason, '封禁原因', 3, 300);
  if (!qqId) throw new ApiError(400, '请输入要封禁的 L 号');
  const target = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE qq_id = ?'
  ).bind(qqId).first();
  if (!target) throw new ApiError(404, '该 L 号不存在');
  if (target.id === developer.id) throw new ApiError(400, '不能封禁开发者自己');
  const targetRole = await getPlatformRole(ctx.env, target.id);
  if (targetRole === 'developer') throw new ApiError(403, '不能封禁开发者');
  const rawHours = Number(body.durationHours);
  const permanent = Boolean(body.permanent) || !Number.isFinite(rawHours) || rawHours <= 0;
  const hours = permanent ? null : clampInt(rawHours, 1, 24 * 365 * 10, 24);
  const expiresAt = hours ? nowSec() + hours * 3600 : null;
  await applyBan(ctx.env, target.id, reason, developer.id, expiresAt);
  return json({
    ok: true,
    target: publicUser(target),
    banReason: reason,
    banExpiresAt: expiresAt ? expiresAt * 1000 : null
  });
}

async function handleResetUserProfile(ctx, targetUserId) {
  const moderator = requireStaff(ctx);
  const body = await readJson(ctx.request);
  const reason = requireText(body.reason, '重置原因', 3, 300);
  const target = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(targetUserId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  if (target.id === moderator.id) throw new ApiError(400, '不能重置自己的资料');
  const targetRole = await getPlatformRole(ctx.env, target.id);
  if (targetRole === 'developer') throw new ApiError(403, '开发者账号不受管理员控制');
  if (!isDeveloper(moderator) && targetRole === 'admin') {
    throw new ApiError(403, '管理员不能重置其他管理员的资料');
  }
  const nickname = makeResetNickname(target.qq_id);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('UPDATE users SET nickname = ?, bio = ? WHERE id = ?')
      .bind(nickname, '', target.id),
    ctx.env.DB.prepare(`
      INSERT INTO profile_resets
        (user_id, reset_by, reason, old_nickname, old_bio, new_nickname, created_at, seen_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
    `).bind(
      target.id, moderator.id, reason,
      target.nickname || '', target.bio || '', nickname, nowSec()
    )
  ]);
  return json({
    ok: true,
    nickname,
    bio: '',
    target: publicUser({ ...target, nickname, bio: '' })
  });
}

async function handleUnbanUser(ctx, targetUserId) {
  const developer = requireDeveloper(ctx);
  const target = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(targetUserId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  if (!(await isBanned(ctx.env, targetUserId))) {
    throw new ApiError(400, '该用户当前没有被封禁');
  }
  await removeBan(ctx.env, targetUserId);
  return json({ ok: true, target: publicUser(target) });
}

async function handleReviewBanRequest(ctx, requestId, action) {
  const developer = requireDeveloper(ctx);
  const request = await ctx.env.DB.prepare(
    "SELECT * FROM ban_requests WHERE id = ? AND status = 'pending'"
  ).bind(requestId).first();
  if (!request) throw new ApiError(404, '封号申请不存在或已处理');
  if (action === 'approve') {
    const now = nowSec();
    await applyBan(ctx.env, request.target_user_id, request.reason, developer.id, null);
    await ctx.env.DB.prepare(
      "UPDATE ban_requests SET status = 'approved', reviewed_by = ?, reviewed_at = ? WHERE id = ?"
    ).bind(developer.id, now, requestId).run();
  } else {
    await ctx.env.DB.prepare(
      "UPDATE ban_requests SET status = 'rejected', reviewed_by = ?, reviewed_at = ? WHERE id = ?"
    ).bind(developer.id, nowSec(), requestId).run();
  }
  return json({ ok: true });
}

async function handleDeveloperResetPassword(ctx, targetUserId) {
  const developer = requireDeveloper(ctx);
  const body = await readJson(ctx.request);
  const newPassword = String(body.newPassword ?? '');
  if (newPassword.length < 6) throw new ApiError(400, '临时密码至少需要 6 位');
  if (newPassword.length > 72) throw new ApiError(400, '临时密码不能超过 72 位');
  const target = await ctx.env.DB.prepare(
    "SELECT u.*, pr.role FROM users u LEFT JOIN platform_roles pr ON pr.user_id = u.id WHERE u.id = ?"
  ).bind(targetUserId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  const { pbkdf2Iterations } = cfg(ctx.env);
  const hash = await makePasswordHash(newPassword, pbkdf2Iterations);
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .bind(hash, targetUserId),
    ctx.env.DB.prepare(`
      INSERT INTO password_flags (user_id, must_change, updated_at)
      VALUES (?, 1, ?)
      ON CONFLICT(user_id) DO UPDATE SET must_change = 1, updated_at = excluded.updated_at
    `).bind(targetUserId, nowSec()),
    ctx.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetUserId)
  ]);
  return json({ ok: true, target: publicUser(target) });
}

async function handleDecodeRecoveryCode(ctx, targetUserId) {
  requireDeveloper(ctx);
  const target = await ctx.env.DB.prepare(
    'SELECT * FROM users WHERE id = ?'
  ).bind(targetUserId).first();
  if (!target) throw new ApiError(404, '用户不存在');
  const result = await nextRecoveryCode(ctx.env, target.id);
  return json({
    ok: true,
    ...result,
    target: publicUser(target)
  });
}

async function handleDecryptBySalt(ctx) {
  requireDeveloper(ctx);
  const body = await readJson(ctx.request);
  const salt = String(body.salt ?? '').replace(/[\s-]/g, '');
  if (!/^\d{18}$/.test(salt)) throw new ApiError(400, '恢复盐必须是 18 位数字');
  const row = await ctx.env.DB.prepare(
    'SELECT user_id FROM user_recovery WHERE salt = ?'
  ).bind(salt).first();
  if (!row) throw new ApiError(404, '没有找到这个恢复盐对应的账号');
  const result = await nextRecoveryCode(ctx.env, row.user_id);
  return json({ ok: true, ...result });
}

async function handleResetPassword(ctx) {
  const body = await readJson(ctx.request);
  const qqId = cleanText(body.qqId, 20);
  const salt = String(body.salt ?? '').replace(/[\s-]/g, '');
  const recoveryCode = String(body.recoveryCode ?? '').trim();
  const newPassword = String(body.newPassword ?? '');
  if (!qqId) throw new ApiError(400, '请输入 L 号');
  if (!/^\d{18}$/.test(salt)) throw new ApiError(400, '恢复盐必须是 18 位数字');
  if (!/^\d{8}$/.test(recoveryCode)) throw new ApiError(400, '找回码必须是 8 位数字');
  if (newPassword.length < 6) throw new ApiError(400, '新密码至少需要 6 位');
  if (newPassword.length > 72) throw new ApiError(400, '新密码不能超过 72 位');
  checkResetRate(ctx.request, qqId);

  const target = await ctx.env.DB.prepare(
    'SELECT id, qq_id FROM users WHERE qq_id = ?'
  ).bind(qqId).first();
  if (!target) throw new ApiError(400, 'L 号、恢复盐或找回码不正确');
  const current = await currentRecoveryCode(ctx.env, target.id);
  if (!current || salt !== current.salt || recoveryCode !== current.code) {
    throw new ApiError(400, 'L 号、恢复盐或找回码不正确，或找回码已经更新');
  }

  const { pbkdf2Iterations } = cfg(ctx.env);
  const passwordHash = await makePasswordHash(newPassword, pbkdf2Iterations);
  const now = nowSec();
  await ctx.env.DB.batch([
    ctx.env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?')
      .bind(passwordHash, target.id),
    ctx.env.DB.prepare(`
      INSERT INTO password_flags (user_id, must_change, updated_at)
      VALUES (?, 0, ?)
      ON CONFLICT(user_id) DO UPDATE SET must_change = 0, updated_at = excluded.updated_at
    `).bind(target.id, now),
    ctx.env.DB.prepare(`
      UPDATE recovery_counters SET counter = counter + 1, updated_at = ?
      WHERE user_id = ?
    `).bind(now, target.id),
    ctx.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target.id)
  ]);
  clearResetRate(ctx.request, qqId);
  return json({ ok: true });
}

async function handleBootstrap(ctx) {
  if (!ctx.auth) return json({ ok: true, authenticated: false });
  const user = ctx.auth.user;
  if (!user.recoverySalt) {
    user.recoverySalt = await ensureRecoverySalt(ctx.env, user.id);
  }
  const [conversations, friends, requests] = await Promise.all([
    listConversations(ctx.env, user.id),
    listFriends(ctx.env, user.id),
    listFriendRequests(ctx.env, user.id)
  ]);
  await Promise.all(
    conversations
      .filter((conversation) => conversation.type === 'group' && !conversation.groupNo)
      .map(async (conversation) => {
        conversation.groupNo = await ensureGroupCode(ctx.env, conversation.id);
      })
  );
  const profileReset = await takeProfileReset(ctx.env, user.id);
  return json({
    ok: true,
    me: user,
    profileReset,
    conversations,
    friends,
    requests,
    serverTime: Date.now()
  });
}

async function handleSync(ctx) {
  const user = requireAuth(ctx);
  const url = new URL(ctx.request.url);
  const conversationId = parsePositiveInt(url.searchParams.get('conversationId'));
  const afterRaw = url.searchParams.get('after');
  const updatesAfterRaw = url.searchParams.get('updatesAfter');
  const after = afterRaw !== null ? Number(afterRaw) : null;
  if (afterRaw !== null && (!Number.isSafeInteger(after) || after < 0)) {
    throw new ApiError(400, 'after 参数无效');
  }
  const updatesAfter = updatesAfterRaw !== null ? Number(updatesAfterRaw) : 0;
  if (!Number.isSafeInteger(updatesAfter) || updatesAfter < 0) {
    throw new ApiError(400, 'updatesAfter 参数无效');
  }
  const updatesThrough = nowSec();

  // 设备端（slim=1）：只返回它真正解析的字段，不再顺带查好友申请、资料重置、全员名单，
  // 少 3 条查询 + 一堆成员 JOIN，轮询成本明显下降。网页端不带 slim，行为不变。
  const slim = url.searchParams.get('slim') === '1';
  // 聊天页轮询只需要增量消息：设备已有会话列表，不必每轮都重查一遍（这一步是 D1 的主要账单）
  const chatOnly = slim && conversationId > 0;

  const conversations = chatOnly ? null : await listConversations(ctx.env, user.id, { slim });
  let messages = [];
  let messageUpdates = [];
  if (conversationId) {
    await requireConversation(ctx.env, conversationId, user.id);
    if (after !== null) {
      messages = await listMessages(ctx.env, conversationId, {
        after, limit: 100, viewerId: user.id
      });
    }
    if (updatesAfterRaw !== null) {
      messageUpdates = await listRecentMessageUpdates(
        ctx.env, conversationId, updatesAfter, user.id
      );
    }
  }
  const payload = {
    ok: true,
    messages,
    messageUpdates,
    latestId: messages.length ? messages[messages.length - 1].id : (after || 0),
    updatesThrough,
    serverTime: Date.now()
  };
  if (conversations) payload.conversations = conversations;
  if (!slim) {
    payload.requests = await listFriendRequests(ctx.env, user.id);
    payload.profileReset = await takeProfileReset(ctx.env, user.id);
  }
  return json(payload);
}

/* -------------------------------------------------------------------------- */
/* 多媒体：私有存储、上传、短时访问凭证                                          */
/* -------------------------------------------------------------------------- */

const MEDIA_TTL_SECONDS = 30 * 24 * 60 * 60;      // 聊天图片 / 语音保留 30 天
const MEDIA_TOKEN_TTL_SECONDS = 120;              // 单次访问凭证 2 分钟

const MEDIA_TYPES = {
  image:  { maxBytes: 8 * 1024 * 1024, bucket: 'chat-images', kind: 'image' },
  flash:  { maxBytes: 8 * 1024 * 1024, bucket: 'chat-images', kind: 'image' },
  voice:  { maxBytes: 4 * 1024 * 1024, bucket: 'chat-voices', kind: 'audio' },
  avatar: { maxBytes: 3 * 1024 * 1024, bucket: 'avatars',     kind: 'image' }
};

// 发送限制：任意一条命中就拒绝
const MEDIA_RESTRICTIONS = {
  image:  ['send_all', 'send_image'],
  flash:  ['send_all', 'send_image'],
  voice:  ['send_all', 'send_voice'],
  avatar: ['send_all']
};

function asciiAt(bytes, start, end) {
  let out = '';
  for (let i = start; i < end && i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  return out;
}

/**
 * 只认文件头，不认客户端声明的 Content-Type。
 * 返回 null 表示不是允许的类型，直接拒绝。
 */
function sniffMedia(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { kind: 'image', mime: 'image/png', ext: 'png' };
  }
  if (asciiAt(bytes, 0, 4) === 'RIFF' && asciiAt(bytes, 8, 12) === 'WEBP') {
    return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  }
  if (asciiAt(bytes, 4, 8) === 'ftyp') {
    const brand = asciiAt(bytes, 8, 12);
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      return { kind: 'image', mime: 'image/heic', ext: 'heic' };
    }
    if (['M4A ', 'mp42', 'mp41', 'isom', 'iso5'].includes(brand)) {
      return { kind: 'audio', mime: 'audio/mp4', ext: 'm4a' };
    }
    return null;
  }
  if (asciiAt(bytes, 0, 4) === 'OggS') {
    return { kind: 'audio', mime: 'audio/ogg', ext: 'ogg' };
  }
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: 'audio', mime: 'audio/webm', ext: 'webm' };
  }
  if (asciiAt(bytes, 0, 3) === 'ID3') {
    return { kind: 'audio', mime: 'audio/mpeg', ext: 'mp3' };
  }
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) {
    return { kind: 'audio', mime: 'audio/aac', ext: 'aac' };
  }
  return null;
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* -------------------------------------------------------------------------- */
/* 纯规则图片检测（不依赖任何外部服务）                                         */
/* 判定能做什么：拦结构性异常（像素炸弹、极端比例、动图、无法解析的容器）。       */
/* 判定不能做什么：识别色情 / 暴力 / 违禁内容——这类只能靠举报转人工。           */
/* -------------------------------------------------------------------------- */

const IMAGE_RULE_LIMITS = {
  maxPixels: 12 * 1000 * 1000, // 1200 万像素，超过容易是解压炸弹
  minSide: 16,                 // 单边过小，基本是无效图或探测图
  maxSide: 8192,
  maxRatio: 8                  // 超过 8:1 的长条图 / 截图拼接不接收
};

function pngHasAnimation(bytes) {
  let i = 8;
  while (i + 8 <= bytes.length) {
    const len = ((bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3]) >>> 0;
    const type = asciiAt(bytes, i + 4, i + 8);
    if (type === 'acTL') return true;
    if (type === 'IDAT' || type === 'IEND') return false;
    if (len > bytes.length) return false;
    i += 12 + len;
  }
  return false;
}

/** 只解析容器头拿真实像素尺寸，不解码像素。无法识别返回 null。 */
function imageDimensions(bytes, mime) {
  try {
    if (mime === 'image/png') {
      if (bytes.length < 24) return null;
      const width = (((bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19]) >>> 0);
      const height = (((bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23]) >>> 0);
      if (!width || !height) return null;
      return { width, height, animated: pngHasAnimation(bytes) };
    }
    if (mime === 'image/jpeg') {
      let i = 2;
      while (i + 9 < bytes.length) {
        if (bytes[i] !== 0xff) { i += 1; continue; }
        const marker = bytes[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        const len = (bytes[i + 2] << 8) | bytes[i + 3];
        if (len < 2) return null;
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
          const height = (bytes[i + 5] << 8) | bytes[i + 6];
          const width = (bytes[i + 7] << 8) | bytes[i + 8];
          if (!width || !height) return null;
          return { width, height, animated: false };
        }
        i += 2 + len;
      }
      return null;
    }
    if (mime === 'image/webp') {
      const chunk = asciiAt(bytes, 12, 16);
      if (chunk === 'VP8X' && bytes.length > 30) {
        const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
        const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
        return { width, height, animated: Boolean(bytes[20] & 0x02) };
      }
      if (chunk === 'VP8 ' && bytes.length > 30) {
        const width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
        const height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
        if (!width || !height) return null;
        return { width, height, animated: false };
      }
      if (chunk === 'VP8L' && bytes.length > 25) {
        const width = 1 + (((bytes[21] & 0x3f) << 8) | bytes[22]);
        const height = 1 + (((bytes[23] & 0x0f) << 10) | (bytes[24] << 2) | ((bytes[25] & 0xc0) >> 6));
        return { width, height, animated: false };
      }
      return null;
    }
  } catch (_) {
    return null;
  }
  return null;
}

/**
 * 纯规则检测结果：
 *   normal         结构合规，直接放行
 *   pending_review 无法解析（如 HEIC），先不给别人看，等人工
 *   rejected       结构性违规，直接拒收
 */
function scanImageByRules(bytes, mime) {
  const dim = imageDimensions(bytes, mime);
  if (!dim) {
    return { status: 'pending_review', reason: 'unable_to_parse', width: 0, height: 0 };
  }
  const { width, height, animated } = dim;
  if (animated) {
    return { status: 'rejected', reason: 'animated_not_allowed', width, height };
  }
  if (width < IMAGE_RULE_LIMITS.minSide || height < IMAGE_RULE_LIMITS.minSide) {
    return { status: 'rejected', reason: 'image_too_small', width, height };
  }
  if (width > IMAGE_RULE_LIMITS.maxSide || height > IMAGE_RULE_LIMITS.maxSide) {
    return { status: 'rejected', reason: 'side_too_large', width, height };
  }
  if (width * height > IMAGE_RULE_LIMITS.maxPixels) {
    return { status: 'rejected', reason: 'pixel_bomb', width, height };
  }
  const ratio = Math.max(width, height) / Math.max(1, Math.min(width, height));
  if (ratio > IMAGE_RULE_LIMITS.maxRatio) {
    return { status: 'rejected', reason: 'extreme_aspect', width, height };
  }
  return { status: 'normal', reason: 'rule_pass', width, height };
}

const IMAGE_RULE_MESSAGES = {
  animated_not_allowed: '不支持动图，请发送静态图片',
  image_too_small: '图片分辨率过小',
  side_too_large: '图片单边超过 8192 像素',
  pixel_bomb: '图片像素总量超过 1200 万',
  extreme_aspect: '图片宽高比超过 8:1'
};

function imageRuleError(reason) {
  return new ApiError(422, IMAGE_RULE_MESSAGES[reason] || '图片不符合上传要求');
}

/**
 * 存储适配层：优先 R2 绑定，其次 Supabase Storage。
 * 业务代码只认 put / get / remove，换后端不用改业务。
 */
function mediaStorage(env) {
  if (env.MEDIA_BUCKET && typeof env.MEDIA_BUCKET.put === 'function') {
    return {
      provider: 'r2',
      async put(bucket, path, body, contentType) {
        await env.MEDIA_BUCKET.put(`${bucket}/${path}`, body, {
          httpMetadata: { contentType },
          customMetadata: { bucket }
        });
      },
      async get(bucket, path) {
        const object = await env.MEDIA_BUCKET.get(`${bucket}/${path}`);
        if (!object) return null;
        return {
          body: object.body,
          size: object.size,
          contentType: (object.httpMetadata && object.httpMetadata.contentType) || 'application/octet-stream'
        };
      },
      async remove(bucket, path) {
        await env.MEDIA_BUCKET.delete(`${bucket}/${path}`);
      }
    };
  }

  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && serviceKey) {
    const authHeaders = { authorization: `Bearer ${serviceKey}`, apikey: serviceKey };
    return {
      provider: 'supabase',
      async put(bucket, path, body, contentType) {
        const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
          method: 'POST',
          headers: { ...authHeaders, 'content-type': contentType, 'x-upsert': 'false' },
          body
        });
        if (!res.ok) {
          console.warn('[media:supabase] put', res.status);
          throw new ApiError(502, '文件写入失败，请稍后重试');
        }
      },
      async get(bucket, path) {
        const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, { headers: authHeaders });
        if (!res.ok) return null;
        return {
          body: res.body,
          size: Number(res.headers.get('content-length') || 0),
          contentType: res.headers.get('content-type') || 'application/octet-stream'
        };
      },
      async remove(bucket, path) {
        await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
          method: 'DELETE',
          headers: authHeaders
        });
      }
    };
  }

  throw new ApiError(503, '多媒体存储未配置：请绑定 R2 桶到 MEDIA_BUCKET，或配置 SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');
}

function base64UrlEncode(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function mediaSignKey(env) {
  const secret = String(env.MEDIA_SIGNING_KEY || '');
  if (secret.length < 16) {
    throw new ApiError(503, '多媒体签名密钥未配置（MEDIA_SIGNING_KEY 至少 16 位）');
  }
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/** 短时访问凭证：只对「这个媒体 + 这个用户」有效，2 分钟过期。 */
async function signMediaToken(env, mediaId, userId, ttl = MEDIA_TOKEN_TTL_SECONDS) {
  const expiresAt = nowSec() + ttl;
  const payload = `${mediaId}:${userId}:${expiresAt}`;
  const key = await mediaSignKey(env);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${expiresAt}.${base64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyMediaToken(env, token, mediaId, userId) {
  const raw = String(token || '');
  const dot = raw.indexOf('.');
  if (dot <= 0) return false;
  const expiresAt = Number(raw.slice(0, dot));
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= nowSec()) return false;
  const provided = raw.slice(dot + 1);
  const payload = `${mediaId}:${userId}:${expiresAt}`;
  const key = await mediaSignKey(env);
  const expected = base64UrlEncode(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)))
  );
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

async function assertMediaNotRestricted(env, userId, mediaType) {
  const types = MEDIA_RESTRICTIONS[mediaType] || [];
  if (!types.length) return;
  const placeholders = types.map(() => '?').join(',');
  const row = await env.DB.prepare(`
    SELECT restriction_type FROM media_restrictions
    WHERE user_id = ?
      AND restriction_type IN (${placeholders})
      AND (expires_at IS NULL OR expires_at > ?)
    LIMIT 1
  `).bind(userId, ...types, nowSec()).first();
  if (row) throw new ApiError(403, '你的多媒体发送权限已被限制');
}

async function loadMedia(env, mediaId) {
  return await env.DB.prepare(`
    SELECT id, sender_id, conversation_id, message_id, media_type,
           storage_provider, storage_bucket, storage_path, file_size, mime_type,
           media_status, moderation_status, created_at, expires_at, deleted_at
    FROM media_files WHERE id = ?
  `).bind(mediaId).first();
}

async function canReviewMedia(env, userId) {
  const role = await getPlatformRole(env, userId);
  if (role === 'admin' || role === 'developer') return true;
  const row = await env.DB.prepare(
    'SELECT 1 FROM media_review_permissions WHERE user_id = ?'
  ).bind(userId).first();
  return Boolean(row);
}

/**
 * 访问前置校验：状态、有效期、会话成员、审核隔离。
 * 返回 null 表示可以读，否则返回给调用方的错误。
 */
async function assertMediaReadable(env, media, userId) {
  if (!media) throw new ApiError(404, '文件不存在');
  if (media.deleted_at || media.media_status === 'deleted') throw new ApiError(410, '文件已删除');
  if (media.expires_at && media.expires_at <= nowSec()) {
    throw new ApiError(410, '图片已过期，无法查看。');
  }
  if (['destroyed', 'expired', 'failed'].includes(media.media_status)) {
    throw new ApiError(410, media.media_type === 'voice' ? '语音已过期，无法播放。' : '图片已过期，无法查看。');
  }
  if (media.media_type !== 'avatar') {
    if (!media.conversation_id) throw new ApiError(403, '文件未关联会话');
    await requireConversation(env, media.conversation_id, userId);
  }
  const owner = media.sender_id === userId;
  // 语音不做图片内容审核；只有图片 / 闪照 / 头像需要先过审。
  const needsClearance = ['image', 'flash', 'avatar'].includes(media.media_type);
  const cleared = ['normal', 'approved'].includes(media.moderation_status);
  const reviewer = needsClearance && !cleared ? await canReviewMedia(env, userId) : false;
  if (needsClearance && !cleared && !owner && !reviewer) {
    throw new ApiError(423, '该图片正在进行安全审核，暂不可查看');
  }
  if (needsClearance && media.moderation_status === 'rejected' && !reviewer) {
    throw new ApiError(410, '该文件未通过审核，已不可访问');
  }
}

async function handleMediaUpload(ctx) {
  const user = requireAuth(ctx);
  const contentType = ctx.request.headers.get('Content-Type') || '';
  if (!contentType.includes('multipart/form-data')) {
    throw new ApiError(415, '上传必须使用 multipart/form-data');
  }

  const form = await ctx.request.formData();
  const mediaType = String(form.get('mediaType') || 'image');
  const spec = MEDIA_TYPES[mediaType];
  if (!spec) throw new ApiError(400, '不支持的多媒体类型');

  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ApiError(400, '缺少上传文件');

  let conversationId = 0;
  if (mediaType !== 'avatar') {
    conversationId = Number(form.get('conversationId') || 0);
    if (!Number.isSafeInteger(conversationId) || conversationId <= 0) {
      throw new ApiError(400, '缺少有效的会话 ID');
    }
    await requireConversation(ctx.env, conversationId, user.id);
  }

  await assertMediaNotRestricted(ctx.env, user.id, mediaType);

  if (file.size > spec.maxBytes) {
    throw new ApiError(413, `文件过大，上限 ${Math.floor(spec.maxBytes / 1024 / 1024)}MB`);
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const sniffed = sniffMedia(bytes);
  if (!sniffed) throw new ApiError(415, '不支持的文件格式');
  if (sniffed.kind !== spec.kind) {
    throw new ApiError(415, mediaType === 'voice' ? '这不是有效的音频文件' : '这不是有效的图片文件');
  }

  // 图片 / 闪照 / 头像走纯规则检测；语音只做格式与时长校验
  let scan = { status: 'normal', reason: '', width: 0, height: 0 };
  if (spec.kind === 'image') {
    scan = scanImageByRules(bytes, sniffed.mime);
    if (scan.status === 'rejected') throw imageRuleError(scan.reason);
  }

  let durationMs = 0;
  if (mediaType === 'voice') {
    durationMs = Number(form.get('durationMs') || 0);
    if (!Number.isFinite(durationMs) || durationMs < 900 || durationMs > 59500) {
      throw new ApiError(400, '语音时长必须在 1～59 秒之间');
    }
  }

  const storage = mediaStorage(ctx.env);
  const uuid = crypto.randomUUID();
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const path = `${user.id}/${now.getUTCFullYear()}${month}/${uuid}.${sniffed.ext}`;
  const createdAt = nowSec();
  const expiresAt = createdAt + MEDIA_TTL_SECONDS;

  await storage.put(spec.bucket, path, bytes, sniffed.mime);

  const hash = toHex(await crypto.subtle.digest('SHA-256', bytes));
  const inserted = await ctx.env.DB.prepare(`
    INSERT INTO media_files (
      sender_id, conversation_id, message_id, media_type, storage_provider,
      storage_bucket, storage_path, file_size, mime_type, sniffed_type, content_hash,
      width, height, duration_ms, media_status, moderation_status, created_at, expires_at
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)
  `).bind(
    user.id,
    conversationId || null,
    mediaType,
    storage.provider,
    spec.bucket,
    path,
    bytes.length,
    sniffed.mime,
    sniffed.mime,
    hash,
    scan.width || 0,
    scan.height || 0,
    Math.round(durationMs),
    scan.status,
    createdAt,
    expiresAt
  ).run();

  const mediaId = inserted.meta && inserted.meta.last_row_id;

  // 审核留痕：规则通过也要记一条，后面人工复核 / 举报升级有据可查
  if (mediaId) {
    await ctx.env.DB.prepare(`
      INSERT INTO media_moderation (
        media_id, scan_result, detected_categories, confidence, moderation_status, created_at
      ) VALUES (?, ?, '', ?, ?, ?)
    `).bind(
      mediaId,
      scan.reason || scan.status,
      scan.status === 'normal' ? 1 : 0,
      scan.status,
      createdAt
    ).run();
  }

  return json({
    ok: true,
    media: {
      id: mediaId,
      mediaType,
      mimeType: sniffed.mime,
      fileSize: bytes.length,
      width: scan.width || 0,
      height: scan.height || 0,
      durationMs: Math.round(durationMs),
      moderationStatus: scan.status,
      moderationReason: scan.reason || '',
      expiresAt
    }
  }, 201);
}

async function handleMediaToken(ctx, mediaId) {
  const user = requireAuth(ctx);
  const media = await loadMedia(ctx.env, mediaId);
  if (media && media.media_type === 'flash') {
    throw new ApiError(400, '闪照请使用打开接口');
  }
  await assertMediaReadable(ctx.env, media, user.id);
  const token = await signMediaToken(ctx.env, mediaId, user.id);
  return json({
    ok: true,
    token,
    expiresIn: MEDIA_TOKEN_TTL_SECONDS,
    mediaType: media.media_type,
    mimeType: media.mime_type,
    moderationStatus: media.moderation_status
  });
}

async function handleMediaView(ctx, mediaId) {
  const user = requireAuth(ctx);
  const token = ctx.url.searchParams.get('t') || '';
  const media = await loadMedia(ctx.env, mediaId);
  if (!media) throw new ApiError(404, '文件不存在');

  if (media.media_type === 'flash') {
    // 闪照不接受 2 分钟普通凭证，只认一次性的 opened 会话
    const sessionId = await verifyFlashToken(ctx.env, token, mediaId, user.id);
    if (!sessionId) throw new ApiError(403, '访问凭证无效或已过期');
    const session = await ctx.env.DB.prepare(`
      SELECT id, session_status, expires_at FROM media_view_sessions
      WHERE id = ? AND media_id = ? AND viewer_id = ?
    `).bind(sessionId, mediaId, user.id).first();
    if (!session) throw new ApiError(403, '访问凭证无效或已过期');
    if (['destroyed', 'consumed'].includes(session.session_status)) {
      throw new ApiError(410, '闪照已查看或已销毁');
    }
    if (Number(session.expires_at) <= nowSec()) throw new ApiError(410, '闪照已过期');
  } else if (!(await verifyMediaToken(ctx.env, token, mediaId, user.id))) {
    throw new ApiError(403, '访问凭证无效或已过期');
  }

  await assertMediaReadable(ctx.env, media, user.id);

  const storage = mediaStorage(ctx.env);
  const object = await storage.get(media.storage_bucket, media.storage_path);
  if (!object) throw new ApiError(410, '文件已不存在');

  if (media.media_type === 'flash') {
    // 流已经开始返回，就视为已查看；之后同一会话不能再取第二份
    await ctx.env.DB.prepare(
      "UPDATE media_view_sessions SET session_status = 'consumed' WHERE media_id = ? AND viewer_id = ? AND session_status = 'open'"
    ).bind(mediaId, user.id).run();
    await ctx.env.DB.prepare(
      "UPDATE media_files SET media_status = 'viewed' WHERE id = ?"
    ).bind(mediaId).run();
  }

  return new Response(object.body, {
    status: 200,
    headers: {
      'content-type': media.mime_type || object.contentType,
      'content-length': String(object.size || media.file_size || ''),
      'cache-control': 'no-store, private, max-age=0',
      'x-content-type-options': 'nosniff',
      'content-disposition': 'inline; filename="media"',
      'content-security-policy': "default-src 'none'; sandbox",
      'referrer-policy': 'no-referrer'
    }
  });
}

async function handleMediaReport(ctx, mediaId) {
  const user = requireAuth(ctx);
  const media = await loadMedia(ctx.env, mediaId);
  if (!media) throw new ApiError(404, '文件不存在');
  if (media.sender_id === user.id) throw new ApiError(400, '不能举报自己发送的文件');
  if (media.conversation_id) await requireConversation(ctx.env, media.conversation_id, user.id);

  const body = await readJson(ctx.request).catch(() => ({}));
  const reason = cleanText(body.reason, 200) || '用户举报';
  const now = nowSec();

  // 举报即降级：先对其他人隐藏，再进人工队列。作者本人仍可见，便于申诉。
  await ctx.env.DB.prepare(`
    UPDATE media_files SET moderation_status = 'pending_review'
    WHERE id = ? AND moderation_status IN ('normal', 'pending_scan', 'approved')
  `).bind(mediaId).run();
  await ctx.env.DB.prepare(`
    INSERT INTO media_moderation (
      media_id, scan_result, detected_categories, confidence, moderation_status, review_reason, created_at
    ) VALUES (?, 'user_report', 'user_report', 0, 'pending_review', ?, ?)
  `).bind(mediaId, `${reason}（举报人 ${user.id}）`, now).run();

  return json({ ok: true, moderationStatus: 'pending_review' });
}

/* -------------------------------------------------------------------------- */
/* 闪照：一次性查看，服务端记录会话并负责销毁                                     */
/* -------------------------------------------------------------------------- */

async function signFlashToken(env, mediaId, userId, sessionId, ttl = 30) {
  const expiresAt = nowSec() + ttl;
  const payload = `flash:${mediaId}:${userId}:${sessionId}:${expiresAt}`;
  const key = await mediaSignKey(env);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return `${expiresAt}.${sessionId}.${base64UrlEncode(new Uint8Array(sig))}`;
}

async function verifyFlashToken(env, token, mediaId, userId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const expiresAt = Number(parts[0]);
  const sessionId = Number(parts[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= nowSec()) return null;
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) return null;
  const payload = `flash:${mediaId}:${userId}:${sessionId}:${expiresAt}`;
  const key = await mediaSignKey(env);
  const expected = base64UrlEncode(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload)))
  );
  const provided = parts[2];
  if (provided.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < provided.length; i += 1) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0 ? sessionId : null;
}

async function handleMediaOpen(ctx, mediaId) {
  const user = requireAuth(ctx);
  const media = await loadMedia(ctx.env, mediaId);
  await assertMediaReadable(ctx.env, media, user.id);
  if (media.media_type !== 'flash') throw new ApiError(400, '该文件不是闪照');
  if (media.sender_id === user.id) throw new ApiError(403, '不能打开自己发送的闪照');
  if (['viewed', 'destroyed', 'expired'].includes(media.media_status)) {
    throw new ApiError(410, '闪照已查看或已销毁');
  }

  const now = nowSec();
  const existing = await ctx.env.DB.prepare(`
    SELECT id, expires_at, session_status, recover_attempts
    FROM media_view_sessions
    WHERE media_id = ? AND viewer_id = ?
    ORDER BY id DESC LIMIT 1
  `).bind(mediaId, user.id).first();

  if (existing && existing.session_status === 'consumed') {
    throw new ApiError(410, '闪照已查看或已销毁');
  }
  if (existing && existing.session_status === 'destroyed') {
    throw new ApiError(410, '闪照已查看或已销毁');
  }
  if (existing && existing.session_status === 'open' && Number(existing.recover_attempts) >= 2) {
    throw new ApiError(429, '打开次数过多，本次闪照已作废');
  }

  let sessionId;
  if (existing && existing.session_status === 'open' && existing.expires_at > now) {
    // 上一次没渲染成功：允许有限次恢复，避免网络抖动直接烧掉一张闪照
    sessionId = existing.id;
    await ctx.env.DB.prepare(`
      UPDATE media_view_sessions
      SET recover_attempts = recover_attempts + 1, expires_at = ?
      WHERE id = ?
    `).bind(now + 30, sessionId).run();
  } else {
    const seed = `${mediaId}:${user.id}:${now}:${crypto.randomUUID()}`;
    const hash = toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed)));
    const created = await ctx.env.DB.prepare(`
      INSERT INTO media_view_sessions (
        media_id, viewer_id, session_token_hash, opened_at, expires_at, session_status
      ) VALUES (?, ?, ?, ?, ?, 'open')
    `).bind(mediaId, user.id, hash, now, now + 30).run();
    sessionId = created.meta && created.meta.last_row_id;
  }

  await ctx.env.DB.prepare(
    "UPDATE media_files SET media_status = 'opening' WHERE id = ? AND media_status IN ('active', 'opening')"
  ).bind(mediaId).run();

  return json({
    ok: true,
    token: await signFlashToken(ctx.env, mediaId, user.id, sessionId, 30),
    sessionId,
    durationMs: 3000
  });
}

async function handleMediaDestroy(ctx, mediaId) {
  const user = requireAuth(ctx);
  const media = await loadMedia(ctx.env, mediaId);
  if (!media) throw new ApiError(404, '文件不存在');
  if (media.media_type !== 'flash') throw new ApiError(400, '该文件不是闪照');
  if (media.conversation_id) await requireConversation(ctx.env, media.conversation_id, user.id);

  const now = nowSec();
  await ctx.env.DB.prepare(`
    UPDATE media_view_sessions
    SET session_status = 'destroyed', destroyed_at = ?
    WHERE media_id = ? AND viewer_id = ? AND session_status IN ('open', 'consumed')
  `).bind(now, mediaId, user.id).run();
  await ctx.env.DB.prepare(`
    UPDATE media_files
    SET media_status = 'destroyed', moderation_status = 'deleted', deleted_at = ?
    WHERE id = ?
  `).bind(now, mediaId).run();
  try {
    await mediaStorage(ctx.env).remove(media.storage_bucket, media.storage_path);
  } catch (err) {
    // 对象删除失败也不影响“已销毁”状态，清理任务会兜底
  }
  return json({ ok: true, destroyed: true });
}

/* 自定义头像：上传走 /media/upload（mediaType=avatar），这里只负责绑定与读取 */

async function handleSetAvatar(ctx) {
  const user = requireAuth(ctx);
  const body = await readJson(ctx.request);
  const mediaId = parsePositiveInt(body.mediaId);
  if (!mediaId) throw new ApiError(400, 'mediaId 参数无效');

  const media = await loadMedia(ctx.env, mediaId);
  if (!media) throw new ApiError(404, '文件不存在');
  if (media.sender_id !== user.id) throw new ApiError(403, '只能使用自己上传的图片');
  if (media.media_type !== 'avatar') throw new ApiError(400, '请按头像类型上传');
  if (media.deleted_at) throw new ApiError(410, '文件已删除');
  if (media.expires_at && media.expires_at <= nowSec()) throw new ApiError(410, '文件已过期');
  if (media.moderation_status === 'rejected') throw new ApiError(422, '该头像未通过审核');

  if (!['normal', 'approved'].includes(media.moderation_status)) {
    // HEIC 等规则无法判定尺寸的图片先进人工队列，不直接生效
    return json({
      ok: true,
      pending: true,
      moderationStatus: media.moderation_status
    }, 202);
  }

  const previous = await ctx.env.DB.prepare(
    'SELECT avatar_media_id FROM users WHERE id = ?'
  ).bind(user.id).first();
  const now = nowSec();
  await ctx.env.DB.prepare('UPDATE users SET avatar_media_id = ? WHERE id = ?')
    .bind(mediaId, user.id).run();
  await ctx.env.DB.prepare(`
    INSERT INTO avatar_moderation (
      user_id, media_id, avatar_path, previous_avatar_path,
      moderation_status, reviewer_id, review_reason, created_at, reviewed_at
    ) VALUES (?, ?, ?, ?, 'approved', NULL, 'rule_pass', ?, ?)
  `).bind(
    user.id,
    mediaId,
    media.storage_path,
    previous && previous.avatar_media_id ? String(previous.avatar_media_id) : '',
    now,
    now
  ).run();

  return json({ ok: true, avatarUrl: `/api/users/${user.id}/avatar?v=${mediaId}` });
}

async function handleClearAvatar(ctx) {
  const user = requireAuth(ctx);
  await ctx.env.DB.prepare('UPDATE users SET avatar_media_id = NULL WHERE id = ?')
    .bind(user.id).run();
  return json({ ok: true, avatarUrl: '' });
}

async function handleUserAvatar(ctx, userId) {
  requireAuth(ctx);
  const row = await ctx.env.DB.prepare(
    'SELECT id, avatar_media_id FROM users WHERE id = ?'
  ).bind(userId).first();
  if (!row || !row.avatar_media_id) throw new ApiError(404, '没有头像');

  const media = await loadMedia(ctx.env, row.avatar_media_id);
  if (!media || media.deleted_at || media.sender_id !== userId) {
    throw new ApiError(404, '没有头像');
  }
  if (!['normal', 'approved'].includes(media.moderation_status)) {
    throw new ApiError(404, '没有头像');
  }

  const object = await mediaStorage(ctx.env).get(media.storage_bucket, media.storage_path);
  if (!object) throw new ApiError(404, '没有头像');

  return new Response(object.body, {
    status: 200,
    headers: {
      'content-type': media.mime_type || object.contentType,
      'cache-control': 'private, max-age=300',
      'x-content-type-options': 'nosniff'
    }
  });
}

/* 人工审核队列：只有管理员 / 开发者 / 授权审核员可用 */

async function handleModerationQueue(ctx) {
  const user = requireAuth(ctx);
  if (!(await canReviewMedia(ctx.env, user.id))) throw new ApiError(403, '没有审核权限');

  const rows = await ctx.env.DB.prepare(`
    SELECT mf.id, mf.media_type, mf.sender_id, mf.conversation_id, mf.created_at,
           mf.moderation_status, mf.mime_type, u.nickname AS sender_name
    FROM media_files mf
    JOIN users u ON u.id = mf.sender_id
    WHERE mf.moderation_status IN ('pending_scan', 'pending_review')
      AND mf.deleted_at IS NULL
    ORDER BY mf.created_at ASC
    LIMIT 100
  `).all();

  return json({
    ok: true,
    items: (rows.results || []).map((row) => ({
      id: row.id,
      mediaType: row.media_type,
      mimeType: row.mime_type,
      senderId: row.sender_id,
      senderName: row.sender_name,
      conversationId: row.conversation_id,
      moderationStatus: row.moderation_status,
      createdAt: row.created_at * 1000
    }))
  });
}

async function handleModerationDecision(ctx, mediaId, decision) {
  const user = requireAuth(ctx);
  if (!(await canReviewMedia(ctx.env, user.id))) throw new ApiError(403, '没有审核权限');

  const media = await loadMedia(ctx.env, mediaId);
  if (!media) throw new ApiError(404, '文件不存在');
  if (media.deleted_at) throw new ApiError(410, '文件已删除');

  const body = await readJson(ctx.request).catch(() => ({}));
  const reason = cleanText(body.reason, 200) || (decision === 'approve' ? '人工通过' : '人工驳回');
  const now = nowSec();
  const nextStatus = decision === 'approve' ? 'approved' : 'rejected';

  await ctx.env.DB.prepare(
    'UPDATE media_files SET moderation_status = ? WHERE id = ?'
  ).bind(nextStatus, mediaId).run();

  if (decision === 'reject') {
    await ctx.env.DB.prepare(
      "UPDATE media_files SET media_status = 'deleted', deleted_at = ? WHERE id = ?"
    ).bind(now, mediaId).run();
    try {
      await mediaStorage(ctx.env).remove(media.storage_bucket, media.storage_path);
    } catch (err) {
      // 对象删不掉不影响判定，清理任务会兜底
    }
  } else if (media.media_type === 'avatar') {
    await ctx.env.DB.prepare('UPDATE users SET avatar_media_id = ? WHERE id = ?')
      .bind(mediaId, media.sender_id).run();
  }

  await ctx.env.DB.prepare(`
    INSERT INTO media_moderation (
      media_id, scan_result, detected_categories, confidence,
      moderation_status, reviewer_id, review_reason, reviewed_at, created_at
    ) VALUES (?, 'manual_review', '', 1, ?, ?, ?, ?, ?)
  `).bind(mediaId, nextStatus, user.id, reason, now, now).run();

  return json({ ok: true, moderationStatus: nextStatus });
}

/* -------------------------------------------------------------------------- */
/* 入口（Cloudflare Pages 高级模式 _worker.js）                                 */
/* -------------------------------------------------------------------------- */

export default {
  async fetch(request, env, executionCtx) {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const parts = url.pathname.split('/').filter(Boolean).slice(1);
      return handleApi(request, env, parts, executionCtx);
    }
    return env.ASSETS.fetch(request);
  }
};

async function handleApi(request, env, parts, executionCtx) {
  const url = new URL(request.url);

  if (request.method === 'OPTIONS') return optionsResponse();

  try {
    if (!env.DB) {
      return fail(503, '数据库未配置：请在 Pages 项目中绑定 D1 数据库到变量 DB');
    }
    assertSameOrigin(request);

    const ctx = {
      request,
      env,
      url,
      auth: null,
      waitUntil: executionCtx && typeof executionCtx.waitUntil === 'function'
        ? executionCtx.waitUntil.bind(executionCtx)
        : null
    };
    const path = `/${parts.join('/')}`;

    if (path === '/health' && request.method === 'GET') {
      // 健康检查只做一次「读一行」的点查：SELECT 1 FROM users LIMIT 1（命中表本身，不扫 sqlite_master、
      // 不做 COUNT/聚合）。结果再进 Cache API 缓存 60s，健康检查轮询基本不会穿透到 D1。
      const cacheKey = new Request('https://lcache.local/api-health-probe', { method: 'GET' });
      let cache = null;
      try {
        cache = caches.default;
      } catch (err) {
        cache = null;
      }
      if (cache) {
        const hit = await cache.match(cacheKey);
        if (hit) return hit;
      }

      let ready = false;
      try {
        const row = await env.DB.prepare('SELECT 1 AS ok FROM users LIMIT 1').first();
        ready = Boolean(row && row.ok);
      } catch (err) {
        ready = false;
      }

      const res = json({
        ok: ready,
        database: true,
        schema: ready,
        time: new Date().toISOString()
      }, ready ? 200 : 503, {
        // 用小写键覆盖 jsonHeaders 里的 no-store，避免两个 Cache-Control 拼在一起导致缓存失效
        'cache-control': ready ? 'public, max-age=60' : 'no-store'
      });
      if (cache && ready) {
        try {
          await cache.put(cacheKey, res.clone());
        } catch (err) {
          /* 缓存失败不影响返回 */
        }
      }
      return res;
    }

    if (path === '/register' && request.method === 'POST') return await handleRegister(ctx);
    if (path === '/login' && request.method === 'POST') return await handleLogin(ctx);
    if (path === '/password-reset' && request.method === 'POST') return await handleResetPassword(ctx);

    ctx.auth = await getAuth(env, request);

    if (
      ctx.auth
      && ctx.auth.user.mustChangePassword
      && !['/bootstrap', '/me', '/me/password', '/logout'].includes(path)
    ) {
      return fail(403, '请先修改初始密码');
    }

    if (path === '/moderation/queue' && request.method === 'GET') {
      return await handleModerationQueue(ctx);
    }
    const moderationMatch = /^\/moderation\/(\d+)\/(approve|reject)$/.exec(path);
    if (moderationMatch && request.method === 'POST') {
      return await handleModerationDecision(
        ctx,
        parsePositiveInt(moderationMatch[1]),
        moderationMatch[2]
      );
    }

    if (path === '/logout' && request.method === 'POST') return await handleLogout(ctx);

    if (path === '/me' && request.method === 'GET') {
      const user = requireAuth(ctx);
      if (!user.recoverySalt) {
        user.recoverySalt = await ensureRecoverySalt(ctx.env, user.id);
      }
      return json({ ok: true, user });
    }
    if (path === '/me' && request.method === 'PATCH') return await handleUpdateMe(ctx);
    if (path === '/me' && request.method === 'DELETE') return await handleDeleteMe(ctx);
    if (path === '/me/avatar' && request.method === 'POST') return await handleSetAvatar(ctx);
    if (path === '/me/avatar' && request.method === 'DELETE') return await handleClearAvatar(ctx);
    const userAvatarMatch = /^\/users\/(\d+)\/avatar$/.exec(path);
    if (userAvatarMatch && request.method === 'GET') {
      return await handleUserAvatar(ctx, parsePositiveInt(userAvatarMatch[1]));
    }
    if (path === '/me/password' && request.method === 'POST') return await handleChangePassword(ctx);

    // 登录设备管理
    if (path === '/account/devices' && request.method === 'GET') {
      return await handleListDevices(ctx);
    }
    const deviceRevokeMatch = /^\/account\/devices\/(\d+)\/revoke$/.exec(path);
    if (deviceRevokeMatch && request.method === 'POST') {
      return await handleRevokeDevice(ctx, parsePositiveInt(deviceRevokeMatch[1]));
    }
    const deviceBlockMatch = /^\/account\/devices\/(\d+)\/block$/.exec(path);
    if (deviceBlockMatch && request.method === 'POST') {
      return await handleBlockDevice(ctx, parsePositiveInt(deviceBlockMatch[1]));
    }
    if (path === '/account/blocklist' && request.method === 'GET') {
      return await handleListBlocklist(ctx);
    }
    if (path === '/account/blocklist' && request.method === 'POST') {
      return await handleCreateBlock(ctx);
    }

    // 推送设备登记（只存 token，不存聊天内容）
    if (path === '/push/devices' && request.method === 'POST') {
      return await handleRegisterPushDevice(ctx);
    }
    if (path === '/push/devices/unregister' && request.method === 'POST') {
      return await handleUnregisterPushDevice(ctx);
    }
    if (path === '/push/devices' && request.method === 'GET') {
      return await handleListPushDevices(ctx);
    }

    // 多媒体：上传、短时凭证、按凭证读取（全部服务端鉴权）
    if (path === '/media/upload' && request.method === 'POST') {
      return await handleMediaUpload(ctx);
    }
    const mediaTokenMatch = /^\/media\/(\d+)\/token$/.exec(path);
    if (mediaTokenMatch && request.method === 'POST') {
      return await handleMediaToken(ctx, parsePositiveInt(mediaTokenMatch[1]));
    }
    const mediaViewMatch = /^\/media\/(\d+)\/view$/.exec(path);
    if (mediaViewMatch && request.method === 'GET') {
      return await handleMediaView(ctx, parsePositiveInt(mediaViewMatch[1]));
    }
    const mediaReportMatch = /^\/media\/(\d+)\/report$/.exec(path);
    if (mediaReportMatch && request.method === 'POST') {
      return await handleMediaReport(ctx, parsePositiveInt(mediaReportMatch[1]));
    }
    const mediaOpenMatch = /^\/media\/(\d+)\/open$/.exec(path);
    if (mediaOpenMatch && request.method === 'POST') {
      return await handleMediaOpen(ctx, parsePositiveInt(mediaOpenMatch[1]));
    }
    const mediaDestroyMatch = /^\/media\/(\d+)\/destroy$/.exec(path);
    if (mediaDestroyMatch && request.method === 'POST') {
      return await handleMediaDestroy(ctx, parsePositiveInt(mediaDestroyMatch[1]));
    }
    const blockDeleteMatch = /^\/account\/blocklist\/(\d+)$/.exec(path);
    if (blockDeleteMatch && request.method === 'DELETE') {
      return await handleDeleteBlock(ctx, parsePositiveInt(blockDeleteMatch[1]));
    }
    if (path === '/bootstrap' && request.method === 'GET') return await handleBootstrap(ctx);
    if (path === '/sync' && request.method === 'GET') return await handleSync(ctx);
    if (path === '/users/search' && request.method === 'GET') return await handleSearchUsers(ctx);
    const userHomeMatch = /^\/users\/(\d+)\/home$/.exec(path);
    if (userHomeMatch && request.method === 'GET') {
      return await handleUserHome(ctx, parsePositiveInt(userHomeMatch[1]));
    }
    if (path === '/friends' && request.method === 'GET') return await handleListFriends(ctx);
    const friendRemarkMatch = /^\/friends\/(\d+)\/remark$/.exec(path);
    if (friendRemarkMatch && request.method === 'PATCH') {
      return await handleSetFriendRemark(ctx, parsePositiveInt(friendRemarkMatch[1]));
    }
    const friendDeleteMatch = /^\/friends\/(\d+)$/.exec(path);
    if (friendDeleteMatch && request.method === 'DELETE') {
      return await handleDeleteFriend(ctx, parsePositiveInt(friendDeleteMatch[1]));
    }
    if (path === '/friend-requests' && request.method === 'GET') return await handleListRequests(ctx);
    if (path === '/friend-requests' && request.method === 'POST') return await handleCreateRequest(ctx);
    if (path === '/conversations' && request.method === 'GET') {
      const user = requireAuth(ctx);
      return json({ ok: true, conversations: await listConversations(env, user.id) });
    }
    if (path === '/conversations/direct' && request.method === 'POST') return await handleCreateDirect(ctx);
    if (path === '/conversations/group' && request.method === 'POST') return await handleCreateGroup(ctx);
    if (path === '/groups/search' && request.method === 'GET') return await handleSearchGroups(ctx);
    if (path === '/groups/join' && request.method === 'POST') return await handleJoinGroupByCode(ctx);
    if (path === '/conversations/clear-batch' && request.method === 'POST') {
      return await handleClearBatch(ctx);
    }
    if (path === '/messages/delete-for-me' && request.method === 'POST') {
      return await handleDeleteMessagesForMe(ctx);
    }

    if (path === '/moments' && request.method === 'GET') return await handleMomentFeed(ctx);
    if (path === '/moments' && request.method === 'POST') return await handleCreateMoment(ctx);

    const momentCommentDeleteMatch = /^\/moments\/(\d+)\/comments\/(\d+)$/.exec(path);
    if (momentCommentDeleteMatch && request.method === 'DELETE') {
      return await handleDeleteMomentComment(
        ctx,
        parsePositiveInt(momentCommentDeleteMatch[1]),
        parsePositiveInt(momentCommentDeleteMatch[2])
      );
    }

    const momentBanMatch = /^\/moments\/(\d+)\/ban$/.exec(path);
    if (momentBanMatch) {
      const momentId = parsePositiveInt(momentBanMatch[1]);
      if (request.method === 'POST') return await handleBanMoment(ctx, momentId);
      if (request.method === 'DELETE') return await handleUnbanMoment(ctx, momentId);
    }

    const momentMatch = /^\/moments\/(\d+)(?:\/(like|comments))?$/.exec(path);
    if (momentMatch) {
      const momentId = parsePositiveInt(momentMatch[1]);
      const action = momentMatch[2];
      if (!action && request.method === 'PATCH') return await handleUpdateMoment(ctx, momentId);
      if (!action && request.method === 'DELETE') return await handleDeleteMoment(ctx, momentId);
      if (action === 'like' && request.method === 'POST') {
        return await handleToggleMomentLike(ctx, momentId);
      }
      if (action === 'comments' && request.method === 'GET') {
        return await handleMomentComments(ctx, momentId);
      }
      if (action === 'comments' && request.method === 'POST') {
        return await handleCreateMomentComment(ctx, momentId);
      }
    }

    if (path === '/admin/summary' && request.method === 'GET') return await handleAdminSummary(ctx);
    if (path === '/admin/users/ban' && request.method === 'POST') {
      return await handleBanUser(ctx);
    }
    if (path === '/admin/recovery/decrypt' && request.method === 'POST') {
      return await handleDecryptBySalt(ctx);
    }
    if (path === '/admin/users/search' && request.method === 'GET') {
      return await handleAdminSearchUsers(ctx);
    }
    if (path === '/admin/admins' && request.method === 'POST') return await handleAddAdmin(ctx);
    if (path === '/admin/ban-requests' && request.method === 'GET') {
      return await handleAdminSummary(ctx);
    }
    if (path === '/admin/ban-requests' && request.method === 'POST') {
      return await handleCreateBanRequest(ctx);
    }

    const adminRoleMatch = /^\/admin\/admins\/(\d+)$/.exec(path);
    if (adminRoleMatch && request.method === 'DELETE') {
      return await handleRemoveAdmin(ctx, parsePositiveInt(adminRoleMatch[1]));
    }

    const banReviewMatch = /^\/admin\/ban-requests\/(\d+)\/(approve|reject)$/.exec(path);
    if (banReviewMatch && request.method === 'POST') {
      return await handleReviewBanRequest(
        ctx,
        parsePositiveInt(banReviewMatch[1]),
        banReviewMatch[2]
      );
    }

    const adminResetMatch = /^\/admin\/users\/(\d+)\/reset-password$/.exec(path);
    if (adminResetMatch && request.method === 'POST') {
      return await handleDeveloperResetPassword(ctx, parsePositiveInt(adminResetMatch[1]));
    }

    const adminResetProfileMatch = /^\/admin\/users\/(\d+)\/reset-profile$/.exec(path);
    if (adminResetProfileMatch && request.method === 'POST') {
      return await handleResetUserProfile(ctx, parsePositiveInt(adminResetProfileMatch[1]));
    }

    const adminUnbanMatch = /^\/admin\/users\/(\d+)\/unban$/.exec(path);
    if (adminUnbanMatch && request.method === 'POST') {
      return await handleUnbanUser(ctx, parsePositiveInt(adminUnbanMatch[1]));
    }

    const adminRecoveryMatch = /^\/admin\/users\/(\d+)\/recovery-code$/.exec(path);
    if (adminRecoveryMatch && request.method === 'GET') {
      return await handleDecodeRecoveryCode(ctx, parsePositiveInt(adminRecoveryMatch[1]));
    }

    const groupAdminMatch = /^\/conversations\/(\d+)\/admins(?:\/(\d+))?$/.exec(path);
    if (groupAdminMatch) {
      const conversationId = parsePositiveInt(groupAdminMatch[1]);
      const targetUserId = groupAdminMatch[2] ? parsePositiveInt(groupAdminMatch[2]) : null;
      if (request.method === 'POST' && !targetUserId) {
        const body = await readJson(ctx.request);
        return await handleAddGroupAdmin(
          ctx, conversationId, parsePositiveInt(body.userId)
        );
      }
      if (request.method === 'DELETE' && targetUserId) {
        return await handleRemoveGroupAdmin(ctx, conversationId, targetUserId);
      }
    }

    const groupKickMatch = /^\/conversations\/(\d+)\/kick$/.exec(path);
    if (groupKickMatch && request.method === 'POST') {
      const body = await readJson(ctx.request);
      return await handleKickMember(
        ctx,
        parsePositiveInt(groupKickMatch[1]),
        parsePositiveInt(body.userId)
      );
    }

    const groupInviteMatch = /^\/conversations\/(\d+)\/invite$/.exec(path);
    if (groupInviteMatch && request.method === 'POST') {
      return await handleInviteToGroup(ctx, parsePositiveInt(groupInviteMatch[1]));
    }

    const groupJoinMatch = /^\/conversations\/(\d+)\/join$/.exec(path);
    if (groupJoinMatch && request.method === 'POST') {
      return await handleJoinGroup(ctx, parsePositiveInt(groupJoinMatch[1]));
    }

    const groupLeaveMatch = /^\/conversations\/(\d+)\/leave$/.exec(path);
    if (groupLeaveMatch && request.method === 'POST') {
      return await handleLeaveGroup(ctx, parsePositiveInt(groupLeaveMatch[1]));
    }

    const groupSettingsMatch = /^\/conversations\/(\d+)\/settings$/.exec(path);
    if (groupSettingsMatch && request.method === 'PATCH') {
      return await handleUpdateGroupSettings(ctx, parsePositiveInt(groupSettingsMatch[1]));
    }

    const friendRequestMatch = /^\/friend-requests\/(\d+)\/(accept|reject)$/.exec(path);
    if (friendRequestMatch && request.method === 'POST') {
      const requestId = parsePositiveInt(friendRequestMatch[1]);
      return await (friendRequestMatch[2] === 'accept'
        ? handleAcceptRequest(ctx, requestId)
        : handleRejectRequest(ctx, requestId));
    }

    const messageRecallMatch = /^\/messages\/(\d+)\/recall$/.exec(path);
    if (messageRecallMatch && request.method === 'POST') {
      return await handleRecallMessage(ctx, parsePositiveInt(messageRecallMatch[1]));
    }

    const messageReeditMatch = /^\/messages\/(\d+)\/reedit$/.exec(path);
    if (messageReeditMatch && request.method === 'POST') {
      return await handleReeditMessage(ctx, parsePositiveInt(messageReeditMatch[1]));
    }

    const clearPreviewMatch = /^\/conversations\/(\d+)\/clear-preview$/.exec(path);
    if (clearPreviewMatch && request.method === 'GET') {
      return await handleClearPreview(ctx, parsePositiveInt(clearPreviewMatch[1]));
    }

    const sparkMatch = /^\/sparks\/(\d+)$/.exec(path);
    if (sparkMatch && request.method === 'GET') {
      return await handleGetSpark(ctx, parsePositiveInt(sparkMatch[1]));
    }

    const sparkToggleMatch = /^\/sparks\/(\d+)\/toggle$/.exec(path);
    if (sparkToggleMatch && request.method === 'POST') {
      return await handleToggleSpark(ctx, parsePositiveInt(sparkToggleMatch[1]));
    }

    const clearMatch = /^\/conversations\/(\d+)\/clear$/.exec(path);
    if (clearMatch && request.method === 'POST') {
      return await handleClearConversation(ctx, parsePositiveInt(clearMatch[1]));
    }

    const dissolveMatch = /^\/groups\/(\d+)\/dissolve$/.exec(path);
    if (dissolveMatch && request.method === 'POST') {
      return await handleDissolveGroup(ctx, parsePositiveInt(dissolveMatch[1]));
    }

    const conversationMatch = /^\/conversations\/(\d+)(?:\/(messages|read))?$/.exec(path);
    if (conversationMatch) {
      const conversationId = parsePositiveInt(conversationMatch[1]);
      const action = conversationMatch[2];
      if (!action && request.method === 'GET') {
        const user = requireAuth(ctx);
        const conversation = await requireConversation(env, conversationId, user.id);
        if (conversation.type === 'group') {
          return json({
            ok: true,
            conversation: await getGroupDetail(env, conversationId)
          });
        }
        const members = await getMembers(env, [conversationId]);
        return json({
          ok: true,
          conversation: {
            ...conversation,
            members: members.get(conversationId) || []
          }
        });
      }
      if (!action && request.method === 'DELETE') {
        return await handleDissolveGroup(ctx, conversationId);
      }
      if (action === 'messages' && request.method === 'GET') {
        return await handleListMessages(ctx, conversationId);
      }
      if (action === 'messages' && request.method === 'POST') {
        return await handleSendMessage(ctx, conversationId);
      }
      if (action === 'read' && request.method === 'POST') {
        return await handleMarkRead(ctx, conversationId);
      }
    }

    return fail(404, '接口不存在');
  } catch (err) {
    if (err instanceof ApiError) {
      return json({ ok: false, error: err.message, ...(err.data || {}) }, err.status);
    }
    if (err && Number.isInteger(err.statusCode)) {
      return fail(err.statusCode, err.message);
    }
    if (String(err).includes('no such table')) {
      return fail(503, '数据库表未初始化，请先在 D1 数据库中执行 schema.sql');
    }
    console.error('API error:', err && err.stack ? err.stack : err);
    return fail(500, '服务器开小差了，请稍后再试');
  }
}

