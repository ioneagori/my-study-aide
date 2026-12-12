import io,json,struct,threading,unittest
from helper import read_message,caption_rows,choose_caption,checked_url,run_job
class HelperTests(unittest.TestCase):
 def test_protocol(self):
  data=json.dumps({'type':'ANALYZE','url':'https://example.com'}).encode();self.assertEqual(read_message(io.BytesIO(struct.pack('<I',len(data))+data))['type'],'ANALYZE')
  with self.assertRaises(ValueError):read_message(io.BytesIO(struct.pack('<I',65537)))
 def test_urls(self):
  for value in ['file:///private','http://example.com','https://name:password@example.com']:
   with self.assertRaises(ValueError):checked_url(value)
 def test_json_caption(self):
  payload=json.dumps({'events':[{'tStartMs':1000,'dDurationMs':2000,'segs':[{'utf8':'인화점은 '},{'utf8':'중요합니다.'}]},{'tStartMs':1500,'dDurationMs':2500,'segs':[{'utf8':'인화점은 중요합니다.'}]}]})
  result=caption_rows(payload,'json3');self.assertEqual(len(result),1);self.assertEqual(result[0]['start'],1);self.assertEqual(result[0]['text'],'인화점은 중요합니다.')
 def test_vtt(self):
  result=caption_rows('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<b>연소</b> &amp; 산소\n\n','vtt');self.assertEqual(result[0]['text'],'연소 & 산소')
 def test_caption_choice(self):
  track={'url':'https://example.com/ko','ext':'json3'};info={'subtitles':{'ko':[track]},'automatic_captions':{'ko':[track]}};self.assertEqual(choose_caption(info)[0],'provided')
  with self.assertRaises(ValueError):choose_caption({})
 def test_cancel_before_network(self):
  from helper import Cancelled
  event=threading.Event();event.set()
  with self.assertRaises(Cancelled):run_job({'url':'https://example.com','jobId':'j'},event,lambda message:None)
if __name__=='__main__':unittest.main()

class PersonalModelTests(unittest.TestCase):
 def test_bundled_verified_model_is_selected_only_for_balanced_profile(self):
  import tempfile
  from pathlib import Path
  from helper import recognition_model
  with tempfile.TemporaryDirectory() as folder:
   self.assertEqual(recognition_model('balanced',folder),'base')
   model=Path(folder)/'models'/'whisper-base-fire-ko-ct2';model.mkdir(parents=True)
   (model/'model.bin').write_bytes(b'test');(model/'config.json').write_text('{}')
   self.assertEqual(recognition_model('balanced',folder),str(model))
   self.assertEqual(recognition_model('accurate',folder),'small')

class AudioAckTests(unittest.TestCase):
 def test_requires_matching_job_and_sequential_chunks(self):
  from helper import AudioAcks
  ack=AudioAcks();ack.begin('j');ack.confirm('other',0);self.assertEqual(ack.index,-1);ack.confirm('j',1);self.assertEqual(ack.index,-1);ack.confirm('j',0);self.assertEqual(ack.index,0);ack.wait('j',0,threading.Event())
 def test_cancel_unblocks_transfer(self):
  from helper import AudioAcks,Cancelled
  ack=AudioAcks();ack.begin('j');cancel=threading.Event();cancel.set()
  with self.assertRaises(Cancelled):ack.wait('j',0,cancel)

class SummaryGuards(unittest.TestCase):
 def test_added_or_missing_numbers_and_empty_output_are_rejected(self):
  from local_summary import validate,chunks
  self.assertEqual(validate('산소는 21%입니다.','산소는 20%입니다.'),'unsupported_number')
  self.assertEqual(validate('산소는 21%입니다.','산소가 필요합니다.'),'missing_number')
  self.assertEqual(validate('산소가 필요합니다.',''),'empty')
  text='연소 조건을 확인합니다. '*500
  parts=chunks(text,limit=1600);self.assertGreater(len(parts),1);self.assertTrue(all(len(x)<=1600 for x in parts))

