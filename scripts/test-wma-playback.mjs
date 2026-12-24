// Real WMA decoding and playback through file://, using an isolated silent fixture.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm,copyFile} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const temp=await mkdtemp(join(root,'.wma-test-'));
let browser;
try{
  const path=join(temp,'test.wma');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','anullsrc=r=44100:cl=stereo','-t','8','-c:a','wmav2','-y',path]);
  for(const name of ['index.html','wma-decoder.js'])await copyFile(join(root,'__music',name),join(temp,name));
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
    // Exercise fallback even if the Chromium build has native WMA support.
    playerAudio.canPlayType=()=> '';
  },fixture);
  await page.locator('#playerPlay').click();
  await page.waitForFunction(()=>playerURL&&!playerAudio.paused&&playerAudio.currentTime>0&&Number.isFinite(playerAudio.duration),null,{timeout:45000});
  const result=await page.evaluate(()=>({duration:playerAudio.duration,path:playerPath,queue:playerQueue.slice(),worker:playerWmaJob}));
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
  const box=await append.boundingBox(),replace=await page.locator('#collectionDialogAccept').boundingBox();
  assert.ok(box.x<replace.x);
  await append.click();
  const after=await page.evaluate(()=>({url:playerURL,request:playerRequest,time:playerAudio.currentTime,paused:playerAudio.paused,queue:playerQueue.slice(),repeat:playerRepeat}));
  assert.equal(after.url,before.url);assert.equal(after.request,before.request);assert.ok(after.time>=before.time);assert.equal(after.paused,false);
  assert.deepEqual(after.queue,['test.wma','next.wma','third.wma']);assert.equal(after.repeat,'all');
  // Other shared dialogs never show a stale append option.
  await page.evaluate(()=>{void galleryCollectionDialog({title:'Ordinary confirmation'})});
  assert.equal(await append.isVisible(),false);await page.locator('#collectionDialogX').click();
  // A corrupt WMA must not create an audio source.
  const failed=await page.evaluate(async()=>{
    try{await decodeWmaFile(new File(['bad'],'bad.wma'),playerRequest);return false}catch{return true}
  });
  assert.equal(failed,true);
  await page.evaluate(()=>stopMusic());
  assert.equal(await page.evaluate(()=>playerURL),null);
  assert.deepEqual(network,[]);assert.deepEqual(errors,[]);
  console.log('PASS: offline WMA playback, seek, append dialog, corrupt-file error and source cleanup');
}finally{await browser?.close();await rm(temp,{recursive:true,force:true})}
