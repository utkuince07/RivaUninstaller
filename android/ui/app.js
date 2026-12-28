'use strict';
// Güncellenmemiş eski WebView'lar için (Chrome 86 ve 84 öncesi)
if(!Element.prototype.replaceChildren)Element.prototype.replaceChildren=function(...k){this.textContent='';this.append(...k)};
{const t=document.createElement('div');t.style.cssText='display:flex;flex-direction:column;row-gap:1px;position:absolute';t.append(document.createElement('i'),document.createElement('i'));document.body.append(t);if(t.scrollHeight!==1)document.documentElement.classList.add('nogap');t.remove()}
const $=(s,r=document)=>r.querySelector(s);
// Bütün metinler textContent ile yazılır: uygulama adları güvenilmez veridir.
function h(tag,props,...kids){const [t,...c]=tag.split('.'),e=document.createElement(t||'div');if(c.length)e.className=c.join(' ');
  for(const k in props||{}){const v=props[k];if(v==null||v===false)continue;if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='style')Object.assign(e.style,v);else if(k in e&&!k.startsWith('aria'))e[k]=v;else e.setAttribute(k,v===true?'':v)}
  e.append(...kids.flat(3).filter(x=>x!=null&&x!==false));return e}
function ic(n){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','i');s.setAttribute('aria-hidden','true');for(const [t,a] of ICONS[n]||[]){const p=document.createElementNS(s.namespaceURI,t);for(const k in a)p.setAttribute(k,a[k]);s.append(p)}return s}
// ---- köprü
const wait=new Map();let seq=0,onProgress=null,onFail=null;
const call=(cmd,args)=>new Promise((a,b)=>{const id=++seq;wait.set(id,[a,b]);Android.post(JSON.stringify({id,cmd,args:args||{}}))});
function rivaMsg(m){if(m.event)return onEvent(m.event,m.data);const p=wait.get(m.id);wait.delete(m.id);if(p)m.ok?p[0](m.data):p[1](new Error(m.error))}
// ---- durum
const S={page:'home',apps:null,use:{},perm:{},disk:null,q:'',filter:'all',sort:'size',marked:new Set(),icons:{},left:null,kept:[],gone:[],sdk:34,ver:'',rels:null,upErr:'',checking:false,theme:'auto',sys:false,notify:true};
const dark=()=>S.theme==='auto'?S.sys:S.theme==='dark';
const bytes=b=>b>=2**30?(b/2**30).toFixed(1).replace('.',',')+' GB':b>=2**20?Math.round(b/2**20)+' MB':Math.max(b?1:0,Math.round(b/1024))+' KB';
const U=a=>S.use[a.pkg]||{},size=a=>U(a).app!=null?U(a).app+U(a).data:a.bytes,days=a=>U(a).last?Math.max(0,Math.floor((Date.now()-U(a).last)/864e5)):null;
const ago=a=>{const d=days(a);return d==null?'Bilinmiyor':d<1?'Bugün':d<30?d+' gün önce':d<365?Math.floor(d/30)+' ay önce':Math.floor(d/365)+' yıl önce'};
const low=s=>(s||'').toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,''),sum=(l,f)=>l.reduce((a,x)=>a+f(x),0);
const mine=()=>(S.apps||[]).filter(a=>!a.sys);
const save=()=>call('save',{text:JSON.stringify({theme:S.theme,notify:S.notify})}).catch(()=>{});
let busy=0;const barEl=h('div.bar');document.body.append(barEl);
async function work(f){busy++;barEl.classList.add('on');try{return await f()}catch(e){toast(e.message)}finally{if(!--busy)barEl.classList.remove('on')}}
function toast(t){$('.toast')?.remove();const e=h('div.toast',{role:'status'},t);document.body.append(e);setTimeout(()=>e.remove(),4500)}
// ---- veri
async function load(){const [perm,apps,disk]=await Promise.all([call('perms'),call('apps'),call('disk')]);Object.assign(S,{perm,apps,disk});for(const p of S.marked)if(!apps.some(a=>a.pkg===p))S.marked.delete(p);render();
  if(perm.usage)S.use=await call('usage');S.kept=await call('kept');S.gone=await call('sysRemoved');render();
  const need=apps.filter(a=>!(a.pkg in S.icons)).sort((a,b)=>a.sys-b.sys||size(b)-size(a)).map(a=>a.pkg);
  for(let i=0;i<need.length;i+=24){const l=need.slice(i,i+24),r=await call('icons',{pkgs:l});for(const p of l){S.icons[p]=r[p]||'';document.querySelectorAll(`[data-ic="${CSS.escape(p)}"]`).forEach(e=>r[p]&&fill(e,r[p]))}}}
