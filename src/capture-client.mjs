import {audioBlob} from './database.mjs';
const namespace='msa-v1';
export function captureClient(onSnapshot,onMeter=()=>{},onLinkError=()=>{}){
  const available=Boolean(globalThis.chrome?.runtime?.id);
  async function send(type,data={}){if(!available)throw new Error('설치한 확장프로그램 안에서 녹음을 실행해주세요.');const response=await chrome.runtime.sendMessage({namespace,to:'background',type,...data});if(!response?.ok)throw new Error(response?.error||'확장프로그램과 연결하지 못했습니다.');return response;}
  if(available){chrome.runtime.onMessage.addListener(message=>{if(message.namespace!==namespace||message.to!=='ui')return;if(message.type==='SNAPSHOT')onSnapshot(message.snapshot);if(message.type==='METER')onMeter(message);if(message.type==='LINK_ERROR')onLinkError(message.error);});send('STATUS').then(result=>{if(result.snapshot)onSnapshot(result.snapshot,true);}).catch(console.error);}
  return {available,send,async start(source,options={}){if(source!=='system'){const permission=await navigator.mediaDevices.getUserMedia({audio:true,video:false});permission.getTracks().forEach(track=>track.stop());}return send('START',{source,profile:options.profile});},async download(id){const blob=await audioBlob(id);const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;const suffix=blob.type.includes('mp4')?'m4a':blob.type.includes('ogg')?'ogg':blob.type.includes('wav')?'wav':'webm';link.download='my-study-aide-'+id+'.'+suffix;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}};
}
