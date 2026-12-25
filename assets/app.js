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
    pageNo: 1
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
    var d = $('[data-site-desc]');
    if (d) d.setAttribute('content', s.subtitle || '');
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

  function viewList() {
    var s = S.site;
    var total = S.posts.length;
    var pages = Math.max(1, Math.ceil(total / S.perPage));
    if (S.pageNo > pages) S.pageNo = pages;
    var slice = S.posts.slice((S.pageNo - 1) * S.perPage, S.pageNo * S.perPage);

    var html = '';
    html += '<section class="hero"><h1>' + esc(s.headline || s.subtitle || '写点东西') + '</h1>';
    if (s.subline) html += '<p>' + esc(s.subline) + '</p>';
    else if (s.subtitle && s.headline) html += '<p>' + esc(s.subtitle) + '</p>';
    html += '</section>';

    if (!total) {
      html += '<div class="empty">这里还空着，去写作台发布第一篇吧。</div>';
    } else {
      html += '<div class="list">';
      slice.forEach(function (p) {
        var d = dateParts(p.date);
        html += '<article class="item">' +
          '<div class="date"><span class="y">' + esc(d.y) + '</span><span>' + esc(d.s) + '</span></div>' +
          '<div><h2><a href="' + postHref(p.slug) + '">' + esc(p.title) + '</a></h2>';
        if (p.summary) html += '<p class="sum">' + esc(p.summary) + '</p>';
        html += '<div class="meta">' + tagHTML(p.tags) +
          (p.reading ? '<span>' + p.reading + ' 分钟</span>' : '') +
          (p.words ? '<span>' + p.words + ' 字</span>' : '') +
          '</div></div></article>';
      });
      html += '</div>';
    }

    if (pages > 1) {
      html += '<div class="pager">';
      for (var i = 1; i <= pages; i++) {
        html += '<button data-page="' + i + '"' + (i === S.pageNo ? ' class="on"' : '') + '>' + i + '</button>';
      }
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

  function mount(html) {
    root.innerHTML = html;
    bindCodeCopy();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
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

  function renderList() { mount(viewList()); bindPager(); }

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

  /* ---------- 主题 ---------- */

  function initTheme() {
    var saved = null;
    try { saved = localStorage.getItem('jx-theme'); } catch (e) {}
    var dark = saved ? saved === 'dark' : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    var btn = $('.theme-btn');
    if (btn) {
      btn.textContent = dark ? '☀' : '☾';
      btn.addEventListener('click', function () {
        var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
        btn.textContent = isDark ? '☾' : '☀';
        try { localStorage.setItem('jx-theme', isDark ? 'light' : 'dark'); } catch (e) {}
      });
    }
  }

  /* ---------- 启动 ---------- */

  function boot() {
    root = $('#view');
    initTheme();
    loadData().then(function () {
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