const fill=(e,src)=>{e.classList.add('has');e.replaceChildren(h('img',{src,alt:''}))};
const icon=a=>{const e=h('div.ic',{'data-ic':a.pkg},(a.title||'?').trim()[0]?.toLocaleUpperCase('tr'));if(S.icons[a.pkg])fill(e,S.icons[a.pkg]);return e};
function onEvent(n,d){if(n==='progress')onProgress?.(d);else if(n==='installFail')onFail?.(d);else if(n==='toast')toast(d);else if(n==='system'){S.sys=d;paint()}
  else if(n==='resume'&&shz)shz();
  else if(n==='resume'&&S.apps&&!queue)call('perms').then(p=>{const ch=p.usage!==S.perm.usage||p.files!==S.perm.files;S.perm=p;if(ch){S.left=null;work(load).then(()=>S.page==='left'&&scan())}}).catch(()=>{})}
// ---- sayfalar
const PAGES={home:['Özet','layout-dashboard'],apps:['Uygulamalar','layout-grid'],left:['Kalıntılar','archive-restore'],set:['Ayarlar','settings']};
const FIL={all:['Tümü',a=>!a.sys],old:['3 aydır açılmayan',a=>!a.sys&&days(a)>90],big:['500 MB üstü',a=>!a.sys&&size(a)>500*2**20],fresh:['Yeni kurulan',a=>!a.sys&&Date.now()-a.installed<30*864e5],sys:['Sistem',a=>a.sys]};
const SORT={size:['Boyuta göre',(a,b)=>size(b)-size(a)],last:['Son kullanıma göre',(a,b)=>(U(a).last||1/0)-(U(b).last||1/0)],cache:['Önbelleğe göre',(a,b)=>(U(b).cache||0)-(U(a).cache||0)],title:['Ada göre',(a,b)=>a.title.localeCompare(b.title,'tr')]};
const btn=(c,i,t,f,dis)=>h('button.btn'+(c?'.'+c:''),{onclick:f,disabled:dis},i&&ic(i),t),empty=(i,t,...k)=>h('div.empty',null,ic(i),h('p',null,t),...k);
const sw=(t,on,f)=>h('label.sw',null,h('span',null,t),h('input',{type:'checkbox',role:'switch',checked:on,onchange:e=>f(e.target.checked)}));
const ask=(t,p,b,cmd)=>h('div.card.ask',null,h('h2',null,t),h('p',null,p),btn('pri','',b,()=>call(cmd)));
const fresh=()=>S.rels&&S.rels[0]&&S.rels[0].newer?S.rels[0]:null;
const go=(p,f)=>{$('.toast')?.remove();S.page=p;if(f){S.filter=f;S.q=''}render();$('.page')?.scrollTo(0,0);if(p==='left'&&!S.left&&S.perm.files)scan();if(p==='set'&&!S.rels&&!S.checking)check()};
const ASKUSE=()=>ask('Boyutları ve son kullanımı göster','Android bu bilgiyi yalnızca sen izin verirsen verir. Açılan listede Riva\'yı bul ve anahtarı aç.','Kullanım erişimini aç','allowUsage');
const VIEW={
home(){const M=mine(),old=M.filter(FIL.old[1]),d=S.disk,cache=sum(M,a=>U(a).cache||0),n=fresh();
  const tip=(i,t,s,f)=>h('button.card.tip',{onclick:f},ic(i),h('span',null,h('b',null,t),h('small',null,s)),ic('chevron-right'));
  return h('section.page',null,h('div.top',null,h('h1',null,S.apps?`${M.length} uygulama, ${bytes(sum(M,size))}`:'Telefonun taranıyor'),d&&h('p',null,`${bytes(d.total)} depolamanın ${bytes(d.free)} kadarı boş`),d&&h('div.meter',{role:'img','aria-label':'Dolu: yüzde '+Math.round(100-d.free/d.total*100)},h('i',{style:{width:100-d.free/d.total*100+'%'}}))),
   h('div.in',null,n&&tip('circle-arrow-up',`Riva ${n.version} hazır`,'Yenilikleri gör ve güncelle',()=>go('set')),S.apps&&!S.perm.usage&&ASKUSE(),
    h('div.map',{id:'map'}),S.perm.usage&&h('div.leg',{'aria-label':'Son kullanım'},[['s1','Son 1 ay'],['s2','1–3 ay'],['s3','3–6 ay'],['s4','6 aydan uzun'],['s0','Bilinmiyor']].map(([c,t])=>h('span',null,h('i',{style:{background:`var(--${c})`}}),t))),
    old.length>0&&tip('hourglass',`${old.length} uygulama 3 aydır açılmamış`,`Kaldırırsan yaklaşık ${bytes(sum(old,size))} açılır`,()=>go('apps','old')),
    cache>50*2**20&&tip('brush-cleaning',`${bytes(cache)} önbellek`,'Uygulamaların geçici dosyaları',cacheSheet),
    S.kept.length>0&&tip('archive-restore',`Karantinada ${bytes(sum(S.kept,k=>k.bytes))}`,'Geri yükle ya da kalıcı sil',()=>go('left'))))},
apps(){const q=low(S.q),l=(S.apps||[]).filter(a=>(q&&S.filter==='all'||FIL[S.filter][1](a))&&(!q||low(a.title+' '+a.pkg).includes(q))).sort(SORT[S.sort][1]);
  return h('section.page',{style:{overflow:'hidden'}},h('div.top',null,h('h1',null,'Uygulamalar'),h('label.search',null,ic('search'),h('input',{id:'q',type:'search',value:S.q,placeholder:'Uygulama ara','aria-label':'Uygulama ara',oninput:e=>{S.q=e.target.value;render()}}))),
   h('div.chips',{'data-keep':'c'},h('select.chip',{'aria-label':'Sırala',onchange:e=>{S.sort=e.target.value;render()}},Object.keys(SORT).map(k=>h('option',{value:k,selected:S.sort===k},SORT[k][0]))),Object.keys(FIL).map(k=>h('button.chip',{'aria-pressed':String(S.filter===k),onclick:()=>{S.filter=k;render()}},FIL[k][0]))),
   h('div.list',{'data-keep':'l'},l.length?l.map(a=>h('div.row',{role:'button',tabIndex:0,onclick:()=>detail(a),onkeydown:e=>e.key==='Enter'&&e.target===e.currentTarget&&detail(a)},icon(a),h('div',null,h('b.el',null,a.title),h('small.el',null,a.off?'Devre dışı':a.sys?'Telefonla geldi':S.perm.usage?ago(a):a.pkg)),h('span.sz.num',null,bytes(S.sort==='cache'?U(a).cache||0:size(a))),
     a.sys?h('span'):h('input.ck',{type:'checkbox',checked:S.marked.has(a.pkg),'aria-label':a.title+' seç',onclick:e=>e.stopPropagation(),onchange:e=>{e.target.checked?S.marked.add(a.pkg):S.marked.delete(a.pkg);render()}}))):empty('search-x',!S.apps?'Uygulamalar okunuyor':S.filter==='old'&&!S.perm.usage?'Bunun için kullanım erişimi gerekir.':'Bu filtreye uyan uygulama yok.')),
   S.marked.size>0&&h('div.bulk',null,h('span.num',null,`${S.marked.size} seçili, ${bytes(sum(S.apps.filter(a=>S.marked.has(a.pkg)),size))}`),btn('red','trash-2','Kaldır',()=>remove(S.apps.filter(a=>S.marked.has(a.pkg))))))},
left(){const L=S.left;return h('section.page',null,h('div.top',null,h('h1',null,'Kalıntılar'),h('p',null,'Kaldırılmış uygulamaların ortak depolamada bıraktığı klasörler.')),h('div.in',null,!S.perm.files?ask('Klasörlere bakabilmem gerek','Kalıntıları bulmak ve karantinaya almak için dosya erişimi gerekir. Fotoğraf ve belgelerine dokunulmaz.','Dosya erişimini aç','allowFiles'):
   h('div.card.gap',null,!L?empty('scan-search','Aranıyor'):!L.length?empty('circle-check','Kalıntı klasör bulunamadı.'):[picks(L),btn('pri.wide','archive-restore','Seçilenleri karantinaya al',()=>keep(L.filter(x=>x.on),''),!L.some(x=>x.on))],L&&btn('wide','refresh-cw','Yeniden ara',scan)),
   h('h2',{style:{marginTop:'10px'}},'Karantina'),h('div.card',null,S.kept.length?S.kept.map(k=>h('div.li',null,h('div',null,h('b',null,k.label),h('small',null,`${k.original.split('/').pop()} · ${bytes(k.bytes)} · ${new Date(k.date).toLocaleDateString('tr')}`)),h('button.btn',{'aria-label':k.label+' geri yükle',onclick:()=>kact('restore',k)},ic('undo-2')),h('button.btn',{'aria-label':k.label+' kalıcı sil',onclick:()=>kact('purge',k)},ic('trash-2')))):empty('archive-restore','Karantina boş. Kaldırdığın klasörler burada bekler.')),S.gone.length>0&&[h('h2',{style:{marginTop:'10px'}},'Kaldırılan sistem uygulamaları'),h('div.card',null,S.gone.map(a=>h('div.li',null,h('div',null,h('b',null,a.title),h('small',null,a.pkg)),btn('','undo-2','Geri getir',()=>sysRestore(a)))))]))},
set(){const n=fresh(),R=S.rels,list=n?R.filter(r=>r.newer):(R||[]).slice(0,3);
  return h('section.page',null,h('div.top',null,h('h1',null,'Ayarlar')),h('div.in',null,h('div.card',{style:{display:'grid',gap:'14px'}},h('div.sh',null,ic(n?'circle-arrow-up':S.upErr?'triangle-alert':'circle-check'),h('div',{role:'status'},h('h2',null,S.checking?'Denetleniyor':n?`Riva ${n.version} hazır`:S.upErr?'Denetlenemedi':R?'Riva güncel':'Riva '+S.ver),h('p.dim',null,n?`Kurulu sürüm ${S.ver}. İndirme ${bytes(n.size)}.`:S.upErr||`Kurulu sürüm ${S.ver}.`))),
    n?btn('pri.wide','download','Şimdi güncelle',()=>update(n)):btn('wide','refresh-cw','Güncellemeyi denetle',()=>check(),S.checking),list.length>0&&h('div',null,list.map(r=>h('div.rel',null,h('b',null,r.version),r.notes.length>0&&h('ul',null,r.notes.map(t=>h('li',null,t)))))),
    sw('Yeni sürüm çıkınca haber ver',S.notify,v=>{S.notify=v;save()})),
   h('div.card',null,h('h2',null,'Görünüm'),h('div.chips',{style:{padding:'14px 0 2px'}},[['auto','Telefona uy'],['light','Açık'],['dark','Koyu']].map(([k,t])=>h('button.chip',{'aria-pressed':String(S.theme===k),onclick:()=>{S.theme=k;save();paint()}},t)))),
   h('div.card',null,h('h2',null,'İzinler'),[['usage','Kullanım erişimi','Boyutlar ve son kullanım','allowUsage'],['files','Dosya erişimi','Kalıntı klasörleri ve karantina','allowFiles']].map(([k,t,s,c])=>h('div.li',null,h('div',null,h('b',null,t),h('small',null,s)),S.perm[k]?h('span.dim',null,'Açık'):btn('','','Aç',()=>call(c))))),
   h('p.dim',{style:{padding:'4px 6px 12px',fontSize:'14px'}},'Riva internete yalnızca GitHub\'daki yeni sürüme bakmak ve indirmek için bağlanır. Uygulama listen telefonundan çıkmaz.')))}};
