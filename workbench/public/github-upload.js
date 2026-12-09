import {REPOSITORY,BRANCH,MAX_PACKAGE_BYTES,sha256} from './publication.js?v=16';
const API=`https://api.github.com/repos/${REPOSITORY}`;
const sha = value => typeof value==='string'&&/^[a-f0-9]{40}$/.test(value);
export function encodeBytes(bytes){let result='';const size=3*16384;for(let i=0;i<bytes.length;i+=size)result+=btoa(String.fromCharCode(...bytes.subarray(i,i+size)));return result;}
export class GitHubPublisher {
 constructor(token,fetcher=globalThis.fetch.bind(globalThis)){if(!/^github_pat_[A-Za-z0-9_]+$/.test(token))throw Error('请填写仅授权此仓库的 Fine-grained token');this.token=token;this.fetcher=fetcher;}
 async api(path,{method='GET',body,allow404=false}={}){
  let response;
  try{response=await this.fetcher(API+path,{method,headers:{Accept:'application/vnd.github+json',Authorization:`Bearer ${this.token}`,'Content-Type':'application/json','X-GitHub-Api-Version':'2026-03-10'},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(180000)});}catch(error){
   if(error?.name==='TimeoutError'||error?.name==='AbortError')throw Error('GitHub 请求超时。请稍后重试；工具会先核对是否已上传。');
   throw Error('浏览器未能完成 GitHub 请求（网络连接或浏览器限制）。请稍后重试；工具会先核对是否已上传。');
  }
  if(allow404&&response.status===404)return null;
  const data=await response.json().catch(()=>null);
  if(!response.ok){
   const messages={401:'上传授权无效或已过期，请重新设置。',403:'GitHub 拒绝上传，请检查 Contents: Read and write 权限、仓库规则或请求频率限制。',404:'无法访问目标仓库，请确认 Token 已选择 bns-hant-localization。',409:'仓库已有新提交，请重试上传；不会覆盖已有历史。',422:'GitHub 拒绝本次提交，可能是分支已更新或仓库规则限制。请核对仓库后重试。'};
   throw Error(messages[response.status]||`GitHub 请求失败（${response.status}），文件仍可本地下载。`);
  }
  return data;
 }
 async connect(){const repo=await this.api('');if(repo.full_name!==REPOSITORY||repo.private!==true||repo.default_branch!==BRANCH||repo.archived)throw Error('目标必须是当前私有仓库及 main 分支，请先核对仓库设置。');if(repo.permissions?.push===false)throw Error('当前授权没有仓库写入权限。');return repo;}
 async head(){const ref=await this.api(`/git/ref/heads/${BRANCH}`);if(!sha(ref?.object?.sha))throw Error('无法读取 main 分支，请先初始化仓库。');return ref.object.sha;}
 async latest(head){const result=await this.api(`/contents/LATEST.json?ref=${head}`,{allow404:true});if(!result)return null;if(result.encoding!=='base64'||result.size>65536)throw Error('仓库 LATEST.json 格式异常，请检查后重试。');try{return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(result.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));}catch{throw Error('仓库 LATEST.json 无法解析，请检查后重试。');}}
 async blob(content,encoding='utf-8'){const b=await this.api('/git/blobs',{method:'POST',body:{content,encoding}});if(!sha(b?.sha))throw Error('GitHub 未确认文件上传，请重试核对。');return b.sha;}
 async publishedAt(head,manifest){const latest=await this.latest(head);if(latest?.fingerprint!==manifest.fingerprint||latest.taskId!==manifest.taskId)return null;if(!/^versions\/[\wTZ.-]+$/.test(latest.directory)||!sha(latest.commit||head)||!sha(latest.packageBlob)||!sha(latest.koreanBlob))throw Error('已上传记录缺少校验信息，请检查仓库。');return {commit:latest.commit||head,version:latest.version,directory:latest.directory,fingerprint:latest.fingerprint,packageBlob:latest.packageBlob,koreanBlob:latest.koreanBlob};}
 async publish(bytes,koreanBytes,publication,onProgress=()=>{}){
  if(!(bytes instanceof Uint8Array)||!(koreanBytes instanceof Uint8Array)||bytes.byteLength>MAX_PACKAGE_BYTES||koreanBytes.byteLength>MAX_PACKAGE_BYTES)throw Error('GitHub 上传支持不超过 40 MiB 的汉化包；文件仍可本地下载。');
  if(await sha256(bytes)!==publication.manifest.sha256||await sha256(koreanBytes)!==publication.manifest.inputs.korean.sha256)throw Error('上传内容与校验清单不一致，已停止上传，请重新生成。');
  await this.connect();const parent=await this.head();
  const done=await this.publishedAt(parent,publication.manifest);if(done)return {...done,reused:true};
  const commit=await this.api(`/git/commits/${parent}`);if(!sha(commit?.tree?.sha))throw Error('无法读取仓库文件树。');
  onProgress('正在上传原始韩文包…');const koreanSha=await this.blob(encodeBytes(koreanBytes),'base64');
  onProgress('正在上传汉化包…');const fileSha=await this.blob(encodeBytes(bytes),'base64');
  const {manifest,changes,markdown}=publication;
  onProgress('正在写入逐条修改说明…');
  const reportSha=await this.blob(markdown),jsonSha=await this.blob(JSON.stringify({manifest,changes},null,2)),latestSha=await this.blob(JSON.stringify({...manifest,packageBlob:fileSha,koreanBlob:koreanSha},null,2));
  const entries=[['local64.dat',fileSha],['local64-korean.dat',koreanSha],['CHANGELOG.md',reportSha],['changes.json',jsonSha]].map(([name,sha])=>({path:`${manifest.directory}/${name}`,mode:'100644',type:'blob',sha}));
  entries.push({path:'LATEST.json',mode:'100644',type:'blob',sha:latestSha});
  const tree=await this.api('/git/trees',{method:'POST',body:{base_tree:commit.tree.sha,tree:entries}});if(!sha(tree?.sha))throw Error('GitHub 未确认文件树。');
  const created=await this.api('/git/commits',{method:'POST',body:{message:`汉化 ${manifest.version} · 修改 ${manifest.changeCount} 条${manifest.note?'\n\n'+manifest.note:''}`,tree:tree.sha,parents:[parent]}});if(!sha(created?.sha))throw Error('GitHub 未确认提交。');
  onProgress('正在提交并确认版本…');
  if(await this.head()!==parent)throw Error('main 分支刚刚发生变化，本次未更新分支；请重试，已有历史不会覆盖。');
  try{await this.api(`/git/refs/heads/${BRANCH}`,{method:'PATCH',body:{sha:created.sha,force:false}});}catch(error){const actual=await this.head();const existing=await this.publishedAt(actual,manifest);if(existing&&existing.packageBlob===fileSha&&existing.koreanBlob===koreanSha)return existing;throw error;}
  const actual=await this.head();const confirmed=await this.publishedAt(actual,manifest);
  if(!confirmed||(confirmed.packageBlob!==fileSha||confirmed.koreanBlob!==koreanSha))throw Error('提交结果尚未确认。请点“重试上传”核对，不会自动覆盖或重复提交。');
  return {...confirmed,commit:created.sha};
 }
}
