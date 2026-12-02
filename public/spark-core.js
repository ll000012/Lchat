/**
 * L火花纯状态机（无数据库、无环境依赖）
 *
 * 业务时区固定为 Asia/Shanghai（UTC+8）。所有自然日判断都基于服务端传入的
 * Unix 秒 + 固定偏移，绝不使用浏览器本地时间。
 */

export const SPARK_TZ_OFFSET_SECONDS = 8 * 60 * 60;

export const SPARK_STATUS = Object.freeze({
  OFF: 'off',
  PENDING: 'pending',
  ACTIVE: 'active',
  BUFFER: 'buffer',
  REKINDLE_WAIT: 'rekindle_wait',
  REKINDLING: 'rekindling',
  EXTINGUISHED: 'extinguished'
});

const STATUS_LABELS = {
  off: '未开启',
  pending: '等待初次点亮',
  active: '正常点亮',
  buffer: '当日缓冲',
  rekindle_wait: '重燃等待',
  rekindling: '重燃进行中',
  extinguished: '已熄灭'
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || '未开启';
}

/** 服务端时间（秒）→ 业务时区自然日 YYYY-MM-DD */
export function businessDate(tsSeconds, offset = SPARK_TZ_OFFSET_SECONDS) {
  const ms = (Number(tsSeconds) || 0) * 1000 + offset * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

/** 业务时区某天 00:00 对应的 Unix 秒 */
export function businessDayStart(dateString, offset = SPARK_TZ_OFFSET_SECONDS) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d, 0, 0, 0) / 1000) - offset;
}

export function addDays(dateString, days) {
  const [y, m, d] = String(dateString).split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + Number(days)));
  return next.toISOString().slice(0, 10);
}

/** to - from，单位天 */
export function diffDays(fromDate, toDate) {
  if (!fromDate || !toDate) return null;
  return Math.round((businessDayStart(toDate) - businessDayStart(fromDate)) / 86400);
}

/** 重燃窗口期（天）：3~5 天没有窗口，不是默认 1 天 */
export function windowDaysFor(streakDays) {
  const days = Number(streakDays) || 0;
  if (days >= 100) return 6;
  if (days >= 51) return 4;
  if (days >= 21) return 2;
  if (days >= 6) return 1;
  return 0;
}

export function levelFor(streakDays) {
  const days = Number(streakDays) || 0;
  if (days >= 365) return { key: 'anniversary', name: '周年火花', minDays: 365 };
  if (days >= 100) return { key: 'century', name: '高等级火花', minDays: 100 };
  if (days >= 50) return { key: 'advanced', name: '进阶火花', minDays: 50 };
  if (days >= 30) return { key: 'hot', name: '聊得火热', minDays: 30 };
  if (days >= 3) return { key: 'basic', name: '基础火花', minDays: 3 };
  return { key: 'none', name: '', minDays: 0 };
}

export function emptySpark() {
  return {
    status: SPARK_STATUS.OFF,
    current_streak_days: 0,
    max_streak_days: 0,
    initial_progress: 0,
    rekindle_progress: 0,
    rekindle_started_at: null,
    rekindle_deadline: null,
    rekindle_deadline_date: null,
    window_days: 0,
    cooling_started_date: null,
    buffer_date: null,
    last_mutual_active_date: null,
    current_level: 'none',
    first_lit_at: null,
    extinguished_at: null
  };
}

function result(spark, changed, events) {
  return { spark, changed, events: events || [] };
}

function pushEvent(events, type, oldStatus, nextStatus, metadata = null) {
  events.push({
    type,
    oldStatus: oldStatus || null,
    newStatus: nextStatus || null,
    metadata
  });
}

