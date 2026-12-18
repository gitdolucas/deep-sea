import React from 'react';
import {AbsoluteFill, Audio, OffthreadVideo, Sequence, staticFile, useCurrentFrame} from 'remotion';
import {beats, fps} from './edit.js';

type Language = 'pt' | 'en';
type Beat = (typeof beats)[number];
const teal = '#55ffe2', gold = '#ffca5e', red = '#ff795f', ice = '#7cdeff';
const labels: Record<string, [string, string, string]> = {
  ambush: ['Deep Abyss TD', 'Deep Abyss TD', gold],
  spark: ['Tutorial', 'Tutorial', teal],
  chain: ['Normal  01   /   Arc Spine', 'Normal  01   /   Arc Spine', ice],
  burst: ['Metralhadora de Bolhas', 'Bubble Machine Gun', teal],
  pursuit: ['Normal  07   /   Stoneclaw', 'Normal  07   /   Stoneclaw', gold],
  quake: ['Zona de Vibração', 'Vibration Zone', gold],
  nautilus: ['Nautilus de Pressão', 'Pressure Nautilus', teal],
  freeze: ['Feitiço   /   3 segundos', 'Spell   /   3 seconds', ice],
  terrace: ['Normal  10   /   Terraço Submerso', 'Normal  10   /   Drowned Terrace', teal],
  shatter: ['Feitiço   /   Normal 15', 'Spell   /   Normal 15', red],
  boost: ['Feitiço   /   +1 nível', 'Spell   /   +1 level', teal],
  colossus: ['Normal  15   /   Onda 08', 'Normal  15   /   Wave 08', gold],
  hard: ['Três frentes', 'Three fronts', gold],
  repair: ['Feitiço   /   +5 de vida', 'Spell   /   +5 HP', teal],
  eels: ['Difícil  15   /   Razoreel', 'Hard  15   /   Razoreel', gold],
  stun: ['Zona de Vibração   /   Nível 3', 'Vibration Zone   /   Level 3', gold],
  crossfire: ['Laser Tideheart', 'Tideheart Laser', ice],
  nightmare: ['17   /   Última Maré', '17   /   Last Tide', red],
  siege: ['Ataque por todos os lados', 'Surrounded', red],
  last: ['Defenda Poseidon', 'Defend Poseidon', gold],
  final: ['15   /   15', '15   /   15', red],
  logo: ['Tower Defense', 'Tower Defense', teal],
};

const clamp = (v: number) => Math.max(0, Math.min(1,v));
const smooth = (v: number) => clamp(v)**2 * (3-2*clamp(v));
const impulse: Record<string, number> = {
  gong: 1, slam: .67, step: .48, fire: .34, impact: .55, ice: .38, break: .56,
  chain: .2, burst: .31, pop: .14, laser: .18, rush: .08, boost: .21, heal: .12,
};