function render(){const m=$('#view'),keepS=[...m.querySelectorAll('[data-keep]')].map(e=>[e.dataset.keep,e.scrollTop,e.scrollLeft]),same=m.dataset.page===S.page,pt=$('.page')?.scrollTop||0,f=document.activeElement?.id==='q'&&document.activeElement.selectionStart;
  m.replaceChildren(VIEW[S.page]());m.dataset.page=S.page;if(same){$('.page').scrollTop=pt;for(const [k,t,l] of keepS){const e=m.querySelector(`[data-keep="${k}"]`);if(e){e.scrollTop=t;e.scrollLeft=l}}if(f!==false&&$('#q')){$('#q').focus({preventScroll:true});$('#q').setSelectionRange(f,f)}}
  $('#nav').replaceChildren(...Object.keys(PAGES).map(k=>h('button'+(k==='set'&&fresh()?'.dot':''),{onclick:()=>go(k),'aria-current':S.page===k?'page':null},h('span',null,ic(PAGES[k][1])),PAGES[k][0])));if(S.page==='home')map()}
function paint(){document.documentElement.dataset.theme=dark()?'dark':'light';const c=getComputedStyle(document.documentElement);call('bars',{light:false,top:c.getPropertyValue('--top').trim(),bottom:c.getPropertyValue('--top').trim()}).catch(()=>{});render()}
// ---- disk haritası
function squarify(items,x,y,w,ht,out){const s=sum(items,i=>i.v);if(!items.length||s<=0)return;const k=w*ht/s;let i=0;
  while(i<items.length){const side=Math.min(w,ht);let row=[],area=0,worst=Infinity;while(i+row.length<items.length){const v=items[i+row.length].v*k,a=area+v,q=Math.max(...row.concat(v).map(z=>Math.max(side*side*z/(a*a),a*a/(side*side*z))));if(q>worst)break;row.push(v);area=a;worst=q}
    const t=area/side;let o=0;row.forEach((v,n)=>{const len=v/t;out.push(w>=ht?[items[i+n],x,y+o,t,len]:[items[i+n],x+o,y,len,t]);o+=len});if(w>=ht){x+=t;w-=t}else{y+=t;ht-=t}i+=row.length}}
