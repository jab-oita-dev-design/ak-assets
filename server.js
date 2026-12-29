/**
 * エンジェルキッス ライブラリ本体（全員共通）
 * ここを直して保存するだけで、全員のアプリに反映されます。
 * 各スプレッドシート側には「各シート用コード」だけを置きます。
 */
var CTX_ = {};
function use_(ctx) { CTX_ = ctx || {}; }
// 呼び出し元（各スプレッドシート）の設定・シート・ロックを使う
function P_() { return CTX_.props || PropertiesService.getScriptProperties(); }
function L_() { return CTX_.lock || LockService.getScriptLock(); }
function C_() { return CTX_.cache || CacheService.getScriptCache(); }
function S_() { return CTX_.ss || SpreadsheetApp.getActiveSpreadsheet(); }

/**
 * エンジェルキッス（FANZA・U-NEXT 動画ライブラリ）
 * Google Apps Script のサーバー側プログラムです。
 * スプレッドシートの「拡張機能 > Apps Script」に貼り付けて使います。
 * 画面（app.jab-oita.com/ak/）からの読み書きと、ショートカットからの取り込みを受け付けます。
 */

/* ============ 設定（必要なら書き換えてください） ============ */

// 「〇〇で探す」ボタンで開く検索ページ。{q} に検索ワードが入ります。
// ※U-NEXT（H-NEXT）の検索URLは、うまく開けない場合にここを書き換えてください。
const SEARCH_URLS = {
  fanza: 'https://www.dmm.co.jp/search/=/searchstr={q}/',
  unext: 'https://app.hnext.jp/search?freeword={q}',
  wiki: 'https://seesaawiki.jp/w/sougouwiki/search?keywords={q}'
};

// 1回の取り込みで、DMMのAPIから出演者を取得する最大件数
const ENRICH_LIMIT = 40;

/* ============ ここから下は基本的に触らなくて大丈夫です ============ */

const SHEET_NAME = 'items';
const COLS = ['id', 'service', 'cid', 'title', 'url', 'thumb', 'lists', 'addedAt', 'updatedAt',
  'actresses', 'maker', 'series', 'releaseDate', 'endDate', 'watched', 'appFav', 'tags', 'memo',
  'seriesManual', 'enriched', 'deleted', 'code', 'genres', 'playedAt', 'playCount'];
const EDITABLE = ['watched', 'appFav', 'tags', 'memo', 'seriesManual', 'actresses'];

const LIST_LABELS = {
  'FANZA 購入済み': ['FANZA', 'bought'],
  'FANZA マイリスト': ['FANZA', 'mylist'],
  'FANZA お気に入り': ['FANZA', 'fav'],
  'U-NEXT 購入済み': ['UNEXT', 'bought'],
  'U-NEXT マイリスト': ['UNEXT', 'mylist']
};

/** 最初に1回だけ実行してください（合言葉とPINを作ります） */
function setup(ctx) {
  use_(ctx);
  const props = P_();
  if (!props.getProperty('TOKEN')) {
    props.setProperty('TOKEN', Utilities.getUuid().replace(/-/g, ''));
  }
  if (!props.getProperty('PIN')) props.setProperty('PIN', '0000');
  getSheet_();
  Logger.log('取り込み用の合言葉（ショートカットに貼り付けます）： ' + props.getProperty('TOKEN'));
  Logger.log('最初のPIN： ' + props.getProperty('PIN') + '（アプリの設定画面で変更してください）');
}

/** 出演者が未取得のFANZA作品をまとめて取得します（エディタから実行してもOK） */
function enrichAll(ctx) {
  use_(ctx);
  const n = enrichMissing_();
  Logger.log(n + '件の作品情報を取得しました');
}

/* ---------- このURLを直接開いたとき ---------- */
function handleGet(e, ctx) {
  return HtmlService.createHtmlOutput(
    '<p style="font-family:sans-serif;padding:24px">このURLはエンジェルキッスのデータ用です。アプリは app.jab-oita.com の各自のアドレスから開いてください。</p>'
  ).setTitle('エンジェルキッス');
}

