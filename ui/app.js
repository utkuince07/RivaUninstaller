'use strict';
const $=(s,r=document)=>r.querySelector(s);
// ---- dil: anahtar Türkçe metnin kendisidir, İngilizcesi en.json içinde. Motorun metinleri `say` ile çevrilir.
const EN=/*EN*/null,en=document.documentElement.lang==='en',LC=en?'en-GB':'tr';
function tr(s,...a){let k=typeof s==='string'?s:s.reduce((r,x,i)=>r+'{'+(i-1)+'}'+x);if(en)k=EN.ui[k]??k;return typeof s==='string'?k:k.replace(/\{(\d)(?:\|([^|]*)\|([^}]*))?\}/g,(_,i,one,many)=>one==null?a[i]:a[i]==1?one:many)}
const SAY=en?Object.entries(EN.motor).filter(([k])=>k.includes('{0}')).map(([k,v])=>[new RegExp('^'+k.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replace(/\{\d\}/g,'(.*)')+'$','s'),v]):[];
const say=s=>{if(!en||!s)return s;s=String(s);if(s in EN.motor)return EN.motor[s];const i=s.indexOf(' -> ');if(i>0)return say(s.slice(0,i))+' -> '+say(s.slice(i+4));for(const [x,v] of SAY){const m=x.exec(s);if(m)return v.replace(/\{(\d)\}/g,(_,n)=>say(m[+n+1]))}return s};
// Bütün metinler textContent ile yazılır: program adları güvenilmez veridir.
function h(tag,props,...kids){const [t,...c]=tag.split('.');const e=document.createElement(t||'div');if(c.length)e.className=c.join(' ');
  for(const k in props||{}){const v=props[k];if(v==null||v===false)continue;if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='style')Object.assign(e.style,v);else if(k in e&&!k.startsWith('aria'))e[k]=v;else e.setAttribute(k,v===true?'':v)}
  e.append(...kids.flat(3).filter(x=>x!=null&&x!==false));return e}
function ic(n){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','i');s.setAttribute('aria-hidden','true');for(const k of['fill:none','stroke:currentColor','stroke-linecap:round','stroke-linejoin:round'])s.setAttribute(...k.split(':'));
  for(const [t,a] of ICONS[n]||[]){const p=document.createElementNS(s.namespaceURI,t);for(const k in a)p.setAttribute(k,a[k]);s.append(p)}return s}
// ---- köprü
const wv=window.chrome.webview,wait=new Map();let seq=0,sink=null,onProgress=null;
wv.addEventListener('message',e=>{const m=e.data;if(m.log)return m.log.forEach(addLog);if('progress'in m)return onProgress&&onProgress(m.progress);if('scan'in m){const e=$('#seen');if(e)e.textContent=tr`${m.scan.toLocaleString(LC)} dosyaya bakıldı`;return}const p=wait.get(m.id);wait.delete(m.id);if(p)m.ok?p[0](m.data):p[1](new Error(say(m.error)))});
const call=(cmd,args)=>new Promise((a,b)=>{const id=++seq;wait.set(id,[a,b]);wv.postMessage({id,cmd,args:args||{}})});
const eng=(fn,params)=>call('engine',{fn,params:params||{},test:S.test});
function addLog(l){if(!sink)return;const t=l.replace(/^\S+\s+/,''),m=t.match(/^\[(.+?)\]\s*(.*)$/),k=!m?(t.startsWith('===')?'hd':''):{TAMAM:'ok',HATA:'er',KORUMA:'pr','UYARI':'pr'}[m[1]]||'';
  if(k==='er'||m&&m[1]==='KORUMA'||/DURDURULDU/.test(t))sink.bad=true;const pre=m&&k!=='ok'?({HATA:tr('Hata: '),KORUMA:tr('Korundu: '),UYARI:tr('Uyarı: '),DENEME:tr('Deneme: ')}[m[1]]||''):'';
  sink.append(h('div'+(k?'.'+k:''),null,h('i'),h('span',null,m?pre+say(m[2]):say(t.replace(/^=+\s*|\s*=+$/g,'')))));sink.lastChild.scrollIntoView({block:'nearest'})}
const newLog=()=>sink=h('div.log',{role:'log'});
// ---- durum
const S={page:'home',programs:[],loaded:false,sel:null,marked:new Set(),q:'',filter:'all',sort:'title',test:false,dark:matchMedia('(prefers-color-scheme: dark)').matches,quarantine:true,level:2,catalog:null,auto:null,junk:null,quar:null,disk:null,inspected:false,notify:true,lang:en?'en':'tr',trace:null,big:null,bigF:'all',scanning:false,remind:false,ver:'',winget:false,rels:null,upErr:'',checking:false};
let busy=0;
async function work(f){busy++;$('.bar').classList.add('on');try{return await f()}catch(e){toast(tr`Hata: ${say(e.message)}`)}finally{if(!--busy){$('.bar').classList.remove('on');render()}}}
const save=()=>call('save',{text:JSON.stringify({dark:S.dark,quarantine:S.quarantine,level:S.level,notify:S.notify,lang:S.lang})}).catch(()=>{});
const bytes=b=>b>=2**30?(b/2**30).toFixed(1).replace('.',en?'.':',')+' GB':b>=2**20?Math.round(b/2**20)+' MB':Math.max(b?1:0,Math.round(b/1024))+' KB';
const days=p=>p.last?Math.max(0,Math.floor((Date.now()-new Date(p.last))/864e5)):null;
const ago=p=>{const d=days(p);return d==null?tr('Bilinmiyor'):d<1?tr('Bugün'):d<30?tr`${d} gün önce`:d<365?tr`${Math.floor(d/30)} ay önce`:tr`${Math.floor(d/365)} yıl önce`};
const date=s=>/^\d{8}$/.test(s)?`${s.slice(6)}.${s.slice(4,6)}.${s.slice(0,4)}`:'';
const low=s=>(s||'').toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const app=(p,extra)=>p.img?h('div.ic.has',null,h('img',{src:p.img,alt:''})):h('div.ic',null,(p.title||'?').trim()[0].toLocaleUpperCase(LC));
const isStore=p=>p.Kind==='Mağaza';
// ---- veri
async function loadPrograms(){const r=await eng('Get-Programs');S.programs=r.map((p,i)=>({...p,id:i,title:p.Title||p.Name,bytes:p.SizeKB*1024,last:''}));S.loaded=true;S.inspected=false;S.sel=null;S.marked.clear();render();
  const list=S.programs,spec=p=>isStore(p)?(p.Location?'appx:'+p.Location:''):p.Icon;
  const icons=await call('icons',{specs:list.map(spec).filter(Boolean)});if(list!==S.programs)return;list.forEach(p=>p.img=icons[spec(p)]||'');render();
  const info=await call('inspect',{items:list.filter(p=>p.Location).map(p=>({id:p.id,path:p.Location}))});if(list!==S.programs)return;
  list.forEach(p=>{const x=info[p.id];if(x){if(x.bytes)p.bytes=x.bytes;p.last=x.last}});S.inspected=true;render()}
const loadDisk=async()=>{S.disk=await call('disk')},loadAuto=async()=>{S.auto=await eng('Get-Autoruns')},loadJunk=async()=>{S.junk=await eng('Find-Junk');S.junk.forEach(j=>j.on=j.Selected&&j.Count>0)},loadQuar=async()=>{S.quar=await eng('Get-Quarantine')},
loadTrace=async()=>{S.trace=(await eng('Get-InstallTraces')).sort((a,b)=>b.Date.localeCompare(a.Date))},
loadCatalog=async()=>{const ids=new Set(await eng('Test-CatalogInstalled'));S.catalog=(await eng('Get-Catalog')).filter(c=>ids.has(c.Id))};
const soft=f=>f().then(render).catch(e=>toast(tr`Hata: ${say(e.message)}`));
async function refreshAll(){S.catalog=null;await work(async()=>{await loadPrograms();for(const f of[loadDisk,loadAuto,loadQuar,loadTrace])await soft(f)})}
// ---- filtreler
const FIL={all:[tr('Tümü'),()=>true],big:[tr('1 GB üstü'),p=>p.bytes>=2**30],old:[tr('3 aydır açılmayan'),p=>days(p)>90],fresh:[tr('Yeni kurulan'),p=>/^\d{8}$/.test(p.Date)&&Date.now()-new Date(p.Date.replace(/(....)(..)(..)/,'$1-$2-$3'))<30*864e5],broken:[tr('Kaldırıcısı bozuk'),p=>p.Broken],store:[tr('Mağaza'),isStore]};
const SORT={title:[tr('Ada göre'),(a,b)=>a.title.localeCompare(b.title,LC)],size:[tr('Boyuta göre'),(a,b)=>b.bytes-a.bytes],last:[tr('Son kullanıma göre'),(a,b)=>(a.last?+new Date(a.last):Infinity)-(b.last?+new Date(b.last):Infinity)],date:[tr('Kurulum tarihine göre'),(a,b)=>b.Date.localeCompare(a.Date)]};
const shown=()=>{const q=low(S.q);return S.programs.filter(p=>FIL[S.filter][1](p)&&(!q||low(p.title+' '+p.Publisher).includes(q))).sort(SORT[S.sort][1])};
const total=l=>l.reduce((a,p)=>a+p.bytes,0);
// ---- sayfalar
const PAGES={home:[tr('Genel bakış'),'layout-dashboard'],programs:[tr('Programlar'),'layers'],trace:[tr('Kurulum takibi'),'radar'],windows:[tr('Microsoft uygulamaları'),'package-x'],force:[tr('Zorla kaldır'),'crosshair'],startup:[tr('Başlangıç'),'rocket'],junk:[tr('Temizlik'),'brush-cleaning'],big:[tr('Büyük dosyalar'),'file-search'],quar:[tr('Karantina'),'archive-restore'],update:[tr('Güncelleme'),'circle-arrow-up']};
const go=(p,f)=>{const o=$('.toast');if(o)o.remove();S.page=p;if(f){S.filter=f;S.q=''}render();const load={windows:()=>S.catalog||loadCatalog(),startup:()=>S.auto||loadAuto(),junk:()=>S.junk||loadJunk(),trace:loadTrace,quar:loadQuar,update:()=>S.rels||checkUpdates()}[p];if(load)work(async()=>{await load();render()})};
const head=(t,s,...r)=>h('div.head',null,h('div',null,h('h1',null,t),s&&h('p',null,s)),...r);
const empty=(i,t,...k)=>h('div.empty',null,ic(i),h('div',null,t),...k);
const btn=(c,i,t,f,dis)=>h('button.btn'+(c?'.'+c:''),{onclick:f,disabled:dis},i&&ic(i),t);
const sw=(t,on,f,label)=>h('label.sw',null,h('input',{type:'checkbox',role:'switch',checked:on,onchange:f,'aria-label':label||t}),label?null:h('span',null,t));

