import {
  loadClearedMissions,
  markMissionCleared,
} from "../campaign-progress.js";
import { battlefield } from "./academy-scene.js";
import {
  blank,
  missions,
  hull,
  names,
  towers,
  type Tower,
} from "./academy-plan.js";

const el = (id: string) => document.getElementById(id)!;
const button = (id: string) => el(id) as HTMLButtonElement;
const action = button("action"),
  pin = button("pin"),
  repair = button("repair"),
  pause = button("pause"),
  retry = button("retry"),
  speed = button("speed");
const cleared = loadClearedMissions();
const next = missions.findIndex((m) => !cleared.has(m.doc.id));
const requested =
  Number(new URLSearchParams(location.search).get("mission")) - 1;
const unlocked = next < 0 ? missions.length - 1 : next;
const number =
  missions[requested] && requested <= unlocked ? requested : Math.max(0, next);
const mission = missions[number];
const url = (i: number) => "/tutorial-v2.html?mission=" + (i + 1);
function navigation() {
  const nav = document.querySelector("nav")!;
  nav.replaceChildren();
  let locked = false;
  missions.forEach((m, i) => {
    const item = document.createElement(locked ? "button" : "a");
    if (item instanceof HTMLAnchorElement) item.href = url(i);
    else item.disabled = true;
    item.title = m.doc.name;
    item.textContent = (cleared.has(m.doc.id) ? "✓ " : "") + "0" + (i + 1);
    if (i === number) item.setAttribute("aria-current", "step");
    nav.append(item);
    if (!cleared.has(m.doc.id)) locked = true;
  });
}
navigation();
el("title").textContent = mission.doc.name;
const levels = blank();
let index = 0,
  life = hull,
  usedRepair = false;
type Phase = "build" | "ready" | "fight" | "won" | "lost";
let phase: Phase = "build",
  selected: Tower = "arc",
  time = 0,
  ambient = 0,
  speedup = 1,
  paused = false;