/* ---------- アプリ画面からの読み書き ---------- */
function api_(body) {
  const pin = body.pin;
  switch (body.action) {
    case 'getAll': return apiGetAll(pin);
    case 'update': return apiUpdate(pin, body.id, body.patch || {});
    case 'togglePerformer': return apiTogglePerformer(pin, body.name);
    case 'changePin': return apiChangePin(pin, body.newPin);
    case 'enrich': return apiEnrichMissing(pin);
    case 'delete': return apiDelete(pin, body.id);
    case 'bulkAddActress': return apiBulkAddActress(pin, body.ids, body.names);
    case 'setFolderMap': return apiSetFolderMap(pin, body.map);
    case 'setFace': return apiSetFace(pin, body.name, body.id);
    case 'wikiCheck': return apiWikiCheck(pin, body.names);
    case 'bulkSetSeries': return apiBulkSetSeries(pin, body.ids, body.name);
    case 'renameSeries': return apiRenameSeries(pin, body.from, body.to);
    case 'renamePerformer': return apiRenamePerformer(pin, body.from, body.to);
    case 'setTagRules': return apiSetTagRules(pin, body.rules);
    case 'bulkDelete': return apiBulkDelete(pin, body.ids);
    case 'setWikiPage': return apiSetWikiPage(pin, body.name, body.page);
    case 'wikiFind': return apiWikiFind(pin, body.title, body.code);
    case 'played': return apiPlayed(pin, body.id, false);
    case 'clearPlayed': return apiPlayed(pin, body.id, true);
    case 'setYomi': return apiSetYomi(pin, body.map);
    default: return { ok: false, error: '不明な操作です' };
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- ショートカットからの取り込み ---------- */
function handlePost(e, ctx) {
  use_(ctx);
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return text_('エラー：送られてきたデータを読み取れませんでした。');
  }
  // アプリ画面からの読み書き（ショートカットからの取り込みとは別）
  if (body && body.action) {
    try {
      return json_(api_(body));
    } catch (err) {
      return json_({ ok: false, error: 'サーバーでエラーが起きました：' + err.message });
    }
  }
  const props = P_();
  if (!body.token || String(body.token).trim() !== props.getProperty('TOKEN')) {
    return text_('エラー：合言葉（TOKEN）が違います。ショートカットの設定を確認してください。');
  }
  const target = LIST_LABELS[String(body.list || '').trim()];
  if (!target) return text_('エラー：取り込み先の選択が読み取れませんでした。');

  let data = body.items;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (err) {
      return text_('エラー：ページの読み取り結果を受け取れませんでした。');
    }
  }
  if (data && data.error) return text_('エラー：' + data.error);
  const items = Array.isArray(data) ? data : (data && data.items) || [];
  if (!items.length) {
    return text_('作品が見つかりませんでした。一覧ページを開いた状態で、もう一度お試しください。');
  }

  // FANZAのマイリストは、フォルダ名をタグとして付ける
  const listTag = (target[0] === 'FANZA' && target[1] === 'mylist' && data && data.listName) ? clip_(data.listName, 30).trim() : '';
  const res = importItems_(target[0], target[1], items, listTag);
  props.setProperty('LAST_IMPORT', new Date().toISOString());

  let msg = res.total + '件を取り込みました（新しく追加 ' + res.added + '件・更新 ' + res.updated + '件）';
  if (listTag) msg += '\nタグ「' + listTag + '」を付けました。';
  if (res.skipped) msg += '\n別のサービスの作品 ' + res.skipped + '件は除外しました。';
  if (data && data.note) msg += '\n（読み取り：' + String(data.note).slice(0, 200) + '）';
  if (data && data.partial) {
    msg += '\n※時間内に最後まで読み込めませんでした。ページを閉じずに、もう一度ショートカットを実行すると続きから取り込みます。';
  }
  if (res.enrich.tried) {
    msg += '\n出演者の自動取得：' + res.enrich.found + '件で取得';
    if (res.enrich.tried - res.enrich.found > 0) {
      msg += '（' + (res.enrich.tried - res.enrich.found) + '件は記載なし）';
    }
  } else if (target[0] === 'FANZA' && !hasDmmKeys_()) {
    msg += '\n※DMMのAPIを設定すると出演者を自動で取得できます。';
  }
  return text_(msg);
}