let drawn='';
function map(){const t=$('#map');if(!t)return;const P=mine().filter(a=>size(a)>0).sort(SORT.size[1]);if(!P.length)return t.replaceChildren(empty('layout-dashboard',S.apps?'Yüklü uygulama yok.':'Uygulamalar okunuyor'));
  const top=P.slice(0,18).map(a=>({v:size(a),a})),rest=sum(P.slice(18),size),r=[];if(rest)top.push({v:rest,n:P.length-18});squarify(top.sort((a,b)=>b.v-a.v),0,0,t.clientWidth,t.clientHeight,r);
  const key=P.map(a=>a.pkg+size(a)).join(),anim=key!==drawn;drawn=key;
  t.replaceChildren(...r.map(([it,x,y,w,ht],n)=>{const d=it.a?days(it.a):null,s=d==null?0:d<30?1:d<90?2:d<180?3:4,name=it.a?it.a.title:`Diğer ${it.n}`;
    return h('button.tile',{'aria-label':name+', '+bytes(it.v),onclick:()=>it.a?detail(it.a):go('apps','all'),style:{left:x+'px',top:y+'px',width:Math.max(1,w-3)+'px',height:Math.max(1,ht-3)+'px',background:`var(--s${s})`,color:`var(--t${s})`,...(w>62&&ht>40?{}:{padding:0}),animationDelay:n*25+'ms',...(anim?{}:{animation:'none'})}},w>62&&ht>40&&[h('span',null,name),ht>56&&h('small.num',null,bytes(it.v))])}))}
