import { ARMOR_TRIAL_MAP } from "../game/armor-trial-map.js";
import { PIRATE_TRIAL_MAP } from "../game/pirate-trial-map.js";
import { DEFAULT_MAP_DRAFT_NAME, newMapDraft, scenarioIssues, waveIssues } from "../game/map-authoring.js";
import type { MapDifficulty, MapDocument } from "../game/map-types.js";
import { MINIMAL_MAP_DOCUMENT } from "../game/minimal-map-document.js";
import { button, element, field, row, section, selectField } from "./map-builder-fields.js";
import { MapBuilderPreview } from "./map-builder-preview.js";
import { ScenarioEditor } from "./map-builder-scenario.js";
import {
  beginMapPlaytest, canPublishMap, listLocalMaps, loadBuilderDraft, loadLocalMap, LOCAL_MAP_PREFIX,
  saveLocalMap, storeBuilderDraft,
} from "./map-builder-storage.js";
import { WaveEditor } from "./map-builder-waves.js";
import { TUTORIAL_LEVELS } from "./tutorial-levels.js";
import "./map-builder.css";

type Stage = "scenario" | "waves";
const params = new URLSearchParams(location.search);
const returnResult = params.get("teste");
let stage: Stage = returnResult ? "waves" : "scenario";

function initialDraft(): MapDocument {
  try {
    const draft = loadBuilderDraft(sessionStorage);
    if (!draft) return newMapDraft();
    if (draft.name === "Novo mapa" && isPristineDraft(draft)) {
      return { ...draft, name: DEFAULT_MAP_DRAFT_NAME };
    }
    return draft;
  } catch {
    return newMapDraft();
  }
}

let doc = initialDraft();
const root = document.querySelector<HTMLElement>("#root")!;
const header = element("header", "editor-header");
const back = element("a", "editor-back", "← Deep Abyss");
back.href = "/";
const heading = element("h1", "", "Map Builder");
const libraryButton = button("Local maps", () => {
  renderLibrary();
  library.showModal();
}, "editor-library-button");
libraryButton.setAttribute("aria-haspopup", "dialog");
header.append(back, heading, libraryButton);

const navigation = element("nav", "editor-steps");
navigation.setAttribute("aria-label", "Map creation steps");
const scenarioTab = button("Layout", () => showStage("scenario"), "editor-step");
const wavesTab = button("Waves", () => showStage("waves"), "editor-step");
scenarioTab.prepend(element("span", "editor-step-index", "01"));
wavesTab.prepend(element("span", "editor-step-index", "02"));
navigation.append(scenarioTab, wavesTab);

const notice = element("p", "editor-notice");
notice.hidden = true;
notice.setAttribute("role", "status");
function message(text: string, state = "warn"): void {
  notice.textContent = text;
  notice.dataset.state = state;
  notice.hidden = false;
}

const editor = element("main", "editor-main");
const workspace = element("div", "editor-workspace");
const mapPane = element("div", "editor-map-pane");
const inspector = element("aside", "editor-inspector");
const stageHead = element("div", "editor-stage-heading");
const stageTitle = element("h2");
const stageHint = element("p", "editor-muted");
stageHead.append(stageTitle, stageHint);

const metadata = element("div", "editor-metadata");
const errors = element("div", "editor-errors");
errors.tabIndex = -1;
errors.setAttribute("role", "status");
const issueList = element("ul");
errors.append(element("strong", "", "Before you continue"), issueList);
const continueButton = button("Continue to waves →", () => showStage("waves"), "editor-primary editor-continue");
const publication = element("section", "editor-publish");
const publishTitle = element("h3", "", "Playtest");
const publishStatus = element("p", "editor-publish-status");
publishStatus.setAttribute("role", "status");
const startTest = button("Start playtest", launchPlaytest, "editor-primary");
const save = button("Save map locally", saveMap);
const download = button("Export JSON", exportMap);
publication.append(publishTitle, publishStatus, startTest, row(save, download));

const scenario = new ScenarioEditor(() => doc, changeDocument, (edit) => {
  clearNotice();
  if (edit) preview.setAngle(false);
  updatePreview();
}, message);
const waves = new WaveEditor(() => doc, changeDocument, updatePreview);
const preview = new MapBuilderPreview((pos) => {
  if (stage === "scenario") {
    clearNotice();
    scenario.useCell(pos);
  }
});
mapPane.append(scenario.toolbar, preview.root, notice);
inspector.append(stageHead, metadata, scenario.root, waves.root, errors, continueButton, publication);
workspace.append(mapPane, inspector);
editor.append(navigation, workspace);

