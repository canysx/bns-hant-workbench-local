export const REPOSITORY = 'OWNER/localization-data';
export const BRANCH = 'main';
export const MAX_PACKAGE_BYTES = 40 * 1024 * 1024;
export const sha256 = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
const effective = (index,edits,inherited,records) => edits.has(index)?edits.get(index):(inherited.get(index)??records[index].source);
const plain = text => text.replace(/<[^>]*>/g,'');
export async function createPublication({task,records,inherited,inputHashes,bytes,note='',createdAt=new Date().toISOString()}) {
 const edits=new Map(task.edits),previous=task.githubPublication;
 const previousEdits=previous?new Map(previous.edits):new Map();
 const changes=[];
 for(const index of [...new Set([...edits.keys(),...previousEdits.keys()])].sort((a,b)=>a-b)){
  const record=records[index];if(!record)continue;
  const before=effective(index,previousEdits,inherited,records),after=effective(index,edits,inherited,records);
  if(before===after)continue;
  changes.push({index,id:record.id,alias:record.alias,kind:plain(before)===plain(after)?'样式调整':!edits.has(index)?'恢复原译文':/[\u3400-\u9fff]/.test(plain(before))?'译文修改':'新增翻译',before,after,source:record.source});
 }
 const snapshot=[...edits].sort(([a],[b])=>a-b);
 const fingerprint=await sha256(new TextEncoder().encode(JSON.stringify({taskId:task.id,inputHashes,edits:snapshot,note:note.trim()})));
 const fileHash=await sha256(bytes);
 const stamp=createdAt.replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z');
 const version=`${stamp}-${fingerprint.slice(0,12)}`;
 const manifest={schema:1,repository:REPOSITORY,branch:BRANCH,version,taskId:task.id,taskName:task.name,createdAt,note:note.trim(),fingerprint,sha256:fileHash,bytes:bytes.byteLength,file:'local64.dat',koreanFile:'local64-korean.dat',directory:`versions/${version}`,inputs:{donor:{name:task.oldName,sha256:inputHashes.old},korean:{name:task.newName,sha256:inputHashes.new}},baseline:previous?{kind:'previous-publication',version:previous.version,commit:previous.commit}:{kind:'inherited-translation',description:'本任务按 alias 自动沿用供体译文后的结果'},stats:task.stats,changeCount:changes.length};
 return {manifest,changes,snapshot,markdown:renderMarkdown(manifest,changes)};
}
export function renderMarkdown(m,changes){
 const safe=s=>String(s??'').replace(/[\\`*_{}\[\]<>#|]/g,'\\$&').replace(/\r?\n/g,' ');
 const code=s=>{const longest=Math.max(2,...(s.match(/`+/g)||[]).map(x=>x.length));const fence='`'.repeat(longest+1);return `${fence}text\n${s}\n${fence}`;};
 return `# ${safe(m.taskName)}\n\n版本：${m.version}\n\n生成时间：${new Date(m.createdAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})}（北京时间）\n\n${m.note?'## 版本说明\n\n'+safe(m.note)+'\n\n':''}## 文件与校验\n\n- 汉化文件：local64.dat\n- 原始韩文文件：local64-korean.dat（上传底板的原始字节）\n- 原始韩文 SHA-256：${m.inputs.korean.sha256}\n- 汉化文件大小：${m.bytes} 字节\n- SHA-256：${m.sha256}\n- 供体：${safe(m.inputs.donor.name)}\n- 官方韩文底板：${safe(m.inputs.korean.name)}\n\n## 改动范围\n\n${m.baseline.kind==='previous-publication'?'相对本任务上次成功上传的版本 '+m.baseline.version+'。':'首次上传：以下列出相对本任务自动沿用供体译文后的人工修改；不将全部沿用译文重复列为本次修改。'}\n\n- 新版文本总数：${m.stats.total}\n- 自动沿用旧中文：${m.stats.reused}\n- 新增编号：${m.stats.added}\n- 旧版独有编号（不导入新版）：${m.stats.deleted}\n- 本次人工修改：${changes.length} 条（包含样式标签变动）\n\n${changes.length?'## 逐条修改\n\n'+changes.map(c=>`### ${safe(c.alias||'无 alias')} · ${c.id}\n\n类型：${c.kind}；记录索引：${c.index}\n\n修改前：\n\n${code(c.before)}\n\n修改后：\n\n${code(c.after)}\n`).join('\n'):'本次没有新增人工修改。\n'}`;
}
