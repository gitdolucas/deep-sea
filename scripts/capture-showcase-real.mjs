import {chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {mkdir, rename, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {createServer} from 'vite';
import {beats, fps} from '../remotion/edit.js';

const args = process.argv.slice(2);
const samples = args.includes('--samples');
const ids = args.filter(arg => !arg.startsWith('--'));
const selected = beats.filter(b => !ids.length || ids.includes(b.id));
if (!selected.length || ids.some(id => !beats.some(b => b.id === id))) throw Error('Unknown beat');
const width = samples ? 640 : 1920;
const output = resolve(samples ? 'output/contact' : 'remotion/media');
await mkdir(output, {recursive:true});
const maps = {
  t: ['tutorial'], n: ['data/campaign/normal','normal'], h: ['data/campaign/hard','hard'],
  x: ['data/campaign','campaign'],
};
const json = file => JSON.parse(readFileSync(file,'utf8'));
function scenario(take) {
  const [dir,reference] = maps[take.map[0]];
  const file = readdirSync(dir).find(name => name.startsWith((reference ? 'map-' : '')+take.map.slice(1)+'-'));
  const doc = json(join(dir,file));
  const plan = reference ? json('tests/fixtures/'+reference+'-builds.json')[doc.id] : [];
  return {doc,plan};
}
function encode(id) {
  const bin = resolve('node_modules/@remotion/compositor-'+process.platform+'-'+process.arch);
  const local = join(bin,'ffmpeg');
  const proc = spawn(process.env.FFMPEG_BIN ?? (existsSync(local) ? local : 'ffmpeg'), [
    '-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
    '-vf','scale=in_range=full:out_range=tv,format=yuv420p','-c:v','libx264','-preset','veryfast',
    '-crf','17','-g','30','-movflags','+faststart',join(output,id+'.part.mp4'),
  ], {stdio:['pipe','ignore','inherit'],env:{...process.env,...(process.platform === 'darwin' ? {DYLD_LIBRARY_PATH:bin} : {})}});
  const finished = once(proc,'close');
  proc.stdin.on('error', () => {});
  return {
    async push(data) {
      if (proc.stdin.destroyed) throw Error('FFmpeg stopped');
      if (!proc.stdin.write(data)) await Promise.race([once(proc.stdin,'drain'),finished]);
    },
    async finish() {
      proc.stdin.end();
      const [code] = await finished;
      if (code !== 0) throw Error('FFmpeg exited '+code);
      await rename(join(output,id+'.part.mp4'),join(output,id+'.mp4'));
    },
    stop() { if (proc.exitCode === null) proc.kill(); },
  };
}

const server = await createServer({server:{host:'127.0.0.1',port:4328,strictPort:false,watch:null}});
let browser;
try {
  await server.listen();
  await server.watcher.close();
  browser = await chromium.launch({channel:existsSync(chromium.executablePath()) ? undefined : 'chrome',
    args:['--enable-unsafe-swiftshader']});
  for (const beat of selected) {
    const encoder = samples ? null : encode(beat.id);
    const report = [];
    let offset = 0;
    try {
      for (const take of beat.takes) {
        const frames = take.length ? Math.round(take.length*fps) : beat.seconds*fps - offset;
        const page = await browser.newPage({viewport:{width,height:width*9/16}});
        const errors = [];
        page.on('pageerror',e=>errors.push(e.message));
        page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
        await page.goto(server.resolvedUrls.local[0]+'remotion/capture.html');
        await page.evaluate(async config => {
          const {direct} = await import('/remotion/direct.js');
          window.capture = await direct(config);
        },{...scenario(take),take,frames,width});
        const marks = [.08,.44,.8].map(p=>Math.floor(p*frames));
        for(let frame=0;frame<frames;frame++) {
          const jpg = await page.evaluate(render => window.capture.next(render),!samples || marks.includes(frame));
          if (!jpg) continue;
          const data = Buffer.from(jpg,'base64');
          if(samples) await writeFile(join(output,beat.id+'-'+String(offset+frame).padStart(3,'0')+'.jpg'),data);
          else await encoder.push(data);
        }
        report.push(await page.evaluate(()=>window.capture.report()));
        await page.close();
        if(errors.length) throw Error(errors.join('\n'));
        offset += frames;
      }
      if(offset !== beat.seconds*fps) throw Error('Incorrect duration');
      await encoder?.finish();
      console.log(beat.id,JSON.stringify(report.map(({towers,...stats})=>({...stats,levels:towers.map(t=>t.type[0]+t.level).join(' ')}))));
      await writeFile(join(output,beat.id+'.json'),JSON.stringify(report,null,2)+'\n');
    } finally {encoder?.stop()}
  }
} finally {
  await browser?.close();
  await server.close();
}
