// Site, telefon denemesinde sayfa açmak için yalnızca bunu çağırır.
window.jump=k=>{if(!S.apps)return false;document.querySelectorAll('.veil').forEach(v=>v.close());S.marked.clear();
if(k==='bulk'){S.sort='size';go('apps','all');mine().sort(SORT.size[1]).filter((a,i)=>[0,3,6].includes(i)).forEach(a=>S.marked.add(a.pkg));render()}
else if(k==='sys'){go('apps','sys');detail(S.apps.find(a=>a.pkg==='com.uretici.asistan'))}else go(k);return true};
