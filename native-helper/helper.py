"""Local-only Native Messaging host. No web server, cookies, or paid API."""
import base64,html,json,os,re,struct,sys,tempfile,threading,time
from pathlib import Path
from urllib.parse import urlsplit
VERSION='0.2.0'
write_lock=threading.Lock()
def send(message):
    data=json.dumps(message,ensure_ascii=False).encode('utf-8')
    if len(data)>900000:raise ValueError('Message too large')
    with write_lock:sys.stdout.buffer.write(struct.pack('<I',len(data))+data);sys.stdout.buffer.flush()
def read_exact(stream,size):
    data=b''
    while len(data)<size:
        part=stream.read(size-len(data))
        if not part:raise EOFError()
        data+=part
    return data
def read_message(stream):
    size=struct.unpack('<I',read_exact(stream,4))[0]
    if size>65536:raise ValueError('Request too large')
    return json.loads(read_exact(stream,size))
def checked_url(value):
    value=str(value).strip();url=urlsplit(value)
    if len(value)>4096 or url.scheme!='https' or not url.hostname or url.username or url.password:raise ValueError('HTTPS 영상 링크를 사용해주세요.')
    return value
class Cancelled(Exception):pass
def clean(text):return re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]*>','',str(text)))).strip()
def caption_rows(data,extension):
    rows=[]
    if extension=='json3':
        for event in json.loads(data).get('events',[]):
            text=clean(''.join(part.get('utf8','') for part in event.get('segs',[])))
            if text:rows.append({'start':event.get('tStartMs',0)/1000,'end':(event.get('tStartMs',0)+event.get('dDurationMs',0))/1000,'text':text})
    else:
        def stamp(value):
            parts=value.replace(',','.').split(':');result=0
            for part in parts:result=result*60+float(part)
            return result
        lines=data.replace('\r','').split('\n');index=0
        while index<len(lines):
            match=re.match(r'\s*([\d:.,]+)\s+-->\s+([\d:.,]+)',lines[index])
            if match:
                text=[];index+=1
                while index<len(lines) and lines[index].strip():text.append(lines[index]);index+=1
                body=clean(' '.join(text))
                if body:rows.append({'start':stamp(match[1]),'end':stamp(match[2]),'text':body})
            index+=1
    output=[];previous=None
    for row in sorted(rows,key=lambda item:item['start']):
        original=row['text']
        if previous and row['start']<=previous['end']+.3:
            if original==previous['text']:continue
            for length in range(min(len(previous['text']),len(original)),5,-1):
                if previous['text'].endswith(original[:length]):row['text']=original[length:].strip();break
        previous={**row,'text':original}
        if row['text']:output.append(row)
    return output
def choose_caption(info):
    manual=info.get('subtitles') or {};automatic=info.get('automatic_captions') or {};original=info.get('language') or ''
    for kind,tracks,language in [('provided',manual,'ko'),('automatic',automatic,'ko'),('provided',manual,original),('automatic',automatic,original),('provided',manual,'en'),('automatic',automatic,'en')]:
        if not language:continue
        keys=sorted(tracks,key=lambda key:key!=language)
        for key in keys:
            if key!=language and not key.startswith(language+'-'):continue
            formats=tracks[key]
            for extension in ['json3','vtt','srt']:
                for track in formats:
                    if track.get('ext')==extension and track.get('url'):return kind,key,track
    for kind,tracks in [('provided',manual),('automatic',automatic)]:
        for key,formats in tracks.items():
            for track in formats:
                if track.get('ext') in ['json3','vtt','srt'] and track.get('url'):return kind,key,track
    raise ValueError('사용 가능한 자막이 없습니다. 음성 분석을 선택해주세요.')
def recognition_model(profile,base):
    new=Path(base)/'models'/'whisper-base-ko-lectures-ct2'
    trained=new if (new/'model.bin').is_file() and (new/'config.json').is_file() else Path(base)/'models'/'whisper-base-fire-ko-ct2'
    if profile=='balanced' and (trained/'model.bin').is_file() and (trained/'config.json').is_file():return str(trained)
    return {'fast':'tiny','balanced':'base','accurate':'small'}.get(profile,'base')
class AudioAcks:
    def __init__(self):self.condition=threading.Condition();self.job=None;self.index=-1
    def begin(self,job):
        with self.condition:self.job=job;self.index=-1
    def confirm(self,job,index):
        with self.condition:
            if job==self.job and index==self.index+1:self.index=index;self.condition.notify_all()
    def wait(self,job,index,cancel):
        deadline=time.monotonic()+30
        with self.condition:
            while self.job==job and self.index<index:
                if cancel.is_set():raise Cancelled()
                if time.monotonic()>deadline:raise RuntimeError('녹음 보관 응답이 지연됐습니다. 다시 시도해주세요.')
                self.condition.wait(.2)