function render(){const m=$('#view'),keep=[...m.querySelectorAll('[data-keep]')].map(e=>[e.dataset.keep,e.scrollTop]),same=m.dataset.page===S.page,f=document.activeElement,fk=f&&f.dataset&&f.dataset.f,pos=fk&&f.selectionStart;
  const el=VIEW[S.page]();if(same)el.style.animation='none';m.replaceChildren(el);m.dataset.page=S.page;
  if(same){keep.forEach(([k,t])=>{const e=m.querySelector(`[data-keep="${k}"]`);if(e)e.scrollTop=t});if(fk){const e=m.querySelector(`[data-f="${CSS.escape(fk)}"]`);if(e){e.focus({preventScroll:true});if(pos!=null&&e.setSelectionRange)e.setSelectionRange(pos,pos)}}}
  const n={programs:S.loaded?S.programs.length:'',startup:S.auto?S.auto.filter(a=>a.Enabled).length:'',quar:S.quar&&S.quar.length||'',update:fresh()?tr('Yeni'):''};
  $('#nav').replaceChildren(...Object.keys(PAGES).map(k=>h('button.nav',{onclick:()=>go(k),'aria-current':S.page===k?'page':null},ic(PAGES[k][1]),h('span',null,k==='windows'?'Microsoft':PAGES[k][0]),h('span.cnt',null,String(n[k]??'')))));
  const nw=fresh();$('#up').replaceChildren(...(nw&&S.page!=='update'?[h('button.upb',{onclick:()=>go('update')},ic('circle-arrow-up'),h('span',null,h('b',null,tr`Riva ${nw.version} hazır`),h('small',null,tr('Yenilikleri gör ve güncelle'))))]:[]));$('.test').hidden=!S.test;if(S.page==='home')drawMap()}

