import { crewDisplay } from "./crew.js";
import { deathDuration, zombieDeaths } from "./zombie-death.js";
import { airHeight } from "./seismic-combat.js";
import { shedding } from "./zombie-shedding.js";
import { entrances } from "./burrows.js";
import { sites } from "./relics.js";
import { CRAB_SIZE, mutations, type Mutation } from "./mob-mutations.js";
import { industrialCitadel } from "./industrial-citadel.js";
import { siegeTerrace, siege } from "./citadel-siege.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import source from "../../../data/campaign/normal/map-10-drowned-terrace.json" with { type: "json" };
import type { MapDocument } from "../../game/map-types.js";
import { createField, makeSurface } from "./surface.js";
import { makeMaps, seabed } from "./seabed.js";
import { habitat } from "./habitat.js";
import { walkingSurface } from "./stoneclaw-ground.js";
import { channels } from "./shoal-paths.js";
import { bubbles, SURFACE_Y } from "./bubble-water.js";
import { bubbleFx, waterline } from "./bubble-fx.js";
import { machineGun, gunTiers } from "./bubble-gun.js";
import { sharkModel } from "./shark-model.js";
import { sharkNames, swim, school } from "./shark-school.js";
import { fullPress, pressLevels } from "./seismic-levels.js";
import { foot, seismicBed } from "./seismic-bed.js";
import { EnemyDazeFx } from "../enemy-daze-fx.js";
import { vibrationZone } from "./vibration-zone.js";
import {
  VIBRATION_ARMOR_DAMAGE,
  VIBRATION_PULSE,
} from "../../game/combat-balance.js";
import { arcVisual } from "./shoal-arc.js";
import { maxSpanPercent } from "./shoal-simulation.js";
import { shoalSource, type Mode } from "./shoal-render.js";

const crabPercent = (base: string) =>
  (Number(base) * CRAB_SIZE).toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  }) + "%";
const el = (id: string) => document.getElementById(id)!;
const doc = siegeTerrace(source as unknown as MapDocument);
const canvas = document.querySelector("canvas")!;
const mode = el("mode") as HTMLSelectElement,
  size = el("size") as HTMLInputElement;
