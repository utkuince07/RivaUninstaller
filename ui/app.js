'use strict';
const $=(s,r=document)=>r.querySelector(s);
// Bütün metinler textContent ile yazılır: program adları güvenilmez veridir.
function h(tag,props,...kids){const [t,...c]=tag.split('.');const e=document.createElement(t||'div');if(c.length)e.className=c.join(' ');
  for(const k in props||{}){const v=props[k];if(v==null||v===false)continue;if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='style')Object.assign(e.style,v);else if(k in e&&!k.startsWith('aria'))e[k]=v;else e.setAttribute(k,v===true?'':v)}
  e.append(...kids.flat(3).filter(x=>x!=null&&x!==false));return e}
function ic(n){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','i');s.setAttribute('aria-hidden','true');for(const k of['fill:none','stroke:currentColor','stroke-linecap:round','stroke-linejoin:round'])s.setAttribute(...k.split(':'));
  for(const [t,a] of ICONS[n]||[]){const p=document.createElementNS(s.namespaceURI,t);for(const k in a)p.setAttribute(k,a[k]);s.append(p)}return s}
// ---- köprü
const wv=window.chrome.webview,wait=new Map();let seq=0,sink=null,onProgress=null;
wv.addEventListener('message',e=>{const m=e.data;if(m.log)return m.log.forEach(addLog);if('progress'in m)return onProgress&&onProgress(m.progress);const p=wait.get(m.id);wait.delete(m.id);if(p)m.ok?p[0](m.data):p[1](new Error(m.error))});
const call=(cmd,args)=>new Promise((a,b)=>{const id=++seq;wait.set(id,[a,b]);wv.postMessage({id,cmd,args:args||{}})});
const eng=(fn,params)=>call('engine',{fn,params:params||{},test:S.test});
function addLog(l){if(!sink)return;const t=l.replace(/^\S+\s+/,''),m=t.match(/^\[(.+?)\]\s*(.*)$/),k=!m?(t.startsWith('===')?'hd':''):{TAMAM:'ok',HATA:'er',KORUMA:'pr','UYARI':'pr'}[m[1]]||'';
  if(k==='er')sink.errors=(sink.errors||0)+1;const pre=m&&k!=='ok'?({HATA:'Hata: ',KORUMA:'Korundu: ',UYARI:'Uyarı: ',DENEME:'Deneme: '}[m[1]]||''):'';
  sink.append(h('div'+(k?'.'+k:''),null,h('i'),h('span',null,m?pre+m[2]:t.replace(/^=+\s*|\s*=+$/g,''))));sink.lastChild.scrollIntoView({block:'nearest'})}
const newLog=()=>sink=h('div.log',{role:'log'});
// ---- durum
const S={page:'home',programs:[],loaded:false,sel:null,marked:new Set(),q:'',filter:'all',sort:'title',test:false,dark:matchMedia('(prefers-color-scheme: dark)').matches,quarantine:true,level:2,catalog:null,auto:null,junk:null,quar:null,disk:null,inspected:false,notify:true,ver:'',rels:null,upErr:'',checking:false};
let busy=0;
async function work(f){busy++;$('.bar').classList.add('on');try{return await f()}catch(e){toast('Hata: '+e.message)}finally{if(!--busy)$('.bar').classList.remove('on')}}
const save=()=>call('save',{text:JSON.stringify({dark:S.dark,quarantine:S.quarantine,level:S.level,notify:S.notify})}).catch(()=>{});
const bytes=b=>b>=2**30?(b/2**30).toFixed(1).replace('.',',')+' GB':b>=2**20?Math.round(b/2**20)+' MB':Math.max(b?1:0,Math.round(b/1024))+' KB';
const days=p=>p.last?Math.max(0,Math.floor((Date.now()-new Date(p.last))/864e5)):null;
const ago=p=>{const d=days(p);return d==null?'Bilinmiyor':d<1?'Bugün':d<30?d+' gün önce':d<365?Math.floor(d/30)+' ay önce':Math.floor(d/365)+' yıl önce'};
const date=s=>/^\d{8}$/.test(s)?`${s.slice(6)}.${s.slice(4,6)}.${s.slice(0,4)}`:'';
const low=s=>(s||'').toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const app=(p,extra)=>p.img?h('div.ic.has',null,h('img',{src:p.img,alt:''})):h('div.ic',null,(p.title||'?').trim()[0].toLocaleUpperCase('tr'));
const isStore=p=>p.Kind==='Mağaza';
// ---- veri
async function loadPrograms(){const r=await eng('Get-Programs');S.programs=r.map((p,i)=>({...p,id:i,title:p.Title||p.Name,bytes:p.SizeKB*1024,last:''}));S.loaded=true;S.inspected=false;S.sel=null;S.marked.clear();render();
  const list=S.programs,spec=p=>isStore(p)?(p.Location?'appx:'+p.Location:''):p.Icon;
  const icons=await call('icons',{specs:list.map(spec).filter(Boolean)});if(list!==S.programs)return;list.forEach(p=>p.img=icons[spec(p)]||'');render();
  const info=await call('inspect',{items:list.filter(p=>p.Location).map(p=>({id:p.id,path:p.Location}))});if(list!==S.programs)return;
  list.forEach(p=>{const x=info[p.id];if(x){if(x.bytes)p.bytes=x.bytes;p.last=x.last}});S.inspected=true;render()}
