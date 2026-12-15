import { ARMOR_TRIAL_MAP } from "../game/armor-trial-map.js";
import { MINIMAL_MAP_DOCUMENT } from "../game/minimal-map-document.js";
import { CRACA_DEMO_MAP } from "../game/craca-demo-map.js";
import { validateMapDocument } from "../game/map-validation.js";
import type { MapDocument } from "../game/map-types.js";
import { GameApp, type MissionEndNavigation } from "./GameApp.js";
import { loadSceneAssets } from "./scene-assets.js";
import { LEVELS, type LevelEntry } from "./levels.js";
import {
  hasCompletedTutorial,
  hasSeenTutorialArmorLesson,
  markTutorialArmorLessonSeen,
  TUTORIAL_LEVELS,
} from "./tutorial-levels.js";
import { DescentMenu } from "./descent-menu.js";
import { markMissionCleared } from "./campaign-progress.js";
import { shouldMountBubbleAttackFxLeva } from "./bubble-attack-fx-tuning.js";
import { shouldMountCannonDnaHelixLeva } from "./cannon-dna-helix-tuning.js";
import { shouldMountInkVeilLeva } from "./ink-veil-tuning.js";
import "./tutorial-complete.css";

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

const PLAYTEST_SESSION_KEY = "deepSeaPlaytestMap";
const TUTORIAL_COMPLETE_DISPLAY_MS = 6500;
const tutorial = ["/tutorial", "/tutorial/", "/tutorial/index.html"].includes(location.pathname);
const campaignLocked = !tutorial && !hasCompletedTutorial();

/** Captured on first load so playtest return survives any later `history` tweaks. */
const MAP_BUILDER_PLAYTEST_RETURN =
  !tutorial && new URLSearchParams(location.search).get("mapBuilderReturn") === "1";

