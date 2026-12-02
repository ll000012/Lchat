/**
 * L火花服务层：连接 D1 与纯状态机。
 *
 * 权限、好友关系、每日唯一记录、并发幂等都在这里处理。
 * 所有函数都接受 now（Unix 秒），方便测试与定时任务复用同一套逻辑。
 */

import {
  SPARK_STATUS,
  applyMutualActivity,
  businessDate,
  levelFor,
  reconcileSpark,
  sparkSummary
} from './spark-core.js';

function fail(status, message, code = '') {
  const error = new Error(message);
  error.statusCode = status;
  if (code) error.code = code;
  return error;
}

function toCore(row) {
  return {
    status: row.status,
    current_streak_days: row.current_streak_days,
    max_streak_days: row.max_streak_days,
    initial_progress: row.initial_progress,
    rekindle_progress: row.rekindle_progress,
    rekindle_started_at: row.rekindle_started_at,
    rekindle_deadline: row.rekindle_deadline,
    rekindle_deadline_date: row.rekindle_deadline_date,
    window_days: row.window_days,
    cooling_started_date: row.cooling_started_date,
    buffer_date: row.buffer_date,
    last_mutual_active_date: row.last_mutual_active_date,
    current_level: row.current_level,
    first_lit_at: row.first_lit_at,
    extinguished_at: row.extinguished_at
  };
}