const TYPE={Kayıt:tr('Program kaydı'),Anahtar:tr('Kayıt anahtarı')};
const STEP=[['s0',tr('Bilinmiyor')],['s1',tr('Son 1 ay')],['s2',tr('1–3 ay')],['s3',tr('3–6 ay')],['s4',tr('6 aydan uzun')]];
const stale=p=>{const d=days(p);return d==null?0:d<30?1:d<90?2:d<180?3:4};
const VIEW={
home(){const P=S.programs,old=P.filter(FIL.old[1]),br=P.filter(FIL.broken[1]),d=S.disk;
  const tip=(i,t,s,f)=>h('button.tip.card',{onclick:f},ic(i),h('span',null,h('b',null,t),h('small',null,s)),ic('chevron-right'));
  const jb=S.junk?S.junk.reduce((a,j)=>a+j.Bytes,0):0;
  return h('section.page',null,head(S.loaded?tr`${P.length} program, ${bytes(total(P))}`:tr('Bilgisayarın taranıyor'),S.loaded?(S.inspected?(S.dark?tr('Kutu ne kadar büyükse program o kadar yer kaplıyor. Renk açıldıkça daha uzun süredir açılmamış demek.'):tr('Kutu ne kadar büyükse program o kadar yer kaplıyor. Renk koyulaştıkça daha uzun süredir açılmamış demek.')):tr('Boyutlar ve son kullanım tarihleri ölçülüyor.')):tr('Kurulu programlar okunuyor, birkaç saniye sürer.')),
  h('div.over',null,h('div.card.map',null,h('div.maph',null,h('h2',null,tr('Disk haritası')),h('div.leg',{'aria-label':tr('Son kullanım')},STEP.slice(1).concat([STEP[0]]).map(([c,t])=>h('span',null,h('i',{style:{background:`var(--${c})`}}),t)))),h('div.tree',{id:'tree'})),
  h('div.side',{'data-keep':'side'},d&&h('div.card.disk',null,h('div.dim',null,tr`${d.name} sürücüsünde boş`),h('div.big',null,bytes(d.free)),h('div.meter',{role:'img','aria-label':tr`Dolu: yüzde ${Math.round(100-d.free/d.total*100)}`},h('i',{style:{width:100-d.free/d.total*100+'%'}})),h('div.dim',{style:{marginTop:'9px',fontSize:'13px'}},tr`${bytes(d.total)} toplam, %${Math.round(100-d.free/d.total*100)} dolu`)),
    old.length>0&&tip('hourglass',tr`${old.length} program 3 aydır açılmamış`,tr`Kaldırırsan yaklaşık ${bytes(total(old))} açılır`,()=>go('programs','old')),
    br.length>0&&tip('unplug',tr`${br.length} programın kaldırıcısı bozuk`,tr('Zorla kaldırabilirsin'),()=>go('programs','broken')),
    S.auto&&tip('rocket',tr`${S.auto.filter(a=>a.Enabled).length} program açılışta başlıyor`,tr('Gereksizleri kapat'),()=>go('startup')),
    S.junk&&jb>2**20&&tip('brush-cleaning',tr`${bytes(jb)} gereksiz dosya`,tr('Geçici dosyalar ve çökme kayıtları'),()=>go('junk')),
    S.quar&&S.quar.length>0&&tip('archive-restore',tr`Karantinada ${bytes(S.quar.reduce((a,q)=>a+q.Bytes,0))}`,tr('Geri yükle ya da kalıcı sil'),()=>go('quar')))))},
programs(){const l=shown(),max=Math.max(1,...S.programs.map(p=>p.bytes)),one=S.sel;
  const row=p=>h('div.row',{tabIndex:0,role:'option','aria-selected':String(one===p),'data-f':'r'+p.id,onclick:()=>{S.sel=p;render()},ondblclick:()=>wizard([p]),onkeydown:e=>{if(e.target!==e.currentTarget)return;if(e.key==='Enter'){S.sel=p;render()}if(e.key==='Delete')wizard([p]);const n=e.key==='ArrowDown'?e.currentTarget.nextSibling:e.key==='ArrowUp'?e.currentTarget.previousSibling:null;if(n){e.preventDefault();n.focus()}}},
    h('input.ck',{type:'checkbox',checked:S.marked.has(p.id),'aria-label':tr`${p.title} seç`,onclick:e=>e.stopPropagation(),ondblclick:e=>e.stopPropagation(),onchange:e=>{e.target.checked?S.marked.add(p.id):S.marked.delete(p.id);render()}}),app(p),
    h('div',{style:{minWidth:0}},h('b',null,p.title,p.Broken&&h('span.tag',null,tr('Bozuk'))),h('small.el',null,p.Publisher||tr('Yayımcı bilinmiyor'))),
    h('div.sz.num',null,p.bytes?bytes(p.bytes):h('span.dim',null,'–'),p.bytes/max>.03&&h('i',{style:{width:p.bytes/max*100+'%'}})),h('div.dim.num',{style:{fontSize:'13px'}},p.last?ago(p):''));
  return h('section.page',null,head(tr('Programlar'),null,btn('','refresh-cw',tr('Yenile'),refreshAll,busy>0)),
   h('div.tools',null,h('div.search',null,ic('search'),h('input.inp',{id:'q','data-f':'q',type:'text',value:S.q,placeholder:tr('Ad veya yayımcı ara'),'aria-label':tr('Program ara'),oninput:e=>{S.q=e.target.value;render()}})),
    h('select.inp',{'aria-label':tr('Sırala'),onchange:e=>{S.sort=e.target.value;render()}},Object.keys(SORT).map(k=>h('option',{value:k,selected:S.sort===k},SORT[k][0])))),
   h('div.chips',null,Object.keys(FIL).map(k=>h('button.chip',{'aria-pressed':String(S.filter===k),onclick:()=>{S.filter=k;render()}},FIL[k][0]))),
   S.filter==='old'&&h('div.rem',null,sw(tr('Dört haftada bir hatırlat'),S.remind,e=>remind(e.target.checked)),h('span.dim',null,tr('Riva kapalıyken de bakar; açmadığın program varsa Windows bildirimi gösterir.'))),
   h('div.split',null,h('div.card.list',{'data-keep':'list',role:'listbox','aria-label':tr('Programlar')},l.length?l.map(row):empty('search-x',S.loaded?tr('Bu filtreye uyan program yok.'):tr('Programlar okunuyor'))),
    h('div.card.det',null,one?[h('div',{style:{display:'grid',gap:'14px'}},app(one),h('h2',null,one.title)),one.Broken&&h('p',null,tr('Bu programın kendi kaldırıcısı bulunamadı. Zorla kaldırmayı kullan.')),
      h('dl',null,[[tr('Yayımcı'),one.Publisher],[tr('Boyut'),one.bytes?bytes(one.bytes):''],[tr('Son kullanım (tahmini)'),ago(one)],[tr('Kurulum'),date(one.Date)],[tr('Sürüm'),one.Version],[tr('Konum'),one.Location]].filter(x=>x[1]).map(([a,b])=>h('div',null,h('dt',null,a),h('dd.num',null,b)))),
      h('div.acts',null,one.Broken?null:btn('pri','trash-2',tr('Kaldır'),()=>wizard([one])),!isStore(one)&&btn(one.Broken?'pri':'','crosshair',tr('Zorla kaldır'),()=>wizard([one],true)),one.Location&&btn('','folder-open',tr('Klasörünü aç'),async()=>{if(!await call('open',{path:one.Location}))toast(tr('Klasör artık yok.'))}))]
     :empty('mouse-pointer-click',tr('Ayrıntılarını görmek için bir program seç.')))),
   S.marked.size>0&&h('div.bulk',null,h('span.num',null,tr`${S.marked.size} seçili, ${bytes(total(S.programs.filter(p=>S.marked.has(p.id))))}`),h('button.lnk',{onclick:()=>{S.marked.clear();render()}},tr('Seçimi bırak')),btn('pri','trash-2',tr('Toplu kaldır'),()=>wizard(S.programs.filter(p=>S.marked.has(p.id))))))},
windows(){const c=S.catalog,n=c?c.filter(x=>x.on).length:0,I={Edge:'globe',Copilot:'sparkles',Recall:'history',OneDrive:'cloud',Teams:'users',Outlook:'mail',Mail:'mail',Xbox:'gamepad-2',Clipchamp:'clapperboard',Widgets:'panels-top-left',Bing:'newspaper',Phone:'smartphone',Solitaire:'spade',Media:'play'};
  return h('section.page',null,head(tr('Microsoft uygulamaları'),tr('Windows ile gelenlerden kurulu olanlar. Normal yolla silinmeyenler zorlanır. WebView2 ve Microsoft Store korunur; Riva da WebView2 kullanır.')),
   h('div.scroll',{'data-keep':'c',style:{flex:1}},!c?empty('package-search',tr('Uygulamalar aranıyor')):!c.length?empty('circle-check',tr('Kaldırılabilecek Microsoft uygulaması kalmamış.')):h('div.grid',null,c.map(x=>h('label.pick.card',null,h('div.ic',null,ic(I[x.Id]||'app-window')),h('div',null,h('b',null,say(x.Name)),x.Desc&&h('small',null,say(x.Desc))),h('input.ck',{type:'checkbox',checked:!!x.on,'data-f':'c'+x.Id,onchange:e=>{x.on=e.target.checked;render()}}))))),
   h('div.act',null,sw(tr('Geri gelmesini engelle'),S.block!==false,e=>S.block=e.target.checked),sw(tr('Önce geri yükleme noktası oluştur'),S.rp!==false,e=>S.rp=e.target.checked),h('div.sp'),btn('','undo-2',tr('Engelleri geri al'),undoBlocks),btn('red','trash-2',n?tr`${n} uygulamayı kaldır`:tr('Kaldır'),removeCatalog,!n)))},
force(){const F=S.force=S.force||{name:'',folder:''};
  return h('section.page.scroll',null,head(tr('Zorla kaldır'),tr('Listede görünmeyen, silinmeyen ya da kaldırıcısı bozulmuş programlar için. Bulunanları silmeden önce görürsün.')),
   h('div.two',null,h('div.card',null,h('h2',null,tr('Pencereden yakala')),h('p.dim',null,tr('Nişanı fareyle tut, kaldırmak istediğin programın penceresine sürükle ve bırak.')),
     h('div.aim',{role:'img','aria-label':tr('Nişan'),onpointerdown:e=>{e.currentTarget.setPointerCapture(e.pointerId);e.currentTarget.classList.add('on')},onpointerup:e=>{e.currentTarget.classList.remove('on');hunt()}},ic('crosshair')),
     S.hunt&&h('div',{style:{display:'grid',gap:'12px'}},h('div',null,h('b',null,S.hunt.t),h('div.dim',{style:{overflowWrap:'anywhere'}},S.hunt.s)),S.hunt.p&&btn('pri','trash-2',tr('Bu programı kaldır'),()=>wizard([S.hunt.p])))),
    h('div.card',null,h('h2',null,tr('Kendin yaz')),h('label.f',null,tr('Program adı'),h('input.inp',{'data-f':'fn',value:F.name,oninput:e=>F.name=e.target.value})),h('label.f',null,tr('Program klasörü (biliyorsan)'),h('input.inp',{'data-f':'ff',value:F.folder,oninput:e=>F.folder=e.target.value})),
     h('div',{style:{display:'flex',gap:'8px'}},btn('pri','scan-search',tr('Kalıntıları ara'),forceCustom),btn('','folder-open',tr('Klasör seç'),async()=>{const p=await call('browse');if(p){F.folder=p;render()}})))))},
startup(){const a=S.auto;return h('section.page',null,head(tr('Başlangıç'),tr('Windows açılırken çalışan programlar. Kapattığın program silinmez, yalnızca kendiliğinden başlamaz.')),
   h('div.card.list',{'data-keep':'a',style:{flex:1}},!a?empty('rocket',tr('Okunuyor')):!a.length?empty('circle-check',tr('Açılışta başlayan program yok.')):a.map((x,i)=>h('div.lrow',null,h('div.ic',null,x.Name[0].toLocaleUpperCase(LC)),h('div',null,h('b.el',null,x.Name),h('small.el',{title:x.Command},say(x.Source)+' · '+x.Command)),sw('',x.Enabled,e=>toggleAuto(x,e.target.checked),tr`${x.Name} açılışta başlasın`)))))},
junk(){const j=S.junk,n=j?j.filter(x=>x.on).reduce((a,x)=>a+x.Bytes,0):0;return h('section.page',null,head(tr('Temizlik'),tr('Belgelerine, indirdiklerine ve tarayıcı verilerine dokunulmaz.'),btn('','refresh-cw',tr('Yeniden tara'),()=>work(async()=>{await loadJunk();render()}))),
   h('div.scroll',{style:{flex:1}},!j?empty('brush-cleaning',tr('Taranıyor')):h('div.grid',null,j.map(x=>h('label.pick.card',null,h('div',null,h('div.big.num',{style:{fontSize:'28px',marginBottom:'8px'}},bytes(x.Bytes)),h('b',null,say(x.Name)),h('small',null,tr`${x.Count} dosya. ${say(x.Desc)}`)),h('input.ck',{type:'checkbox',checked:x.on,disabled:!x.Count,onchange:e=>{x.on=e.target.checked;render()}}))))),
   h('div.act',null,h('div.sp'),btn('pri','brush-cleaning',n?tr`${bytes(n)} temizle`:tr('Temizle'),cleanJunk,!n)))},
trace(){const T=S.trace,w=T&&T.find(x=>x.Id==='bekleyen'),L=(T||[]).filter(x=>x!==w),name=x=>x.Program||tr('Adsız kurulum');
  return h('section.page',null,head(tr('Kurulum takibi'),tr('Kurulumdan önce ve sonra bilgisayarına bakar, eklenen klasör, kayıt, hizmet ve kısayolları not eder. Programı kaldırırken bunlar da aranır.')),
   h('div.card.upd'+(w?'.new':''),null,h('div.upi'+(w?'.pulse':''),null,ic('radar')),h('div',{role:'status'},h('h2',null,w?(w.Program?tr`${w.Program} izleniyor`:tr('Kurulum izleniyor')):tr('Yeni bir program mı kuruyorsun?')),h('p.dim',null,w?tr('Kurulumu sonuna kadar bitir, sonra buraya dönüp düğmeye bas.'):tr('Kurulum dosyasını Riva ile aç, gerisini o not etsin.'))),
    h('div.acts',null,w?[btn('pri','circle-check',tr('Kurulum bitti'),endTrace,busy>0),btn('','',tr('Takibi iptal et'),()=>dropTrace(w))]:[btn('pri','folder-open',tr('Kurulum dosyası seç'),()=>startTrace(true),busy>0||!T),btn('','',tr('Kendim başlatacağım'),()=>startTrace(false),busy>0||!T)])),
   h('div.card.list',{'data-keep':'t',style:{flex:1}},!T?empty('radar',tr('Okunuyor')):!L.length?empty('radar',tr('Henüz izlenen kurulum yok.')):L.map(x=>{const p=x.Key&&S.programs.find(p=>p.Key===x.Key);
     return h('div.lrow',null,h('div.ic',null,name(x)[0].toLocaleUpperCase(LC)),h('div',null,h('b.el',null,name(x)),h('small.el',null,tr`${new Date(x.Date).toLocaleDateString(LC)} · ${x.Count} iz`+' · '+(x.Installed?tr('Kurulu'):x.Left?tr`Kaldırılmış, ${x.Left} iz duruyor`:tr('Kaldırılmış, iz kalmamış')))),
      btn('','list',tr('Göster'),()=>showTrace(x,name(x))),p?btn('','trash-2',tr('Kaldır'),()=>wizard([p])):!x.Installed&&x.Left>0&&btn('pri','scan-search',tr('Kalanları ara'),()=>wizard([{Name:x.Program,title:name(x),Publisher:'',Kind:'Masaüstü',Folder:'',Uninstall:'',Quiet:'',Key:'',KeyName:'',Trace:x.Id}],true)),h('button.btn',{'aria-label':tr`${name(x)} kaydını sil`,title:tr('Kaydı sil'),onclick:()=>dropTrace(x)},ic('x')))})))},
big(){const B=S.big,l=B?B.files.filter(f=>BIG[S.bigF][1](f)):[],max=l[0]?l[0].bytes:1;
  return h('section.page',null,head(tr('Büyük dosyalar'),tr('Diskte 100 MB\'tan büyük dosyaları bulur. Sildiklerin Geri Dönüşüm Kutusu\'na gider.'),btn(B?'':'pri','scan-search',B?tr('Yeniden tara'):tr('Diski tara'),scanBig,S.scanning)),
   B&&h('div.chips',null,Object.keys(BIG).map(k=>h('button.chip',{'aria-pressed':String(S.bigF===k),onclick:()=>{S.bigF=k;render()}},BIG[k][0]))),
   h('div.card.list',{'data-keep':'b',style:{flex:1}},S.scanning?h('div.empty',null,ic('hard-drive'),h('div',null,tr('Disk taranıyor, birkaç dakika sürebilir')),h('div.dim.num',{id:'seen',role:'status'})):!B?empty('file-search',tr('Taramayı başlatınca en büyükten küçüğe burada sıralanır.')):!l.length?empty('circle-check',tr('Bu türde büyük dosya yok.')):l.map(f=>{const n=f.path.split('\\').pop();
     return h('div.lrow',null,h('div.ic',null,ic(BIG.video[1](f)?'film':BIG.pack[1](f)?'package':'file')),h('div',null,h('b.el',null,n),h('small.el',{title:f.path},new Date(f.date).toLocaleDateString(LC)+' · '+f.path.slice(0,-n.length-1))),h('div.sz.num',null,bytes(f.bytes),h('i',{style:{width:f.bytes/max*100+'%'}})),
      btn('','folder-open',tr('Klasöründe göster'),async()=>{if(!await call('bigShow',{path:f.path}))toast(tr('Dosya artık yok.'))}),f.own?h('button.btn',{'aria-label':tr`${n} dosyasını sil`,title:tr('Sil'),onclick:()=>delBig(f,n)},ic('trash-2')):h('span.lock',{title:tr('Bir programa veya Windows\'a ait. Programı kaldırınca gider.')},ic('lock')))})),
   B&&h('p.dim',null,(B.full?'':tr('Tarama 5 dakikada durduruldu, liste eksik olabilir. '))+tr`${B.seen.toLocaleString(LC)} dosyaya bakıldı. Kilitliler bir programa veya Windows'a ait, buradan silinmez.`))},
quar(){const q=S.quar,g=new Map();(q||[]).forEach(x=>{const k=x.Program||tr('Diğer');g.has(k)||g.set(k,[]);g.get(k).push(x)});
  return h('section.page',null,head(tr('Karantina'),tr('Kaldırdığın programların kalıntıları burada saklanır. Bir şey bozulursa tek tıkla geri yükle, sorun yoksa sil ve yer aç.'),btn('','history',tr('Windows geri yükleme'),()=>call('restoreUi'))),
   h('div.card.list',{'data-keep':'q',style:{flex:1}},!q?empty('archive-restore',tr('Okunuyor')):!q.length?empty('archive-restore',tr('Karantina boş.')):[...g].map(([k,l])=>{const ids=l.map(x=>x.Id),by=l.reduce((a,x)=>a+x.Bytes,0),d=l.map(x=>x.Date).sort().pop();
     return h('div.lrow',null,h('div.ic',null,k[0].toLocaleUpperCase(LC)),h('div',null,h('b.el',null,k),h('small.el',{title:l.map(x=>x.Original).join('\n')},tr`${l.length} öğe · ${bytes(by)} · ${new Date(d).toLocaleDateString(LC)}`)),btn('','undo-2',tr('Geri yükle'),()=>quarAct('Restore-Quarantine',ids,k)),btn('','trash-2',tr('Kalıcı sil'),()=>quarAct('Clear-Quarantine',ids,k)))})))},
update(){const n=fresh(),R=S.rels,news=R?R.filter(r=>r.newer):[],list=n?news:R||[];
  const state=S.checking?['refresh-cw',tr('Denetleniyor'),tr('GitHub\'daki sürümlere bakılıyor.')]:n?['circle-arrow-up',tr`Riva ${n.version} hazır`,S.winget?tr('Riva\'yı winget ile kurdun. Güncellemek için Riva\'yı kapat, Terminal\'de bu komutu çalıştır. Yeni sürüm winget\'e birkaç gün geç gelebilir.'):tr`Kurulu sürüm ${S.ver}. İndirme ${bytes(n.size)}. Ayarların ve karantinan aynen kalır.`]:S.upErr?['triangle-alert',tr('Denetlenemedi'),S.upErr]:R?['circle-check',tr('En yeni sürümü kullanıyorsun'),tr`Kurulu sürüm ${S.ver}.`]:['circle-arrow-up',`Riva ${S.ver}`,tr('Yeni sürüm var mı diye henüz bakılmadı.')];
  return h('section.page',null,head(tr('Güncelleme'),tr('Yeni sürüm GitHub\'dan indirilir, doğrulanır ve eskisinin yerine konur. Sen istemeden hiçbir şey inmez.')),
   h('div.card.upd'+(n?'.new':''),null,h('div.upi'+(S.checking?'.spin':''),null,ic(state[0])),h('div',{role:'status'},h('h2',null,state[1]),h('p.dim',null,state[2])),n&&!S.checking?(S.winget?h('code.cmd',null,WINGET):btn('pri','download',tr('Şimdi güncelle'),()=>installUpdate(n))):btn('','refresh-cw',tr('Denetle'),()=>checkUpdates(),S.checking)),
   h('div.card.list.rels',{'data-keep':'u',style:{flex:1}},list.length?list.map(r=>h('article.rel',null,h('div',null,h('b.num',null,r.version),r.date&&h('small.dim.num',null,r.date.split('-').reverse().join('.')),r.version===S.ver&&h('span.tag.ok',null,tr('Kurulu'))),notes(r).length?h('ul',null,notes(r).map(t=>h('li',null,t))):h('p.dim',null,tr('Bu sürüm için not yazılmamış.')))):empty('scroll-text',S.checking?tr('Sürüm notları okunuyor'):tr('Sürüm notları denetlemeden sonra burada görünür.'))),
   h('div.act',null,sw(tr('Yeni sürüm çıkınca haber ver'),S.notify,e=>{S.notify=e.target.checked;save();if(S.notify)checkUpdates(true)}),h('span.dim',null,tr('Açılışta ve 6 saatte bir bakılır.'))))}};
