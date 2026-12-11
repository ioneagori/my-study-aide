const stopwords=new Set(['그리고','하지만','그러나','그래서','이것','저것','내용','강의','중심','공부','설명','예제','관련','대한','위한','하는','있습니다','합니다','합니다만','이러한','그러한','오늘','지금','여기','저희','우리','정도','경우','통해서','때문에','이렇게','어떻게','무엇','개념']);
export function tokens(text){return (String(text).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]).map(word=>word.replace(/(?:에서는|으로는|으로|에서|에게|에는|이라면|이라고|이란|처럼|보다|부터|까지|과는|와는|들의|들을|이|가|을|를|은|는|의|과|와)$/u,'')).filter(word=>word.length>1&&!stopwords.has(word));}
export function keywords(text,limit=8){const counts=new Map();for(const word of tokens(text))counts.set(word,(counts.get(word)||0)+1);return [...counts].sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,limit).map(([word])=>word);}
export function sentences(text){const clean=String(text||'').trim();if(!clean)return [];if(globalThis.Intl?.Segmenter)return [...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(clean)].map(item=>item.segment.trim()).filter(Boolean);return clean.split(/(?<=[.!?。！？])\s+|\n+/u).map(item=>item.trim()).filter(Boolean);}
export function relevance(text,focus){const query=[...new Set(tokens(focus))];const lower=String(text).toLowerCase();return query.reduce((score,word)=>score+(lower.includes(word)?1:0),0);}
export function makeRecord(text,time,id){const clean=String(text||'').replace(/\s+/g,' ').trim();const first=sentences(clean)[0]||clean;const keys=keywords(clean);const title=first.length>38?first.slice(0,37)+'…':first;return {id,time,text:clean,title,keys,term:keys.slice(0,3).join(' · ')||'핵심 문장',definition:first,question:'“'+title+'”의 내용을 원문을 보지 않고 설명해 보세요.'};}
export function selectSentences(records,focus,percent){
  const ratio=Math.max(10,Math.min(80,Number(percent)||30));
  const original=records.reduce((n,record)=>n+record.text.length,0);
  const target=Math.max(1,Math.round(original*ratio/100));
  const candidates=records.flatMap((record,recordIndex)=>sentences(record.text).map((text,sentenceIndex)=>({text,record,recordIndex,sentenceIndex,score:relevance(text,focus)})));
  const hasFocus=tokens(focus).length>0;
  if(hasFocus&&!candidates.some(item=>item.score>0))return {items:[],original,target,actual:0,unmatched:true};
  candidates.sort((a,b)=>b.score-a.score||a.sentenceIndex-b.sentenceIndex||a.recordIndex-b.recordIndex);
  const selected=[];let actual=0;
  for(const candidate of candidates){if(selected.length&&actual+candidate.text.length>target)continue;selected.push(candidate);actual+=candidate.text.length;if(actual>=target)break;}
  selected.sort((a,b)=>a.recordIndex-b.recordIndex||a.sentenceIndex-b.sentenceIndex);
  return {items:selected,original,target,actual,unmatched:false};
}
export function studyBlocks(records,focus,percent){const selection=selectSentences(records,focus,percent);const groups=new Map();for(const item of selection.items){if(!groups.has(item.record.id))groups.set(item.record.id,{record:item.record,text:[]});groups.get(item.record.id).text.push(item.text);}return {...selection,blocks:[...groups.values()].map(({record,text},index)=>({id:'note-'+record.id,type:'section',tone:index===0?'cream':'none',title:record.title,text:text.join(' '),source:record.time}))};}
