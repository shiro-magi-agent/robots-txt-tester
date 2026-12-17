/*
 * robots.js — robots.txt parser & evaluator (RFC 9309 + common extensions)
 * MIT License. Runs entirely client-side; no data leaves the browser.
 *
 * Rules implemented:
 *  - Groups: one or more user-agent lines followed by allow/disallow rules.
 *    A crawler obeys only the most specific matching group (all groups with
 *    that token are merged); the "*" group is used only when nothing matches.
 *  - Path matching is case-sensitive, starts at the first octet, supports
 *    "*" (any sequence) and a trailing "$" (end of URL).
 *  - The matching rule with the most octets wins; on a tie, allow wins.
 *  - No matching rule (or an empty group) means the URL is allowed.
 *  - /robots.txt itself is implicitly allowed.
 *  - Sitemap lines are collected; crawl-delay / noindex / unknown fields are
 *    reported as issues because they are not part of RFC 9309.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RobotsTxt = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function byteLength(s) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s).length;
    return unescape(encodeURIComponent(s)).length;
  }

  // Normalise for comparison: uppercase percent-escapes and percent-encode
  // non-ASCII as UTF-8, so "/café/" and "/caf%C3%A9/" compare equal.
  function normalize(p) {
    var out = '';
    for (var i = 0; i < p.length; i++) {
      var ch = p[i];
      if (ch === '%' && /^[0-9a-fA-F]{2}$/.test(p.slice(i + 1, i + 3))) {
        out += '%' + p.slice(i + 1, i + 3).toUpperCase();
        i += 2;
      } else if (ch.charCodeAt(0) > 127) {
        // Handle surrogate pairs as one code point.
        var cp = p.codePointAt(i);
        var s = String.fromCodePoint(cp);
        out += encodeURIComponent(s);
        i += s.length - 1;
      } else {
        out += ch;
      }
    }
    return out;
  }

  function parse(text) {
    var groups = [];
    var sitemaps = [];
    var issues = [];
    var current = null;
    var lines = String(text == null ? '' : text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);

    function issue(line, level, code, message) {
      issues.push({ line: line, level: level, code: code, message: message });
    }

    lines.forEach(function (raw, idx) {
      var lineNo = idx + 1;
      var line = raw.replace(/#.*$/, '').trim(); // '#' starts a comment
      if (!line) return;
      var m = line.match(/^([^:]+):(.*)$/);
      if (!m) {
        issue(lineNo, 'error', 'syntax', '「フィールド: 値」の形になっていないため無視されます: ' + raw.trim());
        return;
      }
      var field = m[1].trim().toLowerCase();
      var value = m[2].trim();

      if (field === 'user-agent') {
        if (!value) {
          issue(lineNo, 'error', 'empty-user-agent', 'User-agent が空です。');
          return;
        }
        if (!current || current.startedRules) {
          current = { agents: [], rules: [], startedRules: false, line: lineNo };
          groups.push(current);
        }
        current.agents.push(value);
      } else if (field === 'allow' || field === 'disallow') {
        if (!current) {
          issue(lineNo, 'error', 'orphan-rule', 'User-agent より前にある ' + field + ' はどのグループにも属さず無視されます。');
          return;
        }
        current.startedRules = true;
        if (!value) {
          issue(lineNo, 'info', 'empty-rule',
            field === 'disallow'
              ? '空の Disallow は「何も禁止しない」という意味です。'
              : '空の Allow は何にも一致しません。');
          return;
        }
        if (value[0] !== '/') {
          issue(lineNo, 'error', 'path-not-absolute',
            'パスは / で始まる必要があります（相対パスや完全なURLは無効）: ' + value);
          return;
        }
        current.rules.push({ type: field, path: value, line: lineNo, octets: byteLength(value) });
      } else if (field === 'sitemap') {
        if (/^https?:\/\/\S+$/.test(value)) sitemaps.push({ url: value, line: lineNo });
        else issue(lineNo, 'error', 'sitemap-not-absolute', 'Sitemap は http(s) の完全なURLで書く必要があります: ' + value);
      } else if (field === 'crawl-delay') {
        if (current) current.startedRules = true;
        issue(lineNo, 'warning', 'crawl-delay', 'Crawl-delay は RFC 9309 に無く、Google は無視します（一部のクローラーのみ対応）。');
      } else if (field === 'noindex') {
        if (current) current.startedRules = true;
        issue(lineNo, 'warning', 'noindex', 'robots.txt の Noindex は Google では廃止済みで無視されます。meta robots / X-Robots-Tag を使ってください。');
      } else if (field === 'host' || field === 'request-rate' || field === 'visit-time' || field === 'clean-param') {
        issue(lineNo, 'warning', 'extension', field + ' は特定クローラー向けの拡張で、RFC 9309 の標準フィールドではありません。');
      } else {
        issue(lineNo, 'warning', 'unknown-field', '未知のフィールドのため無視されます: ' + field);
      }
    });

    groups.forEach(function (g) {
      if (g.rules.length === 0) {
        issue(g.line, 'info', 'empty-group',
          'グループ（' + g.agents.join(', ') + '）に有効なルールが無いため、対象クローラーは全て許可されます。');
      }
    });
    if (groups.length === 0) {
      issue(0, 'info', 'no-groups', 'User-agent グループが1つも無いため、全クローラーが全URLを許可されます。');
    }
    // Duplicate agent tokens across groups get merged by crawlers — worth flagging.
    var seen = {};
    groups.forEach(function (g) {
      g.agents.forEach(function (a) {
        var k = a.toLowerCase();
        if (seen[k] && seen[k] !== g) {
          issue(g.line, 'warning', 'duplicate-group',
            'User-agent「' + a + '」のグループが複数あります。クローラーは結合して解釈しますが、意図した形か確認してください。');
        }
        seen[k] = g;
      });
    });

    issues.sort(function (a, b) { return a.line - b.line; });
    return { groups: groups, sitemaps: sitemaps, issues: issues };
  }

  function patternToRegExp(pattern) {
    var p = normalize(pattern);
    var anchored = p.endsWith('$');
    if (anchored) p = p.slice(0, -1);
    var re = p.split('*').map(function (part) {
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('.*');
    return new RegExp('^' + re + (anchored ? '$' : ''));
  }

  function pathOf(urlOrPath) {
    var s = String(urlOrPath).trim();
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      try {
        var u = new URL(s);
        return (u.pathname || '/') + u.search;
      } catch (e) { /* fall through */ }
    }
    if (s[0] !== '/') s = '/' + s;
    return s.split('#')[0];
  }

  // Pick the group(s) a crawler obeys: the longest matching product token
  // (so Googlebot-Image beats Googlebot), else the "*" group.
  function selectGroups(parsed, userAgent) {
    var ua = String(userAgent || '').trim().toLowerCase();
    var best = null;
    parsed.groups.forEach(function (g) {
      g.agents.forEach(function (a) {
        var t = a.toLowerCase();
        if (t !== '*' && ua.indexOf(t) !== -1 && (!best || t.length > best.length)) best = t;
      });
    });
    var token = best || '*';
    var groups = parsed.groups.filter(function (g) {
      return g.agents.some(function (a) { return a.toLowerCase() === token; });
    });
    return { token: best ? token : (groups.length ? '*' : null), groups: groups, specific: !!best };
  }

  function evaluate(parsed, userAgent, urlOrPath) {
    var path = pathOf(urlOrPath);
    var sel = selectGroups(parsed, userAgent);
    if (normalize(path) === '/robots.txt') {
      return { allowed: true, path: path, groupToken: sel.token, specific: sel.specific,
               rule: null, matches: [], reason: 'robots-txt-itself' };
    }
    var target = normalize(path);
    var matches = [];
    sel.groups.forEach(function (g) {
      g.rules.forEach(function (r) {
        if (patternToRegExp(r.path).test(target)) matches.push(r);
      });
    });
    matches.sort(function (a, b) {
      if (b.octets !== a.octets) return b.octets - a.octets;
      if (a.type !== b.type) return a.type === 'allow' ? -1 : 1; // tie: allow wins
      return a.line - b.line;
    });
    var winner = matches[0] || null;
    return {
      allowed: !winner || winner.type === 'allow',
      path: path,
      groupToken: sel.token,
      specific: sel.specific,
      rule: winner,
      matches: matches,
      reason: winner ? 'rule' : (sel.groups.length ? 'no-matching-rule' : 'no-group')
    };
  }

  return { parse: parse, evaluate: evaluate, pathOf: pathOf, normalize: normalize, selectGroups: selectGroups };
});
