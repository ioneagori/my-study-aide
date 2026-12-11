import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {runtimeAssets,verifyRuntimeAssets} from '../scripts/runtime-assets.mjs';
test('all runtime variants are packaged, including asyncify and JSPI',async context=>{const directory=await mkdtemp(path.join(os.tmpdir(),'msa-runtime-'));context.after(()=>rm(directory,{recursive:true,force:true}));for(const variant of ['','.jsep','.asyncify','.jspi'])for(const extension of ['mjs','wasm'])await writeFile(path.join(directory,'ort-wasm-simd-threaded'+variant+'.'+extension),'test');const files=await runtimeAssets(directory);assert.equal(files.length,8);assert.ok(files.includes('ort-wasm-simd-threaded.asyncify.mjs'));assert.ok(files.includes('ort-wasm-simd-threaded.jspi.wasm'));await verifyRuntimeAssets(directory,files);});
test('an omitted runtime file fails the package check before release',async context=>{const directory=await mkdtemp(path.join(os.tmpdir(),'msa-incomplete-runtime-'));context.after(()=>rm(directory,{recursive:true,force:true}));await writeFile(path.join(directory,'ort-wasm-simd-threaded.asyncify.wasm'),'test');await assert.rejects(runtimeAssets(directory),/Missing ONNX Runtime asset pair/);await assert.rejects(verifyRuntimeAssets(directory,['ort-wasm-simd-threaded.asyncify.mjs']),/Missing packaged ONNX Runtime file/);});
