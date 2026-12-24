// Native and optional audio decoding through file://, using isolated silent fixtures.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,readFile,rm,copyFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temp=await mkdtemp(join(root,'.wma-test-'));
let browser;
try{
  const path=join(temp,'test.wma');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-t','8','-c:a','wmav2','-y',path]);
  await mkdir(join(temp,'decoders'));
  await copyFile(join(root,'__music','index.html'),join(temp,'index.html'));
  await copyFile(join(root,'__music','decoders','audio-decoder.js'),join(temp,'decoders','audio-decoder.js'));
  const noDecoder=join(temp,'without-decoder');
  await mkdir(noDecoder);
  await copyFile(join(root,'__music','index.html'),join(noDecoder,'index.html'));
  const wavPath=join(temp,'native.wav');
  execFileSync('ffmpeg',['-v','error','-i',path,'-c:a','pcm_s16le','-y',wavPath]);
  const fixture=Array.from(await readFile(path));
  browser=await chromium.launch({headless:true,args:['--disable-dev-shm-usage'],...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{})});
  const context=await browser.newContext();
  const page=await context.newPage();
  const errors=[],network=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{if(/^https?:/.test(req.url()))network.push(req.url())});
  await page.goto(pathToFileURL(join(temp,'index.html')).href);
  await page.evaluate(bytes=>{
    const file=new File([Uint8Array.from(bytes)],'test.wma',{type:'audio/x-ms-wma'});
    const item={path:'test.wma',name:'test.wma',handle:{getFile:async()=>file},music:{title:'Silent WMA'},musicReady:true};
    root={};byPath.set(item.path,item);filtered=[item];playerQueue=[item.path];
    el('playerPlay').disabled=false;
    el('playerPlay').onclick=()=>startTrack(item.path,false);

  },fixture);
  await page.locator('#playerPlay').click();
  await page.waitForFunction(()=>playerURL&&!playerAudio.paused&&playerAudio.currentTime>0&&Number.isFinite(playerAudio.duration),null,{timeout:45000});
  const result=await page.evaluate(()=>({duration:playerAudio.duration,path:playerPath,queue:playerQueue.slice(),worker:playerDecoderJob}));
  assert.equal(result.path,'test.wma');assert.deepEqual(result.queue,['test.wma']);assert.ok(result.duration>7.5&&result.duration<8.5);assert.equal(result.worker,null);
  await page.evaluate(()=>{playerAudio.currentTime=2});
  await page.waitForFunction(()=>playerAudio.currentTime>=2);
  // Test the actual modal while WMA is playing; append preserves the active source.
  const before=await page.evaluate(()=>{
    for(const path of ['next.wma','third.wma'])byPath.set(path,{path,name:path});
    playerRepeat='all';const before={url:playerURL,request:playerRequest,time:playerAudio.currentTime};
    void requestSelectedPlayback(['test.wma','next.wma','third.wma','next.wma']);return before;
  });
  const append=page.locator('#collectionDialogExtra');
  await append.waitFor({state:'visible'});
  assert.equal(await append.textContent(),'Append to queue');
  for(const viewport of [{width:1280,height:720},{width:375,height:720}]){
    await page.setViewportSize(viewport);
    const box=await append.boundingBox(),replace=await page.locator('#collectionDialogAccept').boundingBox(),once=await page.locator('#collectionDialogCancel').boundingBox();
    assert.ok(replace.x<once.x&&once.x<box.x&&Math.abs(replace.y-box.y)<2,JSON.stringify({viewport,replace,once,box}));
    assert.ok(box.x+box.width<=viewport.width);
  }
  await page.setViewportSize({width:1280,height:720});
  for(const theme of ['light','dark']){
    await page.evaluate(t=>applyTheme(t),theme);
    assert.equal(await append.evaluate(b=>getComputedStyle(b).backgroundColor),'rgb(40, 98, 168)');
    assert.equal(await append.evaluate(b=>b.classList.contains('primary')),true);
    assert.equal(await page.locator('#collectionDialogAccept').evaluate(b=>b.classList.contains('primary')),false);
  }
  await append.click();
  const after=await page.evaluate(()=>({url:playerURL,request:playerRequest,time:playerAudio.currentTime,paused:playerAudio.paused,queue:playerQueue.slice(),repeat:playerRepeat}));
  assert.equal(after.url,before.url);assert.equal(after.request,before.request);assert.ok(after.time>=before.time);assert.equal(after.paused,false);
  assert.deepEqual(after.queue,['test.wma','next.wma','third.wma']);assert.equal(after.repeat,'all');
  // Reopen the shared dialog before the browser delivers the previous close event.
  // This must not close the new dialog, and ordinary confirmations keep their normal layout.
  await page.evaluate(()=>{
    playerAudio.pause();
    void galleryCollectionDialog({title:'First confirmation'});el('collectionDialogX').click();
    void galleryCollectionDialog({title:'Ordinary confirmation'});
  });
  await page.locator('#collectionDialogX').waitFor({state:'visible'});
  assert.equal(await append.isVisible(),false);
  assert.equal(await page.locator('#collectionDialogAccept').evaluate(b=>b.classList.contains('primary')),true);
  assert.ok(await page.locator('#collectionDialogCancel').evaluate(b=>b.nextElementSibling.id==='collectionDialogAccept'));
  await page.locator('#collectionDialogX').click();
  // A corrupt WMA must not create an audio source.
  const failed=await page.evaluate(async()=>{
    try{await decodeAudioFile(new File(['bad'],'bad.wma'),playerRequest);return false}catch{return true}
  });
  assert.equal(failed,true);
  await page.evaluate(()=>stopMusic());
  assert.equal(await page.evaluate(()=>playerURL),null);
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log('PASS: offline WMA playback, seek, blue rightmost Append, shared-dialog lifecycle and source cleanup');
  // Exercise several real codec/container pairs, not just extension checks.
  // All media here is silence created solely for software verification.
  const formats=[
    ['aiff','pcm_s16be'],['caf','pcm_s16le'],['au','pcm_s16be'],
    ['m4a','alac'],['wv','wavpack'],['tta','tta'],['mp2','mp2'],
    ['ac3','ac3'],['eac3','eac3'],['mka','flac'],['oga','libvorbis']
  ];
  for(const [format,codec] of formats){
    const fixturePath=join(temp,'fixture.'+format);
    execFileSync('ffmpeg',['-v','error','-i',path,'-t','1','-c:a',codec,'-y',fixturePath]);
    const contents=Array.from(await readFile(fixturePath));
    const decoded=await page.evaluate(async({contents,format})=>{
      const file=new File([Uint8Array.from(contents)],'fixture.'+format);
      const wav=await decodeAudioFile(file,playerRequest);
      const bytes=new Uint8Array(await wav.slice(0,12).arrayBuffer());
      return {type:wav.type,size:wav.size,header:new TextDecoder().decode(bytes)};
    },{contents,format});
    assert.equal(decoded.type,'audio/wav');assert.ok(decoded.size>1000);
    assert.equal(decoded.header.slice(0,4),'RIFF');assert.equal(decoded.header.slice(8,12),'WAVE');
    console.log('PASS: local decoder reads '+format+' ('+codec+')');
  }
  // WavPack must work through the actual player, not only the worker API.
  const wvFixture=Array.from(await readFile(join(temp,'fixture.wv')));
  await page.evaluate(bytes=>{
    const file=new File([Uint8Array.from(bytes)],'fixture.wv');
    const item={path:'fixture.wv',name:'fixture.wv',handle:{getFile:async()=>file},music:{title:'Silent WavPack'},musicReady:true};
    byPath.set(item.path,item);filtered=[item];setPlayerQueue([item.path]);
    el('playerPlay').disabled=false;el('playerPlay').onclick=()=>startTrack(item.path,false);
  },wvFixture);
  await page.locator('#playerPlay').click();
  await page.waitForFunction(()=>playerPath==='fixture.wv'&&!playerAudio.paused&&playerAudio.currentTime>0);
  await page.evaluate(()=>stopMusic());
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log('PASS: actual WavPack playback and offline-only decoding');

  // Run a fresh standalone copy without even a decoders directory.
  const plain=await context.newPage(),plainErrors=[],decoderRequests=[];
  plain.on('pageerror',error=>plainErrors.push(error.message));
  plain.on('request',req=>{if(req.url().includes('/decoders/'))decoderRequests.push(req.url())});
  await plain.goto(pathToFileURL(join(noDecoder,'index.html')).href);
  await plain.evaluate(({wav,wma})=>{
    root={};
    for(const [path,bytes,type] of [
      ['first.wav',wav,'audio/wav'],['missing.wma',wma,'audio/x-ms-wma'],
      ['second-missing.wma',wma,'audio/x-ms-wma'],['last.wav',wav,'audio/wav']
    ]){
      const file=new File([Uint8Array.from(bytes)],path,{type});
      byPath.set(path,{path,name:path,handle:{getFile:async()=>file},music:{title:path},musicReady:true});
    }
    filtered=[...byPath.values()];playerQueue=filtered.map(x=>x.path);
    el('playerPlay').disabled=false;
    el('playerPlay').onclick=()=>startTrack('first.wav',false);
  },{wav:Array.from(await readFile(wavPath)),wma:fixture});
  await plain.locator('#playerPlay').click();
  await plain.waitForFunction(()=>playerPath==='first.wav'&&!playerAudio.paused&&playerAudio.currentTime>0);
  assert.deepEqual(decoderRequests,[],'Native playback must not load optional decoders');
  // Simulate the natural transition to the first WMA; it should skip both
  // unavailable WMA entries and resume the mixed queue at the next WAV.
  await plain.evaluate(()=>finishMusicTrack());
  await plain.waitForFunction(()=>playerPath==='last.wav'&&!playerAudio.paused&&playerAudio.currentTime>0);
  assert.deepEqual(await plain.evaluate(()=>playerQueue),['first.wav','missing.wma','second-missing.wma','last.wav']);
  assert.ok(decoderRequests.some(url=>url.endsWith('/decoders/audio-decoder.js')));
  assert.match(await plain.locator('#toast').textContent(),/audio decoder is unavailable/);
  // An all-WMA queue, even with repeat-all, fails cleanly without looping.
  const requestsBefore=decoderRequests.length;
  await plain.evaluate(()=>{setPlayerQueue(['missing.wma','second-missing.wma']);playerRepeat='all';void startTrack('missing.wma',false)});
  await plain.waitForFunction(()=>playerPath==='second-missing.wma'&&!playerLoading&&!playerURL);
  assert.equal(await plain.evaluate(()=>playerAudio.paused),true);
  assert.equal(decoderRequests.length,requestsBefore+2); // shared + legacy WMA, once each per traversal
  assert.deepEqual(await plain.evaluate(()=>playerQueue),['missing.wma','second-missing.wma']);
  await plain.evaluate(()=>{setPlayerQueue(['first.wav']);void startTrack('first.wav',false)});
  await plain.waitForFunction(()=>playerPath==='first.wav'&&!playerAudio.paused&&playerAudio.currentTime>0);
  assert.deepEqual(plainErrors,[]);
  console.log('PASS: standalone HTML plays native audio, skips missing WMA decoders in mixed queues, and recovers after a WMA-only failure');
}finally{await browser?.close();await rm(temp,{recursive:true,force:true})}
