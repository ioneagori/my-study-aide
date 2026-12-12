export function recordSeconds(record){if(Number.isFinite(record.seconds))return record.seconds;if(Number.isFinite(record.start))return record.start;return String(record.time||'0').split(':').reduce((sum,n)=>sum*60+(Number(n)||0),0);}
export function transcriptParagraphs(records,{maxSeconds=34,maxChars=520}={}){
 const paragraphs=[];let current;
 for(const record of records){if(!String(record.text||'').trim())continue;const seconds=recordSeconds(record);const gap=current?seconds-recordSeconds(current.records.at(-1)):0;
  if(!current||seconds-current.start>=maxSeconds||current.text.length+record.text.length>maxChars||gap>30){current={id:'paragraph-'+paragraphs.length,start:seconds,time:record.time||'',records:[],text:''};paragraphs.push(current);}
  current.records.push(record);current.text+=(current.text?' ':'')+record.text.trim();current.end=seconds;
 }return paragraphs;
}
export function discourseOnly(text){
 if(/^(?:(?:자|네|예|음|어|그쵸|그렇죠|볼게요|정리하십시오|아셨죠|맞나요|됐습니까|맞습니까|맞죠|됐죠|기억하시죠|안녕하세요|안녕하십니까|감사합니다|수고하셨습니다)[\s,.!?。！？]*)+$/.test(text))return true;
 const factual=/(?:\d+(?:\.\d+)?\s*(?:몰|mol|%|℃|kg|초|배)|[=→]|[A-Z][a-z]?\d|(?:이란|은|는)\s+.+(?:현상|과정|반응|방법|이다|입니다|뜻|필요)|경우에만|예외|이상|이하|미만|초과)/.test(text);
 if(!factual&&/(?:다음\s*시간|이번\s*시간도|수고\s*많으셨|끊었다\s*갈|끊어서\s*갈|다음에\s*또.{0,20}기출|정리.{0,10}해주시고요)/.test(text))return true;
 return !factual&&/(?:여러분.{0,15}안녕|강의를 진행하는|이번 시간은|마인드맵.{0,25}정리|여기.{0,15}(?:공간|오른쪽)|거기다 정리|칠판을|지우고요|쉬었다가|수고 많으셨|기초 이론이라고 되어|내용을 한 번.{0,8}볼게요|(?:이제|다음|먼저|오늘|이번).{0,60}(?:정리해|정리를|살펴보|알아보|볼게요))/.test(text);
}
const topicRules=[
 [/정전기|대전 방지|접지|본딩/,'정전기와 방지법'],[/자연\s*발화|축열|산화열|발효열/,'자연발화와 예방'],[/연쇄\s*반응|라디칼|부촉매/,'연쇄반응과 소화'],[/3요소|4요소|세 가지 요소|네 가지 요소/,'연소의 구성 요소'],[/완전\s*연소|반응식|메탄|에탄|프로판|부탄|메틸\s*알콜|에틸\s*알콜/,'완전연소와 반응식'],[/가연물|불연성|비가연성/,'가연물과 연소 조건'],[/산소\s*공급|산소\s*농도|이론\s*공기/,'산소 공급과 공기량'],[/점화원|발화원/,'점화원'],[/환원|산화제|환원제/,'산화와 환원'],[/연소.{0,18}(?:정의|빛|열)|급격한.{0,12}산화/,'연소의 정의'],
 [/드롭아웃/,'드롭아웃'],[/정규화/,'정규화'],[/검증 데이터|일반화/,'검증과 일반화'],[/과적합/,'과적합']
];
export function organizeTopics(units,source){
 const topics=[],byTitle=new Map();let currentTitle='강의 핵심 정리';
 for(const unit of units){const known=topicRules.find(([pattern])=>pattern.test(unit.claim));let title=known?.[1];
  if(!title){const match=unit.claim.match(/^([\p{L}\p{N}· ]{2,24}?)(?:이란|은|는)\s+.+(?:현상|과정|방법|입니다|이다)[.!?]?$/u);if(match&&!/^(?:자|그리고|하지만|그|이것|저것|우리|여러분)/.test(match[1]))title=match[1].trim();}
  if(title&&(byTitle.has(title)||topics.length<12))currentTitle=title;
  let topic=byTitle.get(currentTitle);if(!topic){const origin=source.find(s=>unit.source_refs.includes(s.id));topic={topic_id:'t'+String(topics.length+1).padStart(4,'0'),title:currentTitle,unit_ids:[],source_refs:[],record_id:origin?.record_id,time:origin?.time||''};topics.push(topic);byTitle.set(currentTitle,topic);}
  unit.topic_id=topic.topic_id;topic.unit_ids.push(unit.unit_id);for(const ref of unit.source_refs)if(!topic.source_refs.includes(ref))topic.source_refs.push(ref);
 }return topics;
}
