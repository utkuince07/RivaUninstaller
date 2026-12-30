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
const until = async (f, ms, t) => { const e = Date.now() + ms; let last = ''; for (;;) { let v = 0; try { v = await f(); } catch (e) { last = e.message; } if (v) return v; if (Date.now() > e) throw new Error('Beklenen olmadı: ' + t + ' ' + last); await wait(400); } };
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
foreach($x in @('RivaDeneme','Riva Deneme 1.2','${D}','"${D}\\kaldir.cmd"'),@('RivaBozuk','Riva Bozuk','${D2}','"${D2}\\yok.exe"')){$k='${UN}\\'+$x[0];New-Item $k -Force|Out-Null;New-ItemProperty $k DisplayName -Value $x[1]|Out-Null;New-ItemProperty $k InstallLocation -Value $x[2]|Out-Null;New-ItemProperty $k UninstallString -Value $x[3]|Out-Null;New-ItemProperty $k Publisher -Value 'Ornek Firma'|Out-Null}
New-Item 'HKCU:\\Software\\Ornek Firma\\Riva Deneme' -Force|Out-Null; New-ItemProperty 'HKCU:\\Software\\Ornek Firma\\Riva Deneme' sayi -Value 7|Out-Null
New-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run' RivaDeneme -Value '"${D}\\deneme.exe" /x'|Out-Null
New-Service RivaDenemeHizmet -BinaryPathName '"${D}\\deneme.exe"' -StartupType Manual|Out-Null
Register-ScheduledTask -TaskName RivaDenemeGorev -Action (New-ScheduledTaskAction -Execute '${D}\\deneme.exe') -Trigger (New-ScheduledTaskTrigger -Daily -At 3am)|Out-Null
$s=(New-Object -ComObject WScript.Shell).CreateShortcut("$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Riva Deneme.lnk");$s.TargetPath='${D}\\deneme.exe';$s.Save()`);
const LNK = process.env.ProgramData + '\\Microsoft\\Windows\\Start Menu\\Programs\\Riva Deneme.lnk';
const RUN = () => ps("[string](Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run').RivaDeneme"), TASK = () => ps('@(Get-ScheduledTask -TaskName RivaDenemeGorev -EA 0).Count') === '1', SVC = () => reg('HKLM:\\SYSTEM\\CurrentControlSet\\Services\\RivaDenemeHizmet');

console.log('== Riva açılıyor');
const app = spawn(exe, [], { stdio: 'ignore' });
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
  const list = () => dlg.locator('.lo').evaluateAll(l => l.map(x => ({ on: x.querySelector('input').checked, type: x.querySelector('b').textContent, to: x.querySelector(':scope > span').textContent })));
  await idle(); await shot('acilis-ingilizce'); ok(await S('en') && /programs/.test(await page.locator('h1').innerText()), 'İngilizce Windows\'ta İngilizce açıldı');
  await page.locator('#lng').click(); await wait(1500); await until(() => S('!en'), 30000, 'Türkçe'); await idle(); ok(/program,/.test(await page.locator('h1').innerText()), 'Türkçeye geçti');
  await shot('acilis');
  const names = await S('S.programs.map(p=>p.title)'); console.log(names.length + ' program listelendi');
  ok((await S('S.programs.filter(p=>/winmerge/i.test(p.title)).length')) === 1, 'WinMerge listede bir kez');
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
  has('Klasör', /Program Files\\Riva Deneme$/, true); has('Hizmet', /RivaDenemeHizmet/, true); has('Görev', /RivaDenemeGorev/, true); has('Başlangıç', /RivaDeneme/, true); has('Kısayol', /Riva Deneme\.lnk/, true); has('Klasör', /Roaming\\Riva Deneme$/, false); has('Kayıt anahtarı', /Ornek Firma\\Riva Deneme/, false);
  await shot('kalintilar'); await B('Tümünü seç').click(); await B(/karantinaya al$/).click(); await done(); const t1 = await dlg.innerText(); ok(!/Hata:|Korundu:/.test(t1), 'Karantina hatasız', t1); await shot('karantina-sonuc'); await close();
  ok(![D, AD + '\\Riva Deneme', LNK].some(existsSync) && !RUN() && !TASK() && !reg('HKCU:\\Software\\Ornek Firma\\Riva Deneme') && !SVC(), 'Hepsi yerinden kalktı');

  console.log('== Karantinadan geri yükleme');
  const act = async (name, yes) => { await S('go("quar")'); await idle(); const r = page.locator('.lrow', { hasText: 'Riva Deneme' }); await r.getByRole('button', { name }).click(); await B(yes).click(); await until(() => B(/^Kapat$/).isEnabled(), 120000, name); const t = await dlg.innerText(); await B(/^Kapat$/).click(); await idle(); return t; };
  const t2 = await act('Geri yükle', /^Geri yükle$/); ok(!/Hata:/.test(t2), 'Geri yükleme hatasız', t2);
  ok(existsSync(D + '\\alt\\veri.txt') && /içerik ğüşı/.test(readFileSync(D + '\\alt\\veri.txt', 'utf8')), 'Dosyalar içeriğiyle geri geldi'); ok(existsSync(AD + '\\Riva Deneme\\ayar.ini'), 'Ayar klasörü geri geldi'); ok(existsSync(LNK), 'Kısayol geri geldi');
  ok(RUN() === `"${D}\\deneme.exe" /x`, 'Başlangıç kaydı aynen geri geldi', RUN()); ok(TASK(), 'Görev geri geldi'); ok(SVC(), 'Hizmet kaydı geri geldi'); ok(ps("(Get-ItemProperty 'HKCU:\\Software\\Ornek Firma\\Riva Deneme').sayi") === '7', 'Kayıt anahtarı değeriyle geri geldi');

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

  console.log('== Toplu kaldırma');
  const D3 = PF + '\\Riva Inatci', D4 = PF + '\\Riva Kirik';
  ps(`Start-Process -Wait '${file(/^npp/)}' '/S'; Start-Process -Wait msiexec '/i "${file(/msi$/)}" /qn /norestart'; mkdir '${D3}','${D4}' | Out-Null; Copy-Item $env:SystemRoot\\System32\\where.exe '${D3}\\inatci.exe'; Copy-Item $env:SystemRoot\\System32\\where.exe '${D4}\\kirik.exe'; Set-Content '${D3}\\kaldir.cmd' '@exit /b 1'