function takePlaytestDocument(): MapDocument | null {
  try {
    const params = new URLSearchParams(location.search);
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
const gameScreen = document.getElementById("gameScreen");
const gameMount = document.getElementById("gameMount");
const btnMainMenu = document.getElementById("btnMainMenu");
const quitDialog = document.getElementById("quitDialog");
const quitConfirmYes = document.getElementById("quitConfirmYes");
const quitConfirmNo = document.getElementById("quitConfirmNo");
const cracaDemoControls = document.getElementById("cracaDemoControls");
const tutorialComplete = document.querySelector<HTMLDialogElement>("#tutorialComplete");
const skipToContent = document.getElementById(
  "skipToContent",
) as HTMLAnchorElement | null;

if (tutorial) {
  document.title = "Tutorial · Deep Abyss";
  mainMenu?.setAttribute("data-trail", "tutorial");
  for (const [id, text] of Object.entries({
    mainMenuEyebrow: "Deep Abyss · Training",
    mainMenuTitle: "Tutorial",
    mainMenuTagline: "Read the routes, place your defenses, and protect the Citadel.",
    descentTrailName: "Tutorial",
  })) {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
  }
  const trailLink = document.querySelector<HTMLAnchorElement>("#descentTrailLink");
  if (trailLink) {
    trailLink.href = "/";
    trailLink.textContent = "Back to campaign";
  }
} else if (campaignLocked) {
  const tagline = document.getElementById("mainMenuTagline");
  if (tagline) tagline.textContent = "Complete the tutorial to unlock the campaign.";
}

function syncSkipLinkTarget(): void {
  if (!skipToContent) return;
  const menuVisible = mainMenu?.classList.contains("visible") ?? false;
  const gameVisible = Boolean(
    gameScreen && !gameScreen.hasAttribute("hidden"),
  );
  if (gameVisible && !menuVisible) {
    skipToContent.href = "#gameScreen";
    skipToContent.textContent = "Skip to game";
  } else {
    skipToContent.href = "#mainMenu";
    skipToContent.textContent = "Skip to main menu";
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

let app: GameApp | null = null;
let missionRequest = 0;
let victoryReturnTimer: number | undefined;
let winningMissionId: string | undefined;
/** Map for the active run (retry / nav); set whenever a mission starts. */
let activeMissionDoc: MapDocument | null = null;

/** Campaign shown on the Descent trail (placeholder map when no levels are bundled). */
const CAMPAIGN: readonly LevelEntry[] =
  LEVELS.length > 0
    ? LEVELS
    : [
        {
          id: MINIMAL_MAP_DOCUMENT.id,
          name: MINIMAL_MAP_DOCUMENT.name,
          document: MINIMAL_MAP_DOCUMENT,
        },
      ];

const trailLevels = tutorial ? TUTORIAL_LEVELS : CAMPAIGN;
const descent = mainMenu
  ? new DescentMenu({
      root: mainMenu,
      levels: trailLevels,
      tutorial,
      tutorialToUnlock: campaignLocked ? "/tutorial/" : undefined,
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

function returnToCampaign(): void {
  window.clearTimeout(victoryReturnTimer);
  window.location.replace("/");
}

tutorialComplete?.addEventListener("cancel", (event) => {
  event.preventDefault();
  returnToCampaign();
});

tutorialComplete?.querySelector("a")?.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  returnToCampaign();
});

function buildMissionEndNav(campaign: boolean): MissionEndNavigation {
  const doc = activeMissionDoc;
  if (!doc) {
    return {
      retry: () => {},
      nextMap: () => {},
      menu: () => showMainMenu(),
      hasNextMap: false,
    };
  }
  const levels = campaign ? trailLevels : LEVELS;
  const idx = levels.findIndex((level) => level.id === doc.id);
  const hasNext = idx >= 0 && idx < levels.length - 1;
  return {
    retry: () => {
      void startMission(doc, { campaign });
    },
    nextMap: () => {
      if (!gameMount || idx < 0) return;
      const next = levels[idx + 1];
      if (!next) return;
      void startMission(next.document, { campaign });
    },
    menu: () => showMainMenu(),
    hasNextMap: hasNext,
    onVictory: campaign ? () => {
      markMissionCleared(doc.id);
      if (tutorial && idx === TUTORIAL_LEVELS.length - 1 && hasCompletedTutorial() && tutorialComplete) {
        hideQuitDialog();
        tutorialComplete.showModal();
        victoryReturnTimer = window.setTimeout(returnToCampaign, TUTORIAL_COMPLETE_DISPLAY_MS);
        return true;
      }
      winningMissionId = doc.id;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      victoryReturnTimer = window.setTimeout(showMainMenu, reduceMotion ? 450 : 1300);
    } : undefined,
    returnAfterVictory: campaign,
    fixedCombatStep: campaign,
    onTutorialArmorLessonContinue: tutorial && campaign && !hasSeenTutorialArmorLesson()
      ? markTutorialArmorLessonSeen
      : undefined,
    returnToMapBuilder: MAP_BUILDER_PLAYTEST_RETURN
      ? () => {
          window.location.assign("/map-builder.html?restore=1");
        }
      : undefined,
  };
}

function showMainMenu(): void {
  missionRequest++;
  window.clearTimeout(victoryReturnTimer);
  tutorialComplete?.close();
  const completedMission = winningMissionId;
  winningMissionId = undefined;
  hideQuitDialog();
  if (app) {
    app.dispose();
    app = null;
  }
  activeMissionDoc = null;
  document.getElementById("overlay")?.classList.remove("visible");
  document.getElementById("overlayActions")?.setAttribute("hidden", "");
  gameScreen?.removeAttribute("data-active-map");
  gameScreen?.setAttribute("hidden", "");
  if (gameScreen) gameScreen.inert = false;
  cracaDemoControls?.setAttribute("hidden", "");
  if (descent) descent.show(completedMission);
  else mainMenu?.classList.add("visible");
  syncSkipLinkTarget();
}

function hideQuitDialog(): void {
  quitDialog?.classList.remove("visible");
}

function showQuitDialog(): void {
  quitDialog?.classList.add("visible");
  quitConfirmNo?.focus();
}

/**
 * Mount the mission. With `keepMenu` the Descent menu stays on top (its cloud covers
 * asset loading) and dissolves itself once this resolves `true`.
 */
async function startMission(
  doc: MapDocument,
  opts: { keepMenu?: boolean; campaign?: boolean } = {},
): Promise<boolean> {
  if (!gameMount || (opts.campaign && campaignLocked)) return false;
  const campaignMission = opts.campaign && !tutorial;
  const playableDoc = campaignMission && doc.tutorialObjectives
    ? { ...doc, tutorialObjectives: undefined }
    : doc;
  const request = ++missionRequest;
  window.clearTimeout(victoryReturnTimer);
  winningMissionId = undefined;
  activeMissionDoc = doc;
  if (!opts.keepMenu) {
    if (descent) descent.hide();
    else mainMenu?.classList.remove("visible");
  }
  gameScreen?.removeAttribute("hidden");
  gameScreen?.setAttribute("data-active-map", doc.id);
  if (gameScreen) gameScreen.inert = Boolean(opts.keepMenu);
  cracaDemoControls?.toggleAttribute("hidden", doc.id !== CRACA_DEMO_MAP.id);
  syncSkipLinkTarget();
  app?.dispose();
  app = null;
  try {
    const assets = await loadSceneAssets(doc.waves);
    if (request !== missionRequest) return false;
    const mission = new GameApp(playableDoc, gameMount, buildMissionEndNav(Boolean(opts.campaign)), ...assets);
    app = mission;
    if (opts.keepMenu) await mission.prepareReveal();
    else mission.start({ showMissionTip: !campaignMission });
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
  if (id !== undefined) app?.focusDefense(id || null);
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
  showMainMenu();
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
  const params = new URLSearchParams(location.search);
  if (playtestDocument) {
    void startMission(playtestDocument);
  } else if (params.get("armor") === "1") {
    void startMission(ARMOR_TRIAL_MAP);
  } else if (params.get("craca") === "1") {
    void startMission(CRACA_DEMO_MAP);
  }
}
