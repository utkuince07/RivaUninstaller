{
const $=s=>document.querySelector(s),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
document.documentElement.classList.add('js');
// ---- üst menü
const ust=$('#ust'),menu=$('#menu'),mb=$('#mb'),links=[...menu.children];
addEventListener('scroll',()=>ust.classList.toggle('on',scrollY>20),{passive:true});
const open=v=>{menu.classList.toggle('op',v);mb.setAttribute('aria-expanded',v)};
mb.onclick=()=>open(!menu.classList.contains('op'));menu.onclick=()=>open(false);
addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('op')){open(false);mb.focus()}});
const spy=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)links.forEach(a=>a.classList.toggle('at',a.hash==='#'+e.target.id))}),{rootMargin:'-45% 0px -50%'});
links.forEach(a=>spy.observe($(a.hash)));spy.observe($('.hero'));
// ---- görünür olunca bir kez oynayan sahneler
const play=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('go');play.unobserve(e.target)}}),{threshold:.4});
document.querySelectorAll('.scene,.vault,.upcard').forEach(e=>play.observe(e));
// ---- disk haritası: ad, GB, tazelik (0 yeni açıldı, 3 çoktandır açılmadı)
const APPS=[['Eski oyun',71,3],['Yarış oyunu',36,2],['Fotoğraf programı',18,0],['Video düzenleyici',14,3],['Ofis paketi',9,0],['3B çizim',8,1],['Tarayıcı',5,0],['Müzik',4,0],['Antivirüs denemesi',4,3],['Toplantı',3,1],['Yazıcı yardımcısı',2,2]].map(([n,g,s],i)=>({n,g,s,i}));
const BG=['#0B5148','#137566','#3AA893','#8BE8D6'],FG=['#D3F2EB','#fff','#03231E','#03231E'];
const area=$('#tiles'),freeEl=$('#freed'),tray=$('#tray'),trayt=$('#trayt'),undo=$('#undo'),disk=$('#disk');
let gone=[],shown=0,busy=false,touched=false;
/** Kareye yakın yerleşim (squarified treemap). */
function layout(items,x,y,w,h){const out=[],sum=items.reduce((a,b)=>a+b.g,0);let k=w*h/sum,i=0;
  while(i<items.length){const side=Math.min(w,h);let row=[],ar=0,worst=1/0;
    while(i+row.length<items.length){const v=items[i+row.length].g*k,a=ar+v,q=Math.max(...row.concat(v).map(z=>Math.max(side*side*z/(a*a),a*a/(side*side*z))));if(q>worst)break;row.push(v);ar=a;worst=q}
    const t=ar/side;let o=0;row.forEach((v,n)=>{const l=v/t;out.push(w>=h?[items[i+n],x,y+o,t,l]:[items[i+n],x+o,y,l,t]);o+=l});
    if(w>=h){x+=t;w-=t}else{y+=t;h-=t}i+=row.length}return out}
for(const a of APPS){const b=a.el=document.createElement('button');b.className='tile';b.style.cssText=`background:${BG[a.s]};color:${FG[a.s]};animation-delay:${.15+a.i*.045}s`;b.setAttribute('aria-label',`${a.n}, ${a.g} GB. Kaldır`);
  const s=document.createElement('span'),m=document.createElement('small');s.textContent=a.n;m.textContent=a.g+' GB';b.append(s,m);b.onclick=()=>{touched=true;remove(a)};area.append(b)}
function draw(){const left=APPS.filter(a=>!gone.includes(a)),W=area.clientWidth,H=area.clientHeight;if(!W||!left.length)return;
  for(const [a,x,y,w,h] of layout(left,0,0,W,H)){const s=a.el.style;s.transform=`translate(${x}px,${y}px)`;s.width=Math.max(0,w-6)+'px';s.height=Math.max(0,h-6)+'px';a.el.classList.toggle('tiny',w<92||h<58);s.fontSize=w>230&&h>150?'22px':'16px'}}
