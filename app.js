/* エンジェルキッス 画面のプログラム（全員共通） */
(function () {
'use strict';
var BODY_HTML = "<div id=\"lock\" class=\"lock\">\n  <form class=\"lockbox\" id=\"lockForm\">\n    <svg aria-hidden=\"true\" width=\"96\" height=\"67\" viewBox=\"0 0 40 28\" fill=\"#C2416B\"><path d=\"M20 24C12 18 10 13 13 10c2.5-2.5 6-1.5 7 1 1-2.5 4.5-3.5 7-1 3 3 1 8-7 14z\"/><path d=\"M12 13C7 12 3 9 2 5c4 2 7 2 9 1-3 3-2 5 1 7z\" opacity=\"0.7\"/><path d=\"M28 13c5-1 9-4 10-8-4 2-7 2-9 1 3 3 2 5-1 7z\" opacity=\"0.7\"/></svg>\n    <div style=\"display:flex;flex-direction:column;gap:6px\"><span class=\"wordmark\" style=\"font-size:40px;line-height:1.1\">ANGEL KISS</span><span class=\"kana\" style=\"font-size:13px;letter-spacing:.3em\">エンジェルキッス</span></div>\n    <label class=\"lbl\" for=\"pinInput\">PINを入力してください</label>\n    <input id=\"pinInput\" class=\"inp\" type=\"password\" inputmode=\"numeric\" autocomplete=\"off\" maxlength=\"8\">\n    <div class=\"err\" id=\"lockErr\"></div>\n    <button class=\"btn pri\" type=\"submit\" style=\"height:52px\">開く</button>\n  </form>\n</div>\n\n<div id=\"app\" class=\"app hidden\">\n  <nav class=\"side\" id=\"side\" aria-label=\"メニュー\"></nav>\n  <main id=\"main\"></main>\n</div>\n<nav class=\"tabs\" id=\"tabs\" aria-label=\"タブ\"></nav>\n<div id=\"modal\"></div>\n<div id=\"toast\" class=\"toast hidden\"></div>";

/* ===== 画面の土台を作る ===== */
document.body.innerHTML = BODY_HTML;
if (!window.AK_CONFIG || !/^https:\/\/script\.google\.com\//.test(window.AK_CONFIG.api || '')) {
  document.body.innerHTML = '<div class="lock"><div class="lockbox"><b>設定が完了していません</b><span class="psub">このフォルダの index.html に、Apps Script のURL（/exec で終わるもの）を貼り付けてください。</span></div></div>';
  throw new Error('AK_CONFIG.api が未設定です');
}

/* ===== 状態 ===== */
// フォルダごとに保存場所を分ける（同じ端末で別の人のページを開いても混ざらないように）
var LS_PREFIX = 'ak:' + location.pathname.replace(/index\.html$/, '') + ':';
var LS = {
  get: function (k, d) { try { var v = localStorage.getItem(LS_PREFIX + k); return v === null ? d : v; } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(LS_PREFIX + k, v); } catch (e) {} },
  del: function (k) { try { localStorage.removeItem(LS_PREFIX + k); } catch (e) {} }
};
var S = {
  pin: LS.get('pin', ''), items: [], favP: [], lastImport: '', hasDmm: false, urls: {},
  view: { t: 'all' }, seg: 'all', q: '', sort: 'added',
  blur: LS.get('blur', '0') === '1', browser: LS.get('browser', 'chrome'),
  selMode: false, sel: {},
  rnd: { fav: false, svc: '', soon: true, performer: '' }
};
var IS_IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/* ===== 便利関数 ===== */
function $(id) { return document.getElementById(id); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
var ACTIONS = {
  apiGetAll: ['getAll', ['pin']],
  apiUpdate: ['update', ['pin', 'id', 'patch']],
  apiTogglePerformer: ['togglePerformer', ['pin', 'name']],
  apiChangePin: ['changePin', ['pin', 'newPin']],
  apiEnrichMissing: ['enrich', ['pin']],
  apiDelete: ['delete', ['pin', 'id']],
  apiBulkAddActress: ['bulkAddActress', ['pin', 'ids', 'names']],
  apiSetFolderMap: ['setFolderMap', ['pin', 'map']],
  apiSetFace: ['setFace', ['pin', 'name', 'id']],
  apiWikiCheck: ['wikiCheck', ['pin', 'names']],
  apiBulkSetSeries: ['bulkSetSeries', ['pin', 'ids', 'name']],
  apiRenameSeries: ['renameSeries', ['pin', 'from', 'to']],
  apiRenamePerformer: ['renamePerformer', ['pin', 'from', 'to']],
  apiSetTagRules: ['setTagRules', ['pin', 'rules']],
  apiBulkDelete: ['bulkDelete', ['pin', 'ids']],
  apiSetWikiPage: ['setWikiPage', ['pin', 'name', 'page']],
  apiWikiFind: ['wikiFind', ['pin', 'title', 'code']],
  apiPlayed: ['played', ['pin', 'id']],
  apiClearPlayed: ['clearPlayed', ['pin', 'id']],
  apiSetYomi: ['setYomi', ['pin', 'map']]
};
function call(fn) {
  var args = Array.prototype.slice.call(arguments, 1);
  var def = ACTIONS[fn];
  var body = { action: def[0] };
  def[1].forEach(function (k, i) { body[k] = args[i]; });
  // text/plain で送ると、Apps Script にそのまま届きます
  return fetch(window.AK_CONFIG.api, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
}
function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.add('hidden'); }, 2600);
}
function splitNames(s) { return String(s || '').split(/[、,，\/]/).map(function (x) { return x.trim(); }).filter(Boolean); }
function joinNames(a) { return a.join('、'); }
function hasList(i, f) { return i.lists.indexOf(f) >= 0; }
// seriesManual が「-」のときは「シリーズなし」（削除済み）
function seriesOf(i) { if (i.seriesManual === '-') return ''; return (i.seriesManual || i.series || '').trim(); }
function daysLeft(i) {
  if (!i.endDate) return null;
  var p = i.endDate.split('-'); if (p.length < 3) return null;
  var end = new Date(+p[0], +p[1] - 1, +p[2]); var now = new Date(); now.setHours(0, 0, 0, 0);
  var d = Math.round((end - now) / 86400000);
  return d < 0 ? null : d;
}
// FANZAのサムネイル画像のアドレスから作品番号を取り出す（例：…/ssis00123/ssis00123ps.jpg → ssis00123）
function cidFromThumb(u) {
  var m = String(u || '').match(/\/([a-z0-9_]+)\/\1[a-z]{0,4}(?:-\d+)?\.(?:jpe?g|webp|png)/i);
  return m ? m[1] : '';
}
function hinban(i) {
  if (i.code) return String(i.code).toUpperCase(); // H-NEXTの詳細から読み取った品番
  if (i.service !== 'FANZA') return '';
  var cid = /^(cr|t)-/.test(i.cid) ? cidFromThumb(i.thumb) : i.cid;
  if (!cid) return '';
  var m = String(cid).match(/^(?:h_\d+|\d+)?([a-z]+)0*(\d+)([a-z]?)$/i);
  if (!m) return /^(cr|t)-/.test(i.cid) ? '' : String(cid).toUpperCase();
  var num = m[2]; while (num.length < 3) num = '0' + num;
  return m[1].toUpperCase() + '-' + num;
}
function fmtDate(iso) {
  if (!iso) return '';
  var d = new Date(iso); if (isNaN(d)) return iso.slice(0, 10);
  return (d.getMonth() + 1) + '/' + d.getDate();
}
// 一覧ではタイトルを TITLE_MAX 文字までにして、続きは「…」にする（詳細画面では全文を表示）
var TITLE_MAX = 30;
function shortTitle(t) {
  t = String(t || '(タイトル不明)');
  return t.length > TITLE_MAX ? t.slice(0, TITLE_MAX) + '…' : t;
}
function svcName(s) { return s === 'FANZA' ? 'FANZA' : 'U-NEXT'; }
function svcBadge(s) { return '<span class="svc ' + (s === 'FANZA' ? 'F' : 'U') + '">' + svcName(s) + '</span>'; }
function openUrl(u) {
  if (!u) return;
  if (IS_IOS && S.browser === 'chrome') u = u.replace(/^https:\/\//, 'googlechromes://').replace(/^http:\/\//, 'googlechrome://');
  window.open(u, '_blank');
}
function searchUrl(kind, q) { return (S.urls[kind] || '').replace('{q}', encodeURIComponent(q)); }
function copyText(text) {
  function fallback() {
    var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta); return ok;
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { toast('コピーしました'); }, function () { toast(fallback() ? 'コピーしました' : 'コピーできませんでした'); });
  } else { toast(fallback() ? 'コピーしました' : 'コピーできませんでした'); }
}
var ICON = {
  star: function (on) { return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="' + (on ? '#C9962E' : 'none') + '" stroke="' + (on ? '#C9962E' : '#9A8A90') + '" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>'; },
  check: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  close: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#4F4247" stroke-width="2.2"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
  dice: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3.5" y="3.5" width="17" height="17" rx="3"/><circle cx="8.5" cy="8.5" r="1.3" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/></svg>',
  grid: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  series: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="6" width="14" height="12" rx="2"/><path d="M7 3h12a2 2 0 0 1 2 2v10"/></svg>',
  person: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  gear: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/></svg>'
};
var MARK = function (w, h) { return '<svg aria-hidden="true" width="' + w + '" height="' + h + '" viewBox="0 0 40 28" fill="#C2416B"><path d="M20 24C12 18 10 13 13 10c2.5-2.5 6-1.5 7 1 1-2.5 4.5-3.5 7-1 3 3 1 8-7 14z"/><path d="M12 13C7 12 3 9 2 5c4 2 7 2 9 1-3 3-2 5 1 7z" opacity="0.7"/><path d="M28 13c5-1 9-4 10-8-4 2-7 2-9 1 3 3 2 5-1 7z" opacity="0.7"/></svg>'; };
var TONES = ['#F3E3E6', '#EADFEE', '#F5E8DE', '#E3ECEC', '#F0E0E8', '#ECE6DD', '#E6E2F0', '#F4E2E2'];
function tone(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return TONES[h % TONES.length]; }

/* ===== ロック画面 ===== */
$('lockForm').addEventListener('submit', function (e) {
  e.preventDefault();
  var pin = $('pinInput').value.trim();
  if (!pin) return;
  load(pin);
});
function showLock(msg) {
  $('lock').classList.remove('hidden'); $('app').classList.add('hidden'); $('tabs').classList.add('hidden');
  $('lockErr').textContent = msg || ''; $('pinInput').value = ''; closeModal();
}
function load(pin, tries) {
  tries = tries || 0;
  $('lockErr').textContent = '読み込み中…';
  var saved = !!LS.get('pin', '');
  // 保存済みのPINで開くときは、ロック画面ではなく「読み込み中」を表示
  if (saved && !S.items.length) showLoading(true);
  return call('apiGetAll', pin).then(function (r) {
    if (!r.ok) {
      var wrong = r.error === 'BAD_PIN' || r.error === 'LOCKED' || /PIN/.test(r.error || '');
      if (!wrong && tries < 2) { return wait(1500).then(function () { return load(pin, tries + 1); }); }
      showLoading(false);
      if (wrong) { LS.del('pin'); S.pin = ''; }
      showLock(r.error === 'LOCKED' ? '入力の失敗が続いたため、10分ほどお待ちください' : wrong ? 'PINが違います' : '読み込みに失敗しました。もう一度お試しください');
      if (!wrong) $('pinInput').value = pin;
      return;
    }
    showLoading(false);
    S.pin = pin; LS.set('pin', pin);
    applyData(r);
    $('lock').classList.add('hidden'); $('app').classList.remove('hidden'); $('tabs').classList.remove('hidden');
    render();
  }).catch(function () {
    if (tries < 2) return wait(2000).then(function () { return load(pin, tries + 1); });
    showLoading(false);
    showLock('読み込みに失敗しました。通信状態を確認して、もう一度「開く」を押してください');
    $('pinInput').value = pin;
  });
}
function wait(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function showLoading(on) {
  var el = $('loadingCover');
  if (!el) { el = document.createElement('div'); el.id = 'loadingCover'; el.className = 'loadingcover hidden'; el.innerHTML = '<div><b>読み込み中…</b><span>ライブラリを準備しています</span></div>'; document.body.appendChild(el); }
  el.classList.toggle('hidden', !on);
  if (on) { $('lock').classList.add('hidden'); }
}
function applyData(r) {
  S.items = r.items || []; S.favP = r.favPerformers || []; S.folderMap = r.folderMap || {}; S.faces = r.faces || {}; S.tagRules = (r.tagRules && r.tagRules.rules) || []; S._at = {}; S.wikiPages = r.wikiPages || {}; S.yomi = r.yomi || {}; S.lastImport = r.lastImport || '';
  S.hasDmm = !!r.hasDmm; S.urls = r.searchUrls || {}; S.urls.unext = 'https://app.hnext.jp/search?freeword={q}'; // H-NEXTの検索ページ
}

/* ===== データの更新 ===== */
function getItem(id) { for (var i = 0; i < S.items.length; i++) if (S.items[i].id === id) return S.items[i]; return null; }
function update(id, patch) {
  var it = getItem(id); if (!it) return;
  Object.keys(patch).forEach(function (k) { it[k] = patch[k]; });
  render(); if (S.detailId === id) renderDetail();
  call('apiUpdate', S.pin, id, patch).then(function (r) {
    if (!r.ok) { if (r.error === 'PIN' || r.error === 'LOCKED') showLock('もう一度PINを入力してください'); else toast('保存できませんでした'); }
  }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
}

/* ===== 絞り込み ===== */
var NAV_TOP = [['all', 'すべて'], ['appFav', '★ お気に入り'], ['history', '視聴履歴'], ['series', 'シリーズ'], ['performers', '出演者']];
var NAV_F = [['bought', '購入済み すべて'], ['mylist', 'マイリスト'], ['fav', 'お気に入り']];
var NAV_U = [['bought', '購入済み'], ['mylist', 'マイリスト（見放題）']];
function baseItems(v) {
  var a = S.items;
  if (v.t === 'appFav') return a.filter(function (i) { return i.appFav; });
  if (v.t === 'watched') return a.filter(function (i) { return i.watched; });
  if (v.t === 'svc') return a.filter(function (i) { return i.service === v.s && hasList(i, v.f); });
  if (v.t === 'svcAll') return a.filter(function (i) { return i.service === v.s; });
  if (v.t === 'performer') return a.filter(function (i) { return splitNames(i.actresses).indexOf(v.name) >= 0; });
  if (v.t === 'seriesOne') return a.filter(function (i) { return seriesOf(i) === v.name; });
  if (v.t === 'noActor') return a.filter(function (i) { return !i.actresses; });
  if (v.t === 'tag') return a.filter(function (i) { return allTags(i).indexOf(v.name) >= 0; });
  if (v.t === 'history') return a.filter(function (i) { return !!i.playedAt; });
  if (v.t === 'soon') return a.filter(function (i) { var d = daysLeft(i); return d !== null && d <= 7; });
  return a;
}
/* ===== 自動タグ（タイトルのキーワードで付くタグ） ===== */
// ルールは [{ words: ['人妻','若妻'], tag: '人妻' }, ...]。作品ごとに結果を覚えておく
function autoTags(i) {
  var rules = S.tagRules || [];
  if (!rules.length && !i.genres) return [];
  S._at = S._at || {};
  var key = i.id + '|' + (i.title || '') + '|' + (i.tags || '') + '|' + (i.genres || '');
  if (S._at[key]) return S._at[key];
  var t = norm(i.title), manual = splitNames(i.tags), out = [];
  splitNames(i.genres).forEach(function (g) { if (out.indexOf(g) < 0 && manual.indexOf(g) < 0) out.push(g); }); // H-NEXTのタグ
  rules.forEach(function (r) {
    if (!r.tag || out.indexOf(r.tag) >= 0 || manual.indexOf(r.tag) >= 0) return;
    if ((r.words || []).some(function (w) { var k = norm(w); return k && t.indexOf(k) >= 0; })) out.push(r.tag);
  });
  return (S._at[key] = out);
}
function allTags(i) { return splitNames(i.tags).concat(autoTags(i)); }
function matchTags(i) {
  if (!S.tagSel || !S.tagSel.length) return true;
  var at = allTags(i);
  return S.tagSel.every(function (t) { return at.indexOf(t) >= 0; });
}
function matchQ(i, q) {
  if (!q) return true;
  var hay = [i.title, i.actresses, i.cid, hinban(i), i.tags, autoTags(i).join(' '), i.maker, seriesOf(i), i.memo].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every(function (w) { return hay.indexOf(w) >= 0; });
}
function sortItems(a) {
  var s = S.sort;
  return a.slice().sort(function (x, y) {
    if (s === 'end') {
      var dx = daysLeft(x), dy = daysLeft(y);
      if (dx === null && dy === null) return (y.addedAt || '').localeCompare(x.addedAt || '');
      if (dx === null) return 1; if (dy === null) return -1; return dx - dy;
    }
    if (s === 'title') return (x.title || '').localeCompare(y.title || '', 'ja');
    if (s === 'release') return (y.releaseDate || '').localeCompare(x.releaseDate || '');
    return (y.addedAt || '').localeCompare(x.addedAt || '');
  });
}
function count(v) { return baseItems(v).length; }
function sameView(a, b) { return a.t === b.t && a.s === b.s && a.f === b.f && a.name === b.name; }

/* ===== メニュー ===== */
function renderSide() {
  var h = '<div class="brand">' + MARK(34, 24) + '<div class="brand-txt"><span class="wordmark" style="font-size:19px">ANGEL KISS</span><span class="kana">エンジェルキッス</span></div></div>';
  NAV_TOP.forEach(function (n) {
    var v = { t: n[0] }; var c = n[0] === 'series' ? seriesGroups().filter(function (g) { return g.total >= SERIES_MIN; }).length : n[0] === 'performers' ? performers().length : count(v);
    h += navBtn(v, n[1], c, '');
  });
  h += '<div class="grp">' + svcBadge('FANZA') + '</div>';
  NAV_F.forEach(function (n) { var v = { t: 'svc', s: 'FANZA', f: n[0] }; h += navBtn(v, n[1], count(v), 'sub'); });
  h += '<div class="grp">' + svcBadge('UNEXT') + '</div>';
  NAV_U.forEach(function (n) { var v = { t: 'svc', s: 'UNEXT', f: n[0] }; h += navBtn(v, n[1], count(v), 'sub'); });
  h += '<div class="side-foot"><button class="nav" data-act="random">' + ICON.dice + '今日の1本<span></span></button>' +
    '<button class="nav" data-act="settings">設定<span></span></button>' +
    '<div class="small">最終取り込み：' + (S.lastImport ? esc(new Date(S.lastImport).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })) : 'まだありません') + '</div></div>';
  $('side').innerHTML = h;
}
function navBtn(v, label, c, cls) {
  var on = sameView(S.view, v) ? ' on' : '';
  return '<button class="nav ' + cls + on + '" data-act="view" data-v="' + esc(JSON.stringify(v)) + '">' + esc(label) + '<span>' + c + '</span></button>';
}
function renderTabs() {
  var t = S.view.t;
  var lib = ['series', 'performers', 'performer', 'seriesOne'].indexOf(t) < 0;
  var tabs = [
    ['lib', 'ライブラリ', ICON.grid, lib], ['series', 'シリーズ', ICON.series, t === 'series' || t === 'seriesOne'],
    ['performers', '出演者', ICON.person, t === 'performers' || t === 'performer'],
    ['random', '今日の1本', ICON.dice.replace('width="18" height="18"', 'width="22" height="22"'), false], ['settings', '設定', ICON.gear, false]
  ];
  $('tabs').innerHTML = tabs.map(function (x) {
    return '<button class="' + (x[3] ? 'on' : '') + '" data-act="tab" data-k="' + x[0] + '">' + x[2] + esc(x[1]) + '</button>';
  }).join('');
}
function mobileNav() {
  var t = S.view.t;
  if (['series', 'performers', 'performer', 'seriesOne', 'noActor', 'soon'].indexOf(t) >= 0) return '';
  var seg = S.seg;
  var h = '<div class="mobile-only"><div class="seg" role="group" aria-label="サービスの切り替え">' +
    ['all', 'FANZA', 'UNEXT'].map(function (k) {
      var cls = (seg === k ? 'on ' : '') + (k === 'FANZA' ? 'F' : k === 'UNEXT' ? 'U' : '');
      return '<button class="' + cls + '" data-act="seg" data-k="' + k + '">' + (k === 'all' ? 'すべて' : svcName(k)) + '</button>';
    }).join('') + '</div><div class="chiprow">';
  var list = seg === 'all' ? [[{ t: 'all' }, 'すべて'], [{ t: 'appFav' }, '★ お気に入り'], [{ t: 'history' }, '視聴履歴']]
    : (seg === 'FANZA' ? NAV_F : NAV_U).map(function (n) { return [{ t: 'svc', s: seg, f: n[0] }, n[1]]; });
  h += list.map(function (x) {
    return '<button class="' + (sameView(S.view, x[0]) ? 'on' : '') + '" data-act="view" data-v="' + esc(JSON.stringify(x[0])) + '">' + esc(x[1]) + '</button>';
  }).join('');
  return h + '</div></div>';
}

/* ===== 一覧 ===== */
function viewTitle() {
  var v = S.view;
  if (v.t === 'svc') {
    var n = (v.s === 'FANZA' ? NAV_F : NAV_U).filter(function (x) { return x[0] === v.f; })[0];
    return svcName(v.s) + ' ' + (n ? n[1] : '');
  }
  return { all: 'すべての作品', appFav: '★ お気に入り', history: '視聴履歴', watched: '視聴済み', performer: v.name, seriesOne: v.name, tag: 'タグ：' + v.name, noActor: '出演者が未登録の作品', soon: 'まもなく配信終了' }[v.t] || '';
}
function render() {
  renderSide(); renderTabs();
  $('app').classList.toggle('blur', S.blur);
  var t = S.view.t;
  if (t === 'performers' || t === 'series') { S.selMode = false; S.sel = {}; renderBulkBar(); }
  if (t === 'performers') return renderPerformers();
  if (t === 'series') return renderSeries();
  if (t === 'history') return renderHistory();
  renderList();
}
function topBar(title, placeholder, extra) {
  return '<div class="top"><h1>' + esc(title) + '</h1>' +
    '<span class="search qwrap' + (S.q ? ' has' : '') + '"><input id="q" class="inp" type="search" aria-label="検索" placeholder="' + esc(placeholder) + '" value="' + esc(S.q) + '">' +
    '<button type="button" class="qclear" data-act="qclear" aria-label="検索の文字を消す">×</button></span>' + (extra || '') + '</div>';
}
// 一覧の上のタグのボタン（作品数の多い順。複数選ぶと「全部を含む作品」に絞り込み）
// 並べるのはタイトルから自動で付いたタグだけ。ふだんは閉じていて「タグで絞り込む」で開く
function tagChipsHtml(list) {
  var cnt = {};
  list.forEach(function (i) { autoTags(i).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
  var sel = S.tagSel || [];
  sel.forEach(function (t) { if (!cnt[t]) cnt[t] = 0; });
  var tags = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a] || a.localeCompare(b, 'ja'); });
  if (!tags.length) return '';
  var head = '<div class="tagbar"><button class="tchip toggle' + (S.tagOpen ? ' open' : '') + '" data-act="tagopen" aria-expanded="' + !!S.tagOpen + '">タグで絞り込む' + (sel.length ? '（' + sel.length + '）' : '') + ' <span aria-hidden="true">' + (S.tagOpen ? '▴' : '▾') + '</span></button>';
  if (!S.tagOpen) {
    // 閉じているときは、選んでいるタグだけ表示
    return head + sel.map(function (t) { return '<button class="tchip on" data-act="tagsel" data-name="' + esc(t) + '">' + esc(t) + ' ×</button>'; }).join('') +
      (sel.length ? '<button class="tchip clear" data-act="tagclear">解除</button>' : '') + '</div>';
  }
  var max = S.tagMore ? tags.length : 20;
  return head + (sel.length ? '<button class="tchip clear" data-act="tagclear">解除</button>' : '') +
    tags.slice(0, max).map(function (t) {
      var on = sel.indexOf(t) >= 0;
      return '<button class="tchip' + (on ? ' on' : '') + '" data-act="tagsel" data-name="' + esc(t) + '" aria-pressed="' + on + '">' + esc(t) + '<small>' + cnt[t] + '</small></button>';
    }).join('') +
    (tags.length > 20 ? '<button class="tchip more" data-act="tagmore">' + (S.tagMore ? '閉じる' : 'もっと見る（' + (tags.length - 20) + '）') + '</button>' : '') + '</div>';
}
function renderList() {
  var v = S.view;
  var before = baseItems(v).filter(function (i) { return matchQ(i, S.q); });
  var items = sortItems(before.filter(matchTags));
  var h = mobileNav();
  var sortSel = '<select id="sort" class="inp" aria-label="並び替え">' +
    [['added', '追加日が新しい順'], ['end', '配信終了が近い順'], ['release', '発売日が新しい順'], ['title', 'タイトル順']].map(function (o) { return window.innerWidth < 1250 ? [o[0], o[1].replace('が新しい順', '順').replace('が近い順', '順')] : o; }).map(function (o) {
      return '<option value="' + o[0] + '"' + (S.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('') + '</select>';
  h += topBar(viewTitle(), window.innerWidth < 1250 ? 'タイトル・出演者で検索' : 'タイトル・出演者・品番で検索', '<button class="btn' + (S.selMode ? ' pri' : '') + '" data-act="selmode">' + (S.selMode ? '選択を終える' : 'まとめて操作') + '</button><button class="btn" data-act="random">' + ICON.dice + '今日の1本</button><button class="btn" data-act="reco">おすすめの5本</button>' + sortSel);
  S.visibleIds = items.slice(0, S.limit || 120).map(function (x) { return x.id; });
  if (v.t !== 'tag') h += tagChipsHtml(before);

  if (v.t === 'performer') {
    var fav = S.favP.indexOf(v.name) >= 0;
    h += '<div class="opts" style="margin-bottom:14px">' +
      '<button class="btn ghost favbtn' + (fav ? ' on' : '') + '" data-act="pfav" data-name="' + esc(v.name) + '">' + ICON.star(fav) + (fav ? 'お気に入りの出演者' : '出演者をお気に入りに追加') + '</button>' +
      '<button class="btn ghost" data-act="search" data-kind="fanza" data-q="' + esc(v.name) + '">FANZAで探す</button>' +
      '<button class="btn ghost" data-act="search" data-kind="unext" data-q="' + esc(v.name) + '">U-NEXTで探す</button>' +
      '<button class="btn ghost" data-act="view" data-v="' + esc(JSON.stringify({ t: 'performers' })) + '">出演者一覧に戻る</button>' +
      '<button class="btn ghost" data-act="setwiki" data-name="' + esc(v.name) + '">' + ((S.wikiPages || {})[v.name] ? 'wikiページ：登録済み' : 'wikiページを設定') + '</button>' +
      '<button class="btn ghost" data-act="setyomi" data-name="' + esc(v.name) + '">ふりがな：' + esc(toHira(yomiOf(v.name)) || '未設定') + '</button>' +
      '<button class="btn ghost" data-act="renperf" data-name="' + esc(v.name) + '">名前を変更</button>' +
      '<button class="btn ghost danger" data-act="delperf" data-name="' + esc(v.name) + '">出演者を削除</button></div>';
  }
  if ((v.t === 'svc' && v.s === 'FANZA' && v.f === 'mylist') || v.t === 'tag') {
    var tagCount = {};
    S.items.forEach(function (i) {
      if (i.service === 'FANZA' && hasList(i, 'mylist')) splitNames(i.tags).forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; });
    });
    var tagNames = Object.keys(tagCount).sort(function (a, b) { return a.localeCompare(b, 'ja'); });
    if (tagNames.length) {
      h += '<div class="chiprow" style="flex-wrap:wrap">' +
        '<button class="' + (v.t === 'svc' ? 'on' : '') + '" data-act="view" data-v="' + esc(JSON.stringify({ t: 'svc', s: 'FANZA', f: 'mylist' })) + '">すべてのリスト</button>' +
        tagNames.map(function (t) {
          return '<button class="' + (v.t === 'tag' && v.name === t ? 'on' : '') + '" data-act="view" data-v="' + esc(JSON.stringify({ t: 'tag', name: t })) + '">' + esc(t) + '（' + tagCount[t] + '）</button>';
        }).join('') + '</div>';
    }
  }
  if (v.t === 'seriesOne') {
    h += '<div class="opts" style="margin-bottom:14px">' +
      '<button class="btn ghost" data-act="search" data-kind="fanza" data-q="' + esc(v.name) + '">FANZAで探す</button>' +
      '<button class="btn ghost" data-act="search" data-kind="unext" data-q="' + esc(v.name) + '">U-NEXTで探す</button>' +
      '<button class="btn ghost" data-act="view" data-v="' + esc(JSON.stringify({ t: 'series' })) + '">シリーズ一覧に戻る</button>' +
      '<button class="btn ghost" data-act="renseries" data-name="' + esc(v.name) + '">名前を変更</button>' +
      '<button class="btn ghost danger" data-act="delseries" data-name="' + esc(v.name) + '">シリーズを削除</button></div>';
  }
  if (v.t === 'all' || (v.t === 'svc' && v.s === 'UNEXT')) {
    var soon = count({ t: 'soon' });
    if (soon) h += '<div class="banner red"><span>まもなく配信終了する作品が ' + soon + '件 あります</span><button data-act="view" data-v="' + esc(JSON.stringify({ t: 'soon' })) + '">確認する</button></div>';
  }
  if (!S.items.length) {
    h += '<div class="empty"><b>まだ作品がありません</b><div>iPhoneやiPadのSafariで購入済みページやマイリストを開き、共有ボタンから「エンジェルキッスに取り込む」を選んでください。</div></div>';
  } else if (!items.length) {
    h += '<div class="empty"><div>' + (S.q || (S.tagSel || []).length ? 'ライブラリには見つかりませんでした' : 'この分類の作品はまだありません') + '</div>' +
      (S.q ? '<div class="row"><button class="btn" data-act="search" data-kind="fanza" data-q="' + esc(S.q) + '">FANZAで探す</button><button class="btn" data-act="search" data-kind="unext" data-q="' + esc(S.q) + '">U-NEXTで探す</button></div>' : '') + '</div>';
  } else {
    h += '<div class="grid">' + items.slice(0, S.limit || 120).map(cardHtml).join('') + '</div>';
    if (items.length > (S.limit || 120)) h += '<div class="empty"><button class="btn ghost" data-act="more">さらに表示（残り ' + (items.length - (S.limit || 120)) + '件）</button></div>';
  }
  paintMain(h);
  bindTop();
  renderBulkBar();
}
function renderBulkBar() {
  var bar = $('bulkbar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'bulkbar'; bar.className = 'bulkbar'; document.body.appendChild(bar); }
  $('main').style.paddingBottom = S.selMode ? '230px' : '';
  if (!S.selMode) { bar.classList.add('hidden'); bar.innerHTML = ''; return; }
  bar.classList.remove('hidden');
  var n = Object.keys(S.sel).length;
  var keep = $('binput') ? $('binput').value : '';
  var ser = S.bulkKind === 'series';
  bar.innerHTML = '<div class="bulkrow"><span class="seg2"><button class="' + (ser ? '' : 'on') + '" data-act="bulkkind" data-k="performer">出演者</button><button class="' + (ser ? 'on' : '') + '" data-act="bulkkind" data-k="series">シリーズ</button></span><b>' + n + '件を選択中</b>' +
    '<button class="btn ghost" data-act="selall">表示中をすべて選択</button><button class="btn ghost" data-act="selnone">選択を解除</button></div>' +
    '<form class="addrow" data-form="bulkadd"><input class="inp" id="binput" name="v" autocomplete="off" placeholder="' + (ser ? '選んだ作品に付けるシリーズ名（今の名前は上書きされます）' : '選んだ作品に追加する出演者名') + '" aria-label="まとめて登録する名前" value="' + esc(keep) + '">' +
    '<button class="btn pri" type="submit"' + (n ? '' : ' disabled') + '>' + n + (ser ? '件に設定' : '件に追加') + '</button></form>' +
    '<div class="sugg" id="bsugg"></div>' +
    '<div class="bulkdel"><button type="button" class="btn ghost danger" data-act="bulkdel"' + (n ? '' : ' disabled') + '>選んだ' + n + '件を削除</button></div>';
  if (ser) bindSuggest($('binput'), $('bsugg'), [], 'bulkpick', seriesNames, 'よく使うシリーズ：');
  else bindSuggest($('binput'), $('bsugg'), [], 'bulkpick');
}
// まとめて登録（シリーズ）：選んだ作品のシリーズ名を上書き
function bulkSetSeries(name) {
  var ids = Object.keys(S.sel);
  name = String(name || '').trim();
  if (!ids.length || !name) return;
  ids.forEach(function (id) { var it = getItem(id); if (it) it.seriesManual = name; });
  call('apiBulkSetSeries', S.pin, ids, name).then(function (r) {
    if (r.ok) toast(ids.length + '件をシリーズ「' + name + '」にしました'); else toast(r.error || '保存できませんでした');
  }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
  S.sel = {}; S.selMode = false; render();
}
// シリーズ名の変更（to が空なら削除）
function renameSeries(from, to) {
  S.items.forEach(function (i) { if (seriesOf(i) === from) i.seriesManual = to || '-'; });
  if (S.view.t === 'seriesOne') { if (to) S.view.name = to; else S.view = { t: 'series' }; }
  render();
  call('apiRenameSeries', S.pin, from, to || '').then(function (r) {
    toast(r.ok ? (to ? 'シリーズ名を「' + to + '」に変更しました（' + r.updated + '件）' : 'シリーズ「' + from + '」を削除しました（作品は残っています）') : (r.error || '保存できませんでした'));
  }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
}
// 出演者名の変更（to が空なら削除）
function renamePerformer(from, to) {
  S.items.forEach(function (i) {
    var cur = splitNames(i.actresses); var k = cur.indexOf(from); if (k < 0) return;
    cur.splice(k, 1); if (to && cur.indexOf(to) < 0) cur.splice(k, 0, to);
    i.actresses = joinNames(cur);
  });
  var fk = S.favP.indexOf(from);
  if (fk >= 0) { S.favP.splice(fk, 1); if (to && S.favP.indexOf(to) < 0) S.favP.push(to); }
  if (S.faces[from]) { if (to && !S.faces[to]) S.faces[to] = S.faces[from]; delete S.faces[from]; }
  if (S.view.t === 'performer') { if (to) S.view.name = to; else S.view = { t: 'performers' }; }
  render();
  call('apiRenamePerformer', S.pin, from, to || '').then(function (r) {
    toast(r.ok ? (to ? '「' + from + '」を「' + to + '」に変更しました（' + r.updated + '件）' : '「' + from + '」を削除しました（作品は残っています）') : (r.error || '保存できませんでした'));
    if (r.ok) load(S.pin);
  }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
}
function bulkAdd(names) {
  var ids = Object.keys(S.sel);
  if (!ids.length || !names.length) return;
  ids.forEach(function (id) {
    var it = getItem(id); if (!it) return;
    var cur = splitNames(it.actresses);
    names.forEach(function (n) { if (cur.indexOf(n) < 0) cur.push(n); });
    it.actresses = joinNames(cur);
  });
  call('apiBulkAddActress', S.pin, ids, names).then(function (r) {
    if (r.ok) toast(ids.length + '件に「' + names.join('、') + '」を追加しました'); else toast(r.error || '保存できませんでした');
  }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
  S.sel = {}; S.selMode = false; render();
}
function cardHtml(i) {
  var d = daysLeft(i);
  var tags = '';
  if (i.service === 'FANZA') {
    if (hasList(i, 'mylist')) tags += '<span class="tag m">マイリスト</span>';
    if (hasList(i, 'fav')) tags += '<span class="tag f">お気に入り</span>';
    if (!tags && hasList(i, 'bought')) tags = '<span class="tag b">購入済み</span>';
  } else {
    if (hasList(i, 'bought')) tags += '<span class="tag b">購入済み</span>';
    if (hasList(i, 'mylist')) tags += '<span class="tag m">見放題</span>';
  }
  return '<article class="card' + (S.selMode && S.sel[i.id] ? ' selected' : '') + '">' +
    '<button class="thumb" data-act="open" data-id="' + esc(i.id) + '" aria-label="' + esc(i.title || '作品') + 'の詳細" style="background:' + tone(i.id) + '">' +
    (i.thumb ? '<img loading="lazy" src="' + esc(i.thumb) + '" alt="" referrerpolicy="no-referrer">' : '') +
    (S.selMode ? '<span class="selmark' + (S.sel[i.id] ? ' on' : '') + '" aria-label="' + (S.sel[i.id] ? '選択中' : '未選択') + '">' + (S.sel[i.id] ? ICON.check : '') + '</span>' : '') +
    (d !== null ? '<span class="days' + (d <= 7 ? ' soon' : '') + '">' + (d === 0 ? '今日まで' : 'あと' + d + '日') + '</span>' : '') +
    '</button><div class="cbody"><button class="ctitle" data-act="open" data-id="' + esc(i.id) + '" title="' + esc(i.title) + '">' + esc(shortTitle(i.title)) + '</button>' +
    '<button class="star" data-act="fav" data-id="' + esc(i.id) + '" aria-label="' + (i.appFav ? 'お気に入りを外す' : 'お気に入りに追加') + '">' + ICON.star(i.appFav) + '</button>' +
    '<div class="cmeta">' + svcBadge(i.service) + tags + '</div></div></article>';
}
// 画面を描き直す。検索中は上の帯（検索窓）をそのまま残し、それ以外だけ入れ替える
// （検索窓を作り直すと、日本語の変換中の文字が勝手に確定されてしまうため）
function paintMain(h) {
  var main = $('main');
  var oldTop = main.querySelector('.top');
  if (!S.searchOnly || !oldTop || !$('q')) { main.innerHTML = h; return; }
  var tmp = document.createElement('div');
  tmp.innerHTML = h;
  var newTop = tmp.querySelector('.top');
  if (!newTop || newTop.parentNode !== tmp) { main.innerHTML = h; return; }
  Array.prototype.slice.call(main.childNodes).forEach(function (n) { if (n !== oldTop) main.removeChild(n); });
  var before = true;
  Array.prototype.slice.call(tmp.childNodes).forEach(function (n) {
    if (n === newTop) { before = false; return; }
    if (before) main.insertBefore(n, oldTop); else main.appendChild(n);
  });
}
function bindTop() {
  var q = $('q');
  if (q && !q.getAttribute('data-bound')) {
    q.setAttribute('data-bound', '1');
    var composing = false;
    var run = function () {
      S.q = q.value; S.limit = 0;
      q.parentNode.classList.toggle('has', !!q.value);
      clearTimeout(bindTop._t);
      bindTop._t = setTimeout(function () { S.searchOnly = true; try { render(); } finally { S.searchOnly = false; } }, 300);
    };
    q.addEventListener('compositionstart', function () { composing = true; });
    q.addEventListener('compositionend', function () { composing = false; run(); });
    q.addEventListener('input', function (e) {
      if (composing || e.isComposing) return; // 変換中は待つ
      run();
    });
  }
  var s = $('sort');
  if (s && !s.getAttribute('data-bound')) { s.setAttribute('data-bound', '1'); s.addEventListener('change', function () { S.sort = s.value; render(); }); }
  var ss = $('ssort');
  if (ss) ss.setAttribute('data-bound', '1');
}

/* ===== 視聴履歴 ===== */
function recordPlay(id) {
  var it = getItem(id); if (!it) return;
  it.playedAt = new Date().toISOString(); it.playCount = (it.playCount || 0) + 1;
  call('apiPlayed', S.pin, id).catch(function () {});
}
function dayLabel(d) {
  var t = new Date(); t.setHours(0, 0, 0, 0);
  var x = new Date(d); x.setHours(0, 0, 0, 0);
  var diff = Math.round((t - x) / 86400000);
  if (diff === 0) return '今日';
  if (diff === 1) return '昨日';
  return (x.getFullYear() !== t.getFullYear() ? x.getFullYear() + '年' : '') + (x.getMonth() + 1) + '月' + x.getDate() + '日';
}
function renderHistory() {
  var list = baseItems({ t: 'history' }).filter(function (i) { return matchQ(i, S.q); })
    .sort(function (a, b) { return String(b.playedAt).localeCompare(String(a.playedAt)); });
  var h = mobileNav() + topBar('視聴履歴', 'タイトル・出演者で検索', '');
  if (!list.length) {
    h += '<div class="empty">' + (S.q ? '見つかりませんでした' : 'まだ履歴がありません。作品の詳細画面で「再生」を押すと、ここに記録されます。') + '</div>';
  } else {
    var last = '';
    list.forEach(function (i) {
      var d = new Date(i.playedAt), lab = dayLabel(d);
      if (lab !== last) { h += (last ? '</div>' : '') + '<h2 class="hday">' + esc(lab) + '</h2><div class="hlist">'; last = lab; }
      var tm = ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
      h += '<div class="hrow">' +
        '<button class="hthumb" data-act="open" data-id="' + esc(i.id) + '" aria-label="' + esc(i.title || '作品') + 'の詳細" style="background:' + tone(i.id) + '">' + (i.thumb ? '<img loading="lazy" src="' + esc(i.thumb) + '" alt="" referrerpolicy="no-referrer">' : '') + '</button>' +
        '<button class="hbody" data-act="open" data-id="' + esc(i.id) + '"><span class="htitle">' + esc(shortTitle(i.title)) + '</span>' +
        '<span class="hmeta">' + tm + '　' + svcName(i.service) + (i.playCount > 1 ? '　' + i.playCount + '回目' : '') + (i.actresses ? '　' + esc(splitNames(i.actresses).join('・')) : '') + '</span></button>' +
        '<button class="hdel" data-act="unplay" data-id="' + esc(i.id) + '" aria-label="履歴から消す">×</button></div>';
    });
    h += '</div>';
  }
  paintMain(h);
  bindTop();
}

/* ===== 出演者の五十音タブ ===== */
var PTABS = [['all', 'すべて'], ['fav', '★'], ['a', 'あ'], ['ka', 'か'], ['sa', 'さ'], ['ta', 'た'], ['na', 'な'], ['ha', 'は'], ['ma', 'ま'], ['ya', 'や'], ['ra', 'ら'], ['wa', 'わ'], ['etc', '英数・他']];
var KANA_ROWS = { a: 'アイウエオァィゥェォヴ', ka: 'カキクケコヵヶ', sa: 'サシスセソ', ta: 'タチツテトッ', na: 'ナニヌネノ', ha: 'ハヒフヘホ', ma: 'マミムメモ', ya: 'ヤユヨャュョ', ra: 'ラリルレロ', wa: 'ワヲンヮ' };
function toKata(s) { return String(s || '').replace(/[ぁ-ゖ]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) + 0x60); }); }
function toHira(s) { return String(s || '').replace(/[ァ-ヶ]/g, function (c) { return c === 'ヴ' || c === 'ヵ' || c === 'ヶ' ? c : String.fromCharCode(c.charCodeAt(0) - 0x60); }); }
function isKanaName(n) { return /^[ぁ-ゖァ-ヺー・･\s　]+$/.test(n); }
function yomiOf(name) {
  if (S.yomi && S.yomi[name]) return S.yomi[name];
  if (isKanaName(name)) return toKata(name);
  return '';
}
function kanaRow(y) {
  var c = toKata(String(y || '').replace(/^[\s　・]+/, '')).charAt(0);
  if (!c) return 'etc';
  c = c.normalize('NFD').charAt(0); // ガ→カ、パ→ハ
  for (var k in KANA_ROWS) if (KANA_ROWS[k].indexOf(c) >= 0) return k;
  return 'etc';
}
// ふりがなが無い出演者（漢字を含む名前）に、辞書で読み方を推測して付ける（1回だけ・新しい人だけ）
function ensureYomi() {
  // 端末で辞書を読み込むと重くて画面が固まるため、自動では行わない（ふりがなは保存済みのものを使う）
  if (!S._yomiManual) return;
  if (S._yomiBusy || S._yomiDone) return;
  var need = performers().map(function (p) { return p.name; }).filter(function (n) { return !(S.yomi || {})[n] && !isKanaName(n) && /[^\x00-\x7F]/.test(n); });
  if (!need.length) { S._yomiDone = true; return; }
  S._yomiBusy = true;
  var base = 'https://jab-oita-dev-design.github.io/ak-assets/kuromoji/';
  var done = function () { S._yomiBusy = false; S._yomiDone = true; if (S.view.t === 'performers') render(); };
  var go = function () {
    window.kuromoji.builder({ dicPath: base + 'dict/' }).build(function (err, tk) {
      if (err || !tk) { done(); return; }
      var map = {};
      need.forEach(function (n) {
        var y = tk.tokenize(n).map(function (t) { return t.reading && t.reading !== '*' ? t.reading : t.surface_form; }).join('');
        y = toKata(y).replace(/\s+/g, '');
        if (y) { map[n] = y; S.yomi[n] = y; }
      });
      if (Object.keys(map).length) call('apiSetYomi', S.pin, map).catch(function () {});
      done();
    });
  };
  if (window.kuromoji) { go(); return; }
  var sc = document.createElement('script');
  sc.src = base + 'kuromoji.js';
  sc.onload = go; sc.onerror = done;
  document.head.appendChild(sc);
}

/* ===== 出演者 ===== */
function performers() {
  var map = {};
  S.items.forEach(function (i) {
    splitNames(i.actresses).forEach(function (n) {
      if (!map[n]) map[n] = { name: n, count: 0, F: 0, U: 0 };
      map[n].count++; map[n][i.service === 'FANZA' ? 'F' : 'U']++;
    });
  });
  return Object.keys(map).map(function (k) { return map[k]; });
}
// 出演者の顔写真に使う画像（自分で選んだ作品 → 単独出演の作品 → 出演作品 の順）
function faceFor(name) {
  var pick = S.faces && S.faces[name] ? getItem(S.faces[name]) : null;
  if (pick && pick.thumb) return pick.thumb;
  var solo = null, any = null;
  S.items.forEach(function (i) {
    if (!i.thumb || solo) return;
    var ns = splitNames(i.actresses);
    if (ns.indexOf(name) < 0) return;
    if (ns.length === 1) solo = i; else if (!any) any = i;
  });
  return (solo || any || {}).thumb || '';
}
function renderPerformers() {
  ensureYomi();
  var all = performers();
  var tab = S.q ? 'all' : (S.ptab || 'all');
  var list = all.filter(function (p) {
    if (S.q) return p.name.toLowerCase().indexOf(S.q.toLowerCase()) >= 0;
    if (tab === 'all') return true;
    if (tab === 'fav') return S.favP.indexOf(p.name) >= 0;
    return kanaRow(yomiOf(p.name)) === tab;
  });
  var sort = S.psort || 'count';
  list.sort(function (a, b) {
    if (tab !== 'all') return yomiOf(a.name).localeCompare(yomiOf(b.name), 'ja') || a.name.localeCompare(b.name, 'ja'); // 五十音タブの中はふりがな順
    var fa = S.favP.indexOf(a.name) >= 0, fb = S.favP.indexOf(b.name) >= 0;
    if (fa !== fb) return fa ? -1 : 1;
    if (sort === 'name') return a.name.localeCompare(b.name, 'ja');
    return b.count - a.count;
  });
  var sel = '<select id="psort" class="inp" aria-label="並び替え"><option value="count"' + (sort === 'count' ? ' selected' : '') + '>作品数が多い順</option><option value="name"' + (sort === 'name' ? ' selected' : '') + '>名前順</option></select>';
  var h = topBar('出演者', '出演者名で検索', sel);
  // 五十音タブは検索欄と同じく、上に固定（スクロールしても付いてくる）
  h = h.slice(0, -6) + '<div class="ptabs" role="tablist" aria-label="五十音">' + PTABS.map(function (k) {
    var n = k[0] === 'all' ? all.length : k[0] === 'fav' ? all.filter(function (p) { return S.favP.indexOf(p.name) >= 0; }).length : all.filter(function (p) { return kanaRow(yomiOf(p.name)) === k[0]; }).length;
    return '<button class="ptab' + (tab === k[0] ? ' on' : '') + (n ? '' : ' none') + '" role="tab" aria-selected="' + (tab === k[0]) + '" data-act="ptab" data-k="' + k[0] + '">' + esc(k[1]) + '</button>';
  }).join('') + '</div></div>';
  if (S._yomiBusy) h += '<p class="pnote">ふりがなを準備しています…（初回だけ少し時間がかかります）</p>';
  var none = count({ t: 'noActor' });
  if (!list.length) {
    h += '<div class="empty">' + (S.q ? '見つかりませんでした' : '出演者の情報がまだありません。DMMのAPIを設定するか、作品の詳細画面から追加してください。') + '</div>';
  } else {
    h += '<div class="pgrid">' + list.map(function (p) {
      var fav = S.favP.indexOf(p.name) >= 0;
      var mix = (p.F ? 'FANZA' : '') + (p.F && p.U ? '・' : '') + (p.U ? 'U-NEXT' : '');
      return '<button class="pcard" data-act="view" data-v="' + esc(JSON.stringify({ t: 'performer', name: p.name })) + '">' +
        (function () { var f = faceFor(p.name); return f ? '<span class="avatar face" aria-hidden="true" style="background:' + tone(p.name) + '"><img loading="lazy" src="' + esc(f) + '" alt="" referrerpolicy="no-referrer"></span>' : '<span class="avatar" aria-hidden="true" style="background:' + tone(p.name) + '">' + esc(p.name.charAt(0)) + '</span>'; })() +
        '<span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px"><span class="pname">' + esc(p.name) + (fav ? ICON.star(true).replace('aria-hidden="true"', 'role="img" aria-label="お気に入り"') : '') + '</span>' +
        '<span class="psub">作品 ' + p.count + '本　' + mix + '</span></span></button>';
    }).join('') + '</div>';
  }
  // 未登録のお知らせは一覧の一番下に
  if (none) h += '<div class="banner yel" style="margin-top:16px"><span>出演者が未登録の作品が ' + none + '件 あります。品番で総合wikiを検索できます</span><button data-act="view" data-v="' + esc(JSON.stringify({ t: 'noActor' })) + '">未登録の作品を見る</button></div>';
  paintMain(h);
  bindTop();
  $('psort').addEventListener('change', function (e) { S.psort = e.target.value; render(); });
}

/* ===== シリーズ ===== */
var SERIES_MIN = 5; // シリーズ一覧に出す最低本数
function seriesGroups() {
  var map = {};
  S.items.forEach(function (i) {
    var s = seriesOf(i); if (!s) return;
    (map[s] = map[s] || []).push(i);
  });
  return Object.keys(map).map(function (k) {
    var arr = map[k].slice().sort(function (a, b) {
      return (a.releaseDate || '').localeCompare(b.releaseDate || '') || (a.title || '').localeCompare(b.title || '', 'ja');
    });
    return { name: k, items: arr, total: arr.length };
  });
}
function renderSeries() {
  // 5本未満のシリーズは一覧に出さない（検索したときは出す）
  var list = seriesGroups().filter(function (g) { return S.q ? g.name.toLowerCase().indexOf(S.q.toLowerCase()) >= 0 : g.total >= SERIES_MIN; });
  var sort = S.ssort || 'count';
  list.sort(function (a, b) {
    if (sort === 'name') return a.name.localeCompare(b.name, 'ja');
    return b.total - a.total;
  });
  var sel = '<select id="ssort" class="inp" aria-label="並び替え"><option value="count"' + (sort === 'count' ? ' selected' : '') + '>作品数が多い順</option><option value="name"' + (sort === 'name' ? ' selected' : '') + '>名前順</option></select>';
  var h = topBar('シリーズ', 'シリーズ名で検索', sel);
  h += '<p style="margin:0 0 14px;font-size:13px;color:var(--muted)">作品情報から自動でまとめます（5本以上のシリーズを表示。それより少ないものは検索すると出ます）。詳細画面の「シリーズ名」で手動でも設定できます。</p>';
  if (!list.length) {
    h += '<div class="empty">シリーズの情報がまだありません。</div>';
  } else {
    h += '<div class="grid">' + list.map(function (g) {
      var first = g.items[0];
      return '<article class="card"><button class="thumb" data-act="view" data-v="' + esc(JSON.stringify({ t: 'seriesOne', name: g.name })) + '" aria-label="' + esc(g.name) + 'の作品一覧" style="background:' + tone(g.name) + '">' +
        (first.thumb ? '<img loading="lazy" src="' + esc(first.thumb) + '" alt="" referrerpolicy="no-referrer">' : '') +
        '<span class="badge-tl"><span class="svc" style="background:rgba(255,255,255,.94);color:#2B2326">全' + g.total + '本</span></span></button>' +
        '<div class="cbody" style="gap:8px"><span class="ctitle" style="font-size:14px;font-weight:700;padding-right:0">' + esc(g.name) + '</span>' +
        '<button class="btn" data-act="view" data-v="' + esc(JSON.stringify({ t: 'seriesOne', name: g.name })) + '" style="min-height:38px;font-size:13px;padding:0 8px">作品を見る</button></div></article>';
    }).join('') + '</div>';
  }
  paintMain(h);
  bindTop();
  $('ssort').addEventListener('change', function (e) { S.ssort = e.target.value; render(); });
}


/* ===== 出演者の入力を楽にする ===== */
// ひらがな・カタカナ・全角半角・大文字小文字の違いを無視して比べる
function norm(t) {
  return String(t || '').normalize('NFKC').toLowerCase().replace(/[\u30a1-\u30f6]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0x60);
  }).replace(/[\s・]/g, '');
}
// 登録済みの出演者名（作品数の多い順）
// 登録済みのシリーズ名（作品数の多い順）
function seriesNames() {
  var c = {};
  S.items.forEach(function (i) { var n = seriesOf(i); if (n) c[n] = (c[n] || 0) + 1; });
  return Object.keys(c).sort(function (a, b) { return c[b] - c[a]; });
}
function knownNames() {
  return performers().sort(function (a, b) { return b.count - a.count; }).map(function (p) { return p.name; });
}
// タイトルやタグ（フォルダ名）から出演者の候補を出す
function titleCandidates(i, already) {
  var t = norm(i.title), tags = splitNames(i.tags).map(norm), out = [];
  knownNames().forEach(function (n) {
    if (already.indexOf(n) >= 0 || out.length >= 6) return;
    var k = norm(n);
    if (k.length >= 2 && (t.indexOf(k) >= 0 || tags.some(function (g) { return g.length >= 2 && k.indexOf(g) === 0; }))) out.push(n);
  });
  return out;
}
// 入力欄に文字を入れると、登録済みの出演者から候補を出す（空のときはよく使う出演者）
function bindSuggest(input, box, exclude, act, source, label) {
  if (!input || !box) return;
  function draw() {
    var parts = source ? [input.value] : input.value.split(/[、,]/);
    var q = norm(parts.pop());
    var typed = parts.map(function (x) { return x.trim(); });
    var list = (source ? source() : knownNames()).filter(function (n) { return exclude.indexOf(n) < 0 && typed.indexOf(n) < 0 && (!q || norm(n).indexOf(q) >= 0); }).slice(0, q ? 10 : 8);
    box.innerHTML = list.length ? '<span class="psub">' + (q ? '候補：' : (label || 'よく使う出演者：')) + '</span>' + list.map(function (n) {
      return '<button type="button" class="schip" data-act="' + act + '" data-name="' + esc(n) + '">' + esc(n) + '</button>';
    }).join('') : '';
  }
  input.addEventListener('input', draw);
  draw();
}
function addActress(id, name) {
  var it = getItem(id); if (!it) return;
  var cur = splitNames(it.actresses);
  if (cur.indexOf(name) < 0) cur.push(name);
  update(id, { actresses: joinNames(cur) });
}

// FANZAの購入済みページをタイトルで検索するURL（len=0なら全文、それ以外は先頭のlen文字）
function fanzaSearchUrl(title, len) {
  var t = String(title || '').replace(/(…|\.\.\.)+$/, '').replace(/\s+/g, ' ').trim();
  if (len) t = t.slice(0, len); else t = t.slice(0, 200);
  return 'https://video.dmm.co.jp/mylibrary/?key=' + encodeURIComponent(t);
}

/* ===== wiki（sougouwiki）で調べる ===== */
var WIKI = 'https://seesaawiki.jp/w/sougouwiki/';
S.wikiOk = {};
try { S.wikiOk = JSON.parse(LS.get('wikiOk', '{}')) || {}; } catch (e) {}
// wikiは古い文字の方式（EUC-JP）なので、その方式に変換してURLに入れる
var EUC_ = null;
function eucMap() {
  if (EUC_) return EUC_;
  EUC_ = {};
  try {
    var dec = new TextDecoder('euc-jp');
    for (var a = 0xA1; a <= 0xFE; a++) for (var b = 0xA1; b <= 0xFE; b++) {
      var ch = dec.decode(new Uint8Array([a, b]));
      if (ch.length === 1 && ch !== '\uFFFD' && !EUC_[ch]) EUC_[ch] = '%' + a.toString(16).toUpperCase() + '%' + b.toString(16).toUpperCase();
    }
    for (var k = 0xA1; k <= 0xDF; k++) { var hk = dec.decode(new Uint8Array([0x8E, k])); if (hk.length === 1 && !EUC_[hk]) EUC_[hk] = '%8E%' + k.toString(16).toUpperCase(); }
  } catch (e) {}
  return EUC_;
}
function eucjp(str) {
  var m = eucMap(), out = '';
  Array.from(String(str || '')).forEach(function (c) {
    if (c.charCodeAt(0) < 128) out += c === ' ' ? '+' : encodeURIComponent(c);
    else if (m[c]) out += m[c];
    else if (m[c.normalize('NFKC')]) out += m[c.normalize('NFKC')];
    else out += '+'; // wikiで使えない文字（絵文字など）は区切りにする
  });
  return out;
}
// タイトル検索用：【】などのカッコ部分を除いて、前半20文字くらい
function wikiTitleKey(title) {
  var t = String(title || '').replace(/【[^】]*】|\[[^\]]*\]|［[^］]*］/g, ' ').replace(/(…|\.\.\.)+$/, '').replace(/\s+/g, ' ').trim();
  return Array.from(t).slice(0, 20).join('').trim() || String(title || '').slice(0, 20);
}
// 出演者のwikiページのURL（登録したページ → 自動で見つけたページ → なければ名前で検索）
function wikiUrlFor(n) {
  var p = (S.wikiPages || {})[n];
  if (!p) { var w = S.wikiOk[n]; p = typeof w === 'string' ? w : w === true ? n : w === false ? '' : n; }
  return p ? WIKI + 'd/' + eucjp(p) : WIKI + 'search?keywords=' + eucjp(n);
}
// 貼り付けられたwikiのURLからページ名を取り出す（URLの中は古い文字の方式なので変換して読む）
function wikiPageFromInput(v) {
  v = String(v || '').trim();
  var m = v.match(/\/d\/([^?#\s]+)/);
  if (!m) return v;
  var enc = m[1], bytes = [];
  for (var k = 0; k < enc.length; k++) {
    if (enc[k] === '%' && /^[0-9a-fA-F]{2}$/.test(enc.substr(k + 1, 2))) { bytes.push(parseInt(enc.substr(k + 1, 2), 16)); k += 2; }
    else bytes.push(enc.charCodeAt(k) & 255);
  }
  try { return new TextDecoder('euc-jp').decode(new Uint8Array(bytes)).replace(/\+/g, ' ').trim(); } catch (e) { return decodeURIComponent(enc); }
}
function saveWikiPage(name, page) {
  S.wikiPages = S.wikiPages || {};
  if (page) S.wikiPages[name] = page; else delete S.wikiPages[name];
  return call('apiSetWikiPage', S.pin, name, page || '');
}
// 名前が分からない作品：タイトルの一部でwikiを検索して、出演者の候補を出す
function wikiFind(id) {
  var it = getItem(id), box = $('wfind'); if (!it || !box) return;
  box.innerHTML = '<span class="psub">wikiで探しています…（10秒ほどかかることがあります）</span>';
  call('apiWikiFind', S.pin, it.title || '', hinban(it)).then(function (r) {
    if (S.detailId !== id || !$('wfind')) return;
    var g = '<button class="btn ghost" data-act="wgoogle" data-id="' + esc(id) + '">Googleでwikiを探す</button>';
    if (!r.ok) { $('wfind').innerHTML = '<span class="psub">' + esc(r.error || '探せませんでした') + '</span>' + g; return; }
    var c = r.candidates || [];
    $('wfind').innerHTML = (c.length ? '<span class="psub">' + (r.byCode ? '品番「' + esc(hinban(it)) + '」で見つかった候補：' : '候補（一致した言葉が多い順）：') + '</span>' + c.map(function (x) {
      return '<div class="wcand"><div><b>' + esc(x.page) + '</b><small>' + x.hits + '語で一致</small></div>' +
        (x.snippet ? '<span class="wsnip">' + esc(x.snippet) + '</span>' : '') +
        '<div class="opts"><button class="btn" data-act="wcandadd" data-name="' + esc(x.page) + '">この人を登録</button>' +
        '<button class="btn ghost" data-act="wcandopen" data-name="' + esc(x.page) + '">wikiで見る</button></div></div>';
    }).join('') : '<span class="psub">wikiで見つかりませんでした。</span>') + g;
  }).catch(function () { if ($('wfind')) $('wfind').innerHTML = '<span class="psub">通信できませんでした。もう一度お試しください</span>'; });
}
// 出演者ページがwikiにあるかを、裏で先に確認しておく
function checkWiki(names) {
  var todo = names.filter(function (n) { return !(n in S.wikiOk); });
  if (!todo.length) return;
  call('apiWikiCheck', S.pin, todo).then(function (r) {
    if (!r.ok || !r.result) return;
    Object.keys(r.result).forEach(function (n) { S.wikiOk[n] = r.result[n]; });
    var keep = {}; Object.keys(S.wikiOk).forEach(function (k) { if (S.wikiOk[k]) keep[k] = S.wikiOk[k]; }); // 見つかったページだけ覚えておく
    LS.set('wikiOk', JSON.stringify(keep));
  }).catch(function () {});
}

/* ===== 詳細 ===== */
function openDetail(id) { S.detailId = id; renderDetail(); }
function closeModal() { S.detailId = null; S.modal = null; $('modal').innerHTML = ''; }
function renderDetail() {
  var i = getItem(S.detailId); if (!i) return closeModal();
  S.modal = 'detail';
  var d = daysLeft(i);
  var badges = '';
  if (hasList(i, 'bought')) badges += '<span class="tag b">購入済み</span>';
  if (i.service === 'FANZA' && hasList(i, 'mylist')) badges += '<span class="tag m">マイリスト</span>';
  if (i.service === 'FANZA' && hasList(i, 'fav')) badges += '<span class="tag f">お気に入り</span>';
  if (i.service === 'UNEXT' && hasList(i, 'mylist')) badges += '<span class="tag m">見放題マイリスト</span>';
  if (d !== null) badges += '<span class="tag f" style="font-weight:700">配信終了まで' + (d === 0 ? '今日まで' : 'あと' + d + '日') + '</span>';
  var names = splitNames(i.actresses);
  var tags = splitNames(i.tags);
  var cands = titleCandidates(i, names);
  var hb = hinban(i);
  var wikiQ = hb || i.title;
  var info = '';
  if (hb) info += '<dt>品番</dt><dd style="font-weight:700">' + esc(hb) + '</dd>';
  if (i.maker) info += '<dt>メーカー</dt><dd>' + esc(i.maker) + '</dd>';
  if (i.releaseDate) info += '<dt>発売日</dt><dd>' + esc(i.releaseDate) + '</dd>';
  if (i.endDate) info += '<dt>配信終了</dt><dd>' + esc(i.endDate) + '</dd>';
  info += '<dt>追加日</dt><dd>' + esc((i.addedAt || '').slice(0, 10)) + '</dd>';

  // 「探す」ブロック（出演者・シリーズ・好きな言葉で、wiki／FANZA／U-NEXTを検索）
  var findBox = '<div class="box findbox"><b style="font-size:14px">探す</b>' +
    names.map(function (n) {
      return '<div class="who">' + esc(n) + '</div><div class="opts srow">' +
        '<button class="btn" data-act="wikip" data-name="' + esc(n) + '">他作品をwikiで調べる</button>' +
        '<button class="btn ghost small" data-act="setwiki" data-name="' + esc(n) + '">' + ((S.wikiPages || {})[n] ? 'wikiページ：登録済み' : 'wikiページを設定') + '</button>' +
        '<button class="btn ghost" data-act="search" data-kind="fanza" data-q="' + esc(n) + '">FANZAで探す</button>' +
        '<button class="btn ghost" data-act="search" data-kind="unext" data-q="' + esc(n) + '">U-NEXTで探す</button></div>';
    }).join('') +
    (seriesOf(i) ? '<div class="who">シリーズ「' + esc(seriesOf(i)) + '」</div><div class="opts srow">' +
      '<button class="btn ghost" data-act="search" data-kind="fanza" data-q="' + esc(seriesOf(i)) + '">FANZAで探す</button>' +
      '<button class="btn ghost" data-act="search" data-kind="unext" data-q="' + esc(seriesOf(i)) + '">U-NEXTで探す</button></div>' : '') +
    (names.length ? '' : '<div class="opts srow"><button class="btn" data-act="wikifind" data-id="' + esc(i.id) + '">出演者をwikiで探す</button>' +
      '<button class="btn ghost" data-act="wiki" data-q="' + esc(hb || wikiTitleKey(i.title)) + '">' + (hb ? 'wikiで品番検索' : 'wikiでタイトル検索') + '</button></div><div id="wfind" class="wfind"></div>') +
    '<div class="who">好きな言葉で</div>' +
    '<form class="addrow fsearch" data-form="freesearch"><span class="qwrap fwrap"><input class="inp" name="v" autocomplete="off" placeholder="言葉を入れて探す（シリーズ名など）" aria-label="探す言葉">' +
    '<button type="button" class="qclear" data-act="fclear" aria-label="入力した文字を消す">×</button></span>' +
    '<button type="button" class="btn ghost" data-act="fsearch" data-kind="fanza">FANZA</button>' +
    '<button type="button" class="btn ghost" data-act="fsearch" data-kind="unext">U-NEXT</button></form>' +
    '<div class="opts"><button class="btn" data-act="ai" data-id="' + esc(i.id) + '">AIに相談用にコピー</button></div></div>';

  var h = '<div class="overlay" data-act="overlay"><section class="sheet" role="dialog" aria-label="作品の詳細">' +
    '<button class="close" data-act="close" aria-label="閉じる">' + ICON.close + '</button><div class="dwrap">' +
    '<div class="dleft"><div class="dthumb thumb' + (S.blur ? '' : '') + '" style="background:' + tone(i.id) + '">' + (i.thumb ? '<img src="' + esc(i.thumb) + '" alt="" referrerpolicy="no-referrer">' : '') + '<span class="badge-tl">' + svcBadge(i.service) + '</span></div>' +
    '<button class="btn pri play" data-act="play" data-id="' + esc(i.id) + '">' + ICON.play + svcName(i.service) + 'で再生する</button>' +
    (i.service === 'FANZA' ? '<button class="linkbtn" data-act="playshort" data-id="' + esc(i.id) + '">見つからないときは、短いタイトルで検索</button>' : '') +
    '<dl>' + info + '</dl></div>' +
    '<div class="dright"><div class="opts">' + badges + '</div>' +
    '<h2 style="margin:0;font-size:21px;line-height:1.45;padding-right:44px">' + esc(i.title || '(タイトル不明)') + '</h2>' +
    '<div class="box"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:14px">出演者</b>' + (names.length ? '' : '<span class="psub">記載なし</span>') + '</div>' +
    (names.length ? '<div class="chips">' + names.map(function (n) {
      return '<span class="chip"><button data-act="gop" data-name="' + esc(n) + '" style="border:0;background:none;color:inherit;padding:0;min-height:36px">' + esc(n) + '</button><button class="x" data-act="delp" data-name="' + esc(n) + '" aria-label="' + esc(n) + 'を外す">×</button></span>';
    }).join('') + '</div>' : '') +
    (names.length && i.thumb ? '<div class="sugg"><span class="psub">この写真を顔写真にする：</span>' + names.map(function (n) {
      var on = S.faces && S.faces[n] === i.id;
      return '<button class="schip' + (on ? ' hint' : '') + '" data-act="setface" data-name="' + esc(n) + '">' + (on ? '✓ ' : '') + esc(n) + '</button>';
    }).join('') + '</div>' : '') +
    (cands.length ? '<div class="sugg"><span class="psub">タイトルからの候補：</span>' + cands.map(function (n) {
      return '<button class="schip hint" data-act="addp1" data-name="' + esc(n) + '">＋ ' + esc(n) + '</button>';
    }).join('') + '</div>' : '') +
    '<form class="addrow" data-form="addp"><input class="inp" name="v" id="pinput" autocomplete="off" placeholder="出演者名を入力（1文字で候補が出ます）" aria-label="出演者名"><button class="btn ghost" type="submit">追加</button></form>' +
    '<div class="sugg" id="psugg"></div></div>' +
    findBox +
    '<button class="btn ghost favbtn' + (i.appFav ? ' on' : '') + '" data-act="fav" data-id="' + esc(i.id) + '" style="min-height:48px">' + ICON.star(i.appFav) + (i.appFav ? 'お気に入り登録中' : 'お気に入りに追加') + '</button>' +
    '<div class="box"><b style="font-size:14px">タグ</b>' + (tags.length ? '<div class="chips">' + tags.map(function (t) {
      return '<span class="chip"><button data-act="gotag" data-name="' + esc(t) + '" style="border:0;background:none;color:inherit;padding:0;min-height:36px">' + esc(t) + '</button><button class="x" data-act="deltag" data-name="' + esc(t) + '" aria-label="' + esc(t) + 'を外す">×</button></span>';
    }).join('') + '</div>' : '') +
    (autoTags(i).length ? '<div class="chips">' + autoTags(i).map(function (t) {
      return '<span class="chip auto"><button data-act="gotag" data-name="' + esc(t) + '" style="border:0;background:none;color:inherit;padding:0;min-height:36px">' + esc(t) + '</button><small>自動</small></span>';
    }).join('') + '</div>' : '') +
    '<form class="addrow" data-form="addtag"><input class="inp" name="v" placeholder="タグを追加" aria-label="タグ"><button class="btn ghost" type="submit">追加</button></form></div>' +
    '<label class="lbl" style="display:flex;flex-direction:column;gap:6px">シリーズ名' + (i.series && !i.seriesManual ? '（自動：' + esc(i.series) + '）' : '') +
    '<input class="inp" data-field="seriesManual" value="' + esc(i.seriesManual === '-' ? '' : i.seriesManual) + '" placeholder="' + esc(i.series || '手動でシリーズにまとめる場合に入力') + '"></label>' +
    '<label class="lbl" style="display:flex;flex-direction:column;gap:6px">メモ<textarea class="inp" rows="3" data-field="memo" placeholder="感想や続きの位置などをメモ">' + esc(i.memo) + '</textarea></label>' +
    '<button class="btn ghost" data-act="delete" data-id="' + esc(i.id) + '" style="align-self:flex-start;color:#A8283A;border-color:#F1C9D2">この作品を削除</button>' +
    '</div></div></section></div>';
  $('modal').innerHTML = h;
  bindSuggest($('pinput'), $('psugg'), names, 'addp1');
  checkWiki(names);
  var fin = $('modal').querySelector('.fsearch input');
  if (fin) fin.addEventListener('input', function () { fin.parentNode.classList.toggle('has', !!fin.value); });
  Array.prototype.forEach.call($('modal').querySelectorAll('[data-field]'), function (el) {
    el.addEventListener('change', function () { var p = {}; p[el.getAttribute('data-field')] = el.value.trim(); update(i.id, p); });
  });
}
function aiText(i) {
  return 'この動画の出演者を調べたいです。分かる範囲で教えてください。\n' +
    (hinban(i) ? '品番：' + hinban(i) + '\n' : '') + 'タイトル：' + (i.title || '') + '\n' +
    (i.maker ? 'メーカー：' + i.maker + '\n' : '') + (i.releaseDate ? '発売日：' + i.releaseDate + '\n' : '') +
    'サービス：' + svcName(i.service) + '\nURL：' + (i.url || '');
}

/* ===== 今日の1本 ===== */
function candidates() {
  var r = S.rnd;
  return S.items.filter(function (i) {
    if (r.fav && !i.appFav) return false;
    if (r.svc && i.service !== r.svc) return false;
    if (r.performer && splitNames(i.actresses).indexOf(r.performer) < 0) return false;
    return true;
  });
}
function pickRandom() {
  var c = candidates();
  if (!c.length) { S.rnd.pick = null; return; }
  if (S.rnd.soon) {
    var soon = c.filter(function (i) { var d = daysLeft(i); return d !== null && d <= 7; });
    if (soon.length) c = soon;
  }
  var prev = S.rnd.pick; var p;
  for (var k = 0; k < 5; k++) { p = c[Math.floor(Math.random() * c.length)]; if (!prev || p.id !== prev || c.length === 1) break; }
  S.rnd.pick = p.id;
}
/* ===== おすすめの5本 ===== */
// ★お気に入りの作品・お気に入り出演者と、出演者・シリーズ・タグが共通する作品から5本
function pickReco() {
  var seeds = S.items.filter(function (i) { return i.appFav; });
  var perf = {}, ser = {}, tg = {};
  S.favP.forEach(function (n) { perf[n] = 1; });
  seeds.forEach(function (i) {
    splitNames(i.actresses).forEach(function (n) { perf[n] = 1; });
    if (seriesOf(i)) ser[seriesOf(i)] = 1;
    allTags(i).forEach(function (t) { tg[t] = 1; });
  });
  var pool = [];
  S.items.forEach(function (i) {
    if (i.appFav) return;
    var sc = 0;
    splitNames(i.actresses).forEach(function (n) { if (perf[n]) sc += 3; });
    if (seriesOf(i) && ser[seriesOf(i)]) sc += 2;
    allTags(i).forEach(function (t) { if (tg[t]) sc += 1; });
    if (sc > 0) pool.push({ i: i, w: sc });
  });
  var out = [];
  while (out.length < 2 && pool.length) { // 共通点から2本
    var total = pool.reduce(function (a, x) { return a + x.w; }, 0), r = Math.random() * total, k = 0;
    while (k < pool.length - 1 && r > pool[k].w) { r -= pool[k].w; k++; }
    out.push(pool[k].i.id); pool.splice(k, 1);
  }
  // お気に入りが少ないうちは、残りを全作品からランダムで補う
  // 残り（3本以上）は全作品から完全ランダム
  var rest = S.items.filter(function (i) { return out.indexOf(i.id) < 0; });
  while (out.length < 5 && rest.length) { var j = Math.floor(Math.random() * rest.length); out.push(rest[j].id); rest.splice(j, 1); }
  S.reco = out;
}
function openReco() { S.modal = 'reco'; pickReco(); renderReco(); }
function renderReco() {
  var list = (S.reco || []).map(getItem).filter(Boolean);
  var h = '<div class="overlay" data-act="overlay"><section class="sheet" role="dialog" aria-label="おすすめの5本" style="display:flex;flex-direction:column;gap:16px">' +
    '<button class="close" data-act="close" aria-label="閉じる">' + ICON.close + '</button>' +
    '<div><h2 style="margin:0 0 4px;font-size:22px">おすすめの5本</h2><span class="psub">2本はお気に入りの作品・出演者と共通点がある作品から、3本は全作品からランダムに選んでいます</span></div>' +
    '<div class="seg2" style="align-self:flex-start"><button data-act="random">今日の1本</button><button class="on">おすすめの5本</button></div>' +
    (list.length ? '<div class="grid recogrid">' + list.map(cardHtml).join('') + '</div>' : '<div class="empty">作品がまだありません。</div>') +
    '<button class="btn ghost" data-act="rerollreco" style="min-height:52px;align-self:center;padding:0 32px">別の5本を選ぶ</button></section></div>';
  $('modal').innerHTML = h;
}
function openRandom() { S.modal = 'random'; pickRandom(); renderRandom(); }
function renderRandom() {
  var r = S.rnd; var p = r.pick ? getItem(r.pick) : null;
  var opt = function (k, label, on) { return '<button class="opt' + (on ? ' on' : '') + '" data-act="ropt" data-k="' + k + '" aria-pressed="' + on + '">' + label + '</button>'; };
  var ps = performers().sort(function (a, b) { return b.count - a.count; });
  var h = '<div class="overlay" data-act="overlay"><section class="sheet narrow" role="dialog" aria-label="今日の1本" style="display:flex;flex-direction:column;gap:18px">' +
    '<button class="close" data-act="close" aria-label="閉じる">' + ICON.close + '</button>' +
    '<div><h2 style="margin:0 0 4px;font-size:22px">今日の1本</h2><span class="psub">条件を選んで、ライブラリからおまかせで1本選びます</span></div>' +
    '<div class="seg2" style="align-self:flex-start"><button class="on">今日の1本</button><button data-act="reco">おすすめの5本</button></div>' +
    '<div class="opts">' + opt('fav', '★ お気に入りから', r.fav) +
    opt('FANZA', 'FANZAのみ', r.svc === 'FANZA') + opt('UNEXT', 'U-NEXTのみ', r.svc === 'UNEXT') + opt('soon', '配信終了が近い作品を優先', r.soon) + '</div>' +
    '<select id="rperf" class="inp" aria-label="出演者で絞る"><option value="">出演者で絞る（指定なし）</option>' +
    ps.map(function (x) { return '<option' + (r.performer === x.name ? ' selected' : '') + '>' + esc(x.name) + '</option>'; }).join('') + '</select>';
  if (p) {
    var d = daysLeft(p);
    h += '<div class="pick"><div class="dthumb thumb" style="background:' + tone(p.id) + '">' + (p.thumb ? '<img src="' + esc(p.thumb) + '" alt="" referrerpolicy="no-referrer">' : '') +
      '<span class="badge-tl">' + svcBadge(p.service) + '</span>' + (d !== null ? '<span class="days' + (d <= 7 ? ' soon' : '') + '">あと' + d + '日</span>' : '') + '</div>' +
      '<div style="flex:1;min-width:200px;display:flex;flex-direction:column;gap:8px"><span class="psub">今日のおすすめ</span><b style="font-size:18px;line-height:1.45">' + esc(p.title || '(タイトル不明)') + '</b>' +
      '<span style="font-size:13px;color:var(--sub)">' + esc(p.actresses || '出演者未登録') + '</span>' +
      '<span class="psub">条件に合う作品：' + candidates().length + '本</span></div></div>' +
      '<div class="two"><button class="btn ghost" data-act="reroll" style="min-height:52px">もう一度選ぶ</button><button class="btn pri" data-act="open" data-id="' + esc(p.id) + '" style="min-height:52px">' + ICON.play + 'これを見る</button></div>';
  } else {
    h += '<div class="empty">条件に合う作品がありません。条件を変えてみてください。</div>';
  }
  h += '</section></div>';
  $('modal').innerHTML = h;
  $('rperf').addEventListener('change', function (e) { S.rnd.performer = e.target.value; pickRandom(); renderRandom(); });
}

/* ===== 設定 ===== */
function ruleRowHtml(r) {
  return '<div class="trule"><input class="inp" name="w" value="' + esc((r.words || []).join('、')) + '" placeholder="タイトルに含まれる言葉（例：人妻、若妻）" aria-label="タイトルに含まれる言葉">' +
    '<span class="arrow">→</span><input class="inp" name="t" value="' + esc(r.tag || '') + '" placeholder="付けるタグ（例：人妻）" aria-label="付けるタグ">' +
    '<button type="button" class="btn ghost danger" data-act="delrule" aria-label="このルールを消す">削除</button></div>';
}
// 自動タグのルール（タイトルにこの言葉が入っていたら、このタグを付ける）
function tagRulesHtml() {
  var rules = S.tagRules && S.tagRules.length ? S.tagRules : [{}];
  return '<form class="setrow" data-form="tagrules"><b>自動タグのルール</b>' +
    '<span class="psub">タイトルに言葉が含まれている作品へ、自動でタグを付けます（ひらがな・カタカナ、全角・半角の違いは無視します）。言葉は「、」で区切って複数入れられます。今ある作品にもすぐ反映されます。</span>' +
    '<div id="trules" class="trules">' + rules.map(ruleRowHtml).join('') + '</div>' +
    '<div class="opts"><button type="button" class="btn ghost" data-act="addrule">＋ ルールを追加</button><button class="btn pri" type="submit">保存</button></div></form>';
}
// マイリストのフォルダ（タグ）を、出演者・シリーズとして使う設定
function folderMapHtml() {
  var cnt = {};
  S.items.forEach(function (i) { splitNames(i.tags).forEach(function (t) { cnt[t] = (cnt[t] || 0) + 1; }); });
  var tags = Object.keys(cnt).sort(function (a, b) { return a.localeCompare(b, 'ja'); });
  var h = '<form class="setrow" data-form="foldermap"><b>フォルダの振り分け</b>' +
    '<span class="psub">FANZAのマイリストのフォルダ名を、出演者やシリーズとして自動で登録します。取り込むたびに、そのフォルダの作品へ自動で反映されます。</span>';
  if (!tags.length) return h + '<span class="psub">まだフォルダから取り込んだ作品がありません。</span></form>';
  h += '<div class="fmap">' + tags.map(function (t, k) {
    var m = (S.folderMap || {})[t] || {};
    var type = m.type || 'none';
    return '<div class="fmrow"><span class="fmname">' + esc(t) + '<small>' + cnt[t] + '本</small></span>' +
      '<select class="inp" name="type' + k + '" data-tag="' + esc(t) + '" aria-label="' + esc(t) + 'の種類">' +
      '<option value="none"' + (type === 'none' ? ' selected' : '') + '>何もしない</option>' +
      '<option value="performer"' + (type === 'performer' ? ' selected' : '') + '>出演者</option>' +
      '<option value="series"' + (type === 'series' ? ' selected' : '') + '>シリーズ</option></select>' +
      '<input class="inp" name="name' + k + '" value="' + esc(m.name || '') + '" placeholder="名前（空欄ならフォルダ名）" aria-label="' + esc(t) + 'の登録名"></div>';
  }).join('') + '</div><button class="btn pri" type="submit">保存して反映</button></form>';
  return h;
}
function openSettings() {
  S.modal = 'settings';
  var h = '<div class="overlay" data-act="overlay"><section class="sheet narrow" role="dialog" aria-label="設定">' +
    '<button class="close" data-act="close" aria-label="閉じる">' + ICON.close + '</button><h2 style="margin:0 0 8px;font-size:22px">設定</h2>' +
    '<div class="setrow"><b>再生・検索で開くブラウザ</b><div class="opts">' +
    '<button class="opt' + (S.browser === 'chrome' ? ' on' : '') + '" data-act="browser" data-k="chrome">Chrome</button>' +
    '<button class="opt' + (S.browser === 'safari' ? ' on' : '') + '" data-act="browser" data-k="safari">Safari</button></div>' +
    '<span class="psub">U-NEXTの作品はブラウザで開きます。ログインしているブラウザを選んでください。</span></div>' +
    '<div class="setrow"><label class="toggle">サムネイルをぼかす<input type="checkbox" data-act="blur"' + (S.blur ? ' checked' : '') + '></label><span class="psub">iPadでは、サムネイルを1回押すと数秒だけ表示され、もう一度押すと詳細が開きます。</span></div>' +
    '<div class="setrow"><b>出演者の自動取得（FANZA）</b><span class="psub">' + (S.hasDmm ? 'DMMのAPIが設定されています。未取得の作品をまとめて取得できます（1回40件まで）。' : 'DMMのAPIが未設定です。手順書の「出演者の自動取得」を参照してください。') + '</span>' +
    (S.hasDmm ? '<button class="btn" data-act="enrich">未取得の作品をまとめて取得</button>' : '') + '</div>' +
    tagRulesHtml() +
    folderMapHtml() +
    '<form class="setrow" data-form="pin"><b>PINの変更</b><div class="addrow"><input class="inp" name="v" type="password" inputmode="numeric" placeholder="新しいPIN（4〜8桁の数字）" aria-label="新しいPIN"><button class="btn ghost" type="submit">変更</button></div></form>' +
    '<div class="setrow"><b>データ</b><span class="psub">登録作品：' + S.items.length + '件　／　最終取り込み：' + (S.lastImport ? esc(new Date(S.lastImport).toLocaleString('ja-JP')) : 'まだありません') + '</span>' +
    '<span class="psub">データはGoogleスプレッドシートに保存されています。</span><button class="btn ghost" data-act="reload">最新の状態に更新</button></div>' +
    '<div class="setrow" style="border:0"><button class="btn ghost" data-act="lock">ロックする</button></div>' +
    '</section></div>';
  $('modal').innerHTML = h;
}

/* ===== 操作 ===== */
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]'); if (!el) return;
  var act = el.getAttribute('data-act');
  var id = el.getAttribute('data-id');
  if (act === 'overlay') { if (e.target === el) closeModal(); return; }
  if (act === 'blur') return;
  if (el.tagName === 'BUTTON') e.preventDefault();
  switch (act) {
    case 'view':
      S.view = JSON.parse(el.getAttribute('data-v')); S.q = ''; S.limit = 0; S.selMode = false; S.sel = {};
      if (S.view.t === 'svc') S.seg = S.view.s; else if (['all', 'appFav'].indexOf(S.view.t) >= 0) S.seg = 'all';
      closeModal(); render(); window.scrollTo(0, 0); break;
    case 'seg':
      S.seg = el.getAttribute('data-k');
      S.view = S.seg === 'all' ? { t: 'all' } : { t: 'svc', s: S.seg, f: 'bought' }; S.q = ''; render(); break;
    case 'tab':
      var k = el.getAttribute('data-k');
      if (k === 'lib') { S.view = { t: 'all' }; S.seg = 'all'; S.q = ''; render(); }
      else if (k === 'series' || k === 'performers') { S.view = { t: k }; S.q = ''; render(); }
      else if (k === 'random') openRandom(); else if (k === 'settings') openSettings();
      window.scrollTo(0, 0); break;
    case 'open':
      if (S.selMode && !S.modal) { if (S.sel[id]) delete S.sel[id]; else S.sel[id] = 1; render(); return; }
      if (S.blur && el.classList.contains('thumb') && !el.classList.contains('peek') && 'ontouchstart' in window && !S.detailId && S.modal !== 'random') {
        el.classList.add('peek'); setTimeout(function () { el.classList.remove('peek'); }, 2500); return;
      }
      openDetail(id); break;
    case 'fav': if (S.selMode && el.classList.contains('star')) { if (S.sel[id]) delete S.sel[id]; else S.sel[id] = 1; render(); break; } var it = getItem(id); update(id, { appFav: !it.appFav }); break;
    case 'close': closeModal(); break;
    case 'play':
      var p = getItem(id);
      // FANZAは購入済みページをタイトルで絞り込んで開く（作品を1回タップすると再生画面が出ます）
      // タイトル全文で検索するので、シリーズものでも1本に絞り込めます
      if (p.service === 'FANZA') openUrl(fanzaSearchUrl(p.title, 0));
      else openUrl(p.url);
      recordPlay(id);
      break;
    case 'playshort':
      var ps = getItem(id);
      openUrl(fanzaSearchUrl(ps.title, 30));
      recordPlay(id);
      break;
    case 'unplay':
      var up = getItem(id); if (!up) break;
      up.playedAt = ''; up.playCount = 0; render();
      call('apiClearPlayed', S.pin, id).then(function (r) { toast(r.ok ? '履歴から消しました' : (r.error || '消せませんでした')); }).catch(function () { toast('消せませんでした'); });
      break;
    case 'ptab': S.ptab = el.getAttribute('data-k'); render(); window.scrollTo(0, 0); break;
    case 'setyomi':
      var yn = el.getAttribute('data-name');
      var yv = window.prompt(yn + ' のふりがな（ひらがな・カタカナ）', toHira(yomiOf(yn)));
      if (yv === null) break;
      yv = toKata(yv.trim());
      var ym = {}; ym[yn] = yv; S.yomi[yn] = yv; if (!yv) delete S.yomi[yn];
      render();
      call('apiSetYomi', S.pin, ym).then(function (r) { toast(r.ok ? 'ふりがなを保存しました' : (r.error || '保存できませんでした')); }).catch(function () { toast('保存できませんでした'); });
      break;
    case 'qclear':
      var qi = $('q'); if (!qi) break;
      qi.value = ''; qi.parentNode.classList.remove('has'); S.q = ''; S.limit = 0;
      S.searchOnly = true; try { render(); } finally { S.searchOnly = false; }
      qi.focus();
      break;
    case 'selmode': S.selMode = !S.selMode; S.sel = {}; render(); break;
    case 'selall': (S.visibleIds || []).forEach(function (x) { S.sel[x] = 1; }); render(); break;
    case 'selnone': S.sel = {}; render(); break;
    case 'wikifind': wikiFind(el.getAttribute('data-id')); break;
    case 'wcandopen': openUrl(WIKI + 'd/' + eucjp(el.getAttribute('data-name'))); break;
    case 'wcandadd':
      var cn = el.getAttribute('data-name');
      saveWikiPage(cn, cn).catch(function () {});
      addActress(S.detailId, cn);
      toast('「' + cn + '」を出演者に登録しました');
      break;
    case 'wgoogle':
      var gi = getItem(el.getAttribute('data-id'));
      openUrl('https://www.google.com/search?q=' + encodeURIComponent('site:seesaawiki.jp/w/sougouwiki ' + wikiTitleKey(gi && gi.title)));
      break;
    case 'setwiki':
      var sn = el.getAttribute('data-name'), cur = (S.wikiPages || {})[sn] || '';
      var inp = window.prompt('「' + sn + '」の正しいwikiページのURL（またはページ名）を貼り付けてください。\n空欄にすると自動に戻します。', cur ? WIKI + 'd/' + eucjp(cur) : '');
      if (inp === null) break;
      var pg = wikiPageFromInput(inp);
      saveWikiPage(sn, pg).then(function (r) { toast(r.ok ? (pg ? '「' + sn + '」のwikiページを「' + pg + '」にしました' : '「' + sn + '」のwikiページを自動に戻しました') : (r.error || '保存できませんでした')); }).catch(function () { toast('保存できませんでした'); });
      if (S.modal === 'detail') renderDetail(); else render();
      break;
    case 'bulkdel':
      var dids = Object.keys(S.sel);
      if (!dids.length) break;
      if (!window.confirm(dids.length + '件の作品を削除しますか？\n削除した作品は一覧から消え、次に取り込んでも戻りません。')) break;
      var dset = {}; dids.forEach(function (x) { dset[x] = 1; });
      S.items = S.items.filter(function (x) { return !dset[x.id]; });
      S.sel = {}; S.selMode = false; render();
      call('apiBulkDelete', S.pin, dids).then(function (r) {
        toast(r.ok ? dids.length + '件を削除しました' : (r.error || '削除できませんでした'));
        if (!r.ok) load(S.pin);
      }).catch(function () { toast('削除できませんでした。通信状態を確認してください'); load(S.pin); });
      break;
    case 'bulkkind': S.bulkKind = el.getAttribute('data-k'); if ($('binput')) $('binput').value = ''; renderBulkBar(); break;
    case 'renseries': case 'renperf':
      var oldN = el.getAttribute('data-name'), isS = act === 'renseries';
      var newN = window.prompt((isS ? 'シリーズ' : '出演者') + '「' + oldN + '」の新しい名前を入力してください\n（すでにある名前にすると、ひとつにまとまります）', oldN);
      if (newN === null) break; newN = newN.trim();
      if (!newN || newN === oldN) break;
      if (isS) renameSeries(oldN, newN); else renamePerformer(oldN, newN);
      break;
    case 'delseries': case 'delperf':
      var dn = el.getAttribute('data-name'), dS = act === 'delseries';
      if (!window.confirm((dS ? 'シリーズ' : '出演者') + '「' + dn + '」を削除しますか？\n' + (dS ? '作品はそのまま残り、シリーズのまとまりだけがなくなります。' : 'すべての作品からこの名前が外れます。作品はそのまま残ります。'))) break;
      if (dS) renameSeries(dn, ''); else renamePerformer(dn, '');
      break;
    case 'bulkpick':
      if (S.bulkKind === 'series') { $('binput').value = el.getAttribute('data-name'); $('binput').dispatchEvent(new Event('input')); break; }
      var bi = $('binput'); var parts = bi.value.split(/[、,]/); parts[parts.length - 1] = el.getAttribute('data-name');
      bi.value = parts.map(function (x) { return x.trim(); }).filter(Boolean).join('、') + '、'; bi.focus(); bi.dispatchEvent(new Event('input')); break;
    case 'addp1': addActress(S.detailId, el.getAttribute('data-name')); break;
    case 'setface':
      var fn = el.getAttribute('data-name'); var fid = S.faces[fn] === S.detailId ? '' : S.detailId;
      if (fid) S.faces[fn] = fid; else delete S.faces[fn];
      renderDetail();
      call('apiSetFace', S.pin, fn, fid).then(function (r) { toast(r.ok ? (fid ? fn + 'の顔写真にしました' : fn + 'の顔写真を自動に戻しました') : (r.error || '保存できませんでした')); }).catch(function () { toast('保存できませんでした'); });
      break;
    case 'gotag': S.view = { t: 'tag', name: el.getAttribute('data-name') }; S.q = ''; closeModal(); render(); window.scrollTo(0, 0); break;
    case 'gop': S.view = { t: 'performer', name: el.getAttribute('data-name') }; S.q = ''; closeModal(); render(); window.scrollTo(0, 0); break;
    case 'delp':
      var i1 = getItem(S.detailId); var n1 = splitNames(i1.actresses).filter(function (x) { return x !== el.getAttribute('data-name'); });
      update(i1.id, { actresses: joinNames(n1) }); break;
    case 'deltag':
      var i2 = getItem(S.detailId); var t2 = splitNames(i2.tags).filter(function (x) { return x !== el.getAttribute('data-name'); });
      update(i2.id, { tags: joinNames(t2) }); break;
    case 'wiki': openUrl(WIKI + 'search?keywords=' + eucjp(el.getAttribute('data-q'))); break;
    case 'wikip':
      var wn = el.getAttribute('data-name');
      // ページがないと分かっている名前は、wiki内の検索結果を開く
      openUrl(wikiUrlFor(wn));
      break;
    case 'search': openUrl(searchUrl(el.getAttribute('data-kind'), el.getAttribute('data-q'))); break;
    case 'fclear':
      var fi = el.parentNode.querySelector('input'); fi.value = ''; el.parentNode.classList.remove('has'); fi.focus();
      break;
    case 'fsearch':
      var fq = (el.form && el.form.elements.v.value || '').trim();
      if (!fq) { toast('探す言葉を入力してください'); break; }
      openUrl(searchUrl(el.getAttribute('data-kind'), fq));
      break;
    case 'ai': copyText(aiText(getItem(id))); break;
    case 'pfav':
      var name = el.getAttribute('data-name');
      var idx = S.favP.indexOf(name); if (idx >= 0) S.favP.splice(idx, 1); else S.favP.push(name); render();
      call('apiTogglePerformer', S.pin, name).then(function (r) { if (r.ok) S.favP = r.favPerformers; }).catch(function () { toast('保存できませんでした'); });
      break;
    case 'random': openRandom(); break;
    case 'reco': openReco(); break;
    case 'rerollreco': pickReco(); renderReco(); break;
    case 'tagsel':
      var tn = el.getAttribute('data-name'); S.tagSel = S.tagSel || [];
      var tk = S.tagSel.indexOf(tn); if (tk >= 0) S.tagSel.splice(tk, 1); else S.tagSel.push(tn);
      S.limit = 0; render(); break;
    case 'tagclear': S.tagSel = []; S.limit = 0; render(); break;
    case 'tagmore': S.tagMore = !S.tagMore; render(); break;
    case 'tagopen': S.tagOpen = !S.tagOpen; render(); break;
    case 'addrule': $('trules').insertAdjacentHTML('beforeend', ruleRowHtml({})); break;
    case 'delrule': var rr = el.closest('.trule'); if (rr) rr.parentNode.removeChild(rr); break;
    case 'reroll': pickRandom(); renderRandom(); break;
    case 'ropt':
      var rk = el.getAttribute('data-k');
      if (rk === 'FANZA' || rk === 'UNEXT') S.rnd.svc = S.rnd.svc === rk ? '' : rk; else S.rnd[rk] = !S.rnd[rk];
      pickRandom(); renderRandom(); break;
    case 'settings': openSettings(); break;
    case 'browser': S.browser = el.getAttribute('data-k'); LS.set('browser', S.browser); openSettings(); break;
    case 'enrich':
      el.disabled = true; el.textContent = '取得中…（少し時間がかかります）';
      call('apiEnrichMissing', S.pin).then(function (r) {
        if (!r.ok) { toast(r.error || '取得できませんでした'); openSettings(); return; }
        applyData(r); render(); openSettings(); toast('作品情報を取得しました');
      }).catch(function () { toast('取得できませんでした'); openSettings(); });
      break;
    case 'reload':
      call('apiGetAll', S.pin).then(function (r) { if (r.ok) { applyData(r); render(); openSettings(); toast('更新しました'); } });
      break;
    case 'lock': LS.del('pin'); S.pin = ''; S.items = []; showLock(''); break;
    case 'more': S.limit = (S.limit || 120) + 120; render(); break;
    case 'delete':
      var di = getItem(id);
      if (!window.confirm('「' + (di.title || 'この作品') + '」をアプリから削除しますか？\n（FANZAやU-NEXTの購入履歴は消えません。次の取り込みでも復活しません）')) break;
      S.items = S.items.filter(function (x) { return x.id !== id; });
      closeModal(); render(); toast('削除しました');
      call('apiDelete', S.pin, id).then(function (r) { if (!r.ok) toast(r.error || '削除できませんでした'); }).catch(function () { toast('削除できませんでした。通信状態を確認してください'); });
      break;
  }
});
document.addEventListener('change', function (e) {
  var el = e.target; var act = el.getAttribute && el.getAttribute('data-act');
  if (act === 'blur') { S.blur = el.checked; LS.set('blur', S.blur ? '1' : '0'); render(); }
});
document.addEventListener('submit', function (e) {
  var f = e.target; var kind = f.getAttribute('data-form'); if (!kind) return;
  if (kind === 'freesearch') { e.preventDefault(); return; } // Enterでは何もしない（ボタンで選ぶ）
  e.preventDefault();
  if (kind === 'tagrules') {
    var rules = [];
    Array.prototype.forEach.call(f.querySelectorAll('.trule'), function (row) {
      var words = splitNames(row.querySelector('[name=w]').value), tag = row.querySelector('[name=t]').value.trim();
      if (words.length && tag) rules.push({ words: words, tag: tag });
    });
    S.tagRules = rules; S._at = {};
    toast('保存しています…');
    call('apiSetTagRules', S.pin, { rules: rules }).then(function (r) {
      toast(r.ok ? '自動タグのルールを保存しました（' + rules.length + '件）' : (r.error || '保存できませんでした'));
    }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
    render();
    return;
  }
  if (kind === 'foldermap') {
    var map = {};
    Array.prototype.forEach.call(f.querySelectorAll('select[data-tag]'), function (sel) {
      if (sel.value === 'none') return;
      var nm = f.elements[sel.name.replace('type', 'name')];
      map[sel.getAttribute('data-tag')] = { type: sel.value, name: (nm && nm.value || '').trim() };
    });
    toast('保存しています…');
    call('apiSetFolderMap', S.pin, map).then(function (r) {
      if (!r.ok) { toast(r.error || '保存できませんでした'); return; }
      S.folderMap = r.folderMap || map;
      toast('保存しました（' + (r.applied || 0) + '件に反映）');
      return load(S.pin);
    }).catch(function () { toast('保存できませんでした。通信状態を確認してください'); });
    return;
  }
  var v = (f.elements.v.value || '').trim(); if (!v) return;
  if (kind === 'addp' || kind === 'addtag') {
    var it = getItem(S.detailId); var key = kind === 'addp' ? 'actresses' : 'tags';
    var cur = splitNames(it[key]);
    splitNames(v).forEach(function (n) { if (cur.indexOf(n) < 0) cur.push(n); });
    var p = {}; p[key] = joinNames(cur); update(it.id, p);
  }
  if (kind === 'bulkadd') { if (S.bulkKind === 'series') bulkSetSeries(v); else bulkAdd(splitNames(v)); return; }
  if (kind === 'pin') {
    call('apiChangePin', S.pin, v).then(function (r) {
      if (r.ok) { S.pin = v; LS.set('pin', v); toast('PINを変更しました'); f.reset(); } else toast(r.error || '変更できませんでした');
    });
  }
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.modal) closeModal(); });

/* ===== 起動 ===== */
if (S.pin) load(S.pin); else showLock('');

})();