const loadDisk=async()=>{S.disk=await call('disk')},loadAuto=async()=>{S.auto=await eng('Get-Autoruns')},loadJunk=async()=>{S.junk=await eng('Find-Junk');S.junk.forEach(j=>j.on=j.Selected&&j.Count>0)},loadQuar=async()=>{S.quar=await eng('Get-Quarantine')},
loadCatalog=async()=>{const ids=new Set(await eng('Test-CatalogInstalled'));S.catalog=(await eng('Get-Catalog')).filter(c=>ids.has(c.Id))};
const soft=f=>f().then(render).catch(e=>toast('Hata: '+e.message));
async function refreshAll(){S.catalog=null;await work(async()=>{await loadPrograms();for(const f of[loadDisk,loadAuto,loadQuar])await soft(f)})}
// ---- filtreler
const FIL={all:['Tümü',()=>true],big:['1 GB üstü',p=>p.bytes>=2**30],old:['3 aydır açılmayan',p=>days(p)>90],fresh:['Yeni kurulan',p=>/^\d{8}$/.test(p.Date)&&Date.now()-new Date(p.Date.replace(/(....)(..)(..)/,'$1-$2-$3'))<30*864e5],broken:['Kaldırıcısı bozuk',p=>p.Broken],store:['Mağaza',isStore]};
const SORT={title:['Ada göre',(a,b)=>a.title.localeCompare(b.title,'tr')],size:['Boyuta göre',(a,b)=>b.bytes-a.bytes],last:['Son kullanıma göre',(a,b)=>(a.last?+new Date(a.last):Infinity)-(b.last?+new Date(b.last):Infinity)],date:['Kurulum tarihine göre',(a,b)=>b.Date.localeCompare(a.Date)]};
const shown=()=>{const q=low(S.q);return S.programs.filter(p=>FIL[S.filter][1](p)&&(!q||low(p.title+' '+p.Publisher).includes(q))).sort(SORT[S.sort][1])};
const total=l=>l.reduce((a,p)=>a+p.bytes,0);
// ---- sayfalar
const PAGES={home:['Genel bakış','layout-dashboard'],programs:['Programlar','layers'],windows:['Microsoft uygulamaları','package-x'],force:['Zorla kaldır','crosshair'],startup:['Başlangıç','rocket'],junk:['Temizlik','brush-cleaning'],quar:['Karantina','archive-restore'],update:['Güncelleme','circle-arrow-up']};
const go=(p,f)=>{const o=$('.toast');if(o)o.remove();S.page=p;if(f){S.filter=f;S.q=''}render();const load={windows:()=>S.catalog||loadCatalog(),startup:()=>S.auto||loadAuto(),junk:()=>S.junk||loadJunk(),quar:loadQuar,update:()=>S.rels||checkUpdates()}[p];if(load)work(async()=>{await load();render()})};
const head=(t,s,...r)=>h('div.head',null,h('div',null,h('h1',null,t),s&&h('p',null,s)),...r);
const empty=(i,t,...k)=>h('div.empty',null,ic(i),h('div',null,t),...k);
const btn=(c,i,t,f,dis)=>h('button.btn'+(c?'.'+c:''),{onclick:f,disabled:dis},i&&ic(i),t);
const sw=(t,on,f,label)=>h('label.sw',null,h('input',{type:'checkbox',role:'switch',checked:on,onchange:f,'aria-label':label||t}),label?null:h('span',null,t));

function render(){const m=$('#view'),keep=[...m.querySelectorAll('[data-keep]')].map(e=>[e.dataset.keep,e.scrollTop]),same=m.dataset.page===S.page,f=document.activeElement,fk=f&&f.dataset&&f.dataset.f,pos=fk&&f.selectionStart;
  const el=VIEW[S.page]();if(same)el.style.animation='none';m.replaceChildren(el);m.dataset.page=S.page;
  if(same){keep.forEach(([k,t])=>{const e=m.querySelector(`[data-keep="${k}"]`);if(e)e.scrollTop=t});if(fk){const e=m.querySelector(`[data-f="${CSS.escape(fk)}"]`);if(e){e.focus({preventScroll:true});if(pos!=null&&e.setSelectionRange)e.setSelectionRange(pos,pos)}}}
  const n={programs:S.loaded?S.programs.length:'',startup:S.auto?S.auto.filter(a=>a.Enabled).length:'',quar:S.quar&&S.quar.length||'',update:fresh()?'Yeni':''};
  $('#nav').replaceChildren(...Object.keys(PAGES).map(k=>h('button.nav',{onclick:()=>go(k),'aria-current':S.page===k?'page':null},ic(PAGES[k][1]),h('span',null,k==='windows'?'Microsoft':PAGES[k][0]),h('span.cnt',null,String(n[k]??'')))));
  const nw=fresh();$('#up').replaceChildren(...(nw&&S.page!=='update'?[h('button.upb',{onclick:()=>go('update')},ic('circle-arrow-up'),h('span',null,h('b',null,`Riva ${nw.version} hazır`),h('small',null,'Yenilikleri gör ve güncelle')))]:[]));$('.test').hidden=!S.test;if(S.page==='home')drawMap()}

