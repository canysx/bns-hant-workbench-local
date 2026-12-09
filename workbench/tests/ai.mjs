import assert from 'node:assert/strict';
import {validateInput,validateOutput,translate,handleAI} from '../server/ai.js';
import {batchesFor,translateBatch,setApiKey,clearApiKey,hasApiKey,getApiKeyLast4} from '../public/ai-client.js';
import {applyKoreanTranslation} from '../public/bns.js';
const items=[{index:1800,alias:'New.Update.Item',oldText:'',segments:['새로운 의상','보상']},{index:2800,alias:'New.Update.Box',segments:['새로운 상자']}];
const results={items:[{index:2800,suggestions:['全新箱子'],explanation:''},{index:1800,suggestions:['全新服裝','獎勵'],explanation:''}]};
assert.equal(validateInput({items}).length,2);
assert.throws(()=>validateInput({items:[items[0],items[0]]}),/重复/);
assert.throws(()=>validateOutput({items:[results.items[0],results.items[0]]},items),/编号/);
assert.throws(()=>validateOutput({items:[{index:1800,suggestions:['少一段']},results.items[0]]},items),/片段/);
assert.throws(()=>validateOutput({items:[{index:1800,suggestions:['<font>坏标签','']},results.items[0]]},items),/空译文/);
let count=0;
const mock=async(url,options)=>{
 count++;assert.equal(url,'https://api.deepseek.com/chat/completions');
 assert.equal(options.redirect,'manual','Use the redirect mode supported by Cloudflare Workers without forwarding credentials.');
 const body=JSON.parse(options.body);assert.equal(body.model,'deepseek-chat');assert.equal(body.thinking.type,'disabled');assert.equal(body.tools,undefined);
 return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(results)}}],usage:{prompt_tokens:321,completion_tokens:123}});
};
const translated=await translate(validateInput({items}),'test-key',mock);
assert.equal(translated.items.length,2);assert.equal(translated.items[0].index,2800);assert.equal(translated.usage.inputTokens,321);
assert.equal(count,1);assert.ok(!JSON.stringify(translated).includes('test-key'));
await assert.rejects(()=>translate(items,'test-key',async()=>new Response('',{status:402})),/余额不足/);
await assert.rejects(()=>translate(items,'test-key',async()=>Response.json({choices:[{finish_reason:'length'}]})),/完整/);
const request=(origin,body={items})=>new Request('https://example.chatgpt.site/api/ai/translate',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
assert.equal((await handleAI(request('https://evil.example'),{DEEPSEEK_API_KEY:'test-key'},mock)).status,403);
assert.equal((await handleAI(request('https://example.chatgpt.site'),{},mock)).status,503);
assert.equal((await handleAI(request('https://example.chatgpt.site'),{DEEPSEEK_API_KEY:'test-key'},mock)).status,200);
assert.equal((await handleAI(request('https://example.chatgpt.site',{items:[]}),{DEEPSEEK_API_KEY:'test-key'},mock)).status,400);
assert.deepEqual(batchesFor(Array.from({length:12},(_,index)=>({...items[0],index}))).map(b=>b.length),[5,5,2]);
await assert.rejects(()=>translateBatch(items,async()=>Response.json({error:'余额不足'},{status:402})),/余额不足/);
const source='<font name="00008130.UI.Normal_14">새로운 의상</font><arg p="1"/> 보상';
assert.equal(applyKoreanTranslation(source,['全新服裝','獎勵']),'<font name="00008130.UI.Normal_14">全新服裝</font><arg p="1"/> 獎勵');

// ---- 本地版新增：请求头 key 与模型 allowlist ----
const requestWith=(origin,body={items},headers={})=>new Request('https://example.chatgpt.site/api/ai/translate',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
// 请求头 key 优先于环境变量，且响应不含 key。
let seenAuth='';
const mockHeader=async(url,options)=>{seenAuth=options.headers.Authorization;const body=JSON.parse(options.body);assert.equal(body.model,'deepseek-chat');return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(results)}}],usage:{prompt_tokens:10,completion_tokens:5}});};
const r1=await handleAI(requestWith('https://example.chatgpt.site',{items},{'X-DeepSeek-Key':'sk-header-key-12345'}),{DEEPSEEK_API_KEY:'test-key'},mockHeader);
assert.equal(r1.status,200);assert.equal(seenAuth,'Bearer sk-header-key-12345');
assert.ok(!(await r1.clone().text()).includes('sk-header-key-12345'));
// 格式错误的请求头 key -> 400，且不调用 DeepSeek。
let deepseekCalls=0;
const mockCount=async()=>{deepseekCalls++;return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(results)}}]});};
assert.equal((await handleAI(requestWith('https://example.chatgpt.site',{items},{'X-DeepSeek-Key':'not-a-key'}),{},mockCount)).status,400);
assert.equal(deepseekCalls,0);
// 模型 allowlist：非法模型 400；deepseek-reasoner 可用；不传模型默认 deepseek-chat。
assert.equal((await handleAI(requestWith('https://example.chatgpt.site',{items,model:'gpt-4'}),{DEEPSEEK_API_KEY:'test-key'},mock)).status,400);
let seenModel='';
const mockModel=async(url,options)=>{seenModel=JSON.parse(options.body).model;return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(results)}}],usage:{}});};
assert.equal((await handleAI(requestWith('https://example.chatgpt.site',{items,model:'deepseek-reasoner'}),{DEEPSEEK_API_KEY:'test-key'},mockModel)).status,200);
assert.equal(seenModel,'deepseek-reasoner');
// status 支持请求头：无环境变量但带正确格式的请求头也算已配置。
const statusReq=(headers={})=>new Request('https://example.chatgpt.site/api/ai/status',{headers});
assert.equal(JSON.parse(await (await handleAI(statusReq({'X-DeepSeek-Key':'sk-header-key-12345'}),{},mock)).text()).configured,true);
assert.equal(JSON.parse(await (await handleAI(statusReq(),{},mock)).text()).configured,false);
// 前端：setApiKey 后 translateBatch 会带请求头与模型；clear 后不再带。
setApiKey('sk-frontend-key-67890','deepseek-reasoner');
assert.equal(hasApiKey(),true);assert.equal(getApiKeyLast4(),'7890');
let sentHeaders=null,sentBody=null;
const mockFetch=async(url,options)=>{sentHeaders=options.headers;sentBody=JSON.parse(options.body);return Response.json({items:results.items});};
await translateBatch(items,mockFetch);
assert.equal(sentHeaders['X-DeepSeek-Key'],'sk-frontend-key-67890');assert.equal(sentBody.model,'deepseek-reasoner');
clearApiKey();assert.equal(hasApiKey(),false);
await translateBatch(items,mockFetch);
assert.equal(sentHeaders['X-DeepSeek-Key'],undefined);assert.equal(sentBody.model,'deepseek-reasoner'); // 清除只清密钥，模型选择保留
console.log('PASS: arbitrary new entries, exact identifiers and segments, valid JSON, preserved game tags, bounded batches, disabled thinking, safe errors, same-origin checks, no credential disclosure.');
