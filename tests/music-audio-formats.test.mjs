import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../__music/index.html',import.meta.url),'utf8');
test('every indexed audio extension has a format filter and vice versa',()=>{
  const ext=html.match(/const AUDIO_EXT = [^\n]+/)[0];
  const matches=new Function(ext+'\nreturn path=>AUDIO_EXT.test(path);')();
  const select=html.match(/<select id="kind"[^>]*>(.*?)<\/select>/s)[1];
  const options=[...select.matchAll(/<option value="([^"]+)">/g)].map(x=>x[1]);
  const expected=['mp3','flac','wav','ogg','m4a','aac','opus','aiff','aif','alac','wma','aifc','oga','m4b','mp2','ape','wv','mpc','tta','au','caf','ac3','eac3','dts','amr','mka','asf','dsf','dff'];
  assert.deepEqual(options.slice().sort(),expected.slice().sort());
  for(const ext of options){assert.ok(matches('Artist/Track.'+ext));assert.ok(matches('TRACK.'+ext.toUpperCase()))}
  for(const ext of ['mp4','mkv','jpg','txt','exe','js'])assert.equal(matches('track.'+ext),false);
});
