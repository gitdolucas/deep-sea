// 120 BPM. The same edit points trigger the picture, percussion and game samples.
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {beats, duration} from '../remotion/edit.js';

const rate = 48000;
const frames = rate*duration;
const left = new Float32Array(frames), right = new Float32Array(frames);
const {sin, exp, PI} = Math;
const hz = midi => 2*PI*440*2**((midi-69)/12);
let seed = 1199;
const noise = () => ((seed = (Math.imul(seed, 1664525)+1013904223)>>>0)/2147483648)-1;

function mix(time, length, level, pan, sample) {
  const start = Math.round(time*rate);
  const n = Math.round(length*rate);
  const l = level*Math.sqrt(1-pan), r = level*Math.sqrt(1+pan);
  for(let i=Math.max(0,-start);i<n && i+start<frames;i++) {
    const v = sample(i/rate,i) * Math.min(1,i/32,(n-i)/200);
    left[i+start] += v*l;
    right[i+start] += v*r;
  }
}
function boom(time, level, tail=.5) {
  mix(time,tail,level,0,t => {
    const body = sin(2*PI*(49*t+3.5*(1-exp(-40*t))));
    return (body+.24*body**3)*exp(-5*t/tail)+.22*noise()*exp(-110*t);
  });
}
function swell(time, length, level, pan) {
  let low=0, high=0;
  mix(time-length,length+.28,level,pan,t => {
    const env = t<length ? (t/length)**2 : exp(-14*(t-length));
    low += (.04+env*.34)*(noise()-low);
    high += .03*(low-high);
    return (low-high)*env;
  });
}
function bell(time,midi,level,pan) {
  const w = hz(midi);
  mix(time,1.32,level,pan,t => (sin(w*t)+.39*sin(2.012*w*t)*exp(-7*t)+.19*sin(3.92*w*t)*exp(-14*t))*exp(-4.1*t));
}
function sample(time,name,gain,pan) {
  const data = readFileSync('assets/audios/combat/'+name+'-01.wav');
  const offset = data.indexOf('data')+8;
  if (offset < 8 || data.readUInt16LE(22)!==1 || data.readUInt16LE(34)!==24 || data.readUInt32LE(24)!==rate)
    throw Error('Expected mono 48 kHz 24-bit PCM: '+name);
  const count = data.readUInt32LE(offset-4)/3;
  const pcm = Array.from({length:count},(_,i)=>data.readIntLE(offset+3*i,3)/8388608);
  const peak = pcm.reduce((a,b)=>Math.max(a,Math.abs(b)),.01);
  mix(time,count/rate,gain/peak,pan,(_,i)=>pcm[i]);
}