// H-NEXTの詳細から読み取った品番・タグ・シリーズ・メーカーを作品に反映する
function applyExtra_(r, it) {
  let ch = false;
  if (it.__dupCode) return false; // 同じ品番が複数の作品に付いている読み取りは信用しない
  if (it.series && /^#/.test(String(it.series))) it.series = '';
  if (it.code && r.code !== String(it.code)) { r.code = clip_(it.code, 40); ch = true; }
  if (it.genres && r.genres !== String(it.genres)) { r.genres = clip_(it.genres, 300); ch = true; }
  if (it.series && !r.series) { r.series = clip_(it.series, 200); ch = true; }
  if (it.maker && !r.maker) { r.maker = clip_(it.maker, 200); ch = true; }
  return ch;
}
function importItems_(service, flag, items, tag) {
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const index = {};
    const byTitle = {};
    rows.forEach(function (r, i) {
      index[r.id] = i;
      if (r.title) byTitle[r.service + '|' + r.title] = i;
    });
    const now = new Date().toISOString();
    const res = { total: 0, added: 0, updated: 0, skipped: 0, newIds: [] };
    const seen = {};
    // 同じ品番が2つ以上の作品に付いていたら、読み取りの取り違えとして品番などを使わない
    const codeCount = {};
    items.forEach(function (it) { if (it && it.code) codeCount[it.code] = (codeCount[it.code] || 0) + 1; });
    items.forEach(function (it) { if (it && it.code && codeCount[it.code] > 1) it.__dupCode = true; });

    items.forEach(function (it) {
      if (!it || !it.cid) return;
      if (it.service && it.service !== service) { res.skipped++; return; }
      let id = service + ':' + String(it.cid).trim();
      // 読み取り方が変わって番号が違っても、同じタイトルの作品は同じ作品として扱う
      if (service === 'FANZA' && index[id] === undefined && it.title && byTitle[service + '|' + clip_(it.title, 300)] !== undefined) {
        id = rows[byTitle[service + '|' + clip_(it.title, 300)]].id;
      }
      if (seen[id]) return;
      seen[id] = true;
      res.total++;

      const flags = (flag !== 'bought' && service === 'FANZA') ? [flag, 'bought'] : [flag];
      if (index[id] === undefined) {
        const r = blankRow_();
        r.id = id;
        r.service = service;
        r.cid = String(it.cid).trim();
        r.title = clip_(it.title, 300);
        r.url = clip_(it.url, 500);
        r.thumb = clip_(it.thumb, 500);
        r.lists = flags.join(',');
        r.addedAt = now;
        r.updatedAt = now;
        r.endDate = clip_(it.endDate, 10);
        if (tag) r.tags = tag;
        applyExtra_(r, it);
        rows.push(r);
        index[id] = rows.length - 1;
        if (r.title) byTitle[service + '|' + r.title] = rows.length - 1;
        res.added++;
        res.newIds.push(id);
      } else {
        const r = rows[index[id]];
        if (r.deleted === '1') { res.total--; return; } // 削除した作品は取り込み直さない
        let changed = false;
        const lists = splitList_(r.lists);
        flags.forEach(function (f) {
          if (lists.indexOf(f) < 0) { lists.push(f); changed = true; }
        });
        r.lists = lists.join(',');
        if (!r.title && it.title) { r.title = clip_(it.title, 300); changed = true; }
        if (it.thumb && !r.thumb) { r.thumb = clip_(it.thumb, 500); changed = true; }
        if (it.url && !r.url) { r.url = clip_(it.url, 500); changed = true; }
        if (it.endDate && it.endDate !== r.endDate) { r.endDate = clip_(it.endDate, 10); changed = true; }
        if (applyExtra_(r, it)) changed = true;
        if (tag) {
          const tags = String(r.tags || '').split('、').map(function (x) { return x.trim(); }).filter(String);
          if (tags.indexOf(tag) < 0) { tags.push(tag); r.tags = tags.join('、'); changed = true; }
        }
        if (changed) { r.updatedAt = now; res.updated++; }
      }
    });

    res.enrich = { tried: 0, found: 0 };
    if (service === 'FANZA' && hasDmmKeys_()) {
      res.newIds.slice(0, ENRICH_LIMIT).forEach(function (id) {
        const r = rows[index[id]];
        res.enrich.tried++;
        if (enrichRow_(r) && r.actresses) res.enrich.found++;
      });
    }
    applyFolderMap_(rows, jsonProp_('FOLDER_MAP'));
    fixMakerSeries_(rows);
    writeRows_(sheet, rows);
    return res;
  } finally {
    lock.releaseLock();
  }
}

// H-NEXTの「シリーズ・メーカー」は並び順がばらばらなので、メーカー名がシリーズに入った作品を直す。
// 「メーカーとして使われている回数がシリーズとしての回数より多い名前」をメーカー名とみなす。
// 手動で設定したシリーズ（seriesManual）には触らない。
function fixMakerSeries_(rows) {
  const asMaker = {}, asSeries = {};
  rows.forEach(function (r) {
    if (r.deleted === '1') return;
    if (r.maker) asMaker[r.maker] = (asMaker[r.maker] || 0) + 1;
    if (r.series) asSeries[r.series] = (asSeries[r.series] || 0) + 1;
  });
  const isMaker = function (n) { return !!n && (asMaker[n] || 0) > (asSeries[n] || 0); };
  let n = 0;
  rows.forEach(function (r) {
    if (r.deleted === '1' || r.service === 'FANZA' || r.seriesManual || !r.series || !isMaker(r.series)) return;
    const s = r.series, m = r.maker;
    const score = function (x) { return (asMaker[x] || 0) - (asSeries[x] || 0); };
    if (m && m !== s && score(m) < score(s)) { r.series = m; r.maker = s; } // 入れ替え（例：シリーズ DOC／メーカー 街角シロウトナンパ！）
    else if (!m) { r.series = ''; r.maker = s; }                             // 名前が1つだけ：メーカー名として残す
    else { return; }
    n++;
  });
  return n;
}

/* ---------- DMM（FANZA）の公式APIで作品情報を取得 ---------- */
function hasDmmKeys_() {
  const p = P_();
  return !!(p.getProperty('DMM_API_ID') && p.getProperty('DMM_AFFILIATE_ID'));
}

