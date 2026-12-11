import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {buildSync} from 'esbuild';
import {JSDOM,VirtualConsole} from 'jsdom';
import {makeRecord} from '../src/summary.mjs';
const panel=await readFile(new URL('../src/panel.html',import.meta.url),'utf8');
const code=buildSync({entryPoints:['src/workspace.js'],bundle:true,format:'iife',platform:'browser',target:'chrome116',write:false,define:{'import.meta.url':JSON.stringify('https://extension.test/workspace.js')}}).outputFiles[0].text;
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
function workspace(){
  const errors=[];let listener;const vc=new VirtualConsole();vc.on('jsdomError',error=>errors.push(error.message));
  const dom=new JSDOM(panel,{url:'https://extension.test',runScripts:'outside-only',virtualConsole:vc});const {window}=dom;
  window.chrome={runtime:{id:'test',onMessage:{addListener:fn=>listener=fn},getURL:path=>'https://extension.test/'+path,sendMessage:async message=>{if(message.type==='STATUS')return {ok:true,snapshot:null};if(message.type==='START')return {ok:true,snapshot:{id:'real-lecture',title:'생명과학 강의',records:[],recording:true,startedAt:Date.now(),pending:0}};if(message.type==='STOP')return {ok:true,snapshot:{id:'real-lecture',title:'생명과학 강의',records:[makeRecord('광합성은 빛 에너지를 화학 에너지로 바꾸는 과정입니다. 엽록체에서 반응이 일어납니다.','00:00','live-1')],recording:false,pending:0,status:'기록 완료'}};return {ok:true};}},tabs:{create:async()=>{}}};
  window.eval(code);const app=window.document.querySelector('.lf-app');
  return {window,app,dom,errors,send:snapshot=>listener({namespace:'msa-v1',to:'ui',type:'SNAPSHOT',snapshot})};
}
test('recording creates a real empty session instead of showing sample transcript',async(context)=>{const t=workspace();context.after(()=>t.window.close());await tick();t.app.querySelector('[data-record]').click();await tick();assert.equal(t.app.querySelector('.lf-rec-top strong').textContent,'생명과학 강의');assert.equal(t.app.querySelectorAll('.lf-transcript-row').length,0);assert.ok(t.app.querySelector('[data-output]').textContent.includes('강의가 기록되면'));t.app.querySelector('[data-record]').click();await tick();assert.ok(t.app.querySelector('[data-transcript]').textContent.includes('광합성'));assert.equal(t.app.querySelector('[data-transcript]').textContent.includes('과적합'),false);assert.equal(t.app.querySelector('[data-save-audio]').hidden,false);t.app.querySelector('[data-generate]').click();assert.ok(t.app.querySelector('.lf-document').textContent.includes('광합성'));assert.equal(t.app.querySelector('.lf-document').textContent.includes('훈련 데이터'),false);assert.deepEqual(t.errors,[]);t.window.close();});
test('archived transcript preserves content and generation, hiding only recorder hero',async(context)=>{const t=workspace();context.after(()=>t.window.close());await tick();t.app.querySelector('[data-page="library"]').click();[...t.app.querySelector('.lf-library-card').querySelectorAll('button')].find(button=>button.textContent==='전체 원문').click();assert.equal(t.app.querySelector('.lf-main').hidden,false);assert.equal(t.app.querySelector('.lf-hero').hidden,true);assert.equal(t.app.querySelector('.lf-config-group').hidden,false);assert.equal(t.app.querySelector('.lf-content-group').hidden,false);assert.deepEqual(t.errors,[]);t.window.close();});
