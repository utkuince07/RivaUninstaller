// ---- hareket: Windows ve Android arayüzünün ortak animasyonları.
// Ekran her değişimde yeniden çizilir; burada çizimden önceki yerler not edilir, sonrasında eskiden yeniye kaydırılır.
const calm=matchMedia('(prefers-reduced-motion: reduce)'),OUT='cubic-bezier(.16,1,.3,1)',SPRING='cubic-bezier(.34,1.5,.5,1)';
const anim=(e,k,o)=>{if(!e||calm.matches||!e.animate)return null;try{return e.animate(k,{duration:320,easing:OUT,...o})}catch(x){return null}};
/** Öğeyi canlandırıp kaldırır. */
const leave=(e,k,ms)=>{const a=anim(e,k,{duration:ms||200,easing:'cubic-bezier(.5,0,.9,.4)',fill:'forwards'});if(!a)return e.remove();a.onfinish=()=>e.remove();setTimeout(()=>e.remove(),(ms||200)+200)};
/** Kapanan pencere: asıl sınıfları bırakır, tıklanamaz ve okunmaz bir iz olarak kayar. */
function dismiss(v,k){const b=v.firstElementChild;v.className=v.className.replace('veil','veilg');b.className=b.className.replace(/^(sheet|dlg)/,'$1g');b.removeAttribute('role');v.inert=true;v.setAttribute('aria-hidden','true');anim(b,k,{duration:220,easing:'cubic-bezier(.5,0,.9,.4)',fill:'forwards'});leave(v,[{},{background:'transparent'}],240)}
// sayfa girişi: çizim arada yinelenirse kaldığı yerden sürer
let entAt=-1e9,entKind='enter',entDir=0;
const entering=()=>performance.now()-entAt<900,begin=(k,d)=>{entAt=performance.now();entKind=k;entDir=d||0};
let flipped=null;
addEventListener('change',e=>{if(e.target.type==='checkbox'){const r=e.target.closest('#view');flipped=r&&{i:[...r.querySelectorAll('input[type=checkbox]')].indexOf(e.target),on:e.target.checked}}},true);
const blanks=m=>[...m.querySelectorAll('.empty')].filter(e=>!e.closest('.split>:last-child')).length;
const pressed=c=>[...c.children].findIndex(x=>x.getAttribute('aria-pressed')==='true'),box=e=>({left:e.offsetLeft+'px',top:e.offsetTop+'px',width:e.offsetWidth+'px',height:e.offsetHeight+'px'});
function spots(m){const o=new Map();for(const e of m.querySelectorAll('[data-k]')){const r=e.getBoundingClientRect();if(r.top>innerHeight)break;if(r.bottom>0)o.set(e.dataset.k,r.top)}return o}
/** Çizimden önce çağrılır; dönen işlev çizimden sonra yeni sayfayla çağrılır. */
function stage(m,page,order){
  const old=m.dataset.page,same=old===page;if(!same)begin('enter',old?Math.sign(order.indexOf(page)-order.indexOf(old)):0);
  // Ekran dışı satırlar (content-visibility) ilk anda tahmini boyla yerleşir; tahmin gerçek boy olsun
  const row=m.querySelector('.row');if(row&&row.clientHeight&&!entering()){const c=getComputedStyle(row),v=row.getBoundingClientRect().height-parseFloat(c.paddingTop)-parseFloat(c.paddingBottom)+'px',d=document.documentElement.style;if(d.getPropertyValue('--rh')!==v)d.setProperty('--rh',v)}
  const was=same&&!calm.matches?{rows:entering()?new Map():spots(m),none:blanks(m),chips:[...m.querySelectorAll('.chips')].map(c=>{const i=pressed(c);return i<0?null:{i,b:box(c.children[i])}})}:null,bulk=same&&m.querySelector('.bulk'),fl=same?flipped:null;flipped=null;
  return el=>{
    if(was&&was.none>blanks(m)&&!entering())begin('fill');
    if(entering()){el.classList.add(entKind);el.style.setProperty('--t',Math.round(entAt-performance.now())+'ms');el.style.setProperty('--dx',entDir*34+'px')}
    else if(was&&was.rows.size)for(const [k,top] of spots(m)){const e=m.querySelector(`[data-k="${CSS.escape(k)}"]`),o=was.rows.get(k);if(o==null)anim(e,[{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:340});else if(Math.abs(o-top)>1)anim(e,[{transform:`translateY(${o-top}px)`},{transform:'none'}],{duration:420})}
    if(was)m.querySelectorAll('.chips').forEach((c,n)=>{const o=was.chips[n],i=pressed(c);if(!o||i<0||o.i===i)return;const t=c.children[i],g=document.createElement('i');g.className='glide';const a=(c.prepend(g),anim(g,[o.b,box(t)],{duration:380}));if(!a)return g.remove();anim(t,[{background:'transparent',borderColor:'transparent'},{background:'transparent',borderColor:'transparent'}],{duration:360});a.onfinish=()=>g.remove();t.scrollIntoView&&c.scrollWidth>c.clientWidth&&c.scrollTo({left:t.offsetLeft-(c.clientWidth-t.offsetWidth)/2,behavior:'smooth'})});
    if(fl){const e=m.querySelectorAll('input[type=checkbox]')[fl.i];if(e&&e.checked===fl.on)e.classList.add('just')}
    const nb=m.querySelector('.bulk');
    if(bulk&&nb){nb.style.animation='none';const s=nb.querySelector('span'),t=bulk.querySelector('span');if(s&&t&&s.textContent!==t.textContent)anim(s,[{opacity:.3,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:260})}
    else if(bulk&&!nb){bulk.className='bulkg';bulk.setAttribute('aria-hidden','true');bulk.style.animation='none';m.parentNode.append(bulk);leave(bulk,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(48px) scale(.96)'}],200)}}}
// disk haritası: ilk açılışta kutular büyüyerek gelir, sonra yerleri değişince kayar
let tileAt=new Map(),tileKey='';
function tiles(t,key){const now=new Map(),ent=entering()||!tileAt.size;[...t.children].forEach((e,n)=>{const s=e.style,r={left:s.left,top:s.top,width:s.width,height:s.height},o=tileAt.get(e.dataset.m);now.set(e.dataset.m,r);
    if(ent){e.classList.add('pop');s.setProperty('--n',Math.min(n,20))}else if(key!==tileKey){if(!o)anim(e,[{opacity:0,transform:'scale(.8)'},{opacity:1,transform:'none'}],{duration:420});else if(o.left!==r.left||o.top!==r.top||o.width!==r.width||o.height!==r.height)anim(e,[o,r],{duration:560})}});tileAt=now;tileKey=key}
/** Menüdeki işaret: düğmeler bir kez kurulur, işaret seçilene kayar. */
function slide(nav,n){const p=nav.querySelector('.pill'),o=p.style.getPropertyValue('--n');if(o===String(n))return;p.style.setProperty('--n',n);if(o!=='')anim(p.firstElementChild,nav.dataset.dir==='y'?[{transform:'none'},{transform:'scale(.97,1.25)',offset:.35},{transform:'none'}]:[{transform:'none'},{transform:'scale(1.45,.86)',offset:.35},{transform:'none'}],{duration:440,easing:'ease-out'})}
/** Tema değişimi dokunulan yerden daire olarak açılır. */
let tap=[innerWidth/2,innerHeight/2];addEventListener('pointerdown',e=>{tap=[e.clientX,e.clientY]},true);
function reveal(f){if(calm.matches||document.hidden||!document.startViewTransition)return f();const [x,y]=tap,r=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)),t=document.startViewTransition(f);
  t.ready.then(()=>document.documentElement.animate({clipPath:[`circle(0px at ${x}px ${y}px)`,`circle(${r}px at ${x}px ${y}px)`]},{duration:560,easing:'cubic-bezier(.4,0,.2,1)',pseudoElement:'::view-transition-new(root)'})).catch(()=>{});t.finished.catch(()=>{})}
/** Dokunma dalgası. Liste kaydırılırken çıkmasın diye kısa bir an beklenir. */
function ripples(sel){let wait=0,go=null,at=null;const off=()=>{clearTimeout(wait);go=null};
  addEventListener('pointerdown',e=>{off();const b=e.target.closest&&e.target.closest(sel);if(!b||b.disabled||e.target.type==='checkbox')return;at=[e.clientX,e.clientY];
    go=()=>{off();const r=b.getBoundingClientRect(),x=at[0]-r.left,y=at[1]-r.top,d=2*Math.hypot(Math.max(x,r.width-x),Math.max(y,r.height-y));b.style.setProperty('--x',x+'px');b.style.setProperty('--y',y+'px');anim(b,[{transform:'scale(0)',opacity:.22},{transform:`scale(${d/20})`,opacity:.14,offset:.6},{transform:`scale(${d/20})`,opacity:0}],{duration:620,pseudoElement:'::after',easing:'cubic-bezier(.2,.6,.3,1)'})};wait=setTimeout(go,55)},true);
  addEventListener('pointermove',e=>{if(go&&Math.hypot(e.clientX-at[0],e.clientY-at[1])>9)off()},true);addEventListener('pointerup',()=>go&&go(),true);addEventListener('pointercancel',off,true)}
