/* ============================================================
   jayqt-card.js v2 — 往主页任意位置塞一个「B站源」播放卡片
   v2 变化：直链 + 官方播放器双通道
     1) json 里有 urls（直链）→ 先用 <video> 直连播
     2) 直链过期/被防盗链拦 403 → 自动换成 B站官方 iframe 播放器，不再黑屏
     3) json 里只写了 bvid、没写 urls → 直接走官方 iframe
   用法（在 index.html 的 </body> 前贴两段）：

     <script>
     window.JAYQT = {
       mount: ".grid",           // 塞进哪个元素：CSS 选择器
       place: "before",          // before 插在目标前面 / prepend 放内部最前 / append 放内部最后
       mode:  "inline",          // inline 跟着内容排 / float 右下角悬浮
       json:  "jayqt.json",      // 播放数据，同目录
       width: 820,               // 卡片最大宽度（桌面生效，手机自动留边）
       muted: false              // 默认带有声自动播；写 true 才强制静音
     };
     </script>
     <script src="jayqt-card.js"></script>

   jayqt.json 两种写法都吃：
     直链版 { "urls":["https://...mp4"], "bvid":"BV1xxxxxxxxx" }   ← 推荐，挂了自动兜底
     纯官方 { "bvid":"BV1xxxxxxxxx", "poster":"qingtian.jpg" }
   ============================================================ */
