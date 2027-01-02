#!/usr/bin/env python3
"""ui.html üretir: yazı tipleri, simgeler, stil ve kod tek dosyada. Kullanım: build.py <node_modules>"""
import base64, json, re, sys, pathlib
import xml.etree.ElementTree as ET
nm = pathlib.Path(sys.argv[1]); here = pathlib.Path(__file__).parent
fonts = ''
for fam, d in (('Bricolage Grotesque', 'bricolage-grotesque'), ('Figtree', 'figtree')):
    for sub, rng in (('latin-ext', 'U+0100-02BA,U+1E00-1E9F,U+20A0-20C0'), ('latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02DC,U+2000-206F,U+2122')):
        b = base64.b64encode((nm / f'@fontsource-variable/{d}/files/{d}-{sub}-wght-normal.woff2').read_bytes()).decode()
        fonts += f"@font-face{{font-family:'{fam}';font-weight:200 900;src:url(data:font/woff2;base64,{b}) format('woff2');unicode-range:{rng}}}\n"
def pack(src):
    R = lambda n: (src / n).read_text(encoding='utf-8')
    js = R('app.js'); icons = {}
    for n in sorted(set(re.findall(r"'([a-z0-9]+(?:-[a-z0-9]+)*)'", js))):
        f = nm / f'lucide-static/icons/{n}.svg'
        if f.exists():
            icons[n] = [[e.tag.split('}')[1], e.attrib] for e in ET.fromstring(re.sub(r'<!--.*?-->', '', f.read_text()))]
    used = {a or b for a, b in re.findall(r"\bic\('([a-z0-9-]+)'\)|empty\('([a-z0-9-]+)'", js)}
    assert not used - set(icons), used - set(icons)
    en = json.loads(R('en.json')); keys = {json.loads('"' + re.sub(r'\\(?!["\\nrtu])', '', k.replace('"', '\\"') if q == "'" else k) + '"') for q, k in re.findall(r"\btr\((')((?:[^'\\]|\\.)*)'\)", js)}
    for k in re.findall(r'\btr`((?:[^`\\]|\\.)*)`', js):   # ${...} yerine {0}, {1}
        n, i, o = 0, 0, ''
        while i < len(k):
            if k[i:i + 2] == '${':
                d, i = 1, i + 2
                while d: d += {'{': 1, '}': -1}.get(k[i], 0); i += 1
                o += '{%d}' % n; n += 1
            else: o += k[i]; i += 1
        keys.add(o)
    assert not keys - set(en['ui']), ('İngilizcesi yok', keys - set(en['ui']))
    return R('index.html').replace('/*FONTS*/', fonts).replace('/*STYLE*/', R('style.css')).replace('/*ICONS*/null', json.dumps(icons)).replace('/*APP*/', (here / 'hareket.js').read_text(encoding='utf-8') + js.replace('/*EN*/null', json.dumps(en, ensure_ascii=False, separators=(',', ':'))))
out = pack(here); (here / 'ui.html').write_text(out, encoding='utf-8')
android = here.parent / 'android'; (android / 'assets').mkdir(exist_ok=True)
(android / 'assets/app.html').write_text(pack(android / 'ui'), encoding='utf-8')
# sitedeki canlı deneme: aynı arayüz + örnek veri
import hashlib, html
root = here.parent; site = root / 'site'; web = root / 'web'
rels = json.loads((site / 'surumler.json').read_text(encoding='utf-8'))
ver = re.search(r'<Version>([\d.]+)<', (root / 'RivaUninstaller.csproj').read_text(encoding='utf-8'))[1]
assert rels[0]['surum'] == ver, f'site/surumler.json içinde {ver} için not yok'
demo = out.replace('<script>const ICONS=', '<script>const SURUM=' + json.dumps(rels, ensure_ascii=False) + ';\n' + (site / 'ornek-veri.js').read_text(encoding='utf-8') + '</script>\n<script>const ICONS=', 1)
(site / 'deneme.html').write_text(demo, encoding='utf-8')
phone = pack(android / 'ui').replace('<script>const ICONS=', '<script>window.demo=' + json.dumps(ver) + ';window.isDark=false;\n' + (android / 'test/ornek.js').read_text(encoding='utf-8') + '</script>\n<script>const ICONS=', 1)
phone = phone.replace('<title>Riva</title>', '<title>Riva telefonda: canlı deneme</title><meta name="robots" content="noindex"><link rel="icon" href="/riva.png">').replace('<body>', '<body><a class="demo" href="/#android">Örnek verilerle deneme. Siteye dön</a><script>if(/[?&]en\\b/.test(location.search)){const a=document.querySelector(".demo");a.textContent="Demo with sample data. Back to the site";a.href="/en#android";document.title="Riva on your phone: live demo"}</script><style>.demo{background:#8BE8D6;color:#053B34;text-align:center;padding:12px;font-weight:640;font-size:15px}.ic .demo,.icerde .demo{display:none}</style><script>if(top!==self)document.documentElement.classList.add("icerde")</script>', 1)
phone = phone.replace('</body>', '<script>' + (root / 'web/telefon.js').read_text(encoding='utf-8') + '</script></body>', 1)
(site / 'telefon.html').write_text(phone, encoding='utf-8')
# tanıtım sayfası: web/ > site/index.html
def icon(m):
    kids = ''.join('<%s %s/>' % (e.tag.split('}')[1], ' '.join(f'{k}="{v}"' for k, v in e.attrib.items())) for e in ET.fromstring(re.sub(r'<!--.*?-->', '', (nm / f'lucide-static/icons/{m[1]}.svg').read_text())))
    return f'<svg class="i i-{m[1]}" viewBox="0 0 24 24" aria-hidden="true">{kids}</svg>'
