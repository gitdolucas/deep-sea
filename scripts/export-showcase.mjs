import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, renameSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {beats, duration, fps} from '../remotion/edit.js';

const bin = resolve('node_modules/@remotion/compositor-'+process.platform+'-'+process.arch);
const env = process.platform === 'darwin' ? {...process.env, DYLD_LIBRARY_PATH:bin} : process.env;
function run(name,args) {
  const local = join(bin,name);
  const path = process.env[name.toUpperCase()+'_BIN'] ?? (existsSync(local) ? local : name);
  return execFileSync(path,['-v','error',...args],{env,encoding:'utf8'});
}
function checkVideo(file, seconds, audio) {
  const {streams} = JSON.parse(run('ffprobe',['-show_streams','-of','json',file]));
  const v = streams.find(s=>s.codec_type==='video');
  assert.equal(v.codec_name,'h264',file);
  assert.equal(v.width,1920,file);
  assert.equal(v.height,1080,file);
  assert.equal(v.r_frame_rate,fps+'/1',file);
  assert.equal(Number(v.nb_frames),seconds*fps,file);
  assert.equal(Number(v.duration),seconds,file);
  if (audio) {
    const a = streams.find(s=>s.codec_type==='audio');
    assert.equal(a?.codec_name,'aac',file);
    assert.equal(a.channels,2,file);
    assert.ok(Math.abs(a.duration-seconds)<.05,file);
  }
}
const maps = new Set();
let count=0,peak=0;
assert.equal(new Set(beats.map(b=>b.id)).size, beats.length);
for (const beat of beats) {
  assert.ok(beat.seconds>=3 && beat.seconds<=5);
  const prefix='remotion/media/'+beat.id;
  checkVideo(prefix+'.mp4',beat.seconds,false);
  const audit=JSON.parse(readFileSync(prefix+'.json','utf8'));
  assert.equal(audit.length,beat.takes.length);
  assert.equal(audit.reduce((sum,item)=>sum+item.frames,0),beat.seconds*fps);
  for (const [i,item] of audit.entries()) {
    const take=beat.takes[i];
    assert.equal(take.wave,item.wave);
    assert.equal(take.follow,item.subject);
    if(take.cast) assert.ok(item.castCount>0,beat.id);
    if(beat.id==='quake' || beat.id==='stun') assert.ok(item.maxStuns>0,beat.id);
    // Measure the actual field after the take, including any active upgrade spell.
    const towers = item.towers;
    assert.ok(towers?.length,beat.id+' needs a fresh capture');
    const lasers = towers.filter(t=>t.type==='tideheart_laser');
    assert.ok(lasers.length*10 <= towers.length*3,beat.id+' exceeds 30% Tideheart');
    assert.ok(lasers.every(t=>t.level===3),beat.id+' has an underleveled laser');
    if (take.map!=='t01') assert.ok(towers.every(t=>t.level>=2),beat.id+' has a level-one tower');
    if (take.formation==='crossfire' || take.formation==='siege') {
      assert.equal(lasers.length,3,beat.id);
      assert.equal(towers.length,10,beat.id);
      assert.equal(new Set(towers.map(t=>t.type)).size,5,beat.id);
      assert.ok(towers.every(t=>t.level===3),beat.id);
    }
    maps.add(item.map);
    count++;
    peak=Math.max(peak,item.peak);
  }
}
console.log({beats:beats.length,takes:count,maps:maps.size,peak,seconds:duration});
if (!process.argv.includes('--sources')) {
  for (const lang of ['pt','en']) {
    const movie='output/showcase-'+lang+'.mp4';
    checkVideo(movie,duration,true);
    console.log(movie,'OK');
    if (!process.argv.includes('--clips')) continue;
    const dir='output/showcase-clips/'+lang;
    mkdirSync(dir,{recursive:true});
    let start=0;
    for (const [i,beat] of beats.entries()) {
      // Cuts need not be keyframes in the master. Decode each in-point exactly.
      const file=join(dir,String(i+1).padStart(2,'0')+'-'+beat.id+'-'+lang);
      run('ffmpeg',['-y','-ss',String(start),'-i',movie,'-t',String(beat.seconds),
        '-c:v','libx264','-preset','veryfast','-threads','4','-crf','16',
        '-c:a','aac','-b:a','192k','-movflags','+faststart',file+'.part.mp4']);
      checkVideo(file+'.part.mp4',beat.seconds,true);
      renameSync(file+'.part.mp4',file+'.mp4');
      start+=beat.seconds;
    }
    console.log(dir,beats.length,'clips OK');
  }
}
