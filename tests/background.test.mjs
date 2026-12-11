import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const code=await readFile(new URL('../src/background.js',import.meta.url),'utf8');
function environment(url='https://example.com/lecture'){
  let listener;const messages=[];let contextCreated=false;const local={};
  const chrome={runtime:{id:'test-id',getURL:path=>'chrome-extension://test-id/'+path,getContexts:async()=>contextCreated?[{}]:[],onMessage:{addListener:fn=>listener=fn},onStartup:{addListener(){}},sendMessage:async message=>{messages.push(message);return message.type==='STATUS'?{ok:true,snapshot:null}:{ok:true,snapshot:{id:'lecture-new',recording:message.type==='START'}};}},offscreen:{createDocument:async()=>{contextCreated=true;}},sidePanel:{open:async()=>{}},action:{onClicked:{addListener(){}},setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}},tabs:{query:async()=>[{id:9,url,title:'테스트 강의'}],get:async()=>({id:9,url,title:'테스트 강의'})},storage:{local:{get:async key=>({[key]:local[key]}),set:async item=>Object.assign(local,item)},session:{get:async()=>({}),set:async()=>{}}},tabCapture:{getMediaStreamId:async({targetTabId})=>{assert.equal(targetTabId,9);return 'single-use-id';}}};
  vm.runInNewContext(code,{chrome,console});
  const send=message=>new Promise(resolve=>listener({namespace:'msa-v1',to:'background',...message},{id:'test-id'},resolve));
  return {send,messages,chrome,local};
}
test('tab recording uses a stream ID and offscreen context',async()=>{const env=environment();const result=await env.send({type:'START',source:'system'});assert.equal(result.ok,true);assert.ok(env.messages.some(message=>message.to==='offscreen'&&message.streamId==='single-use-id'));});
test('restricted browser pages fail explicitly',async()=>{const env=environment('chrome://extensions');const result=await env.send({type:'START',source:'system'});assert.equal(result.ok,false);assert.ok(result.error.includes('강의가 재생'));assert.equal(env.messages.length,0);});
test('capture permission failures are surfaced without fake recording',async()=>{const env=environment();env.chrome.tabCapture.getMediaStreamId=async()=>{throw new Error('Permission denied');};const result=await env.send({type:'START',source:'system'});assert.equal(result.ok,false);assert.ok(result.error.includes('Permission denied'));assert.equal(env.messages.filter(message=>message.type==='START').length,0);});
test('live transcript remains available after the panel closes',async()=>{const env=environment();await env.send({type:'SNAPSHOT',snapshot:{id:'lecture-1',recording:true,records:[{text:'새로운 강의 기록'}]}});const status=await env.send({type:'STATUS'});assert.equal(status.snapshot.records[0].text,'새로운 강의 기록');assert.ok(env.messages.some(message=>message.to==='ui'));});
