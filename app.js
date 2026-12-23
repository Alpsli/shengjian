'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
const text=$('#text'),audio=$('#audio'),canvas=$('#bars'),btn=$('#synth'),play=$('#playbtn'),save=$('#save'),speed=$('#speed'),message=$('#message');
const voices=[['zm_yunxi','云希','男','#c8e2cd','#325d49'],['zm_yunjian','云健','男','#d5e0f4','#385572'],['zf_xiaobei','晓贝','女','#ffdcca','#954c35'],['zf_xiaoxiao','晓晓','女','#e6dbf3','#614581']];
let voice=0,mode='loading',worker,job,timer,selected,historyItems=[],index=0,initTime=0;
const examples=['重庆银行的行长说，这笔钱还得还。','原价一百九十九元，今天只要19.9元，晚上8点05分开抢。','剪完最后一个镜头，我才发现，刚才那段录音里一直有雨声。我戴上耳机听了三遍，声音还在。摘下耳机，才想起来，窗户没关。'];
function portrait(i){
 const [,name,gender,bg,ink]=voices[i];
 return '<svg aria-hidden="true" viewBox="0 0 48 48"><rect fill="'+bg+'" width="48" height="48"/><g fill="'+ink+'">'+(i===2?'<circle cx="16" cy="14" r="9"/>':i===3?'<rect x="10" y="10" width="28" height="28" rx="12"/>':'')+'<path d="M3 50Q8 34 19 34H29Q40 34 45 50"/></g><path fill="#ffdfbb" d="M19 27h10v8q-5 7-10 0"/><rect x="13" y="10" width="22" height="22" rx="10" fill="#ffe4c2"/><path fill="'+ink+'" d="'+['M11 22Q8 6 21 7L34 5Q40 13 35 23L31 15Q24 21 16 17Z','M11 23L11 14Q12 4 26 6T36 23L32 16L16 15Z','M12 23Q8 7 25 7T36 24L30 15Q21 21 15 18Z','M12 24Q9 6 25 6T36 24L31 16L30 19H15Z'][i]+'"/><g fill="'+ink+'"><circle cx="20" cy="23" r="1.2"/><circle cx="29" cy="23" r="1.2"/></g><path d="M22 27q2 2 5 0" stroke="#985338" stroke-width="1.1"/></svg><div>'+name+'<small>'+gender+'声</small></div>'
}
voices.forEach((v,i)=>{let b=document.createElement('button');b.innerHTML=portrait(i);b.setAttribute('aria-pressed',i===0);b.onclick=()=>{voice=i;all('#voices button').forEach(el=>el.setAttribute('aria-pressed',b===el))};$('#voices').append(b)});
const count=()=>$('#count').textContent=text.value.length+' / 1000';
text.oninput=count;count();
all('[data-s]').forEach(b=>b.onclick=()=>{text.value=examples[b.dataset.s];count()});
$('#clear').onclick=()=>{text.value='';count();text.focus()};
speed.oninput=()=>$('#speedReset').textContent=(+speed.value).toFixed(2)+' ×';
$('#speedReset').onclick=()=>{speed.value=1;speed.oninput()};
let ready=false;
function phase(s,msg){
 mode=s;message.textContent=msg;
 $('#lamp').className=s==='error'?'bad':s==='cold'?'cold':s==='loading'?'':'on';
 $('#state').textContent={idle:'本地运行',cold:'按需加载',busy:'正在合成',loading:'正在加载',error:'请重试'}[s];
 const active=['loading','busy'].includes(s);
 btn.disabled=false;btn.classList.toggle('busy',active);
 btn.querySelector('span').textContent=active?'停止'+(s==='loading'?'加载':'生成'):s==='error'?'重试生成':'生成配音';
 $('#synth use').setAttribute('href',s==='error'?'#back':active?'#pause':'#wave');
 $('#hint').className=s==='error'?'error':'';
 $('#hint').textContent=s==='cold'?'首次生成约下载 65 MB，可复用缓存':s==='idle'?'模型已加载，合成在本机完成':msg;
 $('.progress').hidden=!active;
 if(s!=='busy'){clearInterval(timer);$('#metric').textContent=selected?selected.metric:''}
}
function reset(s,msg){worker?.terminate();worker=null;ready=false;phase(s,msg)}
function openEngine(){
 const w=new Worker('engine.js');worker=w;
 w.onerror=e=>{if(w===worker)reset('error','无法加载推理引擎，请检查网络或更新浏览器。')};
 w.onmessage=({data:d})=>{
  if(worker!==w)return;
  if(d.error){
   if(d.fatal)reset('error',d.error);
   else{phase('idle',d.error);$('#hint').textContent=d.error}
   return
  }
  if(d.ready){
   ready=true;phase('busy','正在处理文稿…');$('.progress i').style.width='3%';
   const t=performance.now();$('#metric').textContent='0.0 秒';timer=setInterval(()=>$('#metric').textContent=((performance.now()-t)/1000).toFixed(1)+' 秒',200);
   return
  }
  if(d.msg){message.textContent=d.msg;$('#hint').textContent=d.msg;$('.progress i').style.width=(4+95*d.progress)+'%';return}
  if(d.samples){try{finish(d)}catch(e){phase('idle','生成异常 · '+e.message)}}
 };
}
btn.onclick=()=>{
 if(mode==='busy'||mode==='loading'){reset('cold','已停止，缓存的资源可继续使用。');return}
 const value=text.value.trim();
 if(!/[\p{Script=Han}0-9０-９]/u.test(value)||/[A-Za-z]/.test(value.replace(/wi-?fi|AI/gi,''))){
  $('#hint').textContent=message.textContent='请输入普通话文稿，英文请改写为中文读法。';text.focus();return
 }
 audio.pause();job={text:value,voice:voices[voice][0],label:voices[voice][1],speed:+speed.value,fix:$('#fix').checked};
 phase('loading',ready?'正在准备音色…':'正在读取本地缓存和模型资源…');$('.progress i').style.width='3%';
 try{if(!worker)openEngine();worker.postMessage(job)}catch(e){reset('error','当前浏览器无法启动推理，请使用新版 Chrome、Edge 或 Safari。')}
};
text.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)&&!['busy','loading'].includes(mode)){e.preventDefault();btn.click()}};

