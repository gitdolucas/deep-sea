import { installLanguageSelector, translateStaticDocument, tr } from "../i18n/runtime.js";
import terracedTrench from "../../data/maps/terraced-trench.json" with { type: "json" };
import trenchTraverse from "../../data/maps/trench-traverse.json" with { type: "json" };
import { logLevelResult } from "../analytics.js";
import { ARMOR_TRIAL_MAP } from "../game/armor-trial-map.js";
import { CRACA_DEMO_MAP } from "../game/craca-demo-map.js";
import { isValidMapDocument, validateMapDocument } from "../game/map-validation.js";
import type { MapDocument } from "../game/map-types.js";
import { GameApp, type MissionEndNavigation } from "./GameApp.js";
import { loadSceneAssets } from "./scene-assets.js";
import { CAMPAIGNS, NIGHTMARE_LEVELS, NORMAL_LEVELS, campaignForDifficulty } from "./levels.js";
import {
  hasCompletedTutorial,
  tutorialProgress,
  hasSeenTutorialLesson,
  markTutorialLessonSeen,
  TUTORIAL_LEVELS as V2_TUTORIAL_LEVELS,
  TUTORIAL_TIDEHEART_MISSION_ID,
} from "./tutorial-levels.js";
import { legacyTutorialLevels } from "./legacy-tutorial-levels.js";
import { DescentMenu, type DescentMenuOptions } from "./descent-menu.js";
import { hasClearedTrail, loadClearedMissions, markMissionCleared } from "./campaign-progress.js";
import { CampaignShop } from "./campaign-shop.js";
import { CampaignSupplies, SHOP_SHELLS_PARAM, createShopTestSupplies, parseShopShells } from "./campaign-supplies.js";
import { loadLocalMap, loadMapPlaytest, submitMapPlaytestVictory } from "./map-builder-storage.js";
import { shouldMountBubbleAttackFxLeva } from "./bubble-attack-fx-tuning.js";
import { shouldMountCannonDnaHelixLeva } from "./cannon-dna-helix-tuning.js";
import { shouldMountInkVeilLeva } from "./ink-veil-tuning.js";
import "./match-result.css";

if (shouldMountInkVeilLeva()) {
  void import("./mount-ink-veil-leva.js").then((m) => m.mountInkVeilLeva());
}

if (shouldMountBubbleAttackFxLeva()) {
  void import("./mount-bubble-attack-fx-leva.js").then((m) =>
    m.mountBubbleAttackFxLeva(),
  );
}

if (shouldMountCannonDnaHelixLeva()) {
  void import("./mount-cannon-dna-helix-leva.js").then((m) =>
    m.mountCannonDnaHelixLeva(),
  );
}

translateStaticDocument();
installLanguageSelector(document.querySelector<HTMLElement>(".descent__topbar-end")!);

const PLAYTEST_SESSION_KEY = "deepSeaPlaytestMap";

const TRAIL_DESCRIPTIONS = {
  tutorial: tr("Learn to read enemy routes, build your defenses, and hold the Citadel.", "Aprenda a entender as rotas inimigas, construir defesas e proteger a Cidadela."),
  normal: tr("Defend the Citadel across three depth zones as new enemies and branching routes test your defenses.", "Defenda a Cidadela em três zonas de profundidade contra novos inimigos e rotas ramificadas."),
  hard: tr("Hold split routes against tougher waves. Plan where to spend your shells before the pressure builds.", "Defenda rotas divididas contra ondas mais fortes. Planeje onde gastar suas conchas."),
  nightmare: tr("Face all four enemy variants in the deepest waters, where every breach threatens the Citadel.", "Enfrente as quatro variantes inimigas nas águas mais profundas, onde cada invasão ameaça a Cidadela."),
};
const params = new URLSearchParams(location.search);
const legacyPreview = import.meta.env.DEV && params.get("legacyTutorial") === "1";
const TUTORIAL_LEVELS = legacyPreview ? legacyTutorialLevels() : V2_TUTORIAL_LEVELS;
const TUTORIAL_HREF = legacyPreview ? "/tutorial/?legacyTutorial=1" : "/tutorial/";
const shopShells = parseShopShells(params.get(SHOP_SHELLS_PARAM));
const clearedAtLoad = tutorialProgress(loadClearedMissions());
const tutorialComplete = hasCompletedTutorial(clearedAtLoad);
const mapPlaytestId = params.get("mapPlaytest");
const localMapId = params.get("customMap");
const multilevel = params.get("multilevel");
const pilotMap = multilevel === "1" ? terracedTrench : multilevel === "trench" ? trenchTraverse : undefined;
const cameraDemo = params.get("cameraDemo");
const hasCameraDemo = cameraDemo === "single" || cameraDemo === "multi" || cameraDemo === "sequence";
const standalone = hasCameraDemo || mapPlaytestId !== null || localMapId !== null || Boolean(pilotMap) ||
  ["playtest", "armor", "craca"].some((key) => params.get(key) === "1");
