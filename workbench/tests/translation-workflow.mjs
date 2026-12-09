import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {PAGE_SIZE,automaticTexts,translateAllPending,batchJSONRows,prepareBatchRows} from '../public/translation-workflow.js';
import {batchesFor} from '../public/ai-client.js';
import {translationSegments,applyKoreanTranslation,visibleText} from '../public/bns.js';
assert.equal(PAGE_SIZE,50);
const item={index:1,alias:'Item.Name.New',segments:['새 무기','설명']};
assert.deepEqual(automaticTexts(item,['新武器','說明']),['新武器','說明']);
assert.deepEqual(automaticTexts({...item,alias:'UI.Button'},['新武器','說明']),['新武器','說明']);
assert.throws(()=>automaticTexts(item,['缺一段']),/不完整/);
const saved=new Set();let stop=false,calls=0;
const options={indices:Array.from({length:123},(_,i)=>i),read:async ids=>({items:ids.filter(i=>!saved.has(i)).map(index=>({...item,index}))}),translate:async batch=>{calls++;return {items:batch.map(r=>({index:r.index,suggestions:['新武器','說明']}))};},apply:async out=>{for(const r of out.items)saved.add(r.index);},batches:batchesFor,stopped:()=>stop,progress:n=>{if(n===10)stop=true;}};
assert.equal(await translateAllPending(options),10);assert.equal(saved.size,10);assert.equal(calls,2);
stop=false;options.progress=()=>{};options.indices=options.indices.filter(i=>!saved.has(i));
assert.equal(await translateAllPending(options),113);assert.equal(saved.size,123);
// Exercise the real worker handlers with a small task and an in-memory persistence boundary.
let worker=fs.readFileSync(new URL('../public/worker.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'');
worker=worker.slice(0,worker.indexOf('const db='))+worker.slice(worker.indexOf('function progress('));
const posted=[],persisted=[];let failSave=false;
const context={PAGE_SIZE,automaticTexts,batchJSONRows,prepareBatchRows,translationSegments,applyKoreanTranslation,visibleText,collectReferences:(_records,_inherited,rows)=>rows,
 self:{},postMessage:message=>posted.push(message),put:async(_store,data)=>{if(failSave)throw Error('storage full');persisted.push(structuredClone(data));},Date,Map,Set,Array,Number,String,Error,console};
vm.createContext(context);
vm.runInContext(worker+`\nglobalThis.fixture=()=>{current={id:'task-1',edits:[],suggestions:{},lang:'繁体中文'};result={rows:Array.from({length:123},(_,i)=>({index:i,id:String(i),alias:'Item.Name.'+i,source:'새 무기',old:'',category:'Item',kind:'added',translation:i===0?'已完成':''})),translations:new Map([[0,'已完成']])};fresh={records:[]};};`,context);
context.fixture();
const rpc=async(action,args={})=>{await context.self.onmessage({data:{request:1,action,...args}});const r=posted.at(-1);if(!r.ok)throw Error(r.error);return r.value;};
const page0=await rpc('page',{page:0}),page1=await rpc('page',{page:1});assert.equal(page0.rows.length,50);assert.equal(page1.rows[0].index,50);
const queue=await rpc('aiQueue',{query:{search:'not-found'}});assert.equal(queue.indices.length,122);assert.ok(!queue.indices.includes(0));
const output={taskId:'task-1',model:'mock',items:[{index:1,suggestions:['新武器'],explanation:'可核對'}]};
await rpc('aiApply',output);assert.equal(persisted.at(-1).edits[0][1],'新武器');
assert.equal((await rpc('page',{page:0})).rows[1].suggestion.texts[0],'新武器');
await assert.rejects(()=>rpc('aiApply',output),/已完成/);
await assert.rejects(()=>rpc('aiApply',{...output,taskId:'other'}),/任务已变化/);
await assert.rejects(()=>rpc('aiApply',{...output,items:[{index:2,suggestions:['<font>壞標籤']}]}),/标签/);
failSave=true;await assert.rejects(()=>rpc('aiApply',{...output,items:[{index:2,suggestions:['新武器']}]}),/storage full/);failSave=false;
assert.ok((await rpc('aiQueue')).indices.includes(2),'failed persistence must leave the row pending');
assert.equal((await rpc('page',{page:0})).rows[2].translation,'');
await rpc('edit',{index:1,segments:['人工修改（새 무기）']});assert.equal((await rpc('page',{page:0})).rows[1].translation,'人工修改（새 무기）');
console.log('PASS: 50-row pagination, all-task queue ignores filters, exact JSON translation saving, preserved manual editing, cancellation/resume beyond two pages, protected tags, completed-row protection and storage-failure rollback.');

const document=await rpc('batchInput',{all:true,query:{search:'not-found'}});
assert.equal(document.rows.length,121);
assert.equal(document.rows[0].segments[0].korean,'새 무기');
assert.equal(document.rows[0].segments[0].translation,'');
const filled=document.rows.slice(0,2).map(row=>({...row,segments:row.segments.map(part=>({...part,translation:'已翻譯'}))}));
assert.throws(()=>prepareBatchRows(document.rows.slice(0,1),document.rows),/不完整/);
assert.throws(()=>prepareBatchRows([filled[0],filled[0]],document.rows),/重复/);
assert.throws(()=>prepareBatchRows([{...filled[0],id:'wrong'}],document.rows),/id 不匹配/);
assert.throws(()=>prepareBatchRows([{...filled[0],segments:[{segment:0,korean:'다른 원문',translation:'中文'}]}],document.rows),/韩文原文/);
await rpc('aiSuggestions',{taskId:'task-1',model:'mock',items:filled.map(row=>({index:row.index,suggestions:['已翻譯'],explanation:''}))});
assert.ok((await rpc('aiQueue')).indices.includes(filled[0].index),'generating JSON must not adopt translations');
assert.equal((await rpc('batchInput',{all:true})).suggestions.length,2,'saved suggestions remain available when reopening');
await rpc('bulk',{rows:filled,taskId:'task-1'});
assert.equal((await rpc('page',{page:0})).rows.find(row=>row.index===filled[0].index).translation,'已翻譯');
await assert.rejects(()=>rpc('bulk',{rows:filled,taskId:'other'}),/任务已变化/);
console.log('PASS: JSON document covers all pending rows, matching IDs and Korean source, blank/duplicate/mismatched rejection, JSON generation stays separate from adoption, restored AI progress, and exact batch import.');

// JSON content is authoritative: ASCII/full-width parentheses, spacing and Korean remain exactly as supplied.
for (const translation of ['魔性巨蛙服 (마성 거와의)','魔性巨蛙服（마성 거와의）','魔性巨蛙服','  魔性巨蛙服 (마성 거와의)  ']) {
 const rows=[{...document.rows[0],segments:document.rows[0].segments.map(part=>({...part,translation}))}];
 const prepared=prepareBatchRows(rows,document.importRows);
 assert.equal(prepared[0].segments[0].translation,translation);
 assert.equal(prepareBatchRows(prepared,document.importRows)[0].segments[0].translation,translation,'frontend and worker validation must not append text');
}
// Reimport can repair an already-completed entry instead of requiring a new task.
const repairDocument=await rpc('batchInput',{all:true});
assert.ok(!repairDocument.rows.some(row=>row.index===filled[0].index));
const repair=repairDocument.importRows.find(row=>row.index===filled[0].index);
await rpc('bulk',{taskId:'task-1',rows:[{...repair,segments:repair.segments.map(part=>({...part,translation:'修正譯文 (새 무기)'}))}]});
assert.equal((await rpc('page',{page:0})).rows.find(row=>row.index===repair.index).translation,'修正譯文 (새 무기)');
console.log('PASS: Chinese-only and bilingual JSON are unchanged through repeated validation; reimport repairs completed entries without appending Korean.');
