/*
 * 採集アイテム検索ツール 画面処理
 * 依存: window.MHW_DATA（data/data.js）, window.MHWLogic（js/logic.js）
 * 判定ロジックは MHWLogic に任せ、ここでは画面の描画と操作だけを扱う。
 * データ由来の文字列は textContent / createElement で挿入する（innerHTML は使わない）。
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'mhwilds-gathering-tool:v2';

  var data = null;
  var logic = null;

  // 選択状態
  // selected: 品目キー（MHWLogic.itemKey(field, name) 形式、フィールドごとに1件まで）
  // priority: 優先アイテムの品目名（重複なし）
  var selected = [];
  var priority = [];
  // 実行済みかどうか（実行後に選択が変わったら再実行を案内する）
  var hasRun = false;

  var els = {};

  // ---------- 小さなユーティリティ ----------

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function contains(arr, value) {
    return arr.indexOf(value) !== -1;
  }

  function sameList(a, b) {
    if (a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return false;
    }
    return true;
  }

  // チェック状態の強調用クラス（:has() 非対応ブラウザ向けに JS で付け外しする）
  function setCheckedClass(input) {
    var label = input.parentNode;
    if (!label || !label.classList) return;
    if (input.checked) {
      label.classList.add('is-checked');
    } else {
      label.classList.remove('is-checked');
    }
  }

  // data-key が一致する input を探す（キーに記号が入っても安全なように属性値を直接比較する）
  function findInputByKey(root, selector, key) {
    var inputs = root.querySelectorAll(selector);
    for (var i = 0; i < inputs.length; i++) {
      if (inputs[i].getAttribute('data-key') === key) return inputs[i];
    }
    return null;
  }

  function formatScore(v) {
    var n = Number(v) || 0;
    return String(Math.round(n * 100) / 100);
  }

  // データの並び順（フィールド順→品目順）でキーを並べ直す
  function sortByDataOrder(keys) {
    var order = [];
    data.fields.forEach(function (field) {
      (data.items[field] || []).forEach(function (item) {
        var key = logic.itemKey(field, item.name);
        if (contains(keys, key)) order.push(key);
      });
    });
    return order;
  }

  function showError(message) {
    if (!els.error) els.error = document.getElementById('app-error');
    if (!els.error) return;
    els.error.textContent = message;
    els.error.hidden = false;
  }

  // ---------- localStorage ----------

  function saveState() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        selected: selected,
        priority: priority
      }));
    } catch (e) {
      // localStorage が使えない環境（file:// の一部ブラウザ等）では保存しない
    }
  }

  function loadState() {
    var raw = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return;
    }
    if (!raw) return;
    try {
      var saved = JSON.parse(raw);
      var sel = saved && Array.isArray(saved.selected) ? saved.selected : [];
      var pri = saved && Array.isArray(saved.priority) ? saved.priority : [];
      var clean = logic.sanitizeSelection(data, sel, pri);
      selected = sortByDataOrder(clean.selected || []);
      priority = clean.priority || [];
    } catch (e) {
      selected = [];
      priority = [];
    }
  }

  // ---------- 採集アイテム選択 ----------

  // 採集アイテム選択のフィールド名の文字色・枠線色
  var FIELD_COLORS = {
    '隔ての砂原': '#8B7C4B',
    '緋の森': '#718D54',
    '油涌き谷': '#9A6559',
    '氷霧の断崖': '#6F7D81',
    '竜都の跡形': '#926481'
  };

  // 環境名の代わりに表示するアイコン
  var ENV_ICONS = {
    '豊穣期': 'images/env-plenty.png',
    '荒廃期': 'images/env-fallow.png',
    '異常気象': 'images/env-inclemency.png'
  };

  function buildEnvMark(env, label) {
    var src = ENV_ICONS[env];
    if (!src) return el('span', 'star-env', label);
    var img = document.createElement('img');
    img.className = 'env-icon';
    img.src = src;
    img.alt = label;
    img.width = 18;
    img.height = 18;
    return img;
  }

  // アイテム画像。画像が無い品目は同じ幅の空欄にして名前の位置をそろえる
  function buildItemImage(item) {
    if (!item.image) return el('span', 'item-img item-img-none');
    var img = document.createElement('img');
    img.className = 'item-img';
    img.src = item.image;
    img.alt = '';
    img.width = 32;
    img.height = 32;
    img.loading = 'lazy';
    return img;
  }

  function buildStarsLine(field, item) {
    var line = el('div', 'item-stars');
    data.environments.forEach(function (env) {
      var label = logic.envLabel(data, field, env);
      var value = item.stars ? item.stars[env] : null;
      var chip = el('span', 'star-chip');
      chip.appendChild(buildEnvMark(env, label));
      chip.appendChild(el('span', 'star-val' + (value === null || value === undefined ? ' is-unknown' : ''), logic.formatStars(value === undefined ? null : value)));
      chip.title = label + '：' + logic.formatStars(value === undefined ? null : value);
      line.appendChild(chip);
    });
    return line;
  }

  function renderItemSelect() {
    var root = els.itemSelect;
    clear(root);
    data.fields.forEach(function (field, fieldIndex) {
      var block = el('fieldset', 'field-block');
      var npc = data.npcs && data.npcs[field];
      var legend = el('legend', 'field-title', npc ? field + '(' + npc + ')' : field);
      if (FIELD_COLORS[field]) {
        // 色は CSS 変数で渡し、文字色・枠線色は CSS 側で決める（ダークモードでは明るくする）
        block.style.setProperty('--field-color', FIELD_COLORS[field]);
      }
      block.appendChild(legend);

      var list = el('ul', 'item-list');
      (data.items[field] || []).forEach(function (item) {
        var key = logic.itemKey(field, item.name);
        var li = el('li', 'item-row');
        var label = el('label', 'item-label');
        var input = document.createElement('input');
        // フィールドごとに1品目だけ選べる。選択中の項目をもう一度クリックすると解除する
        input.type = 'radio';
        input.name = 'field-' + fieldIndex;
        input.className = 'item-check';
        input.value = key;
        input.setAttribute('data-key', key);
        input.checked = contains(selected, key);
        input.addEventListener('click', onItemClick);

        var body = el('span', 'item-body');
        var nameLine = el('span', 'item-name-line');
        nameLine.appendChild(el('span', 'item-name', item.name));
        if (item.unconfirmed) nameLine.appendChild(el('span', 'badge badge-warn', '要確認'));
        body.appendChild(nameLine);
        body.appendChild(buildStarsLine(field, item));

        label.appendChild(input);
        label.appendChild(buildItemImage(item));
        label.appendChild(body);
        setCheckedClass(input);
        li.appendChild(label);
        list.appendChild(li);
      });
      block.appendChild(list);
      root.appendChild(block);
    });
  }

  function syncItemChecks() {
    var inputs = els.itemSelect.querySelectorAll('input.item-check');
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].checked = contains(selected, inputs[i].getAttribute('data-key'));
      setCheckedClass(inputs[i]);
    }
  }

  function fieldKeys(field) {
    return (data.items[field] || []).map(function (item) { return logic.itemKey(field, item.name); });
  }

  // ラジオボタンのクリック（矢印キーでの移動も click になる）。
  // 既に選択中の項目なら、そのフィールドの選択を解除する。
  // そうでなければ、同じフィールドの前の選択を置き換える。
  function onItemClick(ev) {
    var key = ev.target.getAttribute('data-key');
    var field = logic.parseItemKey(key).field;
    var keys = fieldKeys(field);
    var next = selected.filter(function (k) { return !contains(keys, k); });
    if (!contains(selected, key)) next.push(key);
    applySelection(next, priority);
  }

  // ---------- ② 優先アイテム ----------

  // ② のリストを作り直す。作り直す前に ② の input にフォーカスがあれば、
  // 作り直した後に同じキーの input へフォーカスを戻す。
  function renderPriority() {
    var root = els.prioritySelect;
    var focusKey = null;
    var active = document.activeElement;
    if (active && active !== root && root.contains(active) &&
        active.classList && active.classList.contains('priority-check')) {
      focusKey = active.getAttribute('data-key');
    }

    buildPriorityList(root);

    if (focusKey !== null) {
      var target = findInputByKey(root, 'input.priority-check', focusKey);
      if (target && typeof target.focus === 'function') target.focus();
    }
  }

  function buildPriorityList(root) {
    clear(root);
    if (selected.length === 0) {
      root.appendChild(el('p', 'placeholder', '採集アイテムを選ぶとここに表示されます。'));
      return;
    }
    root.appendChild(el('p', 'note', '特に欲しいアイテムにチェックを入れると、その★合計を優先して並べます。選ばなくても実行できます。'));
    var list = el('ul', 'priority-items');
    // 品目名で重複なし（同じ品目を複数フィールドで選んでいれば1つにまとめる）
    logic.priorityCandidates(data, selected).forEach(function (c) {
      var li = el('li', 'priority-row');
      var label = el('label', 'priority-label');
      var input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'priority-check';
      input.value = c.name;
      input.setAttribute('data-key', c.name);
      input.checked = contains(priority, c.name);
      input.addEventListener('change', onPriorityChange);
      label.appendChild(input);
      label.appendChild(el('span', 'priority-name', c.name));
      label.appendChild(el('span', 'priority-fields', c.fields.join('・')));
      if (c.unconfirmed) label.appendChild(el('span', 'badge badge-warn', '要確認'));
      setCheckedClass(input);
      li.appendChild(label);
      list.appendChild(li);
    });
    root.appendChild(list);
  }

  // ② を作り直さずに checked と強調クラスだけを合わせる
  function syncPriorityChecks() {
    var inputs = els.prioritySelect.querySelectorAll('input.priority-check');
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].checked = contains(priority, inputs[i].getAttribute('data-key'));
      setCheckedClass(inputs[i]);
    }
  }

  function onPriorityChange(ev) {
    var key = ev.target.getAttribute('data-key');
    var next = priority.filter(function (k) { return k !== key; });
    if (ev.target.checked) next.push(key);
    // 優先の変更だけなので ② は作り直さない（フォーカスを保つため）
    var clean = logic.sanitizeSelection(data, selected, next);
    priority = clean.priority || [];
    syncPriorityChecks();
    saveState();
    if (hasRun) markStale();
  }

  // ---------- 選択状態の更新 ----------

  function applySelection(nextSelected, nextPriority) {
    var clean = logic.sanitizeSelection(data, nextSelected, nextPriority);
    var prevSelected = selected;
    selected = sortByDataOrder(clean.selected || []);
    priority = clean.priority || [];
    syncItemChecks();
    if (sameList(prevSelected, selected)) {
      // 候補が変わらないときは作り直さない
      syncPriorityChecks();
    } else {
      renderPriority();
    }
    saveState();
    if (hasRun) markStale();
  }

  function clearAll() {
    applySelection([], []);
  }

  // ---------- ④ 結果 ----------

  function setStatus(message, kind) {
    clear(els.resultStatus);
    addStatus(message, kind);
  }

  // 今のメッセージを消さずに、もう1つメッセージを足す
  function addStatus(message, kind) {
    if (!message) return;
    var p = el('p', 'status-msg' + (kind ? ' status-' + kind : ''));
    if (kind === 'warn') {
      // 注意文の前に警告マーク（装飾なので読み上げ対象外）
      var icon = el('span', 'status-icon', '⚠️');
      icon.setAttribute('aria-hidden', 'true');
      p.appendChild(icon);
    }
    p.appendChild(document.createTextNode(message));
    els.resultStatus.appendChild(p);
  }

  function markStale() {
    // 自動再計算はしない。古い結果は薄く表示し、再実行を案内する。
    // 共有ボタンは結果と選択が一致しているときだけ出す
    setShareVisible(false);
    els.results.classList.add('is-stale');
    setStatus('選択が変更されました。再度［実行］してください。', 'warn');
  }

  // 選択のないフィールドに添える「おすすめ」（その環境で★が最も高い品目。★合計には入らない）
  function buildSuggestion(suggestion) {
    var box = el('div', 'suggestion');
    var label = el('span', 'suggestion-label');
    label.appendChild(el('span', null, 'おすすめ'));
    label.appendChild(el('span', 'suggestion-stars', suggestion.starsText));
    box.appendChild(label);
    var ul = el('ul', 'suggestion-items');
    suggestion.items.forEach(function (it) {
      var li = el('li', 'suggestion-item');
      if (it.image) {
        var icon = buildItemImage({ image: it.image });
        icon.classList.add('suggestion-item-img');
        icon.width = 20;
        icon.height = 20;
        li.appendChild(icon);
      }
      li.appendChild(el('span', null, it.name));
      if (it.unconfirmed) li.appendChild(el('span', 'badge badge-warn', '要確認'));
      ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }

  function buildItemsCell(items, suggestion) {
    var td = el('td', 'col-items');
    td.setAttribute('data-label', '選択したアイテム');
    if (!items || items.length === 0) {
      if (suggestion && suggestion.items && suggestion.items.length > 0) {
        td.appendChild(buildSuggestion(suggestion));
      } else {
        td.appendChild(el('span', 'empty', '—'));
      }
      return td;
    }
    var ul = el('ul', 'result-items');
    items.forEach(function (it) {
      var li = el('li', 'result-item' + (it.priority ? ' is-priority' : ''));
      if (it.priority) li.appendChild(el('span', 'badge badge-priority', '優先'));
      if (it.image) {
        var icon = buildItemImage({ image: it.image });
        icon.classList.add('result-item-img');
        icon.width = 22;
        icon.height = 22;
        li.appendChild(icon);
      }
      li.appendChild(el('span', 'result-item-name', it.name));
      var starsText = it.starsText !== undefined ? it.starsText : logic.formatStars(it.stars);
      li.appendChild(el('span', 'result-item-stars' + (it.stars === null || it.stars === undefined ? ' is-unknown' : ''), starsText));
      if (it.unconfirmed) li.appendChild(el('span', 'badge badge-warn', '要確認'));
      ul.appendChild(li);
    });
    td.appendChild(ul);
    return td;
  }

  function sameScores(a, b) {
    return !!a && !!b && a.priorityScore === b.priorityScore && a.totalScore === b.totalScore;
  }

  // opts.showTop: 上位3位を強調するか / opts.showPriority: 優先★合計を表示するか
  function buildResultCard(r, opts) {
    opts = opts || {};
    var isTop = opts.showTop && r.rank <= 3;
    var card = el('article', 'result-card' + (isTop ? ' is-top rank-' + r.rank : ''));

    var head = el('div', 'result-head');
    var title = el('h3', 'result-title');
    title.appendChild(el('span', 'rank', r.rank + '位'));
    title.appendChild(el('span', 'result-text', '：' + r.restField + '・' + r.restEnvLabel + '・夜で休憩'));
    head.appendChild(title);

    var scores = el('div', 'scores');
    if (opts.showPriority) {
      scores.appendChild(el('span', 'score score-priority', '優先★合計 ' + formatScore(r.priorityScore)));
    }
    scores.appendChild(el('span', 'score score-total', '全体★合計 ' + formatScore(r.totalScore)));
    head.appendChild(scores);
    card.appendChild(head);

    var wrap = el('div', 'table-wrap');
    var table = el('table', 'result-table');
    var thead = el('thead');
    var hr = el('tr');
    ['フィールド', '環境', '選択したアイテム'].forEach(function (h) {
      var th = el('th', null, h);
      th.scope = 'col';
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var tbody = el('tbody');
    (r.fields || []).forEach(function (f) {
      var tr = el('tr', f.field === r.restField ? 'is-rest-field' : null);
      var tdField = el('td', 'col-field');
      tdField.setAttribute('data-label', 'フィールド');
      tdField.appendChild(el('span', null, f.field));
      if (f.field === r.restField) tdField.appendChild(el('span', 'badge badge-rest', '休憩'));
      tr.appendChild(tdField);

      var tdEnv = el('td', 'col-env');
      tdEnv.setAttribute('data-label', '環境');
      var envWrap = el('span', 'env-with-icon');
      if (ENV_ICONS[f.env]) {
        var envImg = buildEnvMark(f.env, '');
        envImg.alt = '';
        envWrap.appendChild(envImg);
      }
      envWrap.appendChild(el('span', null, f.envLabel));
      tdEnv.appendChild(envWrap);
      tr.appendChild(tdEnv);

      tr.appendChild(buildItemsCell(f.items, f.suggestion));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    wrap.appendChild(table);
    card.appendChild(wrap);
    return card;
  }

  // 最初から表示する順位（これより下は折り畳む）
  var VISIBLE_RANK = 3;

  // 折り畳んだ結果を開くボタン。開いたらボタンは消し、開いた先頭のカードへフォーカスを移す
  function buildShowAllButton(more) {
    var count = more.children.length;
    var wrap = el('div', 'results-more-wrap');
    var button = el('button', 'btn btn-secondary results-more-button', 'すべて表示（残り' + count + '件）');
    button.type = 'button';
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'results-more');
    button.addEventListener('click', function () {
      more.hidden = false;
      wrap.parentNode.removeChild(wrap);
      var first = more.firstElementChild;
      if (first) {
        first.setAttribute('tabindex', '-1');
        try {
          first.focus({ preventScroll: true });
        } catch (e) {
          first.focus();
        }
      }
    });
    wrap.appendChild(button);
    return wrap;
  }

  function run() {
    // 結果を描画できたときだけ hasRun を立てる（未選択・エラー時は古い結果も消す）
    hasRun = false;
    setShareVisible(false);
    els.results.classList.remove('is-stale');
    clear(els.results);

    if (selected.length === 0) {
      setStatus('採集したいアイテムを選んでください。', 'warn');
      scrollToResults();
      return;
    }

    var results;
    try {
      results = logic.evaluatePatterns(data, selected, priority);
    } catch (e) {
      setStatus('判定中にエラーが発生しました：' + (e && e.message ? e.message : e), 'error');
      return;
    }

    // 全件同点（全件0点を含む）かどうか
    var allTied = results.length > 1;
    for (var i = 1; i < results.length && allTied; i++) {
      if (!sameScores(results[0], results[i])) allTied = false;
    }
    var allZero = allTied && results.length > 0 &&
      results[0].totalScore === 0 && results[0].priorityScore === 0;

    var msg;
    var kind = 'info';
    if (allZero) {
      msg = '選んだ品目の★がすべて不明のため、差がつきません。休憩パターン全' + results.length + '通りをデータ順に表示しています。';
      kind = 'warn';
    } else if (allTied) {
      msg = '全パターン同点です（データ順に表示）。';
    } else {
      msg = '休憩パターン全' + results.length + '通りを、おすすめ順に表示しています。';
      if (priority.length === 0) {
        msg += '優先アイテムが未選択のため、全体★合計の大きい順に並べています。';
      }
    }
    setStatus(msg, kind);

    var showPriority = priority.length > 0;
    // 上位3位（同点で4件以上になるときはそのすべて）だけ表示し、残りは「すべて表示」で開く
    var more = null;
    results.forEach(function (r) {
      var card = buildResultCard(r, {
        showTop: !allTied,
        showPriority: showPriority
      });
      if (r.rank <= VISIBLE_RANK) {
        els.results.appendChild(card);
        return;
      }
      if (!more) {
        more = el('div', 'results-more');
        more.id = 'results-more';
        more.hidden = true;
      }
      more.appendChild(card);
    });
    if (more) {
      els.results.appendChild(more);
      els.results.appendChild(buildShowAllButton(more));
    }
    hasRun = true;
    setShareVisible(true);
    scrollToResults();
  }

  // ---------- 共有リンク ----------

  var shareTipTimer = null;

  function setShareVisible(visible) {
    if (!els.shareButton) return;
    els.shareButton.hidden = !visible;
    if (!visible) hideShareTip();
  }

  // 今のページのURL（クエリ・ハッシュなし）。file:// でも使えるよう href から切り出す
  function pageBaseUrl() {
    return window.location.href.split(/[?#]/)[0];
  }

  function shareUrl() {
    var query = logic.buildShareQuery(data, selected, priority);
    return pageBaseUrl() + (query ? '?' + query : '');
  }

  // クリップボードへコピー。Clipboard API が使えない環境（http や file://）では古い方法で試す
  function copyText(text, done) {
    function fallback() {
      var ok = false;
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      document.body.removeChild(ta);
      done(ok);
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
    } else {
      fallback();
    }
  }

  function showShareTip(message, isError) {
    if (!els.shareTip) return;
    if (shareTipTimer !== null) window.clearTimeout(shareTipTimer);
    els.shareTip.textContent = message;
    els.shareTip.classList.toggle('is-error', !!isError);
    els.shareTip.hidden = false;
    // 次の描画でクラスを付けてふわっと出す
    window.setTimeout(function () { els.shareTip.classList.add('is-visible'); }, 0);
    shareTipTimer = window.setTimeout(hideShareTip, 2500);
  }

  function hideShareTip() {
    if (!els.shareTip) return;
    if (shareTipTimer !== null) {
      window.clearTimeout(shareTipTimer);
      shareTipTimer = null;
    }
    els.shareTip.classList.remove('is-visible');
    els.shareTip.hidden = true;
  }

  function onShareClick() {
    var url = shareUrl();
    copyText(url, function (ok) {
      if (ok) {
        showShareTip('リンクをコピーしました', false);
      } else {
        showShareTip('コピーできませんでした', true);
        // 自動でコピーできないときは手でコピーしてもらう
        window.prompt('このリンクをコピーしてください', url);
      }
    });
  }

  // 共有リンク（?i=...）で開かれたら、その選択を使う。
  // 読み込んだらURLからクエリを消す（あとで選択を変えて再読み込みしたとき、共有時の選択に戻らないように）
  function readSharedSelection() {
    var shared = null;
    try {
      shared = logic.parseShareQuery(data, window.location.search);
    } catch (e) {
      shared = null;
    }
    if (!shared) return null;
    selected = sortByDataOrder(shared.selected || []);
    priority = shared.priority || [];
    saveState();
    try {
      window.history.replaceState(null, '', pageBaseUrl() + window.location.hash);
    } catch (e) {
      // URLを書き換えられない環境ではそのままにする
    }
    return shared;
  }

  function reportSharedSelection(shared) {
    if (selected.length === 0) {
      setStatus('共有リンクのアイテムが見つかりませんでした。アイテムを選んで［実行］してください。', 'warn');
    } else {
      run();
    }
    if (shared.unknown && shared.unknown.length > 0) {
      addStatus('共有リンクのうち、見つからなかったアイテムがあります：' + shared.unknown.join('、'), 'warn');
    }
  }

  function scrollToResults() {
    var section = document.getElementById('result-section');
    if (section && typeof section.scrollIntoView === 'function') {
      try {
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (e) {
        section.scrollIntoView();
      }
    }
  }

  // ---------- 一番上に戻る ----------

  // ［実行］で結果欄までスクロールしたときの位置（結果欄の上端）以降で表示し、それより上では隠す
  function setupBackToTop() {
    var button = document.getElementById('back-to-top');
    var section = document.getElementById('result-section');
    if (!button || !section) return;

    function update() {
      var scrollY = window.pageYOffset || document.documentElement.scrollTop || 0;
      var threshold = section.getBoundingClientRect().top + scrollY;
      // スクロール位置の端数で表示がちらつかないよう 1px の余裕を持たせる
      button.classList.toggle('is-visible', scrollY >= threshold - 1);
    }
    // 位置の取得とクラスの付け外しだけなので、スクロールのたびに直接判定する
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    button.addEventListener('click', function () {
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try {
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      } catch (e) {
        window.scrollTo(0, 0);
      }
    });
    update();
  }

  // ---------- ヘルプ ----------

  // ヘルプボタンで使い方のダイアログを開く。<dialog> 非対応のブラウザでは open 属性で表示する
  function setupHelp() {
    var button = document.getElementById('help-button');
    var dialog = document.getElementById('help-dialog');
    var closeButton = document.getElementById('help-close-button');
    if (!button || !dialog) return;

    function open() {
      if (typeof dialog.showModal === 'function') {
        if (!dialog.open) dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    function close() {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      button.focus();
    }

    // タブ切り替え（左右キーでも移動できる）
    var tabs = Array.prototype.slice.call(dialog.querySelectorAll('[role="tab"]'));
    function selectTab(tab, focus) {
      tabs.forEach(function (t) {
        var selected = t === tab;
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.tabIndex = selected ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel) panel.hidden = !selected;
      });
      // 切り替えたタブは先頭から表示する
      dialog.scrollTop = 0;
      if (focus) tab.focus();
    }
    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { selectTab(tab, false); });
      tab.addEventListener('keydown', function (ev) {
        var next = null;
        if (ev.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
        else if (ev.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (ev.key === 'Home') next = tabs[0];
        else if (ev.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          ev.preventDefault();
          selectTab(next, true);
        }
      });
    });

    button.addEventListener('click', open);
    if (closeButton) closeButton.addEventListener('click', close);
    // ダイアログの外側（背景）をクリックしたら閉じる
    dialog.addEventListener('click', function (ev) {
      if (ev.target === dialog) close();
    });
  }

  // ---------- 初期化 ----------

  function init() {
    setupHelp();
    setupBackToTop();

    els.error = document.getElementById('app-error');
    els.itemSelect = document.getElementById('item-select');
    els.prioritySelect = document.getElementById('priority-select');
    els.runButton = document.getElementById('run-button');
    els.clearAllButton = document.getElementById('clear-all-button');
    els.resultStatus = document.getElementById('result-status');
    els.results = document.getElementById('results');
    els.shareButton = document.getElementById('share-button');
    els.shareTip = document.getElementById('share-tip');

    data = window.MHW_DATA;
    logic = window.MHWLogic;

    var missing = [];
    if (!data || !data.fields || !data.items) missing.push('データ（data/data.js）');
    if (!logic || typeof logic.evaluatePatterns !== 'function') missing.push('判定ロジック（js/logic.js）');
    if (missing.length > 0) {
      showError(missing.join('と') + 'の読み込みに失敗しました。ファイルが揃っているか確認して、ページを再読み込みしてください。');
      if (els.runButton) els.runButton.disabled = true;
      return;
    }

    try {
      loadState();
      var shared = readSharedSelection();
      renderItemSelect();
      renderPriority();
      setStatus('［実行］を押すと、ここに結果が表示されます。', 'info');
      els.runButton.addEventListener('click', run);
      if (els.clearAllButton) els.clearAllButton.addEventListener('click', clearAll);
      if (els.shareButton) els.shareButton.addEventListener('click', onShareClick);
      // 共有リンクで開いたときは、そのまま実行して結果を見せる
      if (shared) reportSharedSelection(shared);
    } catch (e) {
      showError('画面の初期化中にエラーが発生しました：' + (e && e.message ? e.message : e));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
