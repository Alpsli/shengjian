'use strict';
importScripts('manifest.js','./index.js','./ort.wasm.min.js');
const status=(msg,progress)=>postMessage({msg,progress});
let net,vocab,ipa,voices={},segmenter,cache;
async function verified(bytes,part){
 if(bytes.byteLength!==part.size)return false;
 const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return [...sum].map(n=>n.toString(16).padStart(2,'0')).join('')===part.sha;
}
async function readPart(part){
 const url=new URL('./'+part.file,self.location.href).href;
 let bytes;
 const hit=await cache?.match(url).catch(()=>null);
 if(hit){bytes=await hit.arrayBuffer();if(await verified(bytes,part))return bytes}
 for(let retry=0;retry<3;retry++){
  const ctl=new AbortController(),deadline=setTimeout(()=>ctl.abort(),90000);
  try{
   const resp=await fetch(url,{signal:ctl.signal,cache:retry?'reload':'default'});
   if(!resp.ok)throw Error('HTTP '+resp.status);
   bytes=await resp.arrayBuffer();
   if(!await verified(bytes,part))throw Error('文件校验失败');
   if(cache)try{await cache.put(url,new Response(bytes))}catch{cache=null}
   return bytes
  }catch(e){if(retry===2)throw Error('资源读取失败，请检查网络后重试。'+e.message)}
  finally{clearTimeout(deadline)}
 }
}
async function load(names){
 const queue=[],result={};let total=0,done=0;
 for(const key of names){
  const parts=WEIGHTS[key];result[key]=new Uint8Array(parts.reduce((n,p)=>n+p.raw,0));
  for(const part of parts){queue.push({part,key});total+=part.size}
 }
 const update=()=>status('读取配音资源　'+(done/1e6).toFixed(1)+' / '+(total/1e6).toFixed(1)+' MB',done/total*.92);
 update();
 async function batch(){
  while(queue.length){
   const {part,key}=queue.shift(),data=await readPart(part);
   const raw=await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
   if(raw.byteLength!==part.raw)throw Error('解压校验失败，请重试');
   result[key].set(new Uint8Array(raw),part.offset);done+=part.size;update()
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
