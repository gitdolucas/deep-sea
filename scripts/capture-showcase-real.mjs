import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve('public/showcase-footage');
await mkdir(output, { recursive: true });
const read = async p => JSON.parse(await readFile(p, 'utf8'));
const normal = await read('tests/fixtures/normal-builds.json');
const hard = await read('tests/fixtures/hard-builds.json');
const nightmare = await read('tests/fixtures/campaign-builds.json');
const tutorialIds = ['tutorial_01_first_spark','tutorial_02_split_current','tutorial_03_bubble_narrows','tutorial_04_resonant_bend','tutorial_05_tideheart_reach','tutorial_06_citadel_crossroads'];
const allProgress = [...tutorialIds, ...Object.keys(normal), ...Object.keys(hard)];
const jobs = [
  {name:'tutorial', url:'/tutorial/', index:0, builds:[['arc_spine',6,3,1]]},
  {name:'normal-01',url:'/play', index:0, builds:normal.normal_01_lantern_bend[0]},
  {name:'normal-15',url:'/play', index:14, builds:normal.normal_15_trench_threshold[0]},
  {name:'hard-15',url:'/play?difficulty=hard', index:14, builds:hard.hard_15_abyssal_lock[0]},
  {name:'nightmare-17',url:'/play?difficulty=nightmare', index:16, builds:nightmare.map_17_last_tide[0]},
];
const browser = await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
for(const job of jobs.filter(job => !process.argv[2] || process.argv[2] === job.name)){
  console.log('Capturing',job.name);
  const context = await browser.newContext({viewport:{width:1280,height:720},recordVideo:{dir:output,size:{width:1280,height:720}}});
  await context.addInitScript(progress => localStorage.setItem('deepSeaClearedMissions',JSON.stringify(progress)),job.name==='tutorial'?[]:allProgress);
  const page=await context.newPage();
  await page.emulateMedia({reducedMotion:'reduce'});
  const errors=[]; page.on('pageerror',e=>errors.push(e.message));
  const t0=Date.now();
  await page.goto('http://127.0.0.1:3018'+job.url);
  await page.locator(`.descent-node[data-index="${job.index}"]`).click({timeout:30000});
  await page.locator('#btnPlay').click();
  await page.locator('#gameHud').waitFor({state:'visible',timeout:75000});
  await page.getByRole("application", {name:"Tactical board"}).waitFor({state:"visible",timeout:30000});
  await page.waitForTimeout(2000);
  let startSec=(Date.now()-t0)/1000;
  const result=[];
  const cards=page.locator('#defenseInventoryGrid .pick:not([disabled])');
  const count=await cards.count();
  for(let i=0;i<Math.min(2,count);i++){
    const card=cards.nth(i);
    const type=await card.getAttribute('data-defense');
    try {
      await card.click({timeout:4000});
      const board=page.getByRole('application',{name:'Tactical board'});
      const before=await page.locator('#statShells').innerText();
      if(job.name==='tutorial' && type==='arc_spine') await page.getByRole('button',{name:'Build Arc Spine on marked tile'}).press('Enter');
      else {
        if(i>0) await board.press('ArrowRight');
        for(let row=0;row<8;row++) {
          let found=false;
          for(let col=0;col<28;col++) {
            if((await page.locator('#placementStatus').innerText()).includes('Valid placement')) {found=true; break;}
            await board.press(row%2===0?'ArrowRight':'ArrowLeft');
          }
          if(found) break;
          await board.press('ArrowDown');
        }
        await board.press('Enter');
      }
      const after=await page.locator('#statShells').innerText();
      result.push({type,before,after,action:'placement via UI'});
      await page.waitForTimeout(500);
      await page.keyboard.press('Escape');
    } catch(e) {result.push({type,error:String(e)});}
  }
  console.log('Actions',JSON.stringify(result));
  if(job.name!=='tutorial') startSec=(Date.now()-t0)/1000;
  await page.locator('#sendWave').click({timeout:5000});
  if(job.name==='tutorial') {
    const lesson=page.getByRole('dialog',{name:'Spell unlocked'});
    try { await lesson.waitFor({state:'visible',timeout:6000}); await lesson.getByRole('button',{name:'Continue'}).click(); if(await page.locator('#btnSpells').getAttribute('aria-expanded')==='true') await page.locator('#btnSpells').click(); } catch {}
  }
  await page.waitForTimeout(24000);
  const endSec=(Date.now()-t0)/1000;
  const video=page.video();
  await context.close();
  const file=await video.path();
  const target=path.join(output,job.name+'.webm');
  await rename(file,target);
  await writeFile(path.join(output,job.name+'.json'),JSON.stringify({name:job.name,source:'Real game session; recorded with automated armory and wave-start UI interaction.',access:'Advanced maps unlocked via test progress.',startSec,endSec,actions:result,errors},null,2));
  console.log('Saved',target,startSec,endSec,errors);
}
await browser.close();