W = lambda n: (web / n).read_text(encoding='utf-8')
AY = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()
def rel(k, r, en):
    notes = [n for n in r['notes' if en else 'notlar'] if not n.startswith(('Windows sürümünde değişiklik yok', 'No changes in the Windows version'))]
    phone = [n for n in notes if n.startswith('Android')]; tags = (['Android'] if phone else []) + (['Windows'] if len(phone) < len(notes) else [])
    items = ''.join('<li>%s</li>' % html.escape(re.sub(r'^Android: (.)', lambda m: m[1].upper() if en else {'i': 'İ'}.get(m[1], m[1].upper()), n)) for n in notes)
    y, a, g = r['tarih'].split('-'); date = f'{int(g)} {AY[int(a) - 1]} {y}' if en else f'{g}.{a}.{y}'
    return '<details class="rel"%s><summary><b>%s</b><time datetime="%s">%s</time>%s{{ic:plus}}</summary><ul>%s</ul></details>' % (' open' if k == 0 else '', r['surum'], r['tarih'], date, ''.join(f'<i>{t}</i>' for t in tags), items)
repo = 'https://github.com/utkuince07/RivaUninstaller'; url = 'https://rivauninstaller.vercel.app/'
def english(src):
    """Türkçe sayfadaki her metni ve metin taşıyan özniteliği web/en.json ile çevirir; karşılığı olmayan metin derlemeyi durdurur."""
    D = json.loads(W('en.json')); used = set(); same = re.compile(r"[\W\d]*|(Riva|Android|Windows|Microsoft|GitHub|English|exe|apk|Riva Uninstaller|RivaUninstaller\.(exe|apk)|website|summary_large_image|#053B34|width=device-width,initial-scale=1|https://\S+)\s*")
    def t(x):
        if x in D: used.add(x); return D[x]
        assert same.fullmatch(x), ('web/en.json içinde yok', x); return x
    text = lambda m: '>' + ''.join(p if p.startswith(('{{', '/*')) else t(p) for p in re.split(r'(\{\{[^}]*\}\}|/\*\w+\*/)', m[1])) + '<'
    parts = re.split(r'(<script.*?</script>|<style.*?</style>)', src, flags=re.S)
    for i in range(0, len(parts), 2):
        p = re.sub(r'(?<=[ ])(aria-label|data-t|title|alt|content)="([^"]*)"', lambda m: f'{m[1]}="{t(m[2])}"', parts[i])
        parts[i] = re.sub(r'>([^<>]+)<', text, '>' + p + '<')[1:-1] if '<' in p else p
    assert not set(D) - used, ('web/en.json içinde kullanılmayan', set(D) - used)
    o = ''.join(parts)
    for a, b, n in (('<html lang="tr"', '<html lang="en"', 1), (f'rel="canonical" href="{url}"', f'rel="canonical" href="{url}en"', 1), (f'og:url" content="{url}"', f'og:url" content="{url}en"', 1), ('/paylas.png', '/paylas-en.png', 2), ('Android 8 ve üstü"', 'Android 8 and later"', 1), ('"inLanguage":"tr","url":"' + url, '"inLanguage":"en","url":"' + url + 'en', 1), ('/ekran/', '/ekran/en/', 2),
                    ('"/deneme"', '"/deneme?en"', 1), ('"/telefon"', '"/telefon?en"', 2), ('href="/en" hreflang="en" lang="en">English', 'href="/" hreflang="tr" lang="tr">Türkçe', 1)):
        assert o.count(a) == n, (a, o.count(a)); o = o.replace(a, b)
    return o
for en, out_name in ((False, 'index.html'), (True, 'en.html')):
    page = english(W('index.html')) if en else W('index.html')
    page = page.replace('/*STYLE*/', W('site.css')).replace('/*SURUMLER*/', ''.join(rel(k, r, en) for k, r in enumerate(rels[:5]))).replace('/*APP*/', W('site.js'))
    page = page.replace('{{INDIR}}', repo + '/releases/latest/download/RivaUninstaller.exe').replace('{{APK}}', repo + '/releases/latest/download/RivaUninstaller.apk').replace('{{DEPO}}', repo).replace('{{SURUM}}', ver).replace('{{SAHNE}}', hashlib.sha256((site / 'sahne.js').read_bytes()).hexdigest()[:10])
    page = re.sub(r'\{\{ic:([a-z0-9-]+)\}\}', icon, page); assert '{{' not in page
    (site / out_name).write_text(page, encoding='utf-8')
gun = rels[0]['tarih']; alt = ''.join(f'<xhtml:link rel="alternate" hreflang="{l}" href="{url}{p}"/>' for l, p in (('tr', ''), ('en', 'en')))
(site / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">' + ''.join(f'<url><loc>{url}{p}</loc><lastmod>{gun}</lastmod>{alt}</url>' for p in ('', 'en')) + '</urlset>\n', encoding='utf-8')
(site / 'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: https://rivauninstaller.vercel.app/sitemap.xml\n', encoding='utf-8')
nf = W('404.html').replace('/*STYLE*/', W('site.css')); (site / '404.html').write_text(re.sub(r'\{\{ic:([a-z0-9-]+)\}\}', icon, nf), encoding='utf-8')
print(len(out) // 1024, 'KB', 'sürüm', ver)
