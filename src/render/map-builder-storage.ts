import { createMapAuthoringId, EDITOR_MAX_GRID_SIDE, isAuthorMapPlayable } from "../game/map-authoring.js";
import type { MapDocument } from "../game/map-types.js";

const DRAFT_KEY = "deepSeaMapBuilderDraft";
const ATTEMPT_KEY = "deepSeaMapBuilderAttempt";
const VICTORY_KEY = "deepSeaMapBuilderVictory";
export const LOCAL_MAP_PREFIX = "deepSeaLocalMap:";

type Attempt = { id: string; snapshot: string };

function parse(value: string | null): unknown {
  try {
    return value === null ? null : JSON.parse(value);
  } catch {
    return null;
  }
}

function readDocument(value: unknown): MapDocument | null {
  if (!value || typeof value !== "object") return null;
  const doc = value as MapDocument;
  // Drafts can contain unfinished routes and empty waves. Check their shape before rendering.
  const cell = (p: unknown) => Array.isArray(p) && p.length === 2 &&
    p.every((n) => Number.isSafeInteger(n) && Math.abs(n) <= EDITOR_MAX_GRID_SIDE);
  if (typeof doc.id !== "string" || typeof doc.name !== "string" || !cell(doc.gridSize) ||
      doc.gridSize.some((n) => n < 1) ||
      !cell(doc.castle?.position) || !cell(doc.castle?.size) || doc.castle.size.some((n) => n < 1) ||
      !Number.isFinite(doc.castle.hp) || doc.castle.hp <= 0 ||
      !Array.isArray(doc.paths) || !doc.paths.every((p) => typeof p?.id === "string" &&
        Array.isArray(p.waypoints) && p.waypoints.every(cell)) ||
      !Array.isArray(doc.spawnPoints) || !doc.spawnPoints.every((s) => typeof s?.id === "string" &&
        cell(s.position) && Array.isArray(s.pathIds) && s.pathIds.every((id: unknown) => typeof id === "string")) ||
      !Array.isArray(doc.waves) || !doc.waves.every((w) => Array.isArray(w?.groups) &&
        w.groups.every((g: unknown) => Boolean(g) && typeof g === "object")) ||
      !Array.isArray(doc.decorations) || !doc.decorations.every((d) => Array.isArray(d?.position) &&
        d.position.length === 3 && d.position.every(Number.isFinite)) ||
      !Array.isArray(doc.defenses) || !doc.defenses.every((d) => cell(d?.position))) return null;
  return doc;
}

export function loadBuilderDraft(session: Storage): MapDocument | null {
  return readDocument(parse(session.getItem(DRAFT_KEY)));
}

export function storeBuilderDraft(session: Storage, doc: MapDocument): void {
  session.setItem(DRAFT_KEY, JSON.stringify(doc));
}

export function beginMapPlaytest(session: Storage, doc: MapDocument): string | null {
  if (!isAuthorMapPlayable(doc)) return null;
  const attempt = { id: createMapAuthoringId(), snapshot: JSON.stringify(doc) };
  storeBuilderDraft(session, doc);
  session.setItem(ATTEMPT_KEY, JSON.stringify(attempt));
  return attempt.id;
}

function readAttempt(session: Storage, id: string): Attempt | null {
  const attempt = parse(session.getItem(ATTEMPT_KEY)) as Partial<Attempt> | null;
  return attempt?.id === id && typeof attempt.snapshot === "string" ?
    { id, snapshot: attempt.snapshot } : null;
}

export function loadMapPlaytest(session: Storage, id: string): MapDocument | null {
  const attempt = readAttempt(session, id);
  const doc = attempt && readDocument(parse(attempt.snapshot));
  return doc && isAuthorMapPlayable(doc) ? doc : null;
}

/** Called only by the result action of a GameSession that ended in victory. */
export function submitMapPlaytestVictory(session: Storage, id: string, played: MapDocument): boolean {
  const attempt = readAttempt(session, id);
  if (!attempt || attempt.snapshot !== JSON.stringify(played)) return false;
  session.setItem(VICTORY_KEY, attempt.snapshot);
  session.removeItem(ATTEMPT_KEY);
  return true;
}

export function loadLocalMap(local: Storage, id: string): MapDocument | null {
  const doc = readDocument(parse(local.getItem(LOCAL_MAP_PREFIX + id)));
  return doc?.id === id && isAuthorMapPlayable(doc) ? doc : null;
}

export function listLocalMaps(local: Storage): MapDocument[] {
  const docs: MapDocument[] = [];
  for (let index = 0; index < local.length; index++) {
    const key = local.key(index);
    if (!key?.startsWith(LOCAL_MAP_PREFIX)) continue;
    const doc = loadLocalMap(local, key.slice(LOCAL_MAP_PREFIX.length));
    if (doc) docs.push(doc);
  }
  return docs.sort((left, right) => left.name.localeCompare(right.name, "en-US"));
}

export function canPublishMap(session: Storage, local: Storage, doc: MapDocument): boolean {
  const snapshot = JSON.stringify(doc);
  return (session.getItem(VICTORY_KEY) === snapshot ||
    local.getItem(LOCAL_MAP_PREFIX + doc.id) === snapshot) && isAuthorMapPlayable(doc);
}

export function saveLocalMap(session: Storage, local: Storage, doc: MapDocument): boolean {
  if (!canPublishMap(session, local, doc)) return false;
  local.setItem(LOCAL_MAP_PREFIX + doc.id, JSON.stringify(doc));
  return true;
}
