import {buildLearningInventory,extractTerms,blocksMarkdown,countVisibleChars,sentences} from './summary.mjs';
import {sourceGraphs} from './graphs.mjs';
export const MATERIAL_STYLE='whole-lecture-1';
export function lectureDisplayTitle(title){return String(title||'강의').replace(/^\(\d+\)\s*/,'').replace(/\s*[-–]\s*YouTube\s*$/i,'').split(/\s+\|\s+/)[0].trim();}
const unique=items=>[...new Set(items.filter(Boolean))];
export function lectureTerms(records){
 const normalized=records.map(record=>({...record,text:String(record.text||'').replace(/((?:습니다|습니까|니다|있어요|없어요|거예요|거죠|네요|세요|어요|아요|죠))(?=\s|$)/g,'$1.').replace(/\.{2,}/g,'.')}));
 for(const record of normalized)if(!/[.!?。]$/.test(record.text))record.text+='.';
 return extractTerms(buildLearningInventory(normalized)).map(item=>({...item,definition:sentences(item.definition||'')[0]||''})).filter(item=>{
  const term=String(item.term||'').split(/\s*·\s*/)[0].trim();
  if(term.length<2||term.length>24||term.split(/\s+/).length>3||!/^[-\p{L}\p{N}()\s]+$/u.test(term))return false;
  if(/^(그래서|그리고|그러니까|그다음|이런|그런|쉽게|가장|먼저|여러분|제가|우리|그것|이것|그때|뭔가)/.test(term)||/(보다|하는|라는|이라|은|는|을|를|의|라)$/.test(term))return false;
  const definition=item.definition.trim();
  return definition.length>=10&&definition.length<=240&&/(현상|개념|방법|성질|능력|영역|과정|상태|구조|기억|작용|기법|모형|원리|요소|단위|법칙|관계|모델|대상|값)(?:이다|입니다|이\s*된다|을\s*뜻|를\s*뜻|을\s*의미|를\s*의미)/.test(definition);
 });
}
export function notesText(sections){return sections.map(section=>[section.title,section.text,...(section.tables||(section.table?[section.table]:[])).map(table=>[table.headers.join(' | '),...table.rows.map(row=>row.join(' | '))].join('\n'))].filter(Boolean).join('\n')).join('\n\n');}
export function sectionsFromEditedText(text){return String(text||'').split(/\n\s*\n/).filter(x=>x.trim()).map((part,index)=>{const lines=part.trim().split('\n');const title=lines.length>1&&lines[0].length<85?lines.shift():'강의 정리';const tableLines=lines.filter(line=>line.includes('|'));let table;const width=tableLines[0]?.split('|').length;if(tableLines.length>=3&&width>=2&&tableLines.every(line=>line.split('|').length===width)){table={headers:tableLines[0].split('|').map(x=>x.trim()),rows:tableLines.slice(1).filter(line=>!/^[-|:\s]+$/.test(line)).map(line=>line.split('|').map(x=>x.trim()))};}return {title,text:lines.filter(line=>!table||!tableLines.includes(line)).join('\n'),table,source:'사용자 편집',sourceRefs:[],id:'edited-'+index};});}
export function createLectureDocument(records,title,settings={}){
 if(!records?.some(record=>String(record.text||'').trim()))throw new Error('강의 원문이 없습니다.');
 const inventory=buildLearningInventory(records);const model=Array.isArray(settings.sections);const sections=model?settings.sections:sectionsFromEditedText(settings.summaryText);
 if(!sections.length)throw new Error('아직 정리된 요약이 없습니다. 전체 강의에서 자료를 먼저 만들어주세요.');
 const blocks=[];
 if(settings.overview?.trim())blocks.push({id:'lecture-overview',type:'section',tone:'cream',title:'강의 개요',text:settings.overview.trim(),source:'',sourceRefs:[],unitIds:[]});
 for(const [index,section] of sections.entries()){
  const source=section.source||'',sourceRefs=unique(section.sourceRefs||[]);
  if(String(section.text||'').trim())blocks.push({id:'lecture-section-'+index,type:'section',tone:index===0&&!settings.overview?.trim()?'cream':'none',title:String(section.title||'핵심 내용'),text:String(section.text).trim(),source,sourceRefs,unitIds:[]});
  const tables=section.tables|| (section.table?[section.table]:[]);
  for(const [tableIndex,table] of tables.entries())if(Array.isArray(table?.headers)&&Array.isArray(table.rows)&&table.headers.length>=2&&table.rows.length>=2){const width=table.headers.length;blocks.push({id:'lecture-table-'+index+'-'+tableIndex,type:'table',tone:'gray',title:table.title||section.title+' 비교',headers:table.headers.map(String),rows:table.rows.map(row=>Array.from({length:width},(_,i)=>String(row[i]??''))),source,sourceRefs,unitIds:[]});}
 }
 const terms=lectureTerms(records);for(const term of settings.userTerms||[])if(!terms.some(item=>item.term===term.term))terms.push(term);
 if(terms.length)blocks.push({id:'lecture-glossary',type:'table',tone:'gray',title:'핵심 용어',headers:['용어','뜻'],rows:terms.map(term=>[term.term,term.definition]),termCategories:terms.map(term=>term.category||'내 용어'),glossary:true,source:unique(terms.map(term=>term.time)).join(' / '),sourceRefs:unique(terms.flatMap(term=>term.source_refs||[])),unitIds:[]});
 blocks.push(...sourceGraphs(inventory));
 if(!blocks.length)throw new Error('학습자료로 정리할 내용을 찾지 못했습니다.');
 return {title:settings.materialTitle?.trim()||lectureDisplayTitle(title)+' · 강의자료',subtitle:'전체 강의 정리 · 핵심 개념과 설명',accent:/^#[0-9a-f]{6}$/i.test(settings.accent)?settings.accent:'#3468cc',fontSize:[13,15,17].includes(settings.fontSize)?settings.fontSize:13,showSources:settings.showSources!==false,blocks,summaryMarkdown:blocksMarkdown(blocks),summary:{style:MATERIAL_STYLE,scope:'full-transcript',method:model?'local-model':'user',source_records:records.length,source_characters:inventory.source_characters,summary_characters:blocks.reduce((n,b)=>n+countVisibleChars(b.title||'')+countVisibleChars(b.text||''),0),status:'needs_review',semantic_verification:'not_performed',human_reviewed:false,edited_after_generation:false,source_chunks_processed:settings.processedChunks||0}};
}
export function createSourceDraft(records,title,settings={}){
 const inventory=buildLearningInventory(records);const sections=inventory.topics.map(topic=>({title:topic.title,text:inventory.units.filter(unit=>unit.topic_id===topic.topic_id).map(unit=>unit.claim).join(' '),source:topic.time||'',sourceRefs:topic.source_refs}));
 const document=createLectureDocument(records,title,{...settings,sections});document.title=lectureDisplayTitle(title)+' · 원문 정리 초안';document.subtitle='원문 발췌 초안 · AI 요약 전';document.summary.method='source-draft';document.summary.scope='source-excerpts';return document;
}
export function dedupeText(text){const seen=new Set();return sentences(text).filter(sentence=>{const key=sentence.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).join(' ');}