function extinguish(spark, now, events, reason) {
  const old = spark.status;
  spark.status = SPARK_STATUS.EXTINGUISHED;
  spark.current_streak_days = 0;
  spark.current_level = 'none';
  spark.initial_progress = 0;
  spark.rekindle_progress = 0;
  spark.window_days = 0;
  spark.rekindle_deadline = null;
  spark.rekindle_deadline_date = null;
  spark.rekindle_started_at = null;
  spark.buffer_date = null;
  spark.cooling_started_date = null;
  spark.extinguished_at = now;
  pushEvent(events, 'spark_extinguished', old, spark.status, { reason });
}

function enterCooling(spark, missedDate, today, now, events) {
  const old = spark.status;
  const streak = Number(spark.current_streak_days) || 0;
  const windowDays = windowDaysFor(streak);
  if (windowDays <= 0) {
    extinguish(spark, now, events, 'no_window');
    return true;
  }
  const deadlineDate = addDays(missedDate, 1 + windowDays);
  spark.window_days = windowDays;
  spark.cooling_started_date = addDays(missedDate, 1);
  spark.rekindle_deadline_date = deadlineDate;
  spark.rekindle_deadline = businessDayStart(deadlineDate);
  spark.rekindle_progress = 0;
  spark.buffer_date = null;
  if (today >= deadlineDate) {
    extinguish(spark, now, events, 'window_expired');
    return true;
  }
  spark.status = SPARK_STATUS.REKINDLE_WAIT;
  pushEvent(events, 'spark_rekindle_window', old, spark.status, {
    windowDays,
    deadlineDate,
    originalStreak: streak
  });
  return true;
}

/**
 * 把火花推进到“今天开始时”应有的状态。幂等，可在每次读取、发消息、定时任务时调用。
 */
export function reconcileSpark(input, today, now) {
  const spark = { ...emptySpark(), ...input };
  const events = [];
  let changed = false;
  const status = spark.status || SPARK_STATUS.OFF;

  if (status === SPARK_STATUS.OFF || status === SPARK_STATUS.EXTINGUISHED) {
    return result(spark, false, events);
  }

  if (status === SPARK_STATUS.PENDING) {
    if (
      spark.last_mutual_active_date
      && spark.last_mutual_active_date < addDays(today, -1)
      && Number(spark.initial_progress) !== 0
    ) {
      spark.initial_progress = 0;
      pushEvent(events, 'spark_initial_reset', status, status, { reason: 'missed_day' });
      changed = true;
    }
    return result(spark, changed, events);
  }

  if (status === SPARK_STATUS.ACTIVE) {
    if (!spark.last_mutual_active_date) {
      spark.status = SPARK_STATUS.PENDING;
      pushEvent(events, 'spark_initial_reset', status, spark.status, { reason: 'missing_last_date' });
      return result(spark, true, events);
    }
    if (spark.last_mutual_active_date >= today) return result(spark, false, events);
    if (spark.last_mutual_active_date === addDays(today, -1)) {
      spark.status = SPARK_STATUS.BUFFER;
      spark.buffer_date = today;
      pushEvent(events, 'spark_buffer', status, spark.status, { date: today });
      return result(spark, true, events);
    }
    return result(spark, enterCooling(spark, addDays(spark.last_mutual_active_date, 1), today, now, events), events);
  }

  if (status === SPARK_STATUS.BUFFER) {
    if (!spark.last_mutual_active_date) {
      spark.status = SPARK_STATUS.PENDING;
      return result(spark, true, events);
    }
    if (spark.last_mutual_active_date === today) {
      spark.status = SPARK_STATUS.ACTIVE;
      spark.buffer_date = null;
      return result(spark, true, events);
    }
    if (spark.last_mutual_active_date === addDays(today, -1)) {
      return result(spark, false, events);
    }
    return result(spark, enterCooling(spark, addDays(spark.last_mutual_active_date, 1), today, now, events), events);
  }

  if (status === SPARK_STATUS.REKINDLE_WAIT) {
    if (spark.rekindle_deadline_date && today >= spark.rekindle_deadline_date) {
      extinguish(spark, now, events, 'window_expired');
      return result(spark, true, events);
    }
    return result(spark, false, events);
  }

  if (status === SPARK_STATUS.REKINDLING) {
    if (
      spark.last_mutual_active_date
      && spark.last_mutual_active_date < addDays(today, -1)
    ) {
      spark.rekindle_progress = 0;
      if (spark.rekindle_deadline_date && today >= spark.rekindle_deadline_date) {
        extinguish(spark, now, events, 'rekindle_interrupted_window_expired');
      } else {
        spark.status = SPARK_STATUS.REKINDLE_WAIT;
        pushEvent(events, 'spark_rekindle_reset', status, spark.status, { reason: 'missed_day' });
      }
      return result(spark, true, events);
    }
    return result(spark, false, events);
  }

  return result(spark, false, events);
}

