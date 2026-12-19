import { TutorialObjectives } from "../../game/tutorial-objectives.js";
import type { DefenseAction, MatchStats } from "../../game/game-session.js";
import type { MapDocument } from "../../game/map-types.js";
import type { DefenseLevel } from "../../game/types.js";
import { ARMORY_DISPLAY_NAME } from "../../i18n/armory.js";
import { tr } from "../../i18n/runtime.js";
import { presentMatchResult, type MissionEndNavigation } from "../GameApp.js";
import { HudSettings } from "../hud-settings.js";
import { initializeHudPreferences } from "../hud-preferences.js";
import { mountDefenseInventoryThumb } from "../entity-sprite-dom.js";
import { SpawnWavePreview } from "../spawn-wave-preview.js";
import { TutorialObjectivesUi } from "../tutorial-objectives-ui.js";
import { battlefield } from "./academy-scene.js";
import {
  blank,
  defenseTypes,
  hull,
  missions,
  towers,
  type Tower,
} from "./academy-plan.js";
import "./academy-hud.css";

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
function segments(host: HTMLElement, name: string, count: number) {
  const bars = Array.from({ length: count }, () => {
    const bar = document.createElement("span");
    bar.className = name;
    return bar;
  });
  host.replaceChildren(...bars);
  return (amount: number) =>
    bars.forEach((bar, i) =>
      bar.classList.toggle(name + "--filled", i < amount),
    );
}
function defenseCard(t: Tower, index: number) {
  const type = defenseTypes[t];
  const card = document.createElement("button");
  card.className = "pick defense-inventory__btn";
  card.dataset.defense = card.dataset.defenseCard = type;
  card.setAttribute("aria-keyshortcuts", String(index + 1));
  const label = (kind: string, text = "") => {
    const span = document.createElement("span");
    span.className = "defense-inventory__" + kind;
    span.textContent = text;
    return span;
  };
  const thumb = label("thumb");
  mountDefenseInventoryThumb(thumb, type);
  const text = label("text"),
    cost = label("cost"),
    shell = document.createElement("span"),
    value = document.createElement("strong");
  shell.className = "hud-shell-icon";
  cost.append(shell, value);
  text.append(label("title", ARMORY_DISPLAY_NAME[type]), cost);
  card.append(label("key", String(index + 1)), thumb, text);
  return { card, value, t, type };
}

