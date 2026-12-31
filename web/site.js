{
const $=s=>document.querySelector(s),E=document.documentElement.lang==='en',X=(tr,en)=>E?en:tr,EK='/ekran/'+X('','en/'),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
document.documentElement.classList.add('js');
// ---- tarayıcısı başka dilde olana diğer dil belirgin gösterilir, zorla yönlendirilmez
if(/^tr/i.test(navigator.language)===E)$('.lg').classList.add('hi');
// ---- üst menü
const ust=$('#ust'),menu=$('#menu'),mb=$('#mb'),links=[...menu.children];
addEventListener('scroll',()=>ust.classList.toggle('on',scrollY>20),{passive:true});
const open=v=>{menu.classList.toggle('op',v);mb.setAttribute('aria-expanded',v)};
mb.onclick=()=>open(!menu.classList.contains('op'));menu.onclick=()=>open(false);
addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('op')){open(false);mb.focus()}});
const spy=new IntersectionObserver(es=>es.forEach(e=>{links.forEach(a=>{if(a.hash==='#'+e.target.id)a.classList.toggle('at',e.isIntersecting)})}),{rootMargin:'-45% 0px -50%'});
links.forEach(a=>spy.observe($(a.hash)));spy.observe($('.hero'));
// ---- görünür olunca bir kez oynayan sahneler
const play=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('go');play.unobserve(e.target)}}),{threshold:.4});
document.querySelectorAll('.vault,.upcard').forEach(e=>play.observe(e));
// ---- başlıklar kelime kelime yükselir
if(!still)document.querySelectorAll('.band h2,.end h2').forEach(t=>{const w=t.textContent.split(' ');t.setAttribute('aria-label',t.textContent);t.replaceChildren(...w.flatMap((x,i)=>{const o=document.createElement('span'),n=document.createElement('span');o.className='wo';o.ariaHidden='true';n.textContent=x;n.style.transitionDelay=i*70+'ms';o.append(n);return i?[' ',o]:[o]}));play.observe(t)});
document.querySelectorAll('.cmp tbody tr').forEach(e=>play.observe(e));
// ---- üstteki ilerleme çizgisi
const pr=$('#pr');addEventListener('scroll',()=>{pr.style.transform=`scaleX(${scrollY/(document.documentElement.scrollHeight-innerHeight)})`},{passive:true});
// ---- indirme düğmesi basıldığını belli eder
document.querySelectorAll('a[href*="/releases/latest/download/"]').forEach(a=>a.addEventListener('click',()=>{const t=a.lastChild,o=t.textContent;if(a.classList.contains('ok'))return;a.style.width=a.offsetWidth+'px';a.classList.add('ok');t.textContent=X('İndirme başladı','Download started');setTimeout(()=>{a.classList.remove('ok');t.textContent=o;a.style.width=''},3500)}));
// ---- cihaza göre öne çıkan indirme
if(/Android/i.test(navigator.userAgent)){const g=$('#get'),a=g.querySelector('[data-os=android]'),w=g.querySelector('[data-os=win]');a.className='b pri';w.className='b out';g.prepend(a);const D=$('.dl');D.prepend($('.d2'));D.classList.add('ph')}
// ---- son sürümün boyutu ve özetleri
new IntersectionObserver((es,o)=>{if(!es.some(e=>e.isIntersecting))return;o.disconnect();fetch('https://api.github.com/repos/utkuince07/RivaUninstaller/releases/latest').then(r=>r.ok?r.json():null).then(r=>{if(!r)return;
  for(const k of['exe','apk']){const f=r.assets.find(x=>x.name==='RivaUninstaller.'+k);if(!f)continue;const v=$(`[data-v=${k}]`),n=f.size>1e6?(f.size/2**20).toFixed(1).replace('.',X(',','.'))+' MB':Math.round(f.size/1024)+' KB';v.textContent=`${v.textContent.replace(/,[^,]*,?[^,]*$/,'')}, ${n}, ${X('sürüm','version')} ${String(r.tag_name).slice(1)}`;
    const h=/^sha256:([0-9a-f]{64})$/.exec(f.digest||'');if(!h)continue;const b=$(`[data-sum=${k}]`);b.disabled=false;b.lastElementChild.textContent=`${k} ${h[1].slice(0,8)}…${h[1].slice(-6)}`;b.setAttribute('aria-label',X(`${k} dosyasının SHA-256 özetini kopyala`,`Copy the SHA-256 hash of the ${k}`));b.onclick=()=>navigator.clipboard.writeText(h[1]).then(()=>{$('#sumt').textContent=X(`${k} özeti kopyalandı.`,`Hash of the ${k} copied.`)},()=>{$('#sumt').textContent=h[1]})}}).catch(()=>{})},{rootMargin:'600px'}).observe($('#indir'));