const STEP=[['s0','Bilinmiyor'],['s1','Son 1 ay'],['s2','1–3 ay'],['s3','3–6 ay'],['s4','6 aydan uzun']];
const stale=p=>{const d=days(p);return d==null?0:d<30?1:d<90?2:d<180?3:4};
const VIEW={
home(){const P=S.programs,old=P.filter(FIL.old[1]),br=P.filter(FIL.broken[1]),d=S.disk;
  const tip=(i,t,s,f)=>h('button.tip.card',{onclick:f},ic(i),h('span',null,h('b',null,t),h('small',null,s)),ic('chevron-right'));
  const jb=S.junk?S.junk.reduce((a,j)=>a+j.Bytes,0):0;
  return h('section.page',null,head(S.loaded?`${P.length} program, ${bytes(total(P))}`:'Bilgisayarın taranıyor',S.loaded?(S.inspected?'Kutu ne kadar büyükse program o kadar yer kaplıyor. Renk açıldıkça daha uzun süredir açılmamış demek.':'Boyutlar ve son kullanım tarihleri ölçülüyor.').replace('Renk açıldıkça',S.dark?'Renk açıldıkça':'Renk koyulaştıkça'):'Kurulu programlar okunuyor, birkaç saniye sürer.'),
  h('div.over',null,h('div.card.map',null,h('div.maph',null,h('h2',null,'Disk haritası'),h('div.leg',{'aria-label':'Son kullanım'},STEP.slice(1).concat([STEP[0]]).map(([c,t])=>h('span',null,h('i',{style:{background:`var(--${c})`}}),t)))),h('div.tree',{id:'tree'})),
  h('div.side',{'data-keep':'side'},d&&h('div.card.disk',null,h('div.dim',null,d.name+' sürücüsünde boş'),h('div.big',null,bytes(d.free)),h('div.meter',{role:'img','aria-label':'Dolu: yüzde '+Math.round(100-d.free/d.total*100)},h('i',{style:{width:100-d.free/d.total*100+'%'}})),h('div.dim',{style:{marginTop:'9px',fontSize:'13px'}},`${bytes(d.total)} toplam, %${Math.round(100-d.free/d.total*100)} dolu`)),
    old.length>0&&tip('hourglass',`${old.length} program 3 aydır açılmamış`,`Kaldırırsan yaklaşık ${bytes(total(old))} açılır`,()=>go('programs','old')),
    br.length>0&&tip('unplug',`${br.length} programın kaldırıcısı bozuk`,'Zorla kaldırabilirsin',()=>go('programs','broken')),
    S.auto&&tip('rocket',`${S.auto.filter(a=>a.Enabled).length} program açılışta başlıyor`,'Gereksizleri kapat',()=>go('startup')),
    S.junk&&jb>2**20&&tip('brush-cleaning',`${bytes(jb)} gereksiz dosya`,'Geçici dosyalar ve çökme kayıtları',()=>go('junk')),
    S.quar&&S.quar.length>0&&tip('archive-restore',`Karantinada ${bytes(S.quar.reduce((a,q)=>a+q.Bytes,0))}`,'Geri yükle ya da kalıcı sil',()=>go('quar')))))},
programs(){const l=shown(),max=Math.max(1,...S.programs.map(p=>p.bytes)),one=S.sel;
  const row=p=>h('div.row',{tabIndex:0,role:'option','aria-selected':String(one===p),'data-f':'r'+p.id,onclick:()=>{S.sel=p;render()},ondblclick:()=>wizard([p]),onkeydown:e=>{if(e.target!==e.currentTarget)return;if(e.key==='Enter'){S.sel=p;render()}if(e.key==='Delete')wizard([p]);const n=e.key==='ArrowDown'?e.currentTarget.nextSibling:e.key==='ArrowUp'?e.currentTarget.previousSibling:null;if(n){e.preventDefault();n.focus()}}},
    h('input.ck',{type:'checkbox',checked:S.marked.has(p.id),'aria-label':p.title+' seç',onclick:e=>e.stopPropagation(),ondblclick:e=>e.stopPropagation(),onchange:e=>{e.target.checked?S.marked.add(p.id):S.marked.delete(p.id);render()}}),app(p),
    h('div',{style:{minWidth:0}},h('b',null,p.title,p.Broken&&h('span.tag',null,'Bozuk')),h('small.el',null,p.Publisher||'Yayımcı bilinmiyor')),
    h('div.sz.num',null,p.bytes?bytes(p.bytes):h('span.dim',null,'–'),p.bytes/max>.03&&h('i',{style:{width:p.bytes/max*100+'%'}})),h('div.dim.num',{style:{fontSize:'13px'}},p.last?ago(p):''));
  return h('section.page',null,head('Programlar',null,btn('','refresh-cw','Yenile',refreshAll,busy>0)),
   h('div.tools',null,h('div.search',null,ic('search'),h('input.inp',{id:'q','data-f':'q',type:'text',value:S.q,placeholder:'Ad veya yayımcı ara','aria-label':'Program ara',oninput:e=>{S.q=e.target.value;render()}})),
    h('select.inp',{'aria-label':'Sırala',onchange:e=>{S.sort=e.target.value;render()}},Object.keys(SORT).map(k=>h('option',{value:k,selected:S.sort===k},SORT[k][0])))),
   h('div.chips',null,Object.keys(FIL).map(k=>h('button.chip',{'aria-pressed':String(S.filter===k),onclick:()=>{S.filter=k;render()}},FIL[k][0]))),
   h('div.split',null,h('div.card.list',{'data-keep':'list',role:'listbox','aria-label':'Programlar'},l.length?l.map(row):empty('search-x',S.loaded?'Bu filtreye uyan program yok.':'Programlar okunuyor')),
    h('div.card.det',null,one?[h('div',{style:{display:'grid',gap:'14px'}},app(one),h('h2',null,one.title)),one.Broken&&h('p',null,'Bu programın kendi kaldırıcısı bulunamadı. Zorla kaldırmayı kullan.'),
      h('dl',null,[['Yayımcı',one.Publisher],['Boyut',one.bytes?bytes(one.bytes):''],['Son kullanım (tahmini)',ago(one)],['Kurulum',date(one.Date)],['Sürüm',one.Version],['Konum',one.Location]].filter(x=>x[1]).map(([a,b])=>h('div',null,h('dt',null,a),h('dd.num',null,b)))),
      h('div.acts',null,one.Broken?null:btn('pri','trash-2','Kaldır',()=>wizard([one])),!isStore(one)&&btn(one.Broken?'pri':'','crosshair','Zorla kaldır',()=>wizard([one],true)),one.Location&&btn('','folder-open','Klasörünü aç',async()=>{if(!await call('open',{path:one.Location}))toast('Klasör artık yok.')}))]
     :empty('mouse-pointer-click','Ayrıntılarını görmek için bir program seç.'))),
   S.marked.size>0&&h('div.bulk',null,h('span.num',null,`${S.marked.size} seçili, ${bytes(total(S.programs.filter(p=>S.marked.has(p.id))))}`),h('button.lnk',{onclick:()=>{S.marked.clear();render()}},'Seçimi bırak'),btn('pri','trash-2','Sırayla kaldır',()=>wizard(S.programs.filter(p=>S.marked.has(p.id))))))},
windows(){const c=S.catalog,n=c?c.filter(x=>x.on).length:0,I={Edge:'globe',Copilot:'sparkles',Recall:'history',OneDrive:'cloud',Teams:'users',Outlook:'mail',Mail:'mail',Xbox:'gamepad-2',Clipchamp:'clapperboard',Widgets:'panels-top-left',Bing:'newspaper',Phone:'smartphone',Solitaire:'spade',Media:'play'};
  return h('section.page',null,head('Microsoft uygulamaları','Windows ile gelenlerden kurulu olanlar. Normal yolla silinmeyenler zorlanır. WebView2 ve Microsoft Store korunur; Riva da WebView2 kullanır.'),
   h('div.scroll',{'data-keep':'c',style:{flex:1}},!c?empty('package-search','Uygulamalar aranıyor'):!c.length?empty('circle-check','Kaldırılabilecek Microsoft uygulaması kalmamış.'):h('div.grid',null,c.map(x=>h('label.pick.card',null,h('div.ic',null,ic(I[x.Id]||'app-window')),h('div',null,h('b',null,x.Name),x.Desc&&h('small',null,x.Desc)),h('input.ck',{type:'checkbox',checked:!!x.on,'data-f':'c'+x.Id,onchange:e=>{x.on=e.target.checked;render()}}))))),
   h('div.act',null,sw('Geri gelmesini engelle',S.block!==false,e=>S.block=e.target.checked),sw('Önce geri yükleme noktası oluştur',S.rp!==false,e=>S.rp=e.target.checked),h('div.sp'),btn('','undo-2','Engelleri geri al',undoBlocks),btn('red','trash-2',n?`${n} uygulamayı kaldır`:'Kaldır',removeCatalog,!n)))},
force(){const F=S.force=S.force||{name:'',folder:''};
  return h('section.page.scroll',null,head('Zorla kaldır','Listede görünmeyen, silinmeyen ya da kaldırıcısı bozulmuş programlar için. Bulunanları silmeden önce görürsün.'),
   h('div.two',null,h('div.card',null,h('h2',null,'Pencereden yakala'),h('p.dim',null,'Nişanı fareyle tut, kaldırmak istediğin programın penceresine sürükle ve bırak.'),
     h('div.aim',{role:'img','aria-label':'Nişan',onpointerdown:e=>{e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.classList.add('on')},onpointerup:e=>{e.currentTarget.classList.remove('on');hunt()}},ic('crosshair')),
     S.hunt&&h('div',{style:{display:'grid',gap:'12px'}},h('div',null,h('b',null,S.hunt.t),h('div.dim',{style:{overflowWrap:'anywhere'}},S.hunt.s)),S.hunt.p&&btn('pri','trash-2','Bu programı kaldır',()=>wizard([S.hunt.p])))),
    h('div.card',null,h('h2',null,'Kendin yaz'),h('label.f',null,'Program adı',h('input.inp',{'data-f':'fn',value:F.name,oninput:e=>F.name=e.target.value})),h('label.f',null,'Program klasörü (biliyorsan)',h('input.inp',{'data-f':'ff',value:F.folder,oninput:e=>F.folder=e.target.value})),
     h('div',{style:{display:'flex',gap:'8px'}},btn('pri','scan-search','Kalıntıları ara',forceCustom),btn('','folder-open','Klasör seç',async()=>{const p=await call('browse');if(p){F.folder=p;render()}})))))},
startup(){const a=S.auto;return h('section.page',null,head('Başlangıç','Windows açılırken çalışan programlar. Kapattığın program silinmez, yalnızca kendiliğinden başlamaz.'),
   h('div.card.list',{'data-keep':'a',style:{flex:1}},!a?empty('rocket','Okunuyor'):!a.length?empty('circle-check','Açılışta başlayan program yok.'):a.map((x,i)=>h('div.lrow',null,h('div.ic',null,x.Name[0].toLocaleUpperCase('tr')),h('div',null,h('b.el',null,x.Name),h('small.el',{title:x.Command},x.Source+' · '+x.Command)),sw('',x.Enabled,e=>toggleAuto(x,e.target.checked),x.Name+' açılışta başlasın')))))},
junk(){const j=S.junk,n=j?j.filter(x=>x.on).reduce((a,x)=>a+x.Bytes,0):0;return h('section.page',null,head('Temizlik','Belgelerine, indirdiklerine ve tarayıcı verilerine dokunulmaz.',btn('','refresh-cw','Yeniden tara',()=>work(async()=>{await loadJunk();render()}))),
   h('div.scroll',{style:{flex:1}},!j?empty('brush-cleaning','Taranıyor'):h('div.grid',null,j.map(x=>h('label.pick.card',null,h('div',null,h('div.big.num',{style:{fontSize:'28px',marginBottom:'8px'}},bytes(x.Bytes)),h('b',null,x.Name),h('small',null,`${x.Count} dosya. ${x.Desc}`)),h('input.ck',{type:'checkbox',checked:x.on,disabled:!x.Count,onchange:e=>{x.on=e.target.checked;render()}}))))),
   h('div.act',null,h('div.sp'),btn('pri','brush-cleaning',n?bytes(n)+' temizle':'Temizle',cleanJunk,!n)))},
quar(){const q=S.quar,g=new Map();(q||[]).forEach(x=>{const k=x.Program||'Diğer';g.has(k)||g.set(k,[]);g.get(k).push(x)});
  return h('section.page',null,head('Karantina','Kaldırdığın programların kalıntıları burada saklanır. Bir şey bozulursa tek tıkla geri yükle, sorun yoksa sil ve yer aç.',btn('','history','Windows geri yükleme',()=>call('restoreUi'))),
   h('div.card.list',{'data-keep':'q',style:{flex:1}},!q?empty('archive-restore','Okunuyor'):!q.length?empty('archive-restore','Karantina boş.'):[...g].map(([k,l])=>{const ids=l.map(x=>x.Id),by=l.reduce((a,x)=>a+x.Bytes,0),d=l.map(x=>x.Date).sort().pop();
     return h('div.lrow',null,h('div.ic',null,k[0].toLocaleUpperCase('tr')),h('div',null,h('b.el',null,k),h('small.el',{title:l.map(x=>x.Original).join('\n')},`${l.length} öğe · ${bytes(by)} · ${new Date(d).toLocaleDateString('tr')}`)),btn('','undo-2','Geri yükle',()=>quarAct('Restore-Quarantine',ids,k)),btn('','trash-2','Kalıcı sil',()=>quarAct('Clear-Quarantine',ids,k)))})))},
update(){const n=fresh(),R=S.rels,news=R?R.filter(r=>r.newer):[],list=n?news:R||[];
  const state=S.checking?['refresh-cw','Denetleniyor','GitHub\'daki sürümlere bakılıyor.']:n?['circle-arrow-up',`Riva ${n.version} hazır`,`Kurulu sürüm ${S.ver}. İndirme ${bytes(n.size)}. Ayarların ve karantinan aynen kalır.`]:S.upErr?['triangle-alert','Denetlenemedi',S.upErr]:R?['circle-check','En yeni sürümü kullanıyorsun',`Kurulu sürüm ${S.ver}.`]:['circle-arrow-up',`Riva ${S.ver}`,'Yeni sürüm var mı diye henüz bakılmadı.'];
  return h('section.page',null,head('Güncelleme','Yeni sürüm GitHub\'dan indirilir, doğrulanır ve eskisinin yerine konur. Sen istemeden hiçbir şey inmez.'),
   h('div.card.upd'+(n?'.new':''),null,h('div.upi'+(S.checking?'.spin':''),null,ic(state[0])),h('div',{role:'status'},h('h2',null,state[1]),h('p.dim',null,state[2])),n&&!S.checking?btn('pri','download','Şimdi güncelle',()=>installUpdate(n)):btn('','refresh-cw','Denetle',()=>checkUpdates(),S.checking)),
   h('div.card.list.rels',{'data-keep':'u',style:{flex:1}},list.length?list.map(r=>h('article.rel',null,h('div',null,h('b.num',null,r.version),r.date&&h('small.dim.num',null,r.date.split('-').reverse().join('.')),r.version===S.ver&&h('span.tag.ok',null,'Kurulu')),r.notes.length?h('ul',null,r.notes.map(t=>h('li',null,t))):h('p.dim',null,'Bu sürüm için not yazılmamış.'))):empty('scroll-text',S.checking?'Sürüm notları okunuyor':'Sürüm notları denetlemeden sonra burada görünür.')),
   h('div.act',null,sw('Yeni sürüm çıkınca haber ver',S.notify,e=>{S.notify=e.target.checked;save();if(S.notify)checkUpdates(true)}),h('span.dim',null,'Açılışta ve 6 saatte bir bakılır.')))}};
