const namespace='msa-v1';let creating;let starting=false;
async function ensureOffscreen(){const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('offscreen.html')]});if(contexts.length)return;if(!creating)creating=chrome.offscreen.createDocument({url:'offscreen.html',reasons:['USER_MEDIA','WORKERS','BLOBS'],justification:'강의 오디오를 녹음하고 기기 안에서 음성을 텍스트로 변환합니다.'}).finally(()=>{creating=null;});await creating;}
chrome.action.onClicked.addListener(tab=>{chrome.sidePanel.open({windowId:tab.windowId}).catch(console.error);if(tab.id)chrome.storage.session.set({captureTabId:tab.id});});
async function request(message){
  if(message.type==='SNAPSHOT'){await chrome.storage.local.set({liveSession:message.snapshot});await chrome.action.setBadgeText({text:message.snapshot.recording?'REC':message.snapshot.pending?'…':''});await chrome.action.setBadgeBackgroundColor({color:'#2155f5'});chrome.runtime.sendMessage({namespace,to:'ui',type:'SNAPSHOT',snapshot:message.snapshot}).catch(()=>{});return {ok:true};}
  if(message.type==='STATUS')return {ok:true,snapshot:(await chrome.storage.local.get('liveSession')).liveSession||null};
  if(message.type==='PREPARE'){await ensureOffscreen();return chrome.runtime.sendMessage({namespace,to:'offscreen',type:'PREPARE'});}
  if(message.type==='STOP'){await ensureOffscreen();return chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STOP'});}
  if(message.type==='START'){
    if(starting)throw new Error('녹음을 준비하고 있습니다.');starting=true;
    try{
      const active=(await chrome.tabs.query({active:true,currentWindow:true}))[0];
      const remembered=(await chrome.storage.session.get('captureTabId')).captureTabId;
      const tab=active?.url?.startsWith('chrome-extension:')&&remembered?await chrome.tabs.get(remembered):active;
      const source=['system','mic','both'].includes(message.source)?message.source:'system';
      if(source!=='mic'&&(!tab?.id||/^(chrome|edge|about|chrome-extension):/.test(tab.url||'')))throw new Error('강의가 재생 중인 탭에서 확장프로그램 아이콘을 먼저 눌러주세요.');
      await ensureOffscreen();
      const status=await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'STATUS'});
      if(status.snapshot?.recording||status.snapshot?.pending)throw new Error('진행 중인 녹음이나 전사가 끝난 뒤 시작해주세요.');
      const streamId=source!=='mic'?await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id}):null;
      return await chrome.runtime.sendMessage({namespace,to:'offscreen',type:'START',source,streamId,title:message.title?.trim()?.slice(0,120)||tab?.title?.slice(0,120)||'새 강의'});
    }finally{starting=false;}
  }
  throw new Error('지원하지 않는 요청입니다.');
}
chrome.runtime.onMessage.addListener((message,sender,respond)=>{if(sender.id!==chrome.runtime.id||message?.namespace!==namespace||message.to!=='background')return;request(message).then(respond,error=>respond({ok:false,error:error.message}));return true;});
chrome.runtime.onStartup.addListener(async()=>{const data=await chrome.storage.local.get('liveSession');if(data.liveSession?.recording)await chrome.storage.local.set({liveSession:{...data.liveSession,recording:false,pending:0,status:'브라우저 종료로 녹음이 중단되었습니다. 저장된 오디오를 확인해주세요.'}});});