class LectureModelTests(unittest.TestCase):
 def test_new_full_corpus_model_takes_priority(self):
  import tempfile
  from pathlib import Path
  from helper import recognition_model
  with tempfile.TemporaryDirectory() as folder:
   model=Path(folder)/'models/whisper-base-ko-lectures-ct2';model.mkdir(parents=True);(model/'model.bin').write_bytes(b'test');(model/'config.json').write_text('{}')
   self.assertEqual(recognition_model('balanced',folder),str(model))
   self.assertEqual(recognition_model('accurate',folder),'small')

class SummaryDownloadTests(unittest.TestCase):
 def test_cancelled_model_download_resumes_and_verifies_checksum(self):
  import tempfile,hashlib
  from pathlib import Path
  from unittest.mock import patch
  from local_summary import SummaryEngine
  payload=b'x'*(1024*1024+71);ranges=[]
  with tempfile.TemporaryDirectory() as folder:
   base=Path(folder);(base/'vendor/llama').mkdir(parents=True);(base/'vendor/llama/llama-server.exe').write_bytes(b'fixture')
   (base/'summary-assets.json').write_text(json.dumps({'model':{'name':'fixture.gguf','bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest(),'url':'https://example.test/pinned'}}))
   def response(request,**kwargs):
    header=request.get_header('Range');ranges.append(header);offset=int(header.split('=')[1].split('-')[0]) if header else 0
    stream=io.BytesIO(payload[offset:]);stream.status=206 if header else 200;return stream
   with patch.dict('os.environ',{'MSA_SUMMARY_CACHE':str(base/'cache')}),patch('urllib.request.urlopen',response):
    engine=SummaryEngine(base);cancel=threading.Event()
    def progress(message):
     if message.get('bytes',0)>=1024*1024:cancel.set()
    with self.assertRaises(InterruptedError):engine.ensure_model(cancel,progress)
    self.assertFalse(engine.model.exists());engine.ensure_model(threading.Event(),lambda _:None)
    self.assertEqual(engine.model.read_bytes(),payload);self.assertEqual(ranges,[None,'bytes=1048576-'])
 def test_complete_partial_file_is_verified_without_a_range_request(self):
  import tempfile,hashlib
  from pathlib import Path
  from unittest.mock import patch
  from local_summary import SummaryEngine
  payload=b'complete downloaded model'
  with tempfile.TemporaryDirectory() as folder:
   base=Path(folder);(base/'vendor/llama').mkdir(parents=True);(base/'vendor/llama/llama-server.exe').write_bytes(b'fixture');cache=base/'cache';cache.mkdir();(cache/'fixture.gguf.part').write_bytes(payload)
   (base/'summary-assets.json').write_text(json.dumps({'model':{'name':'fixture.gguf','bytes':len(payload),'sha256':hashlib.sha256(payload).hexdigest(),'url':'https://example.test/pinned'}}))
   with patch.dict('os.environ',{'MSA_SUMMARY_CACHE':str(cache)}),patch('urllib.request.urlopen',side_effect=AssertionError('network not required')):
    engine=SummaryEngine(base);engine.ensure_model(threading.Event(),lambda _:None);self.assertEqual(engine.model.read_bytes(),payload)

class SourceRepairTests(unittest.TestCase):
 def test_negative_clause_survives_removal_of_an_unsupported_addition(self):
  from local_summary import retain_source_details
  source='연소는 빛과 열을 수반하는 급격한 산화 반응이다. 철이 녹는 것은 연소가 아니다.'
  result=retain_source_details(source,[{'title':'연소','text':'연소는 빛과 열을 수반하는 산화 반응이다.'},{'title':'추가','text':'전자 궤도가 관여한다.'}],'unsupported_term')
  text=' '.join(x['text'] for x in result);self.assertIn('철이 녹는 것은 연소가 아니다',text);self.assertNotIn('전자',text)
 def test_subscript_numbers_are_checked_and_new_concepts_are_not_assumed(self):
  from local_summary import validate
  self.assertNotEqual(validate('연소는 산화 반응이다.','연소는 전자를 방출하는 산화 반응이다.'),'')
  self.assertEqual(validate('메탄 CH4는 2몰의 산소가 필요하다.','메탄 CH₄는 2몰의 산소가 필요하다.'),'')
