let apiKey='',apiModel='deepseek-chat';
export const API_MODELS=['deepseek-chat','deepseek-reasoner'];
export function isValidApiKey(key){return /^sk-[A-Za-z0-9_-]{10,}$/.test(String(key||'').trim());}
export function setApiKey(key,model){apiKey=typeof key==='string'?key.trim():'';if(model&&API_MODELS.includes(model))apiModel=model;}
export function clearApiKey(){apiKey='';}
export function hasApiKey(){return !!apiKey;}
export function getApiKeyLast4(){return apiKey?apiKey.slice(-4):'';}
export function getApiModel(){return apiModel;}
export async function checkApiStatus(fetcher=globalThis.fetch.bind(globalThis)){
 const headers=apiKey?{'X-DeepSeek-Key':apiKey}:{};
 const response=await fetcher('/api/ai/status',{headers,credentials:'same-origin',cache:'no-store'});
 const data=await response.json().catch(()=>null);
 return {ok:response.ok,data};
}
export function batchesFor(items){
 const batches=[];let batch=[],size=0;
 for(const item of items){
  const length=JSON.stringify(item).length;
  if(length>24000)throw Error('有一条文本过长，请拆分后翻译。');
  if(batch.length&&(batch.length===5||size+length>22000)){batches.push(batch);batch=[];size=0;}
  batch.push(item);size+=length;
 }
 if(batch.length)batches.push(batch);
 return batches;
}

export async function translateBatch(items,fetcher=globalThis.fetch.bind(globalThis)){
 let response;
 const headers={'Content-Type':'application/json'};
 if(apiKey)headers['X-DeepSeek-Key']=apiKey;
 try{response=await fetcher('/api/ai/translate',{method:'POST',headers,body:JSON.stringify({items,model:apiModel}),credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(135000)});}
 catch(error){throw Error(error?.name==='TimeoutError'?'翻译等待超时，已停止。请稍后手动重试。':'翻译请求未完成。已有建议已保留，请稍后手动重试。');}
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw Error(data?.error||'在线翻译暂时不可用，请稍后重试。');
 if(!data||!Array.isArray(data.items)||data.items.length!==items.length)throw Error('翻译返回格式异常，本批未保存。');
 return data;
}
