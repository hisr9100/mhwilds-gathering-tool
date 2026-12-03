/*
 * 休憩タイマー（js/timer-core.js）のテスト（依存なし）
 * Node:     node tests/timer.test.js
 * ブラウザ: tests/test.html を開く（window.MHWTimerCore を使用）
 */
(function () {
  'use strict';

  var isNode = (typeof module !== 'undefined' && module.exports && typeof require === 'function');
  var T = isNode ? require('../js/timer-core.js') : window.MHWTimerCore;

  var tests = [];
  function test(name, fn) { tests.push({ name: name, fn: fn }); }
  function eq(actual, expected, msg) {
    var a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) throw new Error((msg ? msg + ': ' : '') + 'expected ' + e + ' but got ' + a);
  }
  function ok(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }

  var MIN = 60 * 1000;
  var D = 7 * MIN;
  var T0 = 1000000;

  test('定数: 7分・4回で満杯', function () {
    eq(T.DURATION_MS, D);
    eq(T.FULL_REST_COUNT, 4);
  });

  test('初期状態は未開始・残り7分・0回', function () {
    eq(T.initialState(), { status: 'idle', endAt: null, remainingMs: D, count: 0 });
    eq(T.remaining(T.initialState(), T0), D);
  });

  test('スタートで計測開始し、休憩回数が1増える', function () {
    var s = T.start(T.initialState(), T0);
    eq(s, { status: 'running', endAt: T0 + D, remainingMs: D, count: 1 });
    eq(T.remaining(s, T0 + MIN), 6 * MIN);
  });

  test('計測中にスタートしても何も変わらない', function () {
    var s = T.start(T.initialState(), T0);
    ok(T.start(s, T0 + MIN) === s);
  });

  test('一時停止で残り時間を保持し、再開では回数を増やさない', function () {
    var s = T.start(T.initialState(), T0);
    var p = T.pause(s, T0 + 2 * MIN);
    eq(p, { status: 'paused', endAt: null, remainingMs: 5 * MIN, count: 1 });
    // 一時停止中は時間が進まない
    eq(T.remaining(p, T0 + 60 * MIN), 5 * MIN);
    var r = T.start(p, T0 + 10 * MIN);
    eq(r, { status: 'running', endAt: T0 + 15 * MIN, remainingMs: 5 * MIN, count: 1 });
  });

  test('一時停止は計測中のときだけ効く', function () {
    var idle = T.initialState();
    ok(T.pause(idle, T0) === idle);
  });

  test('終了時刻を過ぎて一時停止すると経過状態になる', function () {
    var s = T.start(T.initialState(), T0);
    eq(T.pause(s, T0 + D + 5).status, 'finished');
  });

  test('tick: 終了時刻になると経過状態、それまでは同じ状態', function () {
    var s = T.start(T.initialState(), T0);
    ok(T.tick(s, T0 + D - 1) === s);
    eq(T.tick(s, T0 + D), { status: 'finished', endAt: null, remainingMs: 0, count: 1 });
    eq(T.remaining(T.tick(s, T0 + D + 999), T0 + D + 999), 0);
  });

  test('経過後のスタートは次の休憩として数える', function () {
    var s = T.tick(T.start(T.initialState(), T0), T0 + D);
    var s2 = T.start(s, T0 + D + MIN);
    eq(s2.count, 2);
    eq(s2.endAt, T0 + D + MIN + D);
  });

  test('isFull: 4回目以降で満杯の目安', function () {
    var s = T.initialState();
    for (var i = 1; i <= 4; i++) {
      s = T.tick(T.start(s, T0 + i * 10 * MIN), T0 + i * 10 * MIN + D);
      eq(T.isFull(s), i >= 4, i + '回目');
    }
  });

  test('リセットで初期状態（回数も0）に戻る', function () {
    var s = T.start(T.initialState(), T0);
    eq(T.reset(s), T.initialState());
  });

  test('formatTime: m:ss、秒は切り上げ', function () {
    eq(T.formatTime(D), '7:00');
    eq(T.formatTime(D - 1), '7:00');
    eq(T.formatTime(D - 1000), '6:59');
    eq(T.formatTime(61000), '1:01');
    eq(T.formatTime(9000), '0:09');
    eq(T.formatTime(1), '0:01');
    eq(T.formatTime(0), '0:00');
    eq(T.formatTime(-500), '0:00');
  });

  test('restore: 正しい保存状態を戻す', function () {
    eq(T.restore({ status: 'paused', remainingMs: 3 * MIN, count: 2 }, T0),
      { status: 'paused', endAt: null, remainingMs: 3 * MIN, count: 2 });
    eq(T.restore({ status: 'running', endAt: T0 + 3 * MIN, count: 3 }, T0),
      { status: 'running', endAt: T0 + 3 * MIN, remainingMs: D, count: 3 });
    eq(T.restore({ status: 'finished', count: 4 }, T0).status, 'finished');
    eq(T.restore({ status: 'idle', count: 1 }, T0), { status: 'idle', endAt: null, remainingMs: D, count: 1 });
  });

  test('restore: 閉じている間に7分過ぎていたら経過状態', function () {
    eq(T.restore({ status: 'running', endAt: T0 - 1, count: 1 }, T0),
      { status: 'finished', endAt: null, remainingMs: 0, count: 1 });
  });

  test('restore: 壊れた保存データは初期状態', function () {
    [null, undefined, 'x', 1, {}, { status: 'foo' },
      { status: 'paused', remainingMs: -1 },
      { status: 'paused', remainingMs: D + 1 },
      { status: 'running', endAt: 'x' },
      { status: 'running', endAt: T0 + D + 1 }
    ].forEach(function (v, i) {
      eq(T.restore(v, T0), T.initialState(), 'case ' + i);
    });
    eq(T.restore({ status: 'idle', count: -3 }, T0).count, 0);
    eq(T.restore({ status: 'idle', count: 1.5 }, T0).count, 0);
  });

  // ---------- 実行 ----------
  var lines = [];
  var passed = 0, failed = 0;
  tests.forEach(function (t) {
    try {
      t.fn();
      passed += 1;
      lines.push('PASS: ' + t.name);
    } catch (e) {
      failed += 1;
      lines.push('FAIL: ' + t.name + '\n      ' + (e && e.message ? e.message : e));
    }
  });
  lines.push('RESULT (timer): ' + passed + ' passed, ' + failed + ' failed');
  var text = lines.join('\n');

  if (isNode) {
    console.log(text);
    if (failed > 0) process.exitCode = 1;
  } else {
    var el = document.getElementById('timer-results');
    if (el) el.textContent = text;
    else document.body.appendChild(document.createTextNode(text));
  }
})();