// ---- disk haritası (kareye yakın yerleşim)
function squarify(items,x,y,w,ht,out){const sum=items.reduce((a,i)=>a+i.v,0);if(!items.length||sum<=0)return;const k=w*ht/sum;let i=0;
  while(i<items.length){const side=Math.min(w,ht);let row=[],area=0,worst=Infinity;while(i+row.length<items.length){const v=items[i+row.length].v*k,a=area+v,vals=row.concat(v),q=Math.max(...vals.map(z=>Math.max(side*side*z/(a*a),a*a/(side*side*z))));if(q>worst)break;row=vals;area=a;worst=q}
    const t=area/side;let o=0;row.forEach((v,n)=>{const len=v/t;out.push(w>=ht?[items[i+n],x,y+o,t,len]:[items[i+n],x+o,y,len,t]);o+=len});if(w>=ht){x+=t;w-=t}else{y+=t;ht-=t}i+=row.length}}
function drawMap(){const t=$('#tree');if(!t)return;hideTip();const P=S.programs.filter(p=>p.bytes>0).sort(SORT.size[1]);if(!P.length)return t.replaceChildren(empty('hard-drive',S.loaded?'Boyut bilgisi yok':'Taranıyor'));
  const top=P.slice(0,36).map(p=>({v:p.bytes,p})),rest=total(P.slice(36)),r=[];if(rest)top.push({v:rest,n:P.length-36});const W=t.clientWidth,H=t.clientHeight;squarify(top.sort((a,b)=>b.v-a.v),0,0,W,H,r);
  t.replaceChildren(...r.map(([it,x,y,w,ht])=>{const s=it.p?stale(it.p):0,name=it.p?it.p.title:`Diğer ${it.n} program`,show=t=>showTip(t,name,bytes(it.v)+(it.p?' · Son kullanım: '+ago(it.p).toLocaleLowerCase('tr'):''));
    return h('button.tile',{'aria-label':name+', '+bytes(it.v),style:{left:x+'px',top:y+'px',width:Math.max(1,w-2)+'px',height:Math.max(1,ht-2)+'px',background:`var(--s${s})`,color:`var(--t${s})`,...(w<74||ht<40?{padding:0}:{})},onmousemove:show,onmouseleave:hideTip,onfocus:e=>show(e),onblur:hideTip,onclick:()=>{hideTip();S.filter='all';S.q='';S.sort='size';S.sel=it.p||null;S.page='programs';render();const e=$('.row[aria-selected=true]');if(e)e.scrollIntoView({block:'center'})}},w>=74&&ht>=40&&[h('span',null,name),ht>=54&&h('small.num',null,bytes(it.v))])}))}
