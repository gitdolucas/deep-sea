import * as T from "three";
import { teslaCoil, TERMINAL_Y } from "./shoal-coil.js";
import { SPINE, COOLDOWN } from "./shoal-combat.js";
import { HZ, type simulate } from "./shoal-simulation.js";
import type { Height } from "./shoal-paths.js";

// View-facing capsules and expanding impact rings share a single draw call.
// Endpoints are world coordinates, thickness has a minimum screen footprint.
function dischargeBatch() {
  const capacity = 384;
  const geo = new T.InstancedBufferGeometry();
  const quad = new T.PlaneGeometry(2, 2);
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  const field = (name: string) => {
    const attr = new T.InstancedBufferAttribute(
      new Float32Array(capacity * 4),
      4,
    );
    geo.setAttribute(name, attr.setUsage(T.DynamicDrawUsage));
    return attr;
  };
  const start = field("aStart"),
    end = field("aEnd"),
    ink = field("aInk");
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { pixel: { value: 0 } },
    vertexShader: `
      uniform float pixel;
      attribute vec4 aStart, aEnd, aInk;
      varying vec4 light;
      varying vec3 shape;
      void main(){
        vec3 a=(viewMatrix*vec4(aStart.xyz,1.)).xyz;
        vec3 b=(viewMatrix*vec4(aEnd.xyz,1.)).xyz;
        float len=length(b.xy-a.xy);
        vec2 axis=len>0.00001?(b.xy-a.xy)/len:vec2(1.,0.);
        float r=max(pixel*aEnd.w,aStart.w);
        vec2 q=position.xy*vec2(len*0.5+r,r);
        vec3 pos=(a+b)*0.5;
        pos.xy+=axis*q.x+vec2(-axis.y,axis.x)*q.y;
        pos.z+=0.5*position.x*(b.z-a.z);
        gl_Position=projectionMatrix*vec4(pos,1.);
        shape=vec3(q,len*0.5)/r;
        light=aInk;
      }`,
    fragmentShader: `
      varying vec3 shape;
      varying vec4 light;
      void main(){
        float d=length(vec2(max(abs(shape.x)-shape.z,0.),shape.y));
        float energy=light.w>0.5?
          exp(-abs(d-.83)*28.)+.12*exp(-abs(d-.83)*6.):
          exp(-d*d*95.)*1.65+.42*exp(-d*d*6.);
        gl_FragColor=vec4(light.rgb*energy,1.);
      }`,
  });
  const mesh = new T.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  let count = 0;
  function stroke(
    a: T.Vector3,
    b: T.Vector3,
    radius: number,
    color: number[],
    power: number,
    ring = false,
  ) {
    if (count >= capacity || power <= 0) return;
    start.setXYZW(count, a.x, a.y, a.z, radius);
    end.setXYZW(count, b.x, b.y, b.z, ring ? 3 : 2.5);
    ink.setXYZW(
      count,
      color[0] * power,
      color[1] * power,
      color[2] * power,
      Number(ring),
    );
    count++;
  }
  function flush(pixel: number) {
    geo.instanceCount = count;
    mesh.visible = count > 0;
    material.uniforms.pixel.value = pixel;
    start.needsUpdate = end.needsUpdate = ink.needsUpdate = true;
    count = 0;
  }
  return { mesh, stroke, flush };
}