function count(to){const from=shown,t0=performance.now();shown=to;if(still)return freeEl.textContent=to+' GB';const f=t=>{const p=Math.min(1,(t-t0)/800);if(shown!==to)return;freeEl.textContent=Math.round(from+(to-from)*(1-(1-p)**3))+' GB';if(p<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
function status(){const n=gone.length;trayt.textContent=n?`Karantinada ${n*3} kalıntı`:'Karantina boş';undo.hidden=!n;count(gone.reduce((a,b)=>a+b.g,0))}
const wait=ms=>new Promise(r=>setTimeout(r,still?0:ms));
async function remove(a){if(busy||gone.includes(a)||APPS.length-gone.length<3)return;busy=true;a.el.classList.add('out0');await wait(380);
  if(!still){const D=disk.getBoundingClientRect(),A=a.el.getBoundingClientRect(),T=tray.getBoundingClientRect();
    ['folder','key-round','link'].forEach((n,i)=>{const f=document.createElement('i');f.className='frag';f.append($('.st .i-'+n).cloneNode(true));disk.append(f);
      const x=A.left-D.left+A.width*(.25+i*.25)-23,y=A.top-D.top+A.height/2-23,X=T.left-D.left-12,Y=T.top-D.top-10;
      f.animate([{transform:`translate(${x}px,${y}px) scale(.3)`,opacity:0},{transform:`translate(${x+(i-1)*34}px,${y-34}px) rotate(${(i-1)*16}deg)`,opacity:1,offset:.35,easing:'cubic-bezier(.5,0,.8,.4)'},{transform:`translate(${X}px,${Y}px) scale(.35)`,opacity:.9}],{duration:850+i*110,easing:'ease-out',fill:'both'}).onfinish=()=>{f.remove();tray.classList.remove('hit');void tray.offsetWidth;tray.classList.add('hit')}})}
  a.el.classList.add('out1');a.el.disabled=true;await wait(320);gone.push(a);a.el.style.visibility='hidden';draw();await wait(480);status();busy=false}
undo.onclick=()=>{if(busy)return;touched=true;const a=gone.pop();if(!a)return;a.el.disabled=false;a.el.style.visibility='';a.el.classList.remove('out0','out1');draw();status();a.el.focus({preventScroll:true})};
new ResizeObserver(draw).observe(area);draw();
if(!still)setTimeout(()=>{if(!touched&&scrollY<300&&!document.hidden)remove(APPS[3])},2600);
// ---- Android: APK son sürümde varsa doğrudan ona bağlan
new IntersectionObserver((es,o)=>{if(!es.some(e=>e.isIntersecting))return;o.disconnect();fetch('https://api.github.com/repos/utkuince07/RivaUninstaller/releases/latest').then(r=>r.ok?r.json():null).then(r=>{if(!r)return;const a=r.assets.find(x=>x.name==='RivaUninstaller.apk');
  if(a)$('#apk').href='https://github.com/utkuince07/RivaUninstaller/releases/latest/download/RivaUninstaller.apk';else{$('#apk').hidden=true;$('#apks').textContent='Android sürümü çok yakında burada.'}}).catch(()=>{})},{rootMargin:'500px'}).observe($('#android'));
// ---- canlı deneme
const app=$('#app'),shot=$('#shot'),tt=$('#tt'),tabs=[...document.querySelectorAll('#tabs button')],order=['home','programs','windows','force','startup','junk','quar'];let cur='home';
const show=()=>{const n=app.contentDocument&&app.contentDocument.querySelectorAll('.nav');if(n&&n.length)n[order.indexOf(cur)].click()};
app.onload=show;
const lazy=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){lazy.disconnect();if(innerWidth>1000)app.src=app.dataset.src}},{rootMargin:'600px'});lazy.observe($('#dene'));
addEventListener('resize',()=>{if(innerWidth>1000&&!app.src)app.src=app.dataset.src});
tabs.forEach((b,i)=>{b.onclick=()=>{cur=b.dataset.p;tabs.forEach(x=>{x.setAttribute('aria-selected',x===b);x.tabIndex=x===b?0:-1});tt.textContent=b.dataset.t;tt.classList.remove('sw');void tt.offsetWidth;tt.classList.add('sw');shot.src=`/ekran/${cur}.webp`;shot.alt=`Riva: ${b.textContent.trim()} ekranı`;b.scrollIntoView({block:'nearest',inline:'nearest'});show()};
  b.onkeydown=e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(d){e.preventDefault();const n=tabs[(i+d+tabs.length)%tabs.length];n.focus({preventScroll:true});n.click()}}});
}