foreach($x in @('RivaInatci','Riva Inatci','${D3}','"${D3}\\kaldir.cmd"'),@('RivaKirik','Riva Kirik','${D4}','"${D4}\\yok.exe"')){$k='${UN}\\'+$x[0];New-Item $k -Force|Out-Null;New-ItemProperty $k DisplayName -Value $x[1]|Out-Null;New-ItemProperty $k InstallLocation -Value $x[2]|Out-Null;New-ItemProperty $k UninstallString -Value $x[3]|Out-Null;New-ItemProperty $k Publisher -Value 'Ornek Firma'|Out-Null}`);
  await S('go("programs","all")'); await page.getByRole('button', { name: 'Yenile' }).click(); await wait(300); await idle();
  for (const n of ['Notepad++', 'gsudo', 'Riva Inatci', 'Riva Kirik']) { await page.locator('#q').fill(n); await page.locator('.row .ck').first().check(); } await page.locator('#q').fill('');
  await page.getByRole('button', { name: 'Toplu kaldır' }).click(); await shot('toplu-secenek'); await point(false); await B('4 programı kaldır').click(); await wait(2500); await shot('toplu-suruyor');
  await B('Silmeden bitir').waitFor({ timeout: 300000 }); const T4 = await list(); console.log(T4.map(x => `   ${x.on ? '[x]' : '[ ]'} ${x.type} ${x.to}`).join('\n')); await shot('toplu-kalinti');
  ok(T4.some(x => x.to === D4 && x.on), 'Kaldırıcısı bozuk programın klasörü listede'); ok(!T4.some(x => /Inatci/.test(x.to)), 'Hâlâ kurulu programın dosyaları listede değil');
  await B(/karantinaya al$/).click(); await done(); const t5 = await dlg.innerText(); console.log(t5.split('\n').slice(0, 24).map(x => '   ' + x).join('\n')); await shot('toplu-sonuc'); ok(/3 program kaldırıldı|bazı adımlar/.test(t5) && /Hâlâ kurulu/.test(t5), 'Sonuç doğru sayıyor', t5.slice(0, 400)); await close();
  const rest = await S('S.programs.map(p=>p.title)'); ok(!rest.some(x => /Notepad\+\+|gsudo|Riva Kirik/i.test(x)) && rest.includes('Riva Inatci'), 'Üçü gitti, kaldırılamayan listede'); ok(!existsSync(PF + '\\Notepad++') && !existsSync(D4) && existsSync(D3 + '\\inatci.exe'), 'Klasörler doğru'); ok(await S('S.quar.some(q=>q.Program==="Riva Kirik")'), 'Karantinada kendi adıyla duruyor');

  console.log('== Kurulum takibi');
  await S('go("trace")'); await idle(); await page.getByRole('button', { name: 'Kendim başlatacağım' }).click(); await until(() => page.getByRole('button', { name: 'Kurulum bitti' }).isEnabled(), 90000, 'takip');
  await page.getByRole('button', { name: 'Kurulum bitti' }).click(); await idle(); ok(await page.getByRole('button', { name: 'Kurulum bitti' }).count() === 1, 'Kurulum yapılmadan basınca takip sürüyor', await page.innerText('#view'));
  ps(`Start-Process -Wait '${file(/^WinMerge/)}' '/VERYSILENT /NORESTART /SUPPRESSMSGBOXES'; mkdir "$env:ProgramData\\Bambaska Ad" | Out-Null; Set-Content "$env:ProgramData\\Bambaska Ad\\x.txt" 1; New-Item 'HKCU:\\Software\\Bambaska Firma\\Gizli Ad' -Force | Out-Null`);
  await page.getByRole('button', { name: 'Kurulum bitti' }).click(); await idle(); await until(() => S('S.trace&&S.trace.length===1&&S.trace[0].Installed'), 60000, 'iz kaydı'); await S('go("trace")'); await idle(); await shot('takip');
  const tr = await S('S.trace[0]'); console.log('   ' + tr.Program + ': ' + tr.Items.map(x => x.Type + ' ' + x.Target).join('\n   ')); ok(/WinMerge/.test(tr.Program), 'İz doğru programa bağlandı', tr.Program); ok(tr.Items.some(x => /Bambaska Ad$/.test(x.Target)) && tr.Items.some(x => /Gizli Ad$/.test(x.Target)) && tr.Items.some(x => x.Type === 'Kısayol'), 'Eklenenler not edildi');
  await page.locator('.lrow', { hasText: 'WinMerge' }).getByRole('button', { name: /^Kaldır$/ }).click(); await point(false); await B(/^Kaldır$/).click(); await B('Silmeden bitir').waitFor({ timeout: 180000 });
  const TL = await list(); console.log(TL.map(x => `   ${x.on ? '[x]' : '[ ]'} ${x.type} ${x.to}`).join('\n')); ok(TL.some(x => /Bambaska Ad$/.test(x.to) && !x.on) && TL.some(x => /Gizli Ad$/.test(x.to)), 'Adı benzemeyen kalıntılar da listede'); await shot('takip-kalinti');
  await B('Silmeden bitir').click(); await done(); await close(); await S('go("trace")'); await idle(); ok(!(await S('S.trace[0].Installed')) && await S('S.trace[0].Left') > 0, 'Kaldırıldığı ve iz kaldığı görülüyor');
  await page.getByRole('button', { name: 'Kalanları ara' }).click(); await point(false); await B('Kalıntıları ara').click(); await B('Tümünü seç').click(); await B(/karantinaya al$/).click(); await done(); await close(); ok(!existsSync(process.env.ProgramData + '\\Bambaska Ad') && !reg('HKCU:\\Software\\Bambaska Firma\\Gizli Ad'), 'Kalanlar sonradan da silindi');
  await S(`eng('Start-InstallTrace',{File:${JSON.stringify(file(/^npp/))}}).then(loadTrace).then(render)`); ok(await until(async () => ps("@(Get-Process | Where-Object { $_.Name -like 'npp*' }).Count") !== '0', 20000, 'kurulum penceresi'), 'Kurulum dosyası Riva\'dan açıldı'); ps("Get-Process | Where-Object { $_.Name -like 'npp*' } | Stop-Process -Force");
  await S('go("trace")'); await idle(); await page.getByRole('button', { name: 'Takibi iptal et' }).click(); await B('Takibi iptal et').click(); await idle(); ok(!(await S('S.trace.some(x=>x.Id==="bekleyen")')), 'Takip iptal edildi');
  ok(await S(`eng('Start-InstallTrace',{File:'C:\\\\yok\\\\a.exe'}).then(()=>'',e=>e.message)`) === 'Kurulum dosyası bulunamadı', 'Olmayan dosya reddedildi, nedeni arayüze ulaştı');

  console.log('== Büyük dosyalar');
  const V = process.env.USERPROFILE + '\\Videos\\riva-buyuk.mp4', V2 = PF + '\\riva-program.bin'; ps(`mkdir '${process.env.USERPROFILE}\\Videos' -Force | Out-Null; fsutil file createnew '${V}' 7000000000 | Out-Null; fsutil file createnew '${V2}' 7100000000 | Out-Null`);
  await S('go("big")'); const t0 = Date.now(); await page.getByRole('button', { name: 'Diski tara' }).click(); await until(() => S('S.big&&!S.scanning'), 330000, 'büyük dosya'); console.log(`   ${Math.round((Date.now() - t0) / 1000)} sn, ${await S('S.big.seen')} dosya, tamamı: ${await S('S.big.full')}`); await shot('buyuk');
  const own = p => S(`(S.big.files.find(f=>f.path===${JSON.stringify(p)})||{}).own`); ok(await own(V) === true, 'Kişisel dosya bulundu, silinebilir'); ok(await own(V2) === false, 'Program klasöründeki dosya kilitli');
  const refuse = p => S(`call('bigDelete',{path:${JSON.stringify(p)}}).then(()=>false,()=>true)`); ok(await refuse(V2) && await refuse('C:\\Windows\\explorer.exe') && existsSync(V2), 'Kilitli ve listede olmayan dosya silinmez');
  await page.getByRole('button', { name: 'riva-buyuk.mp4 dosyasını sil' }).click(); await B(/^Sil$/).click(); await idle(); await wait(1500); await shot('buyuk-sil'); ok(!existsSync(V), 'Dosya silindi'); ok(ps("@((New-Object -ComObject Shell.Application).Namespace(10).Items() | Where-Object { $_.Name -like 'riva-buyuk*' }).Count") === '1', 'Geri Dönüşüm Kutusu\'nda duruyor'); ps(`Remove-Item '${V2}'`);

  console.log('== Hatırlatma');
  const HC = process.env.ProgramData + '\\RivaUninstaller\\Hatirlatici\\RivaUninstaller.exe', task = () => ps("$t=Get-ScheduledTask -TaskPath '\\Riva\\' -TaskName Hatirlatma -EA 0; if($t){$t.Actions[0].Execute+' '+$t.Actions[0].Arguments+' '+$t.Principal.RunLevel}; exit 0");
  await S('go("programs","old")'); await page.getByLabel('Dört haftada bir hatırlat').click(); await until(() => S('S.remind'), 60000, 'hatırlatma'); ok(task() === HC + ' --hatirlat Highest' && existsSync(HC), 'Görev korunan kopyayı gösteriyor', task()); await shot('hatirlatma');
  ok(!/Users|Everyone|Authenticated/.test(ps(`[IO.File]::GetAccessControl('${HC}').GetAccessRules($true,$true,[Security.Principal.NTAccount]) | Where-Object { $_.AccessControlType -eq 'Allow' -and "$($_.FileSystemRights)" -match 'Write|Modify|FullControl' } | ForEach-Object { "$($_.IdentityReference)" }`)), 'Kopyayı yalnızca yönetici değiştirebilir');
  ps(`mkdir '${D}','C:\\Windows\\Prefetch' -Force | Out-Null; Copy-Item C:\\Windows\\System32\\where.exe '${D}\\rivadeneme.exe'; $k='${UN}\\RivaDeneme';New-Item $k -Force|Out-Null;New-ItemProperty $k DisplayName -Value 'Riva Deneme 1.2' -Force|Out-Null;New-ItemProperty $k InstallLocation -Value '${D}' -Force|Out-Null; Set-Content C:\\Windows\\Prefetch\\RIVADENEME.EXE-1A2B3C4D.pf x; (Get-Item C:\\Windows\\Prefetch\\RIVADENEME.EXE-1A2B3C4D.pf).LastWriteTime=(Get-Date).AddDays(-200)`);
  const log = () => ps('Get-ChildItem "$env:ProgramData\\RivaUninstaller\\gunluk-*.txt" | Get-Content -Encoding UTF8 | Select-String "Hatırlatma:" | Out-String'); let code; const rem = spawn(HC, ['--hatirlat'], { stdio: 'ignore' }); rem.on('exit', c => code = c);
  await until(async () => /program 3 aydır/.test(log()), 200000, 'hatırlatma günlüğü'); await wait(2500); ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing;$b=[Windows.Forms.Screen]::PrimaryScreen.Bounds;$i=New-Object Drawing.Bitmap $b.Width,$b.Height;[Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size);$i.Save("$PWD\\${OUT}\\bildirim.png")`);
  console.log(log()); ok(/Hatırlatma: 1 program/.test(log()), 'Açılmayan program sayıldı'); await until(async () => code !== undefined, 90000, 'hatırlatıcı kapanışı'); ok(code === 0, 'Hatırlatıcı kendiliğinden kapandı', 'kod ' + code);
  await page.getByLabel('Dört haftada bir hatırlat').click(); await until(() => S('!S.remind'), 60000, 'hatırlatma kapatma'); ok(!task() && !existsSync(HC), 'Kapatınca görev ve kopya silindi');

  console.log('== İngilizcede Türkçe kalan yazı');
  await page.locator('#lng').click(); await wait(1500); await until(() => S('en&&S.programs&&S.programs.length>0'), 90000, 'İngilizce'); await idle(); const mine = new Set(await S('S.programs.map(p=>p.title)'));
  for (const p of ['home', 'programs', 'trace', 'windows', 'force', 'startup', 'junk', 'big', 'quar']) { await S(`go("${p}")`); await idle(); const x = (await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => !e.children.length && !/SCRIPT|STYLE/.test(e.tagName)).map(e => e.textContent))).filter(t => /[çğıöşüÇĞİÖŞÜ]/.test(t) && !mine.has(t) && t !== 'Türkçe'); ok(!x.length, 'İngilizce: ' + p, x.join(' | ')); await shot('en-' + p); }
} catch (e) { ok(false, 'Deneme yarıda kaldı', e.stack); if (page) { await page.screenshot({ path: OUT + '/hata.png' }).catch(() => {}); console.log(await page.evaluate(() => document.body.innerText).catch(() => '')); } }
app.kill();
if (fails) { console.log(ps('Get-ChildItem "$env:ProgramData\\RivaUninstaller\\gunluk-*.txt" | Get-Content -Encoding UTF8 -Tail 150 | Out-String')); }
console.log(fails ? fails + ' deneme başarısız' : 'Hepsi geçti'); process.exit(fails ? 1 : 0);