// ---- disk haritası (kareye yakın yerleşim)
function squarify(items,x,y,w,ht,out){const sum=items.reduce((a,i)=>a+i.v,0);if(!items.length||sum<=0)return;const k=w*ht/sum;let i=0;
  while(i<items.length){const side=Math.min(w,ht);let row=[],area=0,worst=Infinity;while(i+row.length<items.length){const v=items[i+row.length].v*k,a=area+v,vals=row.concat(v),q=Math.max(...vals.map(z=>Math.max(side*side*z/(a*a),a*a/(side*side*z))));if(q>worst)break;row=vals;area=a;worst=q}
    const t=area/side;let o=0;row.forEach((v,n)=>{const len=v/t;out.push(w>=ht?[items[i+n],x,y+o,t,len]:[items[i+n],x+o,y,len,t]);o+=len});if(w>=ht){x+=t;w-=t}else{y+=t;ht-=t}i+=row.length}}
function drawMap(){const t=$('#tree');if(!t)return;hideTip();const P=S.programs.filter(p=>p.bytes>0).sort(SORT.size[1]);if(!P.length)return t.replaceChildren(empty('hard-drive',S.loaded?tr('Boyut bilgisi yok'):tr('Taranıyor')));
  const top=P.slice(0,36).map(p=>({v:p.bytes,p})),rest=total(P.slice(36)),r=[];if(rest)top.push({v:rest,n:P.length-36});const W=t.clientWidth,H=t.clientHeight;squarify(top.sort((a,b)=>b.v-a.v),0,0,W,H,r);
  t.replaceChildren(...r.map(([it,x,y,w,ht])=>{const s=it.p?stale(it.p):0,name=it.p?it.p.title:tr`Diğer ${it.n} program`,show=t=>showTip(t,name,it.p?tr`${bytes(it.v)} · Son kullanım: ${ago(it.p).toLocaleLowerCase(LC)}`:bytes(it.v));
    return h('button.tile',{'aria-label':name+', '+bytes(it.v),style:{left:x+'px',top:y+'px',width:Math.max(1,w-2)+'px',height:Math.max(1,ht-2)+'px',background:`var(--s${s})`,color:`var(--t${s})`,...(w<74||ht<40?{padding:0}:{})},onmousemove:show,onmouseleave:hideTip,onfocus:e=>show(e),onblur:hideTip,onclick:()=>{hideTip();S.filter='all';S.q='';S.sort='size';S.sel=it.p||null;S.page='programs';render();const e=$('.row[aria-selected=true]');if(e)e.scrollIntoView({block:'center'})}},w>=74&&ht>=40&&[h('span',null,name),ht>=54&&h('small.num',null,bytes(it.v))])}))}