def run_job(request,cancel,emit=send,acks=None):
    job=str(request.get('jobId',''));url=checked_url(request.get('url',''));mode=request.get('mode','audio')
    if mode not in ['audio','captions']:raise ValueError('지원하지 않는 분석 방식입니다.')
    def event(kind,**fields):
        if cancel.is_set():raise Cancelled()
        emit({'type':kind,'jobId':job,**fields})
    event('PROGRESS',stage='metadata',progress=0)
    import yt_dlp
    base=Path(sys.executable).parent if getattr(sys,'frozen',False) else Path(__file__).parent
    deno=base/'vendor'/'deno.exe';last_progress=[0]
    def progress(update):
        if cancel.is_set():raise Cancelled()
        now=time.monotonic()
        if now-last_progress[0]<1:return
        last_progress[0]=now;total=update.get('total_bytes') or update.get('total_bytes_estimate') or 0
        event('PROGRESS',stage='download',progress=min(100,round(update.get('downloaded_bytes',0)/total*100)) if total else 0)
    with tempfile.TemporaryDirectory(prefix='my-study-aide-') as directory:
        options={'quiet':True,'noprogress':True,'no_warnings':True,'noplaylist':True,'socket_timeout':30,'retries':2,'ignoreconfig':True,'cachedir':False,'outtmpl':str(Path(directory)/'audio.%(ext)s'),'format':'bestaudio[ext=m4a]/bestaudio/best','max_filesize':1024**3,'progress_hooks':[progress]}
        if deno.exists():options['js_runtimes']={'deno':{'path':str(deno)}}
        with yt_dlp.YoutubeDL(options) as downloader:
            info=downloader.extract_info(url,download=False)
            if not info or info.get('_type') in ['playlist','multi_video']:raise ValueError('개별 영상 링크를 입력해주세요.')
            if info.get('is_live') or (info.get('duration') or 0)>4*3600:raise ValueError('녹화된 4시간 이하 영상을 사용해주세요.')
            event('META',title=str(info.get('title') or '링크 강의')[:120],duration=info.get('duration') or 0)
            if mode=='captions':
                kind,language,track=choose_caption(info);event('PROGRESS',stage='captions',progress=10)
                with downloader.urlopen(track['url']) as response:payload=response.read(25*1024*1024+1)
                if len(payload)>25*1024*1024:raise ValueError('자막 파일이 너무 큽니다.')
                rows=caption_rows(payload.decode('utf-8-sig'),track['ext']);event('CAPTION_SOURCE',source=kind,language=language)
                if not rows:raise ValueError('자막에서 문장을 찾지 못했습니다. 음성 분석을 선택해주세요.')
                group=[];start=0
                for index,row in enumerate(rows):
                    if not group:start=row['start']
                    if group and row['start']-start>=20:event('SEGMENT',start=start,text=' '.join(group));group=[];start=row['start']
                    group.append(row['text'])
                    if sum(map(len,group))>5000:event('SEGMENT',start=start,text=' '.join(group));group=[]
                if group:event('SEGMENT',start=start,text=' '.join(group))
            else:
                event('PROGRESS',stage='download',progress=0);info=downloader.process_ie_result(info,download=True)
                files=[file for file in Path(directory).glob('audio.*') if file.suffix not in ['.part','.ytdl']]
                if not files:raise ValueError('오디오를 가져오지 못했습니다. 보호된 영상 또는 사이트 제한을 확인해주세요.')
                if request.get('saveAudio') is True:
                    import mimetypes
                    mime=mimetypes.guess_type(str(files[0]))[0] or 'audio/mp4';count=0
                    with files[0].open('rb') as audio:
                        while True:
                            data=audio.read(384*1024)
                            if not data:break
                            event('AUDIO_CHUNK',index=count,mimeType=mime,data=base64.b64encode(data).decode('ascii'))
                            if acks:acks.wait(job,count,cancel)
                            count+=1
                    event('AUDIO_READY',chunks=count,mimeType=mime,duration=info.get('duration') or 0)
                event('PROGRESS',stage='model',progress=0)
                from faster_whisper import WhisperModel
                model_name=recognition_model(request.get('profile'),base)
                model=WhisperModel(model_name,device='cpu',compute_type='int8',cpu_threads=2,num_workers=1)
                vocabulary=str(request.get('vocabulary',''))[:400].strip()
                segments,details=model.transcribe(str(files[0]),language='ko',beam_size=5,temperature=0,condition_on_previous_text=False,no_repeat_ngram_size=8,max_new_tokens=256,vad_filter=True,vad_parameters={'min_silence_duration_ms':500,'speech_pad_ms':250},initial_prompt=vocabulary or None,compression_ratio_threshold=2.4,log_prob_threshold=-1.0,no_speech_threshold=.6)
                for segment in segments:
                    event('PROGRESS',stage='transcribe',progress=min(99,round(segment.end/max(1,details.duration)*100)))
                    if segment.compression_ratio>2.4 or segment.avg_logprob<-1.2:event('WARNING',start=segment.start,reason='반복 또는 낮은 신뢰도의 음성 구간입니다.')
                    elif segment.text.strip():event('SEGMENT',start=segment.start,text=segment.text.strip())
                del model
        event('DONE',progress=100)
