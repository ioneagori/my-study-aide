import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
export const vadAsset={name:'silero-vad-v5.1.onnx',url:'https://raw.githubusercontent.com/snakers4/silero-vad/84768cefdf5a3852400e9d8237f7315d14b64a08/src/silero_vad/data/silero_vad.onnx',sha256:'2623a2953f6ff3d2c1e61740c6cdb7168133479b267dfef114a4a3cc5bdd788f'};
export function verifyVadModel(bytes){if(createHash('sha256').update(bytes).digest('hex')!==vadAsset.sha256)throw new Error('Silero VAD model checksum mismatch');}
export async function ensureVadModel(directory){const file=path.join(directory,vadAsset.name);let data;try{data=await readFile(file);}catch(error){if(error.code!=='ENOENT')throw error;const response=await fetch(vadAsset.url);if(!response.ok)throw new Error('Cannot download Silero VAD model: '+response.status);data=Buffer.from(await response.arrayBuffer());verifyVadModel(data);await mkdir(directory,{recursive:true});await writeFile(file,data);}verifyVadModel(data);return file;}
