import {readFile,writeFile,readdir,mkdir,rm,cp} from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve(import.meta.dirname,'..');
const assets={};
async function collect(dir,prefix=''){
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const key=prefix+'/'+entry.name,full=path.join(dir,entry.name);
  if(entry.isDirectory())await collect(full,key);
  else assets[key]={body:await readFile(full,'utf8'),type:entry.name.endsWith('.html')?'text/html; charset=utf-8':entry.name.endsWith('.js')?'text/javascript; charset=utf-8':entry.name.endsWith('.css')?'text/css; charset=utf-8':'text/plain; charset=utf-8'};
 }
}
await collect(path.join(root,'public'));
const glossary=await readFile(path.join(root,'server/project-glossary.json'),'utf8');
const policy=(await readFile(path.join(root,'server/translation-policy.js'),'utf8')).replace(/^import projectGlossary.*;\n/m,'');
const api=(await readFile(path.join(root,'server/ai.js'),'utf8')).replace(/^import .*translation-policy.js';\n/m,'');
const source='const projectGlossary='+glossary+';\n'+policy+'\n'+api+'\nconst ASSETS='+JSON.stringify(assets)+';\n'+`
export default {async fetch(request,env,ctx){
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/ai/'))return handleAI(request,env);
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 const asset=ASSETS[url.pathname==='/'?'/index.html':url.pathname];
 if(!asset)return new Response('Not found',{status:404});
 return new Response(request.method==='HEAD'?null:asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}});
}};
`;
await rm(path.join(root,'dist'),{recursive:true,force:true});
await cp(path.join(root,'public'),path.join(root,'dist'),{recursive:true});
await mkdir(path.join(root,'dist/server'),{recursive:true});
await writeFile(path.join(root,'dist/server/index.js'),source);
console.log('Built Worker with '+Object.keys(assets).length+' preserved browser assets and DeepSeek translation endpoint.');
