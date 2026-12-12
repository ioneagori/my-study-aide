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

class WholeLectureTests(unittest.TestCase):
 def engine(self,responses):
  from local_summary import SummaryEngine
  engine=object.__new__(SummaryEngine);results=iter(responses)
  engine.request_json=lambda *args:next(results)
  return engine
 def test_natural_paraphrase_allowed_without_added_numbers_or_stronger_claims(self):
  from local_summary import grounding_issue
  self.assertEqual(grounding_issue('정규화는 모델 복잡도를 제한한다.',{'title':'정규화의 역할','text':'모델의 복잡성을 줄이는 방법이다.'}),'')
  self.assertEqual(grounding_issue('일부에서 가능하다.',{'text':'항상 가능하다.'}),'stronger_claim')
  self.assertEqual(grounding_issue('온도는 10도이다.',{'text':'온도는 20도이다.'}),'added_number')
 def test_mapping_retries_invented_numbers_then_fails_without_copying_raw_transcript(self):
  engine=self.engine([{'sections':[{'title':'온도','text':'온도는 20도이다.'}]}]*2)
  with self.assertRaises(ValueError):engine.map_source('온도는 10도이다.',threading.Event())
 def test_outline_preserves_order_all_ids_and_bounded_group_sizes(self):
  engine=self.engine([]);items=[{'id':i,'title':'기억과 해마' if i<12 else '직접 경험','text':'강의의 개념과 설명'} for i in range(23)]
  result=engine.outline_notes(items,threading.Event());groups=result['groups']
  self.assertEqual([value for group in groups for value in group['ids']],list(range(23)))
  self.assertEqual(len(groups),6);self.assertTrue(all(2<=len(group['ids'])<=6 for group in groups))
 def test_merge_retains_clean_notes_when_negation_or_number_is_lost(self):
  group={'title':'검증 조건','notes':[{'title':'검증','text':'학습에 직접 사용하지 않습니다. 10회 확인합니다.'}]}
  engine=self.engine([{'text':'학습에 직접 사용합니다.'}]);result,fallback=engine.merge_notes(group,threading.Event())
  self.assertTrue(fallback);self.assertIn('사용하지 않습니다',result['text']);self.assertIn('10회',result['text'])
 def test_old_style_request_rejected_before_loading_model(self):
  engine=self.engine([])
  with self.assertRaises(ValueError):engine.run({'style':'old','phase':'map','sections':[{'text':'원문'}]},threading.Event(),lambda _:None)

 def test_outline_rejects_duplicate_ids_and_cancellation(self):
  engine=self.engine([])
  with self.assertRaises(ValueError):engine.outline_notes([{'id':0},{'id':0}],threading.Event())
  cancelled=threading.Event();cancelled.set()
  with self.assertRaises(InterruptedError):engine.outline_notes([{'id':0}],cancelled)
 def test_ability_conditions_cannot_be_reversed_or_collapsed(self):
  from local_summary import missing_negation
  source='해결할 수 없는 문제는 도움을 청한다. 해결할 수 있는 문제는 직접 해결한다.'
  self.assertTrue(missing_negation(source,'해결할 수 있는 문제는 도움을 청한다.'))
  self.assertFalse(missing_negation(source,'해결할 수 없는 문제는 도움을 청하고 해결할 수 있는 문제는 직접 해결한다.'))

 def test_empty_map_cannot_skip_an_educational_chunk(self):
  engine=self.engine([{'sections':[]}]*2)
  with self.assertRaises(ValueError):engine.map_source('과적합은 훈련 데이터에 지나치게 맞춰진 현상이다.',threading.Event())

 def test_cohesive_lecture_topics_keep_their_natural_boundaries(self):
  engine=self.engine([]);items=[]
  for name,text in [('신경망','가중치 뉴런 활성함수 신경망'),('열역학','엔트로피 온도 열역학 에너지'),('회계','매출 비용 재무제표 회계')]:
   for i in range(4):items.append({'id':len(items),'title':name,'text':text})
  groups=engine.outline_notes(items,threading.Event())['groups']
  self.assertEqual([g['ids'] for g in groups],[list(range(4)),list(range(4,8)),list(range(8,12))])
