import { inject } from "@vercel/analytics";
import type { DefenseAction, GameOutcome } from "./game/game-session.js";

if (import.meta.env.PROD) {
  inject({ mode: "production" });
}

export function logLevelResult(
  levelId: string,
  trail: string,
  outcome: Exclude<GameOutcome, "playing">,
  defenseActions: readonly DefenseAction[],
): void {
  if (!import.meta.env.PROD) return;

  const body = JSON.stringify({ levelId, trail, outcome, defenseActions });
  void fetch("/api/level-completion", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: body.length <= 64 * 1024,
  }).catch(() => {
    // A telemetry failure must not interrupt progression.
  });
}
