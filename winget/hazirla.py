#!/usr/bin/env python3
"""Yayımlanmış sürüm için winget dosyalarını üretir. Kullanım: hazirla.py [sürüm]   (boşsa son sürüm)
Çıktı: winget/cikti/ ve microsoft/winget-pkgs deposuna tarayıcıdan ekleme bağlantıları."""
import json, os, pathlib, re, sys, urllib.parse, urllib.request
REPO, ID, SCHEMA = 'utkuince07/RivaUninstaller', 'utkuince07.RivaUninstaller', '1.10.0'
q = urllib.request.Request(f'https://api.github.com/repos/{REPO}/releases?per_page=20', headers={'User-Agent': 'RivaUninstaller'})
if os.environ.get('GH_TOKEN'): q.add_header('Authorization', 'Bearer ' + os.environ['GH_TOKEN'])
has = lambda r: any(a['name'] == 'RivaUninstaller.exe' for a in r['assets'])   # yeni açılan sürümün dosyaları testlerden sonra gelir
r = next(r for r in json.load(urllib.request.urlopen(q)) if has(r) and not r['draft'] and not r['prerelease'] and (len(sys.argv) < 2 or r['tag_name'] == 'v' + sys.argv[1])); ver = r['tag_name'][1:]
exe = next(a for a in r['assets'] if a['name'] == 'RivaUninstaller.exe'); sha = exe['digest'].removeprefix('sha256:').upper()
assert re.fullmatch('[0-9A-F]{64}', sha) and re.fullmatch(r'\d+\.\d+\.\d+', ver)
def doc(kind, body): return f'# yaml-language-server: $schema=https://aka.ms/winget-manifest.{kind}.{SCHEMA}.schema.json\n\nPackageIdentifier: {ID}\nPackageVersion: {ver}\n{body.strip()}\nManifestType: {kind}\nManifestVersion: {SCHEMA}\n'
site = 'https://rivauninstaller.vercel.app'
common = f'Publisher: utkuince07\nPublisherUrl: https://github.com/utkuince07\nPublisherSupportUrl: https://github.com/{REPO}/issues\n'
files = {
    f'{ID}.yaml': doc('version', 'DefaultLocale: en-US'),
    f'{ID}.installer.yaml': doc('installer', f'''
Platform:
- Windows.Desktop
MinimumOSVersion: 10.0.17763.0
InstallerType: portable
Commands:
- riva
ReleaseDate: {r['published_at'][:10]}
Dependencies:
  PackageDependencies:
  - PackageIdentifier: Microsoft.EdgeWebView2Runtime
Installers:
- Architecture: neutral
  InstallerUrl: https://github.com/{REPO}/releases/download/v{ver}/RivaUninstaller.exe
  InstallerSha256: {sha}'''),
    f'{ID}.locale.en-US.yaml': doc('defaultLocale', f'''PackageLocale: en-US
{common}PackageName: Riva Uninstaller
PackageUrl: {site}/en
License: Freeware
ShortDescription: Uninstalls programs, finds what they left behind and keeps it in quarantine so you can restore it.
Description: Riva Uninstaller runs a program's own uninstaller, then finds leftover folders, registry keys, services, scheduled tasks and shortcuts. Leftovers go to quarantine and can be restored. It can also force out broken programs, remove preinstalled Microsoft apps and track what an install adds. It needs administrator rights.
Moniker: riva
Tags:
- cleanup
- debloat
- leftovers
- uninstall
- uninstaller
ReleaseNotesUrl: https://github.com/{REPO}/releases/tag/v{ver}'''),
    f'{ID}.locale.tr-TR.yaml': doc('locale', f'''PackageLocale: tr-TR
{common}PackageName: Riva Uninstaller
PackageUrl: {site}/
License: Freeware
ShortDescription: Programları kaldırır, geride kalanları bulur ve geri alabilmen için karantinada tutar.'''),
}
out = pathlib.Path(__file__).parent / 'cikti'; out.mkdir(exist_ok=True)
for f in out.glob('*.yaml'): f.unlink()
folder = f"manifests/{ID[0].lower()}/{ID.replace('.', '/')}/{ver}"
print(ID, ver, sha)
links = []
for k, (n, t) in enumerate(files.items()):
    (out / n).write_text(t, encoding='utf-8', newline='\n')
    base = 'microsoft/winget-pkgs/new/master' if k == 0 else 'utkuince07/winget-pkgs/new/patch-1'
    links.append(f'https://github.com/{base}?' + urllib.parse.urlencode({'filename': f'{folder}/{n}', 'value': t}))
pr = 'https://github.com/microsoft/winget-pkgs/compare/master...utkuince07:winget-pkgs:patch-1?expand=1'
(out.parent / 'BASVURU.md').write_text(f"""# Riva {ver} için winget başvurusu

Bu sayfayı `winget/hazirla.py` üretir. Bağlantıları sırayla aç; dosya adı ve içeriği dolu gelir, hiçbir şeyi değiştirme.

1. [Birinci dosya]({links[0]}): GitHub isterse **Fork this repository**'ye bas. Sonra **Commit changes** ve **Propose changes**. Açılan sayfada henüz **Create pull request**'e basma, buraya dön.
2. [İkinci dosya]({links[1]}): **Commit changes**, "Commit directly to the patch-1 branch" seçili kalsın.
3. [Üçüncü dosya]({links[2]}): aynı şekilde.
4. [Dördüncü dosya]({links[3]}): aynı şekilde.
5. [Başvuruyu gönder]({pr}): dört dosyanın da listede olduğunu gör, başlığa `New package: {ID} version {ver}` yaz, **Create pull request**'e bas.

İkinci bağlantı 404 verirse dalın adı `patch-1` değildir; birinci adımda GitHub'ın gösterdiği dal adına bak.
""", encoding='utf-8')
print('winget/BASVURU.md yazıldı')