function enrichRow_(r) {
  if (r.service !== 'FANZA' || !hasDmmKeys_()) return false;
  const p = P_();
  // 作品番号が分かっている場合は番号で、分からない場合（新しい購入済みページ）はタイトルで探す
  const byTitle = /^(cr|t)-/.test(r.cid);
  if (byTitle && !r.title) return false;
  const url = 'https://api.dmm.com/affiliate/v3/ItemList?api_id=' + encodeURIComponent(p.getProperty('DMM_API_ID')) +
    '&affiliate_id=' + encodeURIComponent(p.getProperty('DMM_AFFILIATE_ID')) +
    '&site=FANZA&output=json' +
    (byTitle ? '&hits=5&keyword=' + encodeURIComponent(r.title.slice(0, 60)) : '&hits=1&cid=' + encodeURIComponent(r.cid));
  try {
    const resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return false;
    const json = JSON.parse(resp.getContentText());
    const items = (json.result && json.result.items) || [];
    let item = items[0];
    if (byTitle) {
      const norm = function (t) { return String(t || '').replace(/[\s　【】\[\]（）()!！?？・…]/g, '').toLowerCase(); };
      const mine = norm(r.title);
      item = items.filter(function (it) {
        const t = norm(it.title);
        return t && (t === mine || t.indexOf(mine) === 0 || mine.indexOf(t) === 0);
      })[0];
    }
    if (!item) { r.enriched = 'none'; return false; }
    if (byTitle && item.content_id) r.cid = item.content_id;
    if (byTitle && item.URL) r.url = item.URL;
    const info = item.iteminfo || {};
    const names = function (arr) { return (arr || []).map(function (a) { return a.name; }).join('、'); };
    if (!r.actresses) r.actresses = names(info.actress);
    r.maker = names(info.maker);
    r.series = names(info.series);
    if (item.date) r.releaseDate = String(item.date).slice(0, 10);
    if (!r.title && item.title) r.title = item.title;
    if (item.imageURL && item.imageURL.large) r.thumb = item.imageURL.large;
    if (item.URL && !r.url) r.url = item.URL;
    r.enriched = '1';
    r.updatedAt = new Date().toISOString();
    return true;
  } catch (err) {
    return false;
  }
}

function enrichMissing_() {
  if (!hasDmmKeys_()) return -1;
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    let n = 0;
    rows.forEach(function (r) {
      if (n >= ENRICH_LIMIT) return;
      if (r.service === 'FANZA' && !r.enriched) {
        enrichRow_(r);
        n++;
      }
    });
    writeRows_(sheet, rows);
    return n;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 画面から呼ばれる機能（すべてPINが必要） ---------- */
function apiGetAll(pin) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const props = P_();
  const rows = readRows_(getSheet_());
  return {
    ok: true,
    items: rows.filter(function (r) { return r.deleted !== '1'; }).map(toClient_),
    favPerformers: JSON.parse(props.getProperty('FAV_PERFORMERS') || '[]'),
    folderMap: jsonProp_('FOLDER_MAP'),
    faces: jsonProp_('PERF_FACES'),
    tagRules: jsonProp_('TAG_RULES'),
    wikiPages: jsonProp_('WIKI_PAGES'),
    yomi: readYomi_(),
    lastImport: props.getProperty('LAST_IMPORT') || '',
    hasDmm: hasDmmKeys_(),
    searchUrls: SEARCH_URLS
  };
}

function apiUpdate(pin, id, patch) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const i = rows.findIndex(function (r) { return r.id === id; });
    if (i < 0) return { ok: false, error: '作品が見つかりません' };
    EDITABLE.forEach(function (k) {
      if (patch && Object.prototype.hasOwnProperty.call(patch, k)) {
        let v = patch[k];
        if (k === 'watched' || k === 'appFav') v = v ? '1' : '';
        rows[i][k] = clip_(v, 2000);
      }
    });
    rows[i].updatedAt = new Date().toISOString();
    writeRow_(sheet, i, rows[i]);
    return { ok: true, item: toClient_(rows[i]) };
  } finally {
    lock.releaseLock();
  }
}

function apiDelete(pin, id) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const i = rows.findIndex(function (r) { return r.id === id; });
    if (i < 0) return { ok: false, error: '作品が見つかりません' };
    // 行は残して「削除済み」の印を付ける（次の取り込みで復活しないように）
    rows[i].deleted = '1';
    rows[i].updatedAt = new Date().toISOString();
    writeRow_(sheet, i, rows[i]);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function apiBulkAddActress(pin, ids, names) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  if (!Array.isArray(ids) || !Array.isArray(names) || !ids.length || !names.length) return { ok: false, error: '作品か出演者が選ばれていません' };
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const want = {};
    ids.forEach(function (id) { want[id] = true; });
    const clean = names.map(function (n) { return String(n).trim().slice(0, 100); }).filter(String);
    let n = 0;
    const now = new Date().toISOString();
    rows.forEach(function (r) {
      if (!want[r.id]) return;
      const cur = String(r.actresses || '').split(/[、,]/).map(function (x) { return x.trim(); }).filter(String);
      let changed = false;
      clean.forEach(function (name) { if (cur.indexOf(name) < 0) { cur.push(name); changed = true; } });
      if (changed) { r.actresses = cur.join('、'); r.updatedAt = now; n++; }
    });
    writeRows_(sheet, rows);
    return { ok: true, updated: n };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- マイリストのフォルダ名を出演者・シリーズとして使う ---------- */
