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