new ResizeObserver(()=>S.page==='home'&&map()).observe($('#view'));
// ---- alt pencereler
let lock=false;
function sheet(...kids){const s=h('div.sheet',{role:'dialog','aria-modal':'true',tabIndex:-1},...kids),v=h('div.veil',{onclick:e=>e.target===v&&!lock&&v.close()},s);v.close=x=>{v.remove();if(!$('.veil'))for(const e of[$('#view'),$('#nav')])e.inert=false;v.onend?.(x)};for(const e of[$('#view'),$('#nav')])e.inert=true;document.body.append(v);s.focus();return v}
const confirmSheet=(t,p,yes,red)=>new Promise(r=>{const v=sheet(h('h2',null,t),h('p',null,p),h('div.two',null,btn('','','Vazgeç',()=>v.close(false)),btn(red?'red':'pri','',yes,()=>v.close(true))));v.onend=x=>r(!!x)});
function rivaBack(){if(lock)return true;const v=[...document.querySelectorAll('.veil')].pop();if(v){v.close();return true}if(S.marked.size&&S.page==='apps'){S.marked.clear();render();return true}if(S.page!=='home'){go('home');return true}return false}
function detail(a){const u=U(a),m=Math.max(1,u.app||0,u.data||0),adb=a.sys&&!a.core;
  const v=sheet(h('div.sh',null,icon(a),h('div',null,h('h2',null,a.title),h('p.dim',null,`${bytes(size(a))} · Sürüm ${a.version||'bilinmiyor'}`))),
   u.app!=null&&h('div.bars',null,[['Uygulama',u.app],['Veri',Math.max(0,u.data-u.cache)],['Önbellek',u.cache]].map(([t,b])=>h('div',null,h('span.dim',null,t),h('i',{style:{width:b/m*100+'%'}}),h('span.num',null,bytes(b))))),
   h('div.kv',null,h('div',null,h('span.dim',null,'Son kullanım'),h('span',null,ago(a))),h('div',null,h('span.dim',null,'Kurulum'),h('span',null,a.sys?'Telefonla geldi':new Date(a.installed).toLocaleDateString('tr'))),h('div',null,h('span.dim',null,'Paket'),h('span',null,a.pkg))),
   a.admin&&h('p',null,'Bu uygulama cihaz yöneticisi. Kaldırmadan önce bu yetkiyi kapatman gerekir.'),
   a.sys&&h('p',null,a.core?'Telefonun çalışması için gerekli olabilir, Riva bunu kaldırmayı önermez.':'Bu uygulama telefonla geldi. Uygulama bilgisinden devre dışı bırakabilir ya da Shizuku yardımıyla tamamen kaldırabilirsin.'),
   h('div.acts',null,a.admin&&btn('pri','shield-off','Yönetici yetkisini kapat',()=>call('admin')),!a.sys&&btn('red','trash-2','Kaldır',()=>{v.close();remove([a])}),adb&&btn('red','trash-2','Tamamen kaldır',()=>{v.close();sysRemove(a)}),btn(a.core?'pri':'','info','Uygulama bilgisi',()=>call('info',{pkg:a.pkg}))))}