export async function tutorialMission(
  doc: MapDocument,
  mount: HTMLElement,
  nav: MissionEndNavigation,
  isCurrent: () => boolean,
) {
  const m = missions.find((item) => item.doc.id === doc.id)!;
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-label", tr("Tactical board", "Tabuleiro tático"));
  canvas.tabIndex = 0;
  canvas.style.cssText = "width:100%;height:100%";
  const field = await battlefield(canvas, m, true);
  if (!isCurrent()) {
    field.dispose();
    return;
  }
  canvas.setAttribute("aria-describedby", "boardKeyboardHelp");
  el("boardKeyboardHelp").textContent = tr(
    "Choose a defense with 1–3. Enter or Space confirms or sends the wave. R rotates. Escape cancels.",
    "Escolha uma defesa com 1 a 3. Enter ou espaço confirma ou envia a onda. R gira. Esc cancela.",
  );
  mount.append(canvas);
  const screen = el("gameScreen"),
    rail = el("hudRightRail"),
    grid = el("defenseInventoryGrid");
  const send = button("sendWave"),
    pause = button("hudPause"),
    speed = el("hudSpeed") as HTMLSelectElement;
  const auto = button("waveCameraToggle"),
    toggle = button("btnDefensesToggle");
  const dialog = el("overlay") as HTMLDialogElement;
  const abort = new AbortController(),
    opts = { signal: abort.signal };
  initializeHudPreferences();
  const settings = new HudSettings(abort.signal, true);
  const tutorial = new TutorialObjectives(doc.tutorialObjectives!);
  const ui = new TutorialObjectivesUi(tutorial, build);
  const target = button("tutorialTarget");
  const preview = new SpawnWavePreview(
    mount,
    doc,
    { getPhase: () => "prep", getFirstSpawnDelayRemaining: () => undefined },
    field.anchor,
  );
  const cards = doc.availableDefenses!.map((type, i) =>
    defenseCard(
      towers.find((t) => defenseTypes[t] === type)!,
      i,
    ),
  );
  grid.replaceChildren(...cards.map((c) => c.card));
  const repair = document.createElement("button");
  repair.className = "hud-spells__toggle";
  repair.textContent = tr("Repair +18", "Reparar +18");
  el("hudUtilities").prepend(repair);
  const hpBar = segments(el("citadelHpTrack"), "citadel-seg", 24);
  const waveBar = segments(
    el("waveProgressTrack"),
    "wave-seg",
    m.lessons.length,
  );
  const stats: MatchStats = {
    damageDealt: 0,
    shellsSpent: 0,
    defensesBuilt: 0,
    upgrades: 0,
    bubblesFired: 0,
    shocksLanded: 0,
    enemiesDestroyed: 0,
    armorBroken: 0,
    enemiesLeaked: 0,
  };
  const actions: DefenseAction[] = [];
  const levels = blank();
  let index = 0,
    hp = hull,
    repaired = false,
    taken = 0,
    time = 0,
    ambient = 0,
    prep = 0;
  let selected: Tower = "arc",
    placing = false,
    expanded = true,
    paused = false,
    rate = 1,
    automatic = false;
  let phase: "build" | "ready" | "fight" | "end" = "build";
  let frame = 0,
    last = 0;
  function health() {
    hpBar(hp / 3);
    el("statCastle").textContent = hp + " / " + hull;
    el("citadelHudHost").classList.toggle(
      "citadel-hud--critical",
      hp <= hull / 4,
    );
    repair.hidden = hp === hull || repaired || phase === "end";
  }
  function syncSpeed() {
    speed.value = String(paused ? 0 : rate);
    pause.setAttribute("aria-pressed", String(paused));
    pause.title = paused ? tr("Resume", "Retomar") : tr("Pause", "Pausar");
    pause.setAttribute("aria-label", pause.title);
    repair.disabled = paused;
    send.disabled = paused || phase !== "ready";
  }
  function syncCamera() {
    auto.hidden = false;
    auto.dataset.cameraState = automatic
      ? phase === "fight"
        ? "on"
        : "paused"
      : "off";
    auto.setAttribute("aria-pressed", String(automatic));
    auto.title = automatic
      ? tr("Auto camera on", "Câmera automática ligada")
      : tr("Auto camera off", "Câmera automática desligada");
    auto.setAttribute("aria-label", auto.title);
    auto.querySelector("span")!.textContent = auto.title;
  }
  function sync() {
    const choosing = phase === "build",
      active = phase === "fight",
      ready = phase === "ready";
    screen.dataset.tutorialPhase = phase;
    const type = defenseTypes[selected],
      level = levels[selected];
    const objective = choosing
      ? doc.tutorialObjectives!.find(
          (o) =>
            o.defense === type &&
            (o.action === "build" ? level === 0 : o.level === level + 1),
        )
      : tutorial.next;
    for (const c of cards) {
      const tier = levels[c.t];
      c.card.disabled =
        !choosing || tier === 3 || (!m.free && selected !== c.t);
      c.card.classList.toggle(
        "selected",
        choosing && placing && c.t === selected,
      );
      c.card.setAttribute(
        "aria-pressed",
        String(choosing && placing && c.t === selected),
      );
      c.value.textContent =
        tier === 3 ? "MAX" : tier ? "1 · " + tr("L", "N") + (tier + 1) : "1";
      c.card.setAttribute(
        "aria-label",
        ARMORY_DISPLAY_NAME[c.type] +
          " · " +
          (tier === 3
            ? tr("Maximum level", "Nível máximo")
            : tr("Level ", "Nível ") +
              (tier + 1) +
              tr(" for 1 shell", " por 1 concha")),
      );
    }
    rail.classList.toggle("hud-armory-dock--collapsed", !expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    const mark = choosing && (placing || level > 0);
    ui.highlightArmory(choosing && !mark ? type : undefined);
    ui.sync(
      objective,
      objective
        ? {
            due: choosing,
            slow: false,
            hasTower: choosing && level > 0,
            placing,
            rotationRequired: false,
            placingOther: false,
            armoryExpanded: expanded,
            selected: false,
            upgradeMarker: null,
            coveredShells: 0,
          }
        : undefined,
      phase !== "end",
    );
    ui.setRangeHint(
      choosing && !placing && level === 0
        ? ""
        : tr(englishTips[m.doc.id][index], m.lessons[index].tip),
    );
    target.textContent = level ? "↑" : "+";
    field.highlight(selected, level + 1, mark ? target : undefined);
    target.hidden = !mark;
    el("statShells").textContent = choosing ? "1" : "0";
    el("waveProgressHost").hidden = false;
    el("waveProgressFraction").textContent =
      index + 1 + " / " + m.lessons.length;
    el("waveProgressTrack").setAttribute(
      "aria-valuemax",
      String(m.lessons.length),
    );
    el("waveProgressTrack").setAttribute("aria-valuenow", String(index + 1));
    waveBar(index + 1);
    el("waveProgressHost").dataset.waveState = active
      ? "started"
      : "preparation";
    el("waveProgressStatus").textContent = active
      ? tr("Spawning", "Surgindo")
      : tr("Preparation", "Preparação");
    el("wavePrepTimer").hidden = !ready;
    el("waveReleaseHost").hidden = !active;
    send.classList.toggle("wave-active", active);
    send.classList.toggle("tutorial-send-wave-target", ready);
    send.querySelector(".send-wave-btn__label")!.textContent = active
      ? tr("In combat", "Em combate")
      : tr("Send wave", "Enviar onda");
    health();
    syncSpeed();
    syncCamera();
  }
  function choose(t: Tower) {
    if (phase !== "build" || levels[t] >= 3 || (!m.free && selected !== t))
      return;
    selected = t;
    placing = true;
    field.overview();
    sync();
    target.focus({ preventScroll: true });
  }
  function build() {
    if (phase !== "build" || (!placing && !levels[selected])) return;
    const from = { ...levels };
    const level = ++levels[selected] as DefenseLevel;
    const defense = {
      type: defenseTypes[selected],
      position: m.sites[selected],
      level,
    };
    tutorial.record(level === 1 ? "build" : "upgrade", {
      ...defense,
      id: selected,
      targetMode: "first",
    });
    actions.push({ ...defense, action: level === 1 ? "place" : "upgrade" });
    stats.shellsSpent++;
    if (level === 1) stats.defensesBuilt++;
    else stats.upgrades++;
    field.deploy(index, from, levels);
    placing = false;
    phase = "ready";
    time = 0;
    sync();
  }
  function plan() {
    const preferred = m.lessons[index].tower;
    selected =
      levels[preferred] < 3
        ? preferred
        : (towers.find((t) => levels[t] < 3) ?? preferred);
    prep = doc.waves[index].prepTime;
    placing = false;
    taken = 0;
    phase = "build";
    if (levels[selected] === 3) {
      field.deploy(index, levels, levels);
      time = 0;
      phase = "ready";
    }
    field.overview();
    sync();
  }
  function launch() {
    if (phase !== "ready" || paused) return;
    phase = "fight";
    if (automatic) field.inspect(selected);
    sync();
  }
  function finish(won: boolean) {
    phase = "end";
    sync();
    settings.close();
    const out = won ? "win" : "lose";
    nav.onResult?.(out, actions);
    const victory = won ? nav.onVictory?.(0) : undefined;
    presentMatchResult(
      dialog,
      { ...nav, returnToDescent: false },
      abort.signal,
      {
        out,
        victory,
        name: doc.name,
        waves: m.lessons.length,
        wavesCleared: index + Number(won),
        hp,
        maxHp: hull,
        shells: 0,
        stats,
      },
    );
  }
  function tick(dt: number) {
    ambient += dt;
    if (phase === "ready") {
      if (time < 1) {
        time = Math.min(1, time + dt);
        field.advance(time);
      }
      prep = Math.max(0, prep - dt * rate);
      const text = "00:" + String(Math.ceil(prep)).padStart(2, "0");
      if (el("wavePrepTimer").textContent !== text)
        el("wavePrepTimer").textContent = text;
      if (!prep) launch();
    } else if (phase === "fight") {
      time += dt * rate;
      const { damage, done, lastSpawn } = field.advance(time);
      if (damage !== taken) {
        hp = Math.max(0, hp - damage + taken);
        taken = damage;
        health();
      }
      const pct = Math.min(100, Math.floor((time / lastSpawn) * 100));
      const release = el("waveReleaseBar");
      if (release.getAttribute("aria-valuenow") !== String(pct)) {
        release.setAttribute("aria-valuenow", String(pct));
        el("waveReleaseFill").style.width = pct + "%";
        el("waveReleasePct").textContent = pct + "%";
        if (pct === 100) {
          el("waveProgressStatus").textContent = tr("Clearing", "Limpando");
          el("waveProgressHost").dataset.waveState = "passed";
        }
      }
      if (done || !hp) {
        const result = field.waveStats();
        for (const key of Object.keys(result) as (keyof typeof result)[])
          stats[key] += result[key];
        if (!hp || index === m.lessons.length - 1) finish(hp > 0);
        else {
          index++;
          plan();
        }
      }
    }
  }
  function render() {
    field.draw(
      time,
      ambient,
      phase === "fight",
      phase === "build" || phase === "ready"
        ? m.lessons[index].lanes
        : undefined,
    );
    ui.positionTarget(
      phase === "build" && (placing || levels[selected])
        ? field.anchor(...m.sites[selected])
        : undefined,
      field.camera,
    );
    preview.sync(
      phase === "build" || phase === "ready" ? doc.waves[index] : undefined,
      prep,
      field.camera,
      placing,
    );
  }
  function loop(now: number) {
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    if (
      !paused &&
      !document.hidden &&
      !el("quitDialog").classList.contains("visible")
    )
      tick(dt);
    render();
    if (phase !== "end") frame = requestAnimationFrame(loop);
  }
  for (const c of cards)
    c.card.addEventListener("click", () => choose(c.t), opts);
  toggle.addEventListener(
    "click",
    () => {
      expanded = !expanded;
      sync();
    },
    opts,
  );
  send.addEventListener("click", launch, opts);
  pause.addEventListener(
    "click",
    () => {
      paused = !paused;
      syncSpeed();
    },
    opts,
  );
  speed.addEventListener(
    "change",
    () => {
      paused = !Number(speed.value);
      if (!paused) rate = Number(speed.value);
      syncSpeed();
    },
    opts,
  );
  repair.addEventListener(
    "click",
    () => {
      repaired = true;
      hp = Math.min(hull, hp + 18);
      health();
    },
    opts,
  );
  button("rotateMapCamera").addEventListener("click", field.rotate, opts);
  auto.addEventListener(
    "click",
    () => {
      automatic = !automatic;
      syncCamera();
      if (automatic && phase === "fight") field.inspect(selected);
      else field.overview();
    },
    opts,
  );
  button("overlayBtnNext").addEventListener("click", nav.nextMap, opts);
  button("overlayBtnMenu").addEventListener("click", nav.menu, opts);
  button("overlayBtnRetry").addEventListener("click", nav.retry, opts);
  dialog.addEventListener("cancel", (event) => event.preventDefault(), opts);
  screen.addEventListener(
    "keydown",
    (event) => {
      if (
        event.target instanceof HTMLSelectElement ||
        settings.open ||
        dialog.open ||
        event.altKey ||
        event.metaKey ||
        event.ctrlKey
      )
        return;
      if (event.key === "Escape" && placing) {
        placing = false;
        sync();
      } else if (event.key.toLowerCase() === "r") field.rotate();
      else if (cards[Number(event.key) - 1])
        cards[Number(event.key) - 1].card.click();
      else if (
        (event.key === " " || event.key === "Enter") &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        if (phase === "ready") launch();
        else if (phase === "build") {
          if (placing || levels[selected]) build();
          else choose(selected);
        }
      }
    },
    opts,
  );
  plan();
  return {
    prepareReveal: async () => {
      render();
    },
    start: () => {
      if (!frame) frame = requestAnimationFrame(loop);
    },
    dispose() {
      cancelAnimationFrame(frame);
      abort.abort();
      dialog.close();
      preview.dispose();
      ui.dispose();
      field.dispose();
      repair.remove();
      grid.replaceChildren();
      delete screen.dataset.tutorialPhase;
    },
  };
}

const englishTips: Record<string, string[]> = {
  v2_tutorial_01_first_spark: [
    "Cover both stretches of the bend. Lightning jumps between nearby Stoneclaws.",
    "Raise the core for two discharges per cycle.",
    "The red ring means three discharges. Each arc can hit up to six walkers.",
  ],
  v2_tutorial_03_bubble_narrows: [
    "Razor Eels swim above the lightning. The gun fires down so the bubbles rise into them.",
    "The gun prioritizes eels. Cover the other lane with Arc Spine.",
    "The gun switches targets when enough bubbles are in flight. Each impact can hit three neighboring walkers.",
  ],
  v2_tutorial_04_resonant_bend: [
    "The pulse throws Stoneclaws into the air. An echo follows.",
    "Stars mark stunned enemies. Arc Spine hits them when they land.",
    "Bubbles track eels even when they drift off their route.",
    "A wider pulse pushes eels away. They swim back once the stun wears off.",
    "Eels recover at different times. Add barrels to catch them before they escape.",
    "Watch the ground rise as the strongest pulse spreads.",
  ],
  v2_tutorial_06_citadel_crossroads: [
    "Spend one shell per wave. Arc Spine covers the northern bend.",
    "Eels from the east cost six health each. Cover them with bubbles.",
    "The press protects the last bend in the west.",
    "Extra barrels cover both south and east.",
    "Chain lightning through the northern and western columns.",
    "Five eels approach from the south. Catch the last one with the western pulse.",
    "All six barrels can fire at level three.",
    "Three discharges help against stronger Stoneclaws.",
    "All four lanes are open. Finish the last upgrade.",
    "Hold all four walls. Repair once for up to 18 health.",
  ],
};
