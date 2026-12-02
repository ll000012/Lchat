import assert from 'node:assert/strict';
import {
  applyMutualActivity,
  reconcileSpark,
  windowDaysFor,
  levelFor,
  businessDate,
  businessDayStart,
  addDays
} from '../public/spark-core.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

let clock = 0;
function nowAt(date, hour = 12) {
  return businessDayStart(date) + hour * 3600;
}
function mutual(spark, date) {
  const now = nowAt(date);
  const reconciled = reconcileSpark(spark, date, now).spark;
  return applyMutualActivity(reconciled, date, now).spark;
}
function tick(spark, date) {
  return reconcileSpark(spark, date, nowAt(date)).spark;
}
function pendingAt(progress, lastDate) {
  return {
    status: 'pending', initial_progress: progress, last_mutual_active_date: lastDate,
    current_streak_days: 0, max_streak_days: 0, current_level: 'none',
    rekindle_progress: 0, window_days: 0
  };
}
function activeAt(days, lastDate) {
  return {
    status: 'active', current_streak_days: days, max_streak_days: days,
    current_level: levelFor(days).key, last_mutual_active_date: lastDate,
    initial_progress: 0, rekindle_progress: 0, window_days: 0,
    first_lit_at: nowAt(lastDate) - days * 86400
  };
}