/**
 * 当天发生一次“双方都发过有效消息”的事件。调用前必须先 reconcile 到 today。
 */
export function applyMutualActivity(input, today, now) {
  const spark = { ...emptySpark(), ...input };
  const events = [];
  const oldStatus = spark.status;
  const yesterday = addDays(today, -1);
  const alreadyToday = spark.last_mutual_active_date === today;

  if (oldStatus === SPARK_STATUS.OFF || alreadyToday) {
    return result(spark, false, events);
  }

  pushEvent(events, 'spark_mutual_active', oldStatus, oldStatus, { date: today });

  if (oldStatus === SPARK_STATUS.PENDING || oldStatus === SPARK_STATUS.EXTINGUISHED) {
    const wasExtinguished = oldStatus === SPARK_STATUS.EXTINGUISHED;
    if (wasExtinguished) {
      spark.current_streak_days = 0;
      spark.current_level = 'none';
      spark.rekindle_progress = 0;
      spark.window_days = 0;
      spark.rekindle_deadline = null;
      spark.rekindle_deadline_date = null;
      spark.extinguished_at = null;
      pushEvent(events, 'spark_restart', oldStatus, SPARK_STATUS.PENDING, null);
    }
    const progress = spark.last_mutual_active_date === yesterday
      ? Math.min(3, (Number(spark.initial_progress) || 0) + 1)
      : 1;
    spark.last_mutual_active_date = today;
    spark.initial_progress = progress;
    if (progress >= 3) {
      spark.status = SPARK_STATUS.ACTIVE;
      spark.current_streak_days = 3;
      spark.initial_progress = 0;
      spark.current_level = levelFor(3).key;
      if (!spark.first_lit_at) spark.first_lit_at = now;
      spark.max_streak_days = Math.max(Number(spark.max_streak_days) || 0, 3);
      pushEvent(events, 'spark_lit', oldStatus, spark.status, { streakDays: 3 });
    } else {
      spark.status = SPARK_STATUS.PENDING;
      pushEvent(events, 'spark_initial_progress', oldStatus, spark.status, { progress });
    }
    return result(spark, true, events);
  }

  if (oldStatus === SPARK_STATUS.BUFFER || oldStatus === SPARK_STATUS.ACTIVE) {
    if (spark.last_mutual_active_date !== yesterday) {
      // 理论上 reconcile 已经处理跨天；这里保守地不增加，避免任何补算。
      spark.last_mutual_active_date = today;
      return result(spark, true, events);
    }
    spark.status = SPARK_STATUS.ACTIVE;
    spark.buffer_date = null;
    spark.current_streak_days = (Number(spark.current_streak_days) || 0) + 1;
    spark.last_mutual_active_date = today;
    const oldLevel = spark.current_level;
    spark.current_level = levelFor(spark.current_streak_days).key;
    spark.max_streak_days = Math.max(
      Number(spark.max_streak_days) || 0,
      spark.current_streak_days
    );
    pushEvent(events, 'spark_streak_increment', oldStatus, spark.status, {
      streakDays: spark.current_streak_days
    });
    if (oldLevel !== spark.current_level) {
      pushEvent(events, 'spark_level_up', oldStatus, spark.status, {
        level: spark.current_level,
        streakDays: spark.current_streak_days
      });
    }
    return result(spark, true, events);
  }

  if (oldStatus === SPARK_STATUS.REKINDLE_WAIT) {
    spark.status = SPARK_STATUS.REKINDLING;
    spark.rekindle_progress = 1;
    spark.rekindle_started_at = now;
    spark.last_mutual_active_date = today;
    pushEvent(events, 'spark_rekindle_start', oldStatus, spark.status, {
      progress: 1,
      originalStreak: spark.current_streak_days
    });
    return result(spark, true, events);
  }

  if (oldStatus === SPARK_STATUS.REKINDLING) {
    const progress = spark.last_mutual_active_date === yesterday
      ? Math.min(3, (Number(spark.rekindle_progress) || 0) + 1)
      : 1;
    spark.rekindle_progress = progress;
    spark.last_mutual_active_date = today;
    pushEvent(events, 'spark_rekindle_progress', oldStatus, spark.status, { progress });
    if (progress >= 3) {
      spark.status = SPARK_STATUS.ACTIVE;
      spark.current_streak_days = (Number(spark.current_streak_days) || 0) + 3;
      spark.rekindle_progress = 0;
      spark.window_days = 0;
      spark.rekindle_deadline = null;
      spark.rekindle_deadline_date = null;
      spark.rekindle_started_at = null;
      spark.cooling_started_date = null;
      spark.current_level = levelFor(spark.current_streak_days).key;
      spark.max_streak_days = Math.max(
        Number(spark.max_streak_days) || 0,
        spark.current_streak_days
      );
      pushEvent(events, 'spark_rekindle_success', oldStatus, spark.status, {
        streakDays: spark.current_streak_days
      });
      pushEvent(events, 'spark_level_up', oldStatus, spark.status, {
        level: spark.current_level,
        streakDays: spark.current_streak_days
      });
    }
    return result(spark, true, events);
  }

  return result(spark, false, events);
}