def main():
    import queue
    if os.name=='nt':
        import msvcrt
        msvcrt.setmode(sys.stdin.fileno(),os.O_BINARY);msvcrt.setmode(sys.stdout.fileno(),os.O_BINARY)
    # Initialize native numerical DLLs before the blocking stdin reader on Windows.
    import faster_whisper
    requests=queue.Queue();cancel=threading.Event();acks=AudioAcks();state={'busy':False}
    def reader():
        try:
            while True:
                request=read_message(sys.stdin.buffer)
                if request.get('type')=='CANCEL':cancel.set()
                elif request.get('type')=='AUDIO_ACK':acks.confirm(request.get('jobId'),request.get('index'))
                elif request.get('type') in ['ANALYZE','SUMMARIZE']:
                    if state['busy']:send({'type':'ERROR','jobId':request.get('jobId'),'error':'이미 분석 중입니다.'})
                    else:state['busy']=True;cancel.clear();acks.begin(request.get('jobId'));requests.put(request)
        except EOFError:cancel.set();requests.put(None)
        except Exception as error:send({'type':'ERROR','error':str(error)[:500]});cancel.set();requests.put(None)
    from local_summary import available as summary_available,runtime_available,SummaryEngine,MATERIAL_STYLE
    base=Path(sys.executable).parent if getattr(sys,'frozen',False) else Path(__file__).parent
    summary_engine=None
    threading.Thread(target=reader,daemon=True).start();send({'type':'READY','version':VERSION,'summaryRuntime':runtime_available(base),'summaryStyle':MATERIAL_STYLE,'summaryModel':summary_available(base),'personalModel':recognition_model('balanced',Path(sys.executable).parent if getattr(sys,'frozen',False) else Path(__file__).parent)!='base'})
    while True:
        request=requests.get()
        if request is None:
            if summary_engine:summary_engine.close()
            return
        try:
            if request.get('type')=='SUMMARIZE':
                if summary_engine is None:summary_engine=SummaryEngine(base)
                def summary_event(message):
                    if message.get('type')=='SUMMARY_RESULT':state['busy']=False
                    send({**message,'jobId':request.get('jobId')})
                summary_engine.run(request,cancel,summary_event)
            else:run_job(request,cancel,acks=acks)
        except (Cancelled,InterruptedError):send({'type':'CANCELLED','jobId':request.get('jobId')})
        except Exception as error:
            message=str(error)[:1200]
            if '429' in message:message='영상 사이트의 요청 제한(429)입니다. 잠시 후 다시 시도해주세요.'
            elif '403' in message:message='영상·자막에 접근할 수 없습니다(403). 공개 링크와 사이트 제한을 확인해주세요.'
            send({'type':'ERROR','jobId':request.get('jobId'),'error':message})
        finally:state['busy']=False
def self_test():
    import wave
    from faster_whisper.audio import decode_audio
    from faster_whisper.vad import get_speech_timestamps
    import numpy as np
    with tempfile.TemporaryDirectory(prefix='msa-self-test-') as directory:
        file=Path(directory)/'silence.wav'
        with wave.open(str(file),'wb') as stream:stream.setnchannels(1);stream.setsampwidth(2);stream.setframerate(16000);stream.writeframes(bytes(32000))
        assert len(decode_audio(str(file)))==16000
        assert get_speech_timestamps(np.zeros(16000,dtype=np.float32))==[]
    print('Native decoder and VAD self-test PASS')
if __name__=='__main__':
    if '--self-test' in sys.argv:self_test()
    else:main()
