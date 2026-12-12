import {localSummaryClient} from './local-summary.mjs';
import {localStudyDocument} from './local-generation.mjs';
import {nativeAnalysis} from './native-analysis.mjs';
import {studyWindowController} from './study-window.mjs';

const namespace='msa-v1';let creating;let starting=false;const openStudyWindow=studyWindowController(chrome);const analysis=nativeAnalysis(chrome,snapshot=>request({type:'SNAPSHOT',snapshot}));
async function savedStatus(){const snapshot=(await chrome.storage.local.get('liveSession')).liveSession||null;if(!snapshot)return {ok:true,snapshot:null};const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]});if(snapshot.kind==='link-analysis'){if(snapshot.pending&&!analysis.isBusy()){const interrupted={...snapshot,pending:0,error:'전체 분석이 중단됐습니다. 링크로 다시 분석해주세요.',status:'원문 일부는 보관됩니다.'};await chrome.storage.local.set({liveSession:interrupted});return {ok:true,snapshot:interrupted};}return {ok:true,snapshot};}if(!contexts.length&&(snapshot.recording||snapshot.pending)){const interrupted={...snapshot,recording:false,pending:0,pendingRecovery:true,error:'이전 녹음의 전사가 중단됐습니다. 인식 다시 준비를 눌러 이어서 처리하세요.',status:'저장된 녹음은 유지됩니다.'};await chrome.storage.local.set({liveSession:interrupted});return {ok:true,snapshot:interrupted};}return {ok:true,snapshot};}
async function ensureOffscreen(){const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]});if(contexts.length)return;if(!creating)creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['USER_MEDIA','WORKERS','BLOBS'],justification:'강의 오디오를 녹음하고 기기 안에서 음성을 텍스트로 변환합니다.'}).finally(()=>{creating=null;});await creating;}
chrome.action.onClicked.addListener(tab=>{if(tab.id)chrome.storage.session.set({captureTabId:tab.id,captureWindowId:tab.windowId});openStudyWindow('mini').catch(console.error);});

const autoSummarizer=localSummaryClient(chrome);
async function request(message,sender={}){
  if(message.type==='GENERATE_AUTOMATIC'){const generated=await localStudyDocument(message.records,message.title,message.generation||{},autoSummarizer);return {ok:true,...generated};}
  if(message.type==='CANCEL_GENERATION'){autoSummarizer.cancel();return {ok:true};}
  if(message.type==='OPEN_WINDOW')return openStudyWindow(message.mode);
  if(message.type==='METER'){chrome.runtime.sendMessage({namespace,to:'ui',type:'METER',sessionId:message.sessionId,bands:message.bands}).catch(()=>{});return {ok:true};}
  if(message.type==='CHECK_HELPER')return analysis.check();
  if(message.type==='CANCEL_ANALYSIS')return analysis.cancel();
  if(message.type==='ANALYZE_LINK'||message.type==='OPEN_VIDEO'){const current=await savedStatus();if(current.snapshot?.recording||current.snapshot?.pending)throw new Error('진행 중인 녹음·전사를 마무리해주세요.');const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]});if(contexts.length)await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'RELEASE_ENGINE'});return analysis.start(message);}
  if(message.type==='DELETE_SESSION'){if(analysis.isBusy())throw new Error('전체 분석 완료 후 삭제해주세요.');await ensureOffscreen();const result=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'DELETE_SESSION',id:message.id});if(!result?.ok)return result;const snapshot=(await chrome.storage.local.get('liveSession')).liveSession;if(snapshot?.id===message.id)await chrome.storage.local.remove('liveSession');return {ok:true};}

  if(message.type==='SNAPSHOT'){await chrome.storage.local.set({liveSession:message.snapshot});await chrome.action.setBadgeText({text:message.snapshot.recording?'REC':message.snapshot.pending?'…':''});await chrome.action.setBadgeBackgroundColor({color:'#2155f5'});chrome.runtime.sendMessage({namespace,to:'ui',type:'SNAPSHOT',snapshot:message.snapshot}).catch(()=>{});return {ok:true};}
  if(message.type==='STATUS')return savedStatus();
  if(message.type==='PREPARE'){await ensureOffscreen();const active=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STATUS'});if(!active.snapshot){const snapshot=(await chrome.storage.local.get('liveSession')).liveSession;if(snapshot?.id){const restored=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'RESTORE',snapshot});if(!restored?.ok)return restored;}}return chrome.runtime.sendMessage({namespace,to:'offscreen',type:'PREPARE',profile:message.profile});}
  if(message.type==='STOP'){await ensureOffscreen();return chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STOP'});}
  if(message.type==='START'){
    if(analysis.isBusy())throw new Error('전체 분석이 끝난 뒤 녹음을 시작해주세요.');if(starting)throw new Error('녹음을 준비하고 있습니다.');starting=true;
    try{
      const active=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
      const remembered=(await chrome.storage.session.get('captureTabId')).captureTabId;
      const tab=message.targetTab||(active?.url?.startsWith('chrome-extension:')&&remembered?await chrome.tabs.get(remembered):active);
      const source=['system','mic','both'].includes(message.source)?message.source:'system';
      if(source!=='mic'&&(!tab?.id||/^(chrome|edge|about|chrome-extension):/.test(tab.url||'')))throw new Error('강의가 재생 중인 탭에서 확장프로그램 아이콘을 먼저 눌러주세요.');
      await ensureOffscreen();
      const status=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STATUS'});
      if(status.snapshot?.recording||status.snapshot?.pending)throw new Error('진행 중인 녹음이나 전사가 끝난 뒤 시작해주세요.');
      const streamId=source!=='mic'?await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id}):null;
      const result=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'START',source,streamId,profile:message.profile,tabId:tab?.id,sourceUrl:tab?.url||'',autoGenerate:!!message.autoGenerate,generation:message.generation,title:message.title?.trim()?.slice(0,120)||tab?.title?.slice(0,120)||'새 강의'});
      return result;
    }finally{starting=false;}
  }
  throw new Error('지원하지 않는 요청입니다.');
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(sender.id!==chrome.runtime.id||message?.namespace!==namespace||message.to!=='background')return;request(message,sender).then(respond,error=>respond({ok:false,error:error.message}));return true;});
chrome.runtime.onStartup.addListener(()=>savedStatus().catch(console.error));