function jsonProp_(key) {
  try { return JSON.parse(P_().getProperty(key) || '{}') || {}; } catch (e) { return {}; }
}
// フォルダ（タグ）の振り分け設定を、作品に反映する。戻り値は変わった作品数
function applyFolderMap_(rows, map) {
  if (!map || !Object.keys(map).length) return 0;
  const now = new Date().toISOString();
  let n = 0;
  rows.forEach(function (r) {
    if (r.deleted === '1' || !r.tags) return;
    let changed = false;
    String(r.tags).split('、').map(function (x) { return x.trim(); }).filter(String).forEach(function (t) {
      const m = map[t];
      if (!m || (m.type !== 'performer' && m.type !== 'series')) return;
      const name = String(m.name || t).trim();
      if (!name) return;
      if (m.type === 'performer') {
        const cur = String(r.actresses || '').split(/[、,]/).map(function (x) { return x.trim(); }).filter(String);
        if (cur.indexOf(name) < 0) { cur.push(name); r.actresses = cur.join('、'); changed = true; }
      } else if (!r.seriesManual) {
        r.seriesManual = name; changed = true;
      }
    });
    if (changed) { r.updatedAt = now; n++; }
  });
  return n;
}
function apiSetFolderMap(pin, map) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  if (!map || typeof map !== 'object') return { ok: false, error: '設定が正しくありません' };
  const clean = {};
  Object.keys(map).slice(0, 300).forEach(function (k) {
    const m = map[k] || {};
    if (m.type !== 'performer' && m.type !== 'series') return;
    clean[String(k).slice(0, 100)] = { type: m.type, name: String(m.name || '').trim().slice(0, 100) };
  });
  const lock = L_();
  lock.waitLock(30000);
  try {
    P_().setProperty('FOLDER_MAP', JSON.stringify(clean));
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const n = applyFolderMap_(rows, clean);
    if (n) writeRows_(sheet, rows);
    return { ok: true, applied: n, folderMap: clean };
  } finally {
    lock.releaseLock();
  }
}
// 出演者の顔写真に使う作品を保存（idが空なら自動に戻す）
function apiSetFace(pin, name, id) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  name = String(name || '').trim().slice(0, 100);
  if (!name) return { ok: false, error: '出演者名がありません' };
  const faces = jsonProp_('PERF_FACES');
  if (id) faces[name] = String(id).slice(0, 200); else delete faces[name];
  P_().setProperty('PERF_FACES', JSON.stringify(faces));
  return { ok: true, faces: faces };
}

/* ---------- 視聴履歴（再生ボタンを押した日時と回数） ---------- */
function apiPlayed(pin, id, clear) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const i = rows.findIndex(function (r) { return r.id === id; });
    if (i < 0) return { ok: false, error: '作品が見つかりません' };
    if (clear) { rows[i].playedAt = ''; rows[i].playCount = ''; }
    else { rows[i].playedAt = new Date().toISOString(); rows[i].playCount = String(Number(rows[i].playCount || 0) + 1); }
    writeRow_(sheet, i, rows[i]);
    return { ok: true, item: toClient_(rows[i]) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 出演者のふりがな（五十音タブ用。「yomi」シートに保存） ---------- */
function yomiSheet_() {
  const ss = S_();
  let sh = ss.getSheetByName('yomi');
  if (!sh) { sh = ss.insertSheet('yomi'); sh.getRange(1, 1, 1, 2).setValues([['name', 'yomi']]).setFontWeight('bold'); sh.setFrozenRows(1); }
  return sh;
}
function readYomi_() {
  const sh = yomiSheet_(), last = sh.getLastRow(), map = {};
  if (last < 2) return map;
  sh.getRange(2, 1, last - 1, 2).getValues().forEach(function (v) { if (v[0] && v[1]) map[String(v[0])] = String(v[1]); });
  return map;
}
// ch：{名前: ふりがな}。ふりがなが空なら、その名前を消す
function writeYomi_(ch) {
  const map = readYomi_();
  Object.keys(ch).forEach(function (k) { if (ch[k]) map[k] = ch[k]; else delete map[k]; });
  const sh = yomiSheet_(), keys = Object.keys(map);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();
  if (keys.length) { const r = sh.getRange(2, 1, keys.length, 2); r.setNumberFormat('@'); r.setValues(keys.map(function (k) { return [k, map[k]]; })); }
  return map;
}
function apiSetYomi(pin, map) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const ch = {};
  Object.keys(map || {}).slice(0, 2000).forEach(function (k) {
    const name = String(k).trim().slice(0, 100);
    if (name) ch[name] = String(map[k] || '').trim().slice(0, 100);
  });
  const lock = L_();
  lock.waitLock(30000);
  try { return { ok: true, yomi: writeYomi_(ch) }; } finally { lock.releaseLock(); }
}

/* ---------- 自動タグのルール（判定は画面側で行う） ---------- */
function apiSetTagRules(pin, data) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const list = data && Array.isArray(data.rules) ? data.rules : [];
  const rules = list.slice(0, 200).map(function (r) {
    return {
      words: (Array.isArray(r.words) ? r.words : []).map(function (w) { return String(w).trim().slice(0, 50); }).filter(String).slice(0, 20),
      tag: String(r.tag || '').trim().slice(0, 50)
    };
  }).filter(function (r) { return r.words.length && r.tag; });
  const json = JSON.stringify({ rules: rules });
  if (json.length > 8500) return { ok: false, error: 'ルールが多すぎて保存できません。少し減らしてください' };
  P_().setProperty('TAG_RULES', json);
  return { ok: true, count: rules.length };
}

