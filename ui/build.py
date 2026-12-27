#!/usr/bin/env python3
"""ui.html üretir: yazı tipleri, simgeler, stil ve kod tek dosyada. Kullanım: build.py <node_modules>"""
import base64, json, re, sys, pathlib
import xml.etree.ElementTree as ET
nm = pathlib.Path(sys.argv[1]); here = pathlib.Path(__file__).parent
R = lambda n: (here / n).read_text(encoding='utf-8')
fonts = ''
for fam, d in (('Bricolage Grotesque', 'bricolage-grotesque'), ('Figtree', 'figtree')):
    for sub, rng in (('latin-ext', 'U+0100-02BA,U+1E00-1E9F,U+20A0-20C0'), ('latin', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02DC,U+2000-206F,U+2122')):
        b = base64.b64encode((nm / f'@fontsource-variable/{d}/files/{d}-{sub}-wght-normal.woff2').read_bytes()).decode()
        fonts += f"@font-face{{font-family:'{fam}';font-weight:200 900;src:url(data:font/woff2;base64,{b}) format('woff2');unicode-range:{rng}}}\n"
js = R('app.js')
icons = {}
for n in sorted(set(re.findall(r"'([a-z0-9]+(?:-[a-z0-9]+)*)'", js))):
    f = nm / f'lucide-static/icons/{n}.svg'
    if f.exists():
        icons[n] = [[e.tag.split('}')[1], e.attrib] for e in ET.fromstring(re.sub(r'<!--.*?-->', '', f.read_text()))]
used = set(re.findall(r"\bic\('([a-z0-9-]+)'\)|empty\('([a-z0-9-]+)'", js)); used = {a or b for a, b in used}
assert not used - set(icons), used - set(icons)
out = R('index.html').replace('/*FONTS*/', fonts).replace('/*STYLE*/', R('style.css')).replace('/*ICONS*/null', json.dumps(icons)).replace('/*APP*/', js)
(here / 'ui.html').write_text(out, encoding='utf-8')
# sitedeki canlı deneme: aynı arayüz + örnek veri
site = here.parent / 'site'
demo = out.replace('<script>const ICONS=', '<script>' + (site / 'ornek-veri.js').read_text(encoding='utf-8') + '</script>\n<script>const ICONS=', 1)
(site / 'deneme.html').write_text(demo, encoding='utf-8'); print(len(out) // 1024, 'KB', len(icons), 'simge')
