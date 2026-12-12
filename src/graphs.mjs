// Add only source-supported numeric comparisons or clearly labelled concept diagrams.
export function sourceGraphs(inventory){
 const graphs=[];
 const text=inventory.units.map(unit=>unit.claim).join(' ');
 if(/과적합/.test(text)&&/검증/.test(text)&&/훈련/.test(text)&&/복잡/.test(text)){
  const related=inventory.units.filter(unit=>/과적합|검증|훈련|복잡/.test(unit.claim));
  graphs.push({id:'source-overfit-graph',type:'chart',chartKind:'overfitting',tone:'none',title:'훈련과 검증으로 읽는 과적합',caption:'원문 설명을 돕는 개념도 · 실제 측정값이 아닙니다.',source:[...new Set(inventory.source.filter(source=>related.some(unit=>unit.source_refs.includes(source.id))).map(source=>source.time))].filter(Boolean).join(' / '),sourceRefs:[...new Set(related.flatMap(unit=>unit.source_refs))],unitIds:[],illustrative:true});
 }
 for(const unit of inventory.units){
  if(unit.support_status!=='supported'||/암기|외우|비유|생각하시라고|먹방|기억법/.test(unit.claim))continue;
  const pairs=[...unit.claim.matchAll(/([\p{L}\p{N}·]{1,18})\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(몰|mol|%|kg|명|개|초|분)(?:의|이|가|을|를|은|는)?(?=[,，·\s.]|$)/gu)].filter(match=>!['연료','산소','기준','약','총'].includes(match[1]));
  const units=[...new Set(pairs.map(match=>match[3]))];
  if(pairs.length<2||pairs.length>8||units.length!==1||new Set(pairs.map(match=>match[1])).size!==pairs.length)continue;
  const source=inventory.source.find(source=>unit.source_refs.includes(source.id));
  graphs.push({id:'source-bars-'+unit.unit_id,type:'chart',chartKind:'bar',tone:'none',title:'원문 수치 비교',data:pairs.map(match=>({label:match[1],value:Number(match[2])})),unit:units[0],caption:unit.claim,source:source?.time||'',sourceRefs:unit.source_refs,unitIds:[],illustrative:false});
  if(graphs.length>=4)break;
 }
 return graphs;
}
export function graphVisibleText(block){
 if(block.chartKind==='bar')return (block.caption||'')+(block.data||[]).map(item=>item.label+String(item.value??'')+(block.unit||'')).join('');
 return (block.caption||'')+'훈련 오차검증 오차오차 높음 ↑단순한 모델복잡한 모델 →';
}
