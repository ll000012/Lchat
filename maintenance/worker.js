/**
 * LChat 媒体维护 Worker（独立于 Pages Functions，因为 Pages 不支持 Cron）
 *
 * 每天做三件事：
 *   1. 清理超过 30 天保留期的聊天图片 / 语音 / 闪照（先删对象，再标记落库）
 *   2. 把过期的闪照查看会话标记为 expired，避免长期占用
 *   3. 向 Supabase Storage 发一次真实请求，避免免费项目因长期无活动被暂停
 *
 * 手动触发：GET /run，请求头 x-maintenance-token 必须等于 MAINTENANCE_TOKEN
 */

const MEDIA_TTL_MS = 30 * 24 * 60 * 60 * 1000;

import { reconcileAllSparks } from '../public/spark-service.js';

function storage(env) {
  if (env.MEDIA_BUCKET && typeof env.MEDIA_BUCKET.delete === 'function') {
    return {
      provider: 'r2',
      async remove(bucket, path) {
        await env.MEDIA_BUCKET.delete(`${bucket}/${path}`);
      }
    };
  }
  const base = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && key) {
    return {
      provider: 'supabase',
      async remove(bucket, path) {
        const res = await fetch(`${base}/storage/v1/object/${bucket}/${path}`, {
          method: 'DELETE',
          headers: { apikey: key, authorization: `Bearer ${key}` }
        });
        if (!res.ok && res.status !== 404) {
          throw new Error(`storage delete ${res.status}`);
        }
      },
      async ping() {
        const res = await fetch(`${base}/storage/v1/bucket`, {
          headers: { apikey: key, authorization: `Bearer ${key}` }
        });
        return res.status;
      }
    };
  }
  return null;
}

async function log(env, taskType, status, startedAt, detail, errorMessage = '') {
  const now = Math.floor(Date.now() / 1000);
  try {
    await env.DB.prepare(`
      INSERT INTO system_maintenance_logs (
        task_type, execution_status, execution_time, completed_at, duration_ms, detail, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      taskType,
      status,
      Math.floor(startedAt / 1000),
      now,
      Date.now() - startedAt,
      detail,
      errorMessage
    ).run();
  } catch (err) {
    // 日志失败不能影响清理任务本身
  }
}

async function runMaintenance(env) {
  const startedAt = Date.now();
  const now = Math.floor(startedAt / 1000);

  // L火花状态推进：不依赖用户打开页面。即使媒体存储未配置，火花也必须执行。
  let sparkResult = null;
  let sparkError = '';
  try {
    sparkResult = await reconcileAllSparks(env, now);
  } catch (err) {
    sparkError = err && err.message ? err.message : String(err);
  }

  const store = storage(env);
  if (!store) {
    await log(env, 'media_cleanup', 'failed', startedAt, JSON.stringify({ spark: sparkResult, sparkError }), '存储未配置');
    return { ok: false, error: 'storage_not_configured', spark: sparkResult, sparkError };
  }

  // 1. 过期媒体
  const expired = await env.DB.prepare(`
    SELECT id, storage_bucket, storage_path
    FROM media_files
    WHERE deleted_at IS NULL
      AND (expires_at <= ? OR (? - created_at) * 1000 > ?)
    ORDER BY id ASC
    LIMIT 200
  `).bind(now, now, MEDIA_TTL_MS).all();

  let removed = 0;
  let failed = 0;
  for (const row of expired.results || []) {
    try {
      await store.remove(row.storage_bucket, row.storage_path);
      removed += 1;
    } catch (err) {
      failed += 1;
    }
    await env.DB.prepare(`
      UPDATE media_files
      SET media_status = 'expired', moderation_status = 'expired', deleted_at = ?
      WHERE id = ?
    `).bind(now, row.id).run();
  }

  // 2. 过期闪照会话
  const sessions = await env.DB.prepare(`
    UPDATE media_view_sessions
    SET session_status = 'expired'
    WHERE session_status = 'open' AND expires_at <= ?
  `).bind(now).run();

  // 3. Supabase 保活（真实请求，不刷虚假流量）
  let pingStatus = 0;
  if (typeof store.ping === 'function') {
    try {
      pingStatus = await store.ping();
    } catch (err) {
      pingStatus = -1;
    }
  }

  const detail = JSON.stringify({
    expiredRows: (expired.results || []).length,
    removed,
    failed,
    expiredSessions: sessions.meta ? sessions.meta.changes : 0,
    supabasePing: pingStatus,
    provider: store.provider,
    spark: sparkResult,
    sparkError
  });
  await log(env, 'media_cleanup', failed && !removed ? 'failed' : 'success', startedAt, detail);

  return {
    ok: true,
    expiredRows: (expired.results || []).length,
    removed,
    failed,
    supabasePing: pingStatus,
    spark: sparkResult,
    sparkError
  };
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runMaintenance(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/run') {
      const token = request.headers.get('x-maintenance-token') || '';
      if (!env.MAINTENANCE_TOKEN || token !== env.MAINTENANCE_TOKEN) {
        return new Response('forbidden', { status: 403 });
      }
      return Response.json(await runMaintenance(env));
    }
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'lchat-media-maintenance' });
    }
    return new Response('LChat maintenance worker', { status: 200 });
  }
};