/* ---------- シリーズ・出演者のまとめて変更 ---------- */
// 作品の行をまとめて書き換える共通処理（fn が true を返した行だけ更新日時を付ける）
function editRows_(fn) {
  const lock = L_();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_();
    const rows = readRows_(sheet);
    const now = new Date().toISOString();
    let n = 0;
    rows.forEach(function (r) { if (r.deleted === '1') return; if (fn(r)) { r.updatedAt = now; n++; } });
    if (n) writeRows_(sheet, rows);
    return n;
  } finally {
    lock.releaseLock();
  }
}
function seriesOfRow_(r) { return r.seriesManual === '-' ? '' : String(r.seriesManual || r.series || '').trim(); }
// まとめて削除（取り込み直しても復活しないよう deleted に印を付ける）
function apiBulkDelete(pin, ids) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  if (!Array.isArray(ids) || !ids.length) return { ok: false, error: '作品が選ばれていません' };
  const want = {};
  ids.slice(0, 5000).forEach(function (id) { want[id] = true; });
  const n = editRows_(function (r) { if (!want[r.id]) return false; r.deleted = '1'; return true; });
  return { ok: true, deleted: n };
}
// まとめて登録：選んだ作品のシリーズ名を上書き
function apiBulkSetSeries(pin, ids, name) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  name = String(name || '').trim().slice(0, 100);
  if (!Array.isArray(ids) || !ids.length || !name) return { ok: false, error: '作品かシリーズ名が選ばれていません' };
  const want = {};
  ids.forEach(function (id) { want[id] = true; });
  const n = editRows_(function (r) { if (!want[r.id] || r.seriesManual === name) return false; r.seriesManual = name; return true; });
  return { ok: true, updated: n };
}
// シリーズ名の変更（to が空なら削除＝「-」にして自動のシリーズ名にも戻らないようにする）
function apiRenameSeries(pin, from, to) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  from = String(from || '').trim(); to = String(to || '').trim().slice(0, 100);
  if (!from) return { ok: false, error: 'シリーズ名がありません' };
  const n = editRows_(function (r) { if (seriesOfRow_(r) !== from) return false; r.seriesManual = to || '-'; return true; });
  return { ok: true, updated: n };
}
// 出演者名の変更（to が空なら削除）。お気に入り・顔写真・フォルダの振り分けも合わせる
function apiRenamePerformer(pin, from, to) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  from = String(from || '').trim(); to = String(to || '').trim().slice(0, 100);
  if (!from) return { ok: false, error: '出演者名がありません' };
  const n = editRows_(function (r) {
    const cur = String(r.actresses || '').split(/[、,]/).map(function (x) { return x.trim(); }).filter(String);
    const k = cur.indexOf(from);
    if (k < 0) return false;
    cur.splice(k, 1);
    if (to && cur.indexOf(to) < 0) cur.splice(k, 0, to);
    r.actresses = cur.join('、');
    return true;
  });
  const props = P_();
  let fav = [];
  try { fav = JSON.parse(props.getProperty('FAV_PERFORMERS') || '[]'); } catch (e) {}
  const fk = fav.indexOf(from);
  if (fk >= 0) { fav.splice(fk, 1); if (to && fav.indexOf(to) < 0) fav.push(to); props.setProperty('FAV_PERFORMERS', JSON.stringify(fav)); }
  const faces = jsonProp_('PERF_FACES');
  if (faces[from]) { if (to && !faces[to]) faces[to] = faces[from]; delete faces[from]; props.setProperty('PERF_FACES', JSON.stringify(faces)); }
  const ym = readYomi_();
  if (ym[from]) { const ch = {}; if (to && !ym[to]) ch[to] = ym[from]; ch[from] = ''; writeYomi_(ch); }
  const wp = jsonProp_('WIKI_PAGES');
  if (wp[from]) { if (to && !wp[to]) wp[to] = wp[from]; delete wp[from]; props.setProperty('WIKI_PAGES', JSON.stringify(wp)); }
  const map = jsonProp_('FOLDER_MAP');
  let mapChanged = false;
  Object.keys(map).forEach(function (t) {
    const m = map[t];
    if (m.type !== 'performer' || String(m.name || t).trim() !== from) return;
    if (to) m.name = to; else delete map[t]; // 削除したら振り分けも「何もしない」に
    mapChanged = true;
  });
  if (mapChanged) props.setProperty('FOLDER_MAP', JSON.stringify(map));
  return { ok: true, updated: n };
}

