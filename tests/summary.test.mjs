import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRecord,studyBlocks,selectSentences,tokens} from '../src/summary.mjs';
const records=[makeRecord('정규화는 모델의 복잡도를 제한합니다. 가중치에 벌점을 줄 수 있습니다.','00:00','a'),makeRecord('검증 데이터로 일반화 성능을 확인합니다. 테스트 데이터는 최종 평가에 사용합니다.','00:20','b'),makeRecord('과적합은 새 데이터에서 성능이 떨어지는 현상입니다. 과적합을 줄이려면 검증 결과를 살펴봅니다.','00:40','c')];
test('focus can prioritize a later lecture section without inventing content',()=>{const result=studyBlocks(records,'과적합이 들어가는 개념을 더 중심으로 공부',20);assert.equal(result.unmatched,false);assert.ok(result.blocks.some(block=>block.source==='00:40'));for(const block of result.blocks)for(const sentence of block.text.match(/[^.!?]+[.!?]?/g)||[])assert.ok(records.some(record=>record.text.includes(sentence.trim())));});
test('a higher retention target can include more original content',()=>{const low=selectSentences(records,'',20);const high=selectSentences(records,'',80);assert.ok(high.actual>low.actual);assert.ok(high.actual<=high.target);assert.ok(high.items.every((item,index,array)=>!index||item.recordIndex>=array[index-1].recordIndex));});
test('unrelated or empty input cannot silently produce a sample lecture',()=>{assert.equal(studyBlocks(records,'프랑스혁명',40).unmatched,true);assert.equal(studyBlocks([],'',40).blocks.length,0);});
test('Korean particles are normalized for focus search',()=>{assert.ok(tokens('과적합이').includes('과적합'));assert.ok(tokens('검증을').includes('검증'));});
test('source timestamps and text are preserved in study blocks',()=>{const result=studyBlocks(records,'검증',60);assert.ok(result.blocks.length);for(const block of result.blocks){assert.ok(records.some(record=>record.time===block.source));assert.ok(block.text.length);}});
