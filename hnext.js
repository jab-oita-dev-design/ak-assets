/* エンジェルキッス「AK読み取り」：H-NEXTの一覧を読み取り、品番・タグも記録する
   ブックマーク（AK読み取り）から読み込まれます。 */
(function () {
  if (window.__akRun) { return; }
  if (!/unext|hnext/i.test(location.hostname)) { alert('H-NEXT（U-NEXT）のマイリストや購入済みのページで使ってください'); return; }
  window.__akRun = 1;

  var KEY = 'ak_collect', CODES = 'ak_codes';
  var BASE = location.pathname + location.search.replace(/([?&])pid=[^&]*&?/, '$1').replace(/[?&]$/, '');
  var NORMAL_MAX = 50; // いつもの取り込みで品番を読む最大本数
  var data = { path: BASE, t: Date.now(), items: {} };
  try {
    var old = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (old && old.path === data.path && Date.now() - old.t < 7200000) { data.items = old.items || {}; }
  } catch (e) {}
  var R = window.next && window.next.router;
  var codes = {};
  try { codes = JSON.parse(localStorage.getItem(CODES) || '{}') || {}; } catch (e) {}

  function absUrl(h) { try { return new URL(h, location.href).href; } catch (e) { return ''; } }
  function clean(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
  function sleep(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function count() { return Object.keys(data.items).length; }
  // 同じ品番が複数の作品に付いていたら取り違えなので、消して読み直す
  function dedupe() {
    var by = {};
    Object.keys(codes).forEach(function (pid) { var c = codes[pid]; if (c && c.c) { (by[c.c] = by[c.c] || []).push(pid); } });
    Object.keys(by).forEach(function (k) {
      if (by[k].length > 1) { by[k].forEach(function (pid) { delete codes[pid]; var it = data.items[pid]; if (it) { delete it.code; delete it.genres; delete it.series; delete it.maker; } }); }
    });
  }
  dedupe();
  function save() {
    data.t = Date.now();
    dedupe();
    // 読み取り済みの品番などを、取り込み用のデータにも入れておく
    Object.keys(data.items).forEach(function (pid) {
      var c = codes[pid], it = data.items[pid];
      if (c && c.c) { it.code = c.c; it.genres = c.g || ''; it.series = c.s || ''; it.maker = c.m || ''; }
    });
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {}
    try { localStorage.setItem(CODES, JSON.stringify(codes)); } catch (e) {}
  }

  /* ---------- 一覧の読み取り（これまでと同じ） ---------- */
  function imgOf(c) {
    var l = [], im = c.querySelector('img');
    if (im) { l = [im.currentSrc, im.getAttribute('src'), im.getAttribute('data-src')]; }
    var so = c.querySelector('source[srcset]');
    if (so) { l.push(so.getAttribute('srcset').split(',')[0].trim().split(' ')[0]); }
    for (var i = 0; i < l.length; i++) { if (l[i] && !/^data:/.test(l[i])) { return absUrl(l[i]); } }
    return '';
  }
  function titleOf(c) {
    var best = '', hs = c.querySelectorAll('*');
    for (var i = 0; i < hs.length; i++) {
      var own = '';
      for (var n = hs[i].firstChild; n; n = n.nextSibling) { if (n.nodeType === 3) { own += n.nodeValue; } }
      var t = clean(own);
      if (t.length < 2 || t.length > 200 || t.charAt(0) === '#' || /^[\d,.]+$/.test(t)) { continue; }
      if (t.length > best.length) { best = t; }
    }
    return best;
  }
  function detailOpen() { return location.search.indexOf('pid=') >= 0 || /品番[:：]/.test(document.body.innerText || ''); }
  function scan() {
    // 作品の詳細が開いている間は読まない（詳細の「おすすめ作品」を一覧と取り違えないため）
    if (detailOpen()) { return; }
    var as = document.querySelectorAll('a[href*="pid="]');
    for (var i = 0; i < as.length; i++) {
      var a = as[i], m = (a.getAttribute('href') || '').match(/[?&]pid=([A-Za-z0-9]+)/);
      if (!m) { continue; }
      var pid = m[1], c = a;
      while (c.parentElement && c.parentElement !== document.body && c.parentElement.querySelectorAll('a[href*="pid="]').length === 1) { c = c.parentElement; }
      var title = titleOf(c), th = imgOf(c), it = data.items[pid];
      if (!it) { data.items[pid] = { service: 'UNEXT', cid: pid, title: title, thumb: th, url: absUrl(a.getAttribute('href')), endDate: '' }; }
      else { if (!it.title && title) { it.title = title; } if (!it.thumb && th) { it.thumb = th; } }
    }
  }
  function getScroller() {
    var a = document.querySelector('a[href*="pid="]'), el = a ? a.parentElement : null;
    while (el && el !== document.body && el !== document.documentElement) {
      var oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 50) { return el; }
      el = el.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }
  async function collectList() {
    var sc = getScroller();
    try { sc.style.overflowAnchor = 'none'; document.documentElement.style.overflowAnchor = 'none'; document.body.style.overflowAnchor = 'none'; } catch (e) {}
    if (detailOpen() && R) { R.replace(BASE); for (var w = 0; w < 30 && detailOpen(); w++) { await sleep(150); } }
    var pos = 0, still = 0, lastH = 0;
    sc.scrollTop = 0;
    await sleep(800);
    while (!stop) {
      scan(); save();
      var maxTop = sc.scrollHeight - sc.clientHeight, atBottom = pos >= maxTop - 5;
      if (atBottom) {
        sc.scrollTop = sc.scrollHeight;
        if (sc.scrollHeight === lastH) { still++; } else { still = 0; lastH = sc.scrollHeight; }
      } else {
        still = 0; pos = Math.min(pos + Math.round(sc.clientHeight * 0.7), maxTop); sc.scrollTop = pos;
      }
      say('一覧を読み取り中… ' + count() + '件（ここを押すと中止）');
      if (still >= 8) { break; }
      await sleep(atBottom ? 800 : 500);
    }
  }

  /* ---------- 作品の詳細から品番・タグを読む ---------- */
  function detailText() { return document.body.innerText || ''; }
  function hasDetail() { return /品番[:：]/.test(detailText()); }
  function parseDetail(text) {
    var m = text.match(/品番[:：]\s*([A-Za-z0-9][A-Za-z0-9\-_]*)/);
    if (!m) { return null; }
    var lines = text.split('\n').map(function (x) { return x.trim(); });
    // 「概要」のすぐ上に並ぶ「#タグ」
    var g = [], k = lines.indexOf('概要');
    for (var i = k - 1; i > 0; i--) {
      if (!lines[i]) { continue; }
      if (lines[i - 1] === '#') { g.unshift(lines[i]); i--; } else { break; }
    }
    // 「シリーズ・メーカー」の下に並ぶ名前
    var sm = [], a = lines.indexOf('シリーズ・メーカー');
    if (a >= 0) {
      for (var j = a + 1; j < lines.length && j < a + 12; j++) {
        if (/^おすすめ/.test(lines[j])) { break; }
        if (lines[j] === '#' && lines[j + 1]) { sm.push(lines[j + 1]); j++; }
      }
    }
    return { c: m[1].toUpperCase(), g: g.join('、'), m: sm.length > 1 ? sm[0] : '', s: sm.length ? sm[sm.length - 1] : '', t: Date.now() };
  }
  function showAllBtn() {
    var bs = document.querySelectorAll('button');
    for (var i = bs.length - 1; i >= 0; i--) { if (bs[i].textContent.trim() === 'すべて表示') { return bs[i]; } }
    return null;
  }
  var lastCode = '';
  async function readOne(pid) {
    for (var w = 0; w < 20 && hasDetail(); w++) { await sleep(150); } // 前の作品の詳細が閉じるのを待つ
    if (hasDetail()) { R.replace(BASE); for (var w2 = 0; w2 < 30 && hasDetail(); w2++) { await sleep(150); } }
    if (hasDetail()) { return 'stuck'; } // 詳細が閉じない（前の作品が表示されたまま）
    R.push(BASE + (BASE.indexOf('?') >= 0 ? '&' : '?') + 'pid=' + pid);
    var got = null, opened = false;
    for (var k = 0; k < 50; k++) {
      await sleep(160);
      if (location.search.indexOf('pid=' + pid) < 0) { continue; }
      if (hasDetail()) { got = parseDetail(detailText()); if (got) { break; } }
      // 概要が長いと「すべて表示」の中に品番が隠れているので、開いてから読む
      if (!opened) { var more = showAllBtn(); if (more) { opened = true; more.click(); } }
    }
    R.back();
    for (var b = 0; b < 20 && location.search.indexOf('pid=') >= 0; b++) { await sleep(150); }
    if (got && got.c === lastCode) { return 'stuck'; } // 前の作品と同じ品番＝前の詳細を読んだおそれ
    if (got) { lastCode = got.c; }
    return got;
  }
  function needCode(pid) {
    var c = codes[pid];
    if (!c) { return true; }
    if (c.c) { return false; }
    if (!c.v) { return true; } // 「すべて表示」に対応する前に読めなかった作品は読み直す
    return Date.now() - (c.t || 0) > 7 * 86400000; // 読めなかった作品は1週間あけて再挑戦
  }
  async function readCodes(max) {
    if (!R) { return '（このページでは品番を読めませんでした）'; }
    var todo = Object.keys(data.items).filter(needCode);
    var total = Math.min(todo.length, max), done = 0, ok = 0, stuck = 0;
    for (var i = 0; i < total && !stop; i++) {
      var pid = todo[i], r = await readOne(pid);
      if (r === 'stuck') { stuck++; if (stuck >= 3) { save(); return '作品の詳細がうまく切り替わらないため止めました。ページを開き直してもう一度お試しください（読めた分は保存済み）'; } continue; }
      stuck = 0;
      codes[pid] = r || { c: '', t: Date.now(), v: 2 };
      if (r) { ok++; }
      done++;
      if (done % 5 === 0) { save(); }
      say('品番を読み取り中… ' + done + '／' + total + '件（ここを押すと止めます。続きは次回）');
    }
    save();
    var left = Object.keys(data.items).filter(needCode).length;
    return '品番を' + ok + '件読み取りました' + (left ? '（残り' + left + '件）' : '（すべて完了）');
  }

  /* ---------- 画面 ---------- */
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:24px;right:24px;top:20px;z-index:2147483647;background:rgb(194,65,107);color:white;font:bold 16px sans-serif;padding:14px 16px;border-radius:14px;box-shadow:0 6px 20px rgba(0,0,0,.3);text-align:center;line-height:1.6';
  document.body.appendChild(box);
  var stop = false;
  function say(t) { box.textContent = t; }
  function finish(msg) {
    save();
    box.textContent = msg + '。共有ボタンから「エンジェルキッスに取り込む」を実行してください（ここを押すと閉じます）';
    box.onclick = function () { box.parentNode && box.parentNode.removeChild(box); };
    window.__akRun = 0;
  }
  function menuBtn(label, fn) {
    var b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'display:block;width:100%;margin-top:8px;padding:12px;border:0;border-radius:10px;background:rgb(255,255,255);color:rgb(150,46,80);font:bold 15px sans-serif';
    b.onclick = function (e) { e.stopPropagation(); box.onclick = function () { stop = true; }; fn(); };
    box.appendChild(b);
  }
  box.textContent = 'AK読み取り：何をしますか？';
  menuBtn('一覧を読み取る（品番も最大' + NORMAL_MAX + '件）', async function () {
    await collectList();
    if (stop) { finish('中止：' + count() + '件を記録しました'); return; }
    var msg = await readCodes(NORMAL_MAX);
    finish('完了：' + count() + '件を記録、' + msg);
  });
  menuBtn('品番をまとめて取得（止めるまで続けます）', async function () {
    if (!count()) { await collectList(); if (stop) { finish('中止：' + count() + '件を記録しました'); return; } }
    var msg = await readCodes(100000);
    finish(msg);
  });
  menuBtn('閉じる', function () { box.parentNode.removeChild(box); window.__akRun = 0; });
})();