// ---- telefonla gelen uygulamalar: yetkiyi Shizuku verir, kaldırmayı Riva yapar
let shz=null;
async function sysRemove(a){const st=await call('shizuku').catch(e=>(toast(e.message),''));if(!st)return;if(st!=='hazir')return shzSheet(a,st);
  if(!await confirmSheet(a.title+' tamamen kaldırılsın mı?','Uygulama ve verileri silinir. Uygulamayı Kalıntılar sayfasından geri getirebilirsin, verileri geri gelmez.','Kaldır',true))return;
  await work(async()=>{const bad=await call('sysRemove',{pkg:a.pkg}).then(()=>'',e=>e.message);if(bad)return void sheet(h('h2',null,a.title+' kaldırılamadı'),h('p',null,bad),h('p',null,'Bunun yerine Uygulama bilgisinden devre dışı bırakmayı deneyebilirsin.'),h('div.acts',null,btn('pri','info','Uygulama bilgisi',()=>call('info',{pkg:a.pkg}))));await load();sheet(h('div.sh',null,ic('circle-check'),h('div',null,h('h2',null,a.title+' kaldırıldı'),h('p.dim',null,'Fabrika ayarlarına dönersen ya da bazı büyük güncellemelerden sonra geri gelebilir.'))),h('div.acts',null,btn('pri','','Tamam',rivaBack),btn('','undo-2','Geri getir',()=>{rivaBack();sysRestore(a)})))})}
const sysRestore=async a=>{const st=await call('shizuku').catch(()=>'');if(st!=='hazir')return shzSheet(a,st||'kapali',()=>sysRestore(a));await work(async()=>{await call('sysRestore',{pkg:a.pkg});toast(a.title+' geri geldi.');await load()})};
function shzSheet(a,st,next){next=next||(()=>sysRemove(a));const T={yok:['Shizuku gerekiyor','Android bu yetkiyi Riva\'ya doğrudan vermez. Ücretsiz Shizuku uygulaması root olmadan verir. Kur, sonra buraya dön.'],kapali:['Shizuku\'yu başlat','Telefon her yeniden başladığında bunu tekrarlaman gerekir. Eşleştirme bir kez yapılır.'],izin:['Riva\'ya izin ver','Shizuku çalışıyor. Açılan pencerede Riva\'ya izin ver.'],eski:['Shizuku çok eski','Shizuku\'yu güncelleyip yeniden başlat.']}[st];
  const again=async()=>{const n=await call('shizuku').catch(()=>st);if(shz!==again||n===st)return;v.close();n==='hazir'?next():shzSheet(a,n,next)};
  const v=sheet(h('h2',null,T[0]),h('p',null,T[1]),st==='kapali'&&(S.sdk<30?h('p',null,'Bu Android sürümünde Shizuku yalnızca bilgisayardan başlatılabilir. Adımlar Shizuku\'nun içinde yazar.'):h('ol.steps',null,['Wi-Fi\'ye bağlan.','Geliştirici seçenekleri kapalıysa telefon bilgilerinde Yapım numarası\'na 7 kez dokun.','Geliştirici seçeneklerinde Kablosuz hata ayıklama\'yı aç.','Shizuku\'da Eşleştir\'e bas, eşleştirme kodunu gelen bildirime yaz.','Shizuku\'da Başlat\'a bas ve Riva\'ya dön.'].map(t=>h('li',null,t)))),
   h('div.acts',null,st==='izin'?btn('pri','shield-check','İzin iste',async()=>{const n=await call('shizukuAllow').catch(()=>st);if(n==='izin')toast('İzin verilmedi. Shizuku\'daki yetkili uygulamalardan Riva\'yı açabilirsin.');again()}):btn('pri',st==='yok'?'download':'external-link',st==='yok'?'Shizuku\'yu kur':'Shizuku\'yu aç',()=>call('shizukuApp')),
    st==='kapali'&&btn('','refresh-cw','Başlattım, Riva\'yı yeniden aç',()=>call('restart')),st==='kapali'&&S.sdk>=30&&btn('','settings','Geliştirici seçenekleri',()=>call('developer')),btn('','terminal','Bilgisayardan yap',()=>{v.close();adbSheet(a)})));shz=again;v.onend=()=>{if(shz===again)shz=null}}
