// Emülatörde uçtan uca deneme: örnek uygulamayı gerçekten kaldırır, kalıntısını karantinaya alır ve geri yükler.
// Kullanım: node android/test/e2e.mjs riva.apk kurban.apk yeni.apk shizuku.apk   (adb'ye bağlı emülatör; APK DENEME=1 ile derlenmiş olmalı)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
const [riva, victim, newer, shizuku] = process.argv.slice(2), PKG = 'com.riva.uninstaller', V = 'com.riva.kurban';
const adb = (...a) => execFileSync('adb', a, { timeout: 90000, maxBuffer: 1 << 26 }), sh = c => adb('shell', c).toString().replace(/\r/g, '').trim();
const wait = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + n); };
const until = async (n, f, s = 40) => { for (let i = 0; i < s * 2; i++) { try { const r = await f(); if (r) return r; } catch { } await wait(500); } throw new Error('Süre doldu: ' + n); };
mkdirSync('kanit-android', { recursive: true }); let shots = 0;
const shot = n => writeFileSync(`kanit-android/${++shots}-${n}.png`, adb('exec-out', 'screencap', '-p'));
const has = p => sh('pm list packages').split('\n').includes('package:' + p), dir = d => sh(`[ -d "${d}" ] && echo var || echo yok`) === 'var';
const setup = () => { adb('install', '-r', victim); sh('mkdir -p /sdcard/com.riva.kurban/a /sdcard/KurbanUygulama'); sh('echo veri > /sdcard/com.riva.kurban/a/b.txt'); sh('echo foto > /sdcard/KurbanUygulama/c.txt'); };
/** Sistem penceresindeki düğmeye basar. */
const tap = id => until('düğme ' + id, () => { sh('uiautomator dump /sdcard/w.xml'); const m = sh('cat /sdcard/w.xml').match(new RegExp(`resource-id="[a-z.]+:id/${id}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`)); if (!m) return false; const b = m.slice(1).map(Number); sh(`input tap ${(b[0] + b[2]) / 2 | 0} ${(b[1] + b[3]) / 2 | 0}`); return true; });
try {
  sh('settings put global hide_error_dialogs 1');   // emülatörün kendi ana ekranı donunca çıkan pencere düğmelerin önünü kapatıyor
  adb('install', '-r', riva); setup();
  sh(`appops set ${PKG} GET_USAGE_STATS allow`); sh(`appops set --uid ${PKG} MANAGE_EXTERNAL_STORAGE allow`);
  sh(`appops set ${PKG} REQUEST_INSTALL_PACKAGES allow`);   // Android 11 bu izin değişince uygulamayı kapatır, o yüzden baştan
  sh(`am start -W -n ${PKG}/.MainActivity`);
  let ws, id = 0; const w = new Map();
  const attach = async () => {
  const pid = await until('işlem', () => sh('pidof ' + PKG)); adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid);
  const page = await until('sayfa', async () => (await (await fetch('http://127.0.0.1:9333/json')).json()).find(p => p.url.includes('app.html')));
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
  ws.onmessage = e => { const m = JSON.parse(e.data); w.get(m.id)?.(m); };
  };
  await attach();
  const js = expression => new Promise((a, b) => { const n = ++id; const t = setTimeout(() => b(new Error('Yanıt yok: ' + expression.slice(0, 80))), 45000); w.set(n, m => (clearTimeout(t), 0) || m.result?.exceptionDetails ? b(new Error(JSON.stringify(m.result.exceptionDetails.exception?.description))) : a(m.result?.result?.value)); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
  globalThis.js = js;
  const text = s => js(`document.querySelector(${JSON.stringify(s)})?.textContent||''`);
  console.log('WebView', await js('navigator.userAgent'), 'Android', sh('getprop ro.build.version.release'));
  await until('uygulama listesi', () => js(`S.apps&&Object.keys(S.use).length>0`)); const dinle = () => js(`window.hatalar=[];addEventListener('error',e=>hatalar.push(e.message));addEventListener('unhandledrejection',e=>hatalar.push(String(e.reason)));1`); await dinle(); await wait(1500); shot('ozet');
  ok('İngilizce telefonda İngilizce açılır', await js('en&&document.documentElement.lang') === 'en' && /\d apps?,/.test(await text('h1'))); shot('ingilizce');
  await js(`go('set');[...document.querySelectorAll('.chip')].find(b=>b.textContent==='Türkçe').click();1`); await wait(2500); await until('Türkçe', () => js(`!en&&!!S.apps&&S.perm.usage&&Object.keys(S.use).length>0&&S.page==='home'`)); await dinle(); ok('dil değişti', /uygulama/.test(await text('h1')));
  ok('izinler görünüyor', await js('S.perm.usage&&S.perm.files'));
  ok('örnek uygulama listede', await js(`S.apps.some(a=>a.pkg==='${V}'&&a.title==='Kurban Uygulama'&&!a.sys)`));
  ok('boyut ölçüldü', await js(`(S.use['${V}']||{}).app>0`)); ok('depolama', await js('S.disk.total>S.disk.free&&S.disk.free>0'));
  ok('simge geldi', await until('simge', () => js(`(S.icons['${V}']||'').startsWith('data:image/webp')`)));
  ok('sistem arayüzü korunuyor', await js(`S.apps.find(a=>a.pkg==='com.android.systemui').core`));
  ok('Riva kendini kaldırmaz', await js(`call('uninstall',{pkg:'${PKG}'}).then(()=>false,()=>true)`));
  ok('DCIM karantinaya girmez', (await js(`call('quarantine',{paths:['/storage/emulated/0/DCIM'],label:''}).then(b=>b.length)`)) === 1 && dir('/sdcard/DCIM'));

  await js(`window.r1=null;call('uninstall',{pkg:'${V}'}).then(r=>window.r1=r);1`); await wait(1500); shot('sistem-onayi'); await tap('button2');
  ok('vazgeçince kaldırılmaz', await until('iptal', () => js('window.r1')) === 'cancel' && has(V));

  await js(`go('apps');remove(S.apps.filter(a=>a.pkg==='${V}'));1`); await tap('button1');
  await until('sonuç', async () => (await text('.sheet')).includes('Kurban Uygulama kaldırıldı')); await wait(500); shot('kaldirildi');
  ok('gerçekten kaldırıldı', !has(V)); const s = await text('.sheet'); ok('iki kalıntı bulundu', s.includes('com.riva.kurban') && s.includes('KurbanUygulama'));
  await js(`document.querySelector('.sheet .pri').click();1`); await until('karantina', () => js('S.kept.length===1'));
  ok('yalnız işaretli olan taşındı', !dir('/sdcard/com.riva.kurban') && dir('/sdcard/KurbanUygulama'));
  await js(`go('left');1`); await wait(1500); shot('karantina');
  await js(`kact('restore',S.kept[0]);1`); await until('geri yükleme', () => js('S.kept.length===0')); ok('geri yüklendi', sh('cat /sdcard/com.riva.kurban/a/b.txt') === 'veri');
  await js(`call('quarantine',{paths:['/storage/emulated/0/com.riva.kurban'],label:'x'})`); await js(`call('kept').then(k=>call('purge',{item:k[0].id}))`); ok('kalıcı silindi', sh('ls /sdcard/RivaKarantina') === '');
  // büyük dosyalar: gerçek bir video, listelenmemesi gereken uygulama alanı ve küçük dosya
  sh('mkdir -p /sdcard/Movies /sdcard/Download; screenrecord --time-limit 2 --size 480x800 /sdcard/Movies/kucuk.mp4; cp /sdcard/Movies/kucuk.mp4 /sdcard/Movies/riva-video.mp4; dd if=/dev/zero bs=1048576 count=60 >> /sdcard/Movies/riva-video.mp4 2>/dev/null; dd if=/dev/zero of=/sdcard/Download/riva-arsiv.zip bs=1048576 count=80 2>/dev/null');
  await js(`go('big');1`); await until('büyük dosyalar', () => js(`!!S.big&&!busy`)); await wait(2500); shot('buyuk'); const big = await js(`S.big.map(f=>f.path)`); console.log('büyük:', big.join(' '));
  const vid = '/storage/emulated/0/Movies/riva-video.mp4', zip = '/storage/emulated/0/Download/riva-arsiv.zip'; ok('büyük dosyalar sıralı', big.indexOf(zip) >= 0 && big.indexOf(vid) > big.indexOf(zip) && !big.some(p => /kucuk/.test(p)));
  if (+sh('getprop ro.build.version.sdk') >= 29) ok('video küçük resmi', String(await js(`S.thumbs['${vid}']`)).startsWith('data:image/webp'));
  ok('listede olmayan silinmez', await js(`call('bigDelete',{paths:['/storage/emulated/0/Movies/kucuk.mp4']}).then(b=>b.length)`) === 1 && sh('ls /sdcard/Movies').includes('kucuk'));
  await js(`document.querySelectorAll('.row .ck').forEach(c=>{if(/riva-(video|arsiv)/.test(c.getAttribute('aria-label')))c.click()});1`); await js(`[...document.querySelectorAll('.row .ck')].filter(c=>!c.checked&&/riva-(video|arsiv)/.test(c.getAttribute('aria-label'))).forEach(c=>c.click());1`); ok('ikisi seçildi', await js('S.bigOn.size') === 2);
  await js(`document.querySelector('.bulk .red').click();1`); await wait(500); shot('buyuk-onay'); await js(`document.querySelector('.sheet .red').click();1`); await until('silme', () => js(`!busy&&!S.big.some(f=>/riva-/.test(f.path))`));
  ok('dosyalar silindi, küçük dosya duruyor', !/riva-/.test(sh('ls /sdcard/Movies /sdcard/Download')) && sh('ls /sdcard/Movies').includes('kucuk')); sh('rm /sdcard/Movies/kucuk.mp4');
  sh('input keyevent 4'); await wait(800); ok('geri tuşu özete döner', await js('S.page') === 'home');
  ok('arayüzde hata yok', (await js('hatalar.join()')) === ''); ok('çökme yok', !adb('logcat', '-d', '-s', 'AndroidRuntime:E').toString().includes(PKG));

  // ---- telefonla gelen uygulama: gerçek Shizuku ile kaldır ve geri getir
  ok('Shizuku yokken anlaşılır', await js(`call('shizuku')`) === 'yok');
  adb('install', '-g', shizuku); ok('Shizuku kapalıyken anlaşılır', await js(`call('shizuku')`) === 'kapali');
  sh('monkey -p moe.shizuku.privileged.api -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; true'); await wait(4000);   // başlatma betiğini uygulama yazar
  const run = c => console.log('Shizuku:', sh(`(${c}) 2>&1; echo "çıkış $?"`).split('\n').slice(-4).join(' / ')), up = () => sh('pidof shizuku_server; true') !== '';
  run('sh /sdcard/Android/data/moe.shizuku.privileged.api/start.sh'); await wait(3000);
  if (!up()) {   // Android 11 emülatörü bu klasörü adb'ye kapatır: başlatıcıyı APK'dan al
    writeFileSync('shizuku_starter', execFileSync('unzip', ['-p', shizuku, 'lib/x86_64/libshizuku.so'], { maxBuffer: 1 << 26 })); adb('push', 'shizuku_starter', '/data/local/tmp/shizuku_starter');
    run(`chmod 700 /data/local/tmp/shizuku_starter && /data/local/tmp/shizuku_starter --apk=${sh('pm path moe.shizuku.privileged.api').split('\n')[0].replace('package:', '')}`);
  }
  const ready = () => until('Shizuku bağlantısı', () => js(`call('shizuku').then(s=>s==='izin')`), 15);
  if (!await ready().catch(() => false)) {
    console.log('Shizuku açık Riva\'ya bağlanmadı, Riva yeniden başlatılıyor');
    const old = sh('pidof ' + PKG); sh(`am start -n ${PKG}/.MainActivity`); await wait(1000); js(`call('restart')`).catch(() => { }); await until('yeniden başlama', () => { const n = sh('pidof ' + PKG + '; true'); return n && n !== old; }); await wait(2000); await attach(); ok('Riva kendini yeniden başlattı', true); await until('liste', () => js('S.apps&&S.apps.length>0')); await ready();
  }
  ok('Shizuku çalışınca izin istenir', true);
  sh(`am start -W -n ${PKG}/.MainActivity`); await js(`window.r2=null;call('shizukuAllow').then(r=>window.r2=r);1`); await wait(2500); shot('shizuku-izni');
  await until('Shizuku izni', async () => { if (await js('window.r2')) return true; sh('uiautomator dump /sdcard/w.xml'); const m = sh('cat /sdcard/w.xml').match(/ text="Allow all[^"]*"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/); if (!m) return false; const b = m.slice(1).map(Number); sh(`input tap ${(b[0] + b[2]) / 2 | 0} ${(b[1] + b[3]) / 2 | 0}`); await wait(700); return false; });
  ok('izin alındı', await until('izin', () => js('window.r2')) === 'hazir');
  const sys = await js(`(S.apps.find(a=>a.sys&&!a.core&&!a.off&&/calculator|deskclock|youtube|calendar|maps|photos|music/.test(a.pkg))||{}).pkg`); console.log('sistem uygulaması:', sys); ok('uygun sistem uygulaması var', !!sys && has(sys));
  ok('kritik uygulama Java tarafında da korunur', await js(`call('sysRemove',{pkg:'com.android.systemui'}).then(()=>false,e=>e.message.includes('gerekli'))`) && has('com.android.systemui'));
  ok('sahte paket adı reddedilir', await js(`call('sysRemove',{pkg:'com.a;id'}).then(()=>false,()=>true)`));
  if (+sh('getprop ro.build.version.sdk') >= 37) { const o = sh(`pm uninstall --user 0 ${sys}; true`); console.log('pm:', o); ok('Android 17 pm komutunu reddediyor', o.includes('only root') && has(sys)); }
  await js(`sysRemove(S.apps.find(a=>a.pkg==='${sys}'));1`); await until('onay', async () => (await text('.sheet')).includes('tamamen kaldırılsın')); await js(`document.querySelector('.sheet .red').click();1`);
  await until('sistem uygulaması sonucu', async () => (await text('.sheet')).includes('kaldırıldı')); shot('sistem-kaldirildi'); ok('sistem uygulaması kaldırıldı', !has(sys)); ok('geri getirme listesinde', await js(`S.gone.some(a=>a.pkg==='${sys}'&&a.title!==a.pkg)`));
  await js(`rivaBack();sysRestore(S.gone[0]);1`); await until('geri getirme', () => js(`S.gone.length===0&&S.apps.some(a=>a.pkg==='${sys}')`)); ok('sistem uygulaması geri geldi', has(sys));
  // ---- uygulama içi güncelleme: sahte sürüm sunucusundan 9.0.0
  const apk = readFileSync(newer), old = sh(`dumpsys package ${PKG} | grep versionName`); let sha = '0'.repeat(64), hits = [];
  const srv = createServer((q, r) => { hits.push(q.url); if (q.url.endsWith('.apk')) return r.end(apk); r.end(JSON.stringify([{ tag_name: 'v9.0.0', published_at: '2027-01-01T00:00:00Z', body: '- Deneme notu', assets: [{ name: 'RivaUninstaller.apk', size: apk.length, digest: 'sha256:' + sha }] }, { tag_name: 'v2.1.0', assets: [{ name: 'RivaUninstaller.exe', size: 5, digest: 'sha256:' + sha }] }])); });
  await new Promise(r => srv.listen(8765, '127.0.0.1', r)); adb('reverse', 'tcp:8765', 'tcp:8765');
  await js(`go('set');1`); await until('sürüm listesi', () => js('!!S.rels&&!S.checking')); await js('check()'); ok('yeni sürüm bulundu', (await text('.top+.in')).includes('Riva 9.0.0 hazır') && (await text('.rel')).includes('Deneme notu') && await js('S.rels.length') === 1);
  await js(`update(S.rels[0])`); ok('özeti tutmayan dosya kurulmaz', (await text('.sheet')).includes('doğrulanamadı') && sh(`dumpsys package ${PKG} | grep versionName`) === old);
  sha = createHash('sha256').update(apk).digest('hex'); await js(`rivaBack();check()`); await js(`update(S.rels[0]);1`); await wait(2500); shot('guncelleme-onayi'); await tap('button1');
  ok('9.0.0 kuruldu', await until('güncelleme', () => sh(`dumpsys package ${PKG} | grep versionName`).includes('9.0.0'))); srv.close();
  await wait(3000); ok('güncellenince açılıyor', await until('yeniden açılış', () => { sh(`am start -n ${PKG}/.MainActivity`); return sh('dumpsys activity activities | grep -E "ResumedActivity"').includes(PKG); })); await wait(3000); shot('guncellendi');
  ok('açık kalıyor', sh('pidof ' + PKG) !== '');
  ok('güncellemede çökme yok', !adb('logcat', '-d', '-s', 'AndroidRuntime:E').toString().includes(PKG));
} catch (e) { bad++; console.log('FAIL', e.message); try { shot('hata'); console.log(adb('logcat', '-d', '-s', 'Riva:*', 'AndroidRuntime:E', 'chromium:*', 'PackageInstaller:*', 'InstallStart:*', 'ActivityTaskManager:W').toString()); console.log(await globalThis.js?.('JSON.stringify({p:S.perm,n:S.apps&&S.apps.length,u:Object.keys(S.use).length,s:[...document.querySelectorAll(".sheet,.toast")].map(e=>e.textContent)})')); sh('uiautomator dump /sdcard/w.xml'); console.log('EKRAN', [...sh('cat /sdcard/w.xml').matchAll(/ text="([^"]+)" resource-id="([^"]*)"/g)].map(m => m[1] + ' [' + m[2] + ']').join(' | ')); console.log(sh('dumpsys activity activities | grep -E "ResumedActivity|topResumed"')); } catch { } }
console.log('HATA:', bad); process.exit(bad ? 1 : 0);
