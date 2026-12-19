import * as T from "three";
import { VIBRATION_PULSE } from "../../game/combat-balance.js";
import {
  vibrationArrivalSec,
  vibrationTerrainInRange,
} from "../../game/vibration-pulses.js";
import type { MapDocument } from "../../game/map-types.js";
import type { GridPos } from "../../game/types.js";
import { fullPress, pressLevels, type PressLevel } from "./seismic-levels.js";

export const foot: GridPos = [9, 7];
export const radius = fullPress.radius;
const { cycleSec, stompSec, echoDelaySec, travelSec } = VIBRATION_PULSE;
const smooth = T.MathUtils.smoothstep;

export function stroke(time: number) {
  const phase = time % cycleSec;
  const age = phase - stompSec;
  // Hydraulic lift, brief hold, accelerating downstroke and damped rebound.
  const lift = smooth(phase, 0, 0.86);
  const drop = T.MathUtils.clamp((age + 0.19) / 0.19, 0, 1);
  const rebound =
    age < 0 ? 0 : Math.abs(Math.sin(age * 22)) * Math.exp(-age * 8);
  const ready = age < 0 ? 1 - drop * drop * drop : smooth(age, 0.64, 1.7);
  const travel =
    0.14 * ready + 0.38 * lift * (1 - drop * drop * drop) + 0.125 * rebound;
  const charge = age < 0 ? lift : Math.exp(-age * 5);
  const flare =
    age < 0
      ? 0
      : Math.exp(-age * 12) +
        (age < echoDelaySec ? 0 : 0.56 * Math.exp(-(age - echoDelaySec) * 12));
  return { age, travel, charge, flare };
}

export function crest(t: number) {
  if (t < 0 || t >= 0.32) return 0;
  return (
    smooth(t, 0, 0.055) * (1 - smooth(t, 0.055, 0.155)) -
    0.42 * smooth(t, 0.11, 0.18) * (1 - smooth(t, 0.18, 0.32))
  );
}

export const echoGain = 0.62;

// The moving bed and the vegetation share the same front and attenuation.
// Pin the anvil and taper to rest before the edge of the range.
export function pulseProfile(d: number, { radius, power }: PressLevel) {
  return {
    arrival: vibrationArrivalSec(d, radius),
    weight:
      power *
      smooth(d, 0.37, 0.67) *
      (1 - smooth(d, radius - 0.7, radius)) *
      (1 - (0.44 * d) / radius),
  };
}

// Same indexed floor used by the IK sampler. Cache reach and arrival once.
// The ramp patch ends at row z=2.625, outside this disk (z >= 3).
export function seismicBed(geometry: T.BufferGeometry, doc: MapDocument) {
  const pos = geometry.getAttribute("position") as T.BufferAttribute;
  const normal = geometry.getAttribute("normal") as T.BufferAttribute;
  const wake = new T.BufferAttribute(new Float32Array(pos.count), 1);
  geometry.setAttribute("wake", wake);
  let stride = 1;
  while (stride < pos.count && pos.getZ(stride) === pos.getZ(0)) stride++;
  const patch: {
    i: number;
    y: number;
    nx: number;
    ny: number;
    nz: number;
    profiles: { arrival: number; weight: number }[];
  }[] = [];
  for (let i = stride + 1; i < pos.count - stride - 1; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    const d = Math.hypot(x - foot[0], z - foot[1]);
    if (d > radius + 0.2 || !vibrationTerrainInRange(doc.terrain, foot, [x, z]))
      continue;
    const profiles = pressLevels.map((tier) => pulseProfile(d, tier));
    patch.push({
      i,
      y: pos.getY(i),
      nx: normal.getX(i),
      ny: normal.getY(i),
      nz: normal.getZ(i),
      profiles,
    });
  }
  const start = patch[0].i,
    count = patch[patch.length - 1].i - start + 1;
  let live = false,
    last = -Infinity,
    lastTier = fullPress;
  function update(age: number, enabled: boolean, tier: PressLevel = fullPress) {
    const active = enabled && age >= 0 && age < travelSec + echoDelaySec + 0.32;
    if (
      (!active && !live) ||
      (active && live && last === age && lastTier === tier)
    )
      return;
    live = active;
    last = age;
    lastTier = tier;
    for (const p of patch) {
      const { arrival, weight } = p.profiles[tier.level - 1];
      const t = age - arrival;
      const v = active
        ? weight * (crest(t) + echoGain * crest(t - echoDelaySec))
        : 0;
      pos.setY(p.i, p.y + 0.115 * v);
      wake.setX(p.i, v);
    }
    for (const { i, nx, ny, nz } of patch) {
      // Derivative of the offset only. Preserve the original rock normals.
      const dx =
        (0.115 * (wake.getX(i + 1) - wake.getX(i - 1))) /
        (pos.getX(i + 1) - pos.getX(i - 1));
      const dz =
        (0.115 * (wake.getX(i + stride) - wake.getX(i - stride))) /
        (pos.getZ(i + stride) - pos.getZ(i - stride));
      if (!dx && !dz) normal.setXYZ(i, nx, ny, nz);
      else {
        const x = nx - dx * ny,
          z = nz - dz * ny,
          k = 1 / Math.hypot(x, ny, z);
        normal.setXYZ(i, x * k, ny * k, z * k);
      }
    }
    // Append to any dirty ranges from the independent ramp animation.
    for (const a of [pos, normal, wake]) {
      a.addUpdateRange(start * a.itemSize, count * a.itemSize);
      a.needsUpdate = true;
    }
  }
  return { update };
}