function Scene({beat, language}: {beat: Beat; language: Language}) {
  const frame = useCurrentFrame();
  const t = frame/fps;
  const logo = beat.id === 'logo';
  const chapter = ['nightmare','hard'].includes(beat.id);
  const [pt,en,color] = labels[beat.id];
  const label = language === 'pt' ? pt : en;
  const title = logo ? 'DEEP ABYSS TD' : beat[language];
  const split = title.lastIndexOf(' ');
  const size = logo ? 208 : chapter ? 240 : Math.min(171, 2960 / title.length);
  const elapsed = t - beat.titleAt;
  const hold = chapter ? 1.46 : 1.26;
  const enter = smooth(elapsed / .14);
  const leave = logo ? 0 : smooth((elapsed - hold + .23)/.23);
  const opacity = enter * (1-leave);
  const blur = smooth((elapsed+.08)/.25) * (1-leave);
  const zoom = 1 + .39*(1-enter) - .07*leave + Math.min(elapsed,4)*.042;
  let shake = 0, flash = 0, punch = 0;
  for (const [at, kind] of beat.hits) {
    const age = t - at;
    if (age < 0) continue;
    const strength = impulse[kind] ?? .1;
    shake += strength * Math.exp(-age * (kind === 'gong' ? 3.7 : 8));
    punch += strength * Math.exp(-age * 5);
    flash += strength * Math.exp(-age * 20);
  }
  const dx = 28 * shake * Math.sin(frame*2.37+1);
  const dy = 23 * shake * Math.cos(frame*2.83);
  const tilt = 1.06 * shake * Math.sin(frame*1.94);
  const scale = 1.047 + .032*t/beat.seconds + .09*punch + .034*blur;
  const line = (reverse:boolean):React.CSSProperties => ({
    width: 168*enter, height: 3, background: 'linear-gradient(90deg,transparent,'+color+')',
    position:'relative', transform: reverse ? 'rotate(180deg)' : undefined,
  });
  const diamond:React.CSSProperties = {position:'absolute', right:0, top:-5, height:13, width:13,
    transform:'rotate(45deg)', background:color, boxShadow:'0 0 16px '+color};
  return <AbsoluteFill style={{overflow:'hidden', background:'#020e16'}}>
    <AbsoluteFill style={{transform:`translate(${dx}px,${dy}px) rotate(${tilt}deg) scale(${scale})`,
      filter:`saturate(1.24) contrast(1.085) brightness(1.12) blur(${blur*(logo?15:10)}px)`}}>
      <OffthreadVideo muted src={staticFile(beat.id+'.mp4')} style={{width:'100%',height:'100%'}} />
    </AbsoluteFill>
    <AbsoluteFill style={{background:'radial-gradient(ellipse at center,transparent 38%,rgba(0,15,30,.44) 109%)'}} />
    <AbsoluteFill style={{background:color, opacity:flash*.24}} />
    <AbsoluteFill style={{background:'radial-gradient(ellipse at 50% 44%,#06304a99,#000e1bef)', opacity:blur}} />
    {opacity > 0 && <AbsoluteFill style={{justifyContent:'center', alignItems:'center', opacity, color:'#fff',
      textTransform:'uppercase', textAlign:'center', transform:`translateY(${(1-enter)*32-leave*22}px)`}}>
      <div style={{display:'flex', alignItems:'center', gap:34, color, letterSpacing:8,
        font:'900 36px Arial, sans-serif', whiteSpace:'pre', textShadow:'0 3px 6px #00101e'}}>
        <div style={line(false)}><span style={diamond}/></div>
        {label}
        <div style={line(true)}><span style={diamond}/></div>
      </div>
      <div style={{fontFamily:'Impact, "Arial Black", sans-serif', fontSize:size, lineHeight:1.22,
        letterSpacing:1, whiteSpace:'nowrap', transform:`skewX(-8deg) scale(${zoom})`,
        textShadow:'0 6px 0 #062638, 0 12px 0 #001526, 0 18px 28px #000a', marginTop:10}}>
        {title.slice(0,split+1)}<span style={{color}}>{title.slice(split+1)}</span>
      </div>
      {logo && <div style={{font:'900 46px Arial, sans-serif', letterSpacing:9, marginTop:64,
        opacity:smooth((t-1.26)/.34), transform:`translateY(${24*(1-smooth((t-1.26)/.34))}px)`}}>
        {beat[language]}
      </div>}
    </AbsoluteFill>}
    {logo && <AbsoluteFill style={{background:'#000', opacity:smooth((t-3.63)/.35)}}/>}
  </AbsoluteFill>;
}

export function Showcase({language}: {language: Language}) {
  let offset = 0;
  return <AbsoluteFill>
    <Audio src={staticFile('score.wav')} />
    {beats.map(beat => {
      const start = offset;
      offset += beat.seconds*fps;
      return <Sequence key={beat.id} name={beat.id} from={start} durationInFrames={beat.seconds*fps}>
        <Scene beat={beat} language={language} />
      </Sequence>;
    })}
  </AbsoluteFill>;
}
