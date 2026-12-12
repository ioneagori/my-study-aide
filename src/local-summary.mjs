import {transcriptParagraphs,discourseOnly} from './text-flow.mjs';
// Text goes only to the installed native host; it does not call a remote AI service.
export function localSummaryClient(api,onProgress=()=>{}){
 let port=null,busy=false,requestId=null,pending=null,inactivity=null,cancelled=false,position={};
 const clear=()=>{clearTimeout(inactivity);inactivity=null;};
 const fail=error=>{clear();const previous=pending;pending=null;previous?.reject(error);};
 const arm=()=>{clear();inactivity=setTimeout(()=>fail(new Error('요약 엔진 응답이 지연됐습니다. 원문은 유지됩니다. 다시 시도해주세요.')),120000);};
 function cancel(){if(!busy)return;cancelled=true;port?.postMessage({type:'CANCEL'});fail(new Error('요약을 취소했습니다. 기존 내용은 유지됩니다.'));}
 async function summarize(sections,focus='',ratio=35){
  if(busy)throw new Error('강의 요약을 정리하고 있습니다.');
  if(!api?.runtime?.connectNative)throw new Error('설치한 확장프로그램에서 최신 보조 프로그램을 연결해주세요.');
  if(!Array.isArray(sections)||!sections.length)throw new Error('요약할 강의 내용이 없습니다.');
  busy=true;cancelled=false;
  try{
   const info=await new Promise((resolve,reject)=>{
    pending={resolve,reject};arm();port=api.runtime.connectNative('io.mystudyaide.helper');
    port.onMessage.addListener(message=>{
     if(message.type==='READY'){clear();const previous=pending;pending=null;previous?.resolve(message);return;}
     if(message.jobId!==requestId)return;
     if(message.type==='SUMMARY_PROGRESS'){arm();onProgress({...position,...message});return;}
     if(message.type==='SUMMARY_RESULT'){clear();const previous=pending;pending=null;previous?.resolve(message);return;}
     if(message.type==='ERROR'||message.type==='CANCELLED')fail(new Error(message.error||'요약을 취소했습니다. 기존 내용은 유지됩니다.'));
    });
    port.onDisconnect.addListener(()=>fail(new Error('요약 엔진 연결이 종료됐습니다. 원문은 유지됩니다. 최신 보조 프로그램을 확인해주세요.')));
   });
   if(!info.summaryRuntime&&!info.summaryModel)throw new Error('요약 실행기가 포함된 최신 보조 프로그램을 설치해주세요.');
   const output=[];let fallbacks=0;let model='Qwen3-4B-Instruct-2507 Q4_K_M';const fallbackReasons=[];
   for(let index=0;index<sections.length;index++){
    const section=sections[index],parts=[];
    for(let offset=0;offset<section.text.length;){
     if(cancelled)throw new Error('요약을 취소했습니다.');
     let end=Math.min(offset+9000,section.text.length);
     if(end<section.text.length){const boundary=section.text.lastIndexOf('. ',end);if(boundary>offset+6000)end=boundary+1;}
     const text=section.text.slice(offset,end);offset=end;requestId='summary-'+crypto.randomUUID();position={section:index+1,sections:sections.length};onProgress({...position,stage:'connect'});
     const result=await new Promise((resolve,reject)=>{pending={resolve,reject};arm();port.postMessage({type:'SUMMARIZE',jobId:requestId,sections:[{title:section.title,text}],focus:String(focus).slice(0,400),ratio});});
     if(!Array.isArray(result.sections)||result.sections.some(item=>typeof item?.text!=='string'))throw new Error('요약 결과의 형식을 확인하지 못했습니다.');
     parts.push(...result.sections.map(item=>({...section,...item,sourceRefs:section.sourceRefs,source:section.source,recordId:section.recordId})));fallbacks+=result.fallbacks||0;model=result.model||model;fallbackReasons.push(...(result.fallbackReasons||[]).map(reason=>({...reason,section:index})));
    }
    output.push(...parts);
   }
   if(!output.length)throw new Error('학습할 내용을 찾지 못했습니다. 강의 원문을 확인해주세요.');
   return {text:output.map(section=>section.title+'\n'+section.text).join('\n\n'),sections:output,fallbacks,fallbackReasons,model};
  }finally{clear();const previous=port;port=null;pending=null;requestId=null;busy=false;previous?.disconnect();}
 }
 return {summarize,cancel,isBusy:()=>busy};
}
export function summaryProgressText(progress){
 if(progress.stage==='download_model'){const total=progress.totalBytes||2497280256;return '요약 모델 다운로드 · '+Math.min(100,Math.floor((progress.bytes||0)/total*100))+'% · 첫 사용 한 번, 약 2.5GB';}
 if(progress.stage==='wait_engine')return '앞선 요약 작업이 끝나기를 기다리는 중…';
 if(progress.stage==='verify_model')return '다운로드한 요약 모델 확인 중…';
 if(progress.stage==='load_model')return '요약 엔진 준비 중…';
 const section=progress.sections?'원문 '+progress.section+'/'+progress.sections:'';
 return progress.total?'강의 정리 중 · '+section+' · 문단 '+progress.completed+'/'+progress.total:'강의 정리 중'+(section?' · '+section:'');
}

export function summarySourceSections(records){
 const sections=[],members=[];let offset=0;
 for(const record of records){const text=String(record.text||'').trim().replace(/((?:습니다|습니까|니다|있어요|없어요|거예요|거죠|네요|세요|어요|아요|죠))(?=\s|$)/g,'$1.').replace(/\.{2,}/g,'.');if(!text)continue;members.push({record,text,start:offset,end:offset+text.length});offset+=text.length+1;}
 const speech=members.map(item=>item.text).join(' ');const pieces=globalThis.Intl?.Segmenter?[...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(speech)].map(item=>({text:item.segment.trim(),start:item.index,end:item.index+item.segment.length})):speech.split(/(?<=[.!?。])\s+/).map(text=>({text,start:0,end:speech.length}));
 let current=[],length=0;
 function flush(){if(!current.length)return;const selected=members.filter(member=>current.some(part=>member.end>part.start&&member.start<part.end));const first=selected[0].record,last=selected.at(-1).record;sections.push({id:'source-summary-'+sections.length,title:'강의 요약',text:current.map(part=>part.text).join(' '),source:first.time===last.time?first.time:first.time+'–'+last.time,sourceRefs:selected.map(member=>member.record.id),recordId:first.id});current=[];length=0;}
 for(const part of pieces){if(!part.text||discourseOnly(part.text))continue;if(length+part.text.length>1300)flush();current.push(part);length+=part.text.length;}flush();return sections;
}
