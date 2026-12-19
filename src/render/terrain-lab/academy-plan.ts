import first from "../../../tutorial/01-first-spark.json" with { type: "json" };
import narrows from "../../../tutorial/03-bubble-narrows.json" with { type: "json" };
import bend from "../../../tutorial/04-resonant-bend.json" with { type: "json" };
import crossing from "../../../tutorial/06-citadel-crossroads.json" with { type: "json" };
import {
  ENEMY_BASE_MAX_HP,
  ENEMY_GLOBAL_STRENGTH_MULT,
  ENEMY_BASE_SPEED_TILES_PER_SEC,
} from "../../game/enemy-stats.js";
import type { TutorialObjective } from "../../game/tutorial-objectives.js";
import type { MapDocument, WaveGroupDefinition } from "../../game/map-types.js";
import type { GridPos } from "../../game/types.js";
import { HZ } from "./shoal-simulation.js";
import { WATER_HZ } from "./bubble-water.js";
import type { Eel } from "./razor-school.js";
import type { Agent, Route } from "./shoal-paths.js";

export const defenseTypes = {
  arc: "arc_spine",
  gun: "bubble_shotgun",
  press: "vibration_zone",
} as const;
export const names = {
  arc: "Arc Spine",
  gun: "Bubble Machine Gun",
  press: "Vibration Zone",
};
export type Tower = keyof typeof names;
export const towers = Object.keys(names) as Tower[];
export type Levels = Record<Tower, number>;
export const hull = 72;
export const blank = (): Levels => ({ arc: 0, gun: 0, press: 0 });
interface Lesson {
  tower: Tower;
  tip: string;
  walkers: number;
  eels: number;
  lanes: number[];
  eelLanes: number[];
  hp: number;
  eelHp: number;
  speed: number;
}
function wave(
  tower: Tower,
  tip: string,
  walkers: number,
  eels: number,
  routes: number[] | { lanes: number[]; eelLanes: number[] } = [0],
  hp = 36,
  eelHp = 42,
  speed = 1.55,
): Lesson {
  // Mixed waves normally send the first swimmer down the opposite lane.
  const { lanes, eelLanes } = Array.isArray(routes)
    ? { lanes: routes, eelLanes: [...routes].reverse() }
    : routes;
  return { tower, tip, walkers, eels, lanes, eelLanes, hp, eelHp, speed };
}
const firstArrival = 1.2;
const walkerInterval = 0.11;
const eelInterval = 0.45;

// The Descent briefing and portal previews read the same lane pattern as combat.
function manifest(map: MapDocument, lesson: Lesson, index: number) {
  const groups: WaveGroupDefinition[] = [];
  function add(
    enemyType: "stoneclaw" | "razoreel",
    count: number,
    lanes: number[],
    hp: number,
    interval: number,
    speedMultiplier: number,
  ) {
    for (let slot = 0; slot < lanes.length && slot < count; slot++) {
      const lane = lanes[slot];
      groups.push({
        enemyType,
        count: Math.ceil((count - slot) / lanes.length),
        spawnId: map.spawnPoints[lane].id,
        pathId: map.paths[lane].id,
        delay: firstArrival + slot * interval,
        interval: interval * lanes.length,
        hpMultiplier:
          hp / (ENEMY_BASE_MAX_HP[enemyType] * ENEMY_GLOBAL_STRENGTH_MULT),
        speedMultiplier,
        armored: false,
      });
    }
  }
  add(
    "stoneclaw",
    lesson.walkers,
    lesson.lanes,
    lesson.hp,
    walkerInterval,
    lesson.speed / ENEMY_BASE_SPEED_TILES_PER_SEC.stoneclaw,
  );
  add("razoreel", lesson.eels, lesson.eelLanes, lesson.eelHp, eelInterval, 1);
  return { wave: index + 1, prepTime: 25, isBoss: false, groups };
}

