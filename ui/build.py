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
    return R('index.html').replace('/*FONTS*/', fonts).replace('/*STYLE*/', R('style.css')).replace('/*ICONS*/null', json.dumps(icons)).replace('/*APP*/', js.replace('/*EN*/null', json.dumps(en, ensure_ascii=False, separators=(',', ':'))))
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
phone = phone.replace('<title>Riva</title>', '<title>Riva telefonda: canlı deneme</title><meta name="robots" content="noindex"><link rel="icon" href="/riva.png">').replace('<body>', '<body><a class="demo" href="/#android">Örnek verilerle deneme. Siteye dön</a><style>.demo{background:#8BE8D6;color:#053B34;text-align:center;padding:12px;font-weight:640;font-size:15px}.ic .demo,.icerde .demo{display:none}</style><script>if(top!==self)document.documentElement.classList.add("icerde")</script>', 1)
phone = phone.replace('</body>', '<script>' + (root / 'web/telefon.js').read_text(encoding='utf-8') + '</script></body>', 1)
(site / 'telefon.html').write_text(phone, encoding='utf-8')
# tanıtım sayfası: web/ > site/index.html
def icon(m):
    kids = ''.join('<%s %s/>' % (e.tag.split('}')[1], ' '.join(f'{k}="{v}"' for k, v in e.attrib.items())) for e in ET.fromstring(re.sub(r'<!--.*?-->', '', (nm / f'lucide-static/icons/{m[1]}.svg').read_text())))
    return f'<svg class="i i-{m[1]}" viewBox="0 0 24 24" aria-hidden="true">{kids}</svg>'
W = lambda n: (web / n).read_text(encoding='utf-8')
def rel(k, r):
    notes = [n for n in r['notlar'] if not n.startswith('Windows sürümünde değişiklik yok')]
    phone = [n for n in notes if n.startswith('Android')]; tags = (['Android'] if phone else []) + (['Windows'] if len(phone) < len(notes) else [])
    items = ''.join('<li>%s</li>' % html.escape(re.sub(r'^Android: (.)', lambda m: {'i': 'İ'}.get(m[1], m[1].upper()), n)) for n in notes)
    return '<details class="rel"%s><summary><b>%s</b><time datetime="%s">%s</time>%s{{ic:plus}}</summary><ul>%s</ul></details>' % (' open' if k == 0 else '', r['surum'], r['tarih'], '.'.join(reversed(r['tarih'].split('-'))), ''.join(f'<i>{t}</i>' for t in tags), items)
news = ''.join(rel(k, r) for k, r in enumerate(rels[:5]))
repo = 'https://github.com/utkuince07/RivaUninstaller'
page = W('index.html').replace('/*STYLE*/', W('site.css')).replace('/*SURUMLER*/', news).replace('/*APP*/', W('site.js'))
page = page.replace('{{INDIR}}', repo + '/releases/latest/download/RivaUninstaller.exe').replace('{{APK}}', repo + '/releases/latest/download/RivaUninstaller.apk').replace('{{DEPO}}', repo).replace('{{SURUM}}', ver).replace('{{SAHNE}}', hashlib.sha256((site / 'sahne.js').read_bytes()).hexdigest()[:10])
page = re.sub(r'\{\{ic:([a-z0-9-]+)\}\}', icon, page); assert '{{' not in page
gun = rels[0]['tarih']
(site / 'sitemap.xml').write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://rivauninstaller.vercel.app/</loc><lastmod>{gun}</lastmod></url></urlset>\n', encoding='utf-8')
(site / 'robots.txt').write_text('User-agent: *\nAllow: /\nSitemap: https://rivauninstaller.vercel.app/sitemap.xml\n', encoding='utf-8')
nf = W('404.html').replace('/*STYLE*/', W('site.css')); (site / '404.html').write_text(re.sub(r'\{\{ic:([a-z0-9-]+)\}\}', icon, nf), encoding='utf-8')
(site / 'index.html').write_text(page, encoding='utf-8'); print(len(out) // 1024, 'KB', 'sürüm', ver)
