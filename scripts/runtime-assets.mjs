import {readdir,access} from 'node:fs/promises';
import path from 'node:path';
export async function runtimeAssets(directory){
  const files=(await readdir(directory)).filter(name=>/^ort-wasm-simd-threaded(?:\.[\w-]+)?\.(?:mjs|wasm)$/.test(name)).sort();
  if(!files.length)throw new Error('ONNX Runtime execution files were not found.');
  for(const name of files){const partner=name.endsWith('.mjs')?name.slice(0,-4)+'.wasm':name.slice(0,-5)+'.mjs';if(!files.includes(partner))throw new Error('Missing ONNX Runtime asset pair: '+partner);}
  return files;
}
export async function verifyRuntimeAssets(directory,expected){for(const name of expected){try{await access(path.join(directory,name));}catch{throw new Error('Missing packaged ONNX Runtime file: '+name);}}}
