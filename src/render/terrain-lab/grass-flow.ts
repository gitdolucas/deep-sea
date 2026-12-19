import * as T from "three";
import { VIBRATION_PULSE } from "../../game/combat-balance.js";
import type { MapDocument } from "../../game/map-types.js";
import { vibrationTerrainInRange } from "../../game/vibration-pulses.js";
import { echoGain, foot, pulseProfile } from "./seismic-bed.js";
import type { PressLevel } from "./seismic-levels.js";

const { echoDelaySec, travelSec } = VIBRATION_PULSE;
const settle = 0.61;

// Water drag holds the leaf down after the rock underneath has rebounded.
function bend(s: number) {
  if (s <= 0 || s >= settle) return 0;
  return (
    T.MathUtils.smoothstep(s, 0, 0.08) *
    (1 - T.MathUtils.smoothstep(s, 0.115, settle))
  );
}

// Cache only the affected roots. Rebuild when the visible cell list or
// the emitted tier changes. Animated ground heights do not change reach.
export function grassImpulse(
  terrain: MapDocument["terrain"],
  geometry: T.BufferGeometry,
  roots: T.BufferAttribute,
) {
  const instanced = roots instanceof T.InstancedBufferAttribute;
  const pressure = instanced
    ? new T.InstancedBufferAttribute(new Float32Array(roots.count), 1)
    : new T.BufferAttribute(new Float32Array(roots.count), 1);
  geometry.setAttribute("pressure", pressure.setUsage(T.DynamicDrawUsage));
  const contacts: { index: number; arrival: number; weight: number }[] = [];
  let cached: PressLevel | undefined,
    last = -1;
  return (age: number, tier: PressLevel, changed = false) => {
    if (changed) cached = undefined;
    const active = age >= 0 && age < travelSec + echoDelaySec + settle;
    if (!active && last < 0) return;
    if (active && age === last && cached === tier) return;
    if (active && cached !== tier) {
      pressure.array.fill(0);
      contacts.length = 0;
      const count =
        geometry instanceof T.InstancedBufferGeometry
          ? geometry.instanceCount
          : roots.count;
      const translation = roots.itemSize === 16 ? 12 : 0;
      for (let i = 0; i < count; i++) {
        const k = i * roots.itemSize + translation;
        const x = roots.array[k],
          z = roots.array[k + 2];
        const dx = x - foot[0],
          dz = z - foot[1];
        const d2 = dx * dx + dz * dz;
        if (
          d2 >= tier.radius * tier.radius ||
          !vibrationTerrainInRange(terrain, foot, [x, z])
        )
          continue;
        contacts.push({ index: i, ...pulseProfile(Math.sqrt(d2), tier) });
      }
      cached = tier;
    }
    last = active ? age : -1;
    for (const { index, weight, arrival } of contacts) {
      const t = age - arrival;
      pressure.setX(
        index,
        active ? weight * (bend(t) + echoGain * bend(t - echoDelaySec)) : 0,
      );
    }
    pressure.needsUpdate = true;
  };
}

// All three representations use the root in unscaled map coordinates.
// A broad traveling front carries smaller folds. The normal turns into
// the light on the leading edge and shadows the trailing face.
export const grassFlowGLSL = `
  uniform float time;
  attribute float pressure;
  vec3 currentAt(vec2 q){
    float crossFlow=dot(q,vec2(-.48,.87));
    float front=dot(q,vec2(1.32,.73))-1.95*time
               +.68*sin(crossFlow*1.08+.43*time)+.31*sin(q.y*2.-time*.81);
    float wave=sin(front);
    float crest=smoothstep(-.18,1.,wave);
    float ripple=sin(2.18*front+crossFlow*1.34-.61*time);
    vec2 current=vec2(.88,.48)*(.19+.39*wave+.12*crest+.07*ripple)
                +vec2(-.48,.88)*(.11*cos(front+crossFlow)+.054*ripple);
    vec2 radial=q-vec2(${foot[0].toFixed(3)},${foot[1].toFixed(3)});
    float push=min(1.,pressure*1.46);
    current=mix(current,1.41*radial/max(length(radial),.001),push);
    float light=.73+.68*crest+.27*cos(front)+.075*ripple;
    return vec3(current,mix(light,1.72,push));
  }

  // Bend progressively along the blade. Pin the base and lower the tip
  // as it leans, keeping the distance from the root nearly constant.
  vec3 sweep(vec3 blade,float along,vec2 current){
    float bend=length(current);
    float angle=bend*along*(1.+.73*along*(1.-along));
    float lift=max(0.,blade.y);
    blade.xz+=lift*sin(angle)*current/max(.001,bend);
    blade.y-=lift*(1.-cos(angle));
    return blade;
  }
`;
