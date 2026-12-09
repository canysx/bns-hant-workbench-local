import {PAGE_SIZE,translateAllPending,prepareBatchRows} from './translation-workflow.js?v=24';
import {GitHubPublisher} from './github-upload.js?v=17';
import {REPOSITORY} from './publication.js?v=16';
import {gameStyles,wrapGameStyle} from './formatting.js?v=15';
import {batchesFor,translateBatch,setApiKey,clearApiKey,hasApiKey,getApiKeyLast4,isValidApiKey,checkApiStatus,getApiModel} from './ai-client.js?v=19';
const $=id=>document.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),fmt=n=>Number(n||0).toLocaleString('en-US');
let worker,request=0,task=null,page=0,pageData=null,kind='',pendingDelete=null,files={old:null,new:null},busy=false;
const calls=new Map();let toastTimer;
function toast(message,error=false){$('toast').textContent=message;$('toast').classList.toggle('error',error);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,error?9000:3500);}
function loading(show,title='正在处理文件'){$('loading').hidden=!show;$('loading-title').textContent=title;busy=show;if(show){$('loading-message').textContent='大型文件可能需要一分钟，请保持页面打开。';$('loading-bar').style.width='5%';}}
function rpc(action,args={},transfer=[]){return new Promise((resolve,reject)=>{const id=++request;calls.set(id,{resolve,reject});worker.postMessage({action,request:id,...args},transfer);});}
function date(s){return new Date(s).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'});}
function switchPage(view){for(const id of ['home','workbench','guide'])$(id).hidden=id!==view;$('breadcrumb').textContent=view==='guide'?'使用说明':view==='workbench'?'翻译工作区':'汉化工作台';$('nav-home').classList.toggle('active',view!=='guide');$('nav-guide').classList.toggle('active',view==='guide');window.scrollTo({top:0});}
async function renderTasks(){const tasks=await rpc('list');$('task-count').textContent=tasks.length;$('task-list').innerHTML=tasks.length?tasks.map(t=>`<article class="task-card"><div class="task-mark">译</div><div class="task-info"><button class="task-title" data-open="${esc(t.id)}">${esc(t.name)}</button><p>${esc(t.oldName)} → ${esc(t.newName)} · ${date(t.date)}</p><div class="task-pills"><span class="pill">沿用中文 ${fmt(t.stats.reused)}</span><span class="pill amber">新增 ${fmt(t.stats.added)}</span><span class="pill gray">待处理 ${fmt(t.pending)}</span></div></div><div class="task-meta"><small>${esc(t.lang)} · ${fmt(t.done)} 条已完成</small><div class="task-actions"><button class="icon-button" title="删除任务" data-delete="${esc(t.id)}">×</button><button class="button subtle small" data-open="${esc(t.id)}">继续翻译 →</button></div></div></article>`).join(''):`<p class="home-summary">还没有任务。选择供体与官方韩文底板，开始第一次比对。</p>`;}
function drawTask(t){task=t;resetGitHubTask();$('detail-title').textContent=t.name;$('detail-subtitle').textContent=`${t.oldName} → ${t.newName} · ${date(t.date)} · ${t.lang}`;const s=t.stats;const cells=[['新版文本总数',s.total,'新版现有主表条目',''],['沿用旧中文',s.reused,s.tableRemap?.length?'按 alias 匹配，已兼容表编号变化':'按新版 alias 匹配','featured'],['新增编号',s.added,'旧字典中没有的编号','amber'],['保留新版原文',s.total-s.reused,'含纯数字与待译文本',''],['旧版独有编号',s.deleted,'已忽略，不加入新版','']];$('stats').innerHTML=cells.map(([label,value,note,cl])=>`<div class="stat-card ${cl}"><span>${label}</span><b>${fmt(value)}</b><small>${note}</small></div>`).join('');$('signature-note').hidden=!t.signed;drawProgress();}
function drawProgress(){const done=task.done||0,total=task.pending||0;$('progress-percent').textContent=(total?Math.round(done/total*100):100)+'%';$('progress-numbers').textContent=`${fmt(done)} / ${fmt(total)} 条已完成`;}
function query(){return{kind,search:$('search').value.trim(),status:$('status-filter').value,category:$('category-filter').value};}
function chineseEntry(row) {
  const state = row.edited ? '已保存修改' : '当前汉化译文';
  return `<article class="entry" data-index="${row.index}">
    <div class="entry-head">
      <div class="entry-badges"><span class="pill">已有中文</span><span class="pill gray">${esc(row.category)}</span></div>
      <span class="entry-id">编号 ${esc(row.id)}</span>
    </div>
    <p class="entry-alias">${esc(row.alias || '无 alias')}</p>
    <details class="chinese-source"><summary>查看底板原文</summary><div class="entry-source">${esc(row.source)}</div></details>
    <div class="entry-translation">
      <label class="entry-label" for="text-${row.index}-chinese">繁中译文</label>
      <div class="format-toolbar" role="group" aria-label="游戏文字样式">
        <label>游戏样式 <select data-font-select aria-label="游戏字体样式">${gameStyles.map(([name,label])=>`<option value="${name}">${label}</option>`).join('')}</select></label>
        <button type="button" class="button subtle small" data-format="${row.index}">应用到选中文字</button>
      </div>
      <p class="format-help">先选中下方文字，再应用颜色或字号。使用游戏内置样式，原有参数标签请保留。</p>
      <textarea id="text-${row.index}-chinese" data-entry-segment="${row.index}" data-edit="${row.index}" aria-label="繁中译文">${esc(row.translation)}</textarea>
    </div>
    <div class="format-preview-label">效果预览 <span>颜色与字号仅供参考，以游戏内显示为准</span></div>
    <div class="format-preview" data-preview="${row.index}" aria-label="游戏文字效果预览"></div>
    <div class="entry-bottom"><span id="saved-${row.index}" class="${row.edited ? 'saved' : ''}">${state}</span>
      <button class="button primary small" data-save="${row.index}">保存修改</button>
    </div>
  </article>`;
}

async function renderPage(){try{if(!await flushEdits())return;const d=await rpc('page',{page,query:query()});pageData=d;task=d.task;drawProgress();const chineseMode=kind==='chinese';for(const id of ['batch','ai-page','ai-all','export-csv','status-filter'])$(id).hidden=chineseMode;
$('editor-help').textContent=chineseMode?'搜索游戏里的繁中文案，修改后保存并重新导出。请保留游戏标签和占位符。':'仅列出需要补译的韩文，标签由程序自动保留';
const labels={untranslated:'供体未译',added:'新增编号',review:'待核对'};$('row-count').textContent=fmt(d.count);$('entries').innerHTML=d.rows.length?d.rows.map(r=>r.kind==='chinese'?chineseEntry(r):`<article class="entry" data-index="${r.index}"><div class="entry-head"><div class="entry-badges"><span class="pill ${r.kind==='added'?'amber':''}">${labels[r.kind]}</span><span class="pill gray">${esc(r.category)}</span></div><span class="entry-id">编号 ${esc(r.alias||r.id)}</span></div>${r.oldText?`<div class="entry-old"><span class="entry-label">旧版文字 · 参考</span>${esc(r.oldText)}</div>`:''}${r.suggestion?`<div class="ai-suggestion"><div class="ai-suggestion-heading"><b>✦ ${r.suggestion.origin==='prepared'?'本批 AI 预生成建议':'AI 建议翻译'}</b><button class="button small ai-adopt" data-adopt="${r.index}">采用建议</button></div><p class="ai-explanation">${esc(r.suggestion.explanation)}</p>${r.suggestion.texts.map(text=>`<p class="ai-translation">${esc(text)}</p>`).join('')}</div>`:''}${r.segments.map(p=>`<div class="entry-translation"><div class="entry-source"><span class="entry-label">待翻译韩文${r.segments.length>1?' · '+(p.index+1):''}</span>${esc(p.text)}</div><label class="entry-label" for="text-${r.index}-${p.index}">中文译文 · ${esc(task.lang)}</label><textarea id="text-${r.index}-${p.index}" data-entry-segment="${r.index}" data-edit="${r.index}" placeholder="输入这段韩文的中文翻译">${esc(p.translation)}</textarea></div>`).join('')}<div class="entry-bottom"><span id="saved-${r.index}" class="${r.translation?'saved':''}">${r.translation?'✓ 已保存':'未翻译时保留新版原文'}</span><div class="entry-actions"><button class="button subtle small" data-ai="${r.index}">${r.suggestion?(r.suggestion.origin==='prepared'?'生成在线 AI 建议':'重新生成 AI 建议'):'AI 翻译'}</button><button class="button primary small" data-save="${r.index}">保存并完成</button></div></div></article>`).join(''):`<div class="empty-state"><div class="empty-icon">✓</div><h3>这个筛选下没有条目</h3><p>试试其他分类或搜索词。</p></div>`;for(const input of $('entries').querySelectorAll('[data-edit]'))updateFormatPreview(input);const currentCategory=$('category-filter').value;$('category-filter').innerHTML='<option value="">全部分类</option>'+Object.entries(d.categories).sort((a,b)=>b[1]-a[1]).map(([k,n])=>`<option value="${esc(k)}">${esc(k)} (${fmt(n)})</option>`).join('');$('category-filter').value=currentCategory;const pages=Math.max(1,Math.ceil(d.count/PAGE_SIZE));$('page-summary').textContent=`共 ${fmt(d.count)} 条 · 每页 ${PAGE_SIZE} 条`;$('page-number').textContent=`${page+1} / ${fmt(pages)}`;$('prev').disabled=page===0;$('next').disabled=page+1>=pages;$('batch').disabled=false;}catch(e){toast(e.message,true);}}
async function openTask(id){loading(true,'正在打开任务');try{drawTask(await rpc('open',{id}));page=0;kind='';resetFilters();switchPage('workbench');await renderPage();}catch(e){toast(e.message,true);}finally{loading(false);}}
function resetFilters(){$('search').value='';$('status-filter').value='';$('category-filter').value='';for(const b of $('kind-tabs').children)b.classList.toggle('active',b.dataset.kind==='');}
function selectFile(which,file){if(!file)return;files[which]=file;$(which+'-description').textContent=`${file.name} · ${(file.size/1048576).toFixed(2)} MB`;$(which+'-zone').classList.add('loaded');}
for(const which of ['old','new']){$(which+'-file').onchange=e=>selectFile(which,e.target.files[0]);const zone=$(which+'-zone');zone.ondragover=e=>{e.preventDefault();zone.classList.add('drag');};zone.ondragleave=()=>zone.classList.remove('drag');zone.ondrop=e=>{e.preventDefault();zone.classList.remove('drag');selectFile(which,e.dataTransfer.files[0]);};}
$('create').onclick=async()=>{if(!files.old||!files.new){toast('请先选择旧版汉化文件和新版游戏文件',true);return;}if(files.old.size>200*1048576||files.new.size>200*1048576){toast('此版本支持每个文件不超过 200 MB',true);return;}loading(true,'正在合并汉化文件');try{const[a,b]=await Promise.all([files.old.arrayBuffer(),files.new.arrayBuffer()]);drawTask(await rpc('create',{oldBytes:a,newBytes:b,oldName:files.old.name,newName:files.new.name,name:$('task-name').value.trim()||new Date().toLocaleDateString('zh-CN',{timeZone:'Asia/Shanghai'})+' 更新汉化',lang:$('language').value,includeUntranslated:$('include-untranslated').checked},[a,b]));page=0;kind='';resetFilters();switchPage('workbench');await renderPage();toast('合并完成，旧版独有编号已忽略');}catch(e){toast(e.message,true);}finally{loading(false);}};
$('task-list').onclick=e=>{const o=e.target.closest('[data-open]'),d=e.target.closest('[data-delete]');if(o)openTask(o.dataset.open);if(d){pendingDelete=d.dataset.delete;$('delete-modal').showModal();}};
$('cancel-delete').onclick=()=>$('delete-modal').close();$('confirm-delete').onclick=async()=>{try{await rpc('delete',{id:pendingDelete});$('delete-modal').close();await renderTasks();toast('任务已删除');}catch(e){toast(e.message,true);}};
$('back').onclick=$('nav-home').onclick=$('guide-back').onclick=async()=>{if(!await flushEdits())return;switchPage('home');await renderTasks();};$('nav-guide').onclick=$('rules').onclick=()=>switchPage('guide');$('kind-tabs').onclick=async e=>{const b=e.target.closest('button');if(!b||!await flushEdits())return;kind=b.dataset.kind;$('category-filter').value='';for(const x of $('kind-tabs').children)x.classList.toggle('active',x===b);page=0;renderPage();};let searchTimer;$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{page=0;renderPage();},250);};for(const id of ['status-filter','category-filter'])$(id).onchange=()=>{page=0;renderPage();};$('prev').onclick=()=>{if(page){page--;renderPage();}};$('next').onclick=()=>{page++;renderPage();};
const editTimers = new Map();
async function saveEntry(index) {
  clearTimeout(editTimers.get(index));
  const inputs = [...document.querySelectorAll(`[data-entry-segment="${index}"]`)];
  if (!inputs.length) return true;
  const row = pageData.rows.find(row => row.index === index);
  const status = $('saved-' + index);
  status.textContent = '保存中…';
  try {
    if (row.kind === 'chinese') {
      task = await rpc('editChinese', {index, text: inputs[0].value});
      row.translation = inputs[0].value;
      row.edited = true;
      status.textContent = '已保存修改';
    } else {
      const segments = inputs.map(input => input.value);
      task = await rpc('edit', {index, segments});
      row.translation = segments.some(text => text.trim()) ? 'saved' : '';
      row.segments.forEach((part, i) => part.translation = segments[i]);
      status.textContent = segments.some(text => text.trim()) ? '✓ 已保存' : '已清空，导出时保留原文';
    }
    status.classList.add('saved');
    editTimers.delete(index);
    drawProgress();
    return true;
  } catch (error) {
    status.textContent = '保存失败';
    status.classList.remove('saved');
    toast(error.message, true);
    return false;
  }
}
$('entries').oninput=e=>{if(!e.target.matches('[data-edit]'))return;updateFormatPreview(e.target);const i=Number(e.target.dataset.edit);clearTimeout(editTimers.get(i));$('saved-'+i).textContent='尚未保存';editTimers.set(i,setTimeout(()=>saveEntry(i),800));};$('entries').onclick=e=>{const format=e.target.closest('[data-format]');if(format){applyFormat(format);return;}const b=e.target.closest('[data-save]'),ai=e.target.closest('[data-ai]'),adopt=e.target.closest('[data-adopt]');if(b)saveEntry(Number(b.dataset.save));if(ai)generateAI(Number(ai.dataset.ai));if(adopt)adoptAI(Number(adopt.dataset.adopt));};$('entries').onkeydown=e=>{if(e.target.matches('[data-edit]')&&(e.metaKey||e.ctrlKey)&&e.key==='Enter'){e.preventDefault();saveEntry(Number(e.target.dataset.edit));}};
async function flushEdits(){for(const[i,t]of editTimers){clearTimeout(t);if(!await saveEntry(i))return false;}editTimers.clear();return true;}
let preparedDownload = null;
function download(file) {
  if (preparedDownload) URL.revokeObjectURL(preparedDownload.url);
  const blob = new Blob([file.bytes], {type: file.mime});
  preparedDownload = {blob, url: URL.createObjectURL(blob), name: file.name};
  for (const id of ['download-link', 'download-again']) {
    const link = $(id);
    link.href = preparedDownload.url;
    link.download = file.name;
    link.hidden = false;
  }
  $('download-name').textContent = file.name;
  $('download-size').textContent = (blob.size / 1000000).toFixed(1) + ' MB';
  $('download-ready-name').textContent = file.name;
  $('download-ready').hidden = false;
  $('download-status').textContent = '';
  $('save-as').hidden = typeof window.showSaveFilePicker !== 'function';
  $('download-modal').showModal();
}
$('download-close').onclick = () => $('download-modal').close();
$('show-download').onclick = () => $('download-modal').showModal();
$('save-as').onclick=async()=>{if(!preparedDownload)return;try{const file=await window.showSaveFilePicker({suggestedName:preparedDownload.name});const stream=await file.createWritable();await stream.write(preparedDownload.blob);await stream.close();$('download-status').textContent='已保存到你选择的位置。';toast('文件已保存');}catch(e){if(e.name==='AbortError'){$('download-status').textContent='已取消保存，文件仍在此处，可以再次下载。';return;}$('download-status').textContent='当前窗口不支持选择位置，请使用“点击下载”，或右键该链接选择“链接另存为”。';}};
async function exportAction(action,title,args={}){if(!await flushEdits())return;loading(true,title);try{await download(await rpc(action,args));toast('文件已生成，请在弹窗中点击下载');}catch(e){toast(e.message,true);}finally{loading(false);}}
$('export-dat').onclick=exportAndPublish;$('export-csv').onclick=()=>exportAction('csv','正在导出待译清单',{query:query()});$('backup').onclick=()=>exportAction('backup','正在备份任务');$('restore').onclick=()=>$('restore-file').click();$('restore-file').onchange=async e=>{const f=e.target.files[0];if(!f)return;loading(true,'正在恢复汉化任务');try{const b=await f.arrayBuffer();drawTask(await rpc('restore',{bytes:b},[b]));page=0;kind='';resetFilters();switchPage('workbench');await renderPage();toast('任务已恢复');}catch(e){toast(e.message,true);}finally{loading(false);e.target.value='';}};
let batchDocument=null,batchStop=false;
function batchMessage(message,error=false){$('batch-file-status').textContent=message;$('batch-file-status').classList.toggle('error',error);}
function batchControls(running){for(const id of ['close-batch','batch-deepseek','batch-file','batch-result','import-batch'])$(id).disabled=running;$('batch-stop').hidden=!running;$('batch-stop').disabled=false;$('batch-stop').textContent='停止生成';}
function writeBatchResults(rows){$('batch-result').value=rows.length?JSON.stringify(rows,null,2):'';$('download-result').disabled=!rows.length;}
async function openBatch(all=false){
 if(busy||aiBusy||!await flushEdits())return;
 try{
  batchDocument=await rpc('batchInput',{all,page,query:query()});
  $('batch-title').textContent=all?'一键翻译 · 全部待译':'批量翻译 · 本页待译';
  $('batch-source').value=JSON.stringify(batchDocument.rows,null,2);
  $('batch-count').textContent=`已整理 ${fmt(batchDocument.rows.length)} 条待译韩文；保留 index、id、segment，在 translation 中填写中文。`;
  const ready=new Map(batchDocument.suggestions.map(item=>[item.index,item.suggestions]));
  const rows=batchDocument.rows.filter(row=>ready.has(row.index)).map(row=>({...row,segments:row.segments.map((part,i)=>({...part,translation:ready.get(row.index)[i]}))}));
  writeBatchResults(rows);batchControls(false);batchMessage(rows.length?`已恢复 ${fmt(rows.length)} 条在线译文，可继续生成或校验导入。`:'选择上传中文 JSON，或直接使用 DeepSeek 翻译。');
  $('batch-modal').showModal();
 }catch(error){toast(error.message,true);}
}
$('batch').onclick=()=>openBatch(false);
$('ai-all').onclick=()=>openBatch(true);
$('close-batch').onclick=()=>$('batch-modal').close();
$('batch-modal').addEventListener('cancel',event=>{if(aiBusy)event.preventDefault();});
$('copy-json').onclick=async()=>{try{await navigator.clipboard.writeText($('batch-source').value);batchMessage('已复制全部待译 JSON。');}catch{batchMessage('无法复制，请从原文框选择并复制。',true);}};
$('copy-prompt').onclick=async()=>{const prompt=`你是剑灵游戏汉化译者。将每个 korean 片段翻译成${task.lang}，保留数字、条件和术语。物品采用中文（韩文原文）。仅返回相同结构的 JSON 数组，保留 index、id、alias、segment、korean，在 translation 填写译文。游戏标签由程序保管，不要添加标签。\n${$('batch-source').value}`;try{await navigator.clipboard.writeText(prompt);batchMessage('已复制翻译提示词和待译 JSON。');}catch{batchMessage('无法复制，请从原文框选择并复制。',true);}};
function downloadBatchJSON(value,name){const link=document.createElement('a'),url=URL.createObjectURL(new Blob([value],{type:'application/json;charset=utf-8'}));link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
$('download-source').onclick=()=>downloadBatchJSON($('batch-source').value,'剑灵-待译韩文.json');
$('download-result').onclick=()=>downloadBatchJSON($('batch-result').value,'剑灵-中文译文.json');
function parseBatchResult(){return JSON.parse($('batch-result').value.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));}
$('import-batch').onclick=async()=>{
 try{const rows=prepareBatchRows(parseBatchResult(),batchDocument.importRows);task=await rpc('bulk',{rows,taskId:batchDocument.taskId});$('batch-modal').close();await renderPage();toast(`已校验并保存 ${fmt(rows.length)} 条译文，可继续逐条核对。`);}
 catch(error){batchMessage(error.message,true);}
};
$('batch-file').onchange=async event=>{
 const file=event.target.files[0];if(!file)return;
 try{if(file.size>10*1048576)throw Error('译文 JSON 文件不能超过 10 MB。');const rows=prepareBatchRows(JSON.parse(await file.text()),batchDocument.importRows);writeBatchResults(rows);batchMessage(`已读取并校验 ${fmt(rows.length)} 条译文，点击“校验并导入”写入任务。`);}
 catch(error){batchMessage(error.message,true);}event.target.value='';
};
$('batch-result').oninput=()=>$('download-result').disabled=!$('batch-result').value.trim();
$('batch-stop').onclick=()=>{batchStop=true;$('batch-stop').disabled=true;$('batch-stop').textContent='本批返回后停止…';};
$('batch-deepseek').onclick=async()=>{
 if(aiBusy||!batchDocument)return;
 const snapshot=batchDocument;let done=0,inputTokens=0,outputTokens=0;
 const results=new Map();
 try{
  if($('batch-result').value.trim())for(const row of prepareBatchRows(parseBatchResult(),snapshot.importRows))results.set(row.index,row);
  const remaining=snapshot.rows.filter(row=>!results.has(row.index));
  if(!remaining.length){batchMessage('当前 JSON 已有全部译文，可以校验并导入。');return;}
  aiBusy=true;busy=true;batchStop=false;batchControls(true);
  batchMessage(`正在使用 DeepSeek 翻译 ${fmt(remaining.length)} 条 JSON 内容，请保持页面打开。`);
  await translateAllPending({indices:remaining.map(row=>row.index),batches:batchesFor,stopped:()=>batchStop,
   read:indices=>rpc('aiInput',{indices,taskId:snapshot.taskId}),translate:batch=>translateBatch(batch),
   apply:async output=>{
    const byIndex=new Map(snapshot.rows.map(row=>[row.index,row]));
    const rows=prepareBatchRows(output.items.map(item=>{const row=byIndex.get(item.index);if(!row)throw Error('AI 返回未知编号');return {...row,segments:row.segments.map((part,i)=>({...part,translation:item.suggestions[i]}))};}),snapshot.rows);
    await rpc('aiSuggestions',{items:output.items,model:output.model,taskId:snapshot.taskId});
    for(const row of rows)results.set(row.index,row);writeBatchResults(snapshot.rows.filter(row=>results.has(row.index)).map(row=>results.get(row.index)));
    done+=rows.length;inputTokens+=output.usage?.inputTokens||0;outputTokens+=output.usage?.outputTokens||0;
   },progress:()=>batchMessage(`已生成 ${fmt(results.size)} / ${fmt(snapshot.rows.length)} 条中文 JSON。${batchStop?'正在停止…':'可随时停止生成。'}`)
  });
  batchMessage(`${batchStop?'已停止':'生成完成'}：${fmt(results.size)} / ${fmt(snapshot.rows.length)} 条中文 JSON。输入 ${fmt(inputTokens)} / 输出 ${fmt(outputTokens)} Token。点击“校验并导入”统一写入任务。`);
 }catch(error){batchMessage(`已保留 ${fmt(results.size)} 条中文 JSON。${error.message}`,true);}
 finally{aiBusy=false;busy=false;batchControls(false);}
};
async function generateAI(index) {
  if (busy || aiBusy) return;
  let completed=0;
  try {
    if (!await flushEdits()) return;
    aiBusy=true;loading(true,'正在使用 DeepSeek 翻译');
    $('loading-message').textContent='仅发送待译片段与必要语境，译文先保存为建议。';
    const input=await rpc('aiInput',{index,page,query:query()});
    const items=index===undefined?input.items.filter(item=>pageData.rows.find(row=>row.index===item.index)?.suggestion?.origin!=='live'):input.items;
    if(!items.length){toast('本页已完成翻译或已有在线建议，可逐条查看或重新生成。');return;}
    const batches=batchesFor(items);
    let inputTokens=0,outputTokens=0;
    for(const batch of batches){
      $('loading-message').textContent=`正在翻译 ${completed+1}–${completed+batch.length} / ${items.length} 条，请保持页面打开。`;
      const result=await translateBatch(batch);
      await rpc('aiSuggestions',{items:result.items,model:result.model});
      completed+=result.items.length;inputTokens+=result.usage?.inputTokens||0;outputTokens+=result.usage?.outputTokens||0;
      $('loading-bar').style.width=Math.round(completed/items.length*100)+'%';
    }
    $('ai-service-status').textContent=`已生成 ${completed} 条在线建议 · 本次输入 ${fmt(inputTokens)} / 输出 ${fmt(outputTokens)} Token · 点击采用后写入译文`;
    await renderPage();
    toast(`已生成 ${completed} 条 DeepSeek 翻译建议，请核对后采用。`);
  } catch (error) {
    if(completed)await renderPage();
    toast((completed?`已保留前 ${completed} 条建议。`:'')+error.message, true);
  } finally {aiBusy=false;loading(false);}
}
let aiBusy=false;
async function refreshAIStatus(){
 try{
  const {ok,data}=await checkApiStatus();
  const model=data?.model||'deepseek-chat';
  if(hasApiKey()){$('ai-service-status').textContent=`在线翻译已就绪 · 已设置 DeepSeek 密钥（…${getApiKeyLast4()}）· ${getApiModel()} · 已启用剑灵术语规范 v1`;$('deepseek-key-state').textContent=`已设置（…${getApiKeyLast4()}）`;}
  else if(ok&&data.configured){$('ai-service-status').textContent=`在线翻译已就绪 · ${model} · 已启用剑灵术语规范 v1（密钥来自服务端环境变量）`;$('deepseek-key-state').textContent='密钥来自服务端环境变量';}
  else {$('ai-service-status').textContent='在线翻译尚未配置，请点“设置 DeepSeek 密钥”输入自己的 key，或在服务端配置环境变量。';$('deepseek-key-state').textContent='未设置密钥';}
 }catch{$('ai-service-status').textContent='暂时无法检查翻译服务，点击翻译时会重新连接。';}
}
refreshAIStatus();
function adoptAI(index){const row=pageData.rows.find(r=>r.index===index);if(!row?.suggestion)return;const inputs=[...document.querySelectorAll(`[data-entry-segment="${index}"]`)];inputs.forEach((input,i)=>input.value=row.suggestion.texts[i]||'');$('saved-'+index).textContent='已采用建议，保存中…';saveEntry(index);}
$('ai-page').onclick=()=>generateAI();
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue='';}});
try{worker=new Worker(new URL('./worker.js?v=24',import.meta.url),{type:'module'});worker.onmessage=({data:d})=>{if(d.type==='progress'){$('loading-message').textContent=d.message;$('loading-bar').style.width=d.percent+'%';return;}if(d.type==='ready'){renderTasks();return;}const c=calls.get(d.request);if(c){calls.delete(d.request);d.ok?c.resolve(d.value):c.reject(Error(d.error));}};worker.onerror=()=>{for(const c of calls.values())c.reject(Error('后台处理失败，可能是文件过大或浏览器内存不足。请刷新重试。'));calls.clear();loading(false);toast('后台线程未能启动或已中断，请使用最新版 Chrome / Edge 重试',true);};}catch(e){toast('当前浏览器不能启动文件处理线程：'+e.message,true);}