// ---- telefonda canlı deneme
const papp=$('#papp'),goes=[...document.querySelectorAll('.goes button')],PS={home:['android-ozet',X('Riva Android özet ekranı: uygulamaların disk haritası','Riva for Android overview: a disk map of your apps')],bulk:['android-kaldir',X('Üç uygulama seçilmiş kaldırma listesi','App list with three apps selected')],sys:['android-sistem',X('Telefonla gelen bir uygulama için Tamamen kaldır düğmesi','Remove completely button for an app that came with the phone')],big:['android-dosyalar',X('Telefondaki büyük dosyaların listesi','List of large files on the phone')],left:['android-kalinti',X('Kalıntı klasörleri ve karantina','Leftover folders and quarantine')]};let pg='home';
const pshow=()=>{const w=papp.contentWindow;let n=0;if(papp.src)(function t(){if(w.jump&&w.jump(pg))return;if(++n<40)setTimeout(t,50)})()};
papp.onload=()=>{if(pg!=='home')pshow()};
goes.forEach(b=>b.onclick=()=>{pg=b.dataset.g;goes.forEach(x=>x.setAttribute('aria-pressed',x===b));const i=$('#pshot');i.src=`${EK}${PS[pg][0]}.webp`;i.alt=PS[pg][1];pshow()});
const pload=()=>{if(innerWidth>1000&&!papp.src)papp.src=papp.dataset.src},plazy=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){plazy.disconnect();pload();addEventListener('resize',pload)}},{rootMargin:'600px'});plazy.observe($('#android'));
// ---- canlı deneme
const app=$('#app'),shot=$('#shot'),tt=$('#tt'),tabs=[...document.querySelectorAll('#tabs button')],order=['home','programs','trace','windows','force','startup','junk','big','quar'];let cur='home';
let geç;const show=()=>{const n=app.contentDocument&&app.contentDocument.querySelectorAll('.nav');clearTimeout(geç);if(!app.src)return;if(!n||!n.length||!app.contentWindow.kapat){geç=setTimeout(show,80);return}const w=app.contentWindow;if(!w.kapat())return w.location.reload();if(cur==='batch')w.toplu();else n[order.indexOf(cur)].click()};
app.onload=show;
const lazy=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){lazy.disconnect();if(innerWidth>1000)app.src=app.dataset.src}},{rootMargin:'600px'});lazy.observe($('#dene'));
addEventListener('resize',()=>{if(innerWidth>1000&&!app.src)app.src=app.dataset.src});
tabs.forEach((b,i)=>{b.onclick=()=>{cur=b.dataset.p;tabs.forEach(x=>{x.setAttribute('aria-selected',x===b);x.tabIndex=x===b?0:-1});tt.textContent=b.dataset.t;tt.classList.remove('sw');void tt.offsetWidth;tt.classList.add('sw');shot.src=`${EK}${cur}.webp`;shot.alt=X(`Riva: ${b.textContent.trim()} ekranı`,`Riva: ${b.textContent.trim()} screen`);b.scrollIntoView({block:'nearest',inline:'nearest'});show()};
  b.onkeydown=e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(d){e.preventDefault();const n=tabs[(i+d+tabs.length)%tabs.length];n.focus({preventScroll:true});n.click()}}});
}
