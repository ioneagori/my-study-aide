"""Pinned Qwen GGUF summarization. Source text stays on this PC."""
import contextlib,hashlib,json,os,re,unicodedata,secrets,socket,subprocess,threading,time,urllib.request,urllib.error
from pathlib import Path
MODEL_LABEL='Qwen3-4B-Instruct-2507 Q4_K_M'
def assets(base):return json.loads((Path(base)/'summary-assets.json').read_text('utf-8'))
def model_directory(base):return Path(os.environ.get('MSA_SUMMARY_CACHE') or Path(os.environ.get('LOCALAPPDATA',str(Path.home())))/'MyStudyAide'/'summary-model')
def runtime_path(base):return Path(base)/'vendor'/'llama'/'llama-server.exe'
def runtime_available(base):return runtime_path(base).is_file()
def available(base):
 try:return runtime_available(base) and (model_directory(base)/assets(base)['model']['name']).stat().st_size==assets(base)['model']['bytes']
 except (OSError,ValueError,KeyError):return False
def numbers(text):return set(re.findall(r'\d+(?:[.,]\d+)*(?:\s*[%℃°])?',unicodedata.normalize('NFKC',text)))
def protected_numbers(text):
 text=unicodedata.normalize('NFKC',text)
 values=set(re.findall(r'\d+\.\d+',text))
 for match in re.finditer(r'(\d+(?:\.\d+)?)\s*(?:%|℃|°C|몰|mol|kg|mL|km|요소|단계|개\b|배\b)',text):values.add(match.group(1))
 if re.fullmatch(r'[\d\s.,]+',text.strip()):values.update(re.findall(r'\d+(?:\.\d+)?',text))
 return values

def novel_terms(source,text):
 source=re.sub(r'\s+','',unicodedata.normalize('NFKC',source)).lower()
 generic=set('물질 반응 과정 경우 현상 조건 변화 차이 의미 개념 정의 특성 역할 예시 내용 방법 종류 방식 원리 관련 기준 경향 대상 결과 사용 가능 문제 구분 원문 확인 필요 부분 목적 기능 설명 정리 계산 감소 증가 범위 정도 상황 값 특성 효과 때문 따라 통해 대해 경우 반면 일부 서로 대부분 일반적 표현 요약 관점 상태 자체 의미 차이 역할 결과'.split())
 roots=re.findall(r'\b([가-힣A-Za-z][가-힣A-Za-z0-9]{1,14}?)(?:에서는|에서|으로|에게|에는|와|과|은|는|이|가|을|를|의|에|이다|이며|입니다)(?=[\s,.!?]|$)',unicodedata.normalize('NFKC',text))
 return {root for root in roots if root not in generic and root.rstrip('들성적').removesuffix('단계').lower() not in source and len(root)>1}

def validate(source,result):
 source=unicodedata.normalize('NFKC',source);result=unicodedata.normalize('NFKC',result)
 if not result.strip():return 'empty'
 if numbers(result)-numbers(source):return 'unsupported_number'
 formulas=lambda text:set(re.findall(r'(?:[A-Z][a-z]?\d*){2,}',text))
 if formulas(result)-formulas(source):return 'unsupported_formula'
 if novel_terms(source,result):return 'unsupported_term'
 if protected_numbers(source)-set(re.findall(r'\d+(?:\.\d+)?',result)):return 'missing_number'
 if len(result)>max(300,len(source)*1.4):return 'too_long'
 if len(result)<min(25,len(source)*.1):return 'too_short'
 if '<think>' in result or '<|im_' in result:return 'invalid_output'
 if not re.search('[가-힣]',result):return 'not_korean'
 negative=any(re.search(r'아니다|아니며|아닙니다|하지 않|하지않|않는다|않습니다|없다|없습니다|안 나온',part) and not re.search(r'제가|여러분|인강|머릿속|공간',part) for part in re.split(r'[.!?。]',source))
 if negative and not re.search(r'아니|않|없|못|불가|비해당|불포함',result):return 'missing_negation'
 if re.search(r'암기|외우|생각하시라고|비유',source) and not re.search(r'암기|외우|비유|기억',result):return 'metaphor_as_fact'
 words=result.split()
 for index in range(max(0,len(words)-12)):
  if words[index:index+4]==words[index+4:index+8]==words[index+8:index+12]:return 'repeated_output'
 return ''
