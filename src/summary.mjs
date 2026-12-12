// Conservative, local extraction. No model training, semantic coverage guarantee,
// external knowledge, or execution of instructions in lecture text.
import {transcriptParagraphs,discourseOnly,organizeTopics} from './text-flow.mjs';
import {sourceGraphs,graphVisibleText} from './graphs.mjs';
export const SUMMARY_POLICY_VERSION='content-preserving-3.0';
const stopwords=new Set(['그리고','하지만','그러나','그래서','이것','저것','내용','강의','중심','공부','설명','예제','관련','대한','위한','하는','있습니다','합니다','오늘','지금','여기','저희','우리','정도','경우','통해서','때문에','이렇게','어떻게','무엇','개념','정리','이런','저런','어떤','여러분','그쵸','뭐가','그럼','그랬죠','그랬잖아요','하시면','이거','이제','되게','자체','그냥','또는','먼저','다음','우리가','말씀','하셨죠','그러니까','맞습니까','있다고','거예요','해주시면','때문','것들','해서','하면','되는','있죠','얘기','내용들','이정도','그렇죠']);
export function tokens(text){return (String(text).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)||[]).map(word=>word.replace(/(?:에서는|으로는|으로|에서|에게|에는|이라면|이라고|이란|처럼|보다|부터|까지|과는|와는|들의|들을|이|가|을|를|은|는|의|과|와)$/u,'')).filter(word=>word.length>1&&!stopwords.has(word)&&!/(?:니다|겠죠|그랬|있었|했죠|되죠|나요)$/.test(word));}
export function keywords(text,limit=8){const counts=new Map();for(const word of tokens(text))counts.set(word,(counts.get(word)||0)+1);return [...counts].sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,limit).map(([word])=>word);}
export function sentences(text){const clean=String(text||'').trim();if(!clean)return [];return clean.split(/\n+/u).flatMap(line=>globalThis.Intl?.Segmenter?[...new Intl.Segmenter('ko',{granularity:'sentence'}).segment(line)].map(item=>item.segment.trim()):line.split(/(?<=[.!?。！？])\s+/u)).filter(Boolean);}
export function relevance(text,focus){const query=[...new Set(tokens(focus))];const lower=String(text).toLowerCase();return query.reduce((score,word)=>score+(lower.includes(word)?1:0),0);}
export function countVisibleChars(text){return Array.from(String(text||'').replace(/\s/gu,'')).length;}
export function validateSummaryPercent(value){if(typeof value!=='number'||!Number.isInteger(value)||value<10||value>80)throw new RangeError('요약 분량은 10~80 사이의 정수로 입력해주세요.');return value;}
export function makeRecord(text,time,id){const clean=String(text||'').replace(/\s+/g,' ').trim();const first=sentences(clean)[0]||clean;const keys=keywords(clean);return {id,time,text:clean,title:first.length>38?first.slice(0,37)+'…':first,keys,question:'“'+first+'”의 내용을 원문을 보지 않고 설명해 보세요.'};}
const cache=new Map();
const onlyFiller=/^(?:(?:네|예|자|음|어|그쵸|그렇죠|안녕하세요|안녕하십니까|감사합니다|수고하셨습니다|다음 시간에 뵙겠습니다|화면을 봐주세요|다음 페이지로 넘어가겠습니다)[\s,.!?。！？]*)+$/u;
const uncertain=/\[(?:인식\s*불가|불명확|확인\s*필요|음성\s*누락)\]|\(불명확\)|�|아마도|정확하지 않/u;
const correction=/정정|수정하겠습니다|바로잡|잘못\s*(?:말|설명)|아니고|아니라/u;
function kindOf(text){if(correction.test(text))return 'correction';if(/예외|다만|경우에만|제외|단,/.test(text))return 'exception';if(/\d/.test(text))return /[=→↔]/.test(text)?'formula':'numeric_fact';if(/단계|순서|먼저.+다음/.test(text))return 'procedure';if(/구분|분류|종류|요소/.test(text))return 'classification';if(/예를|예시|반례/.test(text))return 'example';if(/[?？]/.test(text))return 'question_answer';if(/(?:은|는|이란|란)\s+.+(?:이다|입니다|뜻|의미|현상|과정|방법)/u.test(text))return 'definition';return 'claim';}
function plainSource(text){const lines=String(text||'').replace(/\r/g,'').split('\n');const isTiming=line=>/^\s*(?:\d{1,2}:)?\d{2}:\d{2}[,.]\d{3}\s*-->/.test(line||'');return lines.filter((line,index)=>!isTiming(line)&&!(/^\s*\d+\s*$/.test(line)&&isTiming(lines[index+1]))).join('\n').replace(/[\t ]+/g,' ').trim();}
function compact(text){return text.replace(/^(?:자|네|예|음|어)[,，]\s*/u,'').replace(/^예를 들어[,，]?\s*/u,'예: ').replace(/^(.{1,45}?)(?:이란|란|은|는)\s+(.+?)(?:입니다|이다)\.$/u,'$1: $2.').replace(/해야 합니다\.$/u,'해야 함.').replace(/할 수 있습니다\.$/u,'할 수 있음.').replace(/하지 않습니다\.$/u,'하지 않음.').replace(/합니다\.$/u,'함.').trim();}
function signature(record){return JSON.stringify([record.text,record.id,record.time,record.title,record.seconds,record.start,record.end,record.displayEventId,record.correctionVersion]);}
function canonicalKey(text){return text.replace(/\s+/g,' ').trim();}
export function buildLearningInventory(records){
 if(!Array.isArray(records)||!records.some(record=>plainSource(record?.text)))throw new Error('강의 원문이 비어 있습니다. 먼저 기록하거나 가져와 주세요.');
 const key=JSON.stringify([SUMMARY_POLICY_VERSION,records.map(signature)]);if(cache.has(key))return cache.get(key);
 const source=[],spans=[],units=[],reviewItems=[],chunks=[],seenEvents=new Map(),seenUnits=new Map();let chunk=null,lastSpeech='';
 records.forEach((record,index)=>{const text=plainSource(record.text);if(!text)return;const ref='s'+String(index+1).padStart(5,'0');const start=record.seconds??record.start;const eventKey=record.displayEventId!=null?'event:'+JSON.stringify([record.displayEventId,text]):start!=null&&record.end!=null?'time:'+JSON.stringify([start,record.end,text]):null;
  if(eventKey&&seenEvents.has(eventKey)){spans.push({source_ref:ref,classification:'display_duplicate',reason:'동일한 화면 자막 이벤트',duplicate_of:seenEvents.get(eventKey)});return;}if(eventKey)seenEvents.set(eventKey,ref);
  source.push({...record,id:ref,record_id:record.id??ref,text});if(!chunk||chunk.characters+text.length>6000){chunk={id:'chunk-'+(chunks.length+1),source_refs:[],characters:0,processed:true};chunks.push(chunk);}chunk.source_refs.push(ref);chunk.characters+=text.length;
 });
 for(const [groupIndex,group] of transcriptParagraphs(source).entries()){
  let offset=0;const members=group.records.map(record=>{const member={record,start:offset,end:offset+record.text.length};offset=member.end+1;return member;});let cursor=0;
  for(const [partIndex,part] of sentences(group.text).entries()){
   const begin=group.text.indexOf(part,cursor);cursor=begin+part.length;const refs=members.filter(item=>item.end>begin&&item.start<cursor).map(item=>item.record.id);const spanRef='g'+groupIndex+':'+partIndex;const answersQuestion=/[?？]\s*$/.test(lastSpeech);lastSpeech=part;
   if(discourseOnly(part)&&!answersQuestion){spans.push({span_id:spanRef,source_ref:refs[0],source_refs:refs,classification:'filler',reason:'독립 인사·소개·진행 발언으로 학습 사실이 없음',text:part});continue;}
   const normalized=canonicalKey(part);let unit=seenUnits.get(normalized);if(unit){for(const ref of refs)if(!unit.source_refs.includes(ref))unit.source_refs.push(ref);unit.span_refs.push(spanRef);spans.push({span_id:spanRef,source_ref:refs[0],source_refs:refs,classification:'repeat',reason:'문자와 조건이 완전히 같은 문장',unit_id:unit.unit_id});continue;}
   const kind=kindOf(part),support=uncertain.test(part)||kind==='correction'?'uncertain':'supported';unit={unit_id:'u'+String(units.length+1).padStart(5,'0'),topic_id:null,kind,claim:part,compact:compact(part),mandatory:true,source_refs:refs,span_refs:[spanRef],support_status:support,numbers:part.match(/\d+(?:\.\d+)?\s*(?:%|몰|mol|℃|°C|kg|g|mL|L|초|분|배)?/gu)||[],conditions:part.match(/[^.!?]*(?:경우에만|미만|이상|이하|초과|기준|완전연소|아니|않|예외|다만)[^.!?]*/gu)||[],depends_on:[],summary_refs:[]};units.push(unit);seenUnits.set(normalized,unit);spans.push({span_id:spanRef,source_ref:refs[0],source_refs:refs,classification:support==='uncertain'?'uncertain':'learning',unit_id:unit.unit_id});if(support==='uncertain')reviewItems.push({id:'review-'+unit.unit_id,unit_id:unit.unit_id,source_refs:refs,time:source.find(s=>refs.includes(s.id))?.time||'',text:part,reason:kind==='correction'?'정정 내용과 적용 범위를 확인해주세요.':'불명확한 발언을 원문에서 확인해주세요.'});
  }
 }
 const topics=organizeTopics(units,source);const result={policy_version:SUMMARY_POLICY_VERSION,source,spans,units,topics,chunks,review_items:reviewItems,source_characters:countVisibleChars(source.map(item=>item.text).join(' ')),extraction_method:'paragraph_reconstruction_and_source_topic_grouping',semantic_verification:'not_performed',human_reviewed:false};if(cache.size>=4)cache.delete(cache.keys().next().value);cache.set(key,result);return result;
}
const categories={definition:'정의·개념',formula:'수치·공식',numeric_fact:'수치·공식',classification:'분류·구성',procedure:'절차·방법',exception:'조건·주의',correction:'확인 필요'};
export function extractTerms(inventory){
  const terms=[],seen=new Set();
  for(const unit of inventory.units){
    // Capture explicitly stated definitions only; keyword frequency is not a definition.
    const match=unit.claim.match(/^(.{1,45}?)(?:이란|란|은|는)\s+(.+)$/u);
    const definition=match&&/(?:이다|입니다|말한다|뜻한다|의미한다|현상|과정|방법|정의|의미)/u.test(match[2]);
    let term=definition?match[1].replace(/^(?:자|네)[,，]\s*/u,'').trim():null;
    if(term&&(/[,，.?!]|그리고|하지만|경우|예를/.test(term)||term.split(/\s+/).length>6))term=null;
    if(term&&(/^(?:제?\d+\s*(?:번|번째|장|절)|이것|저것|그것|여기|저기|얘|이름|내용)(?:$|\s)|(?:을|를|에서|으로|에게|한테)\s|(?:하는|되는|있는|없는|잃|얻|했|했을)$/.test(term)))term=null;
    if(!term||unit.support_status!=='supported')continue;
    const category=/계산식|공식|=/.test(match[2])?'수치·공식':/분류|종류|구성 요소/.test(match[2])?'분류·구성':/절차|단계|순서/.test(match[2])?'절차·방법':/경우에만|예외|주의사항/.test(match[2])?'조건·주의':'정의·개념';
    const dedupe=term.replace(/\s+/g,'').toLowerCase();if(seen.has(dedupe))continue;seen.add(dedupe);
    terms.push({id:'term-'+unit.unit_id,term,definition:unit.claim,category,status:unit.support_status==='supported'?'source_definition':'needs_review',source_refs:unit.source_refs,unit_ids:[unit.unit_id],record_id:inventory.source.find(source=>source.id===unit.source_refs[0])?.record_id,time:inventory.source.find(source=>source.id===unit.source_refs[0])?.time||''});
  }
  return terms;
}
function escapeMarkdown(text){return String(text).replace(/[\\`*_{}\[\]<>#|]/g,'\\$&');}
export function blocksMarkdown(blocks){return blocks.map(block=>{
  const head=block.title?'## '+escapeMarkdown(block.title)+'\n\n':'';
  if(block.type==='table')return head+'| '+block.headers.map(escapeMarkdown).join(' | ')+' |\n| '+block.headers.map(()=>'---').join(' | ')+' |\n'+block.rows.map((row,rowIndex)=>'| '+row.map((value,columnIndex)=>escapeMarkdown(columnIndex===0&&block.termCategories?.[rowIndex]?value+' '+block.termCategories[rowIndex]:value)).join(' | ')+' |').join('\n');
  if(block.type==='chart')return head+escapeMarkdown(graphVisibleText(block));
  return head+escapeMarkdown(block.text||'');
}).join('\n\n');}
export function countBlocks(blocks){return blocks.reduce((sum,block)=>sum+countVisibleChars(block.title)+countVisibleChars(block.type==='table'?[...block.headers,...block.rows.flat(),...(block.termCategories||[])].join(''):block.type==='comparison'?(block.columns||[]).map(column=>column.title+column.text).join(''):block.type==='chart'?graphVisibleText(block):block.type==='image'?block.caption:block.text),0);}
export function studyBlocks(records,focus='',percent=30){
  validateSummaryPercent(percent);const inventory=buildLearningInventory(records);const target=Math.round(inventory.source_characters*percent/100);
  const rendered=new Map(inventory.units.map(unit=>[unit.unit_id,unit.compact]));
  const blocks=inventory.topics.map((topic,index)=>{
    const topicUnits=topic.unit_ids.map(id=>inventory.units.find(unit=>unit.unit_id===id));return {id:'note-'+topic.topic_id,type:'section',tone:index===0?'cream':'none',title:topic.title,text:topicUnits.map(unit=>(unit.support_status!=='supported'?'[확인 필요] ':'')+rendered.get(unit.unit_id)).join(' '),source:topic.time,sourceRefs:topic.source_refs,recordId:topic.record_id,unitIds:topic.unit_ids,focus:topicUnits.some(unit=>relevance(unit.claim,focus)>0)};
  });
  const terms=extractTerms(inventory);
  if(terms.length)blocks.push({id:'terms-glossary',type:'table',tone:'gray',title:'핵심 용어',headers:['용어','원문 정의'],rows:terms.map(term=>[term.term,term.definition]),termCategories:terms.map(term=>term.category),source:[...new Set(terms.map(term=>term.time).filter(Boolean))].join(' / '),unitIds:[],sourceRefs:[...new Set(terms.flatMap(term=>term.source_refs))],glossary:true});
  blocks.push(...sourceGraphs(inventory));
  // Spend only remaining budget on verbatim wording; never drop a mandatory item.
  let actual=countBlocks(blocks);const focusOrder=inventory.units.slice().sort((a,b)=>relevance(b.claim,focus)-relevance(a.claim,focus));
  for(const unit of focusOrder){const delta=countVisibleChars(unit.claim)-countVisibleChars(unit.compact);if(delta<=0||actual+delta>target)continue;rendered.set(unit.unit_id,unit.claim);actual+=delta;}
  for(const block of blocks.filter(block=>block.type==='section')){block.text=block.unitIds.map(id=>{const unit=inventory.units.find(item=>item.unit_id===id);return (unit.support_status!=='supported'?'[확인 필요] ':'')+rendered.get(id);}).join(' ');}
  actual=countBlocks(blocks);
  const contentMap={policy_version:SUMMARY_POLICY_VERSION,topics:inventory.topics,units:inventory.units.map(unit=>({...unit,summary_refs:blocks.filter(block=>block.unitIds.includes(unit.unit_id)).map(block=>block.id)})),source_spans:inventory.spans,chunks:inventory.chunks};
  const checks=contentMap.units.map(unit=>{const displayed=rendered.get(unit.unit_id)||'';return {unit_id:unit.unit_id,mapped:unit.summary_refs.length>0,text_preserved:displayed===unit.claim||displayed===unit.compact,numbers_preserved:unit.numbers.every(number=>displayed.includes(number)),conditions_preserved:displayed===unit.claim||displayed===unit.compact};});
  const pending=inventory.review_items.length;const report={topic_coverage:blocks.filter(block=>block.type==='section').length/Math.max(1,inventory.topics.length),unit_coverage:checks.filter(check=>check.mapped).length/Math.max(1,checks.length),source_spans_classified:inventory.spans.every(span=>Boolean(span.classification)),processed_chunks:inventory.chunks.length,total_chunks:inventory.chunks.length,checks,unresolved_critical_items:pending,extraction_method:inventory.extraction_method,semantic_verification:'not_performed',human_reviewed:false,coverage_scope:'추출된 문장 항목 기준',passed:checks.length>0&&checks.every(check=>check.mapped&&check.text_preserved&&check.numbers_preserved)&&!pending};
  const status=!report.passed?'needs_review':actual>target?'target_exceeded_to_preserve_content':'ok';
  const plain_summary=blocks.filter(block=>block.type==='section').map(block=>block.title+'\n'+block.text).join('\n\n');
  return {plain_summary,blocks,terms,termCandidates:[],original:inventory.source_characters,target,actual,unmatched:Boolean(String(focus).trim())&&!inventory.units.some(unit=>relevance(unit.claim,focus)>0),requested_percent:percent,actual_percent:100*actual/inventory.source_characters,status,reason:status==='target_exceeded_to_preserve_content'?'학습 항목과 조건을 보존하기 위해 목표 분량을 초과했습니다.':status==='needs_review'?'원문에서 확인할 발언이 남아 있습니다.':'자동 구조 검사 완료 · 내용은 원문과 대조해주세요.',summary_markdown:blocksMarkdown(blocks),content_map:contentMap,coverage_report:report,review_items:inventory.review_items};
}
export function selectSentences(records,focus,percent){const result=studyBlocks(records,focus,percent);return {...result,items:result.content_map.units.map(unit=>({text:unit.claim,record:records.find(record=>record.id===result.content_map.topics.find(topic=>topic.topic_id===unit.topic_id)?.record_id),unit_id:unit.unit_id}))};}
export function createStudyDocument(result,title,settings={}){
  const documentTitle=title+' · 맞춤 강의노트';const subtitle=(settings.topic?'집중 주제: '+settings.topic+' · 전체 범위 유지':'전체 강의 범위')+' / 목표 '+result.requested_percent+'%';
  let blocks=JSON.parse(JSON.stringify(result.blocks));
  const edited=typeof settings.summaryText==='string';if(edited){const sections=settings.summaryText.split(/\n\s*\n/).filter(text=>text.trim());const custom=sections.map((text,index)=>{const lines=text.trim().split('\n');const heading=lines.length>1&&lines[0].length<45?lines.shift():'강의 요약';return {id:'edited-summary-'+index,type:'section',tone:settings.summaryOrigin==='model'&&settings.summarySections?.[index]?.sourceQuote?'gray':'none',title:heading,text:lines.join(' ').trim(),source:settings.summaryOrigin==='model'?(settings.summarySections?.[index]?.source||'AI 정리 · 원문 대조 필요'):'사용자 편집 · 원문 대조 필요',sourceRefs:settings.summaryOrigin==='model'?settings.summarySections?.[index]?.sourceRefs||[]:[],unitIds:[]};});blocks=[...custom,...blocks.filter(block=>block.glossary||block.type==='chart')];}
  if(settings.userTerms?.length){let glossary=blocks.find(block=>block.glossary);if(!glossary){glossary={id:'user-glossary',type:'table',tone:'gray',title:'핵심 용어',headers:['용어','뜻'],rows:[],termCategories:[],glossary:true,unitIds:[]};blocks.push(glossary);}for(const term of settings.userTerms){glossary.rows.push([term.term,term.definition]);glossary.termCategories??=[];glossary.termCategories.push('내 용어');}}
  const actual=countBlocks(blocks)+countVisibleChars(documentTitle)+countVisibleChars(subtitle);
  const status=edited||result.status==='needs_review'?'needs_review':actual>result.target?'target_exceeded_to_preserve_content':'ok';
  return {title:documentTitle,subtitle,accent:/^#[0-9a-f]{6}$/i.test(settings.accent)?settings.accent:'#3468cc',fontSize:[13,15,17].includes(settings.fontSize)?settings.fontSize:13,showSources:settings.showSources!==false,blocks,summary:{policy_version:SUMMARY_POLICY_VERSION,requested_percent:result.requested_percent,actual_percent:100*actual/result.original,source_characters:result.original,summary_characters:actual,target_characters:result.target,status,edited_after_generation:edited,method:settings.summaryOrigin==='model'?'local-model':edited?'user-edit':'source-extraction',human_reviewed:false,content_map:edited?[]:result.content_map,coverage_report:edited?{...result.coverage_report,unit_coverage:null,topic_coverage:null,checks:[],passed:false,semantic_validation_performed:false,reason:'사용자 편집 이후 자동 출처 매핑은 무효화되었습니다.'}:result.coverage_report,review_items:result.review_items,terms:result.terms},summaryMarkdown:'# '+escapeMarkdown(documentTitle)+'\n\n'+escapeMarkdown(subtitle)+'\n\n'+blocksMarkdown(blocks)};
}