function wav(pcm){
 let b=new ArrayBuffer(44+pcm.length*2),v=new DataView(b);
 const tag=(o,s)=>Array.from(s).forEach((x,i)=>v.setUint8(o+i,x.charCodeAt(0)));
 const u=(o,x)=>v.setUint32(o,x,true),h=(o,x)=>v.setUint16(o,x,true);
 tag(0,'RIFF');u(4,b.byteLength-8);tag(8,'WAVEfmt ');u(16,16);h(20,1);h(22,1);u(24,24000);u(28,48000);h(32,2);h(34,16);tag(36,'data');u(40,pcm.length*2);
 let peak=1;for(const x of pcm)peak=Math.max(peak,Math.abs(x));
 for(let i=0;i<pcm.length;i++)v.setInt16(44+2*i,Math.round(32767*pcm[i]/peak),true);
 return new Blob([b],{type:'audio/wav'})
}
const fmt=s=>[Math.floor(s/60),Math.floor(s%60)].map(x=>String(x).padStart(2,'0')).join(':');
function finish({samples,ms,trans,normalized}){
 const url=URL.createObjectURL(wav(samples)),seconds=samples.length/24000,peaks=new Float32Array(600);
 for(let i=0;i<samples.length;i++){const j=Math.floor(i*600/samples.length);peaks[j]=Math.max(peaks[j],Math.abs(samples[i]))}
 const record={...job,seconds,trans,normalized,url,peaks,id:++index,metric:'音频 '+seconds.toFixed(2)+' 秒　·　耗时 '+(ms/1000).toFixed(2)+' 秒　·　RTF '+(ms/1000/seconds).toFixed(2)};
 historyItems.unshift(record);
 if(historyItems.length>8)URL.revokeObjectURL(historyItems.pop().url);
 phase('idle','生成完成');select(record)
}
function select(item){
 audio.pause();audio.src=item.url;selected=item;
 save.href=item.url;save.download='声笺-'+item.label+'-'+String(item.id).padStart(2,'0')+'.wav';save.removeAttribute('aria-disabled');
 $('#take').textContent=item.label+' · '+item.speed.toFixed(2)+' ×';
 $('#duration').textContent=fmt(item.seconds);$('#pos').textContent='00:00';
 play.disabled=false;
 $('#words').textContent=item.normalized;$('#phones').textContent=item.trans;
 $('#pronunciation').hidden=false;$('#history').hidden=false;
 if(mode==='idle'){message.textContent='第 '+item.id+' 条　·　'+(item.fix?'已启用纠音':'原始读音');$('#metric').textContent=item.metric}
 $('#list').replaceChildren();
 for(const r of historyItems){
  const b=document.createElement('button');
  b.innerHTML='<svg><use href="#play"/></svg><span></span><small></small>';
  b.querySelector('span').textContent=r.text;
  b.querySelector('small').textContent=r.label+' · '+r.speed+'× · '+r.seconds.toFixed(1)+' 秒';
  b.setAttribute('aria-current',item===r);b.onclick=()=>{select(r);listen()};$('#list').append(b)
 }
 draw()
}
function listen(){audio.play().catch(()=>message.textContent='请点击播放按钮试听')}
play.onclick=()=>audio.paused?listen():audio.pause();
function draw(){
 const w=canvas.clientWidth,h=canvas.clientHeight,r=devicePixelRatio||1;
 canvas.width=w*r;canvas.height=h*r;
 const c=canvas.getContext('2d');c.scale(r,r);
 const pct=selected?audio.currentTime/selected.seconds:0;
 canvas.setAttribute('aria-valuenow',Math.round(pct*100));
 const n=Math.floor(w/5);
 for(let i=0;i<n;i++){
  let amp=0;
  if(selected)for(let j=Math.floor(i*600/n);j<(i+1)*600/n;j++)amp=Math.max(amp,selected.peaks[j]);
  const bar=selected?Math.max(3,Math.min(1,Math.sqrt(amp)*1.28)*h):3+Math.pow(Math.sin(i*.13),4)*(9+14*Math.cos(i*23)**2);
  c.fillStyle=selected?(i/n<pct?'#bffc91':'#80bea5'):'#497265';c.fillRect(5*i,(h-bar)/2,2.8,bar)
 }
}
audio.ontimeupdate=()=>{$('#pos').textContent=fmt(audio.currentTime);draw()};
audio.onplay=audio.onpause=()=>{play.querySelector('use').setAttribute('href',audio.paused?'#play':'#pause');play.setAttribute('aria-label',audio.paused?'播放':'暂停')};
canvas.onclick=e=>{if(selected)audio.currentTime=e.offsetX/canvas.clientWidth*selected.seconds};
canvas.onkeydown=e=>{if(selected&&['ArrowRight','ArrowLeft'].includes(e.key))audio.currentTime=Math.max(0,Math.min(selected.seconds,audio.currentTime+(e.key==='ArrowRight'?1:-1)))};
new ResizeObserver(draw).observe(canvas);draw();
phase('cold','首次生成约需 65 MB 流量，建议使用无线网络。');
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

