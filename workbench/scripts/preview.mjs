import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
const {default:worker}=await import(pathToFileURL(new URL('../dist/server/index.js',import.meta.url).pathname));
createServer(async(req,res)=>{
 try{
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Buffer.concat(chunks)}:{})});
  const response=await worker.fetch(request,{DEEPSEEK_API_KEY:process.env.DEEPSEEK_API_KEY},{});
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500);res.end('Preview error');}
}).listen(Number(process.env.PORT||process.argv[process.argv.indexOf('--port')+1])||8765,process.argv.includes('--host')?process.argv[process.argv.indexOf('--host')+1]:'127.0.0.1',()=>console.log('Preview ready'));