let tipEl;function showTip(e,a,b){hideTip();const r=e.currentTarget.getBoundingClientRect(),x=e.clientX??r.left+r.width/2,y=e.clientY??r.top;tipEl=h('div.tt',null,h('b',null,a),b);document.body.append(tipEl);const q=tipEl.getBoundingClientRect();tipEl.style.left=Math.min(innerWidth-q.width-8,x+14)+'px';tipEl.style.top=Math.max(8,Math.min(innerHeight-q.height-8,y+16))+'px'}
function hideTip(){if(tipEl)tipEl.remove();tipEl=null}
new ResizeObserver(()=>S.page==='home'&&drawMap()).observe(document.body);
// ---- pencereler
function modal(cls,...kids){const back=document.activeElement,d=h('div.dlg'+cls,{role:'dialog','aria-modal':'true',tabIndex:-1},...kids),v=h('div.veil',null,d);document.body.append(v);for(const s of['aside','main'])$(s).inert=true;d.focus();
  return{d,v,close(){v.remove();if(!$('.veil'))for(const s of['aside','main'])$(s).inert=false;if(back&&back.isConnected)back.focus()}}}
function ask(t,body,yes,red){return new Promise(r=>{const end=x=>{m.close();r(x)},no=btn('','', tr('Vazgeç'),()=>end(false)),m=modal('.sm',h('div.dh',null,h('div',null,h('h2',null,t))),h('div.db',{style:{whiteSpace:'pre-line'}},body),h('div.df',null,no,btn(red?'red':'pri','',yes,()=>end(true))));m.v.onEsc=()=>end(false);no.focus()})}
function toast(t){const o=$('.toast');if(o)o.remove();const e=h('div.toast',{role:'status'},t);document.body.append(e);setTimeout(()=>e.remove(),5200)}
/** Kendi adımları olan işlem penceresi (günlük + sonuç). */
async function runDialog(title,sub,f){const log=newLog(),st=h('div'),close=btn('pri','',tr('Kapat'),()=>end()),m=modal('',h('div.dh',null,h('div',null,h('h2',null,title),h('p.dim',null,sub))),h('div.db',null,st,log),h('div.df',null,close));close.disabled=true;let end;const p=new Promise(r=>end=()=>{m.close();r()});
  busy++;$('.bar').classList.add('on');try{await f()}catch(e){addLog('- [HATA] '+e.message)}busy--;if(!busy)$('.bar').classList.remove('on');result(st,log);sink=null;close.disabled=false;close.focus();m.v.onEsc=end;await p}
function result(st,log,text){const bad=!!log.bad;st.replaceChildren(h('div.done'+(bad?'.bad':''),null,ic(bad?'triangle-alert':'circle-check'),h('h2',null,S.test?tr('Deneme bitti, hiçbir şey değişmedi'):text||(bad?tr('Bitti, ama bazı adımlar atlandı'):tr('Tamamlandı')))))}

/** Tek program: seçenekler > kaldırma > kalıntılar > sonuç. Birden çok program toplu kaldırmaya gider. */
async function wizard(list,force){if(!list.length||$('.veil'))return;if(list.length>1)return batch(list);if((await wizardOne(list[0],!!force)).changed)await refreshAll()}
const programArg=p=>({Name:p.Name,Publisher:p.Publisher,Kind:p.Kind,Folder:p.Folder,Uninstall:p.Uninstall,Quiet:p.Quiet,Key:p.Key,KeyName:p.KeyName,Trace:p.Trace||''});
const levels=()=>{const opt=(v,t,s)=>h('label.opt',null,h('input',{type:'radio',name:'lv',checked:S.level===v,onchange:()=>S.level=v}),h('span',null,h('b',null,t),h('small',null,s)));
  return h('div',{style:{marginBottom:'18px'}},opt(1,tr('Güvenli'),tr('Yalnızca kurulum klasörü ve ona bağlı kayıtlar.')),opt(2,tr('Dengeli (önerilen)'),tr('Ayrıca program adıyla eşleşen ayar klasörleri ve kayıt anahtarları.')),opt(3,tr('Derin'),tr('Daha çok yere bakar. Listeyi silmeden önce dikkatle incele.')))};