let tipEl;function showTip(e,a,b){hideTip();const r=e.currentTarget.getBoundingClientRect(),x=e.clientX??r.left+r.width/2,y=e.clientY??r.top;tipEl=h('div.tt',null,h('b',null,a),b);document.body.append(tipEl);const q=tipEl.getBoundingClientRect();tipEl.style.left=Math.min(innerWidth-q.width-8,x+14)+'px';tipEl.style.top=Math.max(8,Math.min(innerHeight-q.height-8,y+16))+'px'}
function hideTip(){if(tipEl)tipEl.remove();tipEl=null}
new ResizeObserver(()=>S.page==='home'&&drawMap()).observe(document.body);
// ---- pencereler
function modal(cls,...kids){const back=document.activeElement,d=h('div.dlg'+cls,{role:'dialog','aria-modal':'true',tabIndex:-1},...kids),v=h('div.veil',null,d);document.body.append(v);for(const s of['aside','main'])$(s).inert=true;d.focus();
  return{d,v,close(){v.remove();if(!$('.veil'))for(const s of['aside','main'])$(s).inert=false;if(back&&back.isConnected)back.focus()}}}
function ask(t,body,yes,red){return new Promise(r=>{const end=x=>{m.close();r(x)},no=btn('','', 'Vazgeç',()=>end(false)),m=modal('.sm',h('div.dh',null,h('div',null,h('h2',null,t))),h('div.db',{style:{whiteSpace:'pre-line'}},body),h('div.df',null,no,btn(red?'red':'pri','',yes,()=>end(true))));m.v.onEsc=()=>end(false);no.focus()})}
function toast(t){const o=$('.toast');if(o)o.remove();const e=h('div.toast',{role:'status'},t);document.body.append(e);setTimeout(()=>e.remove(),5200)}
/** Kendi adımları olan işlem penceresi (günlük + sonuç). */
async function runDialog(title,sub,f){const log=newLog(),st=h('div'),close=btn('pri','','Kapat',()=>end()),m=modal('',h('div.dh',null,h('div',null,h('h2',null,title),h('p.dim',null,sub))),h('div.db',null,st,log),h('div.df',null,close));close.disabled=true;let end;const p=new Promise(r=>end=()=>{m.close();r()});
  busy++;$('.bar').classList.add('on');try{await f()}catch(e){addLog('- [HATA] '+e.message)}busy--;if(!busy)$('.bar').classList.remove('on');result(st,log);sink=null;close.disabled=false;close.focus();m.v.onEsc=end;await p}
function result(st,log,text){const bad=log.errors>0||/Korundu|DURDURULDU/.test(log.textContent);st.replaceChildren(h('div.done'+(bad?'.bad':''),null,ic(bad?'triangle-alert':'circle-check'),h('h2',null,S.test?'Deneme bitti, hiçbir şey değişmedi':text||(bad?'Bitti, ama bazı adımlar atlandı':'Tamamlandı'))))}