const library = element("dialog", "editor-library");
library.setAttribute("aria-labelledby", "editor-library-title");
const libraryHeading = element("div", "editor-section-heading");
const libraryTitle = element("h2", "", "Local maps");
libraryTitle.id = "editor-library-title";
libraryHeading.append(libraryTitle, button("Close", () => library.close(), "editor-small"));
const libraryList = element("div", "editor-library-list");
const template = element("select");
template.add(new Option("Choose a template", ""));
const templateMaps = [
  ...TUTORIAL_LEVELS.map((level) => [level.id, level.document] as const),
  [ARMOR_TRIAL_MAP.id, ARMOR_TRIAL_MAP],
  [PIRATE_TRIAL_MAP.id, PIRATE_TRIAL_MAP],
] as const;
for (const [id, doc] of templateMaps) template.add(new Option(doc.name, id));
const openTemplate = button("Use template", () => {
  const source = templateMaps.find(([id]) => id === template.value)?.[1];
  if (!source || !confirmReplaceDraft()) return;
  const draft = newMapDraft();
  const { tutorialObjectives: _objectives, ...copy } = structuredClone(source);
  loadDocument({ ...copy, id: draft.id });
}, "editor-small");
openTemplate.disabled = true;
template.addEventListener("change", () => { openTemplate.disabled = !template.value; });
library.append(libraryHeading, libraryList, section("Start another map",
  button("+ New map", () => {
    if (confirmReplaceDraft()) loadDocument(newMapDraft());
  }, "editor-small"),
  row(field("Game template", template), openTemplate),
));
root.append(header, editor, library);

function clearNotice(): void {
  notice.hidden = true;
}

function persistDraft(): void {
  try {
    storeBuilderDraft(sessionStorage, doc);
  } catch {
    message("This draft is temporary because your browser blocked storage.");
  }
}

function changeDocument(next: MapDocument): void {
  doc = next;
  clearNotice();
  persistDraft();
  updatePreview();
  updateStatus();
}

function renderMetadata(): void {
  const name = element("input");
  name.type = "text";
  name.value = doc.name;
  name.addEventListener("input", () => changeDocument({ ...doc, name: name.value }));
  const description = element("textarea");
  description.rows = 2;
  description.value = doc.description ?? "";
  description.addEventListener("input", () => {
    changeDocument({ ...doc, description: description.value.trim() ? description.value : undefined });
  });
  const id = element("input");
  id.type = "text";
  id.value = doc.id;
  id.addEventListener("input", () => changeDocument({ ...doc, id: id.value.trim() }));
  const advanced = element("details", "editor-advanced");
  advanced.append(element("summary", "", "Map details"),
    row(field("Map ID", id), selectField("Difficulty", doc.difficulty, [
      ["normal", "Normal"], ["hard", "Hard"], ["nightmare", "Nightmare"],
    ], (value) => changeDocument({ ...doc, difficulty: value as MapDifficulty }))),
    field("Mission description", description),
  );
  metadata.replaceChildren(field("Map name", name), advanced);
}

function updatePreview(): void {
  const editing = stage === "scenario";
  preview.update(doc, {
    editable: editing,
    spawnId: editing ? scenario.spawnId : undefined,
    pathIds: editing ? [scenario.pathId] : waves.paths(),
  }, editing ? scenario.instruction() : waves.label());
}

function updateStatus(): void {
  const scenarioErrors = scenarioIssues(doc);
  const waveErrors = stage === "waves" ? waveIssues(doc) : [];
  const currentErrors = [...scenarioErrors, ...waveErrors];
  const ready = currentErrors.length === 0;
  errors.hidden = ready;
  issueList.replaceChildren(...currentErrors.map((issue) => element("li", "", issue)));
  wavesTab.dataset.blocked = String(scenarioErrors.length > 0);

  if (stage !== "waves") return;
  let approved = false;
  let saved = false;
  if (ready) {
    try {
      approved = canPublishMap(sessionStorage, localStorage, doc);
      saved = localStorage.getItem(LOCAL_MAP_PREFIX + doc.id) === JSON.stringify(doc);
    } catch {
      // The action reports storage failures; keep the controls accurate.
    }
  }
  startTest.disabled = !ready;
  save.disabled = !approved || saved;
  download.disabled = !approved;
  save.textContent = saved ? "Map saved" : "Save map locally";
  publishStatus.dataset.approved = String(approved);
  publishStatus.textContent = approved ? "Victory recorded for this version of the map." :
    "Win the playtest and submit your victory to save or export this version.";
}