function updateFormatPreview(input){
 const preview=input.closest('.entry').querySelector('[data-preview]');if(!preview)return;
 const fragment=document.createDocumentFragment(),stack=[fragment];
 for(const part of input.value.split(/(<[^>]*>)/g)){
  if(!part)continue;
  if(/^<font\b/i.test(part)){
   const span=document.createElement('span'),name=part.match(/name="([^"]*)"/i)?.[1],style=gameStyles.find(s=>s[0]===name);
   if(style){span.style.color=style[2];span.style.fontSize=style[3]+'px';}
   stack.at(-1).append(span);stack.push(span);
  }else if(/^<\/font\s*>$/i.test(part)){if(stack.length>1)stack.pop();}
  else if(/^<br\s*\/?>$/i.test(part))stack.at(-1).append(document.createElement('br'));
  else if(/^<arg\b/i.test(part)){const span=document.createElement('span');span.className='preview-arg';span.textContent='〔游戏参数〕';stack.at(-1).append(span);}
  else if(!part.startsWith('<'))stack.at(-1).append(document.createTextNode(part));
 }
 preview.replaceChildren(fragment);
}
function applyFormat(button){
 const entry=button.closest('.entry'),input=entry.querySelector('[data-edit]');
 try{
  const result=wrapGameStyle(input.value,input.selectionStart,input.selectionEnd,entry.querySelector('[data-font-select]').value);
  input.value=result.text;input.focus();input.setSelectionRange(result.start,result.end);
  input.dispatchEvent(new Event('input',{bubbles:true}));
 }catch(error){toast(error.message,true);}
}