const tutorialPath = ["/tutorial", "/tutorial/", "/tutorial/index.html"].includes(location.pathname);
const resumeCampaign = tutorialPath && params.get("start") === "1" && tutorialComplete && !standalone
  ? CAMPAIGNS.find(({ levels }) => !hasClearedTrail(levels, clearedAtLoad)) ?? CAMPAIGNS.at(-1)
  : undefined;
if (resumeCampaign) history.replaceState(history.state, "", withShopShells(resumeCampaign.href));
const tutorial = (tutorialPath && !resumeCampaign) ||
  (!params.has("difficulty") && !tutorialComplete && !standalone);
const selectedCampaign = resumeCampaign ?? campaignForDifficulty(params.get("difficulty"));
const activeTrail = tutorial ? "tutorial" : selectedCampaign.difficulty;
const trails = [
  { difficulty: "tutorial", label: "Tutorial", href: TUTORIAL_HREF, levels: TUTORIAL_LEVELS },
  ...CAMPAIGNS,
].map((trail) => ({ ...trail, href: withShopShells(trail.href) }));

function withShopShells(href: string): string {
  if (shopShells === undefined) return href;
  const url = new URL(href, location.origin);
  url.searchParams.set(SHOP_SHELLS_PARAM, String(shopShells));
  return `${url.pathname}${url.search}${url.hash}`;
}

function completedTrail(trail: (typeof trails)[number], cleared: ReadonlySet<string>) {
  return trail.difficulty === "tutorial" ? hasCompletedTutorial(cleared) : hasClearedTrail(trail.levels, cleared);
}

function trailPrerequisites(cleared: ReadonlySet<string>) {
  const prerequisites = new Map<string, NonNullable<DescentMenuOptions["prerequisite"]>>();
  let firstIncomplete: (typeof trails)[number] | undefined;
  let previousTrail: (typeof trails)[number] = trails[0];
  for (const trail of trails) {
    if (firstIncomplete) {
      prerequisites.set(trail.difficulty, {
        href: firstIncomplete.href,
        label: firstIncomplete.label,
        message: tr(`Complete ${previousTrail.label} to unlock.`, `Conclua ${previousTrail.label} para desbloquear.`),
      });
    } else if (!completedTrail(trail, cleared)) {
      firstIncomplete = trail;
    }
    previousTrail = trail;
  }
  return prerequisites;
}

const prerequisite = trailPrerequisites(clearedAtLoad).get(activeTrail);

/** Captured on first load so playtest return survives any later `history` tweaks. */
const MAP_BUILDER_PLAYTEST_RETURN =
  !tutorial && params.get("mapBuilderReturn") === "1";

type BuilderMission = { playtestId?: string };

function returnToBuilder(result?: "volta" | "vitoria" | "erro"): void {
  window.location.assign(result ? `/map-builder.html?teste=${result}` : "/map-builder.html");
}

function takePlaytestDocument(): MapDocument | null {
  try {
    if (params.get("playtest") !== "1") return null;
    const raw = localStorage.getItem(PLAYTEST_SESSION_KEY);
    if (!raw) return null;
    localStorage.removeItem(PLAYTEST_SESSION_KEY);
    const parsed = JSON.parse(raw) as unknown;
    if (validateMapDocument(parsed).length > 0) return null;
    return parsed as MapDocument;
  } catch {
    return null;
  }
}

