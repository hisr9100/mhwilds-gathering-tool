/*
 * 休憩タイマー（7分）の画面・音・通知
 * 状態の計算は js/timer-core.js（window.MHWTimerCore）に任せ、ここでは表示と操作だけを扱う。
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'mhwilds-gathering-tool:timer:v1';
  var core = window.MHWTimerCore;

  var els = {};
  var state;
  var soundOn = true;
  var notifyOn = false;
  var wakeLockOn = true;
  var wakeLock = null;
  var wakeLockPending = false;
  var displayInterval = null;
  var finishTimeout = null;
  var audioCtx = null;
  var baseTitle = document.title;

  function now() {
    return Date.now();
  }

  // ---------- 保存 ----------

  function save() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ timer: state, sound: soundOn, notify: notifyOn, wakeLock: wakeLockOn }));
    } catch (e) {
      // 保存できない環境ではそのまま動かす
    }
  }

  function load() {
    var saved = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    } catch (e) {
      saved = null;
    }
    state = core.restore(saved && saved.timer, now());
    if (saved && typeof saved.sound === 'boolean') soundOn = saved.sound;
    if (saved && typeof saved.wakeLock === 'boolean') wakeLockOn = saved.wakeLock;
    // 通知は許可が残っているときだけ有効のまま戻す
    if (saved && saved.notify === true && notificationPermission() === 'granted') notifyOn = true;
  }

  // ---------- 音 ----------

  // 音の再生はクリック操作の中で準備しておく必要がある（ブラウザの自動再生制限）
  function prepareAudio() {
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') audioCtx.resume();
    } catch (e) {
      audioCtx = null;
    }
    return audioCtx;
  }

  // 「ピピピッ」を2回
  function playAlarm() {
    var ctx = audioCtx;
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + 0.05;
      for (var round = 0; round < 2; round++) {
        for (var i = 0; i < 3; i++) {
          var t = t0 + round * 0.9 + i * 0.18;
          var osc = ctx.createOscillator();
          var gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = 880;
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.exponentialRampToValueAtTime(0.3, t + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.13);
        }
      }
    } catch (e) {
      // 音が出せなくてもタイマーは続ける
    }
  }

  // ---------- 通知 ----------

  function notificationPermission() {
    return ('Notification' in window) ? window.Notification.permission : 'unsupported';
  }

  function showNotification() {
    if (!notifyOn || notificationPermission() !== 'granted') return;
    try {
      new window.Notification('休憩タイマー：7分たちました', {
        body: core.isFull(state)
          ? '採集依頼は満杯の目安です。'
          : 'もう一度、夜を指定して休憩しましょう。',
        tag: 'mhwilds-rest-timer'
      });
    } catch (e) {
      // 通知が使えない環境では何もしない
    }
  }

  function onNotifyChange() {
    if (!els.notify.checked) {
      notifyOn = false;
      save();
      return;
    }
    var permission = notificationPermission();
    if (permission === 'granted') {
      notifyOn = true;
      save();
      return;
    }
    if (permission === 'unsupported' || permission === 'denied') {
      els.notify.checked = false;
      notifyOn = false;
      showNote(permission === 'denied'
        ? 'ブラウザの設定で通知がブロックされています。通知を使うには、このサイトの通知を許可してください。'
        : 'このブラウザでは通知を使えません。');
      return;
    }
    var handled = false;
    function apply(result) {
      if (handled) return;
      handled = true;
      notifyOn = result === 'granted';
      els.notify.checked = notifyOn;
      if (!notifyOn) showNote('通知が許可されなかったため、通知はオフにしました。');
      save();
    }
    try {
      var p = window.Notification.requestPermission(apply);
      if (p && typeof p.then === 'function') p.then(apply);
    } catch (e) {
      apply('denied');
    }
  }

  // ---------- 画面のスリープ防止（Wake Lock） ----------

  function wakeLockSupported() {
    return !!(navigator.wakeLock && typeof navigator.wakeLock.request === 'function');
  }

  // 計測中で画面が見えているあいだだけ画面を点けたままにする。
  // ページが裏に回るとブラウザが自動で解除するので、表に戻ったときにここを呼んで取り直す。
  function syncWakeLock() {
    if (!wakeLockSupported()) return;
    var want = wakeLockOn && state.status === 'running' && !document.hidden;
    if (want && !wakeLock && !wakeLockPending) {
      wakeLockPending = true;
      navigator.wakeLock.request('screen').then(function (lock) {
        wakeLockPending = false;
        wakeLock = lock;
        lock.addEventListener('release', function () {
          if (wakeLock === lock) wakeLock = null;
        });
        // 取得を待つあいだに一時停止などされていたら、ここで合わせ直す
        syncWakeLock();
      }, function () {
        // 省電力モードなどで取れないときは、スリープ防止なしで続ける
        wakeLockPending = false;
      });
    } else if (!want && wakeLock) {
      var held = wakeLock;
      wakeLock = null;
      try {
        var p = held.release();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      } catch (e) {
        // 解除に失敗しても動作には影響しない
      }
    }
  }

  // ---------- 表示 ----------

  var noteText = '';
  function showNote(text) {
    noteText = text;
    render();
  }

  function statusMessage() {
    switch (state.status) {
      case 'running':
        return '計測中です。7分たつと深夜（午前0時）になり、収穫が1回進みます。リザルト画面やロード中は［一時停止］してください。';
      case 'paused':
        return '一時停止中です。ゲームに戻ったら［再開］を押してください。';
      case 'finished':
        return core.isFull(state)
          ? state.count + '回目の7分が終わりました。採集依頼は満杯の目安です。［リセット］で最初から数え直せます。'
          : '7分たちました。深夜になったのを確認して、もう一度夜を指定して休憩したら［スタート］を押してください。';
      default:
        return '夜を指定してキャンプで休憩したら［スタート］を押してください。';
    }
  }

  function render() {
    var rest = core.remaining(state, now());
    var time = core.formatTime(rest);
    els.display.textContent = time;
    els.display.classList.toggle('is-finished', state.status === 'finished');
    renderFab(time);

    els.start.textContent = state.status === 'paused' ? '再開' : 'スタート';
    els.start.disabled = state.status === 'running';
    els.pause.disabled = state.status !== 'running';
    els.reset.disabled = state.status === 'idle' && state.count === 0;

    els.count.textContent = state.count > 0
      ? state.count + '回目の休憩（' + core.FULL_REST_COUNT + '回で満杯）'
      : '';

    els.status.textContent = noteText || statusMessage();
    els.status.classList.toggle('is-note', !!noteText);

    if (state.status === 'running') document.title = '▶ ' + time + ' | ' + baseTitle;
    else if (state.status === 'paused') document.title = '⏸ ' + time + ' | ' + baseTitle;
    else if (state.status === 'finished') document.title = '⏰ 7分たちました | ' + baseTitle;
    else document.title = baseTitle;
  }

  // フロートボタン：未開始はアイコンだけ、計測中・一時停止中・経過後は残り時間を出す
  function renderFab(time) {
    var s = state.status;
    var icon = '⏱';
    var text = '';
    var label = '休憩タイマー';
    if (s === 'running') {
      text = time;
      label = '休憩タイマー 計測中 残り' + time;
    } else if (s === 'paused') {
      icon = '⏸';
      text = time;
      label = '休憩タイマー 一時停止中 残り' + time;
    } else if (s === 'finished') {
      icon = '⏰';
      text = '0:00';
      label = '休憩タイマー 7分たちました';
    }
    els.fabIcon.textContent = icon;
    els.fabText.textContent = text;
    els.fab.classList.toggle('is-active', s !== 'idle');
    els.fab.classList.toggle('is-running', s === 'running');
    els.fab.classList.toggle('is-finished', s === 'finished');
    var open = isWindowOpen();
    els.fab.setAttribute('aria-expanded', open ? 'true' : 'false');
    els.fab.setAttribute('aria-label', label + (open ? '（ウィンドウを最小化）' : '（ウィンドウを開く）'));
  }

  // ---------- ウィンドウの開閉 ----------

  // モーダル（<dialog>）で開く。<dialog> 非対応のブラウザでは open 属性で表示する
  function isWindowOpen() {
    return els.window.hasAttribute('open');
  }

  function openWindow() {
    if (isWindowOpen()) return;
    if (typeof els.window.showModal === 'function') els.window.showModal();
    else els.window.setAttribute('open', '');
    render();
    // 次に押すボタンへフォーカスを移す
    (els.start.disabled ? els.pause : els.start).focus();
  }

  // 閉じた後の表示更新とフォーカス移動は close イベント（onWindowClosed）で行う
  function minimizeWindow() {
    if (!isWindowOpen()) return;
    if (typeof els.window.close === 'function') {
      els.window.close();
    } else {
      els.window.removeAttribute('open');
      onWindowClosed();
    }
  }

  function onWindowClosed() {
    render();
    els.fab.focus();
  }

  function onFabClick() {
    if (isWindowOpen()) minimizeWindow();
    else openWindow();
  }

  // ---------- 計測 ----------

  function stopTimers() {
    if (displayInterval !== null) { window.clearInterval(displayInterval); displayInterval = null; }
    if (finishTimeout !== null) { window.clearTimeout(finishTimeout); finishTimeout = null; }
  }

  // 表示の更新とは別に、終了時刻ちょうどに1回だけ動くタイマーを置く（裏タブでも遅れにくい）
  function scheduleTimers() {
    stopTimers();
    syncWakeLock();
    if (state.status !== 'running') return;
    displayInterval = window.setInterval(check, 250);
    finishTimeout = window.setTimeout(check, Math.max(0, state.endAt - now()) + 20);
  }

  function check() {
    var next = core.tick(state, now());
    if (next !== state) {
      state = next;
      stopTimers();
      syncWakeLock();
      save();
      render();
      if (soundOn) playAlarm();
      showNotification();
      return;
    }
    render();
  }

  function onStart() {
    prepareAudio();
    noteText = '';
    state = core.start(state, now());
    save();
    scheduleTimers();
    render();
  }

  function onPause() {
    noteText = '';
    state = core.pause(state, now());
    save();
    scheduleTimers();
    render();
  }

  function onReset() {
    noteText = '';
    state = core.reset();
    save();
    scheduleTimers();
    render();
  }

  function onSoundTest() {
    prepareAudio();
    playAlarm();
  }

  // ---------- 初期化 ----------

  function init() {
    els.window = document.getElementById('timer-window');
    els.minimize = document.getElementById('timer-minimize');
    els.fab = document.getElementById('timer-fab');
    els.fabIcon = document.getElementById('timer-fab-icon');
    els.fabText = document.getElementById('timer-fab-text');
    els.display = document.getElementById('timer-display');
    els.start = document.getElementById('timer-start');
    els.pause = document.getElementById('timer-pause');
    els.reset = document.getElementById('timer-reset');
    els.count = document.getElementById('timer-count');
    els.status = document.getElementById('timer-status');
    els.sound = document.getElementById('timer-sound');
    els.soundTest = document.getElementById('timer-sound-test');
    els.notify = document.getElementById('timer-notify');
    els.wakeLock = document.getElementById('timer-wakelock');
    els.wakeLockOption = document.getElementById('timer-wakelock-option');
    if (!els.window || !els.fab || !core) return;

    load();
    els.sound.checked = soundOn;
    els.notify.checked = notifyOn;
    // 画面のスリープ防止に対応していないブラウザでは選択肢ごと隠す
    if (els.wakeLock && els.wakeLockOption) {
      els.wakeLock.checked = wakeLockOn;
      els.wakeLockOption.hidden = !wakeLockSupported();
    }

    els.fab.addEventListener('click', onFabClick);
    els.minimize.addEventListener('click', minimizeWindow);
    // Esc はブラウザ標準でダイアログを閉じる。どの方法で閉じても close イベントで後始末する
    els.window.addEventListener('close', onWindowClosed);
    // ウィンドウの外側（透明な背景）をクリックしたら最小化。右下のボタンの位置を押した場合もここで閉じる
    els.window.addEventListener('click', function (ev) {
      if (ev.target === els.window) minimizeWindow();
    });
    els.start.addEventListener('click', onStart);
    els.pause.addEventListener('click', onPause);
    els.reset.addEventListener('click', onReset);
    els.soundTest.addEventListener('click', onSoundTest);
    els.sound.addEventListener('change', function () {
      soundOn = els.sound.checked;
      if (soundOn) prepareAudio();
      save();
    });
    els.notify.addEventListener('change', onNotifyChange);
    if (els.wakeLock) {
      els.wakeLock.addEventListener('change', function () {
        wakeLockOn = els.wakeLock.checked;
        save();
        syncWakeLock();
      });
    }
    // 計測中に再読み込みした場合も、ページを一度でも触れば終了時に音が鳴るよう準備しておく
    function prepareOnFirstInput() {
      if (soundOn) prepareAudio();
      document.removeEventListener('pointerdown', prepareOnFirstInput, true);
      document.removeEventListener('keydown', prepareOnFirstInput, true);
    }
    document.addEventListener('pointerdown', prepareOnFirstInput, true);
    document.addEventListener('keydown', prepareOnFirstInput, true);
    // 裏タブから戻ったときにすぐ表示を合わせ、画面のスリープ防止を取り直す
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && state.status === 'running') check();
      syncWakeLock();
    });

    scheduleTimers();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
