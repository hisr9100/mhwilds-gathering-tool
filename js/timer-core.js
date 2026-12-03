/*
 * 休憩タイマー（7分）の状態計算（DOM 非依存の純粋関数）
 * ブラウザ: <script src="js/timer-core.js"> で window.MHWTimerCore として利用
 * Node:     require('./js/timer-core.js')
 *
 * 状態: { status, endAt, remainingMs, count }
 *   status      'idle'（未開始）| 'running'（計測中）| 'paused'（一時停止）| 'finished'（7分経過）
 *   endAt       計測中のときの終了時刻（ミリ秒のエポック時刻）。それ以外は null
 *   remainingMs 計測中以外のときの残り時間
 *   count       何回目の休憩か（スタートを押した回数。再開は数えない）
 * 残り時間は「終了時刻 - 現在時刻」で求めるため、タブが裏に回ってタイマー処理が遅れてもずれない。
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (root) { root.MHWTimerCore = api; }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var DURATION_MS = 7 * 60 * 1000;
  // 休憩4回（＋その後の7分）で採集依頼が満杯になる目安
  var FULL_REST_COUNT = 4;
  var STATUSES = ['idle', 'running', 'paused', 'finished'];

  function initialState() {
    return { status: 'idle', endAt: null, remainingMs: DURATION_MS, count: 0 };
  }

  function remaining(state, now) {
    if (state.status === 'running') return Math.max(0, state.endAt - now);
    return state.remainingMs;
  }

  // 未開始・経過後なら新しい休憩として数えて7分を計り始める。一時停止中なら続きから再開する
  function start(state, now) {
    if (state.status === 'running') return state;
    if (state.status === 'paused') {
      return { status: 'running', endAt: now + state.remainingMs, remainingMs: state.remainingMs, count: state.count };
    }
    return { status: 'running', endAt: now + DURATION_MS, remainingMs: DURATION_MS, count: state.count + 1 };
  }

  function pause(state, now) {
    if (state.status !== 'running') return state;
    var rest = remaining(state, now);
    if (rest <= 0) return finish(state);
    return { status: 'paused', endAt: null, remainingMs: rest, count: state.count };
  }

  function reset() {
    return initialState();
  }

  function finish(state) {
    return { status: 'finished', endAt: null, remainingMs: 0, count: state.count };
  }

  // 計測中に終了時刻を過ぎていたら経過状態にする（それ以外は同じ状態を返す）
  function tick(state, now) {
    if (state.status === 'running' && now >= state.endAt) return finish(state);
    return state;
  }

  // 残りミリ秒を「m:ss」にする。秒は切り上げ（7:00 から始まり、ちょうど0になったら 0:00）
  function formatTime(ms) {
    var totalSec = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(totalSec / 60);
    var s = totalSec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function isFull(state) {
    return state.count >= FULL_REST_COUNT;
  }

  function isNonNegativeNumber(v) {
    return typeof v === 'number' && isFinite(v) && v >= 0;
  }

  // 保存していた状態を検証して戻す。壊れていれば初期状態。計測中で時間が過ぎていれば経過状態にする
  function restore(saved, now) {
    if (!saved || typeof saved !== 'object' || STATUSES.indexOf(saved.status) < 0) return initialState();
    var count = (isNonNegativeNumber(saved.count) && Math.floor(saved.count) === saved.count) ? saved.count : 0;
    if (saved.status === 'idle') return { status: 'idle', endAt: null, remainingMs: DURATION_MS, count: count };
    if (saved.status === 'finished') return { status: 'finished', endAt: null, remainingMs: 0, count: count };
    if (saved.status === 'paused') {
      if (!isNonNegativeNumber(saved.remainingMs) || saved.remainingMs > DURATION_MS) return initialState();
      return { status: 'paused', endAt: null, remainingMs: saved.remainingMs, count: count };
    }
    // running
    if (!isNonNegativeNumber(saved.endAt) || saved.endAt - now > DURATION_MS) return initialState();
    return tick({ status: 'running', endAt: saved.endAt, remainingMs: DURATION_MS, count: count }, now);
  }

  return {
    DURATION_MS: DURATION_MS,
    FULL_REST_COUNT: FULL_REST_COUNT,
    initialState: initialState,
    remaining: remaining,
    start: start,
    pause: pause,
    reset: reset,
    tick: tick,
    formatTime: formatTime,
    isFull: isFull,
    restore: restore
  };
});
