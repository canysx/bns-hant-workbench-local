import assert from 'node:assert/strict';
import {createPublication,sha256} from '../public/publication.js';
import {GitHubPublisher,encodeBytes} from '../public/github-upload.js';
const records=[{index:0,id:'1',alias:'Same.alias',source:'한글'},{index:1,id:'2',alias:'Same.alias',source:'다음'}];
const inherited=new Map([[0,'角色'],[1,'隊伍']]);
const bytes=new Uint8Array([1,255,2]),korean=new Uint8Array([3,0,4]);
const inputHashes={old:'donor',new:await sha256(korean)};
const task={id:'task1',name:'测试任务',oldName:'旧汉化.dat',newName:'韩文.dat',edits:[[0,'<font name="00008130.UI.Normal_20">角色</font>'],[1,'組隊']],stats:{total:2,reused:2,added:0,deleted:0}};
const pub=await createPublication({task,records,inherited,inputHashes,bytes,note:'修改颜色',createdAt:'2026-11-22T13:00:00.000Z'});
assert.equal(pub.changes.length,2);assert.equal(pub.changes[0].kind,'样式调整');assert.equal(pub.changes[1].kind,'译文修改');assert.match(pub.markdown,/原始韩文文件/);assert.equal(pub.manifest.sha256,await sha256(bytes));
const next=await createPublication({task:{...task,githubPublication:{version:'old',commit:'a'.repeat(40),edits:task.edits},edits:[]},records,inherited,inputHashes,bytes});
assert.equal(next.changes.length,2);assert.equal(next.changes[0].after,'角色');
assert.equal((await createPublication({task:{...task,githubPublication:{version:'old',edits:task.edits}},records,inherited,inputHashes,bytes})).changes.length,0);
assert.equal(Buffer.from(encodeBytes(new Uint8Array(50000).map((_,i)=>i%256)),'base64').length,50000);
let objects=new Map(),head='a'.repeat(40),counter=1,calls=[];let latest=null,lastTree=null,dropRefResponse=false,concurrent=false;
const object=(value)=>{const sha=(counter++).toString(16).padStart(40,'0');objects.set(sha,value);return sha;};
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const api=async(url,options)=>{
 assert.ok(url.startsWith('https://api.github.com/repos/OWNER/localization-data'));
 assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
 const path=url.replace('https://api.github.com/repos/OWNER/localization-data','');const body=options.body?JSON.parse(options.body):undefined;calls.push([options.method,path,body]);
 if(!path)return response({full_name:'OWNER/localization-data',private:true,default_branch:'main',permissions:{push:true}});
 if(path==='/git/ref/heads/main')return response({object:{sha:head}});
 if(path.startsWith('/contents/LATEST.json'))return latest?response({encoding:'base64',size:100,content:Buffer.from(JSON.stringify(latest)).toString('base64')}):response({},404);
 if(path.startsWith('/git/commits/')&&options.method==='GET')return response({tree:{sha:'b'.repeat(40)}});
 if(path==='/git/blobs')return response({sha:object(body)},201);
 if(path==='/git/trees'){lastTree=body;return response({sha:object(body)},201);}
 if(path==='/git/commits'){if(concurrent)head='c'.repeat(40);return response({sha:object(body)},201);}
 if(path==='/git/refs/heads/main'){
  assert.equal(body.force,false);head=body.sha;
  const entry=lastTree.tree.find(x=>x.path==='LATEST.json');latest=JSON.parse(objects.get(entry.sha).content);
  if(dropRefResponse){dropRefResponse=false;throw Error('lost response');}return response({object:{sha:head}});
 }
 throw Error('Unexpected request '+path);
};
const publisher=new GitHubPublisher('github_pat_test',api);
const first=await publisher.publish(bytes,korean,pub);assert.ok(first.commit);
assert.ok(lastTree.tree.some(x=>x.path.endsWith('/local64.dat')));assert.ok(lastTree.tree.some(x=>x.path.endsWith('/local64-korean.dat')));assert.ok(lastTree.tree.some(x=>x.path.endsWith('/changes.json')));assert.ok(lastTree.tree.some(x=>x.path.endsWith('/CHANGELOG.md')));
const uploaded=lastTree.tree.filter(x=>x.path.endsWith('.dat')).map(x=>objects.get(x.sha));assert.ok(uploaded.every(x=>x.encoding==='base64'));assert.deepEqual(Buffer.from(uploaded[0].content,'base64'),Buffer.from(bytes));assert.deepEqual(Buffer.from(uploaded[1].content,'base64'),Buffer.from(korean));
const writes=calls.filter(x=>x[0]!=='GET').length;
assert.equal((await publisher.publish(bytes,korean,pub)).reused,true);assert.equal(calls.filter(x=>x[0]!=='GET').length,writes);
await assert.rejects(()=>publisher.publish(bytes,new Uint8Array([9]),pub),/校验清单/);
const pub2=await createPublication({task:{...task,edits:[[0,'新译文']]},records,inherited,inputHashes,bytes});
dropRefResponse=true;assert.ok((await publisher.publish(bytes,korean,pub2)).commit); // committed despite lost network response
const pub3=await createPublication({task:{...task,edits:[[0,'第三版']]},records,inherited,inputHashes,bytes});
concurrent=true;await assert.rejects(()=>publisher.publish(bytes,korean,pub3),/分支刚刚/);
assert.equal(head,'c'.repeat(40));
await assert.rejects(()=>new GitHubPublisher('github_pat_test',async()=>response({},401)).connect(),/过期/);
// Native browser fetch requires its Window receiver; a class instance is invalid.
const nativeFetch=globalThis.fetch;
try {
 globalThis.fetch=async function(){assert.equal(this,globalThis);return response({full_name:'OWNER/localization-data',private:true,default_branch:'main'});};
 await new GitHubPublisher('github_pat_test').connect();
} finally {globalThis.fetch=nativeFetch;}
await assert.rejects(()=>new GitHubPublisher('github_pat_test',async()=>{throw new DOMException('timeout','TimeoutError');}).connect(),/超时/);
console.log('PASS: original Korean + translated bytes, complete changelog, duplicate prevention, uncertain network recovery, concurrent branch protection and invalid credentials.');