/** Kaldırma akışı: seçenekler > kaldırma > kalıntılar > sonuç. Birden çok program sırayla işlenir. */
async function wizard(list,force){if(!list.length||$('.veil'))return;let changed=false;
  for(let i=0;i<list.length;i++){const r=await wizardOne(list[i],!!force||(list.length===1&&false),i,list.length,changed);changed=changed||r.changed;if(r.stop)break}
  if(changed)await refreshAll()}
function wizardOne(p,force,i,n,had){return new Promise(res=>{
  const body=h('div.db'),foot=h('div.df'),steps=h('div.steps'),sub=h('p.dim'),store=isStore(p);let changed=false,running=false,found=[],rp=!had;
  const names=store?['Seçenekler','Kaldırma','Sonuç']:force?['Seçenekler','Kalıntılar','Sonuç']:['Seçenekler','Kaldırma','Kalıntılar','Sonuç'];
  const m=modal('',h('div.dh',null,app(p),h('div',null,h('h2.el',null,p.title),sub)),steps,body,foot);
  const end=stop=>{sink=null;m.close();res({changed,stop})};m.v.onEsc=()=>{if(!running)end(true)};
  const step=(name,s)=>{sub.textContent=(n>1?`${i+1}/${n} · `:'')+s;const at=names.indexOf(name);steps.replaceChildren(...names.map((x,k)=>h('div'+(k<=at?'.on':''),{'aria-current':k===at?'step':null},x)))};
  const run=async(name,s,f)=>{running=true;step(name,s);foot.replaceChildren(h('span.dim.l',null,'Pencereyi kapatma'));if(!body.contains(sink))body.replaceChildren(newLog());busy++;$('.bar').classList.add('on');try{return await f()}catch(e){addLog('- [HATA] '+e.message);finish();return undefined}finally{running=false;if(!--busy)$('.bar').classList.remove('on')}};
  const finish=t=>{const log=body.querySelector('.log')||newLog(),st=h('div');body.replaceChildren(st,log);result(st,log,t);step('Sonuç',S.quarantine&&!store?'Kalıntıları Karantina sayfasından geri alabilirsin.':'');foot.replaceChildren(btn('pri','',i<n-1?'Sıradakine geç':'Kapat',()=>end(false)));foot.lastChild.focus()};
  const prog=()=>({Name:p.Name,Publisher:p.Publisher,Kind:p.Kind,Folder:p.Folder,Uninstall:p.Uninstall,Quiet:p.Quiet,Key:p.Key,KeyName:p.KeyName});
  const NOPOINT='Geri yükleme noktası oluşturulamadı, hiçbir şey silinmedi';
  const scan=async()=>{const r=await run('Kalıntılar','Kalıntılar aranıyor',()=>eng('Find-Leftovers',{Program:prog(),Level:S.level}));if(!r)return;found=r.map(x=>({...x,on:x.Selected}));if(!found.length)return finish(force?'Bu programa ait bir şey bulunamadı':'Temiz, kalıntı kalmamış');pick()};
  const pick=()=>{step('Kalıntılar',`${found.length} kalıntı bulundu. İşaretsiz gelenler kişisel ayar veya veri içerebilir.`);const log=sink;const L={Kayıt:'Program kaydı',Anahtar:'Kayıt anahtarı'};
    const go=btn('red','trash-2','',async()=>{const items=found.filter(x=>x.on).map(x=>({Type:x.Type,Target:x.Target}));if(!S.quarantine&&!S.test&&!await ask('Kalıcı olarak silinsin mi?',`${items.length} öğe karantinaya alınmadan silinecek. Klasörler geri getirilemez.`,'Kalıcı sil',true))return;save();body.replaceChildren(log);sink=log;changed=!S.test;const ok=await run('Kalıntılar',S.quarantine?'Karantinaya alınıyor':'Siliniyor',async()=>{await eng('Remove-Leftovers',{Items:items,Quarantine:S.quarantine,ProgramName:p.title});return true});if(ok)finish()});
    const upd=()=>{const k=found.filter(x=>x.on).length;go.disabled=!k;go.lastChild.textContent=S.quarantine?`${k} öğeyi karantinaya al`:`${k} öğeyi kalıcı sil`;go.className='btn '+(S.quarantine?'pri':'red')};
    const draw=()=>{body.replaceChildren(h('div',null,found.map(x=>h('label.lo',null,h('input.ck',{type:'checkbox',checked:x.on,onchange:e=>{x.on=e.target.checked;upd()}}),h('b',null,L[x.Type]||x.Type),h('span',null,x.Target)))),h('div',{style:{marginTop:'16px'}},sw('Karantinaya al (sonra geri alabilirsin)',S.quarantine,e=>{S.quarantine=e.target.checked;upd()})));upd()};
    draw();const all=v=>{found.forEach(x=>x.on=v);draw()};foot.replaceChildren(h('div.l',null,btn('','','Tümünü seç',()=>all(true)),btn('','','Hiçbiri',()=>all(false))),btn('','','Silmeden bitir',()=>{body.replaceChildren(log);sink=log;finish(force?'Hiçbir şey silinmedi':'Kalıntılar bırakıldı')}),go);go.focus()};
  const begin=async()=>{save();changed=!S.test&&(!force||rp);
    if(force){if(rp){const ok=await run('Kalıntılar','Geri yükleme noktası oluşturuluyor',()=>eng('New-SafetyPoint'));if(!ok)return;if(!ok.includes(true))return finish(NOPOINT)}return scan()}
    const ok=await run('Kaldırma',store?'Kaldırılıyor':'Programın kendi penceresi açılırsa oradaki adımları izle.',()=>eng('Invoke-ProgramUninstall',{Program:prog(),RestorePoint:rp}));if(!ok)return;if(!ok.includes(true))return finish(NOPOINT);if(store)return finish();
    if(!S.test){const still=await run('Kaldırma','Kontrol ediliyor',()=>eng('Test-StillInstalled',{Program:prog()}));if(!still)return;if(still.includes(true)){step('Kaldırma','Program hâlâ kurulu görünüyor.');body.prepend(h('div.done.bad',null,ic('triangle-alert'),h('p',null,'Kaldırıcının penceresi açıksa önce onu bitir. İptal ettiysen burada dur. Kaldırıcı bozuksa kalıntıları arayıp zorla silebilirsin.')));foot.replaceChildren(btn('','',n>1?'Bunu atla':'Dur',()=>end(n<2)),btn('pri','scan-search','Kalıntıları ara',scan));return}}
    return scan()};
  step('Seçenekler',force?'Kendi kaldırıcısı çalıştırılmadan aranıp silinir.':store?'Tüm kullanıcılardan kaldırılır.':'Önce kendi kaldırıcısı çalışır, sonra kalıntılar aranır.');
  const opt=(v,t,s)=>h('label.opt',null,h('input',{type:'radio',name:'lv',checked:S.level===v,onchange:()=>S.level=v}),h('span',null,h('b',null,t),h('small',null,s)));
  body.replaceChildren(...[!store&&h('div',{style:{marginBottom:'18px'}},opt(1,'Güvenli','Yalnızca kurulum klasörü ve ona bağlı kayıtlar.'),opt(2,'Dengeli (önerilen)','Ayrıca program adıyla eşleşen ayar klasörleri ve kayıt anahtarları.'),opt(3,'Derin','Daha çok yere bakar. Listeyi silmeden önce dikkatle incele.')),sw('Önce Windows geri yükleme noktası oluştur',rp,e=>rp=e.target.checked)].filter(Boolean));
  foot.replaceChildren(btn('','','Vazgeç',()=>end(true)),btn('pri',force?'scan-search':'trash-2',force?'Kalıntıları ara':'Kaldır',begin));foot.lastChild.focus()})}