const mainMenu = document.getElementById("mainMenu");
const supplies = shopShells === undefined ? new CampaignSupplies() : createShopTestSupplies(shopShells);
const shop = mainMenu ? new CampaignShop(supplies) : null;
document.querySelector<HTMLAnchorElement>("#overlayLinkCampaign")?.setAttribute("href", withShopShells("/play"));
const gameScreen = document.getElementById("gameScreen");
const gameMount = document.getElementById("gameMount");
const btnMainMenu = document.getElementById("btnMainMenu");
const quitDialog = document.getElementById("quitDialog");
const quitConfirmYes = document.getElementById("quitConfirmYes");
const quitConfirmNo = document.getElementById("quitConfirmNo");
const cracaDemoControls = document.getElementById("cracaDemoControls");
const skipToContent = document.getElementById(
  "skipToContent",
) as HTMLAnchorElement | null;

mainMenu?.setAttribute("data-trail", activeTrail);
const trailTitle = tutorial ? "Tutorial" : selectedCampaign.label;
document.title = `${pilotMap?.name ?? trailTitle} · Deep Abyss`;
for (const [id, copy] of Object.entries({
  mainMenuTitle: trailTitle,
  mainMenuTagline: TRAIL_DESCRIPTIONS[activeTrail],
  descentTrailName: trailTitle,
  descentTrailRequirement: prerequisite?.message ?? "",
})) {
  const element = document.getElementById(id);
  if (element) element.textContent = copy;
}

function updateTrailLinks(cleared: ReadonlySet<string>): void {
  const prerequisites = trailPrerequisites(cleared);
  for (const trail of trails) {
    const { difficulty, href } = trail;
    const link = mainMenu?.querySelector<HTMLAnchorElement>(`[data-trail-link="${difficulty}"]`);
    if (!link) continue;
    const lock = prerequisites.get(difficulty);
    const completed = completedTrail(trail, cleared);
    if (difficulty === activeTrail) link.setAttribute("aria-current", "page");
    const icon = link.querySelector(".descent__trail-badge use");
    if (lock) {
      icon?.setAttribute("href", "#trailLocked");
      link.removeAttribute("href");
      link.setAttribute("aria-disabled", "true");
      link.setAttribute("aria-description", lock.message);
      link.title = lock.message;
      link.tabIndex = 0;
    } else {
      icon?.setAttribute("href", completed ? "#trailCheck" : "#trailUnlocked");
      link.href = href;
      link.removeAttribute("aria-disabled");
      link.setAttribute("aria-description", completed ? tr("Completed.", "Concluído.") : tr("Unlocked.", "Desbloqueado."));
      link.removeAttribute("title");
      link.removeAttribute("tabindex");
    }
    link.classList.toggle("is-completed", completed && !lock);
  }
}

updateTrailLinks(clearedAtLoad);

function syncSkipLinkTarget(): void {
  if (!skipToContent) return;
  const menuVisible = mainMenu?.classList.contains("visible") ?? false;
  const gameVisible = Boolean(
    gameScreen && !gameScreen.hasAttribute("hidden"),
  );
  if (gameVisible && !menuVisible) {
    skipToContent.href = "#gameScreen";
    skipToContent.textContent = tr("Skip to game", "Ir para o jogo");
  } else {
    skipToContent.href = "#mainMenu";
    skipToContent.textContent = tr("Skip to main menu", "Ir para o menu principal");
  }
}

skipToContent?.addEventListener("click", () => {
  const hash = new URL(skipToContent.href).hash;
  const el = hash ? document.querySelector<HTMLElement>(hash) : null;
  if (!el) return;
  window.requestAnimationFrame(() => {
    el.focus({ preventScroll: false });
  });
});

type MissionApp = Pick<GameApp, "start" | "dispose" | "prepareReveal"> & Partial<Pick<GameApp, "focusDefense">>;
let app: MissionApp | null = null;
let missionRequest = 0;
let winningMissionId: string | undefined;
let advanceToHard = false;
/** Map for the active run (retry / nav); set whenever a mission starts. */
let activeMissionDoc: MapDocument | null = null;
let activeBuilderMission: BuilderMission | undefined;

