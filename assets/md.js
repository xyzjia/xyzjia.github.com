/* md.js —— 零依赖 Markdown 渲染器（够用即可，不追求 CommonMark 全覆盖）
 * 支持：标题(h1-h6)、段落、粗斜体、删除线、行内代码、代码块(带语言)、
 *       有序/无序列表(一层缩进)、任务列表、引用、表格、分割线、图片、链接
 * 用法：MD.render(text) -> {html, toc:[{level,id,text}]}
 */
(function (global) {
  'use strict';

  var esc = function (s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  };

  var slugify = function (s) {
    return String(s)
      .replace(/<[^>]+>/g, '')
      .replace(/[\s]+/g, '-')
      .replace(/[^\w\u4e00-\u9fa5\-]/g, '')
      .toLowerCase()
      .slice(0, 60) || 'h';
  };

  function inline(s) {
    // 先保护行内代码，避免内部 * _ 被误处理
    var codes = [];
    s = s.replace(/`([^`]+)`/g, function (_, c) {
      codes.push(c);
      return '\u0000C' + (codes.length - 1) + '\u0000';
    });

    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, alt, src, title) {
      return '<img src="' + src + '" alt="' + alt + '"' + (title ? ' title="' + title + '"' : '') + ' loading="lazy" decoding="async">';
    });
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, function (_, text, href) {
      var ext = /^https?:/i.test(href);
      return '<a href="' + href + '"' + (ext ? ' target="_blank" rel="noopener"' : '') + '>' + text + '</a>';
    });
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?=[^*\w]|$)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
    s = s.replace(/\u0000C(\d+)\u0000/g, function (_, i) {
      return '<code>' + codes[+i] + '</code>';
    });
    return s;
  }

  function render(md) {
    if (!md) return { html: '', toc: [] };
    // 对齐块允许跨行：先压成单行，交给下面的逐行解析
    md = String(md).replace(/<div\s+align="?(left|center|right)"?\s*>([\s\S]*?)<\/div>/g, function (_, dir, inner) {
      return '<div align="' + dir + '">' + inner.replace(/\s*\n\s*/g, ' ').trim() + '</div>';
    });
    var lines = String(md).replace(/\r\n?/g, '\n').split('\n');
    var out = [], toc = [], i = 0, usedIds = {};
    var para = [];

    function flushPara() {
      if (!para.length) return;
      out.push('<p>' + inline(esc(para.join('\n')).replace(/\n/g, '<br>')) + '</p>');
      para = [];
    }

    function heading(level, text) {
      var id = slugify(text);
      if (usedIds[id]) { usedIds[id]++; id = id + '-' + usedIds[id]; } else { usedIds[id] = 1; }
      if (level === 2 || level === 3) toc.push({ level: level, id: id, text: text });
      out.push('<h' + level + ' id="' + id + '">' + inline(esc(text)) + '</h' + level + '>');
    }

    while (i < lines.length) {
      var line = lines[i];
      var t = line.replace(/\s+$/, '');

      // 代码块
      var fence = t.match(/^```(\S*)\s*$/);
      if (fence) {
        flushPara();
        var lang = fence[1] || '';
        var buf = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++; // 跳过结尾 ```
        out.push(
          '<div class="codeblock">' +
            '<div class="codebar"><span>' + esc(lang || 'text') + '</span>' +
            '<button class="copy" type="button">复制</button></div>' +
            '<pre><code class="lang-' + esc(lang) + '">' + esc(buf.join('\n')) + '</code></pre>' +
          '</div>'
        );
        continue;
      }

      // 媒体块：@[audio](url) / @[video](url) —— 独占一行
      var media = t.match(/^@\[(audio|video)\]\(\s*([^)\s]+)\s*\)\s*$/);
      if (media) {
        flushPara();
        var mkind = media[1], msrc = media[2];
        if (mkind === 'audio') {
          out.push('<div class="media"><audio controls preload="metadata" src="' + msrc + '"></audio></div>');
        } else {
          out.push('<div class="media"><video controls preload="metadata" playsinline src="' + msrc + '"></video></div>');
        }
        i++; continue;
      }

      // 空行
      if (!t.trim()) { flushPara(); i++; continue; }

      // 分割线
      if (/^(\-\s*){3,}$|^(\*\s*){3,}$|^(_\s*){3,}$/.test(t.trim())) {
        flushPara(); out.push('<hr>'); i++; continue;
      }

      // 对齐块：<div align="center">内容</div> 独占一行（App 的对齐按钮生成）
      var al = t.match(/^<div\s+align="?(left|center|right)"?\s*>([\s\S]*)<\/div>$/);
      if (al) {
        flushPara();
        out.push('<p style="text-align:' + al[1] + '">' + inline(esc(al[2])) + '</p>');
        i++; continue;
      }

      // 标题
      var h = t.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        flushPara();
        heading(h[1].length, h[2].replace(/\s*#+\s*$/, ''));
        i++; continue;
      }

      // 引用
      if (/^>\s?/.test(t)) {
        flushPara();
        var q = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) {
          q.push(lines[i].replace(/^>\s?/, ''));
          i++;
        }
        var inner = render(q.join('\n'));
        out.push('<blockquote>' + inner.html + '</blockquote>');
        continue;
      }

      // 表格
      if (/^\s*\|.*\|\s*$/.test(t) && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s:|-]*$/.test(lines[i + 1])) {
        flushPara();
        var rows = [];
        var head = t.trim().replace(/^\||\|$/g, '').split('|').map(function (x) { return x.trim(); });
        i += 2;
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map(function (x) { return x.trim(); }));
          i++;
        }
        var html = '<div class="tablewrap"><table><thead><tr>';
        head.forEach(function (c) { html += '<th>' + inline(esc(c)) + '</th>'; });
        html += '</tr></thead><tbody>';
        rows.forEach(function (r) {
          html += '<tr>';
          r.forEach(function (c) { html += '<td>' + inline(esc(c)) + '</td>'; });
          html += '</tr>';
        });
        html += '</tbody></table></div>';
        out.push(html);
        continue;
      }

      // 列表
      if (/^\s*([-*+]|\d+[.)])\s+/.test(t)) {
        flushPara();
        var ordered = /^\s*\d+[.)]\s+/.test(t);
        var items = [];
        while (i < lines.length && (/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
          var li = lines[i];
          var m = li.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/);
          if (m) {
            var text = m[2];
            var task = text.match(/^\[( |x|X)\]\s+(.*)$/);
            if (task) {
              items.push('<li class="task"><input type="checkbox" disabled' + (task[1].toLowerCase() === 'x' ? ' checked' : '') + '> ' + inline(esc(task[2])) + '</li>');
            } else {
              items.push('<li>' + inline(esc(text)) + '</li>');
            }
          } else {
            // 续行
            var last = items.length - 1;
            if (last >= 0) items[last] = items[last].replace(/<\/li>$/, '<br>' + inline(esc(li.trim())) + '</li>');
          }
          i++;
          // 中间空行后面还有列表项则继续
          if (i < lines.length && !lines[i].trim() && i + 1 < lines.length && /^\s*([-*+]|\d+[.)])\s+/.test(lines[i + 1])) i++;
        }
        out.push('<' + (ordered ? 'ol' : 'ul') + '>' + items.join('') + '</' + (ordered ? 'ol' : 'ul') + '>');
        continue;
      }

      para.push(t);
      i++;
    }
    flushPara();
    return { html: out.join('\n'), toc: toc };
  }

  global.MD = { render: render, inline: function (s) { return inline(esc(s)); }, esc: esc };
})(window);
