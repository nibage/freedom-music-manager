// Bundle the pinned single-thread FFmpeg core for offline file:// playback.
// The generated companion is a classic script (no fetch, CDN or local server).
import {mkdir, readFile, writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url);
const pkg=new URL('node_modules/@ffmpeg/core/',root);
const version=JSON.parse(await readFile(new URL('package.json',pkg),'utf8')).version;
if(version!=='0.12.10')throw Error('Install @ffmpeg/core@0.12.10 before building the audio decoder.');
const core=await readFile(new URL('dist/umd/ffmpeg-core.js',pkg),'utf8');
const wasm=await readFile(new URL('dist/umd/ffmpeg-core.wasm',pkg));
// Runs in a disposable worker; all input/output lives in memory.
function workerMain(){
  self.onmessage=async({data:{file,wasm,format}})=>{
    try{
      const ff=await createFFmpegCore({wasmBinary:new Uint8Array(await wasm.arrayBuffer())});
      const input='input.'+(/^[a-z0-9]{1,6}$/.test(format)?format:'bin');
      ff.FS.writeFile(input,new Uint8Array(await file.arrayBuffer()));
      const pcmRate=(format==='dsf'||format==='dff')?['-ar','88200']:[];
      const result=ff.exec('-hide_banner','-loglevel','error','-i',input,'-map','0:a:0','-vn','-map_metadata','-1','-c:a','pcm_s16le',...pcmRate,'output.wav');
      if(result!==0)throw Error('Unsupported, damaged or protected audio file (decoder exit '+result+').');
      const wav=ff.FS.readFile('output.wav');
      if(wav.length<=44)throw Error('File contains no decodable audio.');
      self.postMessage({wav},[wav.buffer]);
    }catch(error){self.postMessage({error:String(error?.message||error)})}
  };
}
const workerSource=core+'\n('+workerMain.toString()+')();\n';
const output='/* Generated from @ffmpeg/core@0.12.10 (GPL-2.0-or-later). See AUDIO-DECODER.md. */\n'+
  'globalThis.musicAudioDecoderBundle=(()=>{\n'+
  'const url=URL.createObjectURL(new Blob(['+JSON.stringify(workerSource)+'],{type:"text/javascript"}));\n'+
  'const base64='+JSON.stringify(wasm.toString('base64'))+';\n'+
  'let binary;return {createWorker(){if(!binary){const raw=atob(base64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);binary=new Blob([bytes],{type:"application/wasm"})}return {worker:new Worker(url),wasm:binary}}};\n'+
  '})();\n';
const decoderDir=new URL('__music/decoders/',root);
await mkdir(decoderDir,{recursive:true});
await writeFile(new URL('audio-decoder.js',decoderDir),output);
console.log('Built shared offline audio decoder:',Math.round(Buffer.byteLength(output)/1024/1024),'MiB');