const trailLevels = tutorial ? TUTORIAL_LEVELS : selectedCampaign.levels;
const descent = mainMenu
  ? new DescentMenu({
      root: mainMenu,
      levels: trailLevels,
      tutorial,
      sequential: tutorial || selectedCampaign.sequential,
      zones: tutorial ? 1 : selectedCampaign.zones,
      prerequisite,
      onDive: (doc) => startMission(doc, { campaign: true, keepMenu: true }),
      onReveal: () => app?.start({ showMissionTip: tutorial }),
      onHidden: () => {
        if (gameScreen) gameScreen.inert = false;
        syncSkipLinkTarget();
        gameScreen?.focus({ preventScroll: true });
      },
    })
  : null;

syncSkipLinkTarget();

function buildMissionEndNav(campaign: boolean, builder?: BuilderMission, autoReturnOnVictory = false): MissionEndNavigation {
  const doc = activeMissionDoc;
  if (!doc) {
    return {
      retry: () => {},
      nextMap: () => {},
      menu: () => showMainMenu(),
      hasNextMap: false,
    };
  }
  const levels = campaign ? trailLevels : NIGHTMARE_LEVELS;
  const idx = builder ? -1 : levels.findIndex((level) => level.id === doc.id);
  const hasNext = idx >= 0 && idx < levels.length - 1;
  const playtestId = builder?.playtestId;
  return {
    retry: () => void startMission(doc, { campaign, builder, autoReturnOnVictory }),
    nextMap: () => {
      if (!gameMount || idx < 0) return;
      const next = levels[idx + 1];
      if (!next) return;
      void startMission(next.document, { campaign });
    },
    menu: () => showMainMenu(),
    hasNextMap: hasNext,
    onResult: campaign ? (outcome, defenseActions) => {
      logLevelResult(doc.id, activeTrail, outcome, defenseActions);
    } : undefined,
    onVictory: campaign ? (shellsLeft) => {
      markMissionCleared(doc.id);
      updateTrailLinks(loadClearedMissions());
      winningMissionId = doc.id;
      advanceToHard = !tutorial && selectedCampaign.difficulty === "normal" &&
        idx === levels.length - 1 && hasClearedTrail(levels, loadClearedMissions());
      return {
        tutorialComplete: tutorial && idx === TUTORIAL_LEVELS.length - 1 && hasCompletedTutorial(),
        reward: supplies.recordVictory(doc.id, shellsLeft).then((reward) => {
          shop?.refresh();
          return reward;
        }),
      };
    } : undefined,
    spellsEnabled: campaign,
    returnToDescent: campaign,
    autoReturnOnVictory,
    fixedCombatStep: campaign || Boolean(builder) || doc.id === pilotMap?.id || hasCameraDemo,
    onTutorialStunLessonContinue: tutorial && campaign && !hasSeenTutorialLesson("stun")
      ? () => markTutorialLessonSeen("stun")
      : undefined,
    onTutorialArmorLessonContinue: tutorial && campaign && !hasSeenTutorialLesson("armor")
      ? () => markTutorialLessonSeen("armor")
      : undefined,
    onTutorialRangeLessonContinue: tutorial && campaign && doc.id === TUTORIAL_TIDEHEART_MISSION_ID && !hasSeenTutorialLesson("range")
      ? () => markTutorialLessonSeen("range")
      : undefined,
    returnToMapBuilder: builder || MAP_BUILDER_PLAYTEST_RETURN
      ? () => returnToBuilder(playtestId ? "volta" : undefined)
      : undefined,
    submitPlaytestVictory: playtestId
      ? () => {
          try {
            returnToBuilder(submitMapPlaytestVictory(sessionStorage, playtestId, doc) ? "vitoria" : "erro");
          } catch {
            returnToBuilder("erro");
          }
        }
      : undefined,
  };
}

