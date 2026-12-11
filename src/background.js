import {studyWindowController} from './study-window.mjs';
import {videoUrl,matchesVideoLink,observeVideoEnd} from './video-link.mjs';
const namespace='msa-v1';let creating;let starting=false;const openStudyWindow=studyWindowController(chrome);
async function savedStatus(){const snapshot=(await chrome.storage.local.get('liveSession')).liveSession||null;if(!snapshot)return {ok:true,snapshot:null};const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]});if(!contexts.length&&(snapshot.recording||snapshot.pending)){const interrupted={...snapshot,recording:false,pending:0,pendingRecovery:true,error:'이전 녹음의 전사가 중단됐습니다. 인식 다시 준비를 눌러 이어서 처리하세요.',status:'저장된 녹음은 유지됩니다.'};await chrome.storage.local.set({liveSession:interrupted});return {ok:true,snapshot:interrupted};}return {ok:true,snapshot};}
async function ensureOffscreen(){const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]});if(contexts.length)return;if(!creating)creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['USER_MEDIA','WORKERS','BLOBS'],justification:'강의 오디오를 녹음하고 기기 안에서 음성을 텍스트로 변환합니다.'}).finally(()=>{creating=null;});await creating;}
chrome.action.onClicked.addListener(tab=>{
  if(tab.id)chrome.storage.session.set({captureTabId:tab.id,captureWindowId:tab.windowId});openStudyWindow('mini').catch(console.error);
  (async()=>{const job=(await chrome.storage.local.get('pendingVideoJob')).pendingVideoJob;if(job?.tabId!==tab.id||Date.now()-job.createdAt>3600000)return;if(!matchesVideoLink(job.url,tab.url))throw new Error('영상 주소가 변경됐습니다. 현재 영상 링크를 다시 붙여넣어 주세요.');
    const result=await request({type:'START',source:'system',targetTab:tab,generation:job.generation,autoGenerate:job.autoGenerate,linked:true});
    if(!result.ok)throw new Error(result.error||'녹음을 시작하지 못했습니다.');await chrome.storage.local.remove('pendingVideoJob');
  })().catch(error=>chrome.runtime.sendMessage({namespace,to:'ui',type:'LINK_ERROR',error:error.message}).catch(()=>{}));
});
async function request(message,sender={}){
  if(message.type==='OPEN_WINDOW')return openStudyWindow(message.mode);
  if(message.type==='METER'){chrome.runtime.sendMessage({namespace,to:'ui',type:'METER',sessionId:message.sessionId,bands:message.bands}).catch(()=>{});return {ok:true};}
  if(message.type==='OPEN_VIDEO'){
    const url=videoUrl(message.url);const current=await savedStatus();if(current.snapshot?.recording||current.snapshot?.pending)throw new Error('진행 중인 녹음과 전사가 끝난 뒤 영상을 열어주세요.');
    const tab=await chrome.tabs.create({url,active:true});await chrome.storage.local.set({pendingVideoJob:{tabId:tab.id,url,createdAt:Date.now(),autoGenerate:!!message.autoGenerate,generation:message.generation}});return {ok:true};
  }
  if(message.type==='MEDIA_ENDED'){const snapshot=(await chrome.storage.local.get('liveSession')).liveSession;if(snapshot?.id!==message.sessionId||!snapshot.recording||sender.tab?.id!==snapshot.tabId)return {ok:false,error:'다른 탭의 종료 요청입니다.'};return request({type:'STOP'});}
  if(message.type==='DELETE_SESSION'){await ensureOffscreen();const result=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'DELETE_SESSION',id:message.id});if(!result?.ok)return result;const snapshot=(await chrome.storage.local.get('liveSession')).liveSession;if(snapshot?.id===message.id)await chrome.storage.local.remove('liveSession');return {ok:true};}

  if(message.type==='SNAPSHOT'){await chrome.storage.local.set({liveSession:message.snapshot});await chrome.action.setBadgeText({text:message.snapshot.recording?'REC':message.snapshot.pending?'…':''});await chrome.action.setBadgeBackgroundColor({color:'#2155f5'});chrome.runtime.sendMessage({namespace,to:'ui',type:'SNAPSHOT',snapshot:message.snapshot}).catch(()=>{});return {ok:true};}
  if(message.type==='STATUS')return savedStatus();
  if(message.type==='PREPARE'){await ensureOffscreen();const active=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STATUS'});if(!active.snapshot){const snapshot=(await chrome.storage.local.get('liveSession')).liveSession;if(snapshot?.id){const restored=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'RESTORE',snapshot});if(!restored?.ok)return restored;}}return chrome.runtime.sendMessage({namespace,to:'offscreen',type:'PREPARE'});}
  if(message.type==='STOP'){await ensureOffscreen();return chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STOP'});}
  if(message.type==='START'){
    if(starting)throw new Error('녹음을 준비하고 있습니다.');starting=true;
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
      const result=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'START',source,streamId,tabId:tab?.id,sourceUrl:tab?.url||'',autoGenerate:!!message.autoGenerate,generation:message.generation,title:message.title?.trim()?.slice(0,120)||tab?.title?.slice(0,120)||'새 강의'});
      if(result.ok&&message.linked&&source!=='mic')chrome.scripting.executeScript({target:{tabId:tab.id},func:observeVideoEnd,args:[result.snapshot.id]}).catch(()=>{});
      return result;
    }finally{starting=false;}
  }
  throw new Error('지원하지 않는 요청입니다.');
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(sender.id!==chrome.runtime.id||message?.namespace!==namespace||message.to!=='background')return;request(message,sender).then(respond,error=>respond({ok:false,error:error.message}));return true;});
chrome.runtime.onStartup.addListener(()=>savedStatus().catch(console.error));
