/* 静写 · 评论区
 * 两种模式，改 assets/comments.json 切换，不用改代码：
 *   mode = "issues"  → 零部署：留言存成 GitHub Issue（label 过滤），读者需 GitHub 账号
 *   mode = "worker"  → 自建：POST 到 workers/静写评论-worker.js，读者填名字就能发
 * 放在 post.html 里 md.js 之后、app.js 之前加载；app.js 渲染完文章会调 JXComments.mount(slug)。
 */
(function (global) {
  'use strict';

  var CFG_URL = 'assets/comments.json';
  var cfg = null;
  var loading = false;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function esc(s) {
    return String(s == null ? '' : s);
  }

  function fmtTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function loadCfg() {
    if (cfg) return Promise.resolve(cfg);
    return fetch(CFG_URL, { cache: 'no-cache' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; })
      .then(function (c) {
        cfg = c || {};
        return cfg;
      });
  }

  function host() {
    return document.getElementById('comments');
  }

  function ensureBox() {
    var b = host();
    if (b) return b;
    b = el('section', 'comments');
    b.id = 'comments';
    var view = document.getElementById('view');
    if (view) view.appendChild(b);
    return b;
  }

  function paint(box, list, opt) {
    box.innerHTML = '';
    var head = el('div', 'cm-head');
    head.appendChild(el('span', 'cm-title', '留言'));
    head.appendChild(el('span', 'cm-count', list.length ? list.length + ' 条' : '还没有留言'));
    box.appendChild(head);

    if (!list.length) {
      box.appendChild(el('div', 'cm-empty', opt.emptyHint || '还没人说话。你想第一个吗？'));
    }

    list.forEach(function (c) {
      var item = el('article', 'cm-item');
      var meta = el('div', 'cm-meta');
      meta.appendChild(el('b', 'cm-name', esc(c.name || '匿名')));
      var t = fmtTime(c.time);
      if (t) meta.appendChild(el('span', 'cm-time', t));
      item.appendChild(meta);
      var body = el('div', 'cm-text');
      body.textContent = esc(c.text || '');
      item.appendChild(body);
      box.appendChild(item);
    });

    box.appendChild(opt.composer());
  }

  /* ---------- 模式一：GitHub Issue 零部署 ---------- */

  function issuesRepo() {
    return (cfg.repo || '').replace(/^https?:\/\/github\.com\//, '').replace(/\/$/, '');
  }

  function labelName() { return cfg.label || '评论'; }

  function readIssues(slug) {
    var repo = issuesRepo();
    if (!repo) return Promise.reject(new Error('comments.json 里没填 repo'));
    var url = 'https://api.github.com/repos/' + repo + '/issues?state=all&per_page=100&labels=' +
      encodeURIComponent(labelName());
    return fetch(url, { headers: { Accept: 'application/vnd.github+json' } })
      .then(function (r) {
        if (r.status === 403) throw new Error('GitHub 接口限流了，过一会儿再刷新');
        if (!r.ok) throw new Error('读留言失败（' + r.status + '）');
        return r.json();
      })
      .then(function (arr) {
        var key = '[' + slug + ']';
        return (arr || []).filter(function (it) {
          return !it.pull_request && String(it.title || '').indexOf(key) === 0;
        }).map(function (it) {
          var name = String(it.title).slice(key.length).trim() || (it.user && it.user.login) || '匿名';
          return { name: name, text: it.body || '', time: it.created_at, number: it.number };
        });
      });
  }

  function issuesComposer(slug) {
    var repo = issuesRepo();
    var wrap = el('div', 'cm-write');
    wrap.appendChild(el('div', 'cm-hint',
      '这个站没有后端，留言存在你自己的 GitHub 仓库里，所以发之前要登录一下 GitHub。点下面的按钮，标题和标签已经替你填好，写上名字和想说的话就能发。'));

    var btn = el('button', 'cm-send', '去 GitHub 留言');
    btn.type = 'button';
    btn.addEventListener('click', function () {
      var title = '[' + slug + '] ' + '（把这里换成你的名字）';
      var body = '（在这里写想说的话，支持 Markdown）\n\n<!-- 由静写评论组件创建 -->';
      var u = 'https://github.com/' + repo + '/issues/new' +
        '?title=' + encodeURIComponent(title) +
        '&body=' + encodeURIComponent(body) +
        '&labels=' + encodeURIComponent(labelName());
      window.open(u, '_blank', 'noopener');
    });
    wrap.appendChild(btn);
    return wrap;
  }

  /* ---------- 模式二：自建 Worker ---------- */

  function workerBase() {
    return (cfg.worker || '').replace(/\/$/, '');
  }

  function readWorker(slug) {
    var b = workerBase();
    if (!b) return Promise.reject(new Error('comments.json 里没填 worker 地址'));
    return fetch(b + '/c?slug=' + encodeURIComponent(slug), { cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('读留言失败（' + r.status + '）'); return r.json(); })
      .then(function (o) { return (o && o.list) || []; });
  }

  function workerComposer(slug) {
    var wrap = el('div', 'cm-write');
    var row = el('div', 'cm-row');
    var name = el('input', 'cm-input');
    name.type = 'text';
    name.placeholder = '怎么称呼';
    name.maxLength = 24;
    row.appendChild(name);
    wrap.appendChild(row);

    var ta = el('textarea', 'cm-textarea');
    ta.placeholder = '说点什么（最多 500 字）';
    ta.maxLength = 500;
    wrap.appendChild(ta);

    var foot = el('div', 'cm-foot');
    var tip = el('span', 'cm-tip', '');
    var btn = el('button', 'cm-send', '发送');
    btn.type = 'button';
    foot.appendChild(tip);
    foot.appendChild(btn);
    wrap.appendChild(foot);

    btn.addEventListener('click', function () {
      var t = ta.value.trim();
      var n = name.value.trim() || '匿名';
      if (!t) { tip.textContent = '还没写内容'; return; }
      btn.disabled = true;
      tip.textContent = '发送中…';
      fetch(workerBase() + '/c', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: slug, name: n, text: t })
      }).then(function (r) {
        return r.json().then(function (o) { return { ok: r.ok, o: o }; });
      }).then(function (res) {
        if (!res.ok || !res.o || res.o.ok === false) {
          throw new Error((res.o && res.o.error) || '发送失败');
        }
        ta.value = '';
        tip.textContent = '已发送';
        return refresh(slug);
      }).catch(function (e) {
        tip.textContent = e.message || '发送失败，稍后再试';
      }).then(function () { btn.disabled = false; });
    });
    return wrap;
  }

  /* ---------- Twikoo：第三方动态评论，脚本自托管在同域 ---------- */
  /* comments.json 里把 twikoo 填成服务端地址（如 https://xxx.edgeone.app）即启用；
     留空则退回下面的 issues / worker 两种自研模式。 */

  var TK_JS = 'assets/twikoo.min.js';
  var TK_CSS = 'assets/twikoo.css';
  var tkLoading = null;

  function tkEnabled() {
    return !!(cfg && cfg.twikoo && String(cfg.twikoo).trim());
  }

  /* 注意：容器 id 不能叫 twikoo。浏览器会把 id 暴露成 window.twikoo，
     那样 window.twikoo 就变成 DOM 元素，库本身反而挂不上去。 */
  var TK_HOST = 'jx-tk';

  function tkReady() {
    return !!(window.twikoo && typeof window.twikoo.init === 'function');
  }

  function loadTwikoo() {
    if (tkReady()) return Promise.resolve();
    if (tkLoading) return tkLoading;
    tkLoading = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-twikoo-css]')) {
        var l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = TK_CSS;
        l.setAttribute('data-twikoo-css', '1');
        document.head.appendChild(l);
      }
      if (!document.getElementById('twikoo-lib')) {
        var s = document.createElement('script');
        s.id = 'twikoo-lib';
        s.src = TK_JS;
        s.async = true;
        s.onerror = function () { reject(new Error('twikoo 脚本加载失败')); };
        document.head.appendChild(s);
      }
      /* 不依赖 onload 时序，直接轮询到 init 可调用为止 */
      var waited = 0;
      var timer = setInterval(function () {
        if (tkReady()) { clearInterval(timer); resolve(); return; }
        waited += 60;
        if (waited > 10000) { clearInterval(timer); tkLoading = null; reject(new Error('twikoo 加载超时')); }
      }, 60);
    });
    return tkLoading;
  }

  function mountTwikoo(slug) {
    var box = ensureBox();
    box.innerHTML = '';
    var holder = el('div');
    holder.id = TK_HOST;
    box.appendChild(holder);
    loadTwikoo().then(function () {
      global.twikoo.init({
        envId: String(cfg.twikoo).trim().replace(/\/+$/, ''),
        el: '#' + TK_HOST,
        path: '/post/' + slug,
        lang: cfg.twikooLang || 'zh-CN',
        cssVars: {
          '--twikoo-bg': 'transparent'
        }
      });
    }).catch(function (e) {
      box.innerHTML = '';
      box.appendChild(el('div', 'cm-empty', '评论没加载出来：' + (e && e.message ? e.message : e)));
    });
  }

  /* ---------- HTML Comment Box：国外免费留言板，零注册 ---------- */
  /* comments.json 里填了 hcbMod 就启用。留言存在 htmlcommentbox.com，
     访客不用登录任何账号，页内写完点发送就出现。
     渲染放在 assets/hcb.html 里用 iframe 装，样式和站点隔离，换文章不会串。 */

  var HCB_FRAME = 'assets/hcb.html';

  function hcbModId() {
    var m = cfg && cfg.hcbMod ? String(cfg.hcbMod).trim() : '';
    /* 允许直接从安装代码里整段粘贴 %24 形式，这里还原成 $ */
    if (m && m.indexOf('%24') >= 0) {
      try { m = decodeURIComponent(m); } catch (e) {}
    }
    return m;
  }

  function hcbPageFor(slug) {
    var base = (cfg.hcbPage || '').trim();
    if (base) return base.replace(/\/+$/, '') + '/' + slug;
    /* 用站点真实的文章地址，别拼一个不存在的 /p/xxx —— 那样后台点不进文章。
       多页模式是 post.html?p=文章名，单页模式是 #/p/文章名。 */
    try {
      var q = new URLSearchParams(location.search);
      if (q.get('p') === slug) {
        return location.origin + location.pathname + '?p=' + encodeURIComponent(slug);
      }
    } catch (e) {}
    if (location.hash.indexOf('#/p/') === 0) {
      return location.origin + location.pathname + '#/p/' + encodeURIComponent(slug);
    }
    return location.origin + '/post.html?p=' + encodeURIComponent(slug);
  }

  function mountHcb(slug) {
    var box = ensureBox();
    box.innerHTML = '';

    var head = el('div', 'cm-head');
    head.appendChild(el('span', 'cm-title', cfg.hcbTitle || '留言'));
    var cnt = el('span', 'cm-count', '加载中…');
    head.appendChild(cnt);
    box.appendChild(head);

    var wrap = el('div', 'cm-hcb');
    var ifr = document.createElement('iframe');
    ifr.className = 'cm-hcb-frame';
    ifr.setAttribute('frameborder', '0');
    ifr.setAttribute('scrolling', 'no');
    ifr.title = '留言';

    var dark = document.documentElement.getAttribute('data-theme') === 'dark' ? '1' : '0';
    var hue = '', bgc = '';
    try {
      var cs = getComputedStyle(document.documentElement);
      hue = (cs.getPropertyValue('--hue') || '').trim();
      bgc = (cs.getPropertyValue('--card') || '').trim();
    } catch (e) {}

    ifr.src = HCB_FRAME
      + '?p=' + encodeURIComponent(hcbPageFor(slug))
      + '&m=' + encodeURIComponent(hcbModId())
      + '&o=' + encodeURIComponent(cfg.hcbOpts || 16798)
      + '&n=' + encodeURIComponent(cfg.hcbNum || 10)
      + '&d=' + dark
      + (hue ? '&h=' + encodeURIComponent(hue) : '')
      + (bgc ? '&bg=' + encodeURIComponent(bgc) : '');

    ifr.style.height = '300px';
    wrap.appendChild(ifr);
    box.appendChild(wrap);

    function fit() {
      try {
        var d = ifr.contentDocument;
        if (!d || !d.body) return;
        var root = d.getElementById('HCB_comment_box');
        var h = root ? Math.ceil(root.getBoundingClientRect().height) + 14 : 0;
        if (!h) h = Math.max(d.body.scrollHeight || 0, d.documentElement ? d.documentElement.scrollHeight : 0);
        if (h > 80) {
          var px = h + 8;
          if (Math.abs(parseFloat(ifr.style.height) - px) > 6) ifr.style.height = px + 'px';
        }
        var n = d.querySelectorAll('.comment').length;
        if (n) cnt.textContent = n + ' 条';
        else if (d.querySelector('#hcb_form')) cnt.textContent = '还没有留言';
      } catch (e) {}
    }

    ifr.onload = function () {
      setTimeout(fit, 500);
      setTimeout(fit, 1500);
      var ticks = 0;
      var t = setInterval(function () {
        fit();
        if (++ticks > 12) clearInterval(t);
      }, 1100);
    };

    return null;
  }

  /* ---------- 对外 ---------- */

  function refresh(slug) {
    var box = ensureBox();
    if (!cfg || cfg.on === false) return;
    if (tkEnabled()) return mountTwikoo(slug);
    if (hcbModId()) return mountHcb(slug);
    var mode = cfg.mode === 'worker' ? 'worker' : 'issues';
    box.innerHTML = '';
    box.appendChild(el('div', 'cm-loading', '留言加载中…'));
    var p = mode === 'worker' ? readWorker(slug) : readIssues(slug);
    p.then(function (list) {
      paint(box, list, {
        emptyHint: mode === 'worker' ? '还没人说话。' : '还没人留言。想看留言或留言，需要登录 GitHub。',
        composer: function () { return mode === 'worker' ? workerComposer(slug) : issuesComposer(slug); }
      });
    }).catch(function (e) {
      paint(box, [], {
        emptyHint: e.message || '留言加载失败',
        composer: function () { return mode === 'worker' ? workerComposer(slug) : issuesComposer(slug); }
      });
    });
  }

  function mount(slug) {
    if (loading || !slug) return;
    loading = true;
    loadCfg().then(function () {
      loading = false;
      if (!cfg || cfg.on === false) return;
      refresh(slug);
    });
  }

  global.JXComments = { mount: mount, refresh: refresh };
})(window);
