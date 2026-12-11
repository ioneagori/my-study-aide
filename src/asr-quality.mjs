// Conservative checks: flag suspicious output; never invent replacement words.
export function transcriptIssue(text, seconds) {
  const clean=String(text||'').normalize('NFKC').replace(/[\s\p{P}\p{S}]/gu,'');
  if(clean.length<24)return null;
  for(let size=1;size<=Math.min(64,Math.floor(clean.length/6));size++){
    let run=1;
    for(let i=size;i<clean.length;i++){
      run=clean[i]===clean[i-size]?run+1:1;
      if(run>=size*6&&run>=24&&run/clean.length>.55)return '같은 표현이 과도하게 반복되었습니다.';
    }
  }
  if(clean.length>80){const grams=new Set();for(let i=0;i<clean.length-3;i++)grams.add(clean.slice(i,i+4));if(grams.size/(clean.length-3)<.16)return '반복 비율이 비정상적으로 높습니다.';}
  if(clean.length>Math.max(100,seconds*30))return '오디오 길이에 비해 인식된 글자가 너무 많습니다.';
  return null;
}
export function speechRanges(probabilities, sampleCount, options={}){
  const {frameSize=512,sampleRate=16000,threshold=.5,endThreshold=.35,minSpeechMs=160,silenceMs=640,paddingMs=192,maxGroups=1}=options;
  const minSpeech=sampleRate*minSpeechMs/1000,silence=sampleRate*silenceMs/1000,pad=sampleRate*paddingMs/1000;
  const ranges=[];let start=null,quiet=null;
  const finish=end=>{if(start!==null&&end-start>=minSpeech)ranges.push({start:Math.max(0,start-pad),end:Math.min(sampleCount,end+pad)});start=null;quiet=null;};
  probabilities.forEach((p,i)=>{const position=i*frameSize;if(p>=threshold){if(start===null)start=position;quiet=null;}else if(start!==null&&p<endThreshold){quiet??=position;if(position+frameSize-quiet>=silence)finish(quiet);}});
  if(start!==null)finish(quiet??sampleCount);
  const merged=[];for(const item of ranges){const last=merged.at(-1);if(last&&item.start-last.end<=sampleRate*.8)last.end=item.end;else merged.push({...item});}
  while(merged.length>maxGroups){let index=0,gap=Infinity;for(let i=0;i<merged.length-1;i++){const distance=merged[i+1].start-merged[i].end;if(distance<gap){gap=distance;index=i;}}merged[index].end=merged[index+1].end;merged.splice(index+1,1);}
  return merged;
}
export async function transcribeSpeech(audio,start,detect,recognize){
 const ranges=await detect(audio),segments=[],warnings=[];
 async function decode(range,retry){const sound=audio.subarray(range.start,range.end);const result=await recognize(sound);const text=String(result.text||'').trim();if(!text||/^\s*(\[.*\]|\(.*\))\s*$/.test(text))return;const time=start+range.start/16000,issue=transcriptIssue(text,sound.length/16000);
 if(issue&&retry&&sound.length>=16000*6){const middle=range.start+Math.floor(sound.length/2);await decode({start:range.start,end:middle},false);await decode({start:middle,end:range.end},false);return;}
 if(issue)warnings.push({start:time,reason:issue});else segments.push({start:time,text});}
 for(const range of ranges)await decode(range,true);return {segments,warnings};}