// D minor. Leave air around the freeze, then double the pulse for the last tide.
const changes = [[38,41,45],[34,38,41],[29,36,41],[36,40,43]];
for(let bar=0;bar<=43;bar++) {
  const time=bar*2;
  const [root,third,fifth] = changes[bar===43 ? 0 : bar%4];
  const heavy=time>=48, finale=time>=68;
  const quiet=time===30 || time===32 || time===86;
  for (const [i,note] of [root,third,fifth].entries()) {
    const w=hz(note+12);
    const length=time===86?3.85:2.38;
    mix(time,length,quiet?.045:.065,(i-1)*.48,t=>{
      const fade=Math.min(1,t*9,(length-t)*3);
      return fade*(sin(w*t)+.52*sin(w*1.007*t)+.25*sin(w*2.003*t));
    });
  }
  if (quiet) continue;
  for(let i=0;i<8;i++) {
    const at=time+i/4;
    if (i===0 || i===3 || i===6 || (heavy && i===4) || (finale && i===7)) boom(at,i===0?.39:.28);
    if (i===4 || (heavy && (i===2 || i===6))) {
      mix(at,.28,.205,.06,t=>(noise()+sin(hz(54)*t)*exp(-19*t))*exp(-18*t));
    }
    if (i%2 || heavy) mix(at,.105,i%2?.075:.038,(i%3-1)*.38,t=>noise()*exp(-49*t));
    const w=hz(root+(i===3 || i===7?12:0));
    mix(at,.244,.17,0,t=>{
      const damp=exp(-8*t);
      return (1-exp(-120*t))*damp*Math.tanh(1.5*(sin(w*t)+.48*sin(2*w*t)+.28*sin(3*w*t)));
    });
    if (i===1 || i===5 || i===6 || (finale && i%2)) {
      const note = [root, fifth, third, root+12, fifth, third, root, fifth][i]+24;
      bell(at,note,.074,i%2?-.48:.48);
      bell(at+.375,note,.022,i%2?.65:-.65);
    }
    if(finale) {
      const tone = hz([root,third,fifth,third][i%4]+12);
      mix(at+.125,.123,.077,-.28,t=>sin(tone*t+.72*sin(tone*2*t))*sin(PI*t/.123));
    }
  }
}
const sounds = {
  laser:'tideheart-laser-fire', chain:'arc-spine-chain', gong:'vibration-zone-pulse',
  break:'armor-break', burst:'bubble-shotgun-fire', pop:'bubble-shotgun-impact',
  step:'armor-hit', fire:'current-cannon-fire', impact:'current-cannon-impact',
};
let start = 0;
for (const beat of beats) {
  const big = ['hard','nightmare','final','logo'].includes(beat.id);
  if (start) swell(start+beat.titleAt,big?1.25:.38,big?.44:.27,-.15);
  for (const [i,[at,kind]] of beat.hits.entries()) {
    const time=start+at, pan=(i%2?.26:-.26);
    if (sounds[kind]) sample(time,sounds[kind],.53,pan);
    if (kind==='burst') for(let j=0;j<3;j++) sample(time+.11+j*.084,sounds.pop,.22,-pan);
    if (kind==='chain') sample(time+.086,'arc-spine-fire',.32,-pan);
    if (kind==='rush') swell(time,.42,.44,pan);
    if (kind==='step' || kind==='impact' || kind==='break') boom(time,.48,.74);
    if (kind==='slam' || kind==='gong') {
      boom(time,.68,1.24);
      swell(time+.015,.29,.49,pan);
      const w = hz(kind==='gong'?43:38);
      mix(time,1.7,.24,-pan,t=>(sin(w*t)+.41*sin(w*1.49*t)+.3*sin(2.08*w*t))*exp(-2.9*t));
    }
    if (['ice','boost','heal'].includes(kind)) {
      swell(time,.3,.47,pan);
      const notes=kind==='ice'?[93,89,86,81]:[62,69,74,77,81];
      notes.forEach((note,j)=>bell(time+j*.087,note,.17,(j-2)*.26));
    }
  }
  start+=beat.seconds;
}

// Cross delay, soft limit and fade the final chord before quantizing to stereo PCM.
const wav=Buffer.alloc(44+frames*4);
wav.write('RIFF',0);
wav.writeUInt32LE(wav.length-8,4);
wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);
wav.writeUInt16LE(1,20);
wav.writeUInt16LE(2,22);
wav.writeUInt32LE(rate,24);
wav.writeUInt32LE(rate*4,28);
wav.writeUInt16LE(4,32);
wav.writeUInt16LE(16,34);
wav.write('data',36);
wav.writeUInt32LE(frames*4,40);
let sum=0, peak=0;
for (let i=0;i<frames;i++) {
  const gain=.9*Math.min(1,(frames-i)/rate);
  const l=gain*Math.tanh(1.6*(left[i]+.14*(right[i-12960]??0)));
  const r=gain*Math.tanh(1.6*(right[i]+.14*(left[i-18000]??0)));
  peak=Math.max(peak,Math.abs(l),Math.abs(r));
  sum+=l*l+r*r;
  wav.writeInt16LE(Math.round(32767*l),44+4*i);
  wav.writeInt16LE(Math.round(32767*r),46+4*i);
}
mkdirSync('remotion/media',{recursive:true});
writeFileSync('remotion/media/score.wav',wav);
console.log({duration,peakDb:20*Math.log10(peak),rmsDb:10*Math.log10(sum/(frames*2))});