// ---- güncelleme
const fresh=()=>S.rels&&S.rels[0]&&S.rels[0].newer?S.rels[0]:null;
/** quiet: kendiliğinden denetim; hata gösterilmez, bulunca bir kez haber verilir. */
async function checkUpdates(quiet){if(S.checking)return;S.checking=true;S.upErr='';if(S.page==='update')render();const had=fresh();
  try{S.rels=(await call('updates')).releases}catch(e){if(!quiet||S.page==='update')S.upErr=e.message}
  S.checking=false;const n=fresh();render();if(quiet&&n&&!had&&S.page!=='update')toast(`Riva ${n.version} çıktı. Sol menüden güncelleyebilirsin.`)}
async function installUpdate(n){if($('.veil'))return;const bar=h('i'),pct=h('span.num',null,'%0'),txt=h('p.dim',{role:'status'},'İndiriliyor. Bitince Riva kapanıp yeni sürümle açılır.'),foot=h('div.df'),m=modal('.sm',h('div.dh',null,h('div',null,h('h2',null,`Riva ${n.version} kuruluyor`))),h('div.db',null,h('div.prog',null,h('div.meter',null,bar),pct),txt),foot);
  onProgress=p=>{bar.style.width=p+'%';pct.textContent='%'+p;if(p>=100)txt.textContent='Doğrulanıyor ve yerine konuyor.'};
  try{await call('update');onProgress(100);txt.textContent='Yeni sürüm açılıyor.'}
  catch(e){const x=()=>m.close();m.v.onEsc=x;m.d.querySelector('h2').textContent='Güncellenemedi';m.d.querySelector('.db').replaceChildren(h('p',{role:'alert'},e.message),h('p.dim',{style:{marginTop:'8px'}},'Şu anki sürümün çalışmaya devam ediyor.'));foot.replaceChildren(btn('','','Kapat',x),btn('pri','globe','Siteden indir',()=>{call('site');x()}));foot.lastChild.focus()}
  onProgress=null}
// ---- işlemler
async function removeCatalog(){const s=S.catalog.filter(c=>c.on);let t='Tüm kullanıcılardan kaldırılacak:\n\n'+s.map(c=>'• '+c.Name).join('\n');
  if(s.some(c=>c.Id==='Edge')){const o=await work(()=>eng('Test-OtherBrowser'));if(!o)return;if(!o.includes(true))t+='\n\nBaşka tarayıcı bulunamadı. Önce Firefox veya Chrome kurmazsan internete giremezsin.'}
  if(!S.test&&!await ask(`${s.length} uygulama kaldırılsın mı?`,t,'Kaldır',true))return;
  await runDialog('Kaldırılıyor',s.map(c=>c.Name).join(', '),()=>eng('Invoke-CatalogRemoval',{Ids:s.map(c=>c.Id),Block:S.block!==false,RestorePoint:S.rp!==false}));if(!S.test){await refreshAll();go('windows')}}
async function undoBlocks(){if(!S.test&&!await ask('Engeller geri alınsın mı?','Windows bu uygulamaları yeniden kurabilir hale gelir. Silinen uygulamalar kendiliğinden geri yüklenmez.','Geri al'))return;await runDialog('Engeller geri alınıyor','',()=>eng('Undo-Blocks'))}
async function toggleAuto(x,on){await work(async()=>{const ok=(await eng('Set-Autorun',{Approved:x.Approved,Name:x.Name,Enabled:on})).includes(true);if(S.test)toast('Deneme modu açık, değişiklik yapılmadı.');else if(ok){x.Enabled=on;toast(x.Name+(on?' açılışta başlayacak.':' artık açılışta başlamayacak.'))}else toast('Değiştirilemedi. Ayrıntı günlük klasöründe.')});render()}
async function cleanJunk(){const s=S.junk.filter(x=>x.on);if(!S.test&&!await ask('Dosyalar silinsin mi?',s.map(x=>`• ${x.Name}: ${bytes(x.Bytes)}`).join('\n')+'\n\nBu dosyalar karantinaya alınmaz.','Temizle'))return;await runDialog('Temizleniyor','',()=>eng('Clear-Junk',{Ids:s.map(x=>x.Id)}));await work(async()=>{await loadJunk();await loadDisk();render()})}
async function quarAct(fn,ids,k){const del=fn==='Clear-Quarantine';if(!S.test&&!await ask(del?'Kalıcı olarak silinsin mi?':'Geri yüklensin mi?',del?`${k} kalıntıları tamamen silinecek ve geri getirilemeyecek.`:`${k} için saklanan ${ids.length} öğe eski yerine konacak.`,del?'Kalıcı sil':'Geri yükle',del))return;await runDialog(del?'Siliniyor':'Geri yükleniyor',k,()=>eng(fn,{Ids:ids}));await work(async()=>{await loadQuar();render()})}
async function hunt(){const e=await call('hunt').catch(()=>'?'),b=low(e);let r;
  if(!e)r={t:'Riva penceresine bıraktın',s:'Nişanı başka bir programın penceresine sürükle.'};else if(e==='?')r={t:'Bu pencere okunamadı',s:'Windows tarafından korunuyor olabilir.'};
  else if(/^[a-z]:\\windows\\/i.test(e))r={t:'Bu, Windows\'un bir parçası',s:'Mağaza uygulamasıysa Programlar sayfasından kaldırabilirsin.'};
  else{const p=S.programs.filter(x=>x.Location&&b.startsWith(low(x.Location)+'\\')).sort((a,c)=>c.Location.length-a.Location.length)[0];if(p)r={t:p.title,s:e,p};else{S.force={name:e.split('\\').pop().replace(/\.exe$/i,''),folder:e.slice(0,e.lastIndexOf('\\'))};r={t:'Kurulu programlar listesinde yok',s:'Adını ve klasörünü yandaki kutulara yazdım.'}}}
  S.hunt=r;render()}
