class PCMCollector extends AudioWorkletProcessor{
  constructor(){super();this.frames=[];this.length=0;this.start=0;this.port.onmessage=event=>{if(event.data==='flush'){this.flush();this.port.postMessage({type:'flushed'});}};}
  flush(){if(!this.length)return;const audio=new Float32Array(this.length);let offset=0;for(const frame of this.frames){audio.set(frame,offset);offset+=frame.length;}this.port.postMessage({audio,start:this.start,sampleRate},[audio.buffer]);this.start+=this.length/sampleRate;this.frames=[];this.length=0;}
  process(inputs){const channels=inputs[0];if(channels?.[0]?.length){const mono=new Float32Array(channels[0].length);for(const channel of channels)for(let i=0;i<mono.length;i++)mono[i]+=channel[i]/channels.length;this.frames.push(mono);this.length+=mono.length;if(this.length>=sampleRate*20)this.flush();}return true;}
}
registerProcessor('pcm-collector',PCMCollector);