(function () {
  var C = window.JAYQT || {};
  var JSON_URL = C.json || 'jayqt.json';
  var MODE     = C.mode || 'inline';
  var MOUNT    = C.mount || 'main';
  var PLACE    = C.place || 'prepend';
  var FORCE_MUTED = C.muted === true;      // 只有显式 muted:true 才强制静音
  var MAX_W = parseInt(C.width, 10) > 0 ? parseInt(C.width, 10) : 820;   // 卡片最大宽度

  /* ---------- 建一个 shadow host，样式完全隔离，不污染站点 CSS ---------- */
  var host = document.createElement('div');
  host.setAttribute('data-jayqt', '1');
  host.style.display = 'block';

  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;

  root.innerHTML = [
    '<style>',
    ':host{all:initial;display:block;}',
    '*{box-sizing:border-box;}',
    '.card{border-radius:16px;overflow:hidden;background:#0b0e13;',
    '      box-shadow:0 10px 30px rgba(0,0,0,.22);}',
    '.box{position:relative;width:100%;aspect-ratio:16/9;background:#0b0e13;}',
    'video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;',
    '      background:radial-gradient(ellipse at 50% 42%,#171b23 0%,#0a0d12 55%,#07090d 100%);}',
    '.frame{position:absolute;inset:0;width:100%;height:100%;border:0;display:none;background:#000;}',
    '.frame.on{display:block;}',
    '.dock{position:absolute;left:0;right:0;bottom:0;padding:9px 13px 11px;color:#eef1f6;',
    '      background:linear-gradient(to top,rgba(4,6,10,.92) 0%,rgba(4,6,10,.5) 46%,rgba(4,6,10,0) 100%);',
    '      font:13px/1.4 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;}',
    '.dock.hide{display:none;}',
    '.t{font-size:15px;font-weight:600;letter-spacing:.2px;}',
    '.s{font-size:11px;color:#a9b2bf;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
    '.bar{height:16px;display:flex;align-items:center;margin-top:7px;cursor:pointer;}',
    '.track{width:100%;height:3px;border-radius:3px;background:rgba(255,255,255,.24);overflow:hidden;}',
    '.fill{height:100%;width:0%;background:#4c9aff;border-radius:3px;}',
    '.row{display:flex;align-items:center;gap:9px;margin-top:3px;}',
    'button{all:unset;box-sizing:border-box;width:32px;height:32px;border-radius:50%;',
    '       cursor:pointer;background:rgba(255,255,255,.12);color:#eef1f6;font-size:13px;',
    '       display:flex;align-items:center;justify-content:center;}',
    'button[hidden]{display:none!important;}',
    'button:active{transform:scale(.94);}',
    'button.main{width:40px;height:40px;background:#4c9aff;color:#fff;font-size:16px;}',
    '.time{margin-left:auto;font-size:11px;color:#a9b2bf;font-variant-numeric:tabular-nums;}',
    '.close{position:absolute;top:8px;right:8px;width:26px;height:26px;font-size:13px;',
    '        background:rgba(10,14,20,.6);border:1px solid rgba(255,255,255,.18);}',
    '@media(max-width:420px){.t{font-size:14px}.dock{padding:8px 11px 9px}}',
    '</style>',
    '<div class="card">',
    '  <div class="box">',
    '    <video playsinline webkit-playsinline preload="metadata" muted></video>',
    '    <iframe class="frame" allow="autoplay; fullscreen; picture-in-picture; encrypted-media"',
    '            allowfullscreen frameborder="0" scrolling="no" referrerpolicy="no-referrer"></iframe>',
    '    <div class="dock">',
    '      <div class="t">晴天</div>',
    '      <div class="s">周杰伦 · 神级现场</div>',
    '      <div class="bar"><div class="track"><div class="fill"></div></div></div>',
    '      <div class="row">',
    '        <button class="main" aria-label="播放">▶</button>',
    '        <button class="mute" aria-label="声音">🔇</button>',
    '        <span class="time"><b>0:00</b> / <span>0:00</span></span>',
    '      </div>',
    '    </div>',
    '    <button class="close" aria-label="收起" hidden>×</button>',
    '  </div>',
    '</div>'
  ].join('\n');

  var v     = root.querySelector('video');
  var fr    = root.querySelector('iframe.frame');
  var dock  = root.querySelector('.dock');
  var playB = root.querySelector('button.main');
  var muteB = root.querySelector('button.mute');
  var closeB= root.querySelector('button.close');
  var fill  = root.querySelector('.fill');
  var bar   = root.querySelector('.bar');
  var nowEl = root.querySelector('.time b');
  var allEl = root.querySelector('.time span span') || root.querySelector('.time span');
  var tEl   = root.querySelector('.t');
  var sEl   = root.querySelector('.s');

  var list = [], idx = 0, retried = false, armed = true;
  var conf = {};                      // 当前 json 配置（含 bvid）
  var inFrame = false;                // 现在是不是官方播放器通道

  function fmt(s) {
    if (!isFinite(s) || s < 0) s = 0;
    s = Math.floor(s);
    return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }
  function paintMute() { muteB.textContent = v.muted ? '🔇' : '🔊'; }

  /* ---------- 官方播放器通道：直链死了就切这条，永远不会过期 ---------- */
  function biliSrc(c) {
    var q = ['bvid=' + encodeURIComponent(c.bvid), 'p=' + (c.p || 1), 'autoplay=1',
             'high_quality=1', 'danmaku=0', 'as_wide=1'];
    if (c.cid) q.push('cid=' + encodeURIComponent(c.cid));
    return 'https://player.bilibili.com/player.html?' + q.join('&');
  }
  function useFrame(c) {
    if (!c || !c.bvid || inFrame) return false;
    inFrame = true;
    list = []; idx = 0;
    try { v.pause(); } catch (e) {}
    v.removeAttribute('src');
    try { v.load(); } catch (e) {}
    fr.src = biliSrc(c);
    fr.classList.add('on');
    dock.classList.add('hide');          // 官方播放器自带控制条，别再叠一层
    window.__jayqt = { mode: 'bili', bvid: c.bvid };
    return true;
  }
  function useVideo() {
    inFrame = false;
    fr.classList.remove('on');
    fr.removeAttribute('src');
    dock.classList.remove('hide');
  }

  var playGen = 0;
  function load(i) {
    if (!list[i]) return;
    idx = i;
    v.setAttribute('src', list[i]);
    v.load();
    var gen = ++playGen;
    v.muted = FORCE_MUTED ? true : false;   // 默认带有声播，不是偷偷静音
    paintMute();
    var p = v.play();
    if (p && p.catch) p.catch(function (err) {
      var name = (err && err.name) || '';
      window.__jayqt = { err: name };
      if (gen !== playGen) return;
      if (name && name !== 'NotAllowedError') return;   // 被换源打断之类，不管
      v.muted = true; paintMute();                      // 只有浏览器拦，才退静音
      var q = v.play(); if (q && q.catch) q.catch(function () {});
    });
    setTimeout(function () {                            // 退成静音后 0.9 秒再要一次声音
      if (gen !== playGen || !v.muted) return;
      v.muted = false; paintMute();
      var q = v.play();
      if (q && q.catch) q.catch(function () {
        v.muted = true; paintMute();
        if (v.paused) v.play().catch(function () {});
      });
    }, 900);
  }

  function setPoster(u) {
    if (!u) return;
    var probe = new Image();
    probe.onload  = function () { v.setAttribute('poster', u); };
    probe.onerror = function () { v.removeAttribute('poster'); };
    probe.src = u;
  }

  function apply(c) {
    if (!c) return;
    conf = c;
    tEl.textContent = c.title || '';
    sEl.textContent = c.sub || '';
    setPoster(c.poster);
    list = (c.urls && c.urls.length ? c.urls : (c.src ? [c.src] : [])).filter(Boolean);
    if (c.mode === 'bili' && c.bvid) { useFrame(c); return; }
    if (list.length) { useVideo(); load(0); return; }
    if (c.bvid) useFrame(c);           // 没有直链，但有 bvid → 直接官方播放器
  }

  /* 节点挂了换下一个；全挂了重取 json；还不行切官方播放器 */
  v.addEventListener('error', function () {
    if (inFrame) return;
    if (idx < list.length - 1) { load(idx + 1); return; }
    if (retried) { useFrame(conf); return; }
    retried = true;
    fetch(JSON_URL + '?_=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var fresh = j && ((j.urls && j.urls[0]) || j.src);
        if (fresh && fresh !== list[0]) { apply(j); return; }
        useFrame(j && j.bvid ? j : conf);       // 服务器上还是老链接 → 官方播放器
      })
      .catch(function () { useFrame(conf); });
  });

  v.addEventListener('play',  function () { playB.textContent = '❚❚'; });
  v.addEventListener('pause', function () { playB.textContent = '▶'; });
  v.addEventListener('volumechange', paintMute);
  v.addEventListener('loadedmetadata', function () { allEl.textContent = fmt(v.duration); });
  v.addEventListener('timeupdate', function () {
    if (!v.duration) return;
    fill.style.width = (v.currentTime / v.duration * 100) + '%';
    nowEl.textContent = fmt(v.currentTime);
  });
  v.addEventListener('ended', function () { v.currentTime = 0; v.play().catch(function () {}); });
  v.addEventListener('dblclick', function () {
    if (v.requestFullscreen) v.requestFullscreen().catch(function () {});
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  });

  playB.onclick = function (e) { e.stopPropagation(); v.paused ? v.play().catch(function () {}) : v.pause(); };
  muteB.onclick = function (e) {
    e.stopPropagation();
    v.muted = !v.muted; paintMute();
    if (!v.muted) v.play().catch(function () {});
  };
  if (closeB) closeB.onclick = function (e) { e.stopPropagation(); host.remove(); };

  /* 被浏览器拦成静音后：碰卡片、或碰页面任意处，立刻出声（只做一次） */
  function unmuteOnce() {
    if (!armed || FORCE_MUTED || inFrame) return;
    armed = false;
    if (v.muted) { v.muted = false; paintMute(); v.play().catch(function () {}); }
  }
  host.addEventListener('pointerdown', unmuteOnce, { passive: true });
  ['pointerdown','touchstart','keydown','scroll'].forEach(function (t) {
    document.addEventListener(t, unmuteOnce, { passive: true });
  });

  var drag = false;
  function seek(e) {
    var r = bar.getBoundingClientRect();
    var x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left;
    var pct = Math.min(1, Math.max(0, x / r.width));
    if (v.duration) v.currentTime = pct * v.duration;
    fill.style.width = (pct * 100) + '%';
  }
  bar.addEventListener('pointerdown', function (e) { drag = true; seek(e); });
  bar.addEventListener('pointermove', function (e) { if (drag) seek(e); });
  bar.addEventListener('pointerup',   function () { drag = false; });
  bar.addEventListener('pointercancel', function () { drag = false; });

  /* ---------- 落位 ---------- */
  if (MODE === 'float') {
    host.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:2147483000;' +
                         'width:min(320px,68vw);display:block;';
    if (closeB) closeB.hidden = false;
    document.body.appendChild(host);
  } else {
    var target = document.querySelector(MOUNT);
    if (!target) target = document.body;
    host.style.cssText = 'display:block;width:min(' + MAX_W + 'px, calc(100% - 28px))' +
                         ';margin:14px auto 20px;';
    if (PLACE === 'append')      target.appendChild(host);            // 放进目标内部，末尾
    else if (PLACE === 'before') target.parentNode.insertBefore(host, target); // 插在目标前面（与目标同级）
    else if (PLACE === 'after')  target.parentNode.insertBefore(host, target.nextSibling);
    else                         target.insertBefore(host, target.firstChild); // prepend
  }

  /* ---------- 开播 ---------- */
  apply({ title: '晴天', sub: '周杰伦 · 4K60FPS 神级现场 · 音乐私藏馆' });
  fetch(JSON_URL, { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) { if (j) apply(j); })
    .catch(function () {});
})();