function showMainMenu(): void {
  missionRequest++;
  const completedMission = winningMissionId;
  winningMissionId = undefined;
  const transitionToHard = advanceToHard;
  advanceToHard = false;
  hideQuitDialog();
  if (app) {
    app.dispose();
    app = null;
  }
  activeMissionDoc = null;
  activeBuilderMission = undefined;
  gameScreen?.removeAttribute("data-active-map");
  gameScreen?.removeAttribute("data-loading-tutorial");
  gameScreen?.setAttribute("hidden", "");
  if (gameScreen) gameScreen.inert = false;
  cracaDemoControls?.setAttribute("hidden", "");
  if (descent) descent.show(completedMission, !transitionToHard, transitionToHard ? () => {
    const hard = mainMenu?.querySelector<HTMLAnchorElement>('[data-trail-link="hard"]');
    if (!hard?.href || hard.getAttribute("aria-disabled") === "true") return;
    descent.transitionToTrail(hard.href);
  } : undefined);
  else mainMenu?.classList.add("visible");
  syncSkipLinkTarget();
  shop?.refresh();
}

function hideQuitDialog(): void {
  quitDialog?.classList.remove("visible");
}

function showQuitDialog(): void {
  const title = document.getElementById("quitDialogTitle");
  if (title) title.textContent = activeBuilderMission ? tr("Return to Map Builder?", "Voltar ao editor de mapas?") : tr("Return to main menu?", "Voltar ao menu principal?");
  if (quitConfirmYes) quitConfirmYes.textContent = activeBuilderMission ? tr("Back to Map Builder", "Voltar ao editor de mapas") : tr("Return to menu", "Voltar ao menu");
  quitDialog?.classList.add("visible");
  quitConfirmNo?.focus();
}

/**
 * Mount the mission. With `keepMenu` the Descent menu stays on top (its cloud covers
 * asset loading) and dissolves itself once this resolves `true`.
 */
async function startMission(
  doc: MapDocument,
  opts: {
    keepMenu?: boolean;
    campaign?: boolean;
    builder?: BuilderMission;
    citadelOpening?: boolean;
    autoReturnOnVictory?: boolean;
  } = {},
): Promise<boolean> {
  if (!gameMount || (opts.campaign && prerequisite)) return false;
  const campaignMission = opts.campaign && !tutorial;
  const playableDoc = campaignMission && doc.tutorialObjectives
    ? { ...doc, tutorialObjectives: undefined }
    : doc;
  const request = ++missionRequest;
  hideQuitDialog();
  winningMissionId = undefined;
  advanceToHard = false;
  activeMissionDoc = doc;
  activeBuilderMission = opts.builder;
  if (!opts.keepMenu) {
    if (descent) descent.hide();
    else mainMenu?.classList.remove("visible");
  }
  gameScreen?.removeAttribute("hidden");
  gameScreen?.setAttribute("data-active-map", doc.id);
  gameScreen?.toggleAttribute("data-loading-tutorial", opts.citadelOpening === true);
  if (gameScreen) gameScreen.inert = Boolean(opts.keepMenu);
  cracaDemoControls?.toggleAttribute("hidden", Boolean(opts.builder) || doc.id !== CRACA_DEMO_MAP.id);
  syncSkipLinkTarget();
  app?.dispose();
  app = null;
  try {
    const nav = buildMissionEndNav(Boolean(opts.campaign), opts.builder, opts.autoReturnOnVictory);
    let mission: MissionApp;
    if (tutorial && opts.campaign && !legacyPreview) {
      const { tutorialMission } = await import("./terrain-lab/academy-hud.js");
      if (request !== missionRequest) return false;
      const run = await tutorialMission(doc, gameMount, nav, () => request === missionRequest);
      if (!run) return false;
      mission = run;
    } else {
      const useTerrainKit = Boolean(playableDoc.terrain?.length);
      const assets = await loadSceneAssets(doc.waves, [], playableDoc.decorations, useTerrainKit);
      if (request !== missionRequest) return false;
      const game = new GameApp(playableDoc, gameMount, nav, ...assets);
      if (params.has("spellCapture")) {
        (window as Window & { __supplyCaptureGame?: GameApp }).__supplyCaptureGame = game;
      }
      mission = game;
    }
    app = mission;
    if (opts.keepMenu) await mission.prepareReveal();
    else {
      mission.start({ showMissionTip: !campaignMission, citadelOpening: opts.citadelOpening });
      gameScreen?.removeAttribute("data-loading-tutorial");
      if (opts.citadelOpening) gameScreen?.focus({ preventScroll: true });
    }
    return request === missionRequest;
  } catch (error) {
    if (request !== missionRequest) return false;
    console.error("Unable to start mission", error);
    app?.dispose();
    app = null;
    gameScreen?.removeAttribute("data-active-map");
    gameScreen?.setAttribute("hidden", "");
    if (!opts.keepMenu) showMainMenu();
    return false;
  }
}