function adbSheet(a){const no=S.sdk>=37,off='adb shell pm '+(no?'disable-user':'uninstall')+' --user 0 '+a.pkg,on=no?'adb shell pm enable '+a.pkg:'adb shell cmd package install-existing '+a.pkg,line=(t,c)=>h('div',{style:{display:'grid',gap:'8px'}},h('b',null,t),h('div.code',null,c),btn('','copy','Kopyala',async()=>{await call('copy',{text:c});toast('Kopyalandı')}));
  sheet(h('h2',null,a.title+' için bilgisayar komutu'),h('p',null,'Telefonda USB hata ayıklamayı aç, bilgisayara bağla ve komutu çalıştır. '+(no?'Android 17 bilgisayardan kaldırmaya izin vermiyor, bu komut uygulamayı kapatır.':'Uygulama yalnızca senin kullanıcından kalkar.')+' Ne işe yaradığını bilmediğin bir uygulamada kullanma.'),line(no?'Kapat':'Kaldır',off),line(no?'Yeniden aç':'Geri getir',on))}
function cacheSheet(){const v=sheet(h('h2',null,'Önbelleği temizle'),h('p',null,'Android onay isteyecek ve bütün uygulamaların önbelleğini temizleyecek. Hesapların ve dosyaların kalır.'),!S.perm.files&&h('p.dim',null,'Bunun için dosya erişimi gerekir.'),h('div.acts',null,S.perm.files?btn('pri','brush-cleaning','Temizle',()=>{v.close();work(()=>call('clearCache')).then(()=>setTimeout(()=>work(load),4000))}):btn('pri','','Dosya erişimini aç',()=>{v.close();call('allowFiles')}),btn('','layout-grid','Uygulama uygulama bak',()=>{v.close();S.sort='cache';go('apps','all')})))}
// ---- kaldırma: her uygulama için sistemin onay penceresi açılır, sonra kalıntı klasörleri aranır
let queue=null;
async function remove(list){if(queue||!list.length)return;queue=list;const done=[],not=[];let freed=0;
  try{for(const a of list){const r=await call('uninstall',{pkg:a.pkg}).catch(e=>e.message);if(r==='gone'){done.push(a);freed+=size(a);S.marked.delete(a.pkg)}else{not.push([a,r]);if(r==='cancel'&&list.length>1&&a!==list[list.length-1]&&!await confirmSheet('Kaldırmaya devam edilsin mi?',`${a.title} kaldırılmadı. Sırada ${list.length-1-list.indexOf(a)} uygulama var.`,'Devam et'))break}}}
  finally{queue=null}
  await work(load);if(!done.length){const b=not.find(x=>x[1]!=='cancel');if(b)sheet(h('h2',null,b[0].title+' kaldırılamadı'),h('p',null,b[1]==='fail'?'Android kaldırmaya izin vermedi. Cihaz yöneticisi olabilir ya da iş yerin tarafından yönetiliyordur.':b[1]),h('div.acts',null,btn('pri','shield-off','Cihaz yöneticilerine bak',()=>call('admin'))));return}
  let L=[];if(S.perm.files)for(const a of done){const r=await call('leftovers',{pkg:a.pkg,label:a.title}).catch(()=>[]);L.push(...r.map(x=>({...x,label:a.title})))}
  S.left=null;const v=sheet(h('div.sh',null,ic('circle-check'),h('div',null,h('h2',null,done.length>1?`${done.length} uygulama kaldırıldı`:done[0].title+' kaldırıldı'),h('p.dim',null,`Yaklaşık ${bytes(freed)} açıldı`))),
   L.length>0?[h('p',null,'Geride şu klasörler kaldı. İşaretsiz gelenlerde fotoğraf veya yedek olabilir.'),picks(L,()=>b.disabled=!L.some(x=>x.on))]:h('p.dim',null,S.perm.files?'Geride klasör kalmamış.':'Kalan klasörleri de arayabilmem için Kalıntılar sayfasından dosya erişimini aç.'),
   h('div.acts',null));const b=btn('pri','archive-restore','Seçilenleri karantinaya al',()=>{v.close();keep(L.filter(x=>x.on))},!L.some(x=>x.on));$('.acts',v).append(...(L.length?[b,btn('','','Bırak',()=>v.close())]:[btn('pri','','Tamam',()=>v.close())]))}
