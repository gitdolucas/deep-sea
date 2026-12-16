import { DEFENSE_BUILD_COST_L1 } from "../src/game/defense-build-costs.js";
import type { DefenseAction } from "../src/game/game-session.js";

const trails = new Set(["tutorial", "normal", "hard", "nightmare"]);
const levelIdPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/i;

function isDefenseAction(value: unknown): value is DefenseAction {
  if (!value || typeof value !== "object") return false;
  const { action, type, position, level } = value as Record<string, unknown>;
  return ((action === "place" && level === 1) || (action === "upgrade" && (level === 2 || level === 3))) &&
    typeof type === "string" && Object.hasOwn(DEFENSE_BUILD_COST_L1, type) &&
    Array.isArray(position) && position.length === 2 &&
    position.every((coordinate) => Number.isSafeInteger(coordinate) && coordinate >= 0);
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }
    if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
      return new Response(null, { status: 415 });
    }

    const completion: unknown = await request.json().catch(() => null);
    if (!completion || typeof completion !== "object") {
      return new Response(null, { status: 400 });
    }

    const { levelId, trail, outcome = "win", defenseActions = [] } = completion as Record<string, unknown>;
    if (typeof levelId !== "string" || !levelIdPattern.test(levelId) ||
        typeof trail !== "string" || !trails.has(trail) ||
        (outcome !== "win" && outcome !== "lose") ||
        !Array.isArray(defenseActions) || !defenseActions.every(isDefenseAction)) {
      return new Response(null, { status: 400 });
    }

    console.log(JSON.stringify({
      event: outcome === "win" ? "level_completed" : "level_failed",
      levelId,
      trail,
      defenseActions: defenseActions.map(({ action, type, position, level }) => ({ action, type, position, level })),
    }));
    return new Response(null, { status: 204 });
  },
};