/* ---------- wiki（sougouwiki）に出演者ページがあるか確認 ---------- */
function eucjp_(str) {
  const bytes = Utilities.newBlob('').setDataFromString(String(str), 'EUC-JP').getBytes();
  return bytes.map(function (b) { const v = (b + 256) % 256; return '%' + (v < 16 ? '0' : '') + v.toString(16).toUpperCase(); }).join('');
}
// 出演者名の表記ゆれ候補（空白・中黒を消す、全角半角をそろえる など）
function nameVariants_(n) {
  const out = [];
  const add = function (v) { v = String(v || '').trim(); if (v && out.indexOf(v) < 0) out.push(v); };
  add(n);
  add(String(n).replace(/[\s　・･]/g, ''));
  add(String(n).normalize('NFKC'));
  add(String(n).normalize('NFKC').replace(/[\s・･]/g, ''));
  add(String(n).replace(/[（(].*?[）)]/g, ''));
  return out.slice(0, 4);
}
// 出演者ごとに、開くwikiのページ名を返す。登録済みのページがあればそれ、なければ表記ゆれを順に試す
// result[名前] = ページ名（見つからなければ false）
function apiWikiCheck(pin, names) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  if (!Array.isArray(names)) return { ok: false, error: '出演者名がありません' };
  const cache = C_();
  const saved = jsonProp_('WIKI_PAGES');
  const result = {};
  const list = names.map(function (n) { return String(n || '').trim(); }).filter(String).slice(0, 10);
  list.forEach(function (n) {
    if (saved[n]) { result[n] = saved[n]; return; }
    const hit = cache.get('wiki2:' + n);
    if (hit !== null) { result[n] = hit === '' ? false : hit; return; }
    const vars = nameVariants_(n);
    let res = [];
    try {
      res = UrlFetchApp.fetchAll(vars.map(function (v) {
        return { url: 'https://seesaawiki.jp/w/sougouwiki/d/' + eucjp_(v), muteHttpExceptions: true, followRedirects: true };
      }));
    } catch (e) { result[n] = n; return; } // 確認できないときは、名前のページを直接開く
    let page = false;
    for (let k = 0; k < vars.length; k++) { if (res[k] && res[k].getResponseCode() === 200) { page = vars[k]; break; } }
    result[n] = page;
    cache.put('wiki2:' + n, page || '', 21600);
  });
  return { ok: true, result: result };
}
// 出演者の「正しいwikiのページ」を登録（page が空なら登録を消して自動に戻す）
function apiSetWikiPage(pin, name, page) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  name = String(name || '').trim().slice(0, 100); page = String(page || '').trim().slice(0, 200);
  if (!name) return { ok: false, error: '出演者名がありません' };
  const saved = jsonProp_('WIKI_PAGES');
  if (page) saved[name] = page; else delete saved[name];
  P_().setProperty('WIKI_PAGES', JSON.stringify(saved));
  C_().remove('wiki2:' + name);
  return { ok: true, wikiPages: saved };
}
// タイトルの一部でwikiを何回か検索し、ヒットしたページを候補として返す（名前が分からない出演者を探す用）
function titleFragments_(title) {
  let t = String(title || '').normalize('NFKC');
  t = t.replace(/【[^】]*】|\[[^\]]*\]|［[^］]*］|〔[^〕]*〕/g, ' ').replace(/[A-Za-z]{2,6}-?\d{2,6}/g, ' ');
  const segs = t.split(/(?:[\s!?！？・、。…~～＆&×\/／「」『』()（）<>＜＞♪♥★☆◆◇■□●○◎※+＋=＝:：;；"“”'’]|\.{2,})+/)
    .map(function (x) { return x.trim(); }).filter(function (x) { return x.length >= 4; });
  const out = [];
  const add = function (v) { v = v.trim(); if (v.length >= 4 && out.indexOf(v) < 0) out.push(v); };
  // 後ろの方の言葉（シリーズものは後半に違いが出やすい）を優先し、前の方も混ぜる
  segs.slice().reverse().forEach(function (x) { add(x.length > 12 ? x.slice(-10) : x); });
  segs.forEach(function (x) { if (x.length > 12) add(x.slice(0, 10)); });
  return out.slice(0, 5);
}
function wikiSearchPages_(html) {
  const pages = {};
  const re = /<a\s[^>]*href="(?:https?:\/\/seesaawiki\.jp)?\/w\/sougouwiki\/d\/([^"#?]+)"[^>]*>([\s\S]*?)<\/a>(?=([\s\S]{0,400}))/g;
  let m;
  while ((m = re.exec(html))) {
    const name = m[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    if (!name || pages[name]) continue;
    const snip = m[3].replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    pages[name] = snip;
  }
  return pages;
}
function apiWikiFind(pin, title, code) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  code = String(code || '').trim().toUpperCase();
  // 品番があるときは、まず品番だけで探す（wikiは品番で作品を並べているので一番確実）
  let frags = code ? [code] : titleFragments_(title);
  if (!frags.length) return { ok: true, candidates: [], fragments: [] };
  const cache = C_();
  const ck = 'wfind:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, frags.join('|'), Utilities.Charset.UTF_8));
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const urls = ['https://seesaawiki.jp/w/sougouwiki/search?keywords=' + eucjp_('zzqqxxnone')]
    .concat(frags.map(function (f) { return 'https://seesaawiki.jp/w/sougouwiki/search?keywords=' + eucjp_(f); }));
  let res = [];
  try { res = UrlFetchApp.fetchAll(urls.map(function (u) { return { url: u, muteHttpExceptions: true, followRedirects: true }; })); }
  catch (e) { return { ok: false, error: 'wikiに接続できませんでした。少し待ってからお試しください' }; }
  const text = function (r) { try { return r && r.getResponseCode() === 200 ? r.getContentText('EUC-JP') : ''; } catch (e) { return ''; } };
  const base = wikiSearchPages_(text(res[0])); // 検索結果にいつも出るリンク（メニューなど）は除く
  const score = {};
  frags.forEach(function (f, k) {
    const pages = wikiSearchPages_(text(res[k + 1]));
    Object.keys(pages).forEach(function (p) {
      if (base[p] !== undefined) return;
      if (!score[p]) score[p] = { page: p, hits: 0, words: [], snippet: pages[p] };
      score[p].hits++; score[p].words.push(f);
    });
  });
  const list = Object.keys(score).map(function (k) { return score[k]; })
    .sort(function (a, b) { return b.hits - a.hits; }).slice(0, 8);
  if (code && !list.length && frags.length === 1) return apiWikiFind(pin, title, ''); // 品番で見つからなければタイトルで
  const out = { ok: true, candidates: list, fragments: frags, byCode: !!code };
  cache.put(ck, JSON.stringify(out), 21600);
  return out;
}

function apiTogglePerformer(pin, name) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const props = P_();
  const list = JSON.parse(props.getProperty('FAV_PERFORMERS') || '[]');
  const i = list.indexOf(name);
  if (i >= 0) list.splice(i, 1); else list.push(String(name).slice(0, 100));
  props.setProperty('FAV_PERFORMERS', JSON.stringify(list));
  return { ok: true, favPerformers: list };
}

function apiChangePin(pin, newPin) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  if (!/^\d{4,8}$/.test(String(newPin))) return { ok: false, error: 'PINは4〜8桁の数字にしてください' };
  P_().setProperty('PIN', String(newPin));
  return { ok: true };
}

