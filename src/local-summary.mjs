import {discourseOnly} from './text-flow.mjs';
import {MATERIAL_STYLE,notesText,dedupeText} from './lecture-material.mjs';
const byteLength=value=>new TextEncoder().encode(JSON.stringify(value)).length;
const unique=items=>[...new Set(items.filter(Boolean))];
function batches(items,limit=40000,maxItems=10){const result=[];let batch=[];for(const item of items){if(byteLength([item])>limit)throw new Error('정리할 문단이 너무 깁니다. 원문 문단을 나눠주세요.');if(batch.length&&(byteLength([...batch,item])>limit||batch.length>=maxItems)){result.push(batch);batch=[];}batch.push(item);}if(batch.length)result.push(batch);return result;}
export function localSummaryClient(api,onProgress=()=>{}){
 let port=null,busy=false,pending=null,inactivity=null,requestId=null,cancelled=false,position={};
 const clear=()=>{clearTimeout(inactivity);inactivity=null;};
 const fail=error=>{clear();const previous=pending;pending=null;previous?.reject(error);};
 const arm=()=>{clear();inactivity=setTimeout(()=>fail(new Error('정리 엔진 응답이 지연됐습니다. 원문은 보존됩니다. 다시 시도해주세요.')),180000);};
 function cancel(){if(!busy)return;cancelled=true;port?.postMessage({type:'CANCEL'});fail(new Error('자료 정리를 취소했습니다. 기존 내용은 유지됩니다.'));}
 const call=(phase,sections)=>{if(cancelled)throw new Error('자료 정리를 취소했습니다.');requestId='material-'+crypto.randomUUID();return new Promise((resolve,reject)=>{pending={resolve,reject};arm();port.postMessage({type:'SUMMARIZE',jobId:requestId,style:MATERIAL_STYLE,phase,sections});});};
 async function summarize(sourceSections){
  if(busy)throw new Error('강의 전체를 정리하고 있습니다.');
  if(!api?.runtime?.connectNative)throw new Error('확장프로그램에서 최신 보조 프로그램을 연결해주세요.');
  if(!Array.isArray(sourceSections)||!sourceSections.length)throw new Error('정리할 강의 원문이 없습니다.');
  busy=true;cancelled=false;
  try{
   const info=await new Promise((resolve,reject)=>{pending={resolve,reject};arm();port=api.runtime.connectNative('io.mystudyaide.helper');port.onMessage.addListener(message=>{if(message.type==='READY'){clear();const previous=pending;pending=null;previous?.resolve(message);return;}if(message.jobId!==requestId)return;if(message.type==='SUMMARY_PROGRESS'){arm();onProgress({...position,...message});return;}if(message.type==='SUMMARY_RESULT'){clear();const previous=pending;pending=null;previous?.resolve(message);return;}if(['ERROR','CANCELLED'].includes(message.type))fail(new Error(message.error||'자료 정리를 취소했습니다.'));});port.onDisconnect.addListener(()=>fail(new Error('정리 엔진 연결이 종료됐습니다. 원문은 보존됩니다. 최신 보조 프로그램을 확인해주세요.')));});
   if(info.summaryRuntime===false)throw new Error('요약 실행기가 없는 보조 프로그램입니다. 0.2.0 이상 설치 ZIP으로 다시 연결해주세요.');
   if(info.summaryStyle!==MATERIAL_STYLE)throw new Error('전체 강의 정리를 지원하는 0.2.0 이상 보조 프로그램으로 업데이트해주세요.');
   const sourceIndex=new Map(sourceSections.map((section,i)=>[String(i),section]));const mapped=[];const sourceBatches=batches(sourceSections.map((section,i)=>({id:String(i),title:section.title,text:section.text})));
   for(const [index,batch] of sourceBatches.entries()){
    position={stage:'map',batch:index+1,batches:sourceBatches.length};onProgress(position);const response=await call('map',batch);
    if(!Array.isArray(response.sections))throw new Error('강의 정리 결과 형식을 확인하지 못했습니다.');
    const handled=new Set(response.sections.filter(note=>typeof note.text==='string'&&note.text.trim()).map(note=>note.sourceSection??0));if(batch.some((_,index)=>!handled.has(index)))throw new Error('일부 강의 구간의 정리 결과가 비어 있습니다. 원문은 보존됩니다. 다시 정리해주세요.');
    for(const note of response.sections){const source=sourceIndex.get(batch[note.sourceSection??0]?.id);if(!source||typeof note.text!=='string'||!note.text.trim())continue;mapped.push({...note,title:String(note.title||'핵심 내용'),source:source.source,sourceRefs:source.sourceRefs||[],recordId:source.recordId});}
   }
   if(!mapped.length)throw new Error('학습할 내용을 찾지 못했습니다. 강의 원문을 확인해주세요.');
   const groupPlans=[];let materialTitle='',overview='',organizationFallback=false;
   const outlineItems=mapped.map((section,id)=>({id,title:section.title,text:section.text.slice(0,100)}));
   for(const batch of mapped.length===1?[]:batches(outlineItems,12000,36)){
    position={stage:'outline'};onProgress(position);
    try{const response=await call('outline',batch);const validIds=new Set(batch.map(x=>x.id));const ids=(response.groups||[]).flatMap(group=>group.ids||[]);if(ids.length!==validIds.size||new Set(ids).size!==ids.length||ids.some(id=>!validIds.has(id)))throw new Error('목차 항목 누락');for(const group of response.groups)groupPlans.push({title:String(group.title||'핵심 내용'),ids:group.ids});if(!materialTitle)materialTitle=String(response.title||'');if(!overview)overview=String(response.overview||'');}
    catch(error){if(cancelled)throw error;throw new Error('전체 목차를 구성하지 못했습니다. 원문은 보존됩니다. 다시 정리해주세요. '+error.message);}
   }
   if(byteLength(outlineItems)>12000||outlineItems.length>36){
    const higher=[];const items=groupPlans.map((group,id)=>({id,title:group.title,text:mapped[group.ids[0]].text.slice(0,70)}));
    for(const batch of batches(items,12000,36)){
     try{const response=await call('outline',batch);const ids=(response.groups||[]).flatMap(group=>group.ids||[]);const expected=new Set(batch.map(item=>item.id));if(ids.length!==expected.size||new Set(ids).size!==ids.length||ids.some(id=>!expected.has(id)))throw new Error('상위 목차 누락');for(const group of response.groups)higher.push({title:group.title,ids:group.ids.flatMap(id=>groupPlans[id].ids)});if(items.length<=36&&byteLength(items)<=12000){materialTitle=String(response.title||materialTitle);overview=String(response.overview||overview);}}
     catch(error){if(cancelled)throw error;throw new Error('전체 주제 통합을 마치지 못했습니다. 원문은 보존됩니다. 다시 정리해주세요. '+error.message);}
    }
    groupPlans.splice(0,groupPlans.length,...higher);
   }
   if(mapped.length===1){groupPlans.push({title:mapped[0].title,ids:[0]});materialTitle=mapped[0].title;}
   const sections=[];let mergeFallbacks=0;
   for(const [groupIndex,group] of groupPlans.entries()){
    const notes=group.ids.map(id=>mapped[id]);const sourceRefs=unique(notes.flatMap(note=>note.sourceRefs));const sources=unique(notes.map(note=>note.source));const tables=[];const tableKeys=new Set();for(const note of notes){for(const table of note.tables|| (note.table?[note.table]:[])){const key=JSON.stringify(table);if(!tableKeys.has(key)){tables.push(table);tableKeys.add(key);}}}
    let text,sectionTitle=group.title;
    if(notes.length===1)text=notes[0].text;
    else{position={stage:'merge',completed:groupIndex,total:groupPlans.length};onProgress(position);const parts=[];for(const batch of batches(notes.map(note=>({title:note.title,text:note.text,table:note.table||null})),13000)){try{const response=await call('merge',[{title:group.title,notes:batch}]);if(!response.sections?.[0]?.text?.trim())throw new Error('빈 통합 문단');if(!parts.length&&response.sections[0].title)sectionTitle=response.sections[0].title;parts.push(response.sections[0].text);mergeFallbacks+=response.mergeFallbacks||0;}catch(error){if(cancelled)throw error;parts.push(batch.map(note=>note.text).join('\n'));mergeFallbacks++;}}text=dedupeText(parts.join('\n'));}
    sections.push({title:sectionTitle,text:dedupeText(text),tables,source:sources.join(' / '),sourceRefs,recordId:notes[0].recordId});
   }
   return {text:notesText(sections),sections,title:materialTitle,overview,style:MATERIAL_STYLE,scope:'full-transcript',processedChunks:sourceSections.length,fallbacks:mergeFallbacks,organizationFallback,model:'Qwen3-4B-Instruct-2507 Q4_K_M'};
  }finally{clear();const previous=port;port=null;pending=null;requestId=null;busy=false;previous?.disconnect();}
 }
 return {summarize,cancel,isBusy:()=>busy};
}
export function summaryProgressText(progress){
 if(progress.stage==='download_model')return '정리 모델 다운로드 · '+Math.min(100,Math.floor((progress.bytes||0)/Math.max(1,progress.totalBytes||2497280736)*100))+'% · 첫 사용 한 번';
 if(progress.stage==='verify_model')return '정리 모델 확인 중…';if(progress.stage==='load_model')return '정리 엔진 준비 중…';if(progress.stage==='wait_engine')return '앞선 자료 정리가 끝나기를 기다리는 중…';
 if(progress.stage==='outline')return '전체 목차 구성 · 같은 주제 묶는 중…';if(progress.stage==='merge')return '설명·예시 통합'+(progress.total?' · '+progress.completed+'/'+progress.total:'')+'…';
 return '전체 강의 읽는 중'+(progress.batches?' · '+progress.batch+'/'+progress.batches:'')+(progress.total?' · 문단 '+progress.completed+'/'+progress.total:'')+'…';
}
export function summarySourceSections(records){
 const members=[];let offset=0;for(const record of records){const text=String(record.text||'').trim().replace(/((?:습니다|습니까|니다|있어요|없어요|거예요|거죠|네요|세요|어요|아요|죠))(?=\s|$)/g,'$1.').replace(/\.{2,}/g,'.');if(!text)continue;members.push({record,text,start:offset,end:offset+text.length});offset+=text.length+1;}
 const speech=members.map(item=>item.text).join(' ');if(!speech)return [];
 const raw=globalThis.Intl?.Segmenter?[...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(speech)].map(item=>({text:item.segment.trim(),start:item.index,end:item.index+item.segment.length})):[{text:speech,start:0,end:speech.length}];
 const pieces=[];for(const part of raw){if(!part.text||discourseOnly(part.text))continue;if(part.text.length<=2400){pieces.push(part);continue;}let from=0;while(from<part.text.length){let to=Math.min(from+2300,part.text.length);if(to<part.text.length){const boundary=part.text.lastIndexOf(' ',to);if(boundary>from+1600)to=boundary;}pieces.push({text:part.text.slice(from,to).trim(),start:part.start+from,end:part.start+to});from=to;}}
 const sections=[];let current=[],length=0;function flush(){if(!current.length)return;const selected=members.filter(member=>current.some(part=>member.end>part.start&&member.start<part.end));const first=selected[0].record,last=selected.at(-1).record;sections.push({title:'강의 원문',text:current.map(part=>part.text).join(' '),source:first.time===last.time?first.time:first.time+'–'+last.time,sourceRefs:selected.map(item=>item.record.id),recordId:first.id});current=[];length=0;}
 for(const part of pieces){if(current.length&&length+part.text.length+1>2400)flush();length+=part.text.length+(current.length?1:0);current.push(part);}flush();return sections;
}
