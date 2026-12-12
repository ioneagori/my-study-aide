import {profileKey} from './asr-config.mjs';
import {put,get,remove,sessionItems,deleteSession} from './database.mjs';
import {makeRecord,studyBlocks,createStudyDocument} from './summary.mjs';
const namespace='msa-v1';let worker;
let meterTimer=null,stopPromise=null,engineProfile=null;
let live=null,context=null,streams=[],recorder=null,collector=null,queue=[],processing=false,pcmIndex=0,audioIndex=0,writes=Promise.resolve(),modelReady=false,currentItem=null;
function publish(){if(!live)return;live.pending=queue.length+(processing?1:0)+(live.generating?1:0);chrome.runtime.sendMessage({namespace,to:'background',type:'SNAPSHOT',snapshot:{...live,records:[...live.records]}}).catch(()=>{});}
const clock=seconds=>String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(Math.floor(seconds%60)).padStart(2,'0');
export function resample(audio,from,to=16000){if(from===to)return audio;const length=Math.floor(audio.length*to/from);const result=new Float32Array(length);for(let i=0;i<length;i++){const position=i*from/to;const left=Math.floor(position);const mix=position-left;result[i]=audio[left]*(1-mix)+(audio[Math.min(left+1,audio.length-1)]||0)*mix;}return result;}
async function drain(){if(processing||!queue.length||!modelReady)return;const item=queue.shift();currentItem=item;processing=true;try{const chunk=await get('pcm',[item.sessionId,item.index]);if(!chunk)throw new Error('전사할 오디오 구간을 찾지 못했습니다.');worker.postMessage({type:'TRANSCRIBE',profile:engineProfile,id:item.index,audio:chunk.audio,start:chunk.start},[chunk.audio.buffer]);}catch(error){processing=false;currentItem=null;live.error=error.message;drain();}publish();}
function requeueCurrent(){if(currentItem&&!queue.some(item=>item.sessionId===currentItem.sessionId&&item.index===currentItem.index))queue.unshift(currentItem);currentItem=null;processing=false;}
async function handleWorkerMessage(event){const message=event.data;if(message.type==='READY'){modelReady=true;if(live){live.status='음성 인식 준비 완료';live.error='';}publish();drain();return;}if(message.type==='PROGRESS'){if(live){live.status=message.status==='ready'?'음성 인식 준비 완료':'음성 인식 파일 준비 중'+(message.progress?' · '+Math.round(message.progress)+'%':'');publish();}return;}if(message.type==='ERROR'){modelReady=false;requeueCurrent();if(live){live.error='음성 인식 오류: '+message.error;live.status='오디오는 보관됩니다. 인식 엔진을 다시 준비해 주세요.';publish();}return;}if(message.type==='RESULT'&&live){
  live.records=live.records.filter(record=>record.chunkIndex!==message.id&&record.id!=='segment-'+message.id);
  for(const [index,segment] of (message.segments||[]).entries())live.records.push({...makeRecord(segment.text,clock(segment.start),'segment-'+message.id+'-'+index),chunkIndex:message.id,seconds:segment.start});
  live.records.sort((a,b)=>(a.seconds??0)-(b.seconds??0));
  live.reviewSegments=(live.reviewSegments||[]).filter(item=>item.index!==message.id);
  for(const warning of message.warnings||[])live.reviewSegments.push({index:message.id,...warning});
  if(!message.warnings?.length)await remove('pcm',[live.id,message.id]);
  currentItem=null;processing=false;live.status=live.recording?'녹음 중 · 전사 완료':'전사 마무리 중';
  await finalizeLive();
  publish();drain();}}

