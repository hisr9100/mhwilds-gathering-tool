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

  function sanitizeWithIndex(index, selectedKeys, priorityKeys) {
    const selectedSet = new Set();
    toArray(selectedKeys).forEach(function (k) {
      if (index.has(k)) { selectedSet.add(k); }
    });
    const prioritySet = new Set();
    toArray(priorityKeys).forEach(function (k) {
      if (selectedSet.has(k)) { prioritySet.add(k); }
    });
    const byOrder = function (a, b) { return index.get(a).order - index.get(b).order; };
    return {
      selected: Array.from(selectedSet).sort(byOrder),
      priority: Array.from(prioritySet).sort(byOrder)
    };
  }

  function sanitizeSelection(data, selectedKeys, priorityKeys) {
    return sanitizeWithIndex(buildItemIndex(data), selectedKeys, priorityKeys);
  }

  function evaluatePatterns(data, selectedKeys, priorityKeys) {
    const index = buildItemIndex(data);
    const sel = sanitizeWithIndex(index, selectedKeys, priorityKeys);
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
          const isPriority = prioritySet.has(s.key);
          const v = starValue(stars);
          totalScore += v;
          if (isPriority) { priorityScore += v; }
          return {
            key: s.key,
            name: s.item.name,
            en: s.item.en,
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
    evaluated.forEach(function (e, i) { e.rank = i + 1; });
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
    sanitizeSelection: sanitizeSelection
  };
});