let githubPublisher=null,publicationFile=null,publishing=false;
try{$('github-auto').checked=localStorage.getItem('bns-github-auto')!=='off';}catch{}
$('github-auto').onchange=()=>{try{localStorage.setItem('bns-github-auto',$('github-auto').checked?'on':'off');}catch{}};
$('github-settings').onclick=()=>{$('github-setup-status').textContent='';$('github-modal').showModal();};
$('github-close').onclick=()=>{$('github-token').value='';$('github-modal').close();};
$('github-modal').addEventListener('close',()=>{$('github-token').value='';});
$('github-disconnect').onclick=()=>{githubPublisher=null;$('github-connection').textContent='已断开上传授权';$('github-disconnect').hidden=true;};
$('github-connect').onclick=async()=>{
 const button=$('github-connect');button.disabled=true;
 try{
  const publisher=new GitHubPublisher($('github-token').value.trim());$('github-token').value='';
  $('github-setup-status').textContent='正在验证目标仓库…';await publisher.connect();
  githubPublisher=publisher;$('github-connection').textContent='上传授权已就绪（当前页面）';$('github-disconnect').hidden=false;
  $('github-modal').close();toast('已连接目标仓库，生成汉化包后可自动上传');
 }catch(error){$('github-setup-status').textContent=error.message;}finally{button.disabled=false;$('github-token').value='';}
};
function openDeepSeekModal(){$('deepseek-setup-status').textContent='';$('deepseek-key').value='';$('deepseek-model').value=getApiModel();$('deepseek-modal').showModal();}
$('deepseek-settings').onclick=openDeepSeekModal;
$('batch-deepseek-settings').onclick=()=>{$('batch-modal').close();openDeepSeekModal();};
$('deepseek-close').onclick=()=>{$('deepseek-key').value='';$('deepseek-modal').close();};
$('deepseek-modal').addEventListener('close',()=>{$('deepseek-key').value='';});
$('deepseek-save').onclick=async()=>{
 const key=$('deepseek-key').value.trim(),model=$('deepseek-model').value;
 if(!isValidApiKey(key)){$('deepseek-setup-status').textContent='密钥格式不正确，应以 sk- 开头。请重新粘贴。';return;}
 setApiKey(key,model);$('deepseek-key').value='';
 $('deepseek-setup-status').textContent='正在检查…';
 const {ok,data}=await checkApiStatus();
 if(ok&&data.configured){$('deepseek-modal').close();refreshAIStatus();toast(`已设置 DeepSeek 密钥（…${getApiKeyLast4()}），仅保留在当前页面内存。`);}
 else {$('deepseek-setup-status').textContent='服务端未确认密钥已配置，请确认本地服务正在运行后重试。';clearApiKey();}
};
$('deepseek-clear').onclick=()=>{clearApiKey();$('deepseek-key').value='';$('deepseek-setup-status').textContent='已清除密钥。';refreshAIStatus();};
function resetGitHubTask(){
 publicationFile=null;$('github-note').value='';$('github-retry').hidden=true;$('github-report').hidden=true;
 $('github-version').hidden=!task?.githubPublication;
 if(task?.githubPublication){showGitHubVersion(task.githubPublication);$('github-result').textContent='上次成功上传：'+task.githubPublication.version;}
 else $('github-result').textContent='生成后将保留本地下载，并尝试上传到仓库。';
}
function showGitHubVersion(receipt){
 if(!/^[a-f0-9]{40}$/.test(receipt.commit)||!/^versions\/[\wTZ.-]+$/.test(receipt.directory))return;
 const link=$('github-version');link.href=`https://github.com/${REPOSITORY}/tree/${receipt.commit}/${receipt.directory}`;link.hidden=false;
}
async function exportAndPublish(){
 if(publishing||busy||!await flushEdits())return;
 const automatic=$('github-auto').checked;loading(true,'正在生成汉化包');
 try{
  const file=await rpc('export',{publication:true,note:$('github-note').value});publicationFile=file;
  $('github-retry').hidden=false;$('github-report').hidden=false;$('github-version').hidden=true;
  if(automatic){
   if(githubPublisher)await publishPrepared();
   else{$('github-result').textContent='汉化包已生成，但尚未上传：请设置上传授权后点击“重试上传”。';toast('文件已生成，GitHub 尚未授权',true);}
  }else $('github-result').textContent='汉化包已生成，自动上传已关闭。可点击“上传当前版本”。';
  $('github-retry').textContent=automatic?'重试上传':'上传当前版本';
  download(file);
 }catch(error){toast(error.message,true);}finally{loading(false);}
}
async function publishPrepared(){
 if(publishing||!publicationFile)return;
 if(!githubPublisher){$('github-modal').showModal();return;}
 const file=publicationFile;publishing=true;$('github-retry').disabled=true;
 try{
  $('github-result').textContent='正在上传…';
  const receipt=await githubPublisher.publish(new Uint8Array(file.bytes),new Uint8Array(file.koreanBytes),file.publication,message=>{
   $('github-result').textContent=message;$('loading-message').textContent=message;
  });
  const metadata=await rpc('markPublished',{taskId:file.publication.manifest.taskId,receipt,snapshot:file.publication.snapshot});
  if(task.id===metadata.id)task=metadata;
  showGitHubVersion(receipt);$('github-result').textContent=receipt.reused?'相同内容已上传，已复用版本 '+receipt.version:'上传成功：'+receipt.version+' · 修改 '+file.publication.manifest.changeCount+' 条';
  $('github-retry').hidden=true;toast('GitHub 版本与修改说明已确认上传');
 }catch(error){$('github-result').textContent='上传未完成：'+error.message;$('github-retry').hidden=false;toast('GitHub 上传未完成，本地汉化包仍可下载',true);}
 finally{publishing=false;$('github-retry').disabled=false;}
}
$('github-retry').onclick=async()=>{if(busy||publishing)return;loading(true,'正在上传并核对 GitHub 版本');try{await publishPrepared();}finally{loading(false);}};
$('github-report').onclick=()=>{if(!publicationFile)return;const p=publicationFile.publication;const blob=new Blob([p.markdown],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=p.manifest.version+'-修改说明.md';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
