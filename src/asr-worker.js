import {pipeline,env} from '@huggingface/transformers';
env.allowLocalModels=false;
env.useBrowserCache=true;
env.useWasmCache=false;
env.backends.onnx.wasm.wasmPaths=new URL('./vendor/',import.meta.url).href;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.proxy=false;
let recognizer;
async function prepare(){if(!recognizer)recognizer=pipeline('automatic-speech-recognition','onnx-community/whisper-tiny',{device:'wasm',dtype:'q8',progress_callback:progress=>{if(progress.status==='progress'||progress.status==='ready'||progress.status==='initiate')self.postMessage({type:'PROGRESS',file:progress.file||'',progress:progress.progress||0,status:progress.status});}}).catch(error=>{recognizer=null;throw error;});return recognizer;}
self.onmessage=async event=>{const message=event.data;try{const engine=await prepare();if(message.type==='PREPARE'){self.postMessage({type:'READY'});return;}const result=await engine(message.audio,{language:'korean',task:'transcribe',return_timestamps:false,chunk_length_s:20,stride_length_s:0});self.postMessage({type:'RESULT',id:message.id,text:String(result.text||'').trim(),start:message.start});}catch(error){self.postMessage({type:'ERROR',id:message.id,error:String(error.message||error)});}};
