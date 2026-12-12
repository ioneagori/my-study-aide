import {summarySourceSections} from './local-summary.mjs';
import {studyBlocks,createStudyDocument} from './summary.mjs';
export async function localStudyDocument(records,title,settings,summarizer){
 const result=studyBlocks(records,settings.topic||'',settings.ratio??30);
 const sections=summarySourceSections(records);
 if(!sections.length)throw new Error('요약할 강의 내용이 없습니다.');
 const output=await summarizer.summarize(sections,result.unmatched?'':settings.topic||'',settings.ratio??30);
 const document=createStudyDocument(result,title,{...settings,topic:result.unmatched?'':settings.topic,summaryText:output.text,summarySections:output.sections,summaryOrigin:'model'});
 return {document,summaryText:output.text,summarySections:output.sections,summaryModel:output.model,summaryFallbacks:output.fallbacks};
}
