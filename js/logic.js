/*
 * 採集アイテム検索ツール 判定ロジック（DOM 非依存の純粋関数）
 * ブラウザ: <script src="js/logic.js"> で window.MHWLogic として利用
 * Node:     require('./js/logic.js')
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (root) { root.MHWLogic = api; }
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  const WYVERIA_FIELD = '竜都の跡形';
  const KEY_SEPARATOR = '::';

  function itemKey(field, name) {
    return field + KEY_SEPARATOR + name;
  }

  function parseItemKey(key) {
    const s = String(key);
    const pos = s.indexOf(KEY_SEPARATOR);
    if (pos < 0) { return { field: s, name: '' }; }
    return { field: s.slice(0, pos), name: s.slice(pos + KEY_SEPARATOR.length) };
  }

  function starValue(v) {
    return (typeof v === 'number' && isFinite(v)) ? v : 0;
  }

  function formatStars(v) {
    if (v === null || v === undefined) { return '不明'; }
    if (v === 0.5) { return '★½'; }
    return '★' + v;
  }

  function envLabel(data, field, env) {
    const names = data && data.wyveriaEnvNames;
    if (field === WYVERIA_FIELD && names && Object.prototype.hasOwnProperty.call(names, env) && names[env]) {
      return env + '（' + names[env] + '）';
    }
    return env;
  }

  function getRestPatterns(data) {
    const list = (data && Array.isArray(data.restPatterns)) ? data.restPatterns : [];
    const out = [];
    list.forEach(function (p, index) {
      if (!p || p.restField === WYVERIA_FIELD) { return; }
      out.push(Object.assign({}, p, { index: index }));
    });
    return out;
  }

  // 配列・Set・その他 iterable・null を配列に変換する
  function toArray(keys) {
    if (keys === null || keys === undefined) { return []; }
    if (Array.isArray(keys)) { return keys.slice(); }
    if (typeof keys === 'string') { return [keys]; }
    if (typeof keys[Symbol.iterator] === 'function') { return Array.from(keys); }
    return [];
  }

  // data.items から key -> { field, item, order } の索引を作る（data.fields → items の並び順）
  function buildItemIndex(data) {
    const index = new Map();
    const fields = (data && Array.isArray(data.fields)) ? data.fields : [];
    const items = (data && data.items) || {};
    let order = 0;
    fields.forEach(function (field) {
      const list = Array.isArray(items[field]) ? items[field] : [];
      list.forEach(function (item) {
        if (!item) { return; }
        const key = itemKey(field, item.name);
        if (!index.has(key)) {
          index.set(key, { field: field, item: item, order: order });
          order += 1;
        }
      });
    });
    return index;
  }

  // selected: 品目キー（フィールドごとに1件まで。同じフィールドが複数あれば先に渡されたものを採用）
  // priority: 品目名（重複なし。selected に含まれる品目名のみ有効）
  function sanitizeWithIndex(index, selectedKeys, priorityNames) {
    const selectedSet = new Set();
    const usedFields = new Set();
    toArray(selectedKeys).forEach(function (k) {
      if (!index.has(k)) { return; }
      const field = index.get(k).field;
      if (usedFields.has(field)) { return; }
      usedFields.add(field);
      selectedSet.add(k);
    });
    const byOrder = function (a, b) { return index.get(a).order - index.get(b).order; };
    const selected = Array.from(selectedSet).sort(byOrder);

    // 選択品目の名前（data 順・重複なし）
    const selectedNames = [];
    selected.forEach(function (k) {
      const name = index.get(k).item.name;
      if (selectedNames.indexOf(name) < 0) { selectedNames.push(name); }
    });
    const wanted = new Set(toArray(priorityNames));
    return {
      selected: selected,
      priority: selectedNames.filter(function (n) { return wanted.has(n); })
    };
  }

  // 選択品目から優先候補となる品目名の一覧（重複なし）を返す
  // [{ name, fields: [フィールド名...], unconfirmed }]
  function priorityCandidates(data, selectedKeys) {
    const index = buildItemIndex(data);
    const sel = sanitizeWithIndex(index, selectedKeys, []);
    const out = [];
    const byName = {};
    sel.selected.forEach(function (k) {
      const entry = index.get(k);
      const name = entry.item.name;
      if (!Object.prototype.hasOwnProperty.call(byName, name)) {
        byName[name] = { name: name, fields: [], unconfirmed: false };
        out.push(byName[name]);
      }
      byName[name].fields.push(entry.field);
      if (entry.item.unconfirmed === true) { byName[name].unconfirmed = true; }
    });
    return out;
  }

  function sanitizeSelection(data, selectedKeys, priorityNames) {
    return sanitizeWithIndex(buildItemIndex(data), selectedKeys, priorityNames);
  }

  function evaluatePatterns(data, selectedKeys, priorityNames) {
    const index = buildItemIndex(data);
    const sel = sanitizeWithIndex(index, selectedKeys, priorityNames);
    const prioritySet = new Set(sel.priority);
    const fields = (data && Array.isArray(data.fields)) ? data.fields : [];

    // フィールドごとの選択品目（data.items の並び順）
    const selectedByField = {};
    fields.forEach(function (f) { selectedByField[f] = []; });
    sel.selected.forEach(function (key) {
      const entry = index.get(key);
      selectedByField[entry.field].push({ key: key, item: entry.item });
    });

    const evaluated = getRestPatterns(data).map(function (p) {
      const result = p.result || {};
      let priorityScore = 0;
      let totalScore = 0;
      const fieldResults = fields.map(function (field) {
        const r = Array.isArray(result[field]) ? result[field] : [];
        const env = r[0] !== undefined ? r[0] : null;
        const minutes = r[1] !== undefined ? r[1] : null;
        const items = selectedByField[field].map(function (s) {
          const stars = (s.item.stars && env !== null && Object.prototype.hasOwnProperty.call(s.item.stars, env))
            ? s.item.stars[env]
            : null;
          const isPriority = prioritySet.has(s.item.name);
          const v = starValue(stars);
          totalScore += v;
          if (isPriority) { priorityScore += v; }
          return {
            key: s.key,
            name: s.item.name,
            image: s.item.image || null,
            stars: stars,
            starsText: formatStars(stars),
            unconfirmed: s.item.unconfirmed === true,
            priority: isPriority
          };
        });
        return {
          field: field,
          env: env,
          envLabel: env === null ? '' : envLabel(data, field, env),
          minutes: minutes,
          items: items
        };
      });
      return {
        rank: 0,
        index: p.index,
        restField: p.restField,
        env: p.env,
        restEnvLabel: envLabel(data, p.restField, p.env),
        priorityScore: priorityScore,
        totalScore: totalScore,
        fields: fieldResults
      };
    });

    evaluated.sort(function (a, b) {
      if (b.priorityScore !== a.priorityScore) { return b.priorityScore - a.priorityScore; }
      if (b.totalScore !== a.totalScore) { return b.totalScore - a.totalScore; }
      return a.index - b.index;
    });
    // 同点（優先★合計・全体★合計が同じ）は同じ順位にする（例: 1, 1, 3）
    evaluated.forEach(function (e, i) {
      const prev = evaluated[i - 1];
      e.rank = (prev && prev.priorityScore === e.priorityScore && prev.totalScore === e.totalScore) ? prev.rank : i + 1;
    });
    return evaluated;
  }

  return {
    WYVERIA_FIELD: WYVERIA_FIELD,
    itemKey: itemKey,
    parseItemKey: parseItemKey,
    starValue: starValue,
    formatStars: formatStars,
    envLabel: envLabel,
    getRestPatterns: getRestPatterns,
    evaluatePatterns: evaluatePatterns,
    sanitizeSelection: sanitizeSelection,
    priorityCandidates: priorityCandidates
  };
});
