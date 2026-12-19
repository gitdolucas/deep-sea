// node --import tsx scripts/verify-shoal.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as T from "three";
import { shoalSource } from "../src/render/terrain-lab/shoal-render.ts";
import { loadStoneclaw } from "./load-stoneclaw.mjs";
import {
  createField,
  makeSurface,
  MAP_METRES,
} from "../src/render/terrain-lab/surface.ts";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.ts";
import {
  channels,
  footholds,
  frame,
} from "../src/render/terrain-lab/shoal-paths.ts";
import { distantMesh, rigData } from "../src/render/terrain-lab/shoal-rig.ts";

const doc = JSON.parse(
  readFileSync("data/campaign/normal/map-10-drowned-terrace.json", "utf8"),
);
const gltf = await loadStoneclaw();
const skin = gltf.scene.getObjectByProperty("isSkinnedMesh", true);
const rig = rigData(
  gltf.scene,
  skin,
  T.AnimationClip.findByName(gltf.animations, "Walk"),
);
const low = distantMesh(rig);
const field = createField(doc, 42);
const scaleZ = field.w / field.h;
const ground = walkingSurface(makeSurface(field, 4), scaleZ, 10);
const paths = channels(doc, ground.height);
const data = new Float32Array(rig.width);
const root = new T.Matrix4(),
  upper = new T.Matrix4(),
  lower = new T.Matrix4(),
  body = new T.Matrix4();
const a = new T.Vector3(),
  b = new T.Vector3(),
  tip = new T.Vector3();
const metres = MAP_METRES / field.w;
for (const mesh of [skin.geometry, low]) {
  const { position, skinIndex, skinWeight } = mesh.attributes;
  const tips = new Set();
  for (let i = 0; i < position.count; i++) {
    assert.equal(skinWeight.getX(i), 1);
    const leg = rig.legs.find((l) => l.l === skinIndex.getX(i));
    if (leg && a.fromBufferAttribute(position, i).distanceTo(leg.toe) < 0.00001)
      tips.add(leg.index);
  }
  assert.equal(tips.size, 8);
}
const stats = {
  frames: 0,
  contacts: 0,
  maxGap: 0,
  maxDrift: 0,
  maxJointError: 0,
  outside: 0,
  misses: 0,
};
let worst;
for (const [r, variants] of paths.entries()) {
  for (const v of r === 1 ? variants.keys() : [0, 8, 17, 26, 35]) {
    for (const span of [0.09, 0.17, 0.2]) {
      const route = variants[v];
      const agent = { route, phase: 0.37, scale: (span * 1.08) / 40.6 };
      const place = footholds(agent, rig.stride);
      const last = rig.legs.map(() => new T.Vector3());
      const planted = rig.legs.map(() => false);
      for (let d = 0; d < route.length; d += 0.004) {
        const cycle = d / (rig.stride * agent.scale) + agent.phase;
        if (r === 1) ground.move(d * 6, true);
        frame(route, d, agent.scale, ground.height, root);
        rig.solve(data, 0, root, cycle, ground.height, place);
        body.fromArray(data, 16 * rig.index("Thorax"));
        let support = 0;
        for (const leg of rig.legs) {
          upper.fromArray(data, leg.u * 16);
          lower.fromArray(data, leg.l * 16);
          const hipError = a
            .copy(leg.hip)
            .applyMatrix4(upper)
            .distanceTo(b.copy(leg.hip).applyMatrix4(body));
          const kneeError = a
            .copy(leg.knee)
            .applyMatrix4(upper)
            .distanceTo(b.copy(leg.knee).applyMatrix4(lower));
          stats.maxJointError = Math.max(
            stats.maxJointError,
            hipError,
            kneeError,
          );
          tip.copy(leg.toe).applyMatrix4(lower).applyMatrix4(root);
          if (field.distance(tip.x, tip.z / scaleZ) > 0.5) stats.outside++;
          const i = leg.index;
          const down = (cycle + leg.offset) % 1 <= 0.6;
          if (down) {
            support++;
            stats.contacts++;
            const gap = Math.abs(tip.y - ground.height(tip.x, tip.z)) * metres;
            if (gap > stats.maxGap)
              worst = { r, v, span, d, i, tip: tip.toArray() };
            stats.maxGap = Math.max(stats.maxGap, gap);
            if (gap > 0.001) stats.misses++;
            if (planted[i])
              stats.maxDrift = Math.max(
                stats.maxDrift,
                Math.hypot(tip.x - last[i].x, tip.z - last[i].z) * metres,
              );
            last[i].copy(tip);
          }
          planted[i] = down;
        }
        assert.ok(support >= 4);
        stats.frames++;
      }
    }
  }
}
console.log({ triangles: low.index.count / 3, stats, worst });
assert.equal(stats.outside, 0);
assert.ok(stats.maxJointError < 0.00001);
assert.ok(stats.maxGap < 0.001);
assert.ok(stats.maxDrift < 0.001);

// Compare the same individuals in the texture and skeleton paths at both
// detail levels. A wrong bind transform can otherwise pass the IK math test.
const source = shoalSource(await loadStoneclaw());
const live = source.create(paths, 50, 0.17, "ik");
const reference = source.create(paths, 50, 0.17, "skeleton");
const baked = source.create(paths, 50, 0.17, "baked");
const camera = new T.OrthographicCamera(-17, 17, 17, -17, 0.1, 100);
camera.position.set(10, 40, 11);
camera.lookAt(10, 0, 10);
const batch = live.group.children[0];
const rigid = reference.group.children.slice(0, 50);
const world = new T.Matrix4();
let error = 0;
for (const pixels of [25, 500]) {
  for (const t of [0, 0.13, 19.45, 85.23, 250.54]) {
    ground.move(t * 0.47, true);
    for (const crowd of [live, reference, baked]) {
      assert.equal(crowd.update(t, ground.height, camera, pixels), 50);
      crowd.group.updateMatrixWorld(true);
    }
    assert.equal(batch.geometry.index.count / 3, pixels === 25 ? 180 : 7236);
    const shader = {
      uniforms: {},
      vertexShader: T.ShaderLib.standard.vertexShader,
    };
    batch.material.onBeforeCompile(shader);
    const poses = shader.uniforms.poses.value.image.data;
    const meshPose = new T.Matrix4();
    for (const [i, model] of rigid.entries()) {
      batch.getMatrixAt(i, world);
      const mesh = model.getObjectByProperty("isSkinnedMesh", true);
      mesh.skeleton.update();
      const row = batch.geometry.getAttribute("poseRow").getX(i);
      assert.equal(i, row);
      for (const leg of rig.legs) {
        meshPose.fromArray(poses, rig.width * row + 16 * leg.l);
        a.copy(leg.toe).applyMatrix4(meshPose).applyMatrix4(world);
        meshPose.fromArray(mesh.skeleton.boneMatrices, 16 * leg.l);
        b.copy(leg.toe).applyMatrix4(meshPose);
        error = Math.max(error, a.distanceTo(b) * metres);
      }
    }
    assert.deepEqual(
      batch.instanceMatrix.array,
      baked.group.children[0].instanceMatrix.array,
    );
  }
}
console.log("Largest instanced vs skeletal toe difference (m)", error);
assert.ok(error < 0.001);
camera.zoom = 10;
camera.updateProjectionMatrix();
for (const crowd of [live, reference, baked]) {
  assert.ok(crowd.update(0, ground.height, camera, 500) < 50);
  crowd.dispose();
}
