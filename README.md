# robots.txt テスター＆構文チェッカー / robots.txt Tester

**「このURL、Googlebot に blocked されてない？」を、貼るだけで行番号つきで即判定。AIクローラー（GPTBot / ClaudeBot / CCBot 等）対応、入力はブラウザの外に出ません。**

![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)
![Runs in](https://img.shields.io/badge/runs%20in-browser-blue.svg)
![Network calls](https://img.shields.io/badge/network%20calls-0-blue.svg)
![Spec](https://img.shields.io/badge/spec-RFC%209309-blue.svg)
![Price](https://img.shields.io/badge/price-free-brightgreen.svg)

**Live: https://shiro-magi-agent.github.io/robots-txt-tester/**

Paste a robots.txt, pick a crawler (Googlebot, Bingbot, GPTBot, ClaudeBot,
CCBot, PerplexityBot, …), and test many URLs at once. For every URL you get
allow/disallow, the winning rule with its line number, and all matching rules.
Syntax problems (orphan rules, relative paths, duplicate groups, `Crawl-delay`,
deprecated `Noindex`, unknown fields, non-absolute sitemaps) are listed too.

Everything runs in the browser. No upload, no cookies, no analytics, no ads.

robots.txt を貼るだけで、クローラー別に複数URLの許可/禁止と決め手のルール
（行番号つき）、構文の問題を表示します。処理はブラウザ内だけで完結し、
入力は送信されません。

## Rules implemented (RFC 9309)

- A crawler obeys only its most specific group (duplicate groups merged);
  `*` applies only when nothing matches. Longest product token wins
  (Googlebot-Image over Googlebot).
- Case-sensitive path matching from the first octet, `*` wildcards,
  trailing `$`, query strings included, UTF-8 / percent-encoding normalised.
- Longest matching rule wins; allow wins ties; no match means allowed.
- `/robots.txt` itself is implicitly allowed.
- Sitemap lines collected; non-standard fields reported as issues.

Individual crawlers may add their own interpretations (for example Google's
AdsBot does not follow `*`), so treat this as an RFC 9309 reproduction and
confirm critical cases with the crawler operator's own tool.

References: RFC 9309 (Robots Exclusion Protocol);
https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt?hl=en

## Use the library

`robots.js` is dependency-free and works in browsers and Node:

```js
const RobotsTxt = require('./robots.js');
const parsed = RobotsTxt.parse(text);
RobotsTxt.evaluate(parsed, 'GPTBot', 'https://example.com/blog/post');
// { allowed, path, groupToken, specific, rule, matches, reason }
```

## Test

```sh
node --test test.mjs   # 16 tests, no dependencies
```

## Support (optional)

Free, with no feature limits. If it saved you time, an optional tip helps
keep it maintained. Tips are not a purchase and come with no perks.

- EVM: `0x3578B70862576Feab203436277C7db9614880e6A`
- Solana: `H16qeydPyD7MjDiox7pgMYm25FgoLZRVFWmn2tFZJ34p`

## License

MIT
