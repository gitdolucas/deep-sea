import * as T from "three";
import { VIBRATION_PULSE } from "../../game/combat-balance.js";
import type { MapDocument } from "../../game/map-types.js";
import { vibrationTerrainInRange } from "../../game/vibration-pulses.js";
import { echoGain, foot, pulseProfile } from "./seismic-bed.js";
import type { PressLevel } from "./seismic-levels.js";

const { echoDelaySec, travelSec } = VIBRATION_PULSE;
// Seconds after the front reaches the root. Kelp keeps moving as the
// echo arrives. Anemones recoil immediately and can open between strikes.
const responses = {
  grass: { delay: 0, peak: 0.08, release: 0.115, settle: 0.61, gain: 1 },
  kelp: { delay: 0.055, peak: 0.32, release: 0.36, settle: 1.19, gain: 0.78 },
  anemone: {
    delay: 0.009,
    peak: 0.055,
    release: 0.112,
    settle: 0.56,
    gain: 1.16,
  },
};
type Response = typeof responses.grass;
function bend(s: number, r: Response) {
  if (s <= r.delay || s >= r.settle) return 0;
  return (
    T.MathUtils.smoothstep(s, r.delay, r.peak) *
    (1 - T.MathUtils.smoothstep(s, r.release, r.settle))
  );
}

// Cache only the affected roots. Rebuild when the visible cell list or
// the emitted tier changes. Animated ground heights do not change reach.
export function bindPulse(
  terrain: MapDocument["terrain"],
  geometry: T.BufferGeometry,
  roots: T.BufferAttribute,
  kind: keyof typeof responses = "grass",
) {
  const response = responses[kind];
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
    const active = age >= 0 && age < travelSec + echoDelaySec + response.settle;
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
        const { arrival, weight } = pulseProfile(Math.sqrt(d2), tier);
        // Cap the peak before adding the echo to preserve its relative strength.
        contacts.push({
          index: i,
          arrival,
          weight: Math.min(1, response.gain * weight),
        });
      }
      cached = tier;
    }
    last = active ? age : -1;
    for (const { index, weight, arrival } of contacts) {
      const t = age - arrival;
      pressure.setX(
        index,
        active
          ? weight *
              (bend(t, response) + echoGain * bend(t - echoDelaySec, response))
          : 0,
      );
    }
    pressure.needsUpdate = true;
  };
}

// All species sample one traveling front in unscaled map coordinates.
// A broad traveling front carries smaller folds. The normal turns into
// the light on the leading edge and shadows the trailing face.
export const currentGLSL = `
  uniform float time;
  vec3 currentAt(vec2 q,float delay,float pressure){
    float clock=time-delay;
    float crossFlow=dot(q,vec2(-.48,.87));
    float front=dot(q,vec2(1.32,.73))-1.95*clock
               +.68*sin(crossFlow*1.08+.43*clock)+.31*sin(q.y*2.-clock*.81);
    float wave=sin(front);
    float crest=smoothstep(-.18,1.,wave);
    float ripple=sin(2.18*front+crossFlow*1.34-.61*clock);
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

export const grassFlowGLSL = `
  ${currentGLSL}
  attribute float pressure;
  vec3 currentAt(vec2 q){return currentAt(q,0.,pressure);}
`;

// The luminous points use the same transformation as the tentacle tips.
// The disc and the first ring stay attached even during a full recoil.
export const tentacleGLSL = `
  vec3 tentacle(vec3 p, vec3 root, vec2 joint, float pressure){
    float u=joint.x;
    if(u<=0.)return p;
    float phase=joint.y+dot(root.xz,vec2(1.9,2.7));
    vec2 flow=currentAt(root.xz,.045+.085*u+.038*sin(phase),pressure).xy;
    float flex=u*u*(1.48-.48*u);
    vec2 flutter=vec2(sin(3.3*time+phase-2.1*u),cos(2.6*time+phase-u));
    p.xz+=flex*(.094*flow+.022*flutter*(1.-pressure));
    p.xz-=(p.xz-root.xz)*.38*pressure*u;
    // Compress the shaft above its disc in proportion to its own height.
    p.y-=max(0.,p.y-root.y-.079)*(.58*pressure+.068*dot(flow,flow));
    return p;
  }
`;