async function finalizeLive(){
  if(!live||live.recording||live.stopping||live.generating||processing||queue.length||live.generating)return;
  live.status=live.reviewSegments?.length?'확인이 필요한 구간 '+live.reviewSegments.length+'개 · 녹음은 보관됩니다.':'기록 완료';
  if(live.autoGenerate&&!live.generatedDocument&&!live.reviewSegments?.length&&live.records.length){
   live.generating=true;live.status='기록 완료 · 요약과 학습자료 정리 중…';publish();
   try{const generated=await chrome.runtime.sendMessage({namespace,to:'background',type:'GENERATE_AUTOMATIC',records:live.records,title:live.title,generation:live.generation||{}});
    if(!generated?.ok||!Array.isArray(generated.document?.blocks)){if(generated?.error?.includes('취소'))throw new Error(generated.error);const settings=live.generation||{};live.generatedDocument=createStudyDocument(studyBlocks(live.records,settings.topic||'',settings.ratio??30),live.title,settings);live.generationNotice='요약 실행기에 연결하지 못해 원문 기준 초안을 만들었습니다. '+(generated?.error||'최신 보조 프로그램을 연결해주세요.');}
    else{live.generatedDocument=generated.document;live.generatedSummary=generated.summaryText;live.summarySections=generated.summarySections;live.summaryFallbacks=generated.summaryFallbacks;}
    live.generatedAt=Date.now();live.status=generated?.ok?'기록 · 요약 · 학습자료 생성 완료':'기록 · 원문 기준 초안 생성 완료';
   }catch(error){live.error=error.message;live.status='기록 완료 · 자료 생성 중단';live.autoGenerate=false;}finally{live.generating=false;}
  }
  const stored=await get('sessions',live.id);await put('sessions',{...live,mimeType:recorder?.mimeType||stored?.mimeType||'audio/webm'});
}
function createWorker(){const instance=new Worker('asr-worker.js',{type:'module'});instance.onmessage=event=>{if(instance===worker)handleWorkerMessage(event).catch(error=>{modelReady=false;requeueCurrent();if(live){live.error='전사 저장 오류: '+error.message;publish();}});};instance.onerror=event=>{if(instance!==worker)return;modelReady=false;requeueCurrent();if(live){live.error='음성 인식 실행 오류: '+(event.message||'실행 파일을 확인해주세요.');publish();}};return instance;}
function prepareEngine(profile=live?.asrProfile){engineProfile=profileKey(profile);modelReady=false;requeueCurrent();worker?.terminate();worker=createWorker();worker.postMessage({type:'PREPARE',profile:engineProfile});}
async function restore(snapshot){if(live?.recording||processing)throw new Error('현재 기록이 끝난 뒤 복구해주세요.');const stored=await get('sessions',snapshot.id);if(!stored)throw new Error('복구할 녹음을 찾지 못했습니다.');live={...snapshot,recording:false,pendingRecovery:false,error:'',records:[...(snapshot.records||[])],status:'저장된 오디오 전사 준비 중'};queue=(await sessionItems('pcm',snapshot.id)).map(chunk=>({sessionId:snapshot.id,index:chunk.index}));processing=false;currentItem=null;publish();return {ok:true,snapshot:live};}
worker=createWorker();
async function retryEngine(message){if(live)live.asrProfile=profileKey(message.profile||live.asrProfile);if(live&&!live.recording&&!processing&&!queue.length){queue=(await sessionItems('pcm',live.id)).map(chunk=>({sessionId:live.id,index:chunk.index}));}prepareEngine();return {ok:true};}
function publishMeter(){if(!live?.recording||!analyser)return;const frequencies=new Uint8Array(analyser.frequencyBinCount),wave=new Float32Array(analyser.fftSize);analyser.getByteFrequencyData(frequencies);analyser.getFloatTimeDomainData(wave);let energy=0;for(const value of wave)energy+=value*value;const rms=Math.sqrt(energy/wave.length);const bands=Array.from({length:20},(_,index)=>{const from=Math.max(1,Math.floor(Math.pow(frequencies.length,index/20)));const to=Math.min(frequencies.length,Math.max(from+1,Math.floor(Math.pow(frequencies.length,(index+1)/20))));let peak=0;for(let i=from;i<to;i++)peak=Math.max(peak,frequencies[i]);return rms<.0001?0:Math.min(1,peak/255*Math.min(1,Math.sqrt(rms)*5));});chrome.runtime.sendMessage({namespace,to:'background',type:'METER',sessionId:live.id,bands}).catch(()=>{});}
let analyser=null;
async function begin(message){
  if(live?.recording||processing||queue.length)throw new Error('현재 기록이 끝난 뒤 시작해주세요.');
  streams=[];context=new AudioContext({sampleRate:16000});
  try{
    let tabStream,microphone;
    if(message.streamId){tabStream=await navigator.mediaDevices.getUserMedia({audio:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:message.streamId}},video:false});streams.push(tabStream);}
    if(message.source!=='system'){microphone=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});streams.push(microphone);}
    const destination=context.createMediaStreamDestination();
    for(const stream of streams){const source=context.createMediaStreamSource(stream);const gain=context.createGain();gain.gain.value=streams.length>1?.5:1;source.connect(gain).connect(destination);if(stream===tabStream)source.connect(context.destination);}
    await context.audioWorklet.addModule('pcm-worklet.js');collector=new AudioWorkletNode(context,'pcm-collector');const mixed=context.createMediaStreamSource(destination.stream);mixed.connect(collector);analyser=context.createAnalyser();analyser.fftSize=256;analyser.smoothingTimeConstant=.65;mixed.connect(analyser);const silence=context.createGain();silence.gain.value=0;collector.connect(silence).connect(context.destination);
    const id='lecture-'+crypto.randomUUID();live={id,title:message.title,recording:true,records:[],source:message.source,asrProfile:profileKey(message.profile),startedAt:Date.now(),status:modelReady?'녹음 중':'녹음 중 · 음성 인식 파일 준비 중',error:'',pending:0,reviewSegments:[],autoGenerate:!!message.autoGenerate,generation:message.generation||{},tabId:message.tabId,sourceUrl:message.sourceUrl||''};queue=[];processing=false;audioIndex=0;pcmIndex=0;writes=Promise.resolve();
    const mimeType=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type));recorder=new MediaRecorder(destination.stream,mimeType?{mimeType}:{});
    await put('sessions',{...live,mimeType:recorder.mimeType});
    collector.port.onmessage=event=>{if(event.data.type==='flushed')return;const {audio,start,sampleRate}=event.data;if(!audio?.length)return;const index=pcmIndex++;const converted=resample(audio,sampleRate);writes=writes.then(()=>put('pcm',{sessionId:id,index,audio:converted,start})).then(()=>{queue.push({sessionId:id,index});publish();drain();}).catch(error=>{live.error='오디오 보관 오류: '+error.message;stop().catch(()=>{});});};
    recorder.ondataavailable=event=>{if(!event.data.size)return;const index=audioIndex++;writes=writes.then(()=>put('audio',{sessionId:id,index,blob:event.data})).catch(error=>{live.error='녹음 저장 오류: '+error.message;stop().catch(()=>{});});};
    streams.forEach(stream=>stream.getTracks().forEach(track=>track.addEventListener('ended',()=>{if(live?.recording)stop().catch(()=>{});})));recorder.start(10000);await context.resume();clearInterval(meterTimer);meterTimer=setInterval(publishMeter,100);if(!modelReady||engineProfile!==live.asrProfile)prepareEngine(live.asrProfile);else worker.postMessage({type:'PREPARE',profile:engineProfile});publish();return {ok:true,snapshot:live};
  }catch(error){streams.forEach(stream=>stream.getTracks().forEach(track=>track.stop()));await context?.close();context=null;throw error;}
}
async function finishStop(){if(!live?.recording)return {ok:true,snapshot:live};live.durationSeconds=Math.max(0,(Date.now()-live.startedAt)/1000);live.recording=false;live.stopping=true;clearInterval(meterTimer);meterTimer=null;live.status='녹음 저장 · 전사 마무리 중';await new Promise(resolve=>{if(!collector)return resolve();const timer=setTimeout(()=>{collector.port.removeEventListener('message',done);resolve();},2000);const done=event=>{if(event.data.type!=='flushed')return;clearTimeout(timer);collector.port.removeEventListener('message',done);resolve();};collector.port.addEventListener('message',done);collector.port.postMessage('flush');});await new Promise(resolve=>{if(!recorder||recorder.state==='inactive')return resolve();recorder.addEventListener('stop',resolve,{once:true});recorder.stop();});await writes;streams.forEach(stream=>stream.getTracks().forEach(track=>track.stop()));collector?.disconnect();await context?.close();context=null;live.stopping=false;await put('sessions',{...live,mimeType:recorder?.mimeType||'audio/webm'});await finalizeLive();publish();return {ok:true,snapshot:live};}
function stop(){return stopPromise??=finishStop().finally(()=>{stopPromise=null;});}
async function discardSession(id){if(typeof id!=='string'||!id)throw new Error('삭제할 강의를 찾지 못했습니다.');if(live?.id===id&&(live.recording||live.stopping||live.generating||processing||queue.length))throw new Error('녹음과 전사가 끝난 뒤 삭제해주세요.');await deleteSession(id);if(live?.id===id)live=null;return {ok:true};}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(sender.id!==chrome.runtime.id||message?.namespace!==namespace||message.to!=='offscreen')return;const operation=message.type==='RELEASE_ENGINE'?(live?.recording||processing||queue.length?Promise.reject(new Error('전사 중인 엔진은 해제할 수 없습니다.')):(worker?.terminate(),worker=null,modelReady=false,Promise.resolve({ok:true}))):message.type==='START'?begin(message):message.type==='STOP'?stop():message.type==='STATUS'?Promise.resolve({ok:true,snapshot:live}):message.type==='RESTORE'?restore(message.snapshot):message.type==='DELETE_SESSION'?discardSession(message.id):message.type==='PREPARE'?retryEngine(message):Promise.reject(new Error('지원하지 않는 요청'));operation.then(respond,error=>respond({ok:false,error:error.message}));return true;});