function mission(
  source: unknown,
  title: string,
  routes: GridPos[][],
  sites: Record<Tower, GridPos>,
  lessons: Lesson[],
  free = false,
) {
  const map = source as MapDocument;
  const [x, z] = map.castle.position;
  const objectives: TutorialObjective[] = [];
  const tiers = blank();
  for (const [index, { tower }] of lessons.entries()) {
    if (tiers[tower] === 3) continue;
    const level = ++tiers[tower];
    const base = {
      wave: index + 1,
      defense: defenseTypes[tower],
      position: sites[tower],
    };
    objectives.push(
      level === 1
        ? { ...base, action: "build" }
        : { ...base, action: "upgrade", level: level === 2 ? 2 : 3 },
    );
  }
  // Keep each entrance and the original core. End the routes at the new outer wall.
  const doc: MapDocument = {
    ...map,
    id: "v2_" + map.id,
    name: title,
    castle: { position: [x - 1, z - 1], size: [3, 3], hp: hull },
    paths: map.paths.map((path, i) => ({ ...path, waypoints: routes[i] })),
    terrain: [],
    decorations: map.decorations.filter(({ position: [a, , b] }) => {
      const i = Math.floor(a),
        j = Math.floor(b);
      if (
        Math.max(Math.abs(i - x), Math.abs(j - z)) <= 1 ||
        towers.some((t) => sites[t][0] === i && sites[t][1] === j)
      )
        return false;
      return !routes.some((route) =>
        route.slice(1).some(([u, v], k) => {
          const [p, q] = route[k];
          return (
            i >= Math.min(u, p) &&
            i <= Math.max(u, p) &&
            j >= Math.min(v, q) &&
            j <= Math.max(v, q)
          );
        }),
      );
    }),
    startingShells: 1,
    tutorialObjectives: objectives,
    waves: lessons.map((lesson, index) => manifest(map, lesson, index)),
    availableDefenses: [...new Set(objectives.map((o) => o.defense))],
  };
  return { doc, sites, lessons, free };
}
export const missions = [
  mission(
    first,
    "Primeira faísca",
    [
      [
        [0, 2],
        [7, 2],
        [7, 8],
        [9, 8],
      ],
    ],
    { arc: [6, 3], gun: [8, 6], press: [5, 4] },
    [
      wave(
        "arc",
        "Os Stoneclaws marcham pelo fundo. Instale a bobina na curva para cobrir os dois trechos do caminho.",
        18,
        0,
        [0],
        24,
      ),
      wave(
        "arc",
        "Um raio salta entre vizinhos. Eleve o núcleo ao nível 2 para disparar duas descargas por ciclo.",
        36,
        0,
      ),
      wave(
        "arc",
        "O anel vermelho libera três descargas por ciclo. Cada arco pode atingir até seis Stoneclaws.",
        68,
        0,
        [0],
        55,
      ),
    ],
  ),
  mission(
    narrows,
    "Estreito das bolhas",
    [
      [
        [0, 3],
        [6, 3],
        [6, 6],
        [9, 6],
        [9, 10],
        [11, 10],
      ],
      [
        [12, 0],
        [12, 4],
        [10, 4],
        [10, 8],
        [12, 8],
        [12, 9],
      ],
    ],
    { arc: [7, 5], gun: [9, 5], press: [8, 7] },
    [
      wave(
        "gun",
        "Razor Eels nadam acima do fundo e escapam dos raios. O canhão mira para baixo e as bolhas sobem até elas.",
        0,
        6,
        [1],
        36,
        22,
      ),
      wave(
        "arc",
        "A metralhadora prioriza enguias. Instale a bobina na outra rota para conter os Stoneclaws.",
        24,
        6,
        [0, 1],
        28,
        24,
      ),
      wave(
        "gun",
        "Mais tubos, mais bolhas. Com tiros suficientes em voo, o canhão já procura outro alvo. No chão, acerta até três vizinhos.",
        40,
        12,
        [0, 1],
        32,
        30,
      ),
    ],
  ),
  mission(
    bend,
    "Curva ressonante",
    [
      [
        [0, 3],
        [7, 3],
        [7, 5],
        [4, 5],
        [4, 8],
        [9, 8],
        [9, 10],
        [11, 10],
      ],
      [
        [13, 0],
        [13, 4],
        [10, 4],
        [10, 6],
        [9, 6],
        [9, 8],
        [12, 8],
        [12, 9],
      ],
    ],
    { arc: [5, 6], gun: [10, 7], press: [6, 4] },
    [
      wave(
        "press",
        "Instale a prensa entre as curvas. A onda levanta os Stoneclaws quando passa por eles. O eco repete o impacto.",
        8,
        0,
        [0],
        4,
        42,
        1.28,
      ),
      wave(
        "arc",
        "As estrelas indicam atordoamento. Quando os Stoneclaws caem, a bobina pode atingi-los antes que voltem a andar.",
        28,
        0,
      ),
      wave(
        "gun",
        "As enguias chegam pela direita. As bolhas acompanham a posição real de cada alvo, mesmo fora da rota.",
        20,
        8,
        [0, 1],
        30,
        20,
      ),
      wave(
        "press",
        "Amplie o pulso. Enguias atingidas são empurradas e nadam de volta à rota quando recobram os sentidos.",
        32,
        9,
        [0, 1],
        36,
        24,
      ),
      wave(
        "gun",
        "As enguias se recuperam em momentos diferentes. Aumente a cadência para aproveitar a janela de atordoamento.",
        44,
        12,
        [0, 1],
        38,
        30,
      ),
      wave(
        "press",
        "No nível 3, a prensa lança os inimigos mais longe. Observe o relevo se mover até a borda do alcance.",
        64,
        15,
        [0, 1],
        42,
        34,
      ),
    ],
  ),
  mission(
    crossing,
    "Encruzilhada da cidadela",
    [
      [
        [6, 0],
        [6, 4],
        [10, 4],
        [10, 9],
      ],
      [
        [20, 6],
        [16, 6],
        [16, 8],
        [13, 8],
        [13, 10],
        [11, 10],
      ],
      [
        [17, 20],
        [17, 16],
        [10, 16],
        [10, 11],
      ],
      [
        [0, 10],
        [4, 10],
        [4, 14],
        [7, 14],
        [7, 10],
        [9, 10],
      ],
    ],
    { arc: [8, 8], gun: [12, 12], press: [8, 12] },
    [
      wave(
        "arc",
        "Agora você escolhe. Gaste uma concha por onda. Pelo norte vêm Stoneclaws em grupo. A bobina cobre a curva.",
        20,
        0,
        [0],
        24,
      ),
      wave(
        "gun",
        "Enguias a leste! Cubra o canal com bolhas. Cada enguia que alcançar a muralha tira 6 pontos da cidadela.",
        0,
        6,
        [1],
        36,
        18,
      ),
      wave(
        "press",
        "Oeste sob ataque. A prensa protege a última curva e ganha tempo para as outras defesas.",
        28,
        0,
        [3],
        26,
      ),
      wave(
        "gun",
        "Ataque pelo sul e pelo leste. Mais tubos ajudam a dividir as rajadas entre as duas rotas.",
        24,
        6,
        [2, 1],
        28,
        16,
      ),
      wave(
        "arc",
        "O norte e o oeste recebem uma coluna de Stoneclaws. Reforce o dano em cadeia.",
        48,
        0,
        [0, 3],
        40,
      ),
      wave(
        "press",
        "O cardume vem do sul. Amplie o pulso para pegar a última enguia junto com os Stoneclaws do oeste.",
        44,
        6,
        { lanes: [2, 3], eelLanes: [2, 2, 2, 2, 2, 3] },
        34,
        20,
      ),
      wave(
        "gun",
        "Cardume grande a leste e ao sul. O nível 3 libera todos os seis tubos do canhão.",
        28,
        12,
        [1, 2],
        35,
        18,
      ),
      wave(
        "arc",
        "Os Stoneclaws ficaram mais resistentes. Prepare três descargas por ciclo.",
        72,
        6,
        { lanes: [0, 3, 1], eelLanes: [1] },
        50,
        25,
      ),
      wave(
        "press",
        "As quatro rotas estão abertas. Complete sua última melhoria antes do cerco.",
        72,
        15,
        { lanes: [0, 1, 2, 3], eelLanes: [2, 1] },
        42,
        18,
      ),
      wave(
        "press",
        "Último cerco. Observe as quatro muralhas. Use o reparo se a integridade cair.",
        96,
        21,
        { lanes: [0, 1, 2, 3], eelLanes: [2, 1] },
        46,
        20,
      ),
    ],
    true,
  ),
];
export type Mission = (typeof missions)[number];
export const span = 0.34;
export function schedule(
  m: Mission,
  index: number,
  levels: Levels,
  paths: Route[][],
  school: Eel[],
) {
  const { walkers, eels, hp, eelHp, lanes, eelLanes, speed } = m.lessons[index];
  const agents: Agent[] = [],
    arrivals: number[] = [];
  // Keep a dormant rig slot for swimmer-only waves.
  for (let i = 0; i < Math.max(1, walkers); i++) {
    const path = lanes[i % lanes.length],
      routes = paths[path];
    agents.push({
      path,
      route: routes[(i * 17 + 9) % routes.length],
      start: 0,
      phase: (i * 0.618) % 1,
      speed,
      scale: span / 40.6,
    });
    arrivals.push(
      walkers ? Math.round(HZ * (firstArrival + i * walkerInterval)) : Infinity,
    );
  }
  const ground = {
    agents,
    arrivals,
    hp,
    arc: levels.arc ? m.sites.arc : undefined,
    press: levels.press ? m.sites.press : undefined,
  };
  const air = {
    gun: !!levels.gun,
    arrivals: school.map(() => Infinity),
    hp: eelHp,
  };
  for (let i = 0; i < eels; i++) {
    const lane = eelLanes[i % eelLanes.length];
    const slot = school.findIndex(
      (e, j) => e.lane === lane && air.arrivals[j] === Infinity,
    );
    if (slot < 0) throw Error("Eel capacity exceeded");
    air.arrivals[slot] = Math.round(
      WATER_HZ * (firstArrival + i * eelInterval),
    );
  }
  const last = Math.max(0, ...arrivals.filter(Number.isFinite)) / HZ;
  return {
    ground,
    air,
    lastSpawn: Math.max(
      last,
      Math.max(0, ...air.arrivals.filter(Number.isFinite)) / WATER_HZ,
    ),
  };
}
