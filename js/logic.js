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

  // ---------- 共有URL ----------
  // 形式: ?i=<フィールド1の品目名>,<フィールド2の品目名>,...&p=<優先の品目名>,...
  //   i … data.shareFields の順に、各フィールドで選んだ品目名（選ばないフィールドは空）。末尾の空は省略
  //       画面の並び（data.fields）を変えても配布済みのリンクが同じ選択を指すよう、共有用の順番は別に固定する
  //   p … 優先アイテムの品目名（任意）
  // 品目名は encodeURIComponent でエンコードし、区切りの「,」はそのまま使う。
  // 並び順ではなく品目名で持つので、データの並びが変わっても同じ選択を復元できる。
  const SHARE_ITEMS_PARAM = 'i';
  const SHARE_PRIORITY_PARAM = 'p';

  // 共有URLでフィールドを並べる順（data.shareFields。無ければ data.fields）
  function shareFieldOrder(data) {
    if (data && Array.isArray(data.shareFields)) { return data.shareFields; }
    return (data && Array.isArray(data.fields)) ? data.fields : [];
  }

  function buildShareQuery(data, selectedKeys, priorityNames) {
    const index = buildItemIndex(data);
    const sel = sanitizeWithIndex(index, selectedKeys, priorityNames);
    const fields = shareFieldOrder(data);
    const nameByField = {};
    sel.selected.forEach(function (key) {
      const entry = index.get(key);
      nameByField[entry.field] = entry.item.name;
    });
    const names = fields.map(function (f) { return nameByField[f] || ''; });
    while (names.length > 0 && names[names.length - 1] === '') { names.pop(); }
    if (names.length === 0) { return ''; }
    let query = SHARE_ITEMS_PARAM + '=' + names.map(encodeURIComponent).join(',');
    if (sel.priority.length > 0) {
      query += '&' + SHARE_PRIORITY_PARAM + '=' + sel.priority.map(encodeURIComponent).join(',');
    }
    return query;
  }

  // location.search などのクエリ文字列から1つのパラメータの生の値を取り出す（無ければ null）
  function rawParam(search, name) {
    const s = String(search || '').replace(/^\?/, '');
    if (s === '') { return null; }
    const parts = s.split('&');
    for (let i = 0; i < parts.length; i++) {
      const eq = parts[i].indexOf('=');
      const key = eq < 0 ? parts[i] : parts[i].slice(0, eq);
      if (key === name) { return eq < 0 ? '' : parts[i].slice(eq + 1); }
    }
    return null;
  }

  function decodeList(raw) {
    if (raw === null || raw === '') { return []; }
    return raw.split(',').map(function (part) {
      try {
        return decodeURIComponent(part.replace(/\+/g, ' '));
      } catch (e) {
        return null; // 壊れたエンコードは読めない品目として扱う
      }
    });
  }

  // 共有URLのクエリを選択状態に戻す。品目の指定（i）が無ければ null。
  // 戻り値: { selected: 品目キー[], priority: 品目名[], unknown: 見つからなかった品目名[] }
  function parseShareQuery(data, search) {
    const rawItems = rawParam(search, SHARE_ITEMS_PARAM);
    if (rawItems === null) { return null; }
    const index = buildItemIndex(data);
    const fields = shareFieldOrder(data);
    const keys = [];
    const unknown = [];
    decodeList(rawItems).forEach(function (name, i) {
      if (name === '') { return; }
      if (name === null || i >= fields.length) {
        unknown.push(name === null ? '（読めない文字）' : name);
        return;
      }
      const key = itemKey(fields[i], name);
      if (index.has(key)) { keys.push(key); } else { unknown.push(name); }
    });
    const priorityNames = decodeList(rawParam(search, SHARE_PRIORITY_PARAM)).filter(function (n) {
      return typeof n === 'string' && n !== '';
    });
    const sel = sanitizeWithIndex(index, keys, priorityNames);
    return { selected: sel.selected, priority: sel.priority, unknown: unknown };
  }

  // フィールド field の環境 env で★が最も高い品目（同点はすべて、data の並び順）。
  // 選択のないフィールドの「おすすめ」に使う。★が分かる品目が無いときは null。
  // 戻り値: { stars, starsText, items: [{ name, image, unconfirmed }] }
  function bestItemsInField(data, field, env) {
    const list = (data && data.items && Array.isArray(data.items[field])) ? data.items[field] : [];
    if (env === null || env === undefined) { return null; }
    let best = 0;
    let items = [];
    list.forEach(function (item) {
      if (!item || !item.stars || !Object.prototype.hasOwnProperty.call(item.stars, env)) { return; }
      const v = starValue(item.stars[env]);
      if (v <= 0 || v < best) { return; }
      if (v > best) { best = v; items = []; }
      items.push({ name: item.name, image: item.image || null, unconfirmed: item.unconfirmed === true });
    });
    if (items.length === 0) { return null; }
    return { stars: best, starsText: formatStars(best), items: items };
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
          items: items,
          // 選択のないフィールドだけ、その環境で★が最も高い品目を添える（★合計・順位には含めない）
          suggestion: items.length === 0 ? bestItemsInField(data, field, env) : null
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
    bestItemsInField: bestItemsInField,
    sanitizeSelection: sanitizeSelection,
    priorityCandidates: priorityCandidates,
    buildShareQuery: buildShareQuery,
    parseShareQuery: parseShareQuery
  };
});
