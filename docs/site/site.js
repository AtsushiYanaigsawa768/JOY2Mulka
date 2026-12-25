// 大会の形（4 つの選択）で手順を絞り込む。JavaScript が無くても全文は読める。
(function () {
  var DIMS = {
    start: { name: 'スタート', opts: [['time', 'タイムスタート'], ['lift', 'リフトアップ・パンチング']] },
    card: { name: 'カード', opts: [['emit', 'Eカード'], ['si', 'SI（SIAC ではない）'], ['siac', 'SIAC']] },
    rank: { name: '規則', opts: [['rank', 'ランキング対象大会'], ['kon', '公認大会'], ['none', 'どちらでもない']] },
    kind: { name: '種類', opts: [['kojin', '個人戦'], ['relay', 'リレー'], ['prac', '練習会']] }
  };
  // 組み合わせについての知らせ。どのページでも出す
  var NOTES = [
    [{ rank: 'rank', start: 'lift' }, '日本ランキング対象大会には、タイムスタートを勧めます。エリートランキング対象クラスでは、スタート時刻を必ず事前に決めます。リフトアップ・パンチングスタートにする場合も、時刻は決めておいてください。', 'index#d-start'],
    [{ rank: 'kon', start: 'lift' }, '公認大会でも、決められた時刻から計るのが基本です。リフトアップ・パンチングスタートにするかは、イベントアドバイザーと競技責任者に確かめてください。', 'index#d-start'],
    [{ kind: 'relay', start: 'lift' }, 'リレーでは、リフトアップ・パンチングスタートの設定を使いません。このサイトも、リレーではタイムスタートの手順を出します。', 'relay#files'],
    [{ kind: 'relay', rank: 'rank' }, '日本ランキングの種目は、フォレスト（ロング、ミドル）とスプリントで、リレーは入っていません。個人戦も同じ日にあるなら、その部分に規則が当てはまります。', 'rules#ranking'],
    [{ kind: 'relay', rank: 'kon' }, '公認大会の区分は、フォレスト（ロング、ミドル）とスプリントで、リレーは入っていません。JOA の規則でリレーを開くのは全日本大会です。どの規則に従うかを、競技責任者に確かめてください。', 'rules#approved'],
    [{ kind: 'prac', rank: 'rank' }, 'ランキング対象大会は、練習会の簡単な手順では足りません。種類を「個人戦」に変えて、大会の手順で進めてください。', 'rules#ranking'],
    [{ kind: 'prac', rank: 'kon' }, '公認大会は、練習会の簡単な手順では足りません。種類を「個人戦」に変えて、大会の手順で進めてください。', 'rules#approved'],
    [{ kind: 'prac' }, '練習会は、「練習会」のページだけで足ります。ほかのページは、くわしく知りたいときに読んでください。', 'practice', 'schedule prepare eve day after relay'],
    [{ card: 'emit', start: 'time' }, 'Eカードのタイムスタートでは、読み取りの PC の時計で記録が決まります。時計は、当日の朝に必ず合わせてください。Mulka2 が動いていないときは、カードを読み取り機にのせないでください。', 'day#s24', 'index prepare eve day trouble']
  ];
  var searched = '', KEY = 'keisen-choice', OLD = 'keisen-before', page = document.body.dataset.page, root = page === 'index' ? 'site/' : '';
  var $ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var now = document.getElementById('now'), input = document.getElementById('q'), none = document.getElementById('none');

  function valid(d, v) { return DIMS[d].opts.some(function (o) { return o[0] === v; }); }
  function read(q) { // URL の文字列 → 選択
    var p = new URLSearchParams(q), s = {};
    Object.keys(DIMS).forEach(function (d) { if (valid(d, p.get(d))) s[d] = p.get(d); });
    return s;
  }
  function query(s) {
    return Object.keys(DIMS).filter(function (d) { return s[d]; }).map(function (d) { return d + '=' + s[d]; }).join('&');
  }
  function label(d, v) { return DIMS[d].opts.filter(function (o) { return o[0] === v; })[0][1]; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function href(t) { var a = t.split('#'); return (a[0] === 'index' ? (root ? 'index.html' : '../index.html') : root + a[0] + '.html') + (a[1] ? '#' + a[1] : ''); }

  // URL に選択があればそれを使い、無ければ前に選んだものを使う
  var state = read(location.search);
  if (!query(state)) { try { state = read(localStorage.getItem(KEY) || ''); } catch (e) { /* 保存できない環境 */ } }

  // サイト内のリンクの、もとの行き先を覚える（リンク自身が選択を持つことがある：?card=emit）
  $('a[href]').forEach(function (a) {
    var m = a.getAttribute('href').match(/^((?![a-z]+:)[^?#]*\.html)?(\?[^#]*)?(#.*)?$/);
    if (m && m[1]) { a._to = [m[1], read(m[2] || ''), m[3] || '']; }
  });

  function buildPick(box, d) {
    var g = el('div', 'opts'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', DIMS[d].name);
    DIMS[d].opts.forEach(function (o) {
      var b = el('button', '', o[1]); b.type = 'button'; b.value = o[0]; b.dataset.dim = d; g.appendChild(b);
    });
    box.appendChild(g);
  }
  $('.pick').forEach(function (p) { buildPick(p, p.dataset.dim); });
  var pickBox, choice = document.getElementById('choice');
  if (choice) {
    choice.hidden = false;
    pickBox = el('details'); pickBox.appendChild(el('summary', '', '大会の形を選ぶ')); choice.appendChild(pickBox);
    pickBox.open = Object.keys(DIMS).some(function (d) { return !state[d]; }); // 4 つとも決まっていれば畳む
    Object.keys(DIMS).forEach(function (d) {
      var r = el('div', 'row'); r.appendChild(el('span', 'dim', DIMS[d].name)); buildPick(r, d); pickBox.appendChild(r);
    });
    pickBox.appendChild(el('p', 'hint', 'ボタンを押すと、当てはまらない手順が隠れます。もう一度押すと、選ぶ前に戻ります。'));
    var box = el('div'); box.id = 'combo'; choice.appendChild(box);
  }

  function matches(e) {
    return Object.keys(DIMS).every(function (d) {
      // リレーは、スタートの選択に関係なく、リフトアップ・パンチングスタートの設定を使わない
      var v = d === 'start' && state.kind === 'relay' ? 'time' : state[d];
      return !v || !e.dataset[d] || e.dataset[d].split(' ').indexOf(v) !== -1;
    });
  }
  var conds = $('[data-start],[data-card],[data-rank],[data-kind]');
  // 選んだ項目の札は、どの行にも同じものが付くので出さない
  var TAGS = {
    'Eカード': 'card', 'SI・SIAC': 'card', 'SIAC': 'card', 'SI（SIAC以外）': 'card',
    'タイムスタート': 'start', 'リフトアップ・パンチング': 'start',
    'ランキング対象大会': 'rank', '公認大会': 'rank', 'ランキング対象・公認': 'rank', 'どちらでもない大会': 'rank', '公認でない大会': 'rank',
    '個人戦': 'kind', 'リレー': 'kind', '練習会': 'kind', '個人戦・練習会': 'kind', '大会': 'kind'
  };
  var tags = $('.tag');
  var norm = function (s) { return s.normalize('NFKC').toLowerCase().replace(/\s+/g, ''); };

  // 困ったとき：症状の見出しだけを並べ、押すと手順が開く
  if (input) $('.fault').forEach(function (f) {
    var d = el('details'), u = el('summary');
    u.appendChild($('h3', f)[0]); d.appendChild(u);
    while (f.firstChild) d.appendChild(f.firstChild);
    f.appendChild(d); f._d = d;
    f._key = norm(u.textContent + (f.dataset.q || '')); f._all = norm(f.textContent + (f.dataset.q || ''));
  });

  function openPick() { choice.hidden = pickBox.hidden = false; pickBox.open = true; choice.classList.remove('bare'); }

  function apply() {
    conds.forEach(function (e) { e.hidden = !matches(e); });
    tags.forEach(function (t) { var d = TAGS[t.textContent]; t.hidden = !!state[d] || (d === 'start' && state.kind === 'relay'); });
    $('button[data-dim]').forEach(function (b) { b.setAttribute('aria-pressed', String(state[b.dataset.dim] === b.value)); });

    // URL、保存、リンク
    var q = query(state);
    try { localStorage.setItem(KEY, q); } catch (e) { /* 保存できない環境 */ }
    try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch (e) { /* file:// など */ }
    $('a[href]').forEach(function (a) {
      if (!a._to) return;
      var k = query(Object.assign({}, state, a._to[1]));
      a.setAttribute('href', a._to[0] + (k ? '?' + k : '') + a._to[2]);
    });

    // いまの選択
    now.hidden = false; now.textContent = '';
    var w = el('div', 'wrap'), chosen = Object.keys(DIMS).filter(function (d) { return state[d]; });
    var text = chosen.length ? '選択中：' + chosen.map(function (d) { return label(d, state[d]); }).join(' / ') : 'まだ選んでいません（全部の手順を表示中）';
    w.appendChild(el('span', 'cur', text));
    var a = el('a', '', chosen.length ? '変える' : '選ぶ'); a.href = page === 'index' ? '#decide' : '#choice'; w.appendChild(a);
    a.onclick = function () { if (pickBox) openPick(); };
    if (chosen.length) {
      var all = el('button', '', '全部を表示'); all.type = 'button';
      all.onclick = function () { try { localStorage.setItem(OLD, query(state)); } catch (e) { /* 保存できない環境 */ } state = {}; apply(); };
      w.appendChild(all);
      var c = el('button', 'share', 'この選択の URL をコピー'); c.type = 'button';
      c.onclick = function () {
        var ok = function () { c.textContent = 'コピーしました'; }, ng = function () { window.prompt('この URL をコピーしてください', location.href); };
        if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(ok, ng); else ng();
      };
      w.appendChild(c);
    }
    var old = {}; try { old = read(localStorage.getItem(OLD) || ''); } catch (e) { /* 保存できない環境 */ }
    if (!chosen.length && query(old)) {
      var undo = el('button', '', '選択に戻す'); undo.type = 'button';
      undo.onclick = function () { state = old; apply(); }; w.appendChild(undo);
    }
    now.appendChild(w);
    var sum = document.getElementById('summary');
    if (sum) {
      sum.hidden = false;
      var rest = Object.keys(DIMS).filter(function (d) { return !state[d]; }).map(function (d) { return DIMS[d].name; });
      sum.textContent = rest.length ? 'まだ決めていないもの：' + rest.join('、') + '。決めていない項目は、全部の場合の手順が出ます。'
        : state.kind === 'prac' ? '4 つとも決まりました。練習会のページに進んでください。' : '4 つとも決まりました。1 から順に進めてください。';
    }

    // カードが決まっていれば、選び直す入口は出さない
    var byCard = document.getElementById('by-card');
    if (byCard) byCard.hidden = !!state.card;

    // 組み合わせの知らせ
    var combo = document.getElementById('combo');
    if (combo) {
      combo.textContent = '';
      NOTES.forEach(function (n) {
        if (n[3] && n[3].split(' ').indexOf(page) === -1) return;
        if (n[0].kind === 'prac' && !n[0].rank && (page === 'practice' || state.rank === 'rank' || state.rank === 'kon')) return;
        if (!Object.keys(n[0]).every(function (d) { return state[d] === n[0][d]; })) return;
        var p = el('p', 'warn', n[1] + ' '), l = el('a', '', 'くわしく');
        l.href = href(n[2]).replace(/(\.html)/, '$1' + (q ? '?' + q : '')); p.appendChild(l); combo.appendChild(p);
      });
    }

    // 4 つとも決まっていれば、選ぶ欄は出さない（「変える」で出る）。知らせがあれば、それだけを出す
    if (choice) {
      var full = chosen.length === 4 && !pickBox.open;
      pickBox.hidden = full; choice.classList.toggle('bare', full); choice.hidden = full && !combo.childNodes.length;
      pickBox.firstChild.textContent = chosen.length === 4 ? '選んだ形を変える' : '大会の形を選ぶ';
    }

    // 困ったときの検索
    if (input) {
      var words = input.value.split(/[\s　]+/).filter(Boolean).map(norm), all = $('.fault');
      var find = function (key) { return all.filter(function (f) { return matches(f) && words.every(function (x) { return f[key].indexOf(x) !== -1; }); }); };
      var hits = find('_key'); if (!hits.length) hits = find('_all'); // 見出しに無い言葉だけ、本文から探す
      all.forEach(function (f) {
        f.hidden = hits.indexOf(f) === -1;
        if (searched !== input.value) f._d.open = words.length > 0 && hits.length === 1;
      });
      $('section.step').forEach(function (s) {
        s.hidden = $('.toc a[href="#' + s.id + '"]')[0].parentNode.hidden = !$('.fault', s).some(function (f) { return !f.hidden; });
      });
      searched = input.value;
      none.hidden = hits.length > 0;
    }
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-dim]');
    if (!b) return;
    var top = b.getBoundingClientRect().top;
    if (state[b.dataset.dim] === b.value) delete state[b.dataset.dim]; else state[b.dataset.dim] = b.value;
    apply();
    window.scrollBy(0, b.getBoundingClientRect().top - top); // 上の行が隠れても、押したボタンを動かさない
  });
  if (input) { document.getElementById('finder').hidden = false; input.addEventListener('input', apply); }
  apply();
  // 絞り込みで位置がずれるので、# の行き先へ移り直す。隠れた項目へのリンクなら、その場所を出す
  function go() {
    var t = location.hash && document.getElementById(location.hash.slice(1));
    if (!t) return;
    for (var x = t; x; x = x.parentElement) {
      if (x.hidden && x.id !== 'finder') x.hidden = false;
      if (x.tagName === 'DETAILS') x.open = true;
    }
    if (t._d) t._d.open = true;
    if (t === choice) openPick();
    t.scrollIntoView();
  }
  // 左の目次で、いま読んでいる手順を示す
  var side = $('main.side>.toc a'), steps = side.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
  function here() {
    var n = -1;
    steps.forEach(function (s, i) { if (s && !s.hidden && s.getBoundingClientRect().top < 160) n = i; });
    side.forEach(function (a, i) { a.classList.toggle('here', i === n); });
  }
  if (side.length) { window.addEventListener('scroll', here, { passive: true }); here(); }
  // 印刷では、畳んだ所も全部出す
  var shut = [];
  window.addEventListener('beforeprint', function () {
    shut = $('main details:not([open])').filter(function (d) { return !d.closest('.choice'); });
    shut.forEach(function (d) { d.open = true; });
  });
  window.addEventListener('afterprint', function () { shut.forEach(function (d) { d.open = false; }); shut = []; });
  // 同じリンクをもう一度押したときも、畳んだ所を開く
  document.addEventListener('click', function (e) {
    var a = e.target.closest('a');
    if (a && location.hash && (a.getAttribute('href') || '').slice(-location.hash.length) === location.hash && a.pathname === location.pathname) setTimeout(go);
  });
  window.addEventListener('hashchange', go);
  if (location.hash) go();
})();