function apiEnrichMissing(pin) {
  const ng = checkPin_(pin);
  if (ng) return ng;
  const n = enrichMissing_();
  if (n < 0) return { ok: false, error: 'DMMのAPI ID・アフィリエイトIDが設定されていません' };
  return apiGetAll(pin);
}

function checkPin_(pin) {
  const cache = C_();
  const fails = Number(cache.get('PIN_FAILS') || 0);
  if (fails >= 10) return { ok: false, error: 'LOCKED' };
  const real = P_().getProperty('PIN');
  if (!real || String(pin) !== real) {
    cache.put('PIN_FAILS', String(fails + 1), 600);
    return { ok: false, error: 'PIN' };
  }
  return null;
}

/* ---------- スプレッドシートの読み書き ---------- */
function getSheet_() {
  const ss = S_();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < COLS.length) {
    // 列が増えたときは見出しを付け足す
    sheet.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
  }
  return sheet;
}

function readRows_(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const values = sheet.getRange(2, 1, last - 1, COLS.length).getValues();
  return values.filter(function (v) { return v[0]; }).map(function (v) {
    const r = {};
    COLS.forEach(function (c, i) {
      const x = v[i];
      r[c] = (x instanceof Date) ? Utilities.formatDate(x, 'Asia/Tokyo', 'yyyy-MM-dd') : String(x === null ? '' : x);
    });
    return r;
  });
}

function writeRows_(sheet, rows) {
  if (!rows.length) return;
  const values = rows.map(function (r) { return COLS.map(function (c) { return r[c] || ''; }); });
  const range = sheet.getRange(2, 1, values.length, COLS.length);
  range.setNumberFormat('@');
  range.setValues(values);
}

function writeRow_(sheet, i, r) {
  const range = sheet.getRange(i + 2, 1, 1, COLS.length);
  range.setNumberFormat('@');
  range.setValues([COLS.map(function (c) { return r[c] || ''; })]);
}

function blankRow_() {
  const r = {};
  COLS.forEach(function (c) { r[c] = ''; });
  return r;
}

function toClient_(r) {
  return {
    id: r.id, service: r.service, cid: r.cid, title: r.title, url: r.url, thumb: r.thumb,
    lists: splitList_(r.lists), addedAt: r.addedAt, actresses: r.actresses, maker: r.maker,
    series: r.series, releaseDate: r.releaseDate, endDate: r.endDate,
    watched: r.watched === '1', appFav: r.appFav === '1', tags: r.tags, memo: r.memo,
    seriesManual: r.seriesManual, code: r.code, genres: r.genres,
    playedAt: r.playedAt, playCount: Number(r.playCount || 0)
  };
}

function splitList_(s) {
  return String(s || '').split(',').map(function (x) { return x.trim(); }).filter(String);
}

function clip_(v, n) {
  return String(v === undefined || v === null ? '' : v).slice(0, n);
}

function text_(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}
