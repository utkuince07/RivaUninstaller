// Gerçek Windows'ta uçtan uca deneme: derlenen exe açılır, arayüzü tıklanır, gerçek programlar kaldırılır.
// Yalnızca derleme makinesinde çalıştırılır; bilgisayardaki programları gerçekten siler.
import { chromium } from 'playwright-core';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, mkdirSync, readdirSync } from 'node:fs';
if (!process.env.CI) throw new Error('Bu deneme gerçek program siler, yalnızca derleme makinesinde çalışır');
const [exe, setups] = process.argv.slice(2), OUT = 'kanit-windows'; mkdirSync(OUT, { recursive: true });
const ps = s => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';[Console]::OutputEncoding=[Text.Encoding]::UTF8;" + s], { encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const ok = (c, t, more = '') => { console.log((c ? 'TAMAM  ' : 'HATA   ') + t + (c ? '' : '  ' + more)); if (!c) fails++; };
const until = async (f, ms, t) => { const e = Date.now() + ms; for (;;) { const v = await f().catch(() => 0); if (v) return v; if (Date.now() > e) throw new Error('Beklenen olmadı: ' + t); await wait(400); } };
const PF = process.env.ProgramFiles, LA = process.env.LOCALAPPDATA, AD = process.env.APPDATA, UN = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
const reg = k => ps(`Test-Path -LiteralPath '${k}'`) === 'True';

console.log('== Programlar kuruluyor');
const file = r => setups + '\\' + readdirSync(setups).find(x => r.test(x));
ps(`Start-Process -Wait '${file(/^npp/)}' '/S'; Start-Process -Wait '${file(/^WinMerge/)}' '/VERYSILENT /NORESTART /SUPPRESSMSGBOXES'; Start-Process -Wait msiexec '/i "${file(/msi$/)}" /qn /norestart'`);
// Kaldırıcısı yalnızca kendi kaydını silen, geride her türden kalıntı bırakan program
const D = PF + '\\Riva Deneme', D2 = PF + '\\Riva Bozuk';
ps(`mkdir '${D}\\alt','${D2}','${AD}\\Riva Deneme' | Out-Null
Set-Content '${D}\\alt\\veri.txt' 'içerik ğüşı' -Encoding UTF8; Set-Content '${AD}\\Riva Deneme\\ayar.ini' 'x=1'; Copy-Item $env:SystemRoot\\System32\\where.exe '${D}\\deneme.exe'; Copy-Item $env:SystemRoot\\System32\\where.exe '${D2}\\bozuk.exe'
Set-Content '${D}\\kaldir.cmd' '@reg delete "HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RivaDeneme" /f'
foreach($x in @('RivaDeneme','Riva Deneme 1.2','${D}','"${D}\\kaldir.cmd"'),@('RivaBozuk','Riva Bozuk','${D2}','"${D2}\\yok.exe"')){$k='${UN}\\'+$x[0];New-Item $k -Force|Out-Null;New-ItemProperty $k DisplayName -Value $x[1]|Out-Null;New-ItemProperty $k InstallLocation -Value $x[2]|Out-Null;New-ItemProperty $k UninstallString -Value $x[3]|Out-Null;New-ItemProperty $k Publisher -Value 'Riva Test'|Out-Null}
New-Item 'HKCU:\\Software\\Riva Test\\Riva Deneme' -Force|Out-Null; New-ItemProperty 'HKCU:\\Software\\Riva Test\\Riva Deneme' sayi -Value 7|Out-Null
New-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run' RivaDeneme -Value '"${D}\\deneme.exe" /x'|Out-Null
New-Service RivaDenemeHizmet -BinaryPathName '"${D}\\deneme.exe"' -StartupType Manual|Out-Null
Register-ScheduledTask -TaskName RivaDenemeGorev -Action (New-ScheduledTaskAction -Execute '${D}\\deneme.exe') -Trigger (New-ScheduledTaskTrigger -Daily -At 3am)|Out-Null
$s=(New-Object -ComObject WScript.Shell).CreateShortcut("$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Riva Deneme.lnk");$s.TargetPath='${D}\\deneme.exe';$s.Save()`);
const LNK = process.env.ProgramData + '\\Microsoft\\Windows\\Start Menu\\Programs\\Riva Deneme.lnk';
const RUN = () => ps("[string](Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run').RivaDeneme"), TASK = () => ps('@(Get-ScheduledTask -TaskName RivaDenemeGorev -EA 0).Count') === '1', SVC = () => reg('HKLM:\\SYSTEM\\CurrentControlSet\\Services\\RivaDenemeHizmet');