const picks=(L,f)=>h('div',null,L.map(x=>h('label.li',null,h('div',null,h('b',null,x.path.split('/').pop()),h('small',null,`${bytes(x.bytes)} · ${x.files} dosya · ${x.path.includes('/Android/media/')?'Medya klasörü':x.reason}`)),h('input.ck',{type:'checkbox',checked:x.on,onchange:e=>{x.on=e.target.checked;f?f():render()}}))));
const scan=()=>{S.left=null;render();return work(async()=>{S.left=await call('leftovers',{});S.kept=await call('kept');render()})};
const keep=l=>work(async()=>{let bad=[];for(const n of new Set(l.map(x=>x.label||'')))bad.push(...await call('quarantine',{paths:l.filter(x=>(x.label||'')===n).map(x=>x.path),label:n}));S.left=null;S.kept=await call('kept');render();toast(bad.length?bad[0]:`${l.length} klasör karantinada. Kalıntılar sayfasından geri alabilirsin.`);if(S.page==='left')scan()});
async function kact(c,k){if(c==='purge'&&!await confirmSheet('Kalıcı olarak silinsin mi?',`${k.label} klasöründeki ${bytes(k.bytes)} geri getirilemez.`,'Kalıcı sil',true))return;await work(async()=>{await call(c,{item:k.id});toast(c==='purge'?'Silindi.':'Eski yerine kondu.')});S.kept=await call('kept').catch(()=>S.kept);if(S.page==='left')scan()}
// ---- güncelleme
async function check(quiet){if(S.checking)return;S.checking=true;S.upErr='';if(S.page==='set')render();try{S.rels=await call('updates')}catch(e){if(!quiet)S.upErr='GitHub\'a ulaşılamadı. İnternetini kontrol edip yeniden dene.'}S.checking=false;render();const n=fresh();if(quiet&&n&&S.page!=='set')toast(`Riva ${n.version} çıktı. Ayarlar'dan güncelleyebilirsin.`)}
async function update(n){const bar=h('i',{style:{width:0}}),txt=h('p.dim',{role:'status'},'İndiriliyor'),v=sheet(h('h2',null,`Riva ${n.version} kuruluyor`),h('div.in',{style:{padding:0}},h('div.meter',{style:{margin:0}},bar)),txt);lock=true;onProgress=p=>{bar.style.width=p+'%';txt.textContent=p<100?'İndiriliyor, %'+p:'Doğrulanıyor'};
  const fail=t=>{lock=false;v.close();sheet(h('h2',null,'Güncellenemedi'),h('p',null,t),h('div.acts',null,btn('pri','globe','Siteyi aç',()=>call('site'))))};onFail=fail;
  try{const r=await call('update');lock=false;if(r==='izin'){v.close();toast('Riva için "bu kaynağa izin ver"i aç, sonra yeniden dene.')}else txt.textContent='Android onay isterse Güncelle\'ye bas. Bitince Riva kapanır, yeniden açabilirsin.'}catch(e){fail(e.message)}onProgress=null}
(async()=>{try{const a=await call('about');S.ver=a.version;S.sdk=a.sdk;S.sys=a.dark;const s=JSON.parse(await call('load')||'{}');if(['auto','light','dark'].includes(s.theme))S.theme=s.theme;if(typeof s.notify==='boolean')S.notify=s.notify}catch{}
  paint();await work(load);setTimeout(()=>S.notify&&check(true),2500);setInterval(()=>S.notify&&check(true),6*36e5)})();
