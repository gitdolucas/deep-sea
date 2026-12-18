/**
 * Deterministic, dependency-free tactical GIF capture from actual GameSession state.
 * Run: npm run capture:bubble-burst
 * For the game's 3D art, use scripts/capture-bubble-burst.mjs instead.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GameSession } from "../src/game/game-session.js";
import { attackRangeTiles } from "../src/game/combat-balance.js";
import type { BubbleAttackMode } from "../src/game/bubble-burst.js";
import type { BubbleProjectileState } from "../src/game/bubble-projectiles.js";
import type { EnemyController } from "../src/game/enemy-controller.js";
import type { MapDocument } from "../src/game/map-types.js";
import type { GridPos } from "../src/game/types.js";
import axial from "../data/experiments/bubble-burst-axial.json" with { type: "json" };
import transverse from "../data/experiments/bubble-burst-transverse.json" with { type: "json" };

const W = 1040, H = 444, FPS = 25, STEP = 1 / 100;
const COLORS = [
  "#06111e", "#0c1c2b", "#101f31", "#152b3b", "#1e3443", "#2f4b59",
  "#526e7d", "#8fa8ba", "#d6ebf5", "#f0f9ff", "#19534d", "#21625a",
  "#2b7e70", "#57998a", "#39746b", "#e3a76c", "#9a553d", "#5d302e",
  "#f4cd91", "#3b5964", "#6b471d", "#ffc178", "#ffe9bc", "#15595c",
  "#248c8a", "#53ddd1", "#a4fff3", "#efffff", "#4a97ab", "#2b5367",
  "#f48e75", "#2e839c", "#626c91", "#c6a8f2", "#35485c", "#2f6771",
] as const;

const FONT: Record<string, string> = {
  A:"01110/10001/10001/11111/10001/10001/10001", B:"11110/10001/10001/11110/10001/10001/11110",
  C:"01111/10000/10000/10000/10000/10000/01111", D:"11110/10001/10001/10001/10001/10001/11110",
  E:"11111/10000/10000/11110/10000/10000/11111", F:"11111/10000/10000/11110/10000/10000/10000",
  G:"01111/10000/10000/10111/10001/10001/01111", H:"10001/10001/10001/11111/10001/10001/10001",
  I:"11111/00100/00100/00100/00100/00100/11111", J:"00111/00010/00010/00010/10010/10010/01100",
  K:"10001/10010/10100/11000/10100/10010/10001", L:"10000/10000/10000/10000/10000/10000/11111",
  M:"10001/11011/10101/10101/10001/10001/10001", N:"10001/11001/10101/10011/10001/10001/10001",
  O:"01110/10001/10001/10001/10001/10001/01110", P:"11110/10001/10001/11110/10000/10000/10000",
  Q:"01110/10001/10001/10001/10101/10010/01101", R:"11110/10001/10001/11110/10100/10010/10001",
  S:"01111/10000/10000/01110/00001/00001/11110", T:"11111/00100/00100/00100/00100/00100/00100",
  U:"10001/10001/10001/10001/10001/10001/01110", V:"10001/10001/10001/10001/10001/01010/00100",
  W:"10001/10001/10001/10101/10101/11011/10001", X:"10001/10001/01010/00100/01010/10001/10001",
  Y:"10001/10001/01010/00100/00100/00100/00100", Z:"11111/00001/00010/00100/01000/10000/11111",
  "0":"01110/10001/10011/10101/11001/10001/01110", "1":"00100/01100/00100/00100/00100/00100/01110",
  "2":"01110/10001/00001/00010/00100/01000/11111", "3":"11110/00001/00001/01110/00001/00001/11110",
  "4":"00010/00110/01010/10010/11111/00010/00010", "5":"11111/10000/10000/11110/00001/00001/11110",
  "6":"01110/10000/10000/11110/10001/10001/01110", "7":"11111/00001/00010/00100/01000/01000/01000",
  "8":"01110/10001/10001/01110/10001/10001/01110", "9":"01110/10001/10001/01111/00001/00001/01110",
  "-":"00000/00000/00000/11111/00000/00000/00000", "/":"00001/00010/00010/00100/01000/01000/10000",
  ":":"00000/00100/00100/00000/00100/00100/00000", ".":"00000/00000/00000/00000/00000/00100/00100",
};

class Raster {
  readonly p = new Uint8Array(W * H);
  private clip = [0, 0, W, H];
  setClip(x = 0, y = 0, w = W, h = H) { this.clip = [x, y, x+w, y+h]; }
  rect(x: number, y: number, w: number, h: number, color: number) {
    const x0 = Math.max(this.clip[0]!, Math.round(x)), x1 = Math.min(this.clip[2]!, Math.round(x+w));
    const y0 = Math.max(this.clip[1]!, Math.round(y)), y1 = Math.min(this.clip[3]!, Math.round(y+h));
    if (x1 <= x0 || y1 <= y0) return;
    for(let j=y0;j<y1;j++) this.p.fill(color,j*W+x0,j*W+x1);
  }
  dot(x: number, y: number, r: number, c: number) {
    for (let j=Math.ceil(y-r);j<=Math.floor(y+r);j++) {
      const dx = Math.sqrt(Math.max(0,r*r-(j-y)**2));
      this.rect(Math.ceil(x-dx),j,Math.floor(x+dx)-Math.ceil(x-dx)+1,1,c);
    }
  }
  ring(x: number, y: number, r: number, c: number, width = 1, dashed = false) {
    const n = Math.max(12,Math.ceil(r * 5));
    for(let i=0;i<n;i++) {
      if(dashed && Math.floor(i / 12)%2===1) continue;
      const a=i/n*2*Math.PI;
      this.dot(x+Math.cos(a)*r,y+Math.sin(a)*r,width/2,c);
    }
  }
  line(x: number, y: number, xx: number, yy: number, color: number, width=1, dash=false) {
    const n = Math.max(1, Math.ceil(Math.hypot(xx-x,yy-y)*1.4));
    for(let i=0;i<=n;i++) {
      if(dash && Math.floor(i/8)%2===1) continue;
      this.dot(x+(xx-x)*i/n,y+(yy-y)*i/n,width/2,color);
    }
  }
  text(s: string, x: number, y: number, c: number, scale=2) {
    for(const ch of s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase()) {
      FONT[ch]?.split("/").forEach((row,j)=>[...row].forEach((bit,i)=> {
        if(bit==="1") this.rect(x+i*scale,y+j*scale,scale,scale,c);
      }));
      x+=scale*6;
    }
  }
}

/** Fixed-width GIF LZW with periodic dictionary clears (avoids code-width edge cases). */
function lzw(pixels: Uint8Array): Buffer {
  const bytes: number[] = [];
  const dict = new Map<number,number>();
  let bits=0, acc=0, next=258;
  const emit=(code:number)=>{
    acc |= code << bits; bits+=9;
    while(bits>=8) {bytes.push(acc&255);acc>>>=8;bits-=8;}
  };
  emit(256);
  let prefix=pixels[0]!;
  for(let i=1;i<pixels.length;i++){
    const value=pixels[i]!, key=prefix*256+value;
    const code=dict.get(key);
    if(code!==undefined){prefix=code;continue;}
    emit(prefix);
    if(next<510) dict.set(key,next++);
    else {emit(256);dict.clear();next=258;}
    prefix=value;
  }
  emit(prefix);emit(257);
  if(bits)bytes.push(acc&255);
  return Buffer.from(bytes);
}
function gif(frames: Uint8Array[]): Buffer {
  const header=Buffer.alloc(13);
  header.write("GIF89a");header.writeUInt16LE(W,6);header.writeUInt16LE(H,8);header[10]=0xf7;
  const palette=Buffer.alloc(768);
  COLORS.forEach((hex,i)=>Buffer.from(hex.slice(1),"hex").copy(palette,i*3));
  const parts=[header,palette,Buffer.from([0x21,0xff,0x0b]),Buffer.from("NETSCAPE2.0"),Buffer.from([3,1,0,0,0])];
  for(const frame of frames){
    const ctrl=Buffer.from([0x21,0xf9,4,4,100/FPS,0,0,0]);
    const block=Buffer.alloc(11);block[0]=0x2c;block.writeUInt16LE(W,5);block.writeUInt16LE(H,7);block[10]=8;
    parts.push(ctrl,block);
    const data=lzw(frame);
    for(let i=0;i<data.length;i+=255){const sub=data.subarray(i,i+255);parts.push(Buffer.from([sub.length]),sub);}
    parts.push(Buffer.from([0]));
  }
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

class Trial {
  readonly session: GameSession;
  readonly seen = new WeakSet<BubbleProjectileState>();
  readonly enemies = new Set<EnemyController>();
  readonly rays: {origin:GridPos;dx:number;dz:number;range:number;at:number}[]=[];
  readonly pops: {x:number;z:number;at:number}[]=[];
  t=0;
  lastAim?: GridPos;
  constructor(readonly doc:MapDocument,readonly mode:BubbleAttackMode){
    this.session=new GameSession(doc,undefined,{},mode);
    this.session.delayDefenseFire("bubble",6.25);
  }
  step(){
    this.session.tick(STEP);this.t+=STEP;
    for(const e of this.session.getEnemies().values()) this.enemies.add(e);
    for(const p of this.session.getBubbleProjectiles()){
      if(this.seen.has(p))continue;
      this.seen.add(p);
      this.rays.push({origin:p.origin,dx:p.vgx,dz:p.vgz,range:p.maxTravel,at:this.t});
    }
    for(const p of this.session.consumeBubblePopFx())this.pops.push({x:p.gx,z:p.gz,at:this.t});
    this.session.consumeBubbleColumnFxEvents();
    this.session.consumeKillShellPops();
    this.lastAim=this.session.getBubbleShotgunAim("bubble")??this.lastAim;
    if(this.session.getMatchStats().bubblesFired>0)this.session.delayDefenseFire("bubble",99);
  }
  get impacted(){return [...this.enemies].filter(e=>e.hp<e.maxHp).length;}
}

function panel(r:Raster,trial:Trial,left:number){
  const tower=trial.doc.defenses[0]!, [tx,tz]=tower.position;
  const accent=trial.mode==="spread"?21:25, light=trial.mode==="spread"?22:26, faint=trial.mode==="spread"?20:23;
  const x0=left+12,y0=68,pw=496,ph=342;
  r.rect(left+1,54,518,366,2); r.rect(left+1,54,518,3,accent);
  r.text(trial.mode==="spread"?"ATUAL / LEQUE":"NOVA / RAJADA",x0,68,light,2);
  const shots=trial.session.getMatchStats().bubblesFired;
  r.text(String(shots).padStart(2,"0")+"/"+(trial.mode==="spread"?"05":"10"),left+425,68,light,2);
  const sx=(x:number)=>left+24+(x-4.5)*43;
  const sy=(z:number)=>110+(z-2)*43;
  r.setClip(left+12,94,496,260);
  r.rect(left+12,94,496,260,1);
  // Grid and attack range. The two views share exactly the same scale.
  for(let x=4;x<=16;x++)r.line(sx(x),94,sx(x),354,3);
  for(let z=1;z<=8;z++)r.line(left+12,sy(z),left+508,sy(z),3);
  const path=trial.doc.paths[0]!.waypoints;
  for(let i=1;i<path.length;i++){
    const a=path[i-1]!,b=path[i]!;
    r.line(sx(a[0]),sy(a[1]),sx(b[0]),sy(b[1]),10,35);
    r.line(sx(a[0]),sy(a[1]),sx(b[0]),sy(b[1]),11,27);
    r.line(sx(a[0]),sy(a[1]),sx(b[0]),sy(b[1]),12,1,true);
  }
  for(let gx=5;gx<=11;gx+=1.2){
    const x=sx(gx),y=sy(4);
    r.line(x-4,y-5,x+3,y,13,1.6);r.line(x-4,y+5,x+3,y,13,1.6);
  }
  r.ring(sx(tx),sy(tz),attackRangeTiles("bubble_shotgun",tower.level)*43,29,1.3,true);
  for(const ray of trial.rays){
    const age=trial.t-ray.at;if(age>1.1)continue;
    const [x,z]=ray.origin;
    r.line(sx(x),sy(z),sx(x+ray.dx*ray.range),sy(z+ray.dz*ray.range),age<.22?accent:faint,age<.12?2:1,true);
  }
  for(const e of trial.session.getEnemies().values()){
    const [gx,gz]=e.getGridPosition(), x=sx(gx),y=sy(gz);
    const heading=e.getPathTangentGrid(), dx=heading.dx,dz=heading.dz;
    const px=-dz,py=dx;
    r.dot(x+1,y+2,13,0);
    // Six crab legs, then armored body and pincers.
    for(const side of [-1,1])for(const offset of [-6,0,6]){
      const a=x+dx*offset+px*side*6,b=y+dz*offset+py*side*6;
      r.line(a,b,a-dx*3+px*side*8,b-dz*3+py*side*8,16,3);
    }
    r.dot(x,y,11,17);r.dot(x,y,9,16);r.dot(x-dx*2,y-dz*2,6,15);
    for(const side of [-1,1]){
      r.dot(x+dx*9+px*side*8,y+dz*9+py*side*8,4,18);
      r.dot(x+dx*6+px*side*3,y+dz*6+py*side*3,1.5,9);
    }
    r.rect(x-13,y-21,26,4,0);r.rect(x-13,y-21,26*e.hp/e.maxHp,3,e.hp<e.maxHp?30:13);
  }
  for(const p of trial.session.getBubbleProjectiles()){
    const x=sx(p.gx),y=sy(p.gz);
    r.line(x,y,x-p.vgx*12,y-p.vgz*12,24,2);
    r.dot(x,y,5.5,23);r.ring(x,y,5.5,25,2);r.dot(x-1.5,y-1.5,2,27);
  }
  for(const p of trial.pops){
    const age=trial.t-p.at;if(age>.26)continue;
    r.ring(sx(p.x),sy(p.z),7+age*47,age<.12?27:24,2);
  }
  const bx=sx(tx),by=sy(tz);
  r.dot(bx+1,by+3,22,0);r.dot(bx,by,21,5);r.ring(bx,by,21,6,2);r.dot(bx,by,15,2);
  const aim=trial.lastAim??[tx-1,tz] as GridPos;
  const a=Math.atan2(aim[1]-tz,aim[0]-tx),dx=Math.cos(a),dy=Math.sin(a);
  const hot=trial.rays.some(ray=>trial.t-ray.at<.09);
  r.line(bx,by,bx+dx*29,by+dy*29,0,14);
  r.line(bx,by,bx+dx*29,by+dy*29,hot?accent:31,10);
  r.line(bx+dx*17,by+dy*17,bx+dx*29,by+dy*29,hot?light:28,6);
  r.dot(bx,by,10,5);r.ring(bx,by,9,accent,2);r.dot(bx,by,4,light);
  if(hot){r.ring(bx+dx*31,by+dy*31,7,light,2);}
  r.setClip();
  r.rect(x0,366,pw,1,5);
  r.text("ALVOS ATINGIDOS: "+trial.impacted,x0,380,8,2);
  // Ten or five launch indicators, filled only when actually emitted.
  const total=trial.mode==="spread"?5:10;
  for(let i=0;i<total;i++)r.rect(left+346+i*15,380,10,12,i<shots?accent:4);
}
const dir="output/bubble-burst";mkdirSync(dir,{recursive:true});
for(const [name,map] of [["fila-indiana",axial],["transversal",transverse]] as const){
  const doc=map as unknown as MapDocument;
  const trials=[new Trial(doc,"spread"),new Trial(doc,"sweep")];
  for(let i=0;i<585;i++)for(const t of trials)t.step();
  const frames:Uint8Array[]=[];
  for(let frame=0;frame<66;frame++){
    for(let j=0;j<4;j++)for(const t of trials)t.step();
    const r=new Raster();
    r.text(name==="fila-indiana"?"FILA INDIANA / CANHAO ALINHADO":"TRANSVERSAL / CANHAO LATERAL",14,12,9,3);
    r.text("L2",980,15,7,2);
    panel(r,trials[0]!,0);panel(r,trials[1]!,520);
    r.text("TRACEJADO: DIRECAO DO DISPARO",14,427,7,1);
    r.text("SIMULACAO REAL / 1 CICLO DE ATAQUE",790,427,7,1);
    frames.push(r.p);
  }
  const file=join(dir,name+".gif");
  writeFileSync(file,gif(frames));
  console.log(file, trials.map(t=>({mode:t.mode,shots:t.session.getMatchStats().bubblesFired,hit:t.impacted})));
}