console.log('== Riva açılıyor');
const app = spawn(exe, [], { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222' }, stdio: 'ignore' });
let page;
try {
  const br = await until(() => chromium.connectOverCDP('http://127.0.0.1:9222'), 90000, 'arayüz bağlantısı');
  page = await until(async () => br.contexts()[0].pages()[0], 20000, 'sayfa'); page.setDefaultTimeout(20000);
  page.on('pageerror', e => ok(false, 'Arayüz hatası', e.message));
  const S = e => page.evaluate(e), idle = () => until(() => S('S.loaded && S.inspected && !busy && !document.querySelector(".veil")'), 180000, 'tarama'), shot = n => page.screenshot({ path: `${OUT}/${n}.png` });
  const dlg = page.locator('.dlg'), B = t => dlg.getByRole('button', { name: t });
  const open = async (name, force) => { await S('go("programs","all")'); await page.locator('#q').fill(name); await page.locator('.row').first().click(); await page.locator('.det').getByRole('button', { name: force ? 'Zorla kaldır' : /^Kaldır$/ }).click(); };
  const point = on => dlg.getByLabel('Önce Windows geri yükleme noktası oluştur').setChecked(on);
  const done = () => dlg.locator('.steps .on[aria-current]', { hasText: 'Sonuç' }).waitFor({ timeout: 300000 });
  const close = async () => { await B(/^Kapat$/).click(); await idle(); };
  const list = () => dlg.locator('.lo').evaluateAll(l => l.map(x => ({ on: x.querySelector('input').checked, type: x.querySelector('b').textContent, to: x.querySelector('span').textContent })));
  await idle(); await shot('acilis');
  const names = await S('S.programs.map(p=>p.title)'); console.log(names.length + ' program listelendi');
  for (const n of [/Notepad\+\+/, /WinMerge/, /gsudo/i, /Riva Deneme/, /Riva Bozuk/]) ok(names.some(x => n.test(x)), 'Listede: ' + n);

  console.log('== Geri yükleme noktası kurulamazsa durur');
  await open('Notepad++'); await point(true); await B(/^Kaldır$/).click(); await done();
  const rp = await dlg.innerText(), made = /TAMAM|nokta/.test(rp) && !/oluşturulamadı/.test(rp);
  if (made) console.log('Bu makinede geri yükleme noktası oluştu'); else ok(existsSync(PF + '\\Notepad++\\notepad++.exe'), 'Nokta kurulamadı, program yerinde duruyor', rp.slice(0, 300));
  await close();

  for (const [name, dir, key] of [['Notepad++', PF + '\\Notepad++', 'Notepad++'], ['WinMerge', PF + '\\WinMerge', 'WinMerge'], ['gsudo', PF + '\\gsudo', '']]) {
    console.log('== Kaldırılıyor: ' + name); if (!(await S(`S.programs.some(p=>low(p.title).includes(low(${JSON.stringify(name)})))`))) { ok(name === 'Notepad++' && made, name + ' listede yok'); continue; }
    await open(name); await point(false); await B(/^Kaldır$/).click();
    await until(async () => await B('Silmeden bitir').count() || await dlg.locator('.steps .on[aria-current]', { hasText: 'Sonuç' }).count(), 300000, name + ' kaldırma');
    if (await B('Silmeden bitir').count()) { console.log((await list()).map(x => `   ${x.on ? '[x]' : '[ ]'} ${x.type} ${x.to}`).join('\n')); await B(/karantinaya al/).count(); const go = B(/karantinaya al$/); if (await go.isEnabled()) await go.click(); else await B('Silmeden bitir').click(); await done(); }
    const t = await dlg.innerText(); ok(!/Hata:/.test(t), name + ' hatasız bitti', t.slice(-600)); await shot('kaldir-' + name.replace(/\W/g, '')); await close();
    ok(!(await S(`S.programs.some(p=>low(p.title).includes(low(${JSON.stringify(name)})))`)), name + ' listeden çıktı'); ok(!existsSync(dir), name + ' klasörü kalmadı', dir);
  }

  console.log('== Kalıntılar bulunur, karantinaya girer');
  await open('Riva Deneme'); await point(false); await B(/^Kaldır$/).click(); await B('Silmeden bitir').waitFor({ timeout: 120000 });
  const L = await list(); console.log(L.map(x => `   ${x.on ? '[x]' : '[ ]'} ${x.type} ${x.to}`).join('\n'));
  const has = (ty, r, on) => ok(L.some(x => x.type === ty && r.test(x.to) && x.on === on), `Bulundu: ${ty} (${on ? 'işaretli' : 'işaretsiz'})`);
  has('Klasör', /Program Files\\Riva Deneme$/, true); has('Hizmet', /RivaDenemeHizmet/, true); has('Görev', /RivaDenemeGorev/, true); has('Başlangıç', /RivaDeneme/, true); has('Kısayol', /Riva Deneme\.lnk/, true); has('Klasör', /Roaming\\Riva Deneme$/, false); has('Kayıt anahtarı', /Riva Test\\Riva Deneme/, false);
  await shot('kalintilar'); await B('Tümünü seç').click(); await B(/karantinaya al$/).click(); await done(); const t1 = await dlg.innerText(); ok(!/Hata:|Korundu:/.test(t1), 'Karantina hatasız', t1); await shot('karantina-sonuc'); await close();
  ok(![D, AD + '\\Riva Deneme', LNK].some(existsSync) && !RUN() && !TASK() && !reg('HKCU:\\Software\\Riva Test\\Riva Deneme') && !SVC(), 'Hepsi yerinden kalktı');

  console.log('== Karantinadan geri yükleme');
  const act = async (name, yes) => { await S('go("quar")'); await idle(); const r = page.locator('.lrow', { hasText: 'Riva Deneme' }); await r.getByRole('button', { name }).click(); await B(yes).click(); await until(() => B(/^Kapat$/).isEnabled(), 120000, name); const t = await dlg.innerText(); await B(/^Kapat$/).click(); await idle(); return t; };
  const t2 = await act('Geri yükle', /^Geri yükle$/); ok(!/Hata:/.test(t2), 'Geri yükleme hatasız', t2);
  ok(existsSync(D + '\\alt\\veri.txt') && /içerik ğüşı/.test(readFileSync(D + '\\alt\\veri.txt', 'utf8')), 'Dosyalar içeriğiyle geri geldi'); ok(existsSync(AD + '\\Riva Deneme\\ayar.ini'), 'Ayar klasörü geri geldi'); ok(existsSync(LNK), 'Kısayol geri geldi');
  ok(RUN() === `"${D}\\deneme.exe" /x`, 'Başlangıç kaydı aynen geri geldi', RUN()); ok(TASK(), 'Görev geri geldi'); ok(SVC(), 'Hizmet kaydı geri geldi'); ok(ps("(Get-ItemProperty 'HKCU:\\Software\\Riva Test\\Riva Deneme').sayi") === '7', 'Kayıt anahtarı değeriyle geri geldi');

  console.log('== Kaldırıcısı bozuk program, zorla');
  await S('refreshAll()'); await idle(); ok(await S('S.programs.find(p=>p.title==="Riva Bozuk").Broken'), 'Bozuk olduğu anlaşıldı');
  await open('Riva Bozuk', true); await point(false); await B('Kalıntıları ara').click(); await B(/karantinaya al$/).click(); await done(); await close();
  ok(!existsSync(D2) && !reg(UN + '\\RivaBozuk'), 'Zorla kaldırıldı');

  console.log('== Ortak klasör korunur');
  ps(`mkdir '${PF}\\Riva Ortak\\Ic' | Out-Null; foreach($x in @('RivaOrtakA','Riva Ortak A','${PF}\\Riva Ortak'),@('RivaOrtakB','Riva Ortak B','${PF}\\Riva Ortak\\Ic')){$k='${UN}\\'+$x[0];New-Item $k -Force|Out-Null;New-ItemProperty $k DisplayName -Value $x[1]|Out-Null;New-ItemProperty $k InstallLocation -Value $x[2]|Out-Null;New-ItemProperty $k UninstallString -Value 'C:\\yok\\yok.exe'|Out-Null}`);
  await S('refreshAll()'); await idle(); await open('Riva Ortak A', true); await point(false); await B('Kalıntıları ara').click(); await B('Silmeden bitir').waitFor({ timeout: 90000 }); ok(!(await list()).some(x => x.type === 'Klasör'), 'Başka programın kullandığı klasör listeye girmedi'); await B('Silmeden bitir').click(); await done(); await close();

  console.log('== Kalıcı silme');
  await S('go("quar")'); await idle(); while (await page.locator('.lrow').count()) { const n = await page.locator('.lrow').count(); await page.locator('.lrow').first().getByRole('button', { name: 'Kalıcı sil' }).click(); await B(/^Kalıcı sil$/).click(); await until(() => B(/^Kapat$/).isEnabled(), 180000, 'kalıcı silme'); const t = await dlg.innerText(); if (/Hata:|Korundu:/.test(t)) { ok(false, 'Kalıcı silme', t); break; } await B(/^Kapat$/).click(); await idle(); if (await page.locator('.lrow').count() >= n) { ok(false, 'Karantina küçülmedi'); break; } }
  ok(ps("@(Get-ChildItem \"$env:ProgramData\\RivaUninstaller\\Karantina\" -EA 0).Count") === '0', 'Karantina klasörü boş');

  console.log('== Temizlik');
  ps(`$f="$env:LOCALAPPDATA\\Temp\\riva-eski.tmp";Set-Content $f x;$i=Get-Item $f;$i.CreationTime=$i.LastWriteTime=(Get-Date).AddDays(-3);Set-Content "$env:LOCALAPPDATA\\Temp\\riva-yeni.tmp" x`);
  await S('go("junk")'); await idle(); await S('work(async()=>{await loadJunk();render()})'); await idle(); await page.locator('.act').getByRole('button', { name: /temizle/i }).click(); await B(/^Temizle$/).click(); await until(() => B(/^Kapat$/).isEnabled(), 180000, 'temizlik'); await B(/^Kapat$/).click(); await idle();
  ok(!existsSync(LA + '\\Temp\\riva-eski.tmp') && existsSync(LA + '\\Temp\\riva-yeni.tmp'), 'Eski geçici dosya silindi, yenisi duruyor');

  console.log('== Microsoft Edge');
  await S('go("windows")'); await idle(); await page.locator('.pick', { hasText: 'Microsoft Edge' }).locator('input').check(); await page.locator('.act').getByLabel('Önce geri yükleme noktası oluştur').setChecked(false); await shot('microsoft'); await page.locator('.act').getByRole('button', { name: /uygulamayı kaldır/ }).click(); await B(/^Kaldır$/).click(); await until(() => B(/^Kapat$/).isEnabled(), 400000, 'Edge'); const t3 = await dlg.innerText(); console.log(t3.split('\n').map(x => '   ' + x).join('\n')); await shot('edge'); await B(/^Kapat$/).click(); await idle();
  const E = process.env['ProgramFiles(x86)'] + '\\Microsoft\\'; ok(!existsSync(E + 'Edge\\Application\\msedge.exe'), 'Edge silindi'); ok(existsSync(E + 'EdgeWebView\\Application'), 'WebView2 duruyor, Riva çalışıyor');
  if (process.env.EK) await (await import(process.env.EK)).default({ page, S, idle, ok, until, ps, shot, dlg, B, setups, file, done, close, open, point, list, exe, wait });
} catch (e) { ok(false, 'Deneme yarıda kaldı', e.stack); if (page) { await page.screenshot({ path: OUT + '/hata.png' }).catch(() => {}); console.log(await page.evaluate(() => document.body.innerText).catch(() => '')); } }
app.kill();
if (fails) { console.log(ps('Get-ChildItem "$env:ProgramData\\RivaUninstaller\\gunluk-*.txt" | Get-Content -Encoding UTF8 -Tail 150 | Out-String')); }
console.log(fails ? fails + ' deneme başarısız' : 'Hepsi geçti'); process.exit(fails ? 1 : 0);
