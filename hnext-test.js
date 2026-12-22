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
  var codes = {};
  try { codes = JSON.parse(localStorage.getItem(CODES) || '{}') || {}; } catch (e) {}

  function absUrl(h) { try { return new URL(h, location.href).href; } catch (e) { return ''; } }
  function clean(t) { return String(t || '').replace(/\s+/g, ' ').trim(); }
  function sleep(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
  function count() { return Object.keys(data.items).length; }
  function save() {
    data.t = Date.now();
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
  function scan() {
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
  // 見えない小窓で同時に読む方法も試したが、速さが変わらず取り違えも起きたため、今のページで1本ずつ確実に読む
  var WORKERS = 0;
  var R = window.next && window.next.router;
  function hasDetailIn(doc) { return /品番[:：]/.test((doc.body && doc.body.innerText) || ''); }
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
  // 1つの窓（または今のページ）で、1作品の詳細を開いて読む
  // 前の作品の表示が残っていても取り違えないよう、ページの題名がその作品の題名になったのを確かめてから読む
  function nz(t) { return String(t || '').replace(/[\s　]/g, ''); }
  async function readIn(win, pid) {
    var doc = win.document, router = win.next.router;
    var last = win.__akLastTitle || '', listTitle = nz(win.__akListTitle || '');
    router.push(BASE + (BASE.indexOf('?') >= 0 ? '&' : '?') + 'pid=' + pid);
    var got = null;
    for (var k = 0; k < 70; k++) {
      await sleep(130);
      if (win.location.search.indexOf('pid=' + pid) < 0 || !hasDetailIn(doc)) { continue; }
      var t = nz(doc.title);
      if (!t || t === last || t === listTitle) { continue; } // 題名が切り替わるまで待つ
      got = parseDetail(doc.body.innerText);
      if (got) { win.__akLastTitle = t; break; }
    }
    router.back();
    for (var b = 0; b < 25 && win.location.search.indexOf('pid=') >= 0; b++) { await sleep(120); }
    return got;
  }
  async function makeFrame() {
    var f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-4000px;top:0;width:1024px;height:768px;border:0';
    f.src = BASE;
    document.body.appendChild(f);
    for (var k = 0; k < 80; k++) {
      await sleep(250);
      try { if (f.contentWindow.next && f.contentWindow.next.router && f.contentDocument.body) { await sleep(800); return f; } } catch (e) { break; }
    }
    f.parentNode && f.parentNode.removeChild(f);
    return null;
  }
  function needCode(pid) {
    var c = codes[pid];
    if (!c) { return true; }
    if (c.c) { return false; }
    return Date.now() - (c.t || 0) > 7 * 86400000; // 読めなかった作品は1週間あけて再挑戦
  }
  async function readCodes(max) {
    if (!R) { return '（このページでは品番を読めませんでした）'; }
    var todo = Object.keys(data.items).filter(needCode).slice(0, max);
    var total = todo.length, done = 0, ok = 0, next = 0;
    if (!total) { return '品番はすべて読み取り済みです'; }
    say('品番の読み取りを準備中…');
    window.__akListTitle = document.title;
    var frames = [];
    for (var n = 0; n < WORKERS && n < total; n++) { var f = await makeFrame(); if (f) { frames.push(f); } }
    var wins = frames.length ? frames.map(function (f) { return f.contentWindow; }) : [window]; // 窓が作れなければ今のページで読む
    async function worker(win) {
      while (!stop && next < total) {
        var pid = todo[next++], r = null;
        try { r = await readIn(win, pid); } catch (e) { r = null; }
        codes[pid] = r || { c: '', t: Date.now() };
        if (r) { ok++; }
        done++;
        if (done % 5 === 0) { save(); }
        say('品番を読み取り中… ' + done + '／' + total + '件（ここを押すと止めます。続きは次回）');
      }
    }
    await Promise.all(wins.map(worker));
    frames.forEach(function (f) { f.parentNode && f.parentNode.removeChild(f); });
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
