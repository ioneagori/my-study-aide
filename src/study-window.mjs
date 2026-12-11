const namespace='msa-v1';
export function studyWindowController(api){
  let pending=Promise.resolve();
  async function open(mode){
    mode=mode==='full'?'full':'mini';const stored=(await api.storage.session.get('studyWindow')).studyWindow||{};let current=null;
    if(stored.id)try{current=await api.windows.get(stored.id);}catch{}
    const bounds={...(stored.bounds||{})};if(stored.layoutVersion!==2)delete bounds.mini;if(current&&stored.mode!==mode&&(stored.mode!=='mini'||stored.layoutVersion===2))bounds[stored.mode]={left:current.left,top:current.top,width:current.width,height:current.height};
    let target=bounds[mode];if(!target){let parent=null;const captureWindowId=(await api.storage.session.get('captureWindowId')).captureWindowId;if(captureWindowId)try{parent=await api.windows.get(captureWindowId);}catch{}
      const width=mode==='mini'?420:Math.min(1200,parent?.width||1200),height=mode==='mini'?620:Math.min(840,parent?.height||840);
      target={width,height};if(parent){target.left=mode==='mini'?parent.left+Math.max(0,parent.width-width-24):parent.left+Math.max(0,Math.round((parent.width-width)/2));target.top=parent.top+Math.min(60,Math.max(0,parent.height-height));}
    }
    const window=current?await api.windows.update(current.id,{focused:true,...(stored.mode===mode&&stored.layoutVersion===2?{}:target)}):await api.windows.create({url:api.runtime.getURL('panel.html')+'?window='+mode,type:'popup',focused:true,...target});
    await api.storage.session.set({studyWindow:{id:window.id,mode,bounds,layoutVersion:2}});
    api.runtime.sendMessage({namespace,to:'ui',type:'WINDOW_MODE',windowId:window.id,mode}).catch(()=>{});
    return {ok:true,windowId:window.id,mode};
  }
  return mode=>{pending=pending.catch(()=>{}).then(()=>open(mode));return pending;};
}