test('初次点亮第 1 天为 1/3', () => {
  let s = pendingAt(0, null);
  s = mutual(s, '2026-01-01');
  assert.equal(s.status, 'pending');
  assert.equal(s.initial_progress, 1);
});
test('初次点亮第 2 天为 2/3', () => {
  let s = pendingAt(0, null);
  s = mutual(s, '2026-01-01');
  s = mutual(s, '2026-01-02');
  assert.equal(s.initial_progress, 2);
});
test('初次点亮第 3 天点亮并显示 3 天', () => {
  let s = pendingAt(0, null);
  s = mutual(s, '2026-01-01');
  s = mutual(s, '2026-01-02');
  s = mutual(s, '2026-01-03');
  assert.equal(s.status, 'active');
  assert.equal(s.current_streak_days, 3);
  assert.equal(s.initial_progress, 0);
});
test('初次点亮中间断一天会清零', () => {
  let s = pendingAt(0, null);
  s = mutual(s, '2026-01-01');
  s = mutual(s, '2026-01-02');
  s = tick(s, '2026-01-04');
  assert.equal(s.initial_progress, 0);
});
test('同一天重复事件不增加天数', () => {
  let s = activeAt(20, '2026-01-01');
  s = mutual(s, '2026-01-02');
  const first = s.current_streak_days;
  s = mutual(s, '2026-01-02');
  assert.equal(first, 21);
  assert.equal(s.current_streak_days, 21);
});
test('当天未互动变为 buffer，当天恢复后 +1', () => {
  let s = activeAt(20, '2026-01-01');
  s = tick(s, '2026-01-02');
  assert.equal(s.status, 'buffer');
  assert.equal(s.current_streak_days, 20);
  s = mutual(s, '2026-01-02');
  assert.equal(s.status, 'active');
  assert.equal(s.current_streak_days, 21);
});
test('3~5 天断聊次日直接熄灭', () => {
  let s = activeAt(5, '2026-01-01');
  s = tick(s, '2026-01-02');
  assert.equal(s.status, 'buffer');
  s = tick(s, '2026-01-03');
  assert.equal(s.status, 'extinguished');
  assert.equal(s.current_streak_days, 0);
});
test('6 天断聊进入 1 天窗口', () => {
  let s = activeAt(6, '2026-01-01');
  s = tick(s, '2026-01-03');
  assert.equal(s.status, 'rekindle_wait');
  assert.equal(s.window_days, 1);
});
test('窗口期结束未启动则熄灭', () => {
  let s = activeAt(6, '2026-01-01');
  s = tick(s, '2026-01-03');
  s = tick(s, '2026-01-04');
  assert.equal(s.status, 'extinguished');
  assert.equal(s.current_streak_days, 0);
});
test('窗口期边界 20/21/50/51/99/100', () => {
  const cases = [[5, 0], [6, 1], [20, 1], [21, 2], [50, 2], [51, 4], [99, 4], [100, 6], [365, 6]];
  for (const [days, window] of cases) assert.equal(windowDaysFor(days), window, `${days}`);
});
test('20 天重燃：1/3 → 2/3 → 3/3 恢复 23 天', () => {
  let s = activeAt(20, '2026-01-01');
  s = tick(s, '2026-01-03');
  assert.equal(s.status, 'rekindle_wait');
  s = mutual(s, '2026-01-03');
  assert.equal(s.status, 'rekindling');
  assert.equal(s.rekindle_progress, 1);
  s = mutual(s, '2026-01-04');
  assert.equal(s.rekindle_progress, 2);
  assert.equal(s.current_streak_days, 20);
  s = mutual(s, '2026-01-05');
  assert.equal(s.status, 'active');
  assert.equal(s.rekindle_progress, 0);
  assert.equal(s.current_streak_days, 23);
});
test('重燃期间断一天进度清零（窗口仍有效）', () => {
  let s = activeAt(100, '2026-01-01');
  s = tick(s, '2026-01-03');
  s = mutual(s, '2026-01-03');
  s = mutual(s, '2026-01-04');
  assert.equal(s.rekindle_progress, 2);
  s = tick(s, '2026-01-06');
  assert.equal(s.status, 'rekindle_wait');
  assert.equal(s.rekindle_progress, 0);
});
test('重燃启动后窗口结束仍可完成', () => {
  let s = activeAt(20, '2026-01-01');
  s = tick(s, '2026-01-03');
  s = mutual(s, '2026-01-03');
  s = mutual(s, '2026-01-04');
  s = mutual(s, '2026-01-05');
  assert.equal(s.status, 'active');
  assert.equal(s.current_streak_days, 23);
});
test('重燃中断且窗口已结束则熄灭', () => {
  let s = activeAt(6, '2026-01-01');
  s = tick(s, '2026-01-03');
  s = mutual(s, '2026-01-03');
  assert.equal(s.status, 'rekindling');
  s = tick(s, '2026-01-05');
  assert.equal(s.status, 'extinguished');
  assert.equal(s.current_streak_days, 0);
});
test('熄灭后重新互聊从 1/3 开始', () => {
  let s = activeAt(5, '2026-01-01');
  s = tick(s, '2026-01-03');
  assert.equal(s.status, 'extinguished');
  s = mutual(s, '2026-01-04');
  assert.equal(s.status, 'pending');
  assert.equal(s.initial_progress, 1);
  assert.equal(s.current_streak_days, 0);
});
test('等级节点', () => {
  assert.equal(levelFor(3).name, '基础火花');
  assert.equal(levelFor(29).name, '基础火花');
  assert.equal(levelFor(30).name, '聊得火热');
  assert.equal(levelFor(50).name, '进阶火花');
  assert.equal(levelFor(100).name, '高等级火花');
  assert.equal(levelFor(365).name, '周年火花');
  assert.equal(levelFor(364).key, 'century');
});
test('重燃窗口分档边界 5/6/20/21/50/51/99/100', () => {
  assert.equal(windowDaysFor(5), 0);
  assert.equal(windowDaysFor(6), 1);
  assert.equal(windowDaysFor(20), 1);
  assert.equal(windowDaysFor(21), 2);
  assert.equal(windowDaysFor(50), 2);
  assert.equal(windowDaysFor(51), 4);
  assert.equal(windowDaysFor(99), 4);
  assert.equal(windowDaysFor(100), 6);
});
test('窗口末日前一天仍可启动重燃', () => {
  let s = activeAt(21, '2026-01-01');
  s = tick(s, '2026-01-03');
  assert.equal(s.status, 'rekindle_wait');
  assert.equal(s.window_days, 2);
  s = tick(s, '2026-01-04');
  assert.equal(s.status, 'rekindle_wait');
  s = tick(s, '2026-01-05');
  assert.equal(s.status, 'extinguished');
});
test('业务自然日与 23:59/00:01', () => {
  const d1 = businessDate(businessDayStart('2026-01-01') + 23 * 3600 + 59 * 60);
  const d2 = businessDate(businessDayStart('2026-01-02') + 60);
  assert.equal(d1, '2026-01-01');
  assert.equal(d2, '2026-01-02');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
});

console.log(`\n${passed} passed${process.exitCode ? ', with failures' : ''}`);
