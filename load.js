'use strict';
importScripts('manifest.js','./index.js','./ort.wasm.min.js');
const status=(msg,progress)=>postMessage({msg,progress});
let net,vocab,ipa,voices={},segmenter,cache;
async function verified(bytes,part){
 if(bytes.byteLength!==part.size)return false;
 const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return [...sum].map(n=>n.toString(16).padStart(2,'0')).join('')===part.sha;
}
async function readPart(part,progress){
 const url=new URL('./'+part.file,self.location.href).href;
 let bytes;
 const hit=await cache?.match(url).catch(()=>null);
 if(hit){bytes=await hit.arrayBuffer();if(await verified(bytes,part))return bytes}
 bytes=new Uint8Array(part.size);
 let pos=0;
 for(let retry=0;retry<4;retry++){
  const ctl=new AbortController();
  let deadline;
  const alive=()=>{clearTimeout(deadline);deadline=setTimeout(()=>ctl.abort(),45000)};
  alive();
  try{
   const headers=pos?{Range:'bytes='+pos+'-'}:{};
   const resp=await fetch(url,{signal:ctl.signal,headers,cache:retry?'reload':'default'});
   if(resp.status===416)pos=0;
   if(!resp.ok)throw Error('HTTP '+resp.status);
   if(resp.status===200)pos=0;
   if(resp.status===206&&!resp.headers.get('Content-Range')?.startsWith('bytes '+pos+'-')){
    pos=0;throw Error('分段位置不匹配')
   }
   const reader=resp.body.getReader();
   alive();
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    alive();
    if(pos+value.length>part.size){pos=0;throw Error('分片过大')}
    bytes.set(value,pos);pos+=value.length;progress(pos)
   }
   if(pos!==part.size)throw Error('传输中断');
   if(!await verified(bytes,part)){pos=0;throw Error('文件校验失败')}
   if(cache)try{await cache.put(url,new Response(bytes))}catch{cache=null}
   return bytes
  }catch(e){
   ctl.abort();clearTimeout(deadline);
   if(retry===3)throw Error('资源读取失败，请检查网络后重试。'+e.message);
   await new Promise(resolve=>setTimeout(resolve,800*(retry+1)))
  }
  finally{clearTimeout(deadline)}
 }
}
async function load(names){
 const queue=[],result={};let total=0,done=0;
 for(const key of names){
  const parts=WEIGHTS[key];result[key]=new Uint8Array(parts.reduce((n,p)=>n+p.raw,0));
  for(const part of parts){queue.push({part,key});total+=part.size}
 }
 const active=new Map();let prev=0;
 const update=(force=true)=>{
  if(!force&&performance.now()-prev<200)return;
  prev=performance.now();
  const current=done+[...active.values()].reduce((a,b)=>a+b,0);
  status('读取配音资源　'+(current/1e6).toFixed(1)+' / '+(total/1e6).toFixed(1)+' MB',current/total*.92)
 };
 update();
 async function batch(){
  while(queue.length){
   const {part,key}=queue.shift(),data=await readPart(part,n=>{active.set(part.file,n);update(false)});
   const raw=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   if(raw.byteLength!==part.raw)throw Error('解压校验失败，请重试');
   result[key].set(new Uint8Array(raw),part.offset);active.delete(part.file);done+=part.size;update()
  }
 }
 await Promise.all([batch(),batch(),batch()]);
 return result
}
async function init(voice){
 if(!self.DecompressionStream||!self.crypto?.subtle)throw Error('请使用新版浏览器，通过 HTTPS 访问。');
 try{cache=await caches.open('shengjian-data-v1')}catch{}
 const tokens=await fetch('./tokens.json');({vocab,ipa}=await tokens.json());
 if(Intl.Segmenter)segmenter=new Intl.Segmenter('zh',{granularity:'word'});
 const wasm='ort-wasm-simd-threaded.wasm',model='kokoro.onnx',key=voice+'.bin';
 const bytes=await load([model,wasm,key]);
 voices[voice]=new Float32Array(bytes[key].buffer);
 ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.logLevel='error';
 ort.env.wasm.wasmPaths=new URL('./',self.location.href).href;
 ort.env.wasm.wasmBinary=bytes[wasm];
 status('正在本机初始化模型…',.97);
 net=await ort.InferenceSession.create(bytes[model],{executionProviders:['wasm'],graphOptimizationLevel:'all'});
}
self.addEventListener('unhandledrejection',e=>postMessage({error:String(e.reason),fatal:true}));
self.onmessage=async({data})=>{
 try{
  if(!net)await init(data.voice);
  const key=data.voice+'.bin';
  if(!voices[data.voice])voices[data.voice]=new Float32Array((await load([key]))[key].buffer);
  postMessage({ready:true,cached:!!cache});
  await render(data)
 }catch(e){postMessage({error:String(e.message||e).slice(0,220),fatal:!net})}
};
