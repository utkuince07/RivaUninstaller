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
    return R('index.html').replace('/*FONTS*/', fonts).replace('/*STYLE*/', R('style.css')).replace('/*ICONS*/null', json.dumps(icons)).replace('/*APP*/', js)
out = pack(here); (here / 'ui.html').write_text(out, encoding='utf-8')
android = here.parent / 'android'; (android / 'assets').mkdir(exist_ok=True)
(android / 'assets/app.html').write_text(pack(android / 'ui'), encoding='utf-8')
# sitedeki canlı deneme: aynı arayüz + örnek veri
import html
root = here.parent; site = root / 'site'; web = root / 'web'
rels = json.loads((site / 'surumler.json').read_text(encoding='utf-8'))
ver = re.search(r'<Version>([\d.]+)<', (root / 'RivaUninstaller.csproj').read_text(encoding='utf-8'))[1]
assert rels[0]['surum'] == ver, f'site/surumler.json içinde {ver} için not yok'
demo = out.replace('<script>const ICONS=', '<script>const SURUM=' + json.dumps(rels, ensure_ascii=False) + ';\n' + (site / 'ornek-veri.js').read_text(encoding='utf-8') + '</script>\n<script>const ICONS=', 1)
(site / 'deneme.html').write_text(demo, encoding='utf-8')
# tanıtım sayfası: web/ > site/index.html
def icon(m):
    kids = ''.join('<%s %s/>' % (e.tag.split('}')[1], ' '.join(f'{k}="{v}"' for k, v in e.attrib.items())) for e in ET.fromstring(re.sub(r'<!--.*?-->', '', (nm / f'lucide-static/icons/{m[1]}.svg').read_text())))
    return f'<svg class="i i-{m[1]}" viewBox="0 0 24 24" aria-hidden="true">{kids}</svg>'
W = lambda n: (web / n).read_text(encoding='utf-8')
news = ''.join('<article class="rel"><div><h3>%s</h3><time datetime="%s">%s</time></div><ul>%s</ul></article>' % (r['surum'], r['tarih'], '.'.join(reversed(r['tarih'].split('-'))), ''.join(f'<li>{html.escape(n)}</li>' for n in r['notlar'])) for r in rels[:4])
repo = 'https://github.com/utkuince07/RivaUninstaller'
page = W('index.html').replace('/*STYLE*/', W('site.css')).replace('/*SURUMLER*/', news).replace('/*APP*/', W('site.js'))
page = page.replace('{{INDIR}}', repo + '/releases/latest/download/RivaUninstaller.exe').replace('{{DEPO}}', repo).replace('{{SURUM}}', ver)
page = re.sub(r'\{\{ic:([a-z0-9-]+)\}\}', icon, page); assert '{{' not in page
(site / 'index.html').write_text(page, encoding='utf-8'); print(len(out) // 1024, 'KB', 'sürüm', ver)
