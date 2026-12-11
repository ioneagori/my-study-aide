import {build} from 'esbuild';
import {mkdir,readFile,writeFile,copyFile,readdir,cp} from 'node:fs/promises';
import path from 'node:path';
import {runtimeAssets,verifyRuntimeAssets} from './runtime-assets.mjs';
const root=process.cwd();const out=path.join(root,'dist/extension');await mkdir(out,{recursive:true});
for(const name of ['panel.html','styles.css','extension.css','fonts.css','manifest.json','pcm-worklet.js','database.mjs','summary.mjs'])await copyFile('src/'+name,path.join(out,name));
await mkdir(path.join(out,'fonts'),{recursive:true});await copyFile('src/fonts/OFL.txt',path.join(out,'fonts/OFL.txt'));await cp('src/icons',path.join(out,'icons'),{recursive:true});
for(const weight of ['Regular','Bold']){const response=await fetch('https://cdnjs.cloudflare.com/ajax/libs/pretendard/1.3.9/static/woff2/Pretendard-'+weight+'.woff2');if(!response.ok)throw new Error('Cannot download pinned Pretendard font: '+response.status);const data=Buffer.from(await response.arrayBuffer());if(data.subarray(0,4).toString()!=='wOF2')throw new Error('Invalid Pretendard font data');await writeFile(path.join(out,'fonts','Pretendard-'+weight+'.woff2'),data);}
for(const name of ['background','offscreen','workspace','asr-worker'])await build({entryPoints:['src/'+name+'.js'],outfile:path.join(out,name+'.js'),bundle:true,format:'esm',platform:'browser',target:'chrome116',minify:true,legalComments:'eof',sourcemap:false});
await writeFile(path.join(out,'offscreen.html'),'<!doctype html><html><head><meta charset="utf-8"><title>My Study Aide Recorder</title></head><body><script type="module" src="offscreen.js"></script></body></html>');
await mkdir(path.join(out,'vendor'),{recursive:true});
const runtimeFiles=await runtimeAssets('node_modules/onnxruntime-web/dist');
for(const name of runtimeFiles)await copyFile('node_modules/onnxruntime-web/dist/'+name,path.join(out,'vendor',name));
await verifyRuntimeAssets(path.join(out,'vendor'),runtimeFiles);
await mkdir(path.join(out,'licenses'),{recursive:true});
for(const [source,destination]of [['LICENSE','APP-LICENSE.txt'],['THIRD-PARTY-NOTICES.md','THIRD-PARTY-NOTICES.md'],['src/fonts/OFL.txt','Pretendard-OFL.txt'],['node_modules/@huggingface/transformers/LICENSE','Transformers-Apache-2.0.txt'],['licenses/ONNX-Runtime-MIT.txt','ONNX-Runtime-MIT.txt']])await copyFile(source,path.join(out,'licenses',destination));
for(const [source,destination] of [['node_modules/@huggingface/jinja/LICENSE','HuggingFace-Jinja-LICENSE.txt'],['node_modules/@huggingface/tokenizers/LICENSE','HuggingFace-Tokenizers-LICENSE.txt'],['node_modules/flatbuffers/LICENSE','FlatBuffers-LICENSE.txt']])await copyFile(source,path.join(out,'licenses',destination));
const manifest=JSON.parse(await readFile(path.join(out,'manifest.json'),'utf8'));const panel=await readFile(path.join(out,'panel.html'),'utf8');if(/<script(?![^>]*\bsrc=)/i.test(panel))throw new Error('Inline scripts cannot be published in the extension.');if(manifest.permissions.includes('tabs'))throw new Error('Unexpected broad tabs permission.');
console.log('Built My Study Aide extension:',out);