const leftRow=(x,upd)=>h('label.lo',null,h('input.ck',{type:'checkbox',checked:x.on,onchange:e=>{x.on=e.target.checked;upd()}}),h('b',null,TYPE[x.Type]||say(x.Type),x.Traced&&h('span.tag.ok',null,tr('İzlendi'))),h('span',null,x.Target));
/** Toplu kaldırma: bir kez sorar, hepsini sırayla kaldırır, kalıntıları en sonda tek listede gösterir. */
const BST={wait:['clock',tr('Sırada')],run:['loader-circle',tr('Kaldırılıyor')],gone:['circle-check',tr('Kaldırıldı')],bare:['unplug',tr('Kaldırıcısı bozuk, kalıntıları aranacak')],stay:['triangle-alert',tr('Hâlâ kurulu')],skip:['circle-minus',tr('Kaldırılmadı')],swept:['circle-check',tr('Kalıntıları kaldırıldı')]};
function batch(list){return new Promise(res=>{
  const R=list.map(p=>({p,st:p.Broken&&!isStore(p)?'bare':'wait',left:[]})),rows=h('div.brs',{role:'list'}),body=h('div.db'),foot=h('div.df'),steps=h('div.steps'),sub=h('p.dim',{role:'status'}),names=[tr('Seçenekler'),tr('Kaldırma'),tr('Kalıntılar'),tr('Sonuç')];
  let rp=true,running=false,stop=false,changed=false,kept=false;const log=newLog();sink=null;
  const m=modal('',h('div.dh',null,h('div.ic',null,ic('layers')),h('div',null,h('h2',null,tr`${R.length} programı kaldır`),sub)),steps,body,foot);
  const end=()=>{if(running)return;sink=null;m.close();res();if(changed)refreshAll()};m.v.onEsc=end;
  const step=(k,s)=>{sub.textContent=s;steps.replaceChildren(...names.map((x,n)=>h('div'+(n<=k?'.on':''),{'aria-current':n===k?'step':null},x)))};
  const draw=()=>rows.replaceChildren(...R.map(r=>h('div.br.'+r.st,{role:'listitem'},app(r.p),h('b.el',null,r.p.title),h('span',null,ic(BST[r.st][0]),BST[r.st][1]))));
  const show=()=>{body.replaceChildren(rows,log);sink=log;draw();const e=$('.br.run',rows);if(e)e.scrollIntoView({block:'nearest'})};
  const bar=async f=>{running=true;busy++;$('.bar').classList.add('on');try{await f()}catch(e){addLog('- [HATA] '+e.message)}finally{running=false;if(!--busy)$('.bar').classList.remove('on')}};
  const finish=t=>{const st=h('div');R.forEach(r=>{if(r.st==='bare'||r.st==='wait')r.st='skip'});draw();body.replaceChildren(st,rows,log);const n=R.filter(r=>r.st==='gone'||r.st==='swept').length,stay=R.some(r=>r.st==='stay'),part=log.bad&&!t;if(stay||t)log.bad=true;result(st,log,t||tr`${n} program kaldırıldı`);
    if(part)st.append(h('p.dim',{style:{marginBottom:'14px'}},tr('Bazı adımlar atlandı, nedenleri aşağıdaki listede.')));
    if(stay)st.append(h('p.dim',{style:{marginBottom:'14px'}},tr('Hâlâ kurulu olanların kalıntılarına dokunulmadı. Kaldırıcısını iptal ettiysen yeniden dene, bozuksa Zorla kaldır\'ı kullan.')));
    step(3,kept?tr('Kalıntıları Karantina sayfasından geri alabilirsin.'):'');foot.replaceChildren(btn('pri','',tr('Kapat'),end));foot.lastChild.focus()};
  const pick=()=>{const L=R.filter(r=>r.left.length),all=()=>L.flatMap(r=>r.left);step(2,tr`${all().length} kalıntı bulundu. İşaretsiz gelenler kişisel ayar veya veri içerebilir.`);
    const go=btn('red','trash-2','',async()=>{const k=all().filter(x=>x.on).length;if(!S.quarantine&&!S.test&&!await ask(tr('Kalıcı olarak silinsin mi?'),tr`${k} öğe karantinaya alınmadan silinecek. Klasörler geri getirilemez.`,tr('Kalıcı sil'),true))return;
      save();changed=!S.test;show();step(2,S.quarantine?tr('Karantinaya alınıyor'):tr('Siliniyor'));foot.replaceChildren(h('span.dim.l',null,tr('Pencereyi kapatma')));
      await bar(async()=>{for(const r of L){const items=r.left.filter(x=>x.on).map(x=>({Type:x.Type,Target:x.Target}));if(!items.length)continue;addLog('- === '+r.p.title+' ===');
        try{await eng('Remove-Leftovers',{Items:items,Quarantine:S.quarantine,ProgramName:r.p.title});kept=S.quarantine&&!S.test;if(r.st==='bare')r.st='swept'}catch(e){addLog('- [HATA] '+e.message)}draw()}});finish()});
    const upd=()=>{const k=all().filter(x=>x.on).length;go.disabled=!k;go.lastChild.textContent=S.quarantine?tr`${k} öğeyi karantinaya al`:tr`${k} öğeyi kalıcı sil`;go.className='btn '+(S.quarantine?'pri':'red')};
    const list=()=>{body.replaceChildren(...L.map(r=>h('section.grp',null,h('h3',null,app(r.p),h('span.el',null,r.p.title)),r.left.map(x=>leftRow(x,upd)))),h('div',{style:{marginTop:'16px'}},sw(tr('Karantinaya al (sonra geri alabilirsin)'),S.quarantine,e=>{S.quarantine=e.target.checked;upd()})));upd()};
    list();const mark=v=>{all().forEach(x=>x.on=v);list()};foot.replaceChildren(h('div.l',null,btn('','',tr('Tümünü seç'),()=>mark(true)),btn('','',tr('Hiçbiri'),()=>mark(false))),btn('','',tr('Silmeden bitir'),()=>{sink=log;finish()}),go);go.focus()};
  const begin=async()=>{save();show();let ok=true;foot.replaceChildren(h('span.dim.l',null,tr('Pencereyi kapatma')),btn('','circle-stop',tr('Bundan sonra dur'),e=>{stop=true;e.currentTarget.disabled=true;sub.textContent=tr('Açık olan bitince durulacak.')}));
    await bar(async()=>{if(rp){step(1,tr('Geri yükleme noktası oluşturuluyor'));ok=false;ok=(await eng('New-SafetyPoint')).includes(true)}});
    if(!ok)return finish(tr('Geri yükleme noktası oluşturulamadı, hiçbir şey silinmedi'));
    await bar(async()=>{let k=0;const N=R.filter(r=>r.st==='wait');for(const r of N){k++;if(stop){r.st='skip';continue}r.st='run';draw();show();step(1,`${k}/${N.length} · `+tr('Programın kendi penceresi açılırsa oradaki adımları izle.'));changed=changed||!S.test;
        try{await eng('Invoke-ProgramUninstall',{Program:programArg(r.p),RestorePoint:false});r.st=!S.test&&(await eng('Test-StillInstalled',{Program:programArg(r.p)})).includes(true)?'stay':'gone'}catch(e){addLog('- [HATA] '+e.message);r.st='stay'}draw()}
      // Penceresi geç kapanan kaldırıcılar bu arada bitmiş olabilir
      for(const r of R)if(r.st==='stay'&&!(await eng('Test-StillInstalled',{Program:programArg(r.p)})).includes(true))r.st='gone';
      if(stop)R.forEach(r=>{if(r.st==='bare')r.st='skip'});
      step(2,tr('Kalıntılar aranıyor'));foot.replaceChildren(h('span.dim.l',null,tr('Pencereyi kapatma')));const seen=new Set();
      for(const r of R)if((r.st==='gone'||r.st==='bare')&&!isStore(r.p))for(const x of await eng('Find-Leftovers',{Program:programArg(r.p),Level:S.level})){const key=x.Type+'|'+x.Target.toLowerCase();if(!seen.has(key)){seen.add(key);r.left.push({...x,on:x.Selected})}}});
    draw();R.some(r=>r.left.length)?pick():finish()};
  step(0,tr('Bir kez sorulur. Programlar sırayla kaldırılır, kalıntılar sonda tek listede gösterilir.'));draw();
  body.replaceChildren(rows,h('div',{style:{marginTop:'18px'}},levels(),sw(tr('Önce Windows geri yükleme noktası oluştur'),rp,e=>rp=e.target.checked)));
  foot.replaceChildren(btn('','',tr('Vazgeç'),end),btn('pri','trash-2',tr`${R.length} programı kaldır`,begin));foot.lastChild.focus()})}
function wizardOne(p,force){return new Promise(res=>{
  const body=h('div.db'),foot=h('div.df'),steps=h('div.steps'),sub=h('p.dim'),store=isStore(p);let changed=false,running=false,found=[],rp=true;
  const names=store?[tr('Seçenekler'),tr('Kaldırma'),tr('Sonuç')]:force?[tr('Seçenekler'),tr('Kalıntılar'),tr('Sonuç')]:[tr('Seçenekler'),tr('Kaldırma'),tr('Kalıntılar'),tr('Sonuç')];
  const m=modal('',h('div.dh',null,app(p),h('div',null,h('h2.el',null,p.title),sub)),steps,body,foot);
  const end=()=>{sink=null;m.close();res({changed})};m.v.onEsc=()=>{if(!running)end()};
  const step=(name,s)=>{sub.textContent=s;const at=names.indexOf(name);steps.replaceChildren(...names.map((x,k)=>h('div'+(k<=at?'.on':''),{'aria-current':k===at?'step':null},x)))};
  const run=async(name,s,f)=>{running=true;step(name,s);foot.replaceChildren(h('span.dim.l',null,tr('Pencereyi kapatma')));if(!body.contains(sink))body.replaceChildren(newLog());busy++;$('.bar').classList.add('on');try{return await f()}catch(e){addLog('- [HATA] '+e.message);finish();return undefined}finally{running=false;if(!--busy)$('.bar').classList.remove('on')}};
  const finish=t=>{const log=body.querySelector('.log')||newLog(),st=h('div');body.replaceChildren(st,log);result(st,log,t);step(tr('Sonuç'),S.quarantine&&!store?tr('Kalıntıları Karantina sayfasından geri alabilirsin.'):'');foot.replaceChildren(btn('pri','',tr('Kapat'),end));foot.lastChild.focus()};
  const prog=()=>programArg(p);
  const NOPOINT=tr('Geri yükleme noktası oluşturulamadı, hiçbir şey silinmedi');
  const scan=async()=>{const r=await run(tr('Kalıntılar'),tr('Kalıntılar aranıyor'),()=>eng('Find-Leftovers',{Program:prog(),Level:S.level}));if(!r)return;found=r.map(x=>({...x,on:x.Selected}));if(!found.length)return finish(force?tr('Bu programa ait bir şey bulunamadı'):tr('Temiz, kalıntı kalmamış'));pick()};
  const pick=()=>{step(tr('Kalıntılar'),tr`${found.length} kalıntı bulundu. İşaretsiz gelenler kişisel ayar veya veri içerebilir.`);const log=sink;
    const go=btn('red','trash-2','',async()=>{const items=found.filter(x=>x.on).map(x=>({Type:x.Type,Target:x.Target}));if(!S.quarantine&&!S.test&&!await ask(tr('Kalıcı olarak silinsin mi?'),tr`${items.length} öğe karantinaya alınmadan silinecek. Klasörler geri getirilemez.`,tr('Kalıcı sil'),true))return;save();body.replaceChildren(log);sink=log;changed=!S.test;const ok=await run(tr('Kalıntılar'),S.quarantine?tr('Karantinaya alınıyor'):tr('Siliniyor'),async()=>{await eng('Remove-Leftovers',{Items:items,Quarantine:S.quarantine,ProgramName:p.title});return true});if(ok)finish()});
    const upd=()=>{const k=found.filter(x=>x.on).length;go.disabled=!k;go.lastChild.textContent=S.quarantine?tr`${k} öğeyi karantinaya al`:tr`${k} öğeyi kalıcı sil`;go.className='btn '+(S.quarantine?'pri':'red')};
    const draw=()=>{body.replaceChildren(h('div',null,found.map(x=>leftRow(x,upd))),h('div',{style:{marginTop:'16px'}},sw(tr('Karantinaya al (sonra geri alabilirsin)'),S.quarantine,e=>{S.quarantine=e.target.checked;upd()})));upd()};
    draw();const all=v=>{found.forEach(x=>x.on=v);draw()};foot.replaceChildren(h('div.l',null,btn('','',tr('Tümünü seç'),()=>all(true)),btn('','',tr('Hiçbiri'),()=>all(false))),btn('','',tr('Silmeden bitir'),()=>{body.replaceChildren(log);sink=log;finish(force?tr('Hiçbir şey silinmedi'):tr('Kalıntılar bırakıldı'))}),go);go.focus()};
  const begin=async()=>{save();changed=!S.test&&(!force||rp);
    if(force){if(rp){const ok=await run(tr('Kalıntılar'),tr('Geri yükleme noktası oluşturuluyor'),()=>eng('New-SafetyPoint'));if(!ok)return;if(!ok.includes(true))return finish(NOPOINT)}return scan()}
    const ok=await run(tr('Kaldırma'),store?tr('Kaldırılıyor'):tr('Programın kendi penceresi açılırsa oradaki adımları izle.'),()=>eng('Invoke-ProgramUninstall',{Program:prog(),RestorePoint:rp}));if(!ok)return;if(!ok.includes(true))return finish(NOPOINT);if(store)return finish();
    if(!S.test){const still=await run(tr('Kaldırma'),tr('Kontrol ediliyor'),()=>eng('Test-StillInstalled',{Program:prog()}));if(!still)return;if(still.includes(true)){step(tr('Kaldırma'),tr('Program hâlâ kurulu görünüyor.'));body.prepend(h('div.done.bad',null,ic('triangle-alert'),h('p',null,tr('Kaldırıcının penceresi açıksa önce onu bitir. İptal ettiysen burada dur. Kaldırıcı bozuksa kalıntıları arayıp zorla silebilirsin.'))));foot.replaceChildren(btn('','',tr('Dur'),end),btn('pri','scan-search',tr('Kalıntıları ara'),scan));return}}
    return scan()};
  step(tr('Seçenekler'),force?tr('Kendi kaldırıcısı çalıştırılmadan aranıp silinir.'):store?tr('Tüm kullanıcılardan kaldırılır.'):tr('Önce kendi kaldırıcısı çalışır, sonra kalıntılar aranır.'));
  body.replaceChildren(...[!store&&levels(),sw(tr('Önce Windows geri yükleme noktası oluştur'),rp,e=>rp=e.target.checked)].filter(Boolean));
  foot.replaceChildren(btn('','',tr('Vazgeç'),end),btn('pri',force?'scan-search':'trash-2',force?tr('Kalıntıları ara'):tr('Kaldır'),begin));foot.lastChild.focus()})}
