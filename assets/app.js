/* 静写 · 站点脚本
 * 两种运行模式：
 *   1) 多页模式：index.html / post.html / archive.html / about.html，各自 data-page
 *   2) 单文件模式：window.__POSTS__ 存在时（预览版），用 hash 路由在同一页里切换
 */
(function () {
  'use strict';

  var S = {
    single: false,
    page: document.body.dataset.page || 'list',
    site: {},
    posts: [],
    docs: {},
    perPage: 10,
    pageNo: 1,
    query: ''
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return MD.esc(s == null ? '' : s); };

  /* ---------- 数据 ---------- */

  function getJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }

  function loadData() {
    var p;
    if (window.__POSTS__) {
      S.single = true;
      S.posts = window.__POSTS__;
      S.docs = window.__DOCS__ || {};
      S.site = window.__SITE__ || {};
      p = Promise.resolve();
    } else {
      p = Promise.all([
        getJSON('posts/index.json').catch(function () { return { posts: [] }; }),
        getJSON('assets/site.json').catch(function () { return {}; })
      ]).then(function (r) {
        S.posts = (r[0].posts || []).filter(function (x) { return !x.draft; });
        S.site = r[1] || {};
      });
    }
    return p.then(function () {
      S.perPage = S.site.perPage || 10;
      applySiteMeta();
    });
  }

  function applySiteMeta() {
    var s = S.site;
    var t = s.title || '静写';
    document.title = S.page === 'list' ? (t + (s.subtitle ? ' · ' + s.subtitle : '')) : t;
    $$('[data-site-title]').forEach(function (el) { el.textContent = t; });
    $$('[data-site-subtitle]').forEach(function (el) { el.textContent = s.subtitle || ''; });
    $$('[data-site-author]').forEach(function (el) { el.textContent = s.author || ''; });
    $$('[data-site-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
    $$('[data-site-footer]').forEach(function (el) { el.textContent = s.footer || ''; });
  
/* 侧栏导航：由 site.json 的 nav 渲染，没有就用内置三项 */
function applyNav() {
  var el = document.getElementById('nav');
  if (!el) return;
  var page = S.page;
  var nav = (S.site && S.site.nav && S.site.nav.length) ? S.site.nav : [
    { t: '文章', h: 'index.html' },
    { t: '归档', h: 'archive.html' },
    { t: '关于', h: 'about.html' }
  ];
  el.innerHTML = nav.map(function (n) {
    var h = n.h || '#';
    var on = (h.indexOf('index.html') === 0 && page !== 'archive' && page !== 'about') ||
             (h.indexOf('archive.html') === 0 && page === 'archive') ||
             (h.indexOf('about.html') === 0 && page === 'about');
    var ext = /^https?:/i.test(h);
    return '<a class="nav-i' + (on ? ' on' : '') + '" href="' + esc(h) + '"' +
      (ext ? ' target="_blank" rel="noopener"' : '') + '><i></i>' + esc(n.t || h) + '</a>';
  }).join('');
}

/* 头像：assets/img/avatar.png 存在就换上，不存在保持渐变色块 */
function applyAva() {
  var a = document.querySelector('.ava');
  var im = document.getElementById('ava');
  if (!a || !im) return;
  var v = (S.site && S.site.ver) ? ('?v=' + S.site.ver) : '';
  var probe = new Image();
  probe.onload = function () { im.src = probe.src; a.classList.add('has-img'); };
  probe.src = 'assets/img/avatar.png' + v;
}
  var d = $('[data-site-desc]');
    if (d) d.setAttribute('content', s.subtitle || '');
  applyNav();
  applyAva();
  }

  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ---------- 视图 ---------- */

  function dateParts(d) {
    var m = String(d || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) return { y: '', s: d || '' };
    return { y: m[1], s: m[2] + '-' + m[3] };
  }

  function tagHTML(tags) {
    return (tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
  }

  function postHref(slug) {
    return S.single ? '#/p/' + encodeURIComponent(slug) : 'post.html?p=' + encodeURIComponent(slug);
  }

  function matchPost(p, q) {
    if (!q) return true;
    var hay = ((p.title || '') + ' ' + (p.summary || '') + ' ' + (p.tags || []).join(' ')).toLowerCase();
    return hay.indexOf(q) > -1;
  }

  function viewList() {
    var q = (S.query || '').trim().toLowerCase();
    var src = S.posts.filter(function (p) { return matchPost(p, q); });
    var total = src.length;
    var pages = Math.max(1, Math.ceil(total / S.perPage));
    if (S.pageNo > pages) S.pageNo = pages;
    if (S.pageNo < 1) S.pageNo = 1;
    var slice = src.slice((S.pageNo - 1) * S.perPage, S.pageNo * S.perPage);

    var html = '<div class="sec-head"><h2 class="sec-title">' +
      (q ? '搜索 · ' + esc(S.query.trim()) : '最近') + '</h2>' +
      '<a class="sec-more" href="archive.html">全部 ' + S.posts.length + ' 篇 →</a></div>';

    if (!total) {
      html += '<div class="empty">' +
        (q ? '没有匹配「' + esc(S.query.trim()) + '」的文章。' : '这里还空着，去写作台发布第一篇吧。') +
        '</div>';
      return html;
    }

    html += '<div class="feed card">';
    slice.forEach(function (p) {
      var tags = p.tags || [];
      var cat = tags[0] || '未分类';
      html += '<article class="item">';
      html += '<div class="i-meta"><span class="cat">' + esc(cat) + '</span>';
      if (p.date) html += '<span class="sep">·</span><span>' + esc(p.date) + '</span>';
      if (p.words) html += '<span class="sep">·</span><span>' + p.words + ' 字</span>';
      html += '</div>';
      html += '<h2 class="i-title"><a href="' + postHref(p.slug) + '">' + esc(p.title) + '</a></h2>';
      if (p.summary) html += '<p class="i-sum">' + esc(p.summary) + '</p>';
      if (tags.length) {
        html += '<div class="i-tags">' + tags.map(function (t) {
          return '<span># ' + esc(t) + '</span>';
        }).join('') + '</div>';
      }
      html += '</article>';
    });
    html += '</div>';

    if (pages > 1) {
      html += '<div class="card pager">';
      html += '<button data-page="' + (S.pageNo - 1) + '"' + (S.pageNo <= 1 ? ' disabled' : '') + '>← 上一页</button>';
      html += '<span class="pgs">';
      for (var i = 1; i <= pages; i++) {
        if (pages > 9 && Math.abs(i - S.pageNo) > 1 && i !== 1 && i !== pages) {
          if (i === 2) html += '<button disabled>…</button>';
          continue;
        }
        html += '<button data-page="' + i + '"' + (i === S.pageNo ? ' class="on"' : '') + '>' + i + '</button>';
      }
      html += '</span>';
      html += '<button data-page="' + (S.pageNo + 1) + '"' + (S.pageNo >= pages ? ' disabled' : '') + '>下一页 →</button>';
      html += '</div>';
    }
    return html;
  }

  function postLink(slug) { return postHref(slug); }

  function viewArticle(post, body) {
    var r = MD.render(body || '');
    var html = '<article class="article">';
    html += '<a class="back" href="' + (S.single ? '#/' : 'index.html') + '">← 返回列表</a>';
    html += '<h1 class="title">' + esc(post.title) + '</h1>';
    html += '<div class="sub"><span>' + esc(post.date || '') + '</span>' + tagHTML(post.tags) +
      (post.reading ? '<span>' + post.reading + ' 分钟</span>' : '') + '</div>';
    if (r.toc.length >= 3) {
      html += '<nav class="toc"><b>目 录</b>';
      r.toc.forEach(function (t) {
        html += '<a class="lv' + t.level + '" href="#' + t.id + '">' + esc(t.text) + '</a>';
      });
      html += '</nav>';
    }
    html += '<div class="md">' + r.html + '</div>';

    // 上一篇 / 下一篇（列表按时间倒序，[1] 是更早）
    var idx = S.posts.findIndex(function (x) { return x.slug === post.slug; });
    var newer = idx > 0 ? S.posts[idx - 1] : null;
    var older = idx >= 0 && idx < S.posts.length - 1 ? S.posts[idx + 1] : null;
    if (newer || older) {
      html += '<nav class="pn">';
      html += newer ? '<a href="' + postLink(newer.slug) + '"><span class="k">较新</span><span class="t">' + esc(newer.title) + '</span></a>' : '<span></span>';
      html += older ? '<a class="next" href="' + postLink(older.slug) + '"><span class="k">较早</span><span class="t">' + esc(older.title) + '</span></a>' : '<span></span>';
      html += '</nav>';
    }
    html += '</article>';
    return html;
  }

  function viewArchive() {
    var by = {};
    S.posts.forEach(function (p) {
      var y = dateParts(p.date).y || '未标日期';
      (by[y] = by[y] || []).push(p);
    });
    var years = Object.keys(by).sort(function (a, b) { return a < b ? 1 : -1; });
    var html = '<section class="archive"><h1>归档</h1>';
    if (!S.posts.length) html += '<div class="empty">还没有文章。</div>';
    years.forEach(function (y) {
      html += '<div class="year"><h2>' + esc(y) + ' · ' + by[y].length + ' 篇</h2><ul>';
      by[y].forEach(function (p) {
        var d = dateParts(p.date);
        html += '<li><span class="d">' + esc(d.s) + '</span><a href="' + postHref(p.slug) + '">' + esc(p.title) + '</a></li>';
      });
      html += '</ul></div>';
    });
    html += '</section>';
    return html;
  }

  function viewAbout() {
    var a = S.site.about || '';
    var html = '<section class="about"><h1>关于</h1>';
    html += a ? '<div class="md">' + MD.render(a).html + '</div>' : '<div class="empty">还没写简介。</div>';
    html += '</section>';
    return html;
  }

  /* ---------- 渲染与交互 ---------- */

  var root;

  function mount(html, keepScroll) {
    root.innerHTML = html;
    bindCodeCopy();
    if (!keepScroll) window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  function bindCodeCopy() {
    $$('.codeblock .copy', root).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.closest('.codeblock').querySelector('code');
        var text = code ? code.textContent : '';
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = '已复制';
          setTimeout(function () { btn.textContent = '复制'; }, 1400);
        }).catch(function () {
          var r = document.createRange();
          r.selectNodeContents(code);
          var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
        });
      });
    });
  }

  function setProgress() {
    var bar = $('.progress');
    if (!bar) return;
    var h = document.documentElement;
    var total = h.scrollHeight - h.clientHeight;
    var pct = total > 0 ? (h.scrollTop / total) * 100 : 0;
    bar.style.width = Math.min(100, Math.max(0, pct)) + '%';
  }

  function renderList(keepScroll) { mount(viewList(), keepScroll); bindPager(); }

  function bindPager() {
    $$('.pager button', root).forEach(function (b) {
      b.addEventListener('click', function () {
        S.pageNo = +b.dataset.page;
        if (S.single) { location.hash = '#/page/' + S.pageNo; }
        else { renderList(); window.scrollTo({ top: 0 }); }
      });
    });
  }

  function mountComments(slug) {
    try {
      if (window.JXComments && window.JXComments.mount) window.JXComments.mount(slug);
    } catch (e) {}
  }

  function openPost(slug) {
    var meta = S.posts.filter(function (x) { return x.slug === slug; })[0];
    if (!meta) { mount('<div class="empty">找不到这篇文章。</div>'); return; }
    document.title = meta.title + ' · ' + (S.site.title || '静写');
    if (S.single) {
      mount(viewArticle(meta, S.docs[slug] || ''));
      mountComments(slug);
      return;
    }
    mount('<div class="empty">载入中…</div>');
    fetch('posts/' + encodeURIComponent(slug) + '.md', { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
        return r.text();
      })
      .then(function (txt) {
        var body = txt;
        var m = txt.match(/^\uFEFF?---\n[\s\S]*?\n---\n?/);
        if (m) body = txt.slice(m[0].length);
        if (!body.trim()) body = '\n\n*这篇还没有正文，只有标题和属性。*';
        mount(viewArticle(meta, body));
        mountComments(slug);
      })
      .catch(function (e) {
        var st = e && e.status ? 'HTTP ' + e.status : '网络错误';
        mount(
          '<div class="empty">正文没取到：<code>posts/' + esc(slug) + '.md</code>（' + st + '）。' +
          '<br>若仓库里这个文件确实存在，多半是站点根目录缺 <code>.nojekyll</code>，' +
          'Pages 把 .md 编译成了 .html。</div>'
        );
      });
  }

  /* 单文件模式的路由 */
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    if (!h) { S.page = 'list'; S.pageNo = 1; renderList(); return; }
    if (h === 'archive') { S.page = 'archive'; mount(viewArchive()); return; }
    if (h === 'about') { S.page = 'about'; mount(viewAbout()); return; }
    var pm = h.match(/^page\/(\d+)$/);
    if (pm) { S.page = 'list'; S.pageNo = +pm[1]; renderList(); return; }
    var p = h.match(/^p\/(.+)$/);
    if (p) { S.page = 'post'; openPost(decodeURIComponent(p[1])); return; }
    S.page = 'list'; renderList();
  }

  /* ---------- 外观：色相 + 明暗 ---------- */

  var HUES = [315, 270, 210, 160, 35, 5];

  function hueColor(h) { return 'hsl(' + h + ', 62%, 50%)'; }

  function setHue(h) {
    document.documentElement.style.setProperty('--hue', h);
    try { localStorage.setItem('jx-hue', h); } catch (e) {}
    $$('#sws .sw').forEach(function (b) { b.classList.toggle('on', +b.dataset.hue === +h); });
  }

  function setMode(m) {
    document.documentElement.setAttribute('data-theme', m === 'dark' ? 'dark' : 'light');
    try { localStorage.setItem('jx-theme', m); } catch (e) {}
    $$('#modes button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); });
  }

  function initLook() {
    var h = 315, mode = '';
    try {
      h = +(localStorage.getItem('jx-hue')) || 315;
      mode = localStorage.getItem('jx-theme') || '';
    } catch (e) {}
    if (mode !== 'dark' && mode !== 'light') {
      mode = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
    }
    setHue(h);
    setMode(mode);

    var sws = $('#sws');
    if (sws && !sws.childNodes.length) {
      HUES.forEach(function (x) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'sw';
        b.dataset.hue = x;
        b.style.setProperty('--c', hueColor(x));
        b.setAttribute('aria-label', '色相 ' + x);
        b.addEventListener('click', function () { setHue(x); });
        sws.appendChild(b);
      });
    }

    var modes = $('#modes');
    if (modes && !modes.childNodes.length) {
      [['light', '☀ 亮'], ['dark', '☾ 暗']].forEach(function (pair) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.mode = pair[0];
        b.textContent = pair[1];
        b.addEventListener('click', function () { setMode(pair[0]); });
        modes.appendChild(b);
      });
    }
    $$('#sws .sw').forEach(function (b) { b.classList.toggle('on', +b.dataset.hue === +h); });
    $$('#modes button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.mode === document.documentElement.getAttribute('data-theme'));
    });
  }

  /* ---------- 侧栏 ---------- */

  function fillSide() {
    var posts = S.posts;
    var cats = {}, tags = {};
    posts.forEach(function (p) {
      var t = p.tags || [];
      if (t[0]) cats[t[0]] = 1;
      t.forEach(function (x) { tags[x] = (tags[x] || 0) + 1; });
    });
    var st = $('#stats');
    if (st) {
      var last = posts.length && posts[0].date ? String(posts[0].date).slice(5) : '—';
      st.innerHTML =
        '<div class="st"><b>' + posts.length + '</b><span>文章</span></div>' +
        '<div class="st"><b>' + Object.keys(cats).length + '</b><span>分类</span></div>' +
        '<div class="st"><b>' + Object.keys(tags).length + '</b><span>标签</span></div>' +
        '<div class="st"><b>' + esc(last) + '</b><span>最近更新</span></div>';
    }
    var cl = $('#cloud');
    if (cl) {
      var list = Object.keys(tags).sort(function (a, b) { return tags[b] - tags[a]; }).slice(0, 10);
      cl.innerHTML = list.length
        ? list.map(function (t) { return '<a href="archive.html">' + esc(t) + '</a>'; }).join('')
        : '<span style="font-size:11px;color:var(--muted)">还没有标签</span>';
    }
  }

  function bindSearch() {
    var q = $('#q');
    if (!q) return;
    var timer;
    q.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        S.query = q.value;
        S.pageNo = 1;
        renderList(true);
      }, 130);
    });
  }

  /* ---------- 启动 ---------- */

  function boot() {
    initLook();
    root = $('#view');
    loadData().then(function () {
      fillSide();
      bindSearch();
      if (S.single) {
        window.addEventListener('hashchange', route);
        route();
      } else if (S.page === 'post') {
        var slug = new URLSearchParams(location.search).get('p') || '';
        openPost(slug);
      } else if (S.page === 'archive') {
        mount(viewArchive());
      } else if (S.page === 'about') {
        mount(viewAbout());
      } else {
        renderList();
      }
      window.addEventListener('scroll', setProgress, { passive: true });
      setProgress();
    }).catch(function (e) {
      if (root) root.innerHTML = '<div class="empty">数据加载失败：' + esc(e.message || e) + '</div>';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