async function insertEvent(env, sparkId, event, now) {
  try {
    await env.DB.prepare(`
      INSERT INTO chat_spark_events (
        spark_id, event_type, old_status, new_status, streak_days, event_time, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      sparkId,
      event.type,
      event.oldStatus,
      event.newStatus,
      Number(event.metadata && event.metadata.streakDays) || 0,
      now,
      event.metadata ? JSON.stringify(event.metadata) : null
    ).run();
  } catch (err) {
    // 事件日志失败不能阻断火花主流程
  }
}

async function saveSpark(env, spark, now) {
  await env.DB.prepare(`
    UPDATE chat_sparks SET
      status = ?, enabled_by_user_low = ?, enabled_by_user_high = ?,
      current_streak_days = ?, max_streak_days = ?, initial_progress = ?,
      rekindle_progress = ?, rekindle_started_at = ?, rekindle_deadline = ?,
      rekindle_deadline_date = ?, window_days = ?, cooling_started_date = ?,
      buffer_date = ?, last_mutual_active_date = ?, current_level = ?,
      first_lit_at = ?, extinguished_at = ?, updated_at = ?
    WHERE id = ?
  `).bind(
    spark.status,
    Number(spark.enabled_by_user_low) || 0,
    Number(spark.enabled_by_user_high) || 0,
    Number(spark.current_streak_days) || 0,
    Number(spark.max_streak_days) || 0,
    Number(spark.initial_progress) || 0,
    Number(spark.rekindle_progress) || 0,
    spark.rekindle_started_at || null,
    spark.rekindle_deadline || null,
    spark.rekindle_deadline_date || null,
    Number(spark.window_days) || 0,
    spark.cooling_started_date || null,
    spark.buffer_date || null,
    spark.last_mutual_active_date || null,
    spark.current_level || 'none',
    spark.first_lit_at || null,
    spark.extinguished_at || null,
    now,
    spark.id
  ).run();
}

async function saveEvents(env, sparkId, events, now) {
  for (const event of events || []) await insertEvent(env, sparkId, event, now);
}

export async function getDirectPair(env, conversationId, userId) {
  const conversation = await env.DB.prepare(`
    SELECT c.id, c.type FROM conversations c
    JOIN conversation_members cm ON cm.conversation_id = c.id
    WHERE c.id = ? AND c.type = 'direct' AND cm.user_id = ?
  `).bind(conversationId, userId).first();
  if (!conversation) throw fail(404, '私聊不存在或你不在该会话中');

  const members = await env.DB.prepare(
    'SELECT user_id FROM conversation_members WHERE conversation_id = ? ORDER BY user_id ASC'
  ).bind(conversationId).all();
  const ids = (members.results || []).map((row) => Number(row.user_id)).filter(Boolean);
  if (ids.length < 2) throw fail(400, '私聊成员不完整');
  const low = Math.min(...ids);
  const high = Math.max(...ids);
  const peerId = low === userId ? high : low;

  const friendships = await env.DB.prepare(`
    SELECT user_id FROM friendships
    WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)
  `).bind(userId, peerId, peerId, userId).all();
  const bothFriends = new Set((friendships.results || []).map((row) => Number(row.user_id))).size === 2;

  return { conversationId, userId, peerId, low, high, bothFriends };
}

async function getSettings(env, conversationId, low, high) {
  const rows = await env.DB.prepare(`
    SELECT user_id, enabled FROM chat_spark_settings
    WHERE conversation_id = ? AND user_id IN (?, ?)
  `).bind(conversationId, low, high).all();
  const map = new Map((rows.results || []).map((row) => [Number(row.user_id), Boolean(row.enabled)]));
  return {
    low: map.get(low) || false,
    high: map.get(high) || false
  };
}

async function ensureSparkRow(env, pair, now) {
  await env.DB.prepare(`
    INSERT OR IGNORE INTO chat_sparks (
      user_low_id, user_high_id, conversation_id, status,
      enabled_by_user_low, enabled_by_user_high, current_streak_days, max_streak_days,
      initial_progress, rekindle_progress, window_days, current_level, created_at, updated_at
    ) VALUES (?, ?, ?, 'off', 0, 0, 0, 0, 0, 0, 0, 'none', ?, ?)
  `).bind(pair.low, pair.high, pair.conversationId, now, now).run();
  return env.DB.prepare('SELECT * FROM chat_sparks WHERE conversation_id = ?')
    .bind(pair.conversationId).first();
}

function flagsFor(pair, settings, spark) {
  return {
    low: settings.low || Boolean(spark && spark.enabled_by_user_low),
    high: settings.high || Boolean(spark && spark.enabled_by_user_high)
  };
}

function snapshot(pair, row, settings, userId, now, bothFriends = true) {
  const enabledByMe = userId === pair.low ? settings.low : settings.high;
  const enabledByPeer = userId === pair.low ? settings.high : settings.low;
  return {
    ...sparkSummary(row, {
      conversationId: pair.conversationId,
      enabledByMe,
      enabledByPeer,
      today: businessDate(now),
      now
    }),
    bothFriends
  };
}

async function reconcileRow(env, row, now, { persist = true } = {}) {
  const today = businessDate(now);
  const outcome = reconcileSpark(toCore(row), today, now);
  if (outcome.changed && persist) {
    await saveSpark(env, { ...row, ...outcome.spark }, now);
    await saveEvents(env, row.id, outcome.events, now);
  }
  return { row: { ...row, ...outcome.spark }, changed: outcome.changed, events: outcome.events };
}

export async function loadSparkSnapshot(env, conversationId, userId, now) {
  const pair = await getDirectPair(env, conversationId, userId);
  const row = await env.DB.prepare('SELECT * FROM chat_sparks WHERE conversation_id = ?')
    .bind(conversationId).first();
  const settings = await getSettings(env, conversationId, pair.low, pair.high);
  if (!row) {
    return snapshot(pair, null, settings, userId, now, pair.bothFriends);
  }
  let current = row;
  if (row.status !== SPARK_STATUS.OFF) {
    const outcome = await reconcileRow(env, row, now);
    current = outcome.row;
  }
  return snapshot(pair, current, settings, userId, now, pair.bothFriends);
}

export async function listSparkSnapshots(env, conversations, memberMap, userId, now) {
  const direct = (conversations || []).filter((row) => row.type === 'direct');
  const map = new Map();
  if (!direct.length) return map;

  const ids = direct.map((row) => row.id);
  const placeholders = ids.map(() => '?').join(',');
  const [sparkRows, settingRows] = await Promise.all([
    env.DB.prepare(`SELECT * FROM chat_sparks WHERE conversation_id IN (${placeholders})`)
      .bind(...ids).all(),
    env.DB.prepare(`
      SELECT conversation_id, user_id, enabled FROM chat_spark_settings
      WHERE conversation_id IN (${placeholders})
    `).bind(...ids).all()
  ]);

  const sparkMap = new Map((sparkRows.results || []).map((row) => [Number(row.conversation_id), row]));
  const settingsMap = new Map();
  for (const row of settingRows.results || []) {
    const key = Number(row.conversation_id);
    if (!settingsMap.has(key)) settingsMap.set(key, new Map());
    settingsMap.get(key).set(Number(row.user_id), Boolean(row.enabled));
  }

  const changedRows = [];
  for (const conversation of direct) {
    const members = memberMap.get(conversation.id) || [];
    const peer = members.find((member) => Number(member.id) !== userId);
    const row = sparkMap.get(Number(conversation.id)) || null;
    let current = row;
    if (row && row.status !== SPARK_STATUS.OFF) {
      const outcome = await reconcileRow(env, row, now, { persist: false });
      if (outcome.changed) changedRows.push({ ...row, ...outcome.spark });
      current = outcome.row;
    }
    const settings = settingsMap.get(conversation.id) || new Map();
    const pair = {
      conversationId: conversation.id,
      low: peer ? Math.min(userId, Number(peer.id)) : userId,
      high: peer ? Math.max(userId, Number(peer.id)) : userId,
      bothFriends: true
    };
    const settingsForPair = {
      low: settings.get(pair.low) || false,
      high: settings.get(pair.high) || false
    };
    map.set(conversation.id, snapshot(pair, current, settingsForPair, userId, now, true));
  }

  for (const row of changedRows) {
    await saveSpark(env, row, now);
  }
  return map;
}

export async function toggleSpark(env, conversationId, userId, enabled, now) {
  const pair = await getDirectPair(env, conversationId, userId);
  if (!pair.bothFriends) throw fail(403, '你们已不是好友，无法开启 L火花');

  const row = await ensureSparkRow(env, pair, now);
  const settings = await getSettings(env, conversationId, pair.low, pair.high);
  if (userId === pair.low) settings.low = Boolean(enabled);
  else settings.high = Boolean(enabled);

  await env.DB.prepare(`
    INSERT INTO chat_spark_settings (user_id, conversation_id, enabled, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET
      enabled = excluded.enabled, updated_at = excluded.updated_at
  `).bind(userId, conversationId, enabled ? 1 : 0, now).run();

  let next = {
    ...row,
    enabled_by_user_low: settings.low ? 1 : 0,
    enabled_by_user_high: settings.high ? 1 : 0
  };

  if (settings.low && settings.high) {
    if (row.status === SPARK_STATUS.OFF) {
      next.status = (Number(row.current_streak_days) || 0) >= 3
        ? SPARK_STATUS.ACTIVE
        : SPARK_STATUS.PENDING;
      next.rekindle_progress = 0;
      next.rekindle_started_at = null;
      next.rekindle_deadline = null;
      next.rekindle_deadline_date = null;
      next.window_days = 0;
      next.cooling_started_date = null;
      next.buffer_date = null;
    }
    const outcome = reconcileSpark(toCore(next), businessDate(now), now);
    next = { ...next, ...outcome.spark };
    await saveSpark(env, next, now);
    await saveEvents(env, row.id, outcome.events, now);
  } else {
    next.status = SPARK_STATUS.OFF;
    next.rekindle_progress = 0;
    next.rekindle_started_at = null;
    next.rekindle_deadline = null;
    next.rekindle_deadline_date = null;
    next.window_days = 0;
    next.cooling_started_date = null;
    next.buffer_date = null;
    await saveSpark(env, next, now);
  }

  await insertEvent(env, row.id, {
    type: enabled ? 'spark_enable' : 'spark_disable',
    oldStatus: row.status,
    newStatus: next.status,
    metadata: { userId, enabled: Boolean(enabled) }
  }, now);

  return snapshot(pair, next, settings, userId, now, true);
}

export async function recordSparkMessage(env, { conversationId, senderId, now }) {
  const pair = await getDirectPair(env, conversationId, senderId);
  if (!pair.bothFriends) return null;
  const settings = await getSettings(env, conversationId, pair.low, pair.high);
  if (!settings.low || !settings.high) return null;

  let row = await ensureSparkRow(env, pair, now);
  if (row.status === SPARK_STATUS.OFF) {
    row = {
      ...row,
      status: SPARK_STATUS.PENDING,
      enabled_by_user_low: 1,
      enabled_by_user_high: 1
    };
    await saveSpark(env, row, now);
  }

  const today = businessDate(now);
  const reconciled = await reconcileRow(env, row, now);
  row = reconciled.row;

  const isLow = senderId === pair.low;
  await env.DB.prepare(`
    INSERT INTO chat_spark_daily_activity (
      spark_id, activity_date, user_low_has_sent, user_high_has_sent,
      user_low_first_message_at, user_high_first_message_at, is_mutual_active,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
    ON CONFLICT(spark_id, activity_date) DO UPDATE SET
      user_low_has_sent = MAX(user_low_has_sent, excluded.user_low_has_sent),
      user_high_has_sent = MAX(user_high_has_sent, excluded.user_high_has_sent),
      user_low_first_message_at = COALESCE(user_low_first_message_at, excluded.user_low_first_message_at),
      user_high_first_message_at = COALESCE(user_high_first_message_at, excluded.user_high_first_message_at),
      updated_at = excluded.updated_at
  `).bind(
    row.id,
    today,
    isLow ? 1 : 0,
    isLow ? 0 : 1,
    isLow ? now : null,
    isLow ? null : now,
    now,
    now
  ).run();

  const mutual = await env.DB.prepare(`
    UPDATE chat_spark_daily_activity
    SET is_mutual_active = 1, updated_at = ?
    WHERE spark_id = ? AND activity_date = ?
      AND user_low_has_sent = 1 AND user_high_has_sent = 1
      AND is_mutual_active = 0
  `).bind(now, row.id, today).run();

  if (mutual.meta && mutual.meta.changes) {
    const outcome = applyMutualActivity(toCore(row), today, now);
    if (outcome.changed) {
      row = { ...row, ...outcome.spark };
      await saveSpark(env, row, now);
      await saveEvents(env, row.id, outcome.events, now);
    }
  } else if (reconciled.changed) {
    // reconcile 已经落库
  }

  return snapshot(pair, row, settings, senderId, now, true);
}

export async function reconcileAllSparks(env, now, limit = 500) {
  const today = businessDate(now);
  const rows = await env.DB.prepare(`
    SELECT s.* FROM chat_sparks s
    WHERE s.status IN ('active','buffer','pending','rekindle_wait','rekindling')
      AND EXISTS (
        SELECT 1 FROM friendships f1
        WHERE f1.user_id = s.user_low_id AND f1.friend_id = s.user_high_id
      )
      AND EXISTS (
        SELECT 1 FROM friendships f2
        WHERE f2.user_id = s.user_high_id AND f2.friend_id = s.user_low_id
      )
    ORDER BY s.id ASC LIMIT ?
  `).bind(limit).all();

  let changed = 0;
  let extinguished = 0;
  for (const row of rows.results || []) {
    const outcome = reconcileSpark(toCore(row), today, now);
    if (!outcome.changed) continue;
    const next = { ...row, ...outcome.spark };
    await saveSpark(env, next, now);
    await saveEvents(env, row.id, outcome.events, now);
    changed += 1;
    if (next.status === SPARK_STATUS.EXTINGUISHED) extinguished += 1;
  }
  return { scanned: (rows.results || []).length, changed, extinguished, today };
}
