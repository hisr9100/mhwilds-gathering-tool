/*
 * 採集アイテム検索ツール ロジックのテスト（依存なし）
 * Node:     node tests/logic.test.js
 * ブラウザ: tests/test.html を開く（window.MHW_DATA / window.MHWLogic を使用）
 */
(function () {
  'use strict';

  var isNode = (typeof module !== 'undefined' && module.exports && typeof require === 'function');
  var DATA, L;
  if (isNode) {
    DATA = require('../data/data.js');
    L = require('../js/logic.js');
  } else {
    DATA = window.MHW_DATA;
    L = window.MHWLogic;
  }

  var tests = [];
  function test(name, fn) { tests.push({ name: name, fn: fn }); }

  function eq(actual, expected, msg) {
    var a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) {
      throw new Error((msg ? msg + ': ' : '') + 'expected ' + e + ' but got ' + a);
    }
  }
  function ok(cond, msg) { if (!cond) { throw new Error(msg || 'assertion failed'); } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function indexes(list) { return list.map(function (r) { return r.index; }); }
  // 結果のパターン p から、フィールド名で1フィールド分の結果を取り出す（並び順に依存しない）
  function F(p, field) {
    var found = p.fields.filter(function (f) { return f.field === field; });
    if (found.length !== 1) { throw new Error(field + ' の結果がない'); }
    return found[0];
  }

  var SUNA = '隔ての砂原', AKA = '緋の森', ABURA = '油涌き谷', HYO = '氷霧の断崖', RYU = '竜都の跡形';
  var HOU = '豊穣期', KOU = '荒廃期', IJO = '異常気象';
  var K = L.itemKey;

  // ---------- データ整合 ----------
  test('data: fields は5件', function () {
    eq(DATA.fields, [RYU, SUNA, HYO, AKA, ABURA]);
  });
  test('data: shareFields（共有URLの並び）は変えない。fields と同じフィールドの集合', function () {
    eq(DATA.shareFields, [SUNA, AKA, ABURA, HYO, RYU]);
    eq(DATA.shareFields.slice().sort(), DATA.fields.slice().sort());
  });
  test('data: restPatterns は12件で、各 result に5フィールドある', function () {
    eq(DATA.restPatterns.length, 12);
    DATA.restPatterns.forEach(function (p, i) {
      DATA.fields.forEach(function (f) {
        ok(Array.isArray(p.result[f]) && p.result[f].length === 2, 'pattern ' + i + ' に ' + f + ' がない');
        ok(DATA.environments.indexOf(p.result[f][0]) >= 0, 'pattern ' + i + ' ' + f + ' の環境が不正');
        ok(typeof p.result[f][1] === 'number', 'pattern ' + i + ' ' + f + ' の分が数値でない');
      });
    });
  });
  test('data: 竜都の跡形での休憩パターンは含まれない', function () {
    DATA.restPatterns.forEach(function (p) { ok(p.restField !== RYU); });
  });
  test('data: wyveriaEnvNames', function () {
    eq(DATA.wyveriaEnvNames, { '豊穣期': '竜の静寂', '荒廃期': '竜のまどろみ', '異常気象': '竜の目覚め' });
  });

  test('data: npcs (各フィールドの採集人)', function () {
    eq(DATA.npcs, { '隔ての砂原': 'ムタバ', '緋の森': 'モモムックリ', '油涌き谷': 'サバル', '氷霧の断崖': 'アパル', '竜都の跡形': 'ライシャ' });
  });

  // ---------- 基本関数 ----------
  test('WYVERIA_FIELD', function () { eq(L.WYVERIA_FIELD, RYU); });
  test('itemKey', function () { eq(K(SUNA, '薬草'), '隔ての砂原::薬草'); });
  test('parseItemKey: 通常', function () { eq(L.parseItemKey('隔ての砂原::薬草'), { field: SUNA, name: '薬草' }); });
  test('parseItemKey: 最初の :: で分割', function () { eq(L.parseItemKey('a::b::c'), { field: 'a', name: 'b::c' }); });
  test('parseItemKey: itemKey との往復', function () {
    DATA.fields.forEach(function (f) {
      DATA.items[f].forEach(function (it) { eq(L.parseItemKey(K(f, it.name)), { field: f, name: it.name }); });
    });
  });
  test('starValue', function () {
    eq(L.starValue(3), 3); eq(L.starValue(0.5), 0.5); eq(L.starValue(0), 0);
    eq(L.starValue(null), 0); eq(L.starValue(undefined), 0);
    eq(L.starValue('3'), 0); eq(L.starValue(NaN), 0); eq(L.starValue({}), 0);
  });
  test('formatStars', function () {
    eq(L.formatStars(0.5), '★½'); eq(L.formatStars(1), '★1'); eq(L.formatStars(2), '★2'); eq(L.formatStars(3), '★3');
    eq(L.formatStars(null), '不明'); eq(L.formatStars(undefined), '不明');
  });
  test('envLabel: 竜都の跡形は別名つき（全角括弧）', function () {
    eq(L.envLabel(DATA, RYU, HOU), '豊穣期（竜の静寂）');
    eq(L.envLabel(DATA, RYU, KOU), '荒廃期（竜のまどろみ）');
    eq(L.envLabel(DATA, RYU, IJO), '異常気象（竜の目覚め）');
  });
  test('envLabel: 竜都以外は env のまま', function () {
    [SUNA, AKA, ABURA, HYO].forEach(function (f) {
      DATA.environments.forEach(function (e) { eq(L.envLabel(DATA, f, e), e); });
    });
  });

  // ---------- getRestPatterns ----------
  test('getRestPatterns: 12件・index が元の位置', function () {
    var r = L.getRestPatterns(DATA);
    eq(r.length, 12);
    eq(indexes(r), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    r.forEach(function (p, i) { eq(p.restField, DATA.restPatterns[i].restField); eq(p.env, DATA.restPatterns[i].env); });
  });
  test('getRestPatterns: 元データを破壊せずコピーを返す', function () {
    var before = JSON.stringify(DATA);
    var r = L.getRestPatterns(DATA);
    ok(r[0] !== DATA.restPatterns[0], 'コピーでない');
    ok(!('index' in DATA.restPatterns[0]), '元に index が付いた');
    eq(JSON.stringify(DATA), before);
  });
  test('getRestPatterns: 竜都休憩を追加しても除外され元 index を保つ', function () {
    var d = clone(DATA);
    d.restPatterns.unshift({ restField: RYU, env: HOU, result: clone(DATA.restPatterns[0].result) });
    d.restPatterns.push({ restField: RYU, env: KOU, result: clone(DATA.restPatterns[0].result) });
    var r = L.getRestPatterns(d);
    eq(r.length, 12);
    eq(indexes(r), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    r.forEach(function (p) { ok(p.restField !== RYU); });
  });

  // ---------- evaluatePatterns: 12通り ----------
  test('evaluate: 12通り（restField+env の組が12種類）', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], []);
    eq(r.length, 12);
    var set = {};
    r.forEach(function (p) { set[p.restField + '/' + p.env] = true; });
    eq(Object.keys(set).length, 12);
    [SUNA, AKA, ABURA, HYO].forEach(function (f) {
      DATA.environments.forEach(function (e) { ok(set[f + '/' + e], f + '/' + e + ' がない'); });
    });
  });
  test('evaluate: 竜都休憩パターンを追加しても結果に含まれず12件', function () {
    var d = clone(DATA);
    d.restPatterns.push({ restField: RYU, env: HOU, result: clone(DATA.restPatterns[0].result) });
    d.restPatterns.push({ restField: RYU, env: KOU, result: clone(DATA.restPatterns[1].result) });
    d.restPatterns.push({ restField: RYU, env: IJO, result: clone(DATA.restPatterns[2].result) });
    var r = L.evaluatePatterns(d, [K(SUNA, '薬草')], ['薬草']);
    eq(r.length, 12);
    r.forEach(function (p) { ok(p.restField !== RYU, '竜都休憩が含まれた'); ok(p.index < 12); });
  });

  // ---------- 並び順（手計算） ----------
  // 砂原::薬草 = 豊3/荒2/異1, 緋の森::ハチミツ = 3/3/3, 油涌き谷::ハチミツ = 豊1/荒2/異0.5
  // 各 restPattern(index) の環境: 砂原 = [豊,荒,異,荒,異,荒,豊,荒,豊,荒,豊,荒]
  //                             油涌き谷 = [荒,豊,荒,荒,荒,豊,豊,荒,異,荒,異,荒]
  test('並び順A: 優先=砂原薬草, 選択に緋の森ハチミツ追加（第1キー）', function () {
    var sel = [K(SUNA, '薬草'), K(AKA, 'ハチミツ')];
    var r = L.evaluatePatterns(DATA, sel, ['薬草']);
    eq(indexes(r), [0, 6, 8, 10, 1, 3, 5, 7, 9, 11, 2, 4]);
    eq(r.map(function (p) { return p.priorityScore; }), [3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 1, 1]);
    eq(r.map(function (p) { return p.totalScore; }), [6, 6, 6, 6, 5, 5, 5, 5, 5, 5, 4, 4]);
    eq(r[0].index, 0);
    eq(r[0].restField, SUNA); eq(r[0].env, HOU);
  });
  test('並び順B: 優先=砂原薬草, 非優先=油涌き谷ハチミツ（第1キー優先→第2キー→index）', function () {
    var sel = [K(SUNA, '薬草'), K(ABURA, 'ハチミツ')];
    var r = L.evaluatePatterns(DATA, sel, ['薬草']);
    // 優先3: idx0(合計5), idx6(4), idx8(3.5), idx10(3.5) / 優先2: idx3,7,9,11(4), idx1,5(3) / 優先1: idx2,4(3)
    eq(indexes(r), [0, 6, 8, 10, 3, 7, 9, 11, 1, 5, 2, 4]);
    eq(r.map(function (p) { return p.priorityScore; }), [3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 1, 1]);
    eq(r.map(function (p) { return p.totalScore; }), [5, 4, 3.5, 3.5, 4, 4, 4, 4, 3, 3, 3, 3]);
    // 第1キー優先の確認: idx10(合計3.5, 優先3) が idx3(合計4, 優先2) より上
    ok(indexes(r).indexOf(10) < indexes(r).indexOf(3));
  });
  test('並び順D: 優先未選択でも第2キー（全体★合計）で並ぶ', function () {
    var sel = [K(SUNA, '薬草'), K(ABURA, 'ハチミツ')];
    var r = L.evaluatePatterns(DATA, sel, []);
    eq(indexes(r), [0, 3, 6, 7, 9, 11, 8, 10, 1, 2, 4, 5]);
    eq(r.map(function (p) { return p.totalScore; }), [5, 4, 4, 4, 4, 4, 3.5, 3.5, 3, 3, 3, 3]);
    r.forEach(function (p) { eq(p.priorityScore, 0); });
  });
  test('並び順: priority が null/undefined でも第2キーで並ぶ', function () {
    var sel = [K(SUNA, '薬草'), K(ABURA, 'ハチミツ')];
    eq(indexes(L.evaluatePatterns(DATA, sel)), [0, 3, 6, 7, 9, 11, 8, 10, 1, 2, 4, 5]);
    eq(indexes(L.evaluatePatterns(DATA, sel, null)), [0, 3, 6, 7, 9, 11, 8, 10, 1, 2, 4, 5]);
  });
  test('rank: 同点（優先★・全体★とも同じ）は同じ順位、次は件数分飛ぶ', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, '薬草'), K(ABURA, 'ハチミツ')], ['薬草']);
    // スコア: (3,5) (3,4) (3,3.5)x2 (2,4)x4 (2,3)x2 (1,3)x2
    eq(r.map(function (p) { return p.rank; }), [1, 2, 3, 3, 5, 5, 5, 5, 9, 9, 11, 11]);
  });
  test('rank: 並び順A のケース', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, '薬草'), K(AKA, 'ハチミツ')], ['薬草']);
    eq(r.map(function (p) { return p.rank; }), [1, 1, 1, 1, 5, 5, 5, 5, 5, 5, 11, 11]);
  });

  // ---------- 詳細内容 ----------
  test('詳細: パターン0（砂原・豊穣期）の各フィールド', function () {
    var sel = [K(SUNA, '薬草'), K(AKA, 'ハチミツ')];
    var r = L.evaluatePatterns(DATA, sel, ['薬草']);
    var p = r[0];
    eq(p.index, 0); eq(p.rank, 1);
    eq(p.restEnvLabel, HOU);
    eq(p.priorityScore, 3); eq(p.totalScore, 6);
    eq(p.fields.map(function (f) { return f.field; }), DATA.fields);
    eq([SUNA, AKA, ABURA, HYO, RYU].map(function (f) { return F(p, f).env; }), [HOU, KOU, KOU, HOU, KOU]);
    eq([SUNA, AKA, ABURA, HYO, RYU].map(function (f) { return F(p, f).minutes; }), [70, 90, 10, 30, 50]);
    eq([SUNA, AKA, ABURA, HYO, RYU].map(function (f) { return F(p, f).envLabel; }), [HOU, KOU, KOU, HOU, '荒廃期（竜のまどろみ）']);
    eq(F(p, SUNA).items, [{ key: K(SUNA, '薬草'), name: '薬草', image: 'images/items/薬草.png', stars: 3, starsText: '★3', unconfirmed: false, priority: true }]);
    eq(F(p, AKA).items, [{ key: K(AKA, 'ハチミツ'), name: 'ハチミツ', image: 'images/items/ハチミツ.png', stars: 3, starsText: '★3', unconfirmed: false, priority: false }]);
    eq(F(p, ABURA).items, []); eq(F(p, HYO).items, []); eq(F(p, RYU).items, []);
  });
  test('詳細: ★½ の表示（砂原ハチミツ 異常気象=0.5, パターン2）', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, 'ハチミツ')], ['ハチミツ']);
    var p = r.filter(function (x) { return x.index === 2; })[0];
    eq(F(p, SUNA).env, IJO);
    eq(F(p, SUNA).items[0].stars, 0.5);
    eq(F(p, SUNA).items[0].starsText, '★½');
    eq(p.priorityScore, 0.5);
  });
  test('詳細: restEnvLabel は竜都以外の休憩では env のまま、全パターンで一致', function () {
    var r = L.evaluatePatterns(DATA, [], []);
    r.forEach(function (p) { eq(p.restEnvLabel, p.env); });
  });
  test('詳細: 竜都フィールドの envLabel（パターン1は異常気象）', function () {
    var r = L.evaluatePatterns(DATA, [], []);
    var p = r.filter(function (x) { return x.index === 1; })[0];
    eq(F(p, RYU).env, IJO);
    eq(F(p, RYU).envLabel, '異常気象（竜の目覚め）');
    eq(F(p, RYU).minutes, 10);
    var q = r.filter(function (x) { return x.index === 3; })[0];
    eq(F(q, RYU).envLabel, '豊穣期（竜の静寂）');
    eq(F(q, SUNA).envLabel, KOU);
  });
  test('詳細: unconfirmed 指定のある品目だけ true', function () {
    var d = clone(DATA);
    d.items[ABURA].filter(function (i) { return i.name === '火薬草'; })[0].unconfirmed = true;
    var r = L.evaluatePatterns(d, [K(ABURA, '火薬草'), K(SUNA, '火薬草')], []);
    F(r[0], ABURA).items.forEach(function (i) { eq(i.unconfirmed, true); });
    F(r[0], SUNA).items.forEach(function (i) { eq(i.unconfirmed, false); });
  });

  // ---------- データ修正の反映 ----------
  test('data: 竜都の跡形にマンドラゴラは無い', function () {
    ok(DATA.items[RYU].every(function (i) { return i.name !== 'マンドラゴラ'; }));
    eq(DATA.items[RYU].length, 12);
  });
  test('data: 要確認（unconfirmed）の品目は無い・英名は持たない', function () {
    DATA.fields.forEach(function (f) {
      DATA.items[f].forEach(function (i) { ok(!i.unconfirmed, f + '::' + i.name + ' が要確認'); ok(!('en' in i), f + '::' + i.name + ' に英名'); });
    });
  });

  // ---------- null 扱い ----------
  // 現データに★不明の品目は無いため、竜都の跡形に★がすべて null の品目を足して確かめる
  var NULL_DATA = clone(DATA);
  NULL_DATA.items[RYU].push({ name: 'テスト不明品', stars: { '豊穣期': null, '荒廃期': null, '異常気象': null }, unconfirmed: true });
  test('null: ★不明の品目は starsText=不明・スコア0', function () {
    var key = K(RYU, 'テスト不明品');
    var r = L.evaluatePatterns(NULL_DATA, [key], ['テスト不明品']);
    eq(r.length, 12);
    r.forEach(function (p) {
      var it = F(p, RYU).items[0];
      eq(it.stars, null); eq(it.starsText, '不明'); eq(it.unconfirmed, true); eq(it.priority, true);
      eq(p.priorityScore, 0); eq(p.totalScore, 0);
    });
    eq(indexes(r), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  });
  test('null: ★不明の品目は0として他品目と合算される', function () {
    // 緋の森::ハチミツ は常に3 → 合計は常に3
    var r = L.evaluatePatterns(NULL_DATA, [K(RYU, 'テスト不明品'), K(AKA, 'ハチミツ')], []);
    r.forEach(function (p) { eq(p.totalScore, 3); });
  });

  // ---------- 選択の扱い ----------
  test('priority が selected 外なら無視される', function () {
    var sel = [K(SUNA, '薬草')];
    var r = L.evaluatePatterns(DATA, sel, ['ハチミツ']);
    r.forEach(function (p) { eq(p.priorityScore, 0); });
    eq(indexes(r), [0, 6, 8, 10, 1, 3, 5, 7, 9, 11, 2, 4]);
    r.forEach(function (p) { p.fields.forEach(function (f) { f.items.forEach(function (i) { eq(i.priority, false); }); }); });
  });
  test('存在しないキーは無視される', function () {
    var sel = [K(SUNA, '薬草'), K(SUNA, '存在しない'), 'foo', '', K('未知', '薬草')];
    var r = L.evaluatePatterns(DATA, sel, ['foo', '存在しない']);
    var base = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], []);
    eq(r, base);
    eq(r.length, 12);
  });
  test('重複キーは1回だけ数える', function () {
    var a = L.evaluatePatterns(DATA, [K(SUNA, '薬草'), K(SUNA, '薬草'), K(SUNA, '薬草')], ['薬草', '薬草']);
    var b = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], ['薬草']);
    eq(a, b);
    eq(a[0].totalScore, 3); eq(a[0].priorityScore, 3);
    eq(F(a[0], SUNA).items.length, 1);
  });
  test('Set 入力でも配列と同じ結果', function () {
    var sel = [K(SUNA, '薬草'), K(ABURA, 'ハチミツ')];
    var pri = ['薬草'];
    var a = L.evaluatePatterns(DATA, sel, pri);
    var b = L.evaluatePatterns(DATA, new Set(sel), new Set(pri));
    var c = L.evaluatePatterns(DATA, new Set(sel), pri);
    eq(b, a); eq(c, a);
  });
  test('同名品目は別フィールドで別キー（ハチミツ）', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, 'ハチミツ'), K(RYU, 'ハチミツ')], []);
    // パターン0: 砂原豊3 + 竜都荒3 = 6
    var p0 = r.filter(function (x) { return x.index === 0; })[0];
    eq(p0.totalScore, 6);
    eq(F(p0, SUNA).items.length, 1); eq(F(p0, RYU).items.length, 1);
  });
  test('選択0件: 12件・全スコア0・index順・全件1位', function () {
    var r = L.evaluatePatterns(DATA, [], []);
    eq(r.length, 12);
    eq(indexes(r), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    eq(r.map(function (p) { return p.rank; }), [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
    r.forEach(function (p) {
      eq(p.priorityScore, 0); eq(p.totalScore, 0);
      eq(p.fields.length, 5);
      p.fields.forEach(function (f) { eq(f.items, []); });
    });
  });
  test('選択0件: 引数省略でも12件', function () {
    eq(L.evaluatePatterns(DATA).length, 12);
  });
  test('fields は data.fields 順の5件', function () {
    var r = L.evaluatePatterns(DATA, [K(RYU, 'ハチミツ'), K(SUNA, '薬草')], []);
    r.forEach(function (p) { eq(p.fields.map(function (f) { return f.field; }), DATA.fields); });
  });
  test('1フィールド1品目: 同じフィールドの品目は最初に渡したものだけ使う', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, 'ネムリ草'), K(SUNA, '薬草'), K(SUNA, 'ハチミツ')], []);
    eq(F(r[0], SUNA).items.map(function (i) { return i.name; }), ['ネムリ草']);
  });

  // ---------- 優先（品目名） ----------
  test('優先は品目名: 同名品目を複数フィールドで選ぶと両方が優先になる', function () {
    // パターン0: 砂原=豊穣期 ハチミツ★3, 竜都=荒廃期 ハチミツ★3, 緋の森=荒廃期 薬草★1
    var r = L.evaluatePatterns(DATA, [K(SUNA, 'ハチミツ'), K(RYU, 'ハチミツ'), K(AKA, '薬草')], ['ハチミツ']);
    var p0 = r.filter(function (x) { return x.index === 0; })[0];
    eq(p0.priorityScore, 6);
    eq(p0.totalScore, 7);
    eq(F(p0, SUNA).items[0].priority, true);
    eq(F(p0, RYU).items[0].priority, true);
    eq(F(p0, AKA).items[0].priority, false);
  });
  test('priorityCandidates: 品目名で重複なし・フィールド名を集約・data 順', function () {
    var c = L.priorityCandidates(DATA, [K(RYU, 'ハチミツ'), K(AKA, '薬草'), K(SUNA, 'ハチミツ'), K(ABURA, '火薬草')]);
    eq(c, [
      { name: 'ハチミツ', fields: [RYU, SUNA], unconfirmed: false },
      { name: '薬草', fields: [AKA], unconfirmed: false },
      { name: '火薬草', fields: [ABURA], unconfirmed: false }
    ]);
    eq(L.priorityCandidates(DATA, []), []);
  });

  // ---------- sanitizeSelection ----------
  test('sanitizeSelection: 順序は data.fields→items 順・1フィールド1品目', function () {
    var s = L.sanitizeSelection(DATA, [K(RYU, 'ハチミツ'), K(AKA, 'ハチミツ'), K(SUNA, 'ネムリ草'), K(SUNA, '薬草')], []);
    eq(s.selected, [K(RYU, 'ハチミツ'), K(SUNA, 'ネムリ草'), K(AKA, 'ハチミツ')]);
    eq(s.priority, []);
  });
  test('sanitizeSelection: 存在しないキー・重複を除去', function () {
    var s = L.sanitizeSelection(DATA, [K(SUNA, '薬草'), 'bad', K(SUNA, '薬草'), K(SUNA, 'なし')], ['薬草', '薬草', 'bad']);
    eq(s, { selected: [K(SUNA, '薬草')], priority: ['薬草'] });
  });
  test('sanitizeSelection: priority は選択品目の名前のみ・順序は data 順', function () {
    var s = L.sanitizeSelection(DATA, [K(AKA, 'ハチミツ'), K(SUNA, '薬草')], ['ハチミツ', 'マヒダケ', '薬草']);
    eq(s.selected, [K(SUNA, '薬草'), K(AKA, 'ハチミツ')]);
    eq(s.priority, ['薬草', 'ハチミツ']);
  });
  test('sanitizeSelection: Set 入力・空入力', function () {
    var s = L.sanitizeSelection(DATA, new Set([K(AKA, 'ハチミツ'), K(SUNA, '薬草')]), new Set(['ハチミツ']));
    eq(s, { selected: [K(SUNA, '薬草'), K(AKA, 'ハチミツ')], priority: ['ハチミツ'] });
    eq(L.sanitizeSelection(DATA, [], []), { selected: [], priority: [] });
    eq(L.sanitizeSelection(DATA, null, undefined), { selected: [], priority: [] });
  });

  // ---------- 非破壊 ----------
  test('入力データ・引数配列を破壊しない', function () {
    var data = clone(DATA);
    var sel = [K(RYU, 'ハチミツ'), K(SUNA, '薬草'), K(SUNA, '薬草'), 'bad'];
    var pri = ['薬草', 'ハチミツ'];
    var selSet = new Set(sel), priSet = new Set(pri);
    var d0 = JSON.stringify(data), s0 = JSON.stringify(sel), p0 = JSON.stringify(pri);
    var ss0 = JSON.stringify(Array.from(selSet)), ps0 = JSON.stringify(Array.from(priSet));
    L.getRestPatterns(data);
    L.evaluatePatterns(data, sel, pri);
    L.evaluatePatterns(data, selSet, priSet);
    L.sanitizeSelection(data, sel, pri);
    L.sanitizeSelection(data, selSet, priSet);
    eq(JSON.stringify(data), d0, 'data');
    eq(JSON.stringify(sel), s0, 'selected');
    eq(JSON.stringify(pri), p0, 'priority');
    eq(JSON.stringify(Array.from(selSet)), ss0, 'selected set');
    eq(JSON.stringify(Array.from(priSet)), ps0, 'priority set');
  });
  test('結果を書き換えても元データに影響しない', function () {
    var before = JSON.stringify(DATA);
    var r = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], []);
    F(r[0], SUNA).items[0].name = 'X';
    F(r[0], SUNA).minutes = -1;
    eq(JSON.stringify(DATA), before);
    eq(F(L.evaluatePatterns(DATA, [K(SUNA, '薬草')], [])[0], SUNA).items[0].name, '薬草');
  });

  // ---------- 共有URL ----------
  function firstName(field) { return DATA.items[field][0].name; }
  function secondName(field) { return DATA.items[field][1].name; }

  test('share: 選択なしは空文字', function () {
    eq(L.buildShareQuery(DATA, [], []), '');
  });

  test('share: フィールド順に品目名を並べ、末尾の空は省略・途中の空は残す', function () {
    var q = L.buildShareQuery(DATA, [K(ABURA, firstName(ABURA)), K(SUNA, secondName(SUNA))], []);
    eq(q, 'i=' + encodeURIComponent(secondName(SUNA)) + ',,' + encodeURIComponent(firstName(ABURA)));
  });

  test('share: 優先アイテムは p に入る（選択に無い優先は入らない）', function () {
    var q = L.buildShareQuery(DATA, [K(SUNA, '薬草')], ['薬草', 'ハチミツ']);
    eq(q, 'i=' + encodeURIComponent('薬草') + '&p=' + encodeURIComponent('薬草'));
  });

  test('share: 作ったクエリを読み戻すと同じ選択になる（往復）', function () {
    var sel = DATA.fields.map(function (f) { return K(f, secondName(f)); });
    var pri = [secondName(SUNA), secondName(RYU)];
    var q = L.buildShareQuery(DATA, sel, pri);
    var back = L.parseShareQuery(DATA, '?' + q);
    var clean = L.sanitizeSelection(DATA, sel, pri);
    eq(back.selected, clean.selected);
    eq(back.priority, clean.priority);
    eq(back.unknown, []);
  });

  test('share: i が無いクエリは null（通常のアクセス）', function () {
    eq(L.parseShareQuery(DATA, ''), null);
    eq(L.parseShareQuery(DATA, '?v=123'), null);
  });

  test('share: 存在しない品目名は unknown に入り、残りは復元する', function () {
    var q = '?i=' + encodeURIComponent('存在しない草') + ',' + encodeURIComponent(firstName(AKA));
    var r = L.parseShareQuery(DATA, q);
    eq(r.selected, [K(AKA, firstName(AKA))]);
    eq(r.unknown, ['存在しない草']);
  });

  test('share: フィールド数より多い指定・壊れたエンコードは unknown', function () {
    var r = L.parseShareQuery(DATA, '?i=,,,,,' + encodeURIComponent('薬草') + '&x=1');
    eq(r.selected, []);
    eq(r.unknown, ['薬草']);
    var r2 = L.parseShareQuery(DATA, '?i=%E0%A4%A');
    eq(r2.selected, []);
    eq(r2.unknown.length, 1);
  });

  test('share: 選んでいない品目の優先は捨てる', function () {
    var r = L.parseShareQuery(DATA, '?i=' + encodeURIComponent('薬草') + '&p=' + encodeURIComponent('ハチミツ') + ',' + encodeURIComponent('薬草'));
    eq(r.selected, [K(SUNA, '薬草')]);
    eq(r.priority, ['薬草']);
  });

  test('share: 画面の並び（fields）を変えても、共有URLは shareFields の順で読み書きする', function () {
    // 並び替え前に配ったリンク: 隔ての砂原=薬草, 緋の森=空, 油涌き谷=ハチミツ
    var old = '?i=' + encodeURIComponent('薬草') + ',,' + encodeURIComponent('ハチミツ');
    var r = L.parseShareQuery(DATA, old);
    eq(r.selected.slice().sort(), [K(SUNA, '薬草'), K(ABURA, 'ハチミツ')].sort());
    eq(r.unknown, []);
    eq(L.buildShareQuery(DATA, r.selected, []), old.slice(1));
    // shareFields が無いデータでは fields の順を使う
    var data = clone(DATA);
    delete data.shareFields;
    eq(L.buildShareQuery(data, [K(SUNA, '薬草')], []), 'i=,' + encodeURIComponent('薬草'));
  });

  test('share: 他のパラメータと並んでいても読める', function () {
    var r = L.parseShareQuery(DATA, '?utm=x&i=' + encodeURIComponent('薬草') + '&v=2');
    eq(r.selected, [K(SUNA, '薬草')]);
  });

  // ---------- 空いているフィールドのおすすめ ----------
  test('bestItemsInField: その環境で★が最も高い品目を返す（同点はすべて、data 順）', function () {
    var r = L.bestItemsInField(DATA, RYU, HOU);
    eq(r.stars, 3);
    eq(r.starsText, '★3');
    eq(r.items.map(function (i) { return i.name; }), ['ハチミツ', 'にが虫の苦汁', '光蟲の発光素', 'ドキドキノコ', '龍殺しの実']);
    eq(r.items[0].image, 'images/items/ハチミツ.png');
  });
  test('bestItemsInField: 1件だけ最高のとき', function () {
    var r = L.bestItemsInField(DATA, AKA, IJO);
    eq(r.stars, 3);
    eq(r.items.map(function (i) { return i.name; }), ['ハチミツ']);
  });
  test('bestItemsInField: 不明（null）は対象外。★が分かる品目が無ければ null', function () {
    var data = clone(DATA);
    data.items[SUNA] = [
      { name: 'A', stars: { '豊穣期': null, '荒廃期': 1, '異常気象': null } },
      { name: 'B', stars: { '豊穣期': null, '荒廃期': 0.5 } }
    ];
    eq(L.bestItemsInField(data, SUNA, HOU), null);
    eq(L.bestItemsInField(data, SUNA, IJO), null);
    eq(L.bestItemsInField(data, SUNA, KOU).items.map(function (i) { return i.name; }), ['A']);
    eq(L.bestItemsInField(data, SUNA, null), null);
    eq(L.bestItemsInField(data, '無いフィールド', HOU), null);
  });
  test('evaluatePatterns: 選択のないフィールドだけ suggestion が付き、★合計には入らない', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], []);
    r.forEach(function (p) {
      eq(F(p, SUNA).suggestion, null, '選択のあるフィールドには付かない');
      p.fields.filter(function (f) { return f.field !== SUNA; }).forEach(function (f) {
        var expected = L.bestItemsInField(DATA, f.field, f.env);
        eq(f.suggestion, expected, f.field);
        ok(f.suggestion !== null, f.field + ' におすすめがない');
      });
      eq(p.totalScore, L.starValue(F(p, SUNA).items[0].stars), '★合計は選択品目だけ');
    });
  });
  test('evaluatePatterns: suggestion を書き換えても元データに影響しない', function () {
    var r = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], []);
    F(r[0], AKA).suggestion.items[0].name = 'X';
    var again = L.evaluatePatterns(DATA, [K(SUNA, '薬草')], []);
    ok(F(again[0], AKA).suggestion.items[0].name !== 'X');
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
  lines.push('RESULT: ' + passed + ' passed, ' + failed + ' failed');
  var text = lines.join('\n');

  if (isNode) {
    console.log(text);
    if (failed > 0) { process.exitCode = 1; }
  } else {
    var el = document.getElementById('results');
    if (el) { el.textContent = text; }
    else { document.body.appendChild(document.createTextNode(text)); }
  }
})();
