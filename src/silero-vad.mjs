import {speechRanges} from './asr-quality.mjs';
// Silero VAD v5.1 ONNX input contract: 512 samples + 64 sample context at 16 kHz.
export async function createSileroDetector(ort,model){
  const session=await ort.InferenceSession.create(model,{executionProviders:['wasm'],graphOptimizationLevel:'all'});
  const sr=new ort.Tensor('int64',BigInt64Array.from([16000n]),[]);
  return async audio=>{
    let state=new ort.Tensor('float32',new Float32Array(256),[2,1,128]);let context=new Float32Array(64);const probabilities=[];
    try{for(let offset=0;offset<audio.length;offset+=512){
      const frame=new Float32Array(576);frame.set(context);frame.set(audio.subarray(offset,Math.min(offset+512,audio.length)),64);
      const input=new ort.Tensor('float32',frame,[1,576]);let output;
      try{output=await session.run({input,state,sr});}finally{input.dispose();}
      state.dispose();state=output.stateN;probabilities.push(output.output.data[0]);output.output.dispose();context=frame.slice(-64);
    }}finally{state.dispose();}
    return speechRanges(probabilities,audio.length);
  };
}