// ---- güncelleme
const notes=r=>en&&r.notesEn&&r.notesEn.length?r.notesEn:r.notes;
const WINGET='winget upgrade utkuince07.RivaUninstaller';
const fresh=()=>S.rels&&S.rels[0]&&S.rels[0].newer?S.rels[0]:null;
/** quiet: kendiliğinden denetim; hata gösterilmez, bulunca bir kez haber verilir. */
async function checkUpdates(quiet){if(S.checking)return;S.checking=true;S.upErr='';if(S.page==='update')render();const had=fresh();
  try{S.rels=(await call('updates')).releases}catch(e){if(!quiet||S.page==='update')S.upErr=e.message}
  S.checking=false;const n=fresh();render();if(quiet&&n&&!had&&S.page!=='update')toast(tr`Riva ${n.version} çıktı. Sol menüden güncelleyebilirsin.`)}
async function installUpdate(n){if($('.veil'))return;const bar=h('i'),pct=h('span.num',null,tr`%${0}`),txt=h('p.dim',{role:'status'},tr('İndiriliyor. Bitince Riva kapanıp yeni sürümle açılır.')),foot=h('div.df'),m=modal('.sm',h('div.dh',null,h('div',null,h('h2',null,tr`Riva ${n.version} kuruluyor`))),h('div.db',null,h('div.prog',null,h('div.meter',null,bar),pct),txt),foot);
  onProgress=p=>{bar.style.width=p+'%';pct.textContent=tr`%${p}`;if(p>=100)txt.textContent=tr('Doğrulanıyor ve yerine konuyor.')};
  try{await call('update');onProgress(100);txt.textContent=tr('Yeni sürüm açılıyor.')}
  catch(e){const x=()=>m.close();m.v.onEsc=x;m.d.querySelector('h2').textContent=tr('Güncellenemedi');m.d.querySelector('.db').replaceChildren(h('p',{role:'alert'},e.message),h('p.dim',{style:{marginTop:'8px'}},tr('Şu anki sürümün çalışmaya devam ediyor.')));foot.replaceChildren(btn('','',tr('Kapat'),x),btn('pri','globe',tr('Siteden indir'),()=>{call('site');x()}));foot.lastChild.focus()}
  onProgress=null}
// ---- işlemler
const ext=(f,l)=>l.includes(f.path.split('.').pop().toLowerCase());
const BIG={all:[tr('Tümü'),()=>true],own:[tr('Silebileceklerin'),f=>f.own],video:[tr('Video'),f=>ext(f,['mp4','mkv','avi','mov','wmv','webm','m4v','ts','flv'])],pack:[tr('Arşiv ve kurulum'),f=>ext(f,['zip','rar','7z','iso','img','exe','msi','cab','gz','tar','xz'])]};
async function scanBig(){if(S.scanning)return;S.scanning=true;render();await work(async()=>{S.big=await call('bigFiles')});S.scanning=false;if(S.page==='big')render()}
async function delBig(f,n){if(S.test)return toast(tr('Deneme modu açık, değişiklik yapılmadı.'));if(!await ask(tr('Dosya silinsin mi?'),tr`${n} (${bytes(f.bytes)}) Geri Dönüşüm Kutusu'na taşınacak. Yer açılması için kutuyu sonra boşalt.`,tr('Sil'),true))return;
  await work(async()=>{if(await call('bigDelete',{path:f.path})){S.big.files=S.big.files.filter(x=>x!==f);toast(tr`${n} Geri Dönüşüm Kutusu'nda.`)}else toast(tr('Dosya silinmedi. Açık bir program kullanıyor olabilir.'))});render()}
async function startTrace(pick){if(S.test)return toast(tr('Deneme modu açık, değişiklik yapılmadı.'));const f=pick?await call('pickSetup'):'';if(pick&&!f)return;toast(tr('Bilgisayarın şu anki hali not ediliyor.'));
  await work(async()=>{const ok=(await eng('Start-InstallTrace',{File:f})).includes(true);await loadTrace();toast(!ok?tr('Kurulum başlatılamadı. Ayrıntı günlük klasöründe.'):pick?tr('Kurulum açıldı.'):tr('Takip başladı, şimdi programı kur.'))});render()}
async function endTrace(){let r;await work(async()=>{r=(await eng('Complete-InstallTrace'))[0]});if(!r)return render();if(!r.Count){toast(tr('Eklenen bir şey bulunamadı. Kurulum bitince yeniden bas.'));return render()}toast(r.Program?tr`${r.Program}: ${r.Count} iz kaydedildi.`:tr`${r.Count} iz kaydedildi.`);await refreshAll()}
async function dropTrace(x){if(S.test)return toast(tr('Deneme modu açık, değişiklik yapılmadı.'));if(!await ask(x.Id==='bekleyen'?tr('Takip iptal edilsin mi?'):tr('Kayıt silinsin mi?'),tr('Program ve dosyaları yerinde kalır, yalnızca Riva\'nın notu silinir.'),x.Id==='bekleyen'?tr('Takibi iptal et'):tr('Kaydı sil')))return;await work(async()=>{await eng('Remove-InstallTrace',{Id:x.Id});await loadTrace()});render()}
function showTrace(x,n){const m=modal('',h('div.dh',null,h('div',null,h('h2.el',null,n),h('p.dim',null,tr`Kurulum sırasında eklenen ${x.Count} öğe`))),h('div.db',null,x.Items.map(i=>h('div.lo',null,h('b',null,TYPE[i.Type]||say(i.Type)),h('span',null,i.Target)))),h('div.df',null,btn('pri','',tr('Kapat'),()=>m.close())));m.v.onEsc=()=>m.close()}
async function remind(on){if(S.test)toast(tr('Deneme modu açık, değişiklik yapılmadı.'));else await work(async()=>{S.remind=await call('remind',{on});toast(S.remind!==on?tr('Değiştirilemedi. Ayrıntı günlük klasöründe.'):on?tr('Hatırlatma açık.'):tr('Hatırlatma kapalı.'))});render()}
const language=()=>{S.lang=en?'tr':'en';return save().then(()=>call('reload'))};
async function removeCatalog(){const s=S.catalog.filter(c=>c.on);let t=tr('Tüm kullanıcılardan kaldırılacak:')+'\n\n'+s.map(c=>'• '+say(c.Name)).join('\n');
  if(s.some(c=>c.Id==='Edge')){const o=await work(()=>eng('Test-OtherBrowser'));if(!o)return;if(!o.includes(true))t+='\n\n'+tr('Başka tarayıcı bulunamadı. Önce Firefox veya Chrome kurmazsan internete giremezsin.')}
  if(!S.test&&!await ask(tr`${s.length} uygulama kaldırılsın mı?`,t,tr('Kaldır'),true))return;
  await runDialog(tr('Kaldırılıyor'),s.map(c=>say(c.Name)).join(', '),()=>eng('Invoke-CatalogRemoval',{Ids:s.map(c=>c.Id),Block:S.block!==false,RestorePoint:S.rp!==false}));if(!S.test){await refreshAll();go('windows')}}