cracaDemoControls?.addEventListener("click", (event) => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  const id = event.target.dataset.cracaDefense;
  if (id !== undefined) app?.focusDefense?.(id || null);
  if (event.target.id === "cracaDemoReplay") void startMission(CRACA_DEMO_MAP);
});

btnMainMenu?.addEventListener("click", () => {
  showQuitDialog();
});

quitConfirmNo?.addEventListener("click", () => {
  hideQuitDialog();
  btnMainMenu?.focus();
});

quitConfirmYes?.addEventListener("click", () => {
  hideQuitDialog();
  if (activeBuilderMission) returnToBuilder(activeBuilderMission.playtestId ? "volta" : undefined);
  else showMainMenu();
});

window.addEventListener(
  "keydown",
  (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    if (!quitDialog?.classList.contains("visible")) return;
    ev.preventDefault();
    ev.stopPropagation();
    hideQuitDialog();
    btnMainMenu?.focus();
  },
  true,
);

if (!tutorial) {
  const playtestDocument = takePlaytestDocument();
  if (mapPlaytestId !== null || localMapId !== null) {
    try {
      const doc = mapPlaytestId !== null ? loadMapPlaytest(sessionStorage, mapPlaytestId) :
        loadLocalMap(localStorage, localMapId!);
      if (doc) {
        void startMission(doc, { builder: { playtestId: mapPlaytestId ?? undefined } }).then((started) => {
          if (!started) returnToBuilder("erro");
        });
      } else returnToBuilder("erro");
    } catch {
      returnToBuilder("erro");
    }
  } else if (hasCameraDemo) {
    const map = NORMAL_LEVELS.find(({ id }) => id === "normal_02_split_shoals")!.document;
    const first = map.waves[0]!;
    const groups = first.groups.map((group) => ({ ...group, delay: 0 }));
    const waves = cameraDemo === "sequence" ? [
      { ...first, prepTime: 15, groups: groups.slice(0, 1) },
      { ...first, wave: first.wave + 1, prepTime: 8, groups: groups.slice(1) },
    ] : [{ ...first, prepTime: 15, groups: cameraDemo === "single" ? groups.slice(0, 1) : groups }];
    void startMission({
      ...map,
      id: `camera-demo-${cameraDemo}`,
      name: cameraDemo === "sequence" ? "Camera · Sequential fronts" :
        cameraDemo === "single" ? "Camera · Single wave" : "Camera · Simultaneous fronts",
      castle: { ...map.castle, hp: 36 },
      defenses: [
        { id: "camera-north", type: "vibration_zone", position: [3, 2], level: 1, targetMode: "first" },
        { id: "camera-east", type: "current_cannon", position: [13, 3], level: 1, targetMode: "last" },
        { id: "camera-citadel", type: "arc_spine", position: [6, 10], level: 1, targetMode: "last" },
      ],
      waves,
    });
  } else if (playtestDocument) {
    void startMission(playtestDocument);
  } else if (isValidMapDocument(pilotMap)) {
    void startMission(pilotMap);
  } else if (params.get("armor") === "1") {
    void startMission(ARMOR_TRIAL_MAP);
  } else if (params.get("craca") === "1") {
    void startMission(CRACA_DEMO_MAP);
  }
}

const firstTutorial = TUTORIAL_LEVELS[0];
if (tutorial && !standalone && params.get("start") === "1" && firstTutorial && !clearedAtLoad.has(firstTutorial.id)) {
  void startMission(firstTutorial.document, { campaign: true, citadelOpening: true, autoReturnOnVictory: true });
} else if (!pilotMap && !hasCameraDemo) {
  descent?.present();
}
