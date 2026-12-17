'use strict';
const $ = id => document.getElementById(id);
const SAMPLE = `# sample
User-agent: *
Disallow: /admin/
Disallow: /search?
Disallow: /*?sort=
Allow: /admin/public/
Disallow: /*.pdf$

User-agent: GPTBot
User-agent: CCBot
Disallow: /

User-agent: Googlebot-Image
Disallow: /images/private/

Crawl-delay: 5
Sitemap: https://example.com/sitemap.xml
`;
const SAMPLE_URLS = `https://example.com/
https://example.com/admin/panel
https://example.com/admin/public/notice
https://example.com/search?q=cat
https://example.com/list?sort=price
https://example.com/docs/report.pdf
https://example.com/docs/report.pdf?v=2
https://example.com/images/private/a.jpg
/blog/hello
`;
let lastRows = [];

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function ruleText(r) { return r ? `${r.type === 'allow' ? 'Allow' : 'Disallow'}: ${r.path}（${r.line}行目・${r.octets}オクテット）` : ''; }

function run() {
  const parsed = RobotsTxt.parse($('robots').value);
  const ua = $('ua').value.trim() || '*';
  const urls = $('urls').value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const sel = RobotsTxt.selectGroups(parsed, ua);

  $('stats').textContent = `グループ ${parsed.groups.length} 件／ルール ${parsed.groups.reduce((n, g) => n + g.rules.length, 0)} 件／Sitemap ${parsed.sitemaps.length} 件`;
  $('groupInfo').textContent = sel.token === null
    ? `「${ua}」に一致するグループも * グループも無いため、全URLが許可されます。`
    : sel.specific
      ? `「${ua}」は専用グループ（${sel.token}）だけを読みます。* のルールは適用されません。`
      : `「${ua}」専用のグループが無いため、* グループが適用されます。`;

  lastRows = urls.map(u => ({ input: u, ...RobotsTxt.evaluate(parsed, ua, u) }));
  const tbody = document.querySelector('#results tbody');
  tbody.innerHTML = lastRows.map(r => `<tr>
    <td><span class="badge ${r.allowed ? 'ok' : 'ng'}">${r.allowed ? '許可' : '禁止'}</span></td>
    <td><code>${esc(r.path)}</code></td>
    <td>${r.rule ? '<code>' + esc(ruleText(r.rule)) + '</code>'
        : r.reason === 'robots-txt-itself' ? '/robots.txt 自体は常に許可'
        : r.reason === 'no-group' ? '適用グループなし' : '一致するルールなし（既定で許可）'}</td>
    <td class="muted">${r.matches.map(m => esc(ruleText(m))).join('<br>') || '—'}</td>
  </tr>`).join('') || '<tr><td colspan="4" class="muted">URLを1行以上入れてください。</td></tr>';

  const ok = lastRows.filter(r => r.allowed).length;
  $('summary').textContent = urls.length ? `${urls.length} 件中 許可 ${ok} 件／禁止 ${urls.length - ok} 件` : '';

  $('issues').innerHTML = parsed.issues.length
    ? parsed.issues.map(i => `<li><span class="badge ${i.level}">${{error:'エラー',warning:'警告',info:'情報'}[i.level]}</span> ${i.line ? i.line + '行目: ' : ''}${esc(i.message)}</li>`).join('')
    : '<li class="muted">問題は見つかりませんでした。</li>';
  $('sitemaps').innerHTML = parsed.sitemaps.length
    ? parsed.sitemaps.map(s => `<li><code>${esc(s.url)}</code>（${s.line}行目）</li>`).join('')
    : '<li class="muted">Sitemap 行はありません。</li>';
}

$('run').addEventListener('click', run);
$('sample').addEventListener('click', () => { $('robots').value = SAMPLE; $('urls').value = SAMPLE_URLS; run(); });
$('clear').addEventListener('click', () => { $('robots').value = ''; run(); });
['robots', 'ua', 'urls'].forEach(id => $(id).addEventListener('input', run));
$('download').addEventListener('click', () => {
  const tsv = ['result\tpath\twinning_rule\tline\tinput',
    ...lastRows.map(r => [r.allowed ? 'allowed' : 'disallowed', r.path,
      r.rule ? `${r.rule.type}: ${r.rule.path}` : r.reason, r.rule ? r.rule.line : '', r.input].join('\t'))].join('\n') + '\n';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([tsv], { type: 'text/tab-separated-values' }));
  a.download = 'robots-txt-test.tsv';
  a.click();
  URL.revokeObjectURL(a.href);
});
document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($(b.dataset.copy).textContent); b.textContent = 'コピー済み'; }
  catch { b.textContent = '手動で選択してください'; }
  setTimeout(() => b.textContent = 'コピー', 2000);
}));

$('robots').value = SAMPLE;
$('urls').value = SAMPLE_URLS;
run();