const beams = [
  [0, 0, 0],
  [0.08, 0.45, 2.15],
  [1.8, 1.2, 0.055],
  [1.95, 0.095, 0.045],
];
const rings = [
  [0, 0, 0],
  [0.012, 0.19, 1.3],
  [1.3, 0.71, 0.002],
  [1.32, 0.008, 0.002],
];
const gold = [1.65, 0.49, 0.13];
export function arcVisual(scaleZ: number, height: Height) {
  const group = new T.Group(),
    coil = teslaCoil(),
    tower = coil.mesh;
  const x = SPINE.position[0],
    z = SPINE.position[1] * scaleZ;
  tower.position.set(x, height(x, z) - 0.012, z);

  const fx = dischargeBatch();
  // Drape a soft contact shadow over the uneven rock under the pedestal.
  const foot = new T.PlaneGeometry(1.1, 1.1, 12, 12).rotateX(-Math.PI / 2);
  const pos = foot.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = x + pos.getX(i) + 0.04,
      v = z + pos.getZ(i) + 0.03;
    pos.setXYZ(i, u, height(u, v) + 0.005, v);
  }
  const shadow = new T.Mesh(
    foot,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying vec2 q;
    void main(){q=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;
    void main(){gl_FragColor=vec4(.004,.027,.053,.74*(1.-smoothstep(.18,.48,length(q))));}`,
    }),
  );
  group.add(tower, shadow, fx.mesh);
  const emitter = new T.Vector3(),
    from = new T.Vector3(),
    to = new T.Vector3(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  emitter.copy(tower.position);

  function update(
    time: number,
    sim: ReturnType<typeof simulate> | undefined,
    enabled: boolean,
    pixel: number,
  ) {
    const combat = sim?.combat;
    group.visible = !!combat;
    if (!combat) return;
    const { active, to: next, started } = combat.stage;
    const progress = T.MathUtils.smootherstep(time - started / HZ, 0, 1);
    const level = T.MathUtils.lerp(active, next, progress);
    coil.lift.value = (3 - level) * 0.375;
    coil.neon.value.fromArray(rings[active]);
    emitter.y = tower.position.y + TERMINAL_Y - coil.lift.value;
    const elapsed = time - combat.fired / HZ;
    coil.flash.value = enabled ? Math.max(0, 1 - elapsed / 0.17) : 0;
    coil.power.value = enabled ? Math.min(1, elapsed / (COOLDOWN - 0.266)) : 0;
    if (!enabled) {
      fx.flush(pixel);
      return;
    }
    fx.stroke(
      emitter,
      emitter,
      0.25,
      beams[active],
      0.47 + coil.power.value + coil.flash.value,
    );
    for (const burst of combat.bursts) {
      const age = time - burst.tick / HZ;
      if (age > 0.8 || !burst.hits.length) continue;
      const strength = burst.level / 3;
      const color = beams[burst.level];
      from.copy(emitter);
      let seed = burst.tick * 471 + Math.floor(age * 25);
      function random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      for (let i = 0; i < burst.hits.length; i++) {
        const hit = burst.hits[i],
          live = sim.targets[hit.slot];
        const t = age - i * 0.032;
        if (t < 0) break;
        const p = hit.id === live.id ? live : hit;
        to.set(
          p.x,
          height(p.x, p.z) + (p.elevation ?? 0) + p.radius * 0.55,
          p.z,
        );

        const lifetime = i === 0 ? 0.3 + 0.19 * strength : 0.36;
        if (t < lifetime) {
          const sections = i === 0 ? 10 + 4 * burst.level : 6;
          const power =
            (0.58 + 0.48 * strength) * Math.min(1, (lifetime - t) * 6);
          a.copy(from);
          for (let j = 1; j <= sections; j++) {
            const u = j / sections;
            b.lerpVectors(from, to, u);
            const bend =
              (i === 0 ? 0.055 + 0.12 * strength : 0.025 + 0.02 * strength) *
              Math.sin(u * Math.PI);
            // Leave the electrode above the toroid before diving to the shell.
            if (i === 0)
              b.y += (0.12 + 0.36 * strength) * Math.sin(u * Math.PI);
            b.x += bend * (random() - 0.5);
            b.y += bend * (random() + 0.52);
            b.z += bend * (random() - 0.5);
            fx.stroke(
              a,
              b,
              i === 0 ? 0.012 + 0.03 * strength : 0.013 + 0.01 * strength,
              color,
              power,
            );
            if (burst.level > 1 && j % (burst.level === 3 ? 4 : 7) === 2) {
              c.copy(b);
              c.x += bend * (random() - 0.5) * 1.6;
              c.y += bend * 0.52;
              fx.stroke(b, c, 0.011, color, power * 0.54);
            }
            a.copy(b);
          }
        }
        const impact = hit.hp === 0 ? gold : color;
        const fade = Math.max(0, 1 - t / 0.56);
        fx.stroke(to, to, hit.radius * 1.6, impact, fade);
        fx.stroke(
          to,
          to,
          hit.radius * (1.05 + t * 1.9),
          impact,
          fade * 0.85,
          true,
        );
        // Six fragments per hit at most. The burst follows a stable ballistic path.
        if (t < 0.38)
          for (let j = 0; j < burst.level * 2; j++) {
            const angle = j * 2.4 + hit.id,
              v = 0.16 + strength * 0.18 + 0.105 * (j % 3);
            a.set(
              Math.cos(angle) * v,
              0.56 + 0.2 * (j % 2),
              Math.sin(angle) * v,
            );
            b.copy(to).addScaledVector(a, t);
            b.y -= 1.4 * t * t;
            a.y -= 2.8 * t;
            c.copy(b).addScaledVector(a, 0.042);
            fx.stroke(b, c, 0.009, impact, fade);
          }
        from.copy(to);
      }
    }
    fx.flush(pixel);
  }
  return { group, update, position: tower.position };
}
