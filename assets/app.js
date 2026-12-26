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
    tag: '',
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
        getJSON('assets/site.json?t=' + Date.now()).catch(function () { return {}; })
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
  
/* 顶栏导航：由 site.json 的 nav 渲染（标签入口已挪到归档页「归档」右边） */
function applyNav() {
  var el = document.getElementById('tbnav');
  if (!el) return;
  var page = S.page;
  var nav = (S.site && S.site.nav && S.site.nav.length) ? S.site.nav : [
    { t: '文章', h: 'index.html' },
    { t: '归档', h: 'archive.html' },
    { t: '关于', h: 'about.html' }
  ];
  var html = nav.map(function (n) {
    var h = n.h || '#';
    var on = (h.indexOf('index.html') === 0 && page !== 'archive' && page !== 'about') ||
             (h.indexOf('archive.html') === 0 && page === 'archive') ||
             (h.indexOf('about.html') === 0 && page === 'about');
    var ext = /^https?:/i.test(h);
    return '<a class="nav-i' + (on ? ' on' : '') + '" href="' + esc(h) + '"' +
      (ext ? ' target="_blank" rel="noopener"' : '') + '>' + esc(n.t || h) + '</a>';
  }).join('');
  el.innerHTML = html;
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
    var tg = (S.tag || '').trim();
    var src = S.posts.filter(function (p) {
      if (tg && (p.tags || []).indexOf(tg) < 0) return false;
      return matchPost(p, q);
    });
    var total = src.length;
    var pages = Math.max(1, Math.ceil(total / S.perPage));
    if (S.pageNo > pages) S.pageNo = pages;
    if (S.pageNo < 1) S.pageNo = 1;
    var slice = src.slice((S.pageNo - 1) * S.perPage, S.pageNo * S.perPage);

    var html = '<div class="sec-head"><h2 class="sec-title">' +
      (q ? '搜索 · ' + esc(S.query.trim()) : (tg ? '标签 · ' + esc(tg) : '最近')) + '</h2>' +
      '<a class="sec-more" href="archive.html">全部 ' + S.posts.length + ' 篇 →</a></div>';

    if (!total) {
      html += '<div class="empty">' +
        (q ? '没有匹配「' + esc(S.query.trim()) + '」的文章。'
           : (tg ? '还没有标「' + esc(tg) + '」的文章。' : '这里还空着，去写作台发布第一篇吧。')) +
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
    S.toc = r.toc || [];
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

    // 文章尾部：标题 / 永久链接 / 作者 / 日期 / 协议 / 分享
    var purl = location.href.split('#')[0];
    var lic = (S.site && S.site.license) || '保留所有权利';
    var who = (S.site && S.site.author) || (S.site && S.site.title) || '静写';
    html += '<section class="post-foot">';
    html += '<h3>' + esc(post.title) + '</h3>';
    html += '<div class="pf-url">' + esc(purl) + '</div>';
    html += '<div class="pf-grid">';
    html += '<div><span>作者</span><b>' + esc(who) + '</b></div>';
    html += '<div><span>发布于</span><b>' + esc(post.date || '') + '</b></div>';
    html += '<div class="w"><span>许可协议</span><b>' + esc(lic) + '</b></div>';
    html += '</div>';
    html += '<button class="pf-share" id="pfShare" data-t="' + esc(post.title) + '" data-u="' + esc(purl) + '">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8.6 13.4l6.8 3.9M15.4 6.7L8.6 10.6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/><circle cx="17.5" cy="5.5" r="2.6" stroke="currentColor" stroke-width="1.7" fill="none"/><circle cx="6.5" cy="12" r="2.6" stroke="currentColor" stroke-width="1.7" fill="none"/><circle cx="17.5" cy="18.5" r="2.6" stroke="currentColor" stroke-width="1.7" fill="none"/></svg>' +
      '<span>分享文章</span></button>';
    html += '</section>';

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
    S.toc = [];
    var by = {}, tags = {};
    S.posts.forEach(function (p) {
      (p.tags || []).forEach(function (t) { tags[t] = (tags[t] || 0) + 1; });
      var y = dateParts(p.date).y || '未标日期';
      (by[y] = by[y] || []).push(p);
    });
    var years = Object.keys(by).sort(function (a, b) { return a < b ? 1 : -1; });
    var tagList = Object.keys(tags).sort(function (a, b) { return tags[b] - tags[a]; });
    var html = '<section class="archive"><div class="arc-head"><h1>归档</h1>';
    if (tagList.length) {
      html += '<div class="arc-tags" id="arcTags">' + tagList.map(function (t) {
        return '<a href="javascript:;" data-tag="' + esc(t) + '">' + esc(t) + '<b>' + tags[t] + '</b></a>';
      }).join('') + '</div>';
    }
    html += '</div>';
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
    S.toc = [];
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
    fillToc();
    var at = document.getElementById('arcTags');
    if (at) bindTagLinks(at);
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

  function renderList(keepScroll) { S.toc = []; mount(viewList(), keepScroll); bindPager(); }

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
    $$('.sw').forEach(function (b) { b.classList.toggle('on', +b.dataset.hue === +h); });
  }

  function setMode(m) {
    document.documentElement.setAttribute('data-theme', m === 'dark' ? 'dark' : 'light');
    try { localStorage.setItem('jx-theme', m); } catch (e) {}
    $$('#modes button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === m); });
  }

  /* 站点设置的默认外观：本地没手动选过时，用 site.json 里的 */
  function applySiteLook() {
    var hasH = false, hasM = false;
    try {
      hasH = !!localStorage.getItem('jx-hue');
      hasM = !!localStorage.getItem('jx-theme');
    } catch (e) {}
    if (!hasH && S.site && S.site.hue) setHue(+S.site.hue);
    if (!hasM && S.site && (S.site.theme === 'dark' || S.site.theme === 'light')) setMode(S.site.theme);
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

    ['#sws', '#sws2'].forEach(function (sel) {
      var sws = $(sel);
      if (!sws || sws.childNodes.length) return;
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
    });

    ['#modes', '#modes2'].forEach(function (sel) {
      var modes = $(sel);
      if (!modes || modes.childNodes.length) return;
      [['light', '☀ 亮'], ['dark', '☾ 暗']].forEach(function (pair) {
        var b = document.createElement('button');
        b.type = 'button';
        b.dataset.mode = pair[0];
        b.textContent = pair[1];
        b.addEventListener('click', function () { setMode(pair[0]); });
        modes.appendChild(b);
      });
    });
    $$('.sw').forEach(function (b) { b.classList.toggle('on', +b.dataset.hue === +h); });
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
        ? list.map(function (t) {
            return '<a href="javascript:;" data-tag="' + esc(t) + '">' + esc(t) + '</a>';
          }).join('')
        : '<span style="font-size:11px;color:var(--muted)">还没有标签</span>';
      bindTagLinks(cl);
    }
    fillTags();
  }

  /* 顶栏「标签」浮层：列出全部标签和篇数 */
  function fillTags() {
    var box = document.getElementById('tpBody');
    if (!box) return;
    var tags = {}, n = 0;
    S.posts.forEach(function (p) {
      (p.tags || []).forEach(function (t) { tags[t] = (tags[t] || 0) + 1; });
    });
    var list = Object.keys(tags).sort(function (a, b) { return tags[b] - tags[a]; });
    if (!list.length) {
      box.innerHTML = '<span style="font-size:12px;color:var(--muted)">还没有标签</span>';
      return;
    }
    box.innerHTML = list.map(function (t) {
      return '<a href="javascript:;" data-tag="' + esc(t) + '"' +
        (S.tag === t ? ' class="on"' : '') + '>' + esc(t) +
        '<b style="font-weight:400;opacity:.6"> ' + tags[t] + '</b></a>';
    }).join('');
    bindTagLinks(box, true);
  }

  function bindTagLinks(root, closeAfter) {
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll('a[data-tag]'), function (a) {
      a.addEventListener('click', function () {
        var t = a.getAttribute('data-tag') || '';
        var pop = document.getElementById('tagpop');
        var sc = document.getElementById('scrim');
        if (pop) pop.style.display = 'none';
        if (closeAfter && sc) sc.classList.remove('on');
        if (S.single) {
          S.tag = (S.tag === t ? '' : t);
          S.pageNo = 1;
          location.hash = '#/';
          return;
        }
        if (S.page === 'list') {
          S.tag = (S.tag === t ? '' : t);
          S.pageNo = 1;
          fillTags();
          renderList();
          setHashTag();
        } else {
          location.href = 'index.html?tag=' + encodeURIComponent(t);
        }
      });
    });
  }

  function setHashTag() {}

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


  /* ---------- 手机外框：顶栏、抽屉、外观浮层、目录弹层、右下浮动键 ---------- */
  function fillToc() {
    var body = document.getElementById('tocBody');
    var btn = document.getElementById('fabToc');
    var list = S.toc || [];
    if (!body) return;
    if (!list.length) {
      body.innerHTML = '<div class="empty">这篇没有小标题，直接滑吧</div>';
      if (btn) btn.style.display = 'none';
      return;
    }
    if (btn) btn.style.display = '';
    body.innerHTML = list.map(function (t, i) {
      return '<a class="lv' + t.level + '" href="#' + t.id + '"><i>' + (i + 1) + '</i><span>' + esc(t.text) + '</span></a>';
    }).join('');
    Array.prototype.forEach.call(body.querySelectorAll('a'), function (a) {
      a.addEventListener('click', function () {
        var sh = document.getElementById('tocSheet');
        if (sh) sh.style.display = 'none';
        var sc = document.getElementById('scrim');
        if (sc) sc.classList.remove('on');
      });
    });
  }

  function initShell() {
    var side = document.querySelector('.side');
    var scrim = document.getElementById('scrim');
    var look = document.getElementById('look');
    var sheet = document.getElementById('tocSheet');

    function show(el, on, disp) {
      if (!el) return;
      el.style.display = on ? (disp || 'block') : 'none';
    }
    function closeLook() { show(look, false); }
    function closeSheet() { show(sheet, false); }
    function scrimOn(v) { if (scrim) scrim.classList.toggle('on', v); }

    // ☰ 拉开左侧抽屉
    var m = document.getElementById('tbMenu');
    function closeSide() {
      if (side) side.classList.remove('open');
      scrimOn(false);
    }
    function openSide() {
      if (side) side.classList.add('open');
      scrimOn(true);
      closeLook();
      closeSheet();
      closeTags();
    }
    function toggleSide() {
      if (!side) return;
      if (side.classList.contains('open')) closeSide();
      else openSide();
    }
    if (m) m.addEventListener('click', toggleSide);
    var fmm = document.getElementById('fabMenu');
    if (fmm) fmm.addEventListener('click', toggleSide);

    // 标签浮层
    var tagpop = document.getElementById('tagpop');
    function closeTags() { if (tagpop) tagpop.style.display = 'none'; }
    function openTags() {
      if (!tagpop) return;
      closeSide();
      closeLook();
      closeSheet();
      tagpop.style.display = 'block';
    }
    document.addEventListener('click', function (e) {
      var t = e.target;
      var btn = document.getElementById('tbTags');
      if (btn && btn.contains(t)) { e.preventDefault(); openTags(); return; }
      if (tagpop && tagpop.style.display === 'block' && !tagpop.contains(t)) closeTags();
    });

    if (scrim) scrim.addEventListener('click', function () {
      closeLook();
      closeSheet();
      closeTags();
      closeSide();
    });

    // 搜索：直接在顶栏下方展开一条输入框，不拉抽屉
    var tbar = document.getElementById('tsearch');
    var tq = document.getElementById('tq');
    function openSearch() {
      if (!tbar) return;
      tbar.style.display = 'flex';
      if (tq) { tq.focus(); }
    }
    var sBtn = document.getElementById('tbSearch');
    if (sBtn) sBtn.addEventListener('click', function () {
      if (tbar && tbar.style.display === 'flex') {
        tbar.style.display = 'none';
        if (S.page === 'list' && S.query) { S.query = ''; S.pageNo = 1; renderList(true); }
        return;
      }
      openSearch();
    });
    var tqClose = document.getElementById('tqClose');
    if (tqClose) tqClose.addEventListener('click', function () {
      if (tbar) tbar.style.display = 'none';
      if (tq) tq.value = '';
      if (S.page === 'list' && S.query) { S.query = ''; S.pageNo = 1; renderList(true); }
    });
    if (tq) {
      tq.addEventListener('input', function () {
        var v = tq.value.trim();
        if (S.page === 'list') {
          S.query = v;
          S.pageNo = 1;
          renderList(true);
        }
      });
      // 其它页面里搜：带着关键词跳回列表页
      tq.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && S.page !== 'list') {
          location.href = 'index.html?q=' + encodeURIComponent(tq.value.trim());
        }
      });
    }

    // 顶栏滚下去才变实底
    var tb = document.querySelector('.topbar');
    window.addEventListener('scroll', function () {
      if (!tb) return;
      if ((window.scrollY || 0) > 8) tb.classList.add('solid');
      else tb.classList.remove('solid');
    }, { passive: true });

    var lBtn = document.getElementById('tbLook');
    if (lBtn) lBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!look) return;
      closeTags();
      show(look, look.style.display !== 'block');
    });
    document.addEventListener('click', function (e) {
      if (!look || look.style.display !== 'block') return;
      if (look.contains(e.target) || (lBtn && lBtn.contains(e.target))) return;
      closeLook();
    });

    var ftoc = document.getElementById('fabToc');
    if (ftoc) ftoc.addEventListener('click', function () {
      closeTags();
      show(sheet, true, 'flex');
      scrimOn(true);
    });
    var tc = document.getElementById('tocClose');
    if (tc) tc.addEventListener('click', function () { closeSheet(); scrimOn(false); });

    var fh = document.getElementById('fabHome');
    if (fh) fh.addEventListener('click', function () { location.href = 'index.html'; });

    var ft = document.getElementById('fabTop');
    if (ft) ft.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // 下划收起、上划出现
    var fab = document.getElementById('fabs');
    var last = window.scrollY || 0;
    window.addEventListener('scroll', function () {
      var y = window.scrollY || 0;
      if (!fab) return;
      if (y < 220) fab.classList.add('hide');
      else if (y > last + 6) fab.classList.add('hide');
      else if (y < last - 6) fab.classList.remove('hide');
      last = y;
    }, { passive: true });

    // 分享：能调系统分享就调，不能就复制链接
    document.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('#pfShare') : null;
      if (!b) return;
      var t = b.getAttribute('data-t') || document.title;
      var u = b.getAttribute('data-u') || location.href;
      var label = b.querySelector('span');
      if (navigator.share) {
        navigator.share({ title: t, url: u }).catch(function () {});
        return;
      }
      var done = function () {
        if (label) {
          label.textContent = '链接已复制';
          setTimeout(function () { label.textContent = '分享文章'; }, 1600);
        }
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(u).then(done).catch(done);
      } else {
        done();
      }
    });
  }

  function boot() {
    initLook();
    initShell();
    var q0 = '', tg0 = '';
    try {
      q0 = new URLSearchParams(location.search).get('q') || '';
      tg0 = new URLSearchParams(location.search).get('tag') || '';
    } catch (e) {}
    if (tg0) S.tag = tg0;
    if (q0 && S.page === 'list') {
      S.query = q0;
      var tb0 = document.getElementById('tsearch');
      var tq0 = document.getElementById('tq');
      if (tb0) tb0.style.display = 'flex';
      if (tq0) tq0.value = q0;
    }
    root = $('#view');
    loadData().then(function () {
      applySiteLook();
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
