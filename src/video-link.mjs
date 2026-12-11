export function videoUrl(value){let url;try{url=new URL(String(value).trim());}catch{throw new Error('영상의 전체 HTTPS 링크를 붙여넣어 주세요.');}if(url.protocol!=='https:'||url.username||url.password)throw new Error('HTTPS 영상 링크를 사용해주세요.');url.hash='';return url.href;}
// Runs only after the user grants activeTab by invoking the extension on this tab.
export function observeVideoEnd(sessionId){
  const key='__myStudyAideVideoObserver';globalThis[key]?.();
  const onEnded=event=>{if(event.target?.tagName!=='VIDEO'||event.target.loop)return;if(document.querySelector('.html5-video-player.ad-showing, .html5-video-player.ad-interrupting'))return;const videos=[...document.querySelectorAll('video')].filter(video=>video.isConnected&&video.getBoundingClientRect().width>0);const main=videos.sort((a,b)=>{const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();return y.width*y.height-x.width*x.height;})[0];if(main&&event.target!==main)return;chrome.runtime.sendMessage({namespace:'msa-v1',to:'background',type:'MEDIA_ENDED',sessionId}).catch(()=>{});};
  document.addEventListener('ended',onEnded,true);globalThis[key]=()=>document.removeEventListener('ended',onEnded,true);
  return {found:!!document.querySelector('video')};
}

export function matchesVideoLink(expected,actual){try{const left=new URL(videoUrl(expected)),right=new URL(videoUrl(actual));if(left.href===right.href)return true;const id=url=>{const host=url.hostname.replace(/^www\.|^m\./,'');if(host==='youtu.be')return url.pathname.split('/')[1]||null;if(host==='youtube.com')return url.searchParams.get('v')||(/^\/(shorts|embed)\//.test(url.pathname)?url.pathname.split('/')[2]:null);return null;};const video=id(left);return !!video&&video===id(right);}catch{return false;}}
