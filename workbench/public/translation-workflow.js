export const PAGE_SIZE = 50;
// Validate the JSON fields without adding or rewriting the user's translation.
export function automaticTexts(item, suggestions) {
  if (!Array.isArray(suggestions) || suggestions.length !== item.segments.length || suggestions.some(text => typeof text !== 'string' || !text.trim())) {
    throw Error('AI 译文片段不完整，本批未保存。');
  }
  return [...suggestions];
}
// Each batch is committed before advancing. Restarting reads only unsaved rows.
export async function translateAllPending({indices, read, translate, apply, batches, stopped, progress}) {
  let completed = 0;
  for (let start = 0; start < indices.length && !stopped(); start += PAGE_SIZE) {
    const input = await read(indices.slice(start, start + PAGE_SIZE));
    for (const batch of batches(input.items)) {
      if (stopped()) return completed;
      const output = await translate(batch);
      await apply(output);
      completed += output.items.length;
      progress(completed, indices.length);
    }
  }
  return completed;
}

export function batchJSONRows(rows, segmenter) {
  return rows.map(row => ({index:row.index,id:row.id,alias:row.alias,segments:segmenter(row.source).map(p=>({segment:p.index,korean:p.text,translation:''}))}));
}
export function prepareBatchRows(rows, expected) {
  if(!Array.isArray(rows)||!rows.length)throw Error('译文必须是非空 JSON 数组。');
  const byIndex=new Map(expected.map(row=>[row.index,row])),seen=new Set();
  return rows.map(item=>{
    const original=byIndex.get(item.index);
    if(!original||seen.has(item.index))throw Error('条目不属于当前任务 或编号重复：'+item.index);
    seen.add(item.index);
    if(String(item.id)!==String(original.id))throw Error('编号 id 不匹配：'+item.index);
    if(!Array.isArray(item.segments)||item.segments.length!==original.segments.length)throw Error('片段数量不匹配：'+item.index);
    const texts=item.segments.map((part,i)=>{
      if(part.segment!==i||(part.korean!==undefined&&part.korean!==original.segments[i].korean))throw Error('韩文原文或片段顺序不匹配：'+item.index);
      return part.translation;
    });
    const translations=automaticTexts({alias:original.alias,segments:original.segments.map(p=>p.korean)},texts);
    return {...original,segments:original.segments.map((part,i)=>({...part,translation:translations[i]}))};
  });
}