export function sparkSummary(sparkRow, {
  conversationId,
  enabledByMe = false,
  enabledByPeer = false,
  today,
  now
} = {}) {
  const spark = { ...emptySpark(), ...(sparkRow || {}) };
  const status = spark.status || SPARK_STATUS.OFF;
  const level = levelFor(spark.current_streak_days);
  const deadline = spark.rekindle_deadline ? Number(spark.rekindle_deadline) : null;
  return {
    conversationId: conversationId || (sparkRow ? sparkRow.conversation_id : null),
    status,
    statusLabel: statusLabel(status),
    enabled: Boolean(enabledByMe && enabledByPeer),
    enabledByMe: Boolean(enabledByMe),
    enabledByPeer: Boolean(enabledByPeer),
    currentStreakDays: Number(spark.current_streak_days) || 0,
    maxStreakDays: Number(spark.max_streak_days) || 0,
    initialProgress: Number(spark.initial_progress) || 0,
    rekindleProgress: Number(spark.rekindle_progress) || 0,
    currentLevel: level.key,
    levelName: level.name,
    firstLitAt: spark.first_lit_at ? spark.first_lit_at * 1000 : null,
    lastMutualActiveDate: spark.last_mutual_active_date || null,
    rekindleWindowDays: Number(spark.window_days) || 0,
    rekindleDeadline: deadline ? deadline * 1000 : null,
    rekindleDeadlineDate: spark.rekindle_deadline_date || null,
    rekindleStartedAt: spark.rekindle_started_at ? spark.rekindle_started_at * 1000 : null,
    windowRemainingSeconds: deadline ? Math.max(0, deadline - now) : 0,
    extinguishedAt: spark.extinguished_at ? spark.extinguished_at * 1000 : null,
    today: today || null
  };
}
