import {profiles,profileKey} from './asr-config.mjs';
import {pipeline,env} from '@huggingface/transformers';
import * as ort from 'onnxruntime-web/webgpu';
import {createSileroDetector} from './silero-vad.mjs';
import {transcribeSpeech} from './asr-quality.mjs';
env.allowLocalModels=false;env.useBrowserCache=true;env.useWasmCache=false;
env.backends.onnx.wasm.wasmPaths=new URL('./vendor/',import.meta.url).href;
env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false;
let preparation;
async function prepare(profile){
  return preparation??= (async()=>{
    const detect=await createSileroDetector(ort,new URL('./models/silero-vad-v5.1.onnx',import.meta.url).href);
    const recognize=await pipeline('automatic-speech-recognition',profiles[profileKey(profile)].model,{device:'wasm',dtype:'q8',progress_callback:progress=>{if(['progress','ready','initiate'].includes(progress.status))self.postMessage({type:'PROGRESS',file:progress.file||'',progress:progress.progress||0,status:progress.status});}});
    return {detect,recognize};
  })().catch(error=>{preparation=null;throw error;});
}
self.onmessage=async event=>{const message=event.data;try{
  const {detect,recognize}=await prepare(message.profile);if(message.type==='PREPARE'){self.postMessage({type:'READY',profile:profileKey(message.profile)});return;}
  const result=await transcribeSpeech(message.audio,message.start,detect,audio=>recognize(audio,{language:'korean',task:'transcribe',return_timestamps:false,chunk_length_s:20,stride_length_s:0,max_new_tokens:256}));
  self.postMessage({type:'RESULT',id:message.id,...result});
}catch(error){self.postMessage({type:'ERROR',id:message.id,error:String(error.message||error)});}};
