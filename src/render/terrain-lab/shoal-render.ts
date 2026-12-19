import * as T from "three";
import type { MapDocument } from "../../game/map-types.js";
import type { EnemyDazeFx } from "../enemy-daze-fx.js";
import { airHeight, stunWeight } from "./seismic-combat.js";
import { simulate, type GroundWave } from "./shoal-simulation.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { createWalker } from "./stoneclaw-ik.js";
import {
  distribute,
  frame,
  point,
  footholds,
  type channels,
  type Height,
} from "./shoal-paths.js";
import { rigData, distantMesh, POSES } from "./shoal-rig.js";

export type Mode = "ik" | "baked" | "skeleton";
const skinOf = (object: T.Group) =>
  object.getObjectByProperty("isSkinnedMesh", true) as T.SkinnedMesh;
function posed(material: T.Material, texture: T.DataTexture) {
  const copy = material.clone();
  copy.onBeforeCompile = (shader) => {
    shader.uniforms.poses = { value: texture };
    shader.vertexShader =
      `
      uniform highp sampler2D poses;
      attribute vec4 skinIndex;
      attribute float poseRow;
      mat4 segment(){
        ivec2 p=ivec2(int(skinIndex.x)*4,int(poseRow));
        return mat4(texelFetch(poses,p,0),texelFetch(poses,p+ivec2(1,0),0),
          texelFetch(poses,p+ivec2(2,0),0),texelFetch(poses,p+ivec2(3,0),0));
      }
    ` +
      shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          "#include <beginnormal_vertex>\n mat4 jointPose=segment(); objectNormal=mat3(jointPose)*objectNormal;",
        )
        .replace(
          "#include <begin_vertex>",
          "vec3 transformed=(jointPose*vec4(position,1.)).xyz;",
        );
  };
  return copy;
}
export function shoalSource(gltf: GLTF) {
  const actor = gltf.scene,
    skin = skinOf(actor);
  const clip = T.AnimationClip.findByName(gltf.animations, "Walk")!;
  const rig = rigData(actor, skin, clip);
  const low = distantMesh(rig);
  const far = new T.MeshLambertMaterial({
    vertexColors: true,
    side: T.DoubleSide,
  });
  const high = skin.geometry;
  const near = skin.material as T.Material;

  function create(
    paths: ReturnType<typeof channels>,
    count: number,
    span: number,
    mode: Mode,
    doc?: MapDocument,
    combat = false,
    wave?: GroundWave & { agents: ReturnType<typeof distribute> },
  ) {
    const group = new T.Group();
    const seeds = wave?.agents ?? distribute(paths, count, span);
    const simulation = doc ? simulate(doc, seeds, combat, wave) : undefined;
    const agents = seeds.map((a) => {
      const shift = simulation ? { x: 0, z: 0 } : undefined;
      return { ...a, shift, place: footholds(a, rig.stride, shift) };
    });
    function distanceAt(i: number, time: number) {
      const a = agents[i];
      return simulation
        ? simulation.pose(i, a.shift!)
        : (a.start + time * a.speed) % a.route.length;
    }
    const skeleton = mode === "skeleton",
      baked = mode === "baked";
    const data = baked
      ? rig.cache
      : new Float32Array(skeleton ? 0 : count * rig.width);
    // Three.js pads a skeleton to a square RGBA32F texture in multiples
    // of four pixels. Count only pose storage, separately from the JS heap.
    const side = Math.ceil(Math.sqrt(rig.width / 4) / 4) * 4;
    const poses = new T.DataTexture(
      data,
      rig.width / 4,
      baked ? POSES : count,
      T.RGBAFormat,
      T.FloatType,
    );
    const rows = new T.InstancedBufferAttribute(
      new Float32Array(count),
      1,
    ).setUsage(T.DynamicDrawUsage);
    const geom = [low, high].map((source) => {
      const geo = new T.BufferGeometry();
      geo.setIndex(source.index);
      for (const [name, attr] of Object.entries(source.attributes))
        geo.setAttribute(name, attr);
      return geo.setAttribute("poseRow", rows);
    });
    const mats = [posed(far, poses), posed(near, poses)];
    const batch = new T.InstancedMesh(geom[0], mats[0], count);
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    if (!skeleton) group.add(batch);
    const individuals = skeleton
      ? agents.map(() => {
          const model = clone(actor) as T.Group;
          const mesh = skinOf(model);
          const walker = createWalker(model, mesh, clip);
          mesh.frustumCulled = false;
          group.add(model);
          return { model, mesh, walker };
        })
      : [];
    const shadow = new T.InstancedMesh(
      new T.PlaneGeometry(35, 33).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        vertexShader: `varying vec2 q;void main(){q=uv-.5; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 q;void main(){gl_FragColor=vec4(.004,.012,.025,.64*(1.-smoothstep(.08,.5,length(q))));}`,
      }),
      count,
    );
    shadow.frustumCulled = false;
    shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(shadow);
    const root = new T.Matrix4(),
      projection = new T.Matrix4(),
      frustum = new T.Frustum(),
      bounds = new T.Sphere();
    const tilt = new T.Matrix4(),
      anchor = new T.Vector3();
    let lod = -1;
    function update(
      time: number,
      height: Height,
      camera: T.OrthographicCamera,
      pixels: number,
      stars?: EnemyDazeFx,
    ) {
      const level = Number(pixels * span > 57);
      if (level !== lod) {
        lod = level;
        batch.geometry = geom[lod];
        batch.material = mats[lod];
        for (const { mesh } of individuals) {
          mesh.geometry = lod ? high : low;
          mesh.material = lod ? near : far;
        }
      }
      camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(
        projection.multiplyMatrices(
          camera.projectionMatrix,
          camera.matrixWorldInverse,
        ),
      );
      let visible = 0;
      for (let i = 0; i < count; i++) {
        const a = agents[i];
        if (simulation && !simulation.targets[i].hp) {
          if (skeleton) individuals[i].model.visible = false;
          continue;
        }
        const distance = distanceAt(i, time);
        frame(a.route, distance, a.scale, height, root, a.shift);
        const t = simulation?.targets[i];
        const daze = t ? stunWeight(t.daze, time) : 0;
        const lift = t ? airHeight(t.daze, time) : 0;
        bounds.center.setFromMatrixPosition(root);
        bounds.center.y += lift;
        bounds.radius = a.scale * 28;
        const show = frustum.intersectsSphere(bounds);
        if (skeleton) individuals[i].model.visible = show;
        if (!show) continue;
        const cycle = distance / (rig.stride * a.scale) + a.phase;
        shadow.setMatrixAt(visible, root);
        if (daze && t) {
          // The campaign stagger, remapped to this rig's local +X heading.
          // Rotate before solving planted feet, lift the entire rig afterwards.
          const elapsed = time - t.daze.start;
          const phase = elapsed * 2.2 * Math.PI * 2 + a.phase * Math.PI * 2;
          root.multiply(tilt.makeRotationX(daze * 0.48 * Math.cos(phase)));
          root.multiply(
            tilt.makeRotationZ(daze * (-0.2 + 0.12 * Math.sin(phase * 2))),
          );
          if (stars) {
            anchor.copy(bounds.center);
            anchor.y += a.scale * 23;
            stars.recordAt(
              anchor,
              "stoneclaw",
              elapsed,
              a.scale * 49,
              t.id,
              daze,
            );
          }
        }
        if (skeleton) {
          const { model, walker } = individuals[i];
          root.decompose(model.position, model.quaternion, model.scale);
          walker.update(cycle, height, a.place);
          model.position.y += lift;
        } else {
          if (!baked) rig.solve(data, visible, root, cycle, height, a.place);
          rows.setX(visible, baked ? Math.floor((cycle % 1) * POSES) : visible);
          root.elements[13] += lift;
          batch.setMatrixAt(visible, root);
        }
        visible++;
      }
      shadow.count = visible;
      shadow.instanceMatrix.needsUpdate = true;
      if (!skeleton) {
        batch.count = visible;
        batch.instanceMatrix.needsUpdate = true;
        rows.needsUpdate = true;
        if (!baked || poses.version === 0) poses.needsUpdate = true;
      }
      return visible;
    }
    function dispose() {
      group.removeFromParent();
      for (const { mesh } of individuals) mesh.skeleton.dispose();
      batch.dispose();
      poses.dispose();
      for (const mat of mats) mat.dispose();
      for (const geo of geom) geo.dispose();
      shadow.dispose();
      shadow.geometry.dispose();
      shadow.material.dispose();
    }
    let tracked = 0;
    const center = point();
    function location(i: number, time: number) {
      const a = agents[i];
      a.route.at(distanceAt(i, time), center);
      center.x += a.shift?.x ?? 0;
      center.z += a.shift?.z ?? 0;
    }
    function follow(time: number, out: T.Vector3, pick: boolean) {
      if (pick || (simulation && !simulation.targets[tracked].hp)) {
        let best = Infinity;
        for (let i = 0; i < count; i++) {
          if (simulation && !simulation.targets[i].hp) continue;
          location(i, time);
          const d = (center.x - 10) ** 2 + (center.z - 1.62) ** 2;
          if (d < best) {
            best = d;
            tracked = i;
          }
        }
      }
      location(tracked, time);
      out.set(center.x, 0, center.z);
    }
    return {
      group,
      simulation,
      update,
      dispose,
      follow,
      poseBytes: skeleton ? count * side * side * 16 : data.byteLength,
    };
  }
  return { create };
}
