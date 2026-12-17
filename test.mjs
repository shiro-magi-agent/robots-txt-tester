import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const R = createRequire(import.meta.url)('./robots.js');
const ev = (txt, ua, url) => R.evaluate(R.parse(txt), ua, url);

test('longest match wins, order does not matter', () => {
  const a = 'User-agent: *\nDisallow: /shop/\nAllow: /shop/sale/\n';
  const b = 'User-agent: *\nAllow: /shop/sale/\nDisallow: /shop/\n';
  for (const t of [a, b]) {
    assert.equal(ev(t, 'Googlebot', '/shop/sale/shoes').allowed, true);
    assert.equal(ev(t, 'Googlebot', '/shop/cart').allowed, false);
    assert.equal(ev(t, 'Googlebot', '/about').allowed, true);
  }
});

test('tie goes to allow', () => {
  const r = ev('User-agent: *\nDisallow: /p\nAllow: /p\n', 'Googlebot', '/page');
  assert.equal(r.allowed, true);
  assert.equal(r.rule.type, 'allow');
});

test('specific group replaces * group (no union)', () => {
  const t = 'User-agent: *\nDisallow: /private/\n\nUser-agent: Googlebot\nDisallow: /tmp/\n';
  assert.equal(ev(t, 'Googlebot', '/private/x').allowed, true); // * rules do not apply
  assert.equal(ev(t, 'Googlebot', '/tmp/x').allowed, false);
  assert.equal(ev(t, 'Bingbot', '/private/x').allowed, false);
});

test('longest product token wins (Googlebot-Image over Googlebot)', () => {
  const t = 'User-agent: Googlebot\nDisallow: /a/\n\nUser-agent: Googlebot-Image\nDisallow: /b/\n';
  const r = ev(t, 'Googlebot-Image', '/a/x');
  assert.equal(r.groupToken, 'googlebot-image');
  assert.equal(r.allowed, true);
  assert.equal(ev(t, 'Googlebot-Image', '/b/x').allowed, false);
});

test('duplicate groups for one token are merged and flagged', () => {
  const t = 'User-agent: GPTBot\nDisallow: /a/\n\nUser-agent: GPTBot\nDisallow: /b/\n';
  const p = R.parse(t);
  assert.equal(R.evaluate(p, 'GPTBot', '/a/1').allowed, false);
  assert.equal(R.evaluate(p, 'GPTBot', '/b/1').allowed, false);
  assert.ok(p.issues.some(i => i.code === 'duplicate-group'));
});

test('wildcards * and trailing $', () => {
  const t = 'User-agent: *\nDisallow: /*.pdf$\nDisallow: /search?\nAllow: /public/*.pdf$\n';
  assert.equal(ev(t, 'Googlebot', '/docs/a.pdf').allowed, false);
  assert.equal(ev(t, 'Googlebot', '/docs/a.pdf?v=2').allowed, true); // $ anchors the end
  assert.equal(ev(t, 'Googlebot', '/public/x/a.pdf').allowed, true);
  assert.equal(ev(t, 'Googlebot', 'https://example.com/search?q=cat').allowed, false);
});

test('query string is part of the matched path', () => {
  const t = 'User-agent: *\nDisallow: /*?sort=\n';
  assert.equal(ev(t, 'Googlebot', 'https://example.com/list?sort=price').allowed, false);
  assert.equal(ev(t, 'Googlebot', 'https://example.com/list').allowed, true);
});

test('paths are case-sensitive, agent tokens are not', () => {
  const t = 'user-agent: googlebot\ndisallow: /File.asp\n';
  assert.equal(ev(t, 'Googlebot', '/File.asp').allowed, false);
  assert.equal(ev(t, 'Googlebot', '/file.asp').allowed, true);
});

test('empty Disallow and missing file allow everything', () => {
  assert.equal(ev('User-agent: *\nDisallow:\n', 'Googlebot', '/x').allowed, true);
  assert.equal(ev('', 'Googlebot', '/x').allowed, true);
  assert.equal(ev('', 'Googlebot', '/x').reason, 'no-group');
});

test('/robots.txt itself is implicitly allowed', () => {
  assert.equal(ev('User-agent: *\nDisallow: /\n', 'Googlebot', '/robots.txt').allowed, true);
  assert.equal(ev('User-agent: *\nDisallow: /\n', 'Googlebot', '/').allowed, false);
});

test('percent-encoding and UTF-8 compare equal', () => {
  const t = 'User-agent: *\nDisallow: /café/\n';
  assert.equal(ev(t, 'Googlebot', '/caf%C3%A9/menu').allowed, false);
  const t2 = 'User-agent: *\nDisallow: /caf%c3%a9/\n';
  assert.equal(ev(t2, 'Googlebot', 'https://example.com/café/menu').allowed, false);
});

test('comments, CRLF, BOM, extra spaces', () => {
  const t = '﻿User-agent: *  # all bots\r\nDisallow:   /admin/   # keep out\r\n# full line comment\r\n';
  assert.equal(ev(t, 'Googlebot', '/admin/panel').allowed, false);
});

test('multiple agents share one group', () => {
  const t = 'User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n';
  assert.equal(ev(t, 'GPTBot', '/post').allowed, false);
  assert.equal(ev(t, 'CCBot', '/post').allowed, false);
  assert.equal(ev(t, 'Googlebot', '/post').allowed, true);
});

test('issues: orphan rule, relative path, crawl-delay, noindex, unknown, bad sitemap', () => {
  const p = R.parse([
    'Disallow: /early/',
    'User-agent: *',
    'Disallow: relative/',
    'Disallow: https://example.com/x/',
    'Crawl-delay: 10',
    'Noindex: /old/',
    'Frobnicate: yes',
    'Sitemap: /sitemap.xml',
    'Sitemap: https://example.com/sitemap.xml',
    'this line has no colon'
  ].join('\n'));
  const codes = p.issues.map(i => i.code);
  for (const c of ['orphan-rule', 'path-not-absolute', 'crawl-delay', 'noindex', 'unknown-field', 'sitemap-not-absolute', 'syntax'])
    assert.ok(codes.includes(c), c);
  assert.equal(codes.filter(c => c === 'path-not-absolute').length, 2);
  assert.deepEqual(p.sitemaps.map(s => s.url), ['https://example.com/sitemap.xml']);
});

test('full user-agent string finds its product token', () => {
  const t = 'User-agent: ExampleBot\nDisallow: /x/\n\nUser-agent: *\nAllow: /\n';
  const ua = 'Mozilla/5.0 (compatible; ExampleBot/0.1; https://www.example.com/bot.html)';
  assert.equal(ev(t, ua, '/x/1').allowed, false);
});

test('winning rule and all matches are reported with line numbers', () => {
  const t = 'User-agent: *\nDisallow: /blog/\nDisallow: /blog/drafts/\nAllow: /blog/drafts/post-1\n';
  const r = ev(t, 'Googlebot', '/blog/drafts/post-1');
  assert.equal(r.allowed, true);
  assert.equal(r.rule.line, 4);
  assert.equal(r.matches.length, 3);
  assert.deepEqual(r.matches.map(m => m.octets), [19, 13, 6]);
});