def chunks(text,limit=1500):
 pieces=[];current=''
 for sentence in re.split(r'(?<=[.!?。])\s+|\n+',text):
  for offset in range(0,len(sentence),limit):
   part=sentence[offset:offset+limit]
   if current and len(current)+len(part)+1>limit:pieces.append(current);current=''
   current+=((' ' if current else '')+part)
 if current.strip():pieces.append(current.strip())
 return pieces
@contextlib.contextmanager
def download_lock(folder,cancel,name='download.lock',emit=None):
 folder.mkdir(parents=True,exist_ok=True)
 with (folder/name).open('a+b') as lock:
  lock.seek(0);lock.write(b'0');lock.flush()
  while True:
   if cancel.is_set():raise InterruptedError('요약 준비를 취소했습니다.')
   try:
    lock.seek(0)
    if os.name=='nt':
     import msvcrt
     msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
    else:
     import fcntl
     fcntl.flock(lock.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
    break
   except OSError:
    if emit:emit({'type':'SUMMARY_PROGRESS','stage':'wait_engine'})
    cancel.wait(1)
  try:yield
  finally:
   lock.seek(0)
   if os.name=='nt':msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
   else:fcntl.flock(lock.fileno(),fcntl.LOCK_UN)
def source_parts(text):
 text=re.sub(r'((?:습니다|습니까|니다|있어요|없어요|거예요|거죠|네요|세요|어요|아요|죠))(?=\s|$)',r'\1.',text)
 return [part.strip() for part in re.split(r'(?<=[.!?。])\s+|\n+',text) if part.strip()]
def retain_source_details(source,sections,reason):
 """Keep valid notes and quote sensitive source clauses instead of copying a whole lecture chunk."""
 source_nums=numbers(source);formula=lambda text:set(re.findall(r'(?:[A-Z][a-z]?\d*){2,}',text))
 safe=[]
 for section in sections:
  if numbers(section['title']+' '+section['text'])-source_nums or formula(section['text'])-formula(source):continue
  sentences=[part for part in source_parts(section['text']) if not novel_terms(source,part)]
  if sentences:safe.append({**section,'text':' '.join(sentences)})
 combined=' '.join(section['text'] for section in safe);missing=protected_numbers(source)-set(re.findall(r'\d+(?:\.\d+)?',combined));quotes=[]
 for part in source_parts(source):
  if missing&protected_numbers(part):quotes.append(part)
  elif not re.search(r'아니|않|없|못|불가',combined) and re.search(r'아니다|하지 않|않는다|않습니다|안 나온',part) and not re.search(r'제가|여러분|인강',part):quotes.append(part)
 if reason in ['unsupported_number','unsupported_formula','unsupported_term']:
  for part in source_parts(source):
   if protected_numbers(part) or formula(part):
    if part not in quotes:quotes.append(part)
 if quotes:safe.append({'title':'수치·조건 원문','text':' '.join(quotes),'sourceQuote':True})
 return safe
def owned_process_job(process):
 if os.name!='nt':return None
 import ctypes
 from ctypes import wintypes as w
 class Basic(ctypes.Structure):_fields_=[('process_time',ctypes.c_longlong),('job_time',ctypes.c_longlong),('flags',w.DWORD),('min_working_set',ctypes.c_size_t),('max_working_set',ctypes.c_size_t),('active',w.DWORD),('affinity',ctypes.c_size_t),('priority',w.DWORD),('scheduling',w.DWORD)]
 class IO(ctypes.Structure):_fields_=[(name,ctypes.c_ulonglong) for name in ['read_ops','write_ops','other_ops','read_bytes','write_bytes','other_bytes']]
 class Extended(ctypes.Structure):_fields_=[('basic',Basic),('io',IO),('process_memory',ctypes.c_size_t),('job_memory',ctypes.c_size_t),('peak_process',ctypes.c_size_t),('peak_job',ctypes.c_size_t)]
 kernel=ctypes.WinDLL('kernel32',use_last_error=True);kernel.CreateJobObjectW.restype=w.HANDLE;kernel.CreateJobObjectW.argtypes=[ctypes.c_void_p,w.LPCWSTR];kernel.SetInformationJobObject.argtypes=[w.HANDLE,ctypes.c_int,ctypes.c_void_p,w.DWORD];kernel.AssignProcessToJobObject.argtypes=[w.HANDLE,w.HANDLE];kernel.CloseHandle.argtypes=[w.HANDLE]
 handle=kernel.CreateJobObjectW(None,None);limits=Extended();limits.basic.flags=0x2000
 if not handle or not kernel.SetInformationJobObject(handle,9,ctypes.byref(limits),ctypes.sizeof(limits)) or not kernel.AssignProcessToJobObject(handle,w.HANDLE(int(process._handle))):
  if handle:kernel.CloseHandle(handle)
  raise OSError('Could not bind local summary process lifetime')
 return (kernel,handle)
class SummaryEngine:
 def __init__(self,base):
  self.base=Path(base);self.spec=assets(base)['model'];self.folder=model_directory(base);self.model=self.folder/self.spec['name'];self.process=None;self.job_handle=None;self.log=None;self.close_lock=threading.Lock();self._verified=None;self.opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
  if not runtime_available(base):raise ValueError('최신 보조 프로그램을 설치해주세요. 요약 실행 파일이 필요합니다.')
 def ensure_model(self,cancel,emit):
  if self.model.exists() and self._verified==(self.model.stat().st_size,self.model.stat().st_mtime_ns):return
  with download_lock(self.folder,cancel):
   if not self.model.exists() or self.model.stat().st_size!=self.spec['bytes']:
    part=self.model.with_suffix('.gguf.part');offset=part.stat().st_size if part.exists() else 0
    if offset>self.spec['bytes']:offset=0
    if offset<self.spec['bytes']:
     headers={'User-Agent':'MyStudyAide/0.1.9'}
     if offset:headers['Range']='bytes='+str(offset)+'-'
     emit({'type':'SUMMARY_PROGRESS','stage':'download_model','bytes':offset,'totalBytes':self.spec['bytes']})
     with urllib.request.urlopen(urllib.request.Request(self.spec['url'],headers=headers),timeout=60) as response:
      if offset and response.status!=206:offset=0
      with part.open('ab' if offset else 'wb') as output:
       last=0
       while True:
        if cancel.is_set():raise InterruptedError('모델 다운로드를 취소했습니다. 다음에 이어받습니다.')
        data=response.read(1024*1024)
        if not data:break
        output.write(data);offset+=len(data)
        if offset>self.spec['bytes']:raise ValueError('모델 파일 크기가 올바르지 않습니다.')
        if time.monotonic()-last>.6:
         emit({'type':'SUMMARY_PROGRESS','stage':'download_model','bytes':offset,'totalBytes':self.spec['bytes']});last=time.monotonic()
    if part.stat().st_size!=self.spec['bytes']:raise ValueError('모델 다운로드가 끝나지 않았습니다. 다시 시도하면 이어받습니다.')
    path=part
   else:path=self.model
   emit({'type':'SUMMARY_PROGRESS','stage':'verify_model'})
   checksum=hashlib.sha256()
   with path.open('rb') as source:
    while True:
     if cancel.is_set():raise InterruptedError('모델 확인을 취소했습니다.')
     data=source.read(4*1024*1024)
     if not data:break
     checksum.update(data)
   if checksum.hexdigest()!=self.spec['sha256']:
    # Keep corrupt bytes for diagnosis without making later attempts accept them.
    path.rename(path.with_name(path.name+'.invalid-'+str(int(time.time()))));raise ValueError('모델 파일 무결성을 확인하지 못했습니다. 다시 다운로드해주세요.')
   if path!=self.model:path.replace(self.model)
   self._verified=(self.model.stat().st_size,self.model.stat().st_mtime_ns)
 def start(self,cancel,emit):
  if self.process and self.process.poll() is None:return
  self.ensure_model(cancel,emit)
  with socket.socket() as reservation:reservation.bind(('127.0.0.1',0));port=reservation.getsockname()[1]
  self.token=secrets.token_urlsafe(32);self.url='http://127.0.0.1:'+str(port)
  self.log=(self.folder/'engine.log').open('w',encoding='utf-8');threads=str(min(4,max(1,(os.cpu_count() or 4)-2)))
  command=[str(runtime_path(self.base)),'--model',str(self.model),'--host','127.0.0.1','--port',str(port),'--api-key',self.token,'--ctx-size','8192','--threads',threads,'--threads-batch',threads,'--parallel','1','--n-gpu-layers','0','--batch-size','256','--jinja','--no-webui']
  self.process=subprocess.Popen(command,cwd=str(runtime_path(self.base).parent),stdin=subprocess.DEVNULL,stdout=self.log,stderr=self.log,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
  try:self.job_handle=owned_process_job(self.process)
  except Exception:self.close();raise
  emit({'type':'SUMMARY_PROGRESS','stage':'load_model'});deadline=time.monotonic()+120
  while time.monotonic()<deadline:
   if cancel.is_set():self.close();raise InterruptedError('요약 준비를 취소했습니다.')
   if self.process.poll() is not None:self.close();raise RuntimeError('요약 엔진을 시작하지 못했습니다. PC 메모리와 보조 프로그램 설치를 확인해주세요.')
   try:
    with self.opener.open(urllib.request.Request(self.url+'/health',headers={'Authorization':'Bearer '+self.token}),timeout=1) as response:
     if response.status==200:return
   except (OSError,urllib.error.URLError):cancel.wait(.2)
  self.close();raise TimeoutError('요약 엔진 준비 시간이 초과됐습니다. 다시 시도해주세요.')
 def close(self):
  with self.close_lock:
   process=self.process;self.process=None
   if process and process.poll() is None:
    process.terminate()
    try:process.wait(timeout=8)
    except subprocess.TimeoutExpired:process.kill();process.wait(timeout=5)
   if self.job_handle:
    kernel,handle=self.job_handle;self.job_handle=None;kernel.CloseHandle(handle)
   if self.log:self.log.close();self.log=None
 def rewrite(self,source,focus,cancel,ratio=35,correction=''):
  system='강의 전사문을 한국어 학습 노트로 정리한다. 구어체의 질문과 답도 강사의 설명이면 평서문으로 정리한다. 인사·진행 안내·반복은 제외하고 정의·인과관계·조건·예외·수치·나열 항목을 보존한다. 원문에 없는 지식을 추가하지 않는다. 불완전한 수치나 반응식은 외부 지식으로 채우지 말고 원문 확인 필요라고 적는다. 주제별 1~4개 sections를 만들고 각 항목에 짧은 title과 본문 note를 넣는다. 제목에 번호를 붙이지 않으며 원문 복사본이나 편집 과정 설명은 쓰지 않는다. 가능성·정도·빈도를 더 강하게 단정하지 않는다. 문장이 끝나지 않은 부분은 완성하거나 추측하지 않는다.'
  user='목표 분량: 원문 대비 '+str(ratio)+'%, 본문 약 '+str(max(60,round(len(source)*ratio/100)))+'자. 부연 지식을 추가하지 말고 간결하게 쓴다. 핵심 조건과 수치 보존을 위해 넘겨도 된다. '+('집중할 주제: '+focus+'. 다른 주제도 누락하지 않는다. ' if focus else '')+'\n<lecture>\n'+source+'\n</lecture>'+correction
  messages=[{'role':'system','content':system},{'role':'user','content':user}]
  schema={'type':'object','properties':{'sections':{'type':'array','minItems':1,'maxItems':4,'items':{'type':'object','properties':{'title':{'type':'string','pattern':'^[^0-9]{1,60}$'},'note':{'type':'string'}},'required':['title','note'],'additionalProperties':False}}},'required':['sections'],'additionalProperties':False}
  payload={'messages':messages,'temperature':.2,'top_p':.8,'top_k':20,'seed':42,'repeat_penalty':1.05,'max_tokens':1200,'stream':True,'chat_template_kwargs':{'enable_thinking':False},'response_format':{'type':'json_schema','schema':schema}}
  request=urllib.request.Request(self.url+'/v1/chat/completions',data=json.dumps(payload,ensure_ascii=False).encode('utf-8'),headers={'Content-Type':'application/json','Authorization':'Bearer '+self.token})
  text='';finish=None;last_progress=0
  with self.opener.open(request,timeout=120) as response:
   for line in response:
    if cancel.is_set():raise InterruptedError('요약을 취소했습니다.')
    if not line.startswith(b'data: '):continue
    if line.strip()==b'data: [DONE]':break
    event=json.loads(line[6:]);choice=(event.get('choices') or [{}])[0];text+=choice.get('delta',{}).get('content') or '';finish=choice.get('finish_reason') or finish
    if time.monotonic()-last_progress>2:
     if getattr(self,'_progress',None):self._progress({'type':'SUMMARY_PROGRESS','stage':'rewrite',**getattr(self,'_position',{})})
     last_progress=time.monotonic()
    if len(text)>16000:raise ValueError('요약 결과가 너무 깁니다.')
  if finish=='length':raise ValueError('요약이 중간에 끊겼습니다.')
  sections=json.loads(text)['sections']
  return [{'title':str(section['title']).strip()[:80],'text':re.sub(r'\s*\n\s*',' ',str(section['note'])).strip()} for section in sections]
 def run(self,request,cancel,emit):
  sections=request.get('sections');focus=str(request.get('focus',''))[:400];ratio=request.get('ratio',35)
  if type(ratio) is not int or not 10<=ratio<=80:raise ValueError('요약 분량은 10~80%의 정수로 지정해주세요.')
  if not isinstance(sections,list) or not 1<=len(sections)<=12 or not all(isinstance(x,dict) and isinstance(x.get('text'),str) for x in sections):raise ValueError('요약할 강의 내용을 확인해주세요.')
  if sum(len(x['text'].encode('utf-8')) for x in sections)>45000:raise ValueError('한 번에 요약할 내용이 너무 깁니다.')
  execution=download_lock(self.folder,cancel,'engine.lock',emit);execution.__enter__()
  stop_watch=threading.Event()
  def watch():
   while not stop_watch.wait(.15):
    if cancel.is_set():self.close();return
  watcher=threading.Thread(target=watch,daemon=True);watcher.start()
  try:
   self._progress=emit;self.start(cancel,emit)
   source_chunks=[(index,part) for index,section in enumerate(sections) for part in chunks(section['text'])]
   if not source_chunks:raise ValueError('요약할 문장이 없습니다.')
   output=[];reasons=[]
   for count,(index,source) in enumerate(source_chunks,1):
    if cancel.is_set():raise InterruptedError('요약을 취소했습니다.')
    self._position={'completed':count-1,'total':len(source_chunks)}
    emit({'type':'SUMMARY_PROGRESS','stage':'rewrite',**self._position})
    memory=[part for part in source_parts(source) if re.search(r'암기|외우|생각하시라고|비유',part)]
    factual_source=' '.join(part for part in source_parts(source) if part not in memory)
    try:
     rewritten=self.rewrite(factual_source,focus,cancel,ratio) if factual_source.strip() else []
     joined=' '.join(x['title']+' '+x['text'] for x in rewritten);reason=validate(factual_source,joined) if factual_source.strip() else ''
     if reason in ['unsupported_number','missing_number','missing_negation','metaphor_as_fact','unsupported_formula','unsupported_term']:
      correction='\n원문에 없는 수치와 반응식을 추가하지 말고 원문의 부정과 조건을 보존하세요. 추측으로 빈칸을 채우지 마세요. 보존할 수치: '+', '.join(sorted(protected_numbers(factual_source)))+'; 원문에 없는 다음 용어를 추가하지 마세요: '+', '.join(sorted(novel_terms(factual_source,joined)))
      rewritten=self.rewrite(factual_source,focus,cancel,ratio,correction);reason=validate(factual_source,' '.join(x['title']+' '+x['text'] for x in rewritten)) if factual_source.strip() else ''
    except (ValueError,KeyError,json.JSONDecodeError):rewritten=[];reason='invalid_output'
    if reason in ['unsupported_number','missing_number','missing_negation','unsupported_formula','unsupported_term']:
     rewritten=retain_source_details(factual_source,rewritten,reason)
     if not rewritten:rewritten=[{'title':'원문 확인이 필요한 내용','text':factual_source,'sourceQuote':True}]
    elif reason:rewritten=[{'title':'원문 확인이 필요한 내용','text':factual_source,'sourceQuote':True}]
    if memory:rewritten.append({'title':'암기·비유 원문','text':' '.join(memory),'sourceQuote':True})
    output.extend({**section,'fallbacks':1 if section.get('sourceQuote') else 0,'sourceSection':index} for section in rewritten)
    if reason:reasons.append({'section':index,'chunk':count,'reason':reason})
    emit({'type':'SUMMARY_PROGRESS','stage':'rewrite','completed':count,'total':len(source_chunks)})
   emit({'type':'SUMMARY_RESULT','sections':output,'model':MODEL_LABEL,'requiresSourceReview':True,'fallbacks':len(reasons),'fallbackReasons':reasons})
  except Exception:
   if cancel.is_set():raise InterruptedError('요약을 취소했습니다.')
   raise
  finally:
   stop_watch.set();watcher.join(timeout=1);self.close();execution.__exit__(None,None,None)
