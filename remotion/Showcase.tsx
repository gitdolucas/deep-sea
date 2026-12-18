import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import tutorial from '../public/showcase-footage/tutorial.json';
import normal01 from '../public/showcase-footage/normal-01.json';
import normal15 from '../public/showcase-footage/normal-15.json';
import hard15 from '../public/showcase-footage/hard-15.json';
import nightmare17 from '../public/showcase-footage/nightmare-17.json';

type Language = 'pt' | 'en';
const scenes = [
  {file:'tutorial',meta:tutorial, chapter:'TUTORIAL', map:'FIRST SPARK', pt:'Aprenda a defender a Cidadela.', en:'Learn to defend the Citadel.'},
  {file:'normal-01',meta:normal01, chapter:'NORMAL 01', map:'LANTERN BEND', pt:'Posicione suas defesas. Prepare a primeira onda.', en:'Place your defenses. Prepare for the first wave.'},
  {file:'normal-15',meta:normal15, chapter:'NORMAL 15', map:'TRENCH THRESHOLD', pt:'Cubra rotas em diferentes alturas.', en:'Cover routes across different heights.'},
  {file:'hard-15',meta:hard15, chapter:'HARD 15', map:'ABYSSAL LOCK', pt:'Divida suas defesas entre múltiplas entradas.', en:'Spread your defenses across multiple entrances.'},
  {file:'nightmare-17',meta:nightmare17, chapter:'NIGHTMARE 17', map:'LAST TIDE', pt:'Encare o cerco nas profundezas.', en:'Face the siege in the depths.'},
];
const FPS=30;
function Scene({scene, language}:{scene:typeof scenes[number], language:Language}) {
  const frame=useCurrentFrame();
  const opacity=interpolate(frame,[0,15,515,539],[0,1,1,0],{extrapolateLeft:'clamp',extrapolateRight:'clamp'});
  return <AbsoluteFill style={{backgroundColor:'#061a20',opacity}}>
    <OffthreadVideo src={staticFile(`showcase-footage/${scene.file}.webm`)} startFrom={Math.floor(scene.meta.startSec*FPS)} muted style={{width:'100%',height:'100%',objectFit:'cover'}} />
    <AbsoluteFill style={{background:'linear-gradient(180deg,transparent 45%,rgba(0,12,20,.3) 75%,#001019 100%)'}} />
    <div style={{position:'absolute',top:85,right:48,textAlign:'right',fontFamily:'Arial, sans-serif',color:'#bdfcf2',fontWeight:800,letterSpacing:4,fontSize:19}}>{scene.chapter} <span style={{color:'#fff',opacity:.8}}> / {scene.map}</span></div>
    <div style={{position:'absolute',left:55,bottom:70,maxWidth:'82%',color:'#fff',fontFamily:'Arial, sans-serif',fontWeight:800,fontSize:43,textShadow:'0 3px 12px #001'}}>{scene[language]}</div>
    {scene.file==='nightmare-17' && frame>385 ? <div style={{position:'absolute',right:55,bottom:30,color:'#9af5e7',fontFamily:'Arial, sans-serif',fontWeight:900,fontSize:26,letterSpacing:4}}>DEEP ABYSS</div> : null}
  </AbsoluteFill>;
}
export const Showcase: React.FC<{language:Language}> = ({language}) => {
 const frame=useCurrentFrame();
 return <AbsoluteFill style={{backgroundColor:'#061a20'}}>
  {scenes.map((scene,i)=><Sequence key={scene.file} from={i*18*FPS} durationInFrames={18*FPS}><Scene scene={scene} language={language}/></Sequence>)}
  <Audio src={staticFile('assets/audios/background-music.mp3')} volume={interpolate(frame,[0,45,2640,2699],[0,.22,.22,0],{extrapolateLeft:'clamp',extrapolateRight:'clamp'})} />
 </AbsoluteFill>;
};
