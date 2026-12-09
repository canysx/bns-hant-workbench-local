export function referenceFamily(alias){
 if(typeof alias!=='string')return '';
 const pos=Math.max(alias.lastIndexOf('.'),alias.lastIndexOf('_'));
 const family=pos>=0?alias.slice(0,pos+1):'';
 return family.length>=8&&family.split(/[._]/).filter(Boolean).length>=2?family:'';
}
export function collectReferences(records,inherited,items,cache=new Map()){
 const families=[...new Set(items.map(item=>referenceFamily(item.alias)).filter(Boolean))];
 const wanted=new Map(families.filter(family=>!cache.has(family)).map(family=>[family,[]]));
 const selected=new Set(items.map(item=>item.index));
 if(wanted.size){
  for(const row of records){
   const family=referenceFamily(row.alias),list=wanted.get(family);
   if(!list||list.length>=3||selected.has(row.index))continue;
   const translated=inherited.get(row.index);
   if(typeof translated!=='string'||!/[\u3400-\u9fff]/.test(translated)||!/[\uac00-\ud7af]/.test(row.source))continue;
   const plain=value=>value.replace(/<[^>]*>/g,' ').trim().slice(0,500);
   list.push({korean:plain(row.source),chinese:plain(translated)});
   if([...wanted.values()].every(list=>list.length>=3))break;
  }
  for(const [family,list] of wanted)cache.set(family,list);
 }
 return items.map(item=>({...item,references:cache.get(referenceFamily(item.alias))||[]}));
}