function showStage(next: Stage, force = false): void {
  if (next === "waves" && !force && scenarioIssues(doc).length) {
    errors.focus({ preventScroll: true });
    errors.scrollIntoView({ block: "nearest" });
    return;
  }
  stage = next;
  const editing = stage === "scenario";
  (editing ? wavesTab : scenarioTab).removeAttribute("aria-current");
  (editing ? scenarioTab : wavesTab).setAttribute("aria-current", "step");
  metadata.hidden = !editing;
  scenario.root.hidden = !editing;
  scenario.toolbar.hidden = !editing;
  waves.root.hidden = editing;
  publication.hidden = editing;
  continueButton.hidden = !editing;
  stageTitle.textContent = editing ? "Build the map" : "Set up the waves";
  stageHint.textContent = editing ? "Place the Citadel, plot routes from enemy spawn points, and leave room for defenses." :
    "Choose the enemies, routes, and shell rewards for each wave.";
  if (!editing) waves.render();
  updatePreview();
  updateStatus();
}

function launchPlaytest(): void {
  try {
    const id = beginMapPlaytest(sessionStorage, doc);
    if (!id) return;
    location.assign(`/play?mapPlaytest=${encodeURIComponent(id)}`);
  } catch {
    message("Your browser could not store the draft for the playtest.");
  }
}

function saveMap(): void {
  try {
    if (!saveLocalMap(sessionStorage, localStorage, doc)) return;
    updateStatus();
    message("Map saved in this browser.", "ok");
  } catch {
    message("Your browser could not save the map locally.");
  }
}

function exportMap(): void {
  try {
    if (!canPublishMap(sessionStorage, localStorage, doc)) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" }));
    const link = element("a");
    link.href = url;
    link.download = `${doc.id.replace(/[^\w.-]/g, "-")}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    message("Could not export the map.");
  }
}

function renderLibrary(): void {
  libraryList.replaceChildren();
  try {
    const maps = listLocalMaps(localStorage);
    if (!maps.length) libraryList.append(element("p", "editor-muted", "Maps saved in this browser appear here."));
    for (const map of maps) {
      const item = element("div", "editor-library-map");
      const play = element("a", "editor-small", "Play");
      play.href = `/play?customMap=${encodeURIComponent(map.id)}`;
      const edit = button("Edit", () => {
        const current = loadLocalMap(localStorage, map.id);
        if (current && confirmReplaceDraft()) loadDocument(current);
      }, "editor-small");
      item.append(element("strong", "", map.name), row(play, edit));
      libraryList.append(item);
    }
  } catch {
    libraryList.append(element("p", "editor-muted", "Local storage is unavailable."));
  }
}

function isPristineDraft(draft: MapDocument): boolean {
  return JSON.stringify({ ...draft, id: MINIMAL_MAP_DOCUMENT.id, name: MINIMAL_MAP_DOCUMENT.name }) ===
    JSON.stringify(MINIMAL_MAP_DOCUMENT);
}

function confirmReplaceDraft(): boolean {
  if (doc.name === DEFAULT_MAP_DRAFT_NAME && isPristineDraft(doc)) return true;
  try {
    if (localStorage.getItem(LOCAL_MAP_PREFIX + doc.id) === JSON.stringify(doc)) return true;
  } catch {
    // The active draft may still contain edits.
  }
  return window.confirm("Replace the current draft? Saved maps stay in your library.");
}

function loadDocument(next: MapDocument): void {
  doc = next;
  clearNotice();
  persistDraft();
  renderMetadata();
  scenario.reset();
  waves.reset();
  preview.setAngle(false);
  library.close();
  showStage("scenario");
}

window.addEventListener("storage", (event) => {
  if (event.key && !event.key.startsWith(LOCAL_MAP_PREFIX)) return;
  updateStatus();
  if (library.open) renderLibrary();
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) updateStatus();
});
if (returnResult) history.replaceState({}, "", location.pathname);
renderMetadata();
scenario.reset();
waves.reset();
persistDraft();
showStage(stage, Boolean(returnResult));
if (returnResult === "vitoria") message("Victory submitted.", "ok");
if (returnResult === "erro") message("The playtest could not verify this version. Review the map and try again.");
