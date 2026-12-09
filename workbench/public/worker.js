import {PAGE_SIZE,automaticTexts,batchJSONRows,prepareBatchRows} from './translation-workflow.js?v=24';
import {collectReferences} from './ai-references.js?v=19';
const sha256 = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const plain = text => text.replace(/<[^>]*>/g,'');
import {validateFormattedText} from './formatting.js?v=15';
import './vendor/aes.js';
import {signDat} from './dat-signature.js?v=13';
import {preparedSuggestion} from './prepared-ai.js?v=8';
import {openFile,compare,validatePackages,writeBin,writeDat,validateText,visibleText,translationSegments,applyKoreanTranslation} from './bns.js?v=20';
import {zipSync,unzipSync,strToU8,strFromU8} from './vendor/fflate.js';
let current=null,result=null,fresh=null,oldBytes=null,newBytes=null;
let inheritedTranslations = new Map();
let inputHashes = null;
let aiReferenceCache = new Map();
const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('wz-bns-workbench',1);q.onupgradeneeded=()=>{q.result.createObjectStore('tasks',{keyPath:'id'});q.result.createObjectStore('files');};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
function tx(store,mode,action){return new Promise((resolve,reject)=>{const t=db.transaction(store,mode),q=action(t.objectStore(store));let value;q.onsuccess=()=>value=q.result;t.oncomplete=()=>resolve(value);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
const get=(store,key)=>tx(store,'readonly',s=>s.get(key));
const put=(store,value,key)=>tx(store,'readwrite',s=>key===undefined?s.put(value):s.put(value,key));
function progress(message,percent){postMessage({type:'progress',message,percent});}
function metadata(){return{...current,done:result.rows.filter(r=>r.translation).length,pending:result.rows.length};}
async function save(){current.updated=new Date().toISOString();await put('tasks',metadata());}
async function load(bytesOld,bytesNew){inputHashes=null;aiReferenceCache=new Map();if(current)delete current.githubPublication;progress('正在解包旧文件，建立中文翻译字典…',18);let old=openFile(bytesOld,current.oldName,true);progress('正在解析新版文件与完整编号…',48);fresh=openFile(bytesNew,current.newName);progress('以新版为准，按 alias 匹配旧中文…',75);validatePackages(old,fresh);result=compare(old,fresh,current.includeUntranslated);old=null;
inheritedTranslations = new Map(result.translations);
for (const [index, text] of current.edits) {
  if (typeof text !== 'string' || !fresh.records[index]) continue;
  result.translations.set(index, text);
  const row = result.rows.find(row => row.index === index);
  if (row) row.translation = text;
}current.lang='繁体中文';current.stats=result.stats;current.signed=fresh.dat?.version===3;await save();progress('合并完成，原始文件未改动',100);return metadata();}
function publicRow(r){return{...r,suggestion:current.suggestions?.[r.index]||null,oldText:visibleText(r.old).trim(),segments:translationSegments(r.source,r.translation)};}
function filtered(q={}){const term=(q.search||'').toLowerCase();return result.rows.filter(r=>(!q.kind||r.kind===q.kind)&&(!q.category||r.category===q.category)&&(!q.status||(q.status==='done'?!!r.translation:!r.translation))&&(!term||[r.alias,r.id,r.source,r.old,r.translation].some(s=>s.toLowerCase().includes(term))));}
function chinesePage(query = {}, page = 0) {
  const term = (query.search || '').toLowerCase();
  const rows = [];
  const categories = {};
  let count = 0;
  const start = Math.max(0, Number(page) || 0) * PAGE_SIZE;
  const edited = new Set(current.edits.map(([index]) => index));
  for (const record of fresh.records) {
    const text = result.translations.get(record.index) ?? record.source;
    if (!/[\u3400-\u9fff]/.test(visibleText(text))) continue;
    const category = record.alias.includes('.') ? record.alias.split('.')[0] : '自由文本';
    categories[category] = (categories[category] || 0) + 1;
    if (query.category && category !== query.category) continue;
    if (term && ![record.alias, record.id, text, record.source].some(value => value.toLowerCase().includes(term))) continue;
    if (count >= start && rows.length < PAGE_SIZE) {
      rows.push({
        index: record.index, alias: record.alias, id: record.id, category,
        source: record.source, translation: text, kind: 'chinese',
        edited: edited.has(record.index)
      });
    }
    count++;
  }
  return {rows, count, categories, task: metadata()};
}

async function editChinese(index, text) {
  const record = fresh.records[index];
  if (!record || typeof text !== 'string') throw Error('找不到要修改的文本。');
  const reference = inheritedTranslations.get(index) ?? record.source;
  validateFormattedText(reference, text);
  const edits = new Map(current.edits);
  if (text === reference) {
    edits.delete(index);
    if (inheritedTranslations.has(index)) result.translations.set(index, reference);
    else result.translations.delete(index);
  } else {
    edits.set(index, text);
    result.translations.set(index, text);
  }
  const pending = result.rows.find(row => row.index === index);
  if (pending) pending.translation = edits.has(index) ? text : '';
  current.edits = [...edits];
  await save();
  return metadata();
}

function csv(rows){return '\ufeff'+[['index','id','segment','korean','translation'],...rows.flatMap(r=>translationSegments(r.source,r.translation).map(p=>[r.index,r.id,p.index,p.text,p.translation]))].map(row=>row.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(',')).join('\r\n');}

async function buildChangelog(bytes,note=''){
 const edits=new Map(current.edits);
 const changes=[];
 for(const index of [...edits.keys()].sort((a,b)=>a-b)){
  const record=fresh.records[index];if(!record)continue;
  const before=inheritedTranslations.get(index)??record.source,after=edits.get(index);
  if(before===after)continue;
  changes.push({index,id:record.id,alias:record.alias,kind:plain(before)===plain(after)?'样式调整':/[\u3400-\u9fff]/.test(plain(before))?'译文修改':'新增翻译',before,after,source:record.source});
 }
 const snapshot=[...edits].sort(([a],[b])=>a-b);
 const fingerprint=await sha256(new TextEncoder().encode(JSON.stringify({taskId:current.id,inputHashes,edits:snapshot,note:note.trim()})));
 const fileHash=await sha256(bytes);
 const stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 const version=`${stamp}-${fingerprint.slice(0,12)}`;
 const safe=s=>String(s??'').replace(/[\\`*_{}\[\]<>#|]/g,'\\$&').replace(/\r?\n/g,' ');
 const code=s=>{const longest=Math.max(2,...(s.match(/`+/g)||[]).map(x=>x.length));const fence='`'.repeat(longest+1);return `${fence}text\n${s}\n${fence}`;};
 const markdown=`# ${safe(current.name)}\n\n版本：${version}\n\n生成时间：${new Date().toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}（北京时间）\n\n${note.trim()?'## 版本说明\n\n'+safe(note.trim())+'\n\n':''}## 文件与校验\n\n- 汉化文件：local64.dat\n- 原始韩文文件：local64-korean.dat（底板的原始字节）\n- 原始韩文 SHA-256：${inputHashes.new}\n- 汉化文件大小：${bytes.byteLength} 字节\n- SHA-256：${fileHash}\n- 供体：${safe(current.oldName)}\n- 官方韩文底板：${safe(current.newName)}\n\n## 改动范围\n\n本次人工修改相对自动沿用供体译文后的结果。\n\n- 新版文本总数：${current.stats.total}\n- 自动沿用旧中文：${current.stats.reused}\n- 新增编号：${current.stats.added}\n- 旧版独有编号（不导入新版）：${current.stats.deleted}\n- 本次人工修改：${changes.length} 条（包含样式标签变动）\n\n${changes.length?'## 逐条修改\n\n'+changes.map(c=>`### ${safe(c.alias||'无 alias')} · ${c.id}\n\n类型：${c.kind}；记录索引：${c.index}\n\n修改前：\n\n${code(c.before)}\n\n修改后：\n\n${code(c.after)}\n`).join('\n'):'本次没有新增人工修改。\n'}`;
 return {markdown,version,changeCount:changes.length};
}

self.onmessage=async({data:d})=>{try{let value;switch(d.action){case'list':value=(await tx('tasks','readonly',s=>s.getAll())).sort((a,b)=>b.date.localeCompare(a.date));break;
case'create':{current={id:crypto.randomUUID(),name:d.name||'更新汉化',date:new Date().toISOString(),oldName:d.oldName,newName:d.newName,lang:'繁体中文',includeUntranslated:!!d.includeUntranslated,edits:[],stats:{}};oldBytes=new Uint8Array(d.oldBytes);newBytes=new Uint8Array(d.newBytes);value=await load(oldBytes,newBytes);await put('files',{oldBytes,newBytes},current.id);break;}
case'open':{current=await get('tasks',d.id);if(!current)throw Error('任务不存在');const f=await get('files',d.id);if(!f)throw Error('任务文件不存在，请重新导入');oldBytes=f.oldBytes;newBytes=f.newBytes;value=await load(oldBytes,newBytes);break;}
case'delete':await tx('tasks','readwrite',s=>s.delete(d.id));await tx('files','readwrite',s=>s.delete(d.id));if(current?.id===d.id){current=result=fresh=oldBytes=newBytes=null;}value=true;break;
case'page':{if(!result)throw Error('请先打开任务');if(d.query?.kind==='chinese'){value=chinesePage(d.query,d.page);break;}const all=filtered(d.query);const categories={};for(const r of result.rows)categories[r.category]=(categories[r.category]||0)+1;value={rows:all.slice((d.page||0)*PAGE_SIZE,(d.page||0)*PAGE_SIZE+PAGE_SIZE).map(publicRow),count:all.length,categories,task:metadata()};break;}
case'editChinese':value=await editChinese(Number(d.index),d.text);break;
case'edit':{const r=result.rows.find(r=>r.index===d.index);if(!r)throw Error('条目不存在');d.text=applyKoreanTranslation(r.source,d.segments);r.translation=d.text;const map=new Map(current.edits);d.text?map.set(d.index,d.text):map.delete(d.index);current.edits=[...map];d.text?result.translations.set(d.index,d.text):inheritedTranslations.has(d.index)?result.translations.set(d.index,inheritedTranslations.get(d.index)):result.translations.delete(d.index);await save();value=metadata();break;}
case'bulk':{if(d.taskId&&d.taskId!==current.id)throw Error('当前任务已变化，请重新打开批量翻译。');d.rows=prepareBatchRows(d.rows,batchJSONRows(result.rows,translationSegments));if(!Array.isArray(d.rows))throw Error('导入内容必须为 JSON 数组');const edits=new Map(current.edits),byIndex=new Map(result.rows.map(r=>[r.index,r]));const changes=[];for(const item of d.rows){const r=byIndex.get(Number(item.index));if(!r)throw Error('找不到条目 index='+item.index);if(item.id!==undefined&&String(item.id)!==r.id)throw Error('编号不匹配：'+item.index);if(!Array.isArray(item.segments))throw Error('请按片段填写译文');const segments=item.segments.map((s,i)=>{if(s.segment!==i)throw Error('片段顺序不正确');return s.translation;});const text=applyKoreanTranslation(r.source,segments);changes.push([r,text]);}for(const[r,text]of changes){if(current.suggestions)delete current.suggestions[r.index];r.translation=text;text?edits.set(r.index,text):edits.delete(r.index);text?result.translations.set(r.index,text):inheritedTranslations.has(r.index)?result.translations.set(r.index,inheritedTranslations.get(r.index)):result.translations.delete(r.index);}current.edits=[...edits];await save();value=metadata();break;}
case'aiPrepared':{const rows=d.index===undefined?filtered(d.query).slice((d.page||0)*PAGE_SIZE,(d.page||0)*PAGE_SIZE+PAGE_SIZE).filter(r=>!r.translation):result.rows.filter(r=>r.index===d.index);current.suggestions??={};const missing=[];let count=0;for(const r of rows){const item={index:r.index,alias:r.alias,oldText:visibleText(r.old).trim(),segments:translationSegments(r.source).map(p=>p.text)};const variant=d.index===undefined?0:(current.suggestions[r.index]?.variant??-1)+1;const suggestion=preparedSuggestion(item,current.lang,variant);if(suggestion){applyKoreanTranslation(r.source,suggestion.texts);current.suggestions[r.index]={...suggestion,date:new Date().toISOString()};count++;}else missing.push(item);}await save();value={count,missing,language:current.lang};break;}
case'batchInput':{const rows=(d.all?result.rows:filtered(d.query).slice((d.page||0)*PAGE_SIZE,(d.page||0)*PAGE_SIZE+PAGE_SIZE)).filter(r=>!r.translation);value={taskId:current.id,rows:batchJSONRows(rows,translationSegments),importRows:batchJSONRows(result.rows,translationSegments),suggestions:rows.filter(r=>current.suggestions?.[r.index]?.origin==='live').map(r=>({index:r.index,suggestions:current.suggestions[r.index].texts}))};break;}
case'aiQueue':{value={taskId:current.id,indices:result.rows.filter(r=>!r.translation).map(r=>r.index)};break;}
case'aiInput':{if(d.taskId&&d.taskId!==current.id)throw Error('当前任务已变化，请重新开始。');const selected=d.indices?new Set(d.indices):null;const rows=selected?result.rows.filter(r=>selected.has(r.index)&&!r.translation):d.index===undefined?filtered(d.query).slice((d.page||0)*PAGE_SIZE,(d.page||0)*PAGE_SIZE+PAGE_SIZE).filter(r=>!r.translation):result.rows.filter(r=>r.index===d.index);value={language:current.lang,items:collectReferences(fresh.records,inheritedTranslations,rows.map(r=>({index:r.index,alias:r.alias,oldText:visibleText(r.old).trim(),segments:translationSegments(r.source).map(p=>p.text)})),aiReferenceCache)};break;}
case'aiApply':{
 if(d.taskId!==current.id)throw Error('当前任务已变化，译文未写入。');
 const byIndex=new Map(result.rows.map(r=>[r.index,r])),seen=new Set();
 if(!Array.isArray(d.items)||!d.items.length)throw Error('AI 返回内容无效');
 const changes=d.items.map(item=>{
  const row=byIndex.get(item.index);
  if(!row||seen.has(item.index))throw Error('AI 条目与当前任务不一致');
  seen.add(item.index);
  if(row.translation)throw Error('条目已完成，本批未覆盖，请继续翻译剩余条目。');
  const texts=automaticTexts({alias:row.alias,segments:translationSegments(row.source).map(p=>p.text)},item.suggestions);
  return {row,text:applyKoreanTranslation(row.source,texts),suggestion:{texts,explanation:item.explanation||'',model:d.model,origin:'live',automatic:true,date:new Date().toISOString()}};
 });
 const previousEdits=current.edits,previousSuggestions=current.suggestions,previousUpdated=current.updated;
 const edits=new Map(current.edits),suggestions={...current.suggestions};
 const previousTranslations=new Map(changes.map(({row})=>[row.index,result.translations.get(row.index)]));
 for(const {row,text,suggestion}of changes){row.translation=text;edits.set(row.index,text);result.translations.set(row.index,text);suggestions[row.index]=suggestion;}
 current.edits=[...edits];current.suggestions=suggestions;
 try{await save();}catch(error){
  current.edits=previousEdits;current.suggestions=previousSuggestions;current.updated=previousUpdated;
  for(const {row}of changes){row.translation='';const previous=previousTranslations.get(row.index);previous===undefined?result.translations.delete(row.index):result.translations.set(row.index,previous);}
  throw error;
 }
 value=metadata();break;
}
case'aiSuggestions':{if(d.taskId&&d.taskId!==current.id)throw Error('当前任务已变化，建议未保存。');if(!Array.isArray(d.items))throw Error('AI 返回内容无效');const changes=[];for(const item of d.items){const r=result.rows.find(r=>r.index===item.index);if(!r)throw Error('AI 条目与当前任务不一致');applyKoreanTranslation(r.source,item.suggestions);changes.push([r.index,{explanation:item.explanation,texts:item.suggestions,model:d.model,origin:'live',date:new Date().toISOString()}]);}current.suggestions??={};for(const[i,suggestion]of changes)current.suggestions[i]=suggestion;await save();value=true;break;}
case'csv':value={bytes:new TextEncoder().encode(csv(filtered(d.query))),name:'剑灵-待译清单.csv',mime:'text/csv'};break;
case'export':{progress('正在把中文写入新版文本表…',30);const b=writeBin(fresh.bin,result.translations);progress('正在重新封装，其他新版文件保持原样…',70);const packed=writeDat(fresh.dat,new Map([[fresh.entry.path,b]]));
progress('正在重新签名并校验导出包…',90);
const out=await signDat(packed,fresh.bytes);
inputHashes??={old:await sha256(oldBytes),new:await sha256(newBytes)};
value={bytes:out,name:(fresh.dat?'local64-已汉化-':'localfile64-已汉化-')+new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'}).replaceAll('-','')+(fresh.dat?'.dat':'.bin'),mime:'application/octet-stream',changelog:await buildChangelog(out,typeof d.note==='string'?d.note.slice(0,4000):'')};
progress('汉化包已生成',100);break;}
case'backup':{progress('正在导出完整任务备份…',50);value={bytes:zipSync({'old.dat':oldBytes,'new.dat':newBytes,'task.json':strToU8(JSON.stringify(current))},{level:0}),name:'剑灵汉化任务-'+current.id.slice(0,8)+'.zip',mime:'application/zip'};break;}
case'restore':{progress('正在读取任务备份…',10);const z=unzipSync(new Uint8Array(d.bytes));if(!z['task.json']||!z['old.dat']||!z['new.dat'])throw Error('不是本工具的完整任务备份');const m=JSON.parse(strFromU8(z['task.json']));if(typeof m.name!=='string'||!Array.isArray(m.edits))throw Error('任务信息无效');current={...m,id:crypto.randomUUID(),date:new Date().toISOString()};oldBytes=z['old.dat'];newBytes=z['new.dat'];value=await load(oldBytes,newBytes);await put('files',{oldBytes,newBytes},current.id);break;}
default:throw Error('未知操作');}postMessage({request:d.request,ok:true,value});}catch(e){postMessage({request:d.request,ok:false,error:e.message||String(e)});}};
postMessage({type:'ready'});
