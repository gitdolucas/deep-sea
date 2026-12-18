// Each beat introduces one idea. A beat can contain several uninterrupted camera takes.
// Focus = [grid X, grid Z, world Y]. Orbit = [yaw in degrees, height, horizontal distance].
export const fps = 30;
const shot = (map, wave, start, focus, from, to, options = {}) =>
  ({map, wave, start, focus, from, to, ...options});
const beat = (id, seconds, pt, en, takes, hits = [], titleAt = .1) =>
  ({id, seconds, pt, en, takes, hits, titleAt});
const arc = 'arc_spine', laser = 'tideheart_laser', gong = 'vibration_zone';
const cannon = [['current_cannon', 3, 6, 1], ['current_cannon', 3, 6, 2]];
const echo = [[gong, 7, 5, 1], [gong, 7, 5, 2]];
const shock = [[gong, 9, 3, 1], [gong, 9, 3, 2], [gong, 9, 3, 3], [arc, 10, 3, 1]];
export const beats = [
  beat('ambush', 4, 'SEGURE A MARÉ', 'HOLD BACK THE TIDE', [
    shot('x17',15,15.7,[17,10.6,.55],[37,3,5],[-10,4,6],{length:1.4}),
    shot('n10',1,6.92,[3.5,5,.65],[-75,1.7,3],[-23,2.4,3.6],{build:cannon,length:1.1}),
    shot('h15',11,19,[10,10,.6],[32,8,10],[-12,12,10]),
  ], [[0,'slam'],[.5,'burst'],[1.67,'impact'],[2.5,'slam']], .9),
  beat('spark', 4, 'SUA PRIMEIRA TORRE', 'YOUR FIRST TOWER', [
    shot('t01',1,2.9,[5.7,2.6,.38],[-37,5,4.5],[23,1.9,3.2],{build:[[arc,6,3,1]]}),
  ], [[1.267,'chain'],[2.567,'chain'],[3.867,'chain']]),
  beat('chain', 4, 'RAIOS EM CADEIA', 'CHAIN LIGHTNING', [
    shot('n01',2,5.1,[5,4.6,.4],[30,3.6,5],[-42,2.8,3.5]),
  ], [[1.067,'chain'],[2.367,'chain'],[3.667,'chain']]),
  beat('burst', 4, 'RAJADAS DE BOLHAS', 'BUBBLE BARRAGE', [
    shot('n01',3,7.9,[5.4,4.9,.42],[155,2.2,3.6],[85,1.2,2.6]),
  ], [[.15,'burst'],[2.04,'burst'],[3.3,'pop']]),
  beat('pursuit', 4, 'NA COLA DO ENXAME', 'CHASE THE SWARM', [
    shot('n07',1,3.9,[9,3,.3],[-115,1.25,2.5],[-46,2,3.3],{follow:'stoneclaw',build:echo}),
  ], [[1.55,'rush']]),
  beat('quake', 5, 'FAÇA O CHÃO TREMER', 'SHAKE THE SEABED', [
    shot('n07',1,8.1,[6.9,4.65,-.65],[53,3.1,3.7],[8,2,2.7],{build:echo,speed:.8,length:2.5}),
    shot('n07',1,10.1,[6.7,4.6,-.54],[12,5,.9],[-80,7.4,1.8],{build:echo,speed:.8}),
  ], [[1.767,'gong'],[2.667,'gong']]),
  beat('nautilus', 4, 'SUSPENDA A HORDA', 'LIFT THE HORDE', [
    shot('n10',1,5.63,[3.5,5,.55],[225,2.5,4],[285,1.6,3.4],{build:cannon}),
  ], [[1.05,'fire'],[1.57,'impact'],[3.72,'fire']]),
  beat('freeze', 4, 'CONGELE A ONDA', 'FREEZE THE WAVE', [
    shot('n10',1,4.25,[3.8,5.1,.34],[-42,4.9,3.6],[-110,1.7,3.6],{build:[[laser,9,6,1]],cast:[1.5,'freeze',4,5]}),
  ], [[1.5,'ice']]),
  beat('terrace', 4, 'DOMINE AS ALTURAS', 'TAKE THE HIGH GROUND', [
    shot('n10',5,9.8,[9,4,1.7],[105,3,6],[31,6.8,6.2],{end:[9,7,1.25]}),
  ], [[.4,'rush'],[1.55,'laser'],[3,'chain']]),
  beat('shatter', 4, 'QUEBRE A ARMADURA', 'SHATTER THEIR ARMOR', [
    shot('n15',1,4.9,[10.1,4,1.39],[124,3.7,3.6],[190,2.5,2.95],{end:[8.7,4.5,1.4],build:[[laser,5,10,1]],cast:[1.5,'armorBreak',10,4]}),
  ], [[1.5,'break']]),
  beat('boost', 4, 'MELHORE TRÊS TORRES', 'BOOST THREE TOWERS', [
    shot('n15',1,3.5,[10,4,1.52],[145,5,4],[202,4.8,3],{build:[[arc,10,3,1],[gong,10,5,1],[arc,9,3,1]],cast:[1.4,'defenseBoost',10,4]}),
  ], [[1.4,'boost'],[2.4,'chain'],[3.433,'chain']]),
  beat('colossus', 4, 'O COLOSSO DESPERTA', 'THE COLOSSUS RISES', [
    shot('n15',8,8.2,[21.4,5,.7],[-33,1.25,3.35],[60,1.8,3.6],{follow:'abyssal_colossus'}),
  ], [[.08,'slam'],[2.2,'step'],[3.15,'step']]),
  beat('hard', 4, 'DIFÍCIL', 'HARD', [
    shot('h01',7,12,[10,9,.45],[25,13,11],[-20,6,7]),
  ], [[.06,'slam'],[1.65,'laser'],[2.4,'laser']]),
  beat('repair', 4, 'SALVE A CIDADELA', 'SAVE THE CITADEL', [
    shot('h01',1,13.45,[10,12,.85],[-44,3.3,4.5],[35,2.2,4],{build:[[laser,19,8,1]],cast:[1.5,'citadelRepair']}),
  ], [[.32,'step'],[1.5,'heal']]),
  beat('eels', 4, 'NÃO DEIXE ESCAPAR', 'CUT THEM OFF', [
    shot('h15',1,4,[8,1,.3],[4,1,2.4],[110,1.45,2.6],{build:[[laser,12,10,1]],follow:'razoreel'}),
  ], [[1.2,'rush'],[2.8,'rush']]),
  beat('stun', 4, 'ATORDOE O ENXAME', 'STUN THE SWARM', [
    shot('h15',1,10.1,[9,3.6,.55],[42,2.7,4.1],[-54,1.9,3.7],{build:shock,speed:.9}),
  ], [[1.567,'gong'],[2.367,'gong'],[2.567,'chain']]),
  beat('crossfire', 4, 'FOGO CRUZADO', 'CROSSFIRE', [
    shot('h15',11,16.8,[7,8,.5],[-55,6.5,4],[-15,7,4.8],{follow:'abyssal_colossus'}),
  ], [[1.48,'laser'],[2.38,'step'],[3.3,'laser']]),
  beat('nightmare', 4, 'PESADELO', 'NIGHTMARE', [
    shot('x17',15,12.2,[13,12,.4],[15,21,15],[52,13,10]),
  ], [[0,'slam'],[1.5,'rush'],[2.44,'burst']]),
  beat('siege', 4, 'NOVE ENTRADAS', 'NINE ENTRANCES', [
    shot('x17',15,13.55,[16,4,.4],[75,3.6,6],[123,5.7,6],{length:2}),
    shot('x17',15,16.4,[5,15,.45],[-42,3.8,5],[8,2.8,4.4]),
  ], [[.02,'step'],[2,'slam'],[3.24,'burst']]),
  beat('last', 4, 'UMA CIDADELA', 'ONE CITADEL', [
    shot('x17',15,18.5,[14,14,.55],[138,4,6],[190,8,7]),
  ], [[0,'burst'],[1.38,'impact'],[2.46,'laser'],[3.65,'burst']]),
  beat('final', 5, 'ATÉ A ÚLTIMA ONDA', 'TO THE LAST WAVE', [
    shot('x17',15,22.7,[16,17,.76],[20,2.4,4],[-28,3.1,4.5],{length:1.9}),
    shot('x17',15,25.5,[14,8,.6],[110,4.2,4.8],[164,3,4],{length:1.5}),
    shot('x17',15,29.5,[8.1,12.7,.45],[-24,2.7,4],[24,3.3,4.3]),
  ], [[.14,'burst'],[1.9,'slam'],[2.3,'burst'],[3.4,'laser'],[4.6,'slam']]),
  beat('logo', 4, 'MERGULHE NO COMBATE', 'DIVE INTO BATTLE', [
    shot('x17',15,19,[13,12,1],[5,3,4],[40,7,9]),
  ], [[0,'slam'],[1.6,'heal']]),
];
export const duration = beats.reduce((total, beat) => total + beat.seconds, 0);
if (duration !== 90) throw Error('Expected a 90-second cut');
