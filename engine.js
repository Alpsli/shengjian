'use strict';
importScripts('load.js?v=3');
const digit='零一二三四五六七八九',spell=s=>[...s].map(n=>digit[n]).join('');
function number(s){
 if(s.length>8||/^0\d/.test(s))return spell(s);
 const n=Number(s);if(n<10)return digit[n];
 if(n>=10000)return number(String(Math.floor(n/10000)))+'万'+(n%10000?((n%10000<1000?'零':'')+number(String(n%10000)).replace(/^十/,'一十')):'');
 let b='',z=false;for(let i=0;i<s.length;i++){
  if(s[i]==='0'){z=!!b;continue}
  b+=(z?'零':'')+digit[s[i]]+'十百千'.charAt(s.length-i-2);z=false
 }
 return b.replace(/^一十/,'十')
}
function normalize(text){
 let s=text.normalize('NFKC').replace(/\r?\n+/g,'。').replace(/[“”「」《》‘’"'（）()【】]/g,'').replace(/\s+/g,'');
 s=s.replace(/(\d{2,4})年/g,(_,x)=>spell(x)+'年').replace(/(\d{1,2}):(\d\d)(?::(\d\d))?/g,(_,h,m,t)=>number(String(+h))+'点'+(m==='00'&&!t?'整':number(m)+'分')+(t?number(t)+'秒':''))
 .replace(/(\d+(?:\.\d+)?)%/g,'百分之$1').replace(/([¥￥])(\d+(?:\.\d+)?)/g,'$2元').replace(/(\d+)\.(\d+)/g,(_,x,f)=>number(x)+'点'+spell(f)).replace(/\d+/g,number)
 .replace(/wi-?fi/gi,'无线网络').replace(/AI/gi,'诶爱')
 .replace(/[，、,:：;；—…·]/g,',').replace(/。/g,'.').replace(/[,.!?]+/g,v=>v.at(-1));
 if(/[A-Za-z]/.test(s))throw Error('当前音色主读普通话，请把英文字母换成中文读法。');
 s=s.replace(/[^\p{Script=Han},.!?]/gu,'');
 if(!/\p{Script=Han}/u.test(s))throw Error('请先输入中文或数字。');
 return s.replace(/^[,.!?]+/,'')
}
function encode(text,fix){
 pinyinPro.clearCustomDict('pinyin');
 if(fix)pinyinPro.customPinyin({'行长':'háng zhǎng','还得还':'hái děi huán','还钱':'huán qián','银行行长':'yín háng háng zhǎng','重庆':'chóng qìng','长大':'zhǎng dà','重量':'zhòng liàng'});
 const chunks=[],trans=[];let seq='';
 function flush(){let s=seq.trim();seq='';if(!s)return;const ids=Array.from(s,c=>vocab[c]).filter(i=>i!==undefined);if(!ids.length||ids.length>510)throw Error('请给长句加上标点后再试。');chunks.push(ids)}
 for(const match of text.matchAll(/[\p{Script=Han}]+|[,.!?]/gu)){
  const word=match[0];
  if(/^[,.!?]$/.test(word)){seq=seq.trimEnd()+word+' ';trans.push(word);if(seq.length>145||(/[.!?]/.test(word)&&seq.length>74))flush();continue}
  const py=pinyinPro.pinyin(word,{type:'array',toneType:'num',toneSandhi:true});
  const start=segmenter?new Set([...segmenter.segment(word)].map(z=>z.index)):new Set();
  let off=0;
  for(const [i,c] of [...word].entries()){
   let key=py[i]?.replace('ü','v').replace(/0$/,'5');
   if(key&&!/\d$/.test(key))key+='5';
   const code=ipa[key]||({'嗯':ipa['en4'],'唔':ipa['wu2']})[c];
   if(!code)throw Error('暂时无法读出「'+c+'」，请换成同音字。');
   if(seq.length>245||(seq.length>212&&start.has(off)))flush();
   if(seq&&!seq.endsWith(' ')&&start.has(off))seq+=' ';
   seq+=code;trans.push(key);off+=c.length
  }
 }
 flush();return {chunks,trans:trans.join(' ')}
}
async function render({text,voice,speed,fix}){
 const start=performance.now(),normalized=normalize(text),{chunks,trans}=encode(normalized,fix), parts=[];let count=0;
 for(let i=0;i<chunks.length;i++){
  status('正在合成第 '+(i+1)+' / '+chunks.length+' 段',i/chunks.length);
  const ids=chunks[i],off=(ids.length-1)*256;
  const result=await net.run({
   input_ids:new ort.Tensor('int64',BigInt64Array.from([0,...ids,0],BigInt),[1,ids.length+2]),
   style:new ort.Tensor('float32',voices[voice].slice(off,off+256),[1,256]),
   speed:new ort.Tensor('float32',Float32Array.of(speed),[1])
  });
  const pcm=result[net.outputNames[0]].data;
  if(!pcm.length||!pcm.every(Number.isFinite))throw Error('模型返回异常音频，请缩短文稿后再试。');
  parts.push(pcm);count+=pcm.length
 }
 const samples=new Float32Array(count);let offset=0;
 for(const part of parts){samples.set(part,offset);offset+=part.length}
 postMessage({samples,ms:performance.now()-start,trans,normalized},[samples.buffer])
}
