import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import {put,get,sessionItems,deleteSession} from '../src/database.mjs';
test('deletion removes only the selected lecture and all of its audio and retry PCM',async()=>{for(const id of ['delete-me','keep-me']){await put('sessions',{id,title:id});for(const store of ['audio','pcm'])for(let i=0;i<3;i++)await put(store,{sessionId:id,index:i,data:'preserved'});}await deleteSession('delete-me');assert.equal(await get('sessions','delete-me'),undefined);assert.ok(await get('sessions','keep-me'));for(const store of ['audio','pcm']){assert.equal((await sessionItems(store,'delete-me')).length,0);assert.equal((await sessionItems(store,'keep-me')).length,3);}await deleteSession('delete-me');});