async function undoBlocks(){if(!S.test&&!await ask(tr('Engeller geri alınsın mı?'),tr('Windows bu uygulamaları yeniden kurabilir hale gelir. Silinen uygulamalar kendiliğinden geri yüklenmez.'),tr('Geri al')))return;await runDialog(tr('Engeller geri alınıyor'),'',()=>eng('Undo-Blocks'))}
async function toggleAuto(x,on){await work(async()=>{const ok=(await eng('Set-Autorun',{Approved:x.Approved,Name:x.Name,Enabled:on})).includes(true);if(S.test)toast(tr('Deneme modu açık, değişiklik yapılmadı.'));else if(ok){x.Enabled=on;toast(on?tr`${x.Name} açılışta başlayacak.`:tr`${x.Name} artık açılışta başlamayacak.`)}else toast(tr('Değiştirilemedi. Ayrıntı günlük klasöründe.'))});render()}
async function cleanJunk(){const s=S.junk.filter(x=>x.on);if(!S.test&&!await ask(tr('Dosyalar silinsin mi?'),s.map(x=>'• '+say(x.Name)+': '+bytes(x.Bytes)).join('\n')+'\n\n'+tr('Bu dosyalar karantinaya alınmaz.'),tr('Temizle')))return;await runDialog(tr('Temizleniyor'),'',()=>eng('Clear-Junk',{Ids:s.map(x=>x.Id)}));await work(async()=>{await loadJunk();await loadDisk();render()})}
async function quarAct(fn,ids,k){const del=fn==='Clear-Quarantine';if(!S.test&&!await ask(del?tr('Kalıcı olarak silinsin mi?'):tr('Geri yüklensin mi?'),del?tr`${k} kalıntıları tamamen silinecek ve geri getirilemeyecek.`:tr`${k} için saklanan ${ids.length} öğe eski yerine konacak.`,del?tr('Kalıcı sil'):tr('Geri yükle'),del))return;await runDialog(del?tr('Siliniyor'):tr('Geri yükleniyor'),k,()=>eng(fn,{Ids:ids}));await work(async()=>{await loadQuar();render()})}
async function hunt(){const e=await call('hunt').catch(()=>'?'),b=low(e);let r;
  if(!e)r={t:tr('Riva penceresine bıraktın'),s:tr('Nişanı başka bir programın penceresine sürükle.')};else if(e==='?')r={t:tr('Bu pencere okunamadı'),s:tr('Windows tarafından korunuyor olabilir.')};
  else if(/^[a-z]:\\windows\\/i.test(e))r={t:tr('Bu, Windows\'un bir parçası'),s:tr('Mağaza uygulamasıysa Programlar sayfasından kaldırabilirsin.')};
  else{const p=S.programs.filter(x=>x.Location&&b.startsWith(low(x.Location)+'\\')).sort((a,c)=>c.Location.length-a.Location.length)[0];if(p)r={t:p.title,s:e,p};else{S.force={name:e.split('\\').pop().replace(/\.exe$/i,''),folder:e.slice(0,e.lastIndexOf('\\'))};r={t:tr('Kurulu programlar listesinde yok'),s:tr('Adını ve klasörünü yandaki kutulara yazdım.')}}}
  S.hunt=r;render()}
async function forceCustom(){const n=S.force.name.trim(),f=S.force.folder.trim().replace(/^"|"$/g,'').replace(/\\+$/,'');if(n.length<3&&!f)return toast(tr('Program adını (en az 3 harf) yaz ya da klasörünü seç.'));if(f&&!await call('exists',{path:f}))return toast(tr('Bu klasör bulunamadı.'));
  const p=S.programs.find(x=>!isStore(x)&&(f?low(x.Folder)===low(f):low(x.title)===low(n)))||{Name:n||f.split('\\').pop(),title:n||f.split('\\').pop(),Publisher:'',Kind:'Masaüstü',Folder:f,Uninstall:'',Quiet:'',Key:'',KeyName:''};wizard([p],true)}
// ---- hızlı komut
function palette(){if($('.veil'))return;let at=0,res=[];const inp=h('input',{placeholder:tr('Program ara ya da ne yapmak istediğini yaz'),'aria-label':tr('Hızlı komut')}),box=h('div.pres',{role:'listbox'}),m=modal('',inp,box);m.v.classList.add('pal');m.v.onEsc=()=>m.close();m.v.addEventListener('mousedown',e=>e.target===m.v&&m.close());
  const acts=[...Object.keys(PAGES).map(k=>({t:PAGES[k][0],s:tr('Sayfa'),i:PAGES[k][1],f:()=>go(k)})),{t:S.dark?tr('Açık temaya geç'):tr('Koyu temaya geç'),s:tr('Ayar'),i:S.dark?'sun':'moon',f:()=>theme(!S.dark)},{t:S.test?tr('Deneme modunu kapat'):tr('Deneme modunu aç'),s:tr('Ayar'),i:'flask-conical',f:()=>setTest(!S.test)},{t:en?'Türkçe kullan':'Use English',s:tr('Ayar'),i:'languages',f:language},{t:tr('Programları yenile'),s:tr('İşlem'),i:'refresh-cw',f:refreshAll},{t:tr('Günlük klasörünü aç'),s:tr('İşlem'),i:'folder-open',f:()=>call('openData')}];
  const draw=()=>{const q=low(inp.value.trim()),P=S.programs.filter(p=>q&&low(p.title).includes(q)).sort((a,b)=>low(a.title).indexOf(q)-low(b.title).indexOf(q)).slice(0,7).map(p=>({t:p.title,s:tr('Kaldır'),p,f:()=>wizard([p],p.Broken)}));res=[...P,...acts.filter(a=>low(a.t).includes(q))];at=Math.min(at,Math.max(0,res.length-1));box.replaceChildren(...(res.length?res.map((r,k)=>h('button.pi',{role:'option','aria-selected':String(k===at),tabIndex:-1,onclick:()=>{m.close();r.f()}},r.p?app(r.p):ic(r.i),h('span.el',null,r.t),h('span.dim',null,r.s))):[empty('search-x',tr('Eşleşen bir şey yok.'))]))};
  inp.addEventListener('input',()=>{at=0;draw()});inp.addEventListener('keydown',e=>{const d=e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0;if(d&&res.length){e.preventDefault();at=(at+d+res.length)%res.length;draw();box.children[at].scrollIntoView({block:'nearest'})}if(e.key==='Enter'&&res[at]){e.preventDefault();m.close();res[at].f()}});draw();inp.focus()}
addEventListener('keydown',e=>{if(e.key==='Escape'){const v=[...document.querySelectorAll('.veil')].pop();if(v&&v.onEsc)v.onEsc();else if(!v&&S.marked.size){S.marked.clear();render()}}if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();palette()}if(e.ctrlKey&&e.key.toLowerCase()==='f'&&!$('.veil')){e.preventDefault();S.page='programs';render();$('#q').select()}
  if(e.key==='Tab'){const v=[...document.querySelectorAll('.veil')].pop();if(!v)return;const f=[...v.querySelectorAll('button,input,select')].filter(x=>!x.disabled&&x.tabIndex>=0);if(!f.length)return e.preventDefault();const a=f[0],b=f[f.length-1];if(e.shiftKey&&(document.activeElement===a||!v.contains(document.activeElement))){e.preventDefault();b.focus()}else if(!e.shiftKey&&document.activeElement===b){e.preventDefault();a.focus()}}});
function theme(d,quiet){S.dark=d;document.documentElement.dataset.theme=d?'dark':'light';$('#dark').checked=d;call('theme',{dark:d}).catch(()=>{});if(!quiet)save();render()}
function setTest(v){S.test=v;$('#test').checked=v;render()}
(async()=>{if(en)for(const e of document.querySelectorAll('[data-t]')){if(e.ariaLabel)e.setAttribute('aria-label',tr(e.ariaLabel));else e.textContent=tr(e.textContent)}$('#lng').append(ic('languages'),en?'Türkçe':'English');$('#lng').onclick=language;$('#kb').prepend(ic('search'));$('#kb').onclick=palette;$('#dark').onchange=e=>theme(e.target.checked);$('#test').onchange=e=>setTest(e.target.checked);$('.test').prepend(ic('flask-conical'));
  try{const s=JSON.parse(await call('load')||'{}');if(typeof s.dark==='boolean')S.dark=s.dark;if(typeof s.quarantine==='boolean')S.quarantine=s.quarantine;if([1,2,3].includes(s.level))S.level=s.level;if(typeof s.notify==='boolean')S.notify=s.notify}catch{}
  try{const a=await call('about');S.ver=a.version;S.winget=!!a.winget;if(a.from&&a.from!==a.version)toast(tr`Riva ${a.version} sürümüne güncellendi.`)}catch{}
  const auto=()=>S.notify&&checkUpdates(true);setTimeout(auto,5000);setInterval(auto,6*36e5);
  theme(S.dark,true);await work(async()=>{await soft(loadDisk);await soft(async()=>{S.remind=await call('remind')});await loadPrograms();for(const f of[loadAuto,loadQuar,loadTrace,loadJunk])await soft(f)})})();
