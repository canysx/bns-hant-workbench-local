import {buildTranslationMessages,applyTerminology,POLICY_VERSION} from './translation-policy.js';
export const MODEL = 'deepseek-chat';
export const MODELS = ['deepseek-chat','deepseek-reasoner'];
const KEY_PATTERN = /^sk-[A-Za-z0-9_-]{10,}$/;
export function resolveKey(request,env){
 const header=request.headers.get('X-DeepSeek-Key');
 if(header!==null&&header!==undefined&&header!==''){
  const key=header.trim();
  if(!KEY_PATTERN.test(key))throw new TranslationError('DeepSeek 密钥格式不正确，请重新输入。',400);
  return key;
 }
 return env.DEEPSEEK_API_KEY||'';
}
export function resolveModel(body){
 const model=body?.model;
 if(model===undefined||model===null||model==='')return MODEL;
 if(!MODELS.includes(model))throw new TranslationError('不支持的模型，请选择 deepseek-chat 或 deepseek-reasoner。',400);
 return model;
}
export class TranslationError extends Error {
 constructor(message,status=400){super(message);this.status=status;}
}

export function validateInput(body){
 if(!body||!Array.isArray(body.items)||!body.items.length||body.items.length>5)throw new TranslationError('每次请求需包含 1–5 条待译内容。');
 const seen=new Set();let length=0;
 const items=body.items.map(item=>{
  if(!Number.isSafeInteger(item.index)||item.index<0||seen.has(item.index))throw new TranslationError('待译条目标识无效或重复。');
  seen.add(item.index);
  if(!Array.isArray(item.segments)||!item.segments.length||item.segments.length>120||item.segments.some(s=>typeof s!=='string'||!s.trim()||s.length>16000))throw new TranslationError('待译片段无效或过长，请拆分后翻译。');
  const alias=typeof item.alias==='string'?item.alias.slice(0,500):'';
  const oldText=typeof item.oldText==='string'?item.oldText.slice(0,2000):'';
  const references=Array.isArray(item.references)?item.references.slice(0,3).filter(ref=>ref&&typeof ref.korean==='string'&&typeof ref.chinese==='string').map(ref=>({korean:ref.korean.slice(0,500),chinese:ref.chinese.slice(0,500)})):[];
  length+=alias.length+oldText.length+item.segments.reduce((n,s)=>n+s.length,0)+JSON.stringify(references).length;
  return {index:item.index,alias,oldText,segments:item.segments,references};
 });
 if(length>24000)throw new TranslationError('本批文本过长，请逐条翻译。');
 return items;
}

export function validateOutput(data,items){
 if(!data||!Array.isArray(data.items)||data.items.length!==items.length)throw new TranslationError('模型返回的条目数量不一致，未保存本批建议。',502);
 const seen=new Set(),map=new Map(items.map(item=>[item.index,item]));
 return data.items.map(result=>{
  const source=map.get(result.index);
  if(!source||seen.has(result.index)||!Array.isArray(result.suggestions)||result.suggestions.length!==source.segments.length)throw new TranslationError('模型返回的编号或片段数量不一致，未保存本批建议。',502);
  seen.add(result.index);
  if(result.suggestions.some(text=>typeof text!=='string'||!text.trim()||text.length>32000||/[<>\0]/.test(text)))throw new TranslationError('模型返回空译文或非法标签，未保存本批建议。',502);
  return {index:result.index,suggestions:result.suggestions.map(text=>text.trim()),explanation:typeof result.explanation==='string'?result.explanation.slice(0,800):'DeepSeek 在线生成；专名请结合游戏语境核对。'};
 });
}

