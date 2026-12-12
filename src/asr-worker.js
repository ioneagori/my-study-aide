import {profiles,profileKey} from './asr-config.mjs';
import {pipeline,env,WhisperProcessor,WhisperTokenizer,WhisperFeatureExtractor,AutoModelForSpeechSeq2Seq,AutomaticSpeechRecognitionPipeline} from '@huggingface/transformers';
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
    let selectedModel=profiles[profileKey(profile)].model;const bundle=await fetch(new URL('./models/personal-model.json',import.meta.url)).then(response=>response.ok?response.json():{enabled:false}).catch(()=>({enabled:false}));if(profileKey(profile)==='balanced'&&bundle.enabled){if(!['whisper-base-fire-ko-r1','whisper-base-ko-lectures-r2'].includes(bundle.model))throw new Error('학습 모델 설정이 올바르지 않습니다.');env.allowLocalModels=true;env.allowRemoteModels=false;env.localModelPath=new URL('./models/',import.meta.url).href;env.useBrowserCache=false;selectedModel=bundle.model;}else{env.allowLocalModels=false;env.allowRemoteModels=true;env.useBrowserCache=true;}
    const options={device:'wasm',dtype:'q8',progress_callback:progress=>{if(['progress','ready','initiate'].includes(progress.status))self.postMessage({type:'PROGRESS',file:progress.file||'',progress:progress.progress||0,status:progress.status});}};let recognize;if(profileKey(profile)==='balanced'&&bundle.enabled){const folder=new URL('./models/'+selectedModel+'/',import.meta.url);const json=async name=>{const response=await fetch(new URL(name,folder));if(!response.ok)throw new Error('학습 모델 파일을 확인해주세요: '+name);return response.json();};const [model,tokenizerJSON,tokenizerConfig,processorConfig]=await Promise.all([AutoModelForSpeechSeq2Seq.from_pretrained(selectedModel,{...options,local_files_only:true}),json('tokenizer.json'),json('tokenizer_config.json'),json('preprocessor_config.json')]);const tokenizer=new WhisperTokenizer(tokenizerJSON,tokenizerConfig);const processor=new WhisperProcessor({}, {tokenizer,feature_extractor:new WhisperFeatureExtractor(processorConfig)},null);recognize=new AutomaticSpeechRecognitionPipeline({task:'automatic-speech-recognition',model,processor,tokenizer});}else recognize=await pipeline('automatic-speech-recognition',selectedModel,options);
    return {detect,recognize};
  })().catch(error=>{preparation=null;throw error;});
}
self.onmessage=async event=>{const message=event.data;try{
  const {detect,recognize}=await prepare(message.profile);if(message.type==='PREPARE'){self.postMessage({type:'READY',profile:profileKey(message.profile)});return;}
  const result=await transcribeSpeech(message.audio,message.start,detect,audio=>recognize(audio,{language:'korean',task:'transcribe',return_timestamps:false,chunk_length_s:20,stride_length_s:0,max_new_tokens:256,no_repeat_ngram_size:8}));
  self.postMessage({type:'RESULT',id:message.id,...result});
}catch(error){self.postMessage({type:'ERROR',id:message.id,error:String(error.message||error)});}};