const result = el("result");
const measure = el("measure") as HTMLButtonElement;
function stats(samples: number[]) {
  const sorted = samples.slice().sort((a, b) => a - b);
  const pct = (p: number) => sorted[Math.ceil(p * sorted.length) - 1]!;
  return {
    fps: (1000 * samples.length) / samples.reduce((a, b) => a + b, 0),
    p50: pct(0.5),
    p95: pct(0.95),
  };
}
async function start() {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  const scene = new T.Scene();
  scene.background = new T.Color(0x061e35);
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 120);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minZoom = 0.75;
  orbit.maxZoom = 95;
  orbit.maxPolarAngle = Math.PI * 0.44;
  orbit.zoomToCursor = true;
  orbit.screenSpacePanning = false;
  const sun = new T.DirectionalLight(0xfff0dd, 2.65);
  sun.position.set(-12, 20, -10);
  scene.add(new T.HemisphereLight(0xc7eaff, 0x435072, 1.35), sun);
  const [w, h] = doc.gridSize;
  const field = createField(doc, 42),
    maps = makeMaps(field, 42);
  maps.shade(foot[0], foot[1], 0.64);
  const floor = new T.Mesh(makeSurface(field, 4), seabed(field, maps, true));
  const terrain = new T.Group();
  terrain.scale.z = w / h;
  const reef = habitat(doc, field, 42, maps, floor.geometry);
  terrain.add(floor, reef);
  scene.add(terrain);
  const ground = walkingSurface(
    floor.geometry,
    w / h,
    doc.spawnPoints[1].position[0],
  );
  const crew = crewDisplay(ground.restingHeight);
  scene.add(crew.group);
  const fort = industrialCitadel(doc, ground.restingHeight, maps.detail);
  scene.add(fort.group);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      maps.shade(doc.castle.position[0] + i, doc.castle.position[1] + j, 0.63);
  const bed = seismicBed(floor.geometry, doc);
  const stars = new EnemyDazeFx(scene);
  const flakes = shedding(ground.height);
  scene.add(flakes.mesh);
  const pressTower = vibrationZone(doc, ground.restingHeight);
  scene.add(pressTower.scene);
  const paths = channels(doc, ground.height);
  // Load-only mode skips the collision solver. End those loops at the wall too.
  const { cells } = siege(doc)!;
  const loadPaths = paths.map((routes, i) =>
    routes.map((route) => ({
      ...route,
      length: route.length - cells[i].stop - 0.09 * route.mutation.size,
    })),
  );
  const gltf = await new GLTFLoader().loadAsync(
    new URL(
      "../../../assets/enemies/versions/v2/stoneclaw/stoneclaw.glb",
      import.meta.url,
    ).href,
  );
  const source = shoalSource(gltf);
  const params = new URLSearchParams(location.search);
  const tower = arcVisual(w / h, ground.height);
  const sharks = school(doc, ground.height);
  const swimmers = sharkModel(sharks);
  const inspectZombies = params.has("zombies");
  let zombies = inspectZombies;
  const deaths = zombieDeaths(
    ground.height,
    source.zombieParts,
    swimmers.zombieSkin,
  );
  scene.add(deaths.group);
  const deathButton = el("death") as HTMLButtonElement;
  let holdUntil = -1,
    replay = false;
  function clearDeaths() {
    holdUntil = -1;
    deaths.clear();
  }
  const replayZoom = 0.79;
  function setReplay(enabled: boolean) {
    if (enabled === replay) return;
    replay = enabled;
    camera.zoom = T.MathUtils.clamp(
      camera.zoom * (replay ? replayZoom : 1 / replayZoom),
      orbit.minZoom,
      orbit.maxZoom,
    );
    camera.updateProjectionMatrix();
    clearDeaths();
  }
  function showDeathControl() {
    deathButton.hidden = !zombies || (armed && !effects);
    if (deathButton.hidden) setReplay(false);
    deathButton.setAttribute("aria-pressed", String(replay));
  }
  function applyAppearance() {
    source.setZombie(zombies);
    swimmers.setZombie(zombies);
    el("zombies").setAttribute("aria-pressed", String(zombies));
  }
  applyAppearance();
  el("zombies").onclick = () => {
    zombies = !zombies;
    clearDeaths();
    showDeathControl();
    applyAppearance();
    restartStats();
  };
  const gun = machineGun(w / h, ground.height);
  const water = bubbles(
    sharks,
    gun.pivot,
    doc,
    ground.restingHeight,
    (e, at) => {
      if (!zombies || !effects || at < holdUntil) return;
      if ((inspectZombies || replay) && view === "ramp") return;
      if ((inspectZombies || replay) && view === "shark") {
        if (e !== followedShark) return;
        holdUntil = at + deathDuration;
      }
      deaths.shark(e, at);
    },
  );
  const spray = bubbleFx(water, gun.head),
    surface = waterline();
  scene.add(tower.group, swimmers.mesh, gun.group, spray.mesh, surface);
  const combatViews = [
    "tower",
    "impact",
    "citadel",
    "bubbles",
    "intake",
    "surface",
    "shark",
  ];
  const views = [
    ...combatViews,
    "map",
    "channel",
    "ramp",
    "wrecks",
    "burrow",
    "crew",
  ];
  const gates = entrances(doc);
  let gate = 0;
  el("mutationRows").innerHTML = mutations
    .map(
      (m) =>
        `<tr><th>${["I", "II", "III"][m.level - 1]} · ${m.size}×</th><td>${Math.round(m.speed * 100)}%</td><td>${m.hp.stoneclaw} / ${m.damage.stoneclaw}</td><td>${m.hp.razoreel} / ${m.damage.razoreel}</td></tr>`,
    )
    .join("");
  const framing: Record<string, number> = {
    tower: 1.65,
    impact: 1.78,
    citadel: 2.94,
    bubbles: 1.14,
    intake: 1.22,
    shark: 0.32,
    channel: 2.55,
    burrow: 2.86,
  };
  let simulate = !params.has("load"),
    armed = simulate && !params.has("traffic"),
    effects = true,
    peakCalls = 0,
    peakTriangles = 0,
    count =
      simulate &&
      !params.has("mutations") &&
      !params.has("burrow") &&
      !params.has("crew") &&
      !params.has("wrecks") &&
      !zombies &&
      !params.has("sharks")
        ? 2000
        : 500,
    requestedSize = 10,
    span = 0.1,
    paused = false,
    swell = true,
    view = "map",
    time = 0;
  let crowd: ReturnType<typeof source.create>;
  let startAt = 0,
    last = 0,
    next = 0;
  const live: number[] = [],
    work: number[] = [],
    frames: number[] = [],
    cpu: number[] = [];
  function restartStats() {
    result.textContent = "";
    delete result.dataset.sample;
    last = 0;
    next = 0;
    live.length = work.length = 0;
  }
  const ring = new T.Mesh(
    new T.RingGeometry(0.88, 1, 40),
    new T.MeshBasicMaterial({
      color: 0xffbc73,
      depthTest: false,
      depthWrite: false,
      transparent: true,
    }),
  );
  ring.renderOrder = 10;
  scene.add(ring);
  let selected:
    | {
        id: number;
        mutation: Mutation;
        x: number;
        z: number;
        hp: number;
        path: number;
        radius: number;
      }
    | undefined;
  let selectedId = 0;
  const ray = new T.Raycaster(),
    press = new T.Vector2();
  canvas.addEventListener("pointerdown", (e) =>
    press.set(e.clientX, e.clientY),
  );
  canvas.addEventListener("pointerup", (e) => {
    if (
      startAt ||
      view === "crew" ||
      !crowd?.simulation ||
      e.button !== 0 ||
      Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5
    )
      return;
    // The user can pick immediately after a camera preset, before render.
    camera.updateMatrixWorld();
    ray.setFromCamera(
      new T.Vector2(
        (2 * e.clientX) / innerWidth - 1,
        1 - (2 * e.clientY) / innerHeight,
      ),
      camera,
    );
    const hit = ray.intersectObject(floor, false)[0]?.point;
    selected =
      hit &&
      crowd.simulation.nearest(
        hit.x,
        (hit.z * h) / w,
        Math.max(span, (18 * camera.top) / (innerHeight * camera.zoom)),
      );
    selectedId = selected?.id ?? 0;
  });
  function updateSelection() {
    if (selected?.id !== selectedId) selected = undefined;
    ring.visible = !!selected && view !== "crew";
    if (selected) {
      const { x, z, radius } = selected;
      ring.position.set(x, ground.height(x, z) + radius * 0.26, z);
      ring.scale.setScalar(
        Math.max(radius, (16 * camera.top) / (camera.zoom * innerHeight)),
      );
      ring.quaternion.copy(camera.quaternion);
    }
    const text = selected
      ? "Stoneclaw " +
        ["I", "II", "III"][selected.mutation.level - 1] +
        " #" +
        selected.id +
        " · Rota " +
        (selected.path + 1) +
        " · " +
        selected.hp +
        " PV · " +
        selected.mutation.damage.stoneclaw +
        " dano"
      : "";
    if (el("selected").textContent !== text) el("selected").textContent = text;
  }
  let selectedPress = fullPress;
  const pressButtons = document.querySelectorAll<HTMLButtonElement>(
    "#pressLevels button",
  );
  pressButtons.forEach(
    (button, i) =>
      (button.onclick = () => {
        selectedPress = pressLevels[i];
        crowd.simulation?.zone?.drive.select(selectedPress, time);
        pressButtons.forEach((b, j) =>
          b.setAttribute("aria-pressed", String(i === j)),
        );
        restartStats();
      }),
  );
  const gunButtons =
    document.querySelectorAll<HTMLButtonElement>("#gunLevels button");
  function selectGun(i: number) {
    const tier = gunTiers[i];
    water.select(tier);

    gunButtons.forEach((b, j) =>
      b.setAttribute("aria-pressed", String(j === i)),
    );

    restartStats();
  }
  gunButtons.forEach((b, i) => (b.onclick = () => selectGun(i)));
  selectGun(2);
  const tiers = Array.from(
    document.querySelectorAll<HTMLButtonElement>("#levels button"),
  );
  tiers.forEach(
    (button, i) =>
      (button.onclick = () => {
        crowd.simulation?.combat?.select(i + 1);
        restartStats();
      }),
  );
  let stageLabel = "";
  function updateLevel() {
    const combat = crowd.simulation?.combat;
    if (!combat) return;
    const { active, to, auto } = combat.stage;
    const label =
      active !== to
        ? "Nível " + active + " → " + to
        : "Nível " + active + (auto ? " · auto" : "");
    if (label === stageLabel) return;
    stageLabel = label;
    tiers.forEach((button, i) =>
      button.setAttribute("aria-pressed", String(i + 1 === active)),
    );
    el("levelState").textContent = label;
    el("salvo").textContent =
      active + (active === 1 ? " descarga" : " descargas") + " × 6 alvos";
    el("levelState").style.color = el("salvo").style.color = [
      "",
      "#88ceff",
      "#ffe26a",
      "#ff8b82",
    ][active];
  }
  function rebuild() {
    time = 0;
    clearDeaths();
    selected = undefined;
    el("combat").textContent = "";
    showDefense();
    el("arc").setAttribute("aria-pressed", String(armed));
    el("fx").hidden = !armed;
    el("salvo").hidden = !armed;
    water.reset();
    for (const key of combatViews) el(key).hidden = !armed;
    swimmers.mesh.visible = gun.group.visible = armed;

    el("fx").setAttribute("aria-pressed", String(effects));
    // Reserve room for a full 4x shell at turns and entrances.
    size.max = String(simulate ? Math.min(11, maxSpanPercent(count)) : 11);
    size.value = String(Math.min(requestedSize, Number(size.max)));
    el("sim").setAttribute("aria-pressed", String(simulate && !armed));
    el("load").setAttribute("aria-pressed", String(!simulate));
    buttons.forEach((b) =>
      b.setAttribute(
        "aria-pressed",
        String(count === Number(b.textContent!.replace(".", ""))),
      ),
    );
    el("routes").textContent = "";
    el("movement").textContent = "";

    restartStats();
    crowd?.dispose();
    span = Number(size.value) / 100;
    el("span").textContent = crabPercent(size.value);
    crowd = source.create(
      simulate ? paths : loadPaths,
      count,
      span,
      mode.value as Mode,
      simulate ? doc : undefined,
      armed,
    );
    scene.add(crowd.group);
    if (crowd.simulation)
      crowd.simulation.events.death = (t, at) => {
        if (!zombies || !effects || at < holdUntil) return;
        if ((inspectZombies || replay) && view === "shark") return;
        const solo = (inspectZombies || replay) && view === "ramp";
        if (solo) {
          if (t.slot !== crowd.tracked) return;
          holdUntil = at + deathDuration;
        }
        deaths.crab(
          t.mutation.level,
          at,
          t.x,
          t.z,
          (solo ? 0 : t.elevation) + airHeight(t.daze, at),
          span * CRAB_SIZE * t.mutation.size,
          t.guide.dx,
          t.guide.dz,
        );
      };
    crowd.simulation?.zone?.drive.reset(selectedPress);
    crowd.simulation?.combat?.reset(true);
    updateLevel();
    if (view === "ramp" || view === "shark") focus(view);
  }
  const target = new T.Vector3(),
    delta = new T.Vector3();
  let followedShark: (typeof sharks)[number] | undefined;
  let crewChoice = 0;
  const bones = el("crewBones");
  const modes = {
    idle: el("crewIdle"),
    rest: el("crewRest"),
    pose: el("crewPose"),
  };
  let crewMode: keyof typeof modes = "idle";
  let showBones = false;
  bones.onclick = () => {
    showBones = !showBones;
    bones.setAttribute("aria-pressed", String(showBones));
    crew.inspect(showBones, crewMode);
  };
  for (const mode of ["idle", "rest", "pose"] as const) {
    modes[mode].onclick = () => {
      modes[crewMode].setAttribute("aria-pressed", "false");
      crewMode = mode;
      modes[crewMode].setAttribute("aria-pressed", "true");
      crew.inspect(showBones, crewMode);
      focus("crew");
    };
  }
  const crewButtons = document.querySelectorAll<HTMLButtonElement>(
    "#crewMembers button",
  );
  crewButtons.forEach((button, i) => {
    button.onclick = () => {
      crewChoice = i;
      crewButtons.forEach((b, j) =>
        b.setAttribute("aria-pressed", String(i === j)),
      );
      focus("crew");
    };
  });
  let site = sites[0];
  const relicButtons = sites.map((s) => {
    const button = document.createElement("button");
    button.textContent = s.label;
    button.onclick = () => {
      site = s;
      focus("wrecks");
    };
    el("relics").append(button);
    return button;
  });
  const controls = document.querySelectorAll<
    HTMLButtonElement | HTMLInputElement | HTMLSelectElement
  >("button,select,input");
  let specimen: Mutation = mutations[2];
  const inspect = document.querySelectorAll<HTMLButtonElement>(
    "#specimen button[aria-label]",
  );
  inspect.forEach(
    (button, i) =>
      (button.onclick = () => {
        specimen = mutations[i];
        focus(view);
      }),
  );
  function showDefense() {
    const crewView = view === "crew";
    deaths.group.visible = !crewView;
    el("crewPanel").hidden = !crewView;
    void crew.show(crewView, el("crewStatus"));
    const burrow = view === "burrow";
    const wrecks = view === "wrecks";
    el("relics").hidden = !wrecks;
    relicButtons.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(sites[i] === site)),
    );
    const following = view === "shark" || view === "ramp";
    el("specimen").hidden = !following;
    if (!following) setReplay(false);
    showDeathControl();
    if (following) {
      inspect.forEach((b, i) =>
        b.setAttribute("aria-pressed", String(i + 1 === specimen.level)),
      );
      const type = view === "shark" ? "razoreel" : "stoneclaw";
      el("traits").textContent =
        specimen.size +
        "× · " +
        specimen.hp[type] +
        " PV · " +
        specimen.damage[type] +
        " dano à cidadela";
    }
    const comparing = armed && view === "channel";
    el("mutations").hidden = !comparing;
    el("channel").textContent = armed ? "Mutações" : "Canal";
    const fortress = armed && view === "citadel";
    el("siege").hidden = !fortress;
    const impact = armed && view === "impact";
    let heading = armed ? "Bubble Machine Gun" : "Stoneclaws";
    if (crewView) heading = "Tripulação zumbi";
    else if (burrow) heading = "Toca " + ["oeste", "norte", "leste"][gate];
    else if (wrecks) heading = "Destroços";
    else if (following)
      heading = view === "shark" ? sharkNames[specimen.level - 1] : "Stoneclaw";
    else if (comparing) heading = "Mutações";
    else if (fortress) heading = "Cidadela";
    else if (impact) heading = "Vibration Zone";
    document.querySelector("h1")!.textContent = heading;
    const hideWeapons =
      !armed ||
      impact ||
      fortress ||
      comparing ||
      following ||
      crewView ||
      wrecks ||
      burrow;
    el("wave").hidden = el("swimmers").hidden = hideWeapons;
    el("gunLevels").hidden = el("levels").hidden = hideWeapons;
    el("pressLevels").hidden =
      el("strike").hidden =
      el("shockStats").hidden =
        !impact;
    document.title =
      document.querySelector("h1")!.textContent + " • Deep Abyss";
  }
  function focus(name: string, resetStats = true) {
    if (holdUntil >= 0 || inspectZombies) clearDeaths();
    view = name;
    showDefense();
    for (const key of views)
      el(key).setAttribute("aria-pressed", String(name === key));
    if (name === "shark") {
      followedShark = sharks.find((e) => e.hp > 0 && e.mutation === specimen);
      if (!followedShark) name = "bubbles";
    }
    const half = camera.top * Math.min(1, innerWidth / innerHeight);
    camera.zoom = Math.min(90, half / (framing[name] ?? span * 2.2));
    if (name === "shark") camera.zoom /= followedShark!.mutation.size;
    if (name === "shark" && inspectZombies) camera.zoom *= 1.21;
    if (name === "ramp")
      camera.zoom = Math.min(
        inspectZombies ? orbit.maxZoom : 90,
        half / (span * (inspectZombies ? 0.91 : 1.28) * specimen.size),
      );
    if (replay) {
      camera.zoom *= replayZoom;
      holdUntil = time;
    }
    if (name === "crew") {
      crew.frame(camera, orbit.target, crewChoice);
    } else if (name === "burrow") {
      const { at, dir } = gates[gate];
      const { x, z } = at(1.16, 0);
      orbit.target.set(x, ground.height(x, (z * w) / h) + 1.02, (z * w) / h);
      const side = dir.y > 0 ? 9 : -12;
      camera.position
        .copy(orbit.target)
        .add(
          new T.Vector3(
            21 * dir.x + side * dir.y,
            dir.y > 0 ? 17 : 10,
            21 * dir.y - side * dir.x,
          ),
        );
    } else if (name === "wrecks") {
      const z = (site.z * w) / h;
      const size = site.half;
      camera.zoom = half / size;
      const skull = site.kind === "whale";
      orbit.target.set(
        site.x - (skull ? 0.217 : 0),
        ground.height(site.x, z) + size * (skull ? 0.074 : 0.235),
        z + (skull ? 0.108 : 0),
      );
      camera.position
        .copy(orbit.target)
        .add(new T.Vector3(site.side, site.tilt, 1).multiplyScalar(18));
    } else if (name === "channel" && armed) {
      orbit.target.set(3.65, ground.height(4, (6 * w) / h) + 0.4, (6 * w) / h);
      camera.position.copy(orbit.target).add(new T.Vector3(18, 21, 7));
    } else if (name === "surface") {
      camera.zoom = camera.top / (innerWidth < 540 ? 7 : 5.6);
      orbit.target.set(9.25, (SURFACE_Y + 1.5) * 0.5 - 0.48, 4.25);
      camera.position.copy(orbit.target).add(new T.Vector3(-8, 5, 24));
    } else if (name === "map") {
      camera.zoom = 1;
      orbit.target.set((w - 1) / 2, 0.35, (8.05 * w) / h);
      camera.position.copy(orbit.target).add(new T.Vector3(0, 35, 16));
    } else if (name === "shark") {
      swim(followedShark!, time, 0.48, orbit.target);
      camera.position
        .copy(orbit.target)
        .add(new T.Vector3(6, specimen.level === 2 ? 14 : 8, 19));
    } else if (name === "intake") {
      orbit.target.copy(gun.pivot).add(new T.Vector3(-0.23, 0.09, -0.1));
      camera.position.copy(orbit.target).add(new T.Vector3(4, 8, -21));
    } else if (name === "bubbles") {
      orbit.target.copy(gun.pivot).add(new T.Vector3(0.26, 0.025, 0.17));
      camera.position.copy(orbit.target).add(new T.Vector3(-7, 8, 22));
    } else if (name === "citadel") {
      orbit.target.copy(fort.group.position).add(new T.Vector3(0, 0.74, 0));
      camera.position.copy(orbit.target).add(new T.Vector3(11, 16, 24));
    } else if (name === "impact") {
      // Leave room for the kelp tips at peak deflection on narrow panels.
      camera.zoom = Math.min(camera.zoom, camera.right / 2.17);
      orbit.target.copy(pressTower.position).add(new T.Vector3(0, 0.62, 0));
      camera.position.copy(orbit.target).add(new T.Vector3(-6, 12, 23));
    } else if (name === "tower") {
      orbit.target.copy(tower.position).add(new T.Vector3(-0.26, 0.41, 0.38));
      camera.position.copy(orbit.target).add(new T.Vector3(-9, 14, 21));
    } else {
      if (name === "channel") orbit.target.set(9.45, 1, 3.14);
      else {
        const { dx, dz } = crowd.follow(
          time,
          target,
          true,
          specimen.level,
          inspectZombies,
        );
        // +X walks along the route. The mouth faces local +Z.
        const side = specimen.level === 2 ? 7 : -7;
        delta.set(-dz * 20 + side * dx, 13, dx * 20 + side * dz);
      }
      if (name === "ramp")
        orbit.target.copy(
          target.setY(
            target.y +
              ground.height(target.x, target.z) +
              span * 0.32 * specimen.size,
          ),
        );
      camera.position
        .copy(orbit.target)
        .add(
          name === "channel"
            ? new T.Vector3(-15, 23, -8)
            : inspectZombies
              ? delta
              : new T.Vector3(-9, 18, 19),
        );
    }
    orbit.enablePan = name !== "ramp" && name !== "shark";
    orbit.zoomToCursor = name !== "ramp" && name !== "shark";
    camera.updateProjectionMatrix();
    orbit.update();
    if (resetStats) restartStats();
  }
  // Loop a visual-only death in the close-up. Keep the camera on the
  // fragments while the real combat clock and slot recycling continue.
  function previewDeath() {
    if (view === "shark") {
      if (!followedShark?.hp) return;
      deaths.shark(followedShark, time);
    } else {
      const p = crowd.follow(time, target, false, specimen.level, true);
      deaths.crab(
        specimen.level,
        time,
        target.x,
        target.z,
        target.y,
        span * CRAB_SIZE * specimen.size,
        p.dx,
        p.dz,
      );
    }
    holdUntil = time + deathDuration;
  }
  deathButton.onclick = () => {
    setReplay(!replay);
    showDeathControl();
    if (replay) {
      if (paused) el("pause").click();
      previewDeath();
    }
  };
  function finish(message: string) {
    result.textContent = message;
    startAt = 0;
    orbit.enabled = true;
    controls.forEach((c) => (c.disabled = false));

    measure.textContent = "Medir 10 s";
  }
  function resize() {
    if (startAt) finish("Medição cancelada · tamanho mudou");
    const aspect = innerWidth / innerHeight;
    camera.top = Math.max(12.65, 11.9 / aspect);
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    if (view === "crew") crew.frame(camera, orbit.target, crewChoice);
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  }
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", () => {
    if (startAt && document.hidden) finish("Medição cancelada · aba oculta");
    last = 0;
  });
  for (const key of views)
    el(key).onclick = () => {
      if (key === "burrow" && view === key) gate = (gate + 1) % gates.length;
      focus(key);
    };
  const buttons =
    document.querySelectorAll<HTMLButtonElement>("#counts button");
  el("arc").onclick = () => {
    simulate = armed = true;
    rebuild();
    focus("tower");
  };
  el("fx").onclick = () => {
    effects = !effects;
    clearDeaths();
    showDeathControl();
    el("fx").setAttribute("aria-pressed", String(effects));
    restartStats();
  };
  el("sim").onclick = () => {
    armed = false;
    simulate = true;
    rebuild();
    if (combatViews.includes(view)) focus("map");
  };
  el("load").onclick = () => {
    requestedSize = Number(size.value);
    armed = simulate = false;
    rebuild();
    if (combatViews.includes(view)) focus("map");
  };
  el("reset").onclick = rebuild;
  buttons.forEach(
    (button) =>
      (button.onclick = () => {
        count = Number(button.textContent!.replace(".", ""));
        rebuild();
      }),
  );
  size.oninput = () => (el("span").textContent = crabPercent(size.value));
  size.onchange = () => {
    requestedSize = Number(size.value);
    rebuild();
  };
  mode.onchange = rebuild;
  el("pause").onclick = () => {
    paused = !paused;
    el("pause").textContent = paused ? "Retomar" : "Pausar";
    restartStats();
  };
  el("swell").onclick = () => {
    swell = !swell;
    el("swell").setAttribute("aria-pressed", String(swell));
    restartStats();
  };
  const grid = floor.material.uniforms.grid!;
  el("grid").onclick = () => {
    grid.value = !grid.value;
    el("grid").setAttribute("aria-pressed", String(grid.value));
    restartStats();
  };
  measure.onclick = () => {
    paused = false;
    el("pause").textContent = "Pausar";
    rebuild();
    focus("map");
    orbit.enabled = false;
    controls.forEach((c) => (c.disabled = true));

    crowd.simulation?.combat?.reset();
    updateLevel();
    peakCalls = peakTriangles = 0;
    frames.length = cpu.length = 0;
    result.textContent = "Aquecimento · 2 s";
    startAt = performance.now() + 2000;
  };
  resize();
  rebuild();
  function initialView() {
    if (params.has("crew")) return "crew";
    if (params.has("burrow")) return "burrow";
    if (armed && params.has("sharks")) return "shark";
    if (params.has("wrecks")) return "wrecks";
    if (!armed) return inspectZombies ? "ramp" : "map";
    if (params.has("mutations")) return "channel";
    if (params.has("citadel")) return "citadel";
    if (params.has("impact")) return "impact";
    return inspectZombies ? "ramp" : "tower";
  }
  focus(initialView());
  measure.disabled = false;
  let shownPose: typeof water.pose | undefined;
  let shownSelection: typeof water.selected | undefined;
  let lastDamage = -1;
  const fmt = (v: number) => v.toFixed(1);
  renderer.setAnimationLoop((now) => {
    const begin = performance.now();
    if (last && !paused) time += Math.min(0.25, (now - last) * 0.001);
    if (view === "crew") crew.advance(time);
    // Match the combat endpoint across monitors and frame schedules.
    if (armed && startAt)
      time = Math.min(12, Math.max(0, 2 + (now - startAt) / 1000));
    const sim = crowd.simulation;
    const previousSecond = water.remaining;
    if (armed) water.advance(time, sim);
    else sim?.advance(time);
    if (previousSecond !== water.remaining) next = 0;
    if (time >= holdUntil && view === "shark" && !followedShark?.hp) {
      if (followedShark || sharks.some((e) => e.hp && e.mutation === specimen))
        focus(view, false);
    }
    if (replay && time >= holdUntil + 1.45) previewDeath();
    const isolate = inspectZombies || replay;
    const holding = time < holdUntil;
    if (view === "shark" || view === "ramp") {
      const unavailable = view === "shark" && !followedShark?.hp && !replay;
      if (deathButton.disabled !== unavailable)
        deathButton.disabled = unavailable;
    }
    updateLevel();
    fort.update(time, sim?.citadel, effects);
    if (view === "citadel" && sim?.citadel) {
      const { hp, maxHp, stats, cells } = sim.citadel;
      const label = hp + " / " + maxHp + " PV";
      if (el("integrity").textContent !== label) {
        el("integrity").textContent = label;
        el("hull").style.width = (100 * hp) / maxHp + "%";
      }
      const report =
        cells.filter((c) => c.hits > 0).length +
        " / 8 setores atingidos" +
        "\n" +
        stats.stoneclaw +
        " Stoneclaws · " +
        stats.razoreel +
        " tubarões";
      if (el("attacks").textContent !== report)
        el("attacks").textContent = report;
    }
    ground.move(time * 0.47, swell);
    const drive = sim?.zone?.drive;
    const wave = drive?.wave(time) ?? selectedPress;
    const stage = drive?.stage(time) ?? selectedPress.level;
    const strike = pressTower.update(time, armed, effects, stage, wave);
    bed.update(strike.age, armed, wave);
    if (view === "impact") {
      const { cycleSec, echoDelaySec, travelSec } = VIBRATION_PULSE;
      const phase =
        strike.age < 0
          ? "Carregando"
          : strike.age < echoDelaySec
            ? "Impacto"
            : strike.age < echoDelaySec + travelSec
              ? "Eco"
              : "Recuperando";
      const active = drive?.active(time) ?? selectedPress;
      const state =
        stage === selectedPress.level
          ? "Nível " + active.level + " · " + active.radius + " células"
          : active === selectedPress
            ? "Retornando ao nível " + active.level
            : `Nível ${active.level} → ${selectedPress.level} · Ajustando`;
      if (el("pressState").textContent !== state)
        el("pressState").textContent = state;
      const label =
        phase +
        " · " +
        (strike.age >= 0 && strike.age < echoDelaySec + travelSec
          ? (wave !== active ? wave.radius + " células · " : "") +
            VIBRATION_ARMOR_DAMAGE[wave.level] +
            " PV por onda"
          : cycleSec + " s por ciclo");
      if (el("strike").textContent !== label) el("strike").textContent = label;
      if (sim?.zone) {
        const { damage, kills, walkers, sharks } = sim.zone.stats;
        const text =
          walkers +
          " impactos no solo · " +
          sharks +
          " em tubarões\n" +
          damage +
          " dano · " +
          kills +
          " abates";
        if (el("shockStats").textContent !== text)
          el("shockStats").textContent = text;
      }
    }
    floor.material.uniforms.clock!.value = time;
    flakes.begin(time, zombies && !holding && (!armed || effects));
    spray.mesh.visible = armed && effects && view !== "crew";
    surface.visible = spray.mesh.visible && view === "surface";
    if (armed) {
      if (shownPose !== water.pose || shownSelection !== water.selected) {
        shownPose = water.pose;
        shownSelection = water.selected;
        gun.configure(shownPose);
        const { barrels, burst } = water.tier;
        const state =
          shownPose.stage === shownSelection.level
            ? barrels + " tubos · " + burst + " bolhas por rajada"
            : barrels + " tubos · Ajustando para nível " + shownSelection.level;
        if (el("gunState").textContent !== state)
          el("gunState").textContent = state;
      }
      const waveLabel = water.targetKind
        ? "Mira · " + water.targetKind
        : "Sem alvo";
      if (el("wave").textContent !== waveLabel)
        el("wave").textContent = waveLabel;
      const { yaw, pitch, spin } = water.aim;
      gun.aim(yaw, pitch, spin);
      // Keep passing swimmers out of the zombie close-ups.
      swimmers.mesh.visible =
        view !== "crew" && !holding && (!isolate || view !== "ramp");
      if (swimmers.mesh.visible)
        swimmers.update(
          time,
          effects,
          camera,
          effects ? stars : undefined,
          isolate && view === "shark" ? followedShark : undefined,
          flakes,
        );
      if (effects) spray.update(time);
      surface.material.uniforms.time.value = time;
    }
    if (!holding && (view === "ramp" || (view === "shark" && followedShark))) {
      if (view === "shark" && followedShark)
        swim(followedShark, time, 0.48, target);
      else {
        crowd.follow(time, target, false, specimen.level, isolate);
        target.y =
          target.y +
          ground.height(target.x, target.z) +
          span * 0.32 * specimen.size;
      }
      delta.subVectors(target, orbit.target);
      camera.position.add(delta);
      orbit.target.copy(target);
    }
    crowd.group.visible =
      view !== "crew" &&
      !holding &&
      !(isolate && view === "shark" && followedShark);
    const visible = !crowd.group.visible
      ? 0
      : crowd.update(
          time,
          ground.height,
          camera,
          (innerHeight * camera.zoom) / (2 * camera.top),
          armed && effects ? stars : undefined,
          isolate && view === "ramp",
          flakes,
        );
    flakes.end();
    if (zombies && (!armed || effects)) deaths.update(time, camera);
    stars.commit();
    updateSelection();
    tower.update(
      time,
      sim,
      effects,
      (2 * camera.top) / (camera.zoom * innerHeight),
    );
    reef.updateFlow(
      camera,
      time,
      armed ? strike.age : -1,
      wave,
      view === "shark" || view === "ramp",
    );
    renderer.render(scene, camera);
    const load = performance.now() - begin;
    const { calls, triangles } = renderer.info.render;
    if (last) {
      live.push(now - last);
      work.push(load);
    }
    if (startAt && last >= startAt) {
      peakCalls = Math.max(peakCalls, calls);
      peakTriangles = Math.max(peakTriangles, triangles);
      frames.push(now - last);
      cpu.push(load);
      const elapsed = now - startAt;
      const label = Math.ceil((10000 - elapsed) / 1000) + " s";
      if (measure.textContent !== label) {
        measure.textContent = label;
        result.textContent = "Medindo · mapa inteiro";
      }
      if (elapsed >= 10000) {
        const s = stats(frames);
        const sample = {
          count,
          visible,
          mode: mode.value,
          simulation: !!sim,
          combat: sim?.combat?.stats,
          siege: sim?.citadel?.stats,
          sectors: sim?.citadel?.cells.map((c) => c.hits),
          vibration: sim?.zone?.stats,
          pressLevel: drive?.active(time).level,
          bubble: armed ? water.stats : undefined,
          gunLevel: armed ? water.tier.level : undefined,
          level: sim?.combat?.stage.active,
          effects: armed && effects,
          peakCalls,
          peakTriangles,
          tick: sim?.tick,
          exits: sim && Array.from(sim.exits),
          alive: sim && Array.from(sim.alive),
          waiting: sim?.waiting,
          span,
          swell,
          grid: grid.value,
          width: canvas.width,
          height: canvas.height,
          ...s,
          cpuP50: stats(cpu).p50,
          slow: frames.filter((f) => f > 25).length,
          frames: frames.length,
          calls,
          triangles,
          poseBytes: crowd.poseBytes,
          heap: (
            performance as Performance & { memory?: { usedJSHeapSize: number } }
          ).memory?.usedJSHeapSize,
        };
        result.dataset.sample = JSON.stringify(sample);
        finish(
          (armed
            ? effects
              ? "Torres + FX · "
              : "Torres · "
            : sim
              ? "Desvio · "
              : "Carga · ") +
            count +
            " · " +
            mode.selectedOptions[0].text +
            " · " +
            fmt(s.fps) +
            " FPS · P50 " +
            fmt(s.p50) +
            " ms · P95 " +
            fmt(s.p95) +
            " ms · " +
            sample.slow +
            " quadros > 25 ms" +
            (sim?.combat
              ? " · " +
                (sim.combat.stats.damage +
                  water.stats.damage +
                  (sim.zone?.stats.damage ?? 0)) +
                " dano"
              : ""),
        );
      }
    }
    if (
      sim?.combat &&
      (lastDamage !== sim.combat.stats.damage || !el("combat").textContent)
    ) {
      lastDamage = sim.combat.stats.damage;
      const { hits, damage, kills } = sim.combat.stats;
      el("combat").textContent =
        hits +
        " acertos\n" +
        damage +
        " dano · " +
        kills +
        (kills === 1 ? " abate" : " abates");
    }

    if (now >= next && live.length) {
      const s = stats(live);
      if (armed) {
        const { shots, hits, kills, surfaced, damage } = water.stats;
        el("swimmers").textContent =
          swimmers.count +
          " tubarões · " +
          (water.spawning ? "spawn ativo" : "spawn pausado") +
          " · " +
          water.remaining +
          " s\n" +
          hits +
          "/" +
          shots +
          " acertos · " +
          water.stats.splashHits +
          " em área\n" +
          damage +
          " dano · " +
          kills +
          " abates\n" +
          surfaced +
          " bolhas na superfície";
      }
      el("fps").textContent = fmt(s.fps);
      el("p95").textContent = " P95 " + fmt(s.p95) + " ms";
      el("draw").textContent =
        calls + " chamadas · " + triangles.toLocaleString("pt-BR") + " tri";
      el("cost").textContent =
        "CPU " +
        fmt(stats(work).p50) +
        " ms · poses " +
        Math.round(crowd.poseBytes / 1024) +
        " KiB";
      const waiting = sim?.waiting ?? 0;
      el("info").textContent =
        count -
        waiting +
        " ativos · " +
        visible +
        " em cena · " +
        (waiting
          ? waiting + " no spawn"
          : mode.value === "baked"
            ? "ciclo gravado"
            : "8 patas com IK");
      if (sim) {
        el("movement").textContent =
          (sim.citadel
            ? sim.climbing + " sobre carapaças · "
            : sim.avoiding + " desviando · ") +
          crabPercent(size.max) +
          " máx.";
        el("routes").textContent =
          "Rota · vivos / saídas\n" +
          Array.from(
            sim.alive,
            (n, i) => "0" + (i + 1) + "   · " + n + " / " + sim.exits[i],
          ).join("\n");
      }
      next = now + 700;
      live.length = work.length = 0;
    }
    last = now;
  });
}
start().catch((error) => {
  el("info").textContent = "Falha ao carregar a horda";
  console.error(error);
});