export async function translate(items,key,modelOrFetcher,fetcher){
 // 兼容旧调用 translate(items,key,mock)：第三个参数为函数时视为 fetcher，模型取默认值。
 let model=MODEL;
 if(typeof modelOrFetcher==='function'){fetcher=modelOrFetcher;}
 else if(typeof modelOrFetcher==='string'){model=modelOrFetcher;}
 if(!fetcher)fetcher=globalThis.fetch.bind(globalThis);
 if(!key)throw new TranslationError('在线翻译尚未配置，请联系站点所有者。',503);
 let response;
 try {
  response=await fetcher('https://api.deepseek.com/chat/completions',{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${key}`},
   body:JSON.stringify({model,messages:buildTranslationMessages(items),thinking:{type:'disabled'},response_format:{type:'json_object'},temperature:0.2,max_tokens:12000,stream:false}),
   // Workers supports manual/follow only; manual also prevents credential forwarding.
   redirect:'manual',signal:AbortSignal.timeout(120000)
  });
 } catch(error){
  console.error(JSON.stringify({event:'deepseek_transport_failure',name:String(error?.name||'Error'),message:String(error?.message||'Unknown transport failure').replace(/sk-[A-Za-z0-9_-]+/g,'[redacted]').slice(0,500)}));
  throw new TranslationError(error?.name==='TimeoutError'?'翻译请求超时，已停止。请稍后手动重试。':'暂时无法连接 DeepSeek，已停止。请稍后手动重试。',504);
 }
 if(!response.ok){
  const messages={401:'DeepSeek 密钥无效，请检查输入的密钥或服务端配置。',402:'DeepSeek 余额不足，请充值后重试。',429:'DeepSeek 请求过于频繁，请稍后重试。',400:'DeepSeek 拒绝了翻译请求，请联系站点所有者检查配置。'};
  throw new TranslationError(messages[response.status]||'DeepSeek 服务暂时不可用，请稍后重试。',response.status===402?402:response.status===429?429:502);
 }
 let data;try{data=await response.json();}catch{throw new TranslationError('DeepSeek 返回格式异常，未保存建议。',502);}
 const choice=data.choices?.[0];
 if(choice?.finish_reason!=='stop')throw new TranslationError('模型未完整返回译文，未保存本批建议。请减少条目后重试。',502);
 let parsed;try{parsed=JSON.parse(choice.message?.content);}catch{throw new TranslationError('模型未返回有效 JSON，未保存本批建议。',502);}
 const output=applyTerminology(validateOutput(parsed,items),items),usage=data.usage||{};
 return {items:output,model,policyVersion:POLICY_VERSION,usage:{inputTokens:Number(usage.prompt_tokens)||0,outputTokens:Number(usage.completion_tokens)||0,cachedInputTokens:Number(usage.prompt_cache_hit_tokens)||0}};
}

const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
export async function handleAI(request,env,fetcher){
 const path=new URL(request.url).pathname;
 if(path==='/api/ai/status'&&request.method==='GET'){
  const headerKey=request.headers.get('X-DeepSeek-Key');
  const configured=!!env.DEEPSEEK_API_KEY||(headerKey!==null&&KEY_PATTERN.test(headerKey.trim()));
  return json({configured,model:MODEL,models:MODELS,policyVersion:POLICY_VERSION});
 }
 if(path!=='/api/ai/translate')return json({error:'接口不存在。'},404);
 if(request.method!=='POST')return json({error:'此接口只接受 POST。'},405);
 const origin=request.headers.get('Origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'拒绝跨站请求。'},403);
 if(!request.headers.get('Content-Type')?.startsWith('application/json'))return json({error:'请使用 JSON 请求。'},415);
 try {
  // The Site remains owner-private; Sites authenticates visitors/service callers before dispatch.
  if(Number(request.headers.get('Content-Length'))>100000)throw new TranslationError('请求过大。',413);
  const raw=await request.text();if(raw.length>100000)throw new TranslationError('请求过大。',413);
  let body;try{body=JSON.parse(raw);}catch{throw new TranslationError('请求不是有效 JSON。');}
  const items=validateInput(body);
  const key=resolveKey(request,env),model=resolveModel(body);
  return json(await translate(items,key,model,fetcher));
 }catch(error){return json({error:error instanceof TranslationError?error.message:'翻译失败，本批建议未保存。'},error instanceof TranslationError?error.status:500);}
}
