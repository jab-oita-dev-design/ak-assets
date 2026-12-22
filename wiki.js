/* エンジェルキッス「AKで探す」：wikiのページの作品名の横に、FANZA・U-NEXTで探すボタンを付ける
   ブックマーク（AKで探す）から読み込まれます。もう一度押すとボタンが消えます。 */
(function () {
  var old = document.querySelectorAll('.ak-find');
  if (old.length) { Array.prototype.forEach.call(old, function (x) { x.parentNode.removeChild(x); }); toast('AKで探す：ボタンを消しました'); return; }

  var FANZA = 'https://www.dmm.co.jp/search/=/searchstr=';
  var UNEXT = 'https://app.hnext.jp/search?freeword=';
  var CODE = /([A-Za-z]{2,7}-?\d{2,6}[A-Za-z]?)\s*$/;

  function toast(msg) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:12px;right:12px;bottom:24px;text-align:center;z-index:2147483647;background:rgb(43,35,38);color:rgb(255,255,255);padding:10px 16px;border-radius:12px;font:14px sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.25)';
    document.body.appendChild(t);
    setTimeout(function () { t.parentNode && t.parentNode.removeChild(t); }, 2600);
  }
  // U-NEXT用：メーカー名のカッコ・【】・品番などを外して、前半20文字
  function titleKey(t) {
    t = String(t || '').replace(/[（(][^（）()]*[）)]\s*$/, '').replace(/【[^】]*】|\[[^\]]*\]|［[^］]*］/g, ' ')
      .replace(/[A-Za-z]{2,7}-?\d{2,6}/g, ' ').replace(/\s+/g, ' ').trim();
    return Array.from(t).slice(0, 20).join('').trim();
  }
  // U-NEXT用：先頭のメーカー名（MGSなど）を外し、「シリーズ名＋番号」の形なら番号より後ろ（名前・年齢・職業）を外す
  function unextKey(t) {
    t = String(t || '').replace(/^\s*(?:MGS|DMM|FANZA|SOD)(?:動画)?\s+/i, '');
    var m = String(t).replace(/【[^】]*】/g, ' ').replace(/\s+/g, ' ').trim().match(/^(\D{2,30}?\s?\d{2,5})(?:\s|$)/);
    if (m && /[^\s\d]/.test(m[1])) { return m[1].trim(); }
    return titleKey(t);
  }
  // 作品名の前にある品番を探す（例：2011/01/01 KMDS-50015 作品名）
  function codeBefore(a) {
    var txt = '', n = a.previousSibling, k = 0;
    while (n && k < 4 && txt.length < 60) { txt = (n.textContent || '') + txt; if (/\n/.test(n.textContent || '')) break; n = n.previousSibling; k++; }
    var m = txt.replace(/\s+$/, '').match(CODE);
    if (m) return m[1].toUpperCase();
    var h = (a.getAttribute('href') || '').match(/cid=(?:h_\d+)?([a-z]+)0*(\d+)/i); // DMMのリンクから品番を推測
    return h ? (h[1] + '-' + h[2]).toUpperCase() : '';
  }
  function btn(label, color, getQ, base) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.style.cssText = 'margin-left:4px;padding:2px 8px;border-radius:10px;border:1px solid ' + color + ';background:rgb(255,255,255);color:' + color + ';font:12px sans-serif;cursor:pointer;vertical-align:middle';
    var timer = null, longed = false;
    function open(q) { if (q) window.open(base + encodeURIComponent(q) + (base === FANZA ? '/' : ''), '_blank'); }
    // 長押しで、検索する言葉を直してから探せる
    b.addEventListener('touchstart', function () { longed = false; timer = setTimeout(function () { longed = true; var q = window.prompt('検索する言葉を直せます', getQ()); if (q !== null) open(q.trim()); }, 600); }, { passive: true });
    b.addEventListener('touchend', function () { clearTimeout(timer); });
    b.addEventListener('touchmove', function () { clearTimeout(timer); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (longed) { longed = false; return; } open(getQ()); });
    return b;
  }

  var count = 0;
  Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) {
    var href = a.href || '', text = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (!/^https?:/.test(href) || /seesaawiki\.jp|seesaa\.net|google|twitter|x\.com|facebook|line\.me/.test(href)) return; // 外部の作品リンクだけ
    if (text.length < 6 || /^https?:/.test(text) || a.querySelector('img')) return;
    var code = codeBefore(a);
    var span = document.createElement('span');
    span.className = 'ak-find';
    span.appendChild(btn('FANZA', 'rgb(194,65,107)', function () { return code || titleKey(text); }, FANZA));
    span.appendChild(btn('U-NEXT', 'rgb(43,35,38)', function () { return unextKey(text); }, UNEXT));
    a.parentNode.insertBefore(span, a.nextSibling);
    count++;
  });
  toast(count ? 'AKで探す：' + count + '件の作品にボタンを付けました（長押しで検索語を直せます）' : 'AKで探す：作品のリンクが見つかりませんでした');
})();