function health() {
  el("hp").textContent = life + " / " + hull;
  (el("bar") as HTMLMeterElement).value = life;
  repair.hidden =
    phase === "lost" || phase === "won" || usedRepair || life === hull;
}
health();
async function start() {
  const field = await battlefield(document.querySelector("canvas")!, mission);
  button("overview").onclick = field.overview;
  button("inspect").onclick = () => field.inspect(selected);
  const choices = el("choices");
  function show() {
    const lesson = mission.lessons[index];
    const building = phase === "build",
      fighting = phase === "fight";
    const nextLevel = levels[selected] + 1;
    const upgrade = levels[selected] > 0;
    health();
    document.body.dataset.phase = phase;
    el("progress").textContent =
      "Onda " +
      (index + 1) +
      " / " +
      mission.lessons.length +
      "  ·  " +
      (building ? "1 concha" : fighting ? "Em combate" : "Defesa pronta");
    el("forecast").textContent = [
      lesson.walkers && lesson.walkers + " Stoneclaws",
      lesson.eels && lesson.eels + " Razor Eels",
    ]
      .filter(Boolean)
      .join("   +   ");
    el("goal").textContent =
      names[selected] + " · Nível " + (building ? nextLevel : levels[selected]);
    el("tip").textContent = lesson.tip;
    choices.hidden = !building || !mission.free;
    choices.replaceChildren();
    if (!choices.hidden)
      for (const t of towers) {
        const pick = document.createElement("button");
        pick.textContent = names[t] + " · " + levels[t];
        pick.disabled = levels[t] === 3;
        pick.setAttribute("aria-pressed", String(selected === t));
        pick.onclick = () => {
          selected = t;
          field.overview();
          show();
        };
        choices.append(pick);
      }
    pause.disabled = !fighting;
    action.disabled = fighting;
    action.textContent = building
      ? (upgrade ? "Melhorar" : "Construir") + " " + names[selected]
      : "Iniciar onda " + (index + 1);
    pin.hidden = !building;
    pin.textContent = upgrade ? "↑" : "+";
    pin.setAttribute("aria-label", action.textContent + " no mapa");
    field.highlight(selected, nextLevel, building ? pin : undefined);
  }
  function deploy() {
    const from = { ...levels };
    if (phase === "build") levels[selected]++;
    time = 0;
    field.deploy(index, from, levels);
    phase = "ready";
    show();
  }
  function plan() {
    field.overview();
    const preferred = mission.lessons[index].tower;
    selected =
      levels[preferred] < 3
        ? preferred
        : (towers.find((t) => levels[t] < 3) ?? preferred);
    phase = "build";
    if (levels[selected] === 3) {
      phase = "ready";
      deploy();
    } else show();
  }
  function finish(won: boolean) {
    phase = won ? "won" : "lost";
    document.body.dataset.phase = phase;
    const last = number === missions.length - 1;
    if (won) {
      markMissionCleared(mission.doc.id);
      cleared.add(mission.doc.id);
      navigation();
    }
    const completed = missions.every((m) => cleared.has(m.doc.id));
    el("progress").textContent = won
      ? "Missão concluída"
      : "Cidadela destruída";
    el("goal").textContent = won
      ? completed && last
        ? "Tutorial concluído"
        : "Cidadela protegida"
      : "Reagrupe suas defesas";
    el("tip").textContent = won
      ? "Você resistiu a " +
        mission.lessons.length +
        " ondas com " +
        life +
        " de integridade."
      : "Priorize bolhas contra enguias e descargas contra grupos. Use o reparo uma vez por missão para recuperar até 18 pontos.";
    action.disabled = false;
    pause.disabled = true;
    repair.hidden = true;
    retry.hidden = !won;
    action.textContent = !won
      ? "Tentar novamente"
      : !last
        ? "Próxima missão"
        : completed
          ? "Jogar campanha"
          : "Voltar às missões";
  }
  function activate() {
    switch (phase) {
      case "build":
        deploy();
        break;
      case "ready":
        phase = "fight";
        show();
        break;
      case "won":
        location.assign(
          number + 1 < missions.length
            ? url(number + 1)
            : missions.every((m) => cleared.has(m.doc.id))
              ? "/play"
              : "/tutorial-v2.html",
        );
        break;
      case "lost":
        location.assign(url(number));
        break;
    }
  }
  action.onclick = activate;
  pin.onclick = activate;
  retry.onclick = () => location.assign(url(number));
  speed.onclick = () => {
    speedup = speedup === 4 ? 1 : speedup * 2;
    speed.textContent = speedup + "×";
  };
  pause.onclick = () => {
    paused = !paused;
    pause.textContent = paused ? "Retomar" : "Pausar";
    repair.disabled = paused;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && phase === "fight" && !paused) pause.click();
  });
  repair.onclick = () => {
    usedRepair = true;
    life = Math.min(hull, life + 18);
    health();
  };
  let last = performance.now(),
    taken = 0;
  function frame(now: number) {
    const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
    last = now;
    if (!paused) {
      ambient += dt;
      if (phase === "fight") {
        time += dt * speedup;
        const { done, damage, kills } = field.advance(time);
        if (damage !== taken) {
          life = Math.max(0, life - (damage - taken));
          taken = damage;
          health();
        }
        const w = mission.lessons[index];
        const text = kills + " / " + (w.walkers + w.eels) + " abatidos";
        if (action.textContent !== text) action.textContent = text;
        if (!life) finish(false);
        else if (done) {
          taken = 0;
          if (index + 1 === mission.lessons.length) finish(true);
          else {
            index++;
            plan();
          }
        }
      } else if (phase === "ready" && time < 1) {
        time = Math.min(1, time + dt);
        field.advance(time);
      }
    }
    field.draw(
      time,
      ambient,
      phase === "fight",
      phase === "build" || phase === "ready"
        ? mission.lessons[index].lanes
        : undefined,
    );
  }
  plan();
  action.disabled = false;
  function loop(now: number) {
    frame(now);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
start().catch((error) => {
  console.error(error);
  el("goal").textContent = "Não foi possível abrir o recife.";
  el("tip").textContent =
    "Verifique se o WebGL está ativo e recarregue a página.";
  action.disabled = false;
  action.textContent = "Recarregar";
  action.onclick = () => location.reload();
});