async function forceCustom(){const n=S.force.name.trim(),f=S.force.folder.trim().replace(/^"|"$/g,'').replace(/\\+$/,'');if(n.length<3&&!f)return toast('Program adını (en az 3 harf) yaz ya da klasörünü seç.');if(f&&!await call('exists',{path:f}))return toast('Bu klasör bulunamadı.');
  const p=S.programs.find(x=>!isStore(x)&&(f?low(x.Folder)===low(f):low(x.title)===low(n)))||{Name:n||f.split('\\').pop(),title:n||f.split('\\').pop(),Publisher:'',Kind:'Masaüstü',Folder:f,Uninstall:'',Quiet:'',Key:'',KeyName:''};wizard([p],true)}
// ---- hızlı komut
function palette(){if($('.veil'))return;let at=0,res=[];const inp=h('input',{placeholder:'Program ara ya da ne yapmak istediğini yaz','aria-label':'Hızlı komut'}),box=h('div.pres',{role:'listbox'}),m=modal('',inp,box);m.v.classList.add('pal');m.v.onEsc=()=>m.close();m.v.addEventListener('mousedown',e=>e.target===m.v&&m.close());
  const acts=[...Object.keys(PAGES).map(k=>({t:PAGES[k][0],s:'Sayfa',i:PAGES[k][1],f:()=>go(k)})),{t:S.dark?'Açık temaya geç':'Koyu temaya geç',s:'Ayar',i:S.dark?'sun':'moon',f:()=>theme(!S.dark)},{t:'Deneme modunu '+(S.test?'kapat':'aç'),s:'Ayar',i:'flask-conical',f:()=>setTest(!S.test)},{t:'Programları yenile',s:'İşlem',i:'refresh-cw',f:refreshAll},{t:'Günlük klasörünü aç',s:'İşlem',i:'folder-open',f:()=>call('openData')}];
  const draw=()=>{const q=low(inp.value.trim()),P=S.programs.filter(p=>q&&low(p.title).includes(q)).sort((a,b)=>low(a.title).indexOf(q)-low(b.title).indexOf(q)).slice(0,7).map(p=>({t:p.title,s:'Kaldır',p,f:()=>wizard([p],p.Broken)}));res=[...P,...acts.filter(a=>low(a.t).includes(q))];at=Math.min(at,Math.max(0,res.length-1));box.replaceChildren(...(res.length?res.map((r,k)=>h('button.pi',{role:'option','aria-selected':String(k===at),tabIndex:-1,onclick:()=>{m.close();r.f()}},r.p?app(r.p):ic(r.i),h('span.el',null,r.t),h('span.dim',null,r.s))):[empty('search-x','Eşleşen bir şey yok.')]))};
  inp.addEventListener('input',()=>{at=0;draw()});inp.addEventListener('keydown',e=>{const d=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;if(d&&res.length){e.preventDefault();at=(at+d+res.length)%res.length;draw();box.children[at].scrollIntoView({block:'nearest'})}if(e.key==='Enter'&&res[at]){e.preventDefault();m.close();res[at].f()}});draw();inp.focus()}
addEventListener('keydown',e=>{if(e.key==='Escape'){const v=[...document.querySelectorAll('.veil')].pop();if(v&&v.onEsc)v.onEsc();else if(!v&&S.marked.size){S.marked.clear();render()}}if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();palette()}if(e.ctrlKey&&e.key.toLowerCase()==='f'&&!$('.veil')){e.preventDefault();S.page='programs';render();$('#q').select()}
  if(e.key==='Tab'){const v=[...document.querySelectorAll('.veil')].pop();if(!v)return;const f=[...v.querySelectorAll('button,input,select')].filter(x=>!x.disabled&&x.tabIndex>=0);if(!f.length)return e.preventDefault();const a=f[0],b=f[f.length-1];if(e.shiftKey&&(document.activeElement===a||!v.contains(document.activeElement))){e.preventDefault();b.focus()}else if(!e.shiftKey&&document.activeElement===b){e.preventDefault();a.focus()}}});
function theme(d,quiet){S.dark=d;document.documentElement.dataset.theme=d?'dark':'light';$('#dark').checked=d;call('theme',{dark:d}).catch(()=>{});if(!quiet)save();render()}
function setTest(v){S.test=v;$('#test').checked=v;render()}
(async()=>{$('#kb').prepend(ic('search'));$('#kb').onclick=palette;$('#dark').onchange=e=>theme(e.target.checked);$('#test').onchange=e=>setTest(e.target.checked);$('.test').prepend(ic('flask-conical'));
  try{const s=JSON.parse(await call('load')||'{}');if(typeof s.dark==='boolean')S.dark=s.dark;if(typeof s.quarantine==='boolean')S.quarantine=s.quarantine;if([1,2,3].includes(s.level))S.level=s.level;if(typeof s.notify==='boolean')S.notify=s.notify}catch{}
  try{const a=await call('about');S.ver=a.version;if(a.from&&a.from!==a.version)toast(`Riva ${a.version} sürümüne güncellendi.`)}catch{}
  const auto=()=>S.notify&&checkUpdates(true);setTimeout(auto,5000);setInterval(auto,6*36e5);
  theme(S.dark,true);await work(async()=>{await soft(loadDisk);await loadPrograms();for(const f of[loadAuto,loadQuar,loadJunk])await soft(f)})})();
