// Run with node --import tsx scripts/verify-stoneclaw.mjs.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  createField,
  makeSurface,
  MAP_METRES,
} from "../src/render/terrain-lab/surface.ts";
import { createWalker } from "../src/render/terrain-lab/stoneclaw-ik.ts";
import { walkingSurface } from "../src/render/terrain-lab/stoneclaw-ground.ts";
import { stoneclawTrack } from "../src/render/terrain-lab/stoneclaw-track.ts";

const map = JSON.parse(
  readFileSync("data/campaign/normal/map-10-drowned-terrace.json", "utf8"),
);
// Keep actual geometry, weights and transforms. Skip only browser image decoding.
const bytes = readFileSync(
  "assets/enemies/versions/v2/stoneclaw/stoneclaw.glb",
);
const length = bytes.readUInt32LE(12);
const json = JSON.parse(bytes.subarray(20, 20 + length).toString());
assert.equal(json.materials.length, 1);
json.materials = [{}];
bytes.write(JSON.stringify(json).padEnd(length, " "), 20);
const gltf = await new GLTFLoader().parseAsync(
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
  "",
);
const actor = gltf.scene,
  skin = actor.getObjectByProperty("isSkinnedMesh", true);
assert.ok(skin.geometry.index.count / 3 <= 8000);
const walk = T.AnimationClip.findByName(gltf.animations, "Walk");
assert.equal(walk.duration, 1);
const walker = createWalker(actor, skin, walk);
const pivot = new T.Group();
pivot.add(actor);
actor.scale.setScalar(map.gridSize[0] / MAP_METRES);
const track = stoneclawTrack(map, walker.stride);
const geometry = makeSurface(createField(map, 42), 4);
const ground = walkingSurface(geometry, track.scaleZ, track.at(0).x);
const { position, skinIndex } = skin.geometry.attributes;
const data = walker.legs.map(({ upper, lower, toe }) => {
  const bone = skin.skeleton.bones.indexOf(lower);
  const ids = [];
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) === bone && position.getY(i) < 0.2) ids.push(i);
  }
  assert.ok(ids.length > 0);
  return {
    ids,
    hip: upper.position.clone(),
    knee: lower.position.clone(),
    last: null,
    tip: toe.clone().applyMatrix4(skin.skeleton.boneInverses[bone]),
  };
});
const claws = skin.skeleton.bones
  .filter((b) => /^(Cheliped|Propodus|Dactyl)_/.test(b.name))
  .map((b) => ({
    b,
    anchor: b.position.clone(),
    initial: b.quaternion.clone(),
    rotated: false,
  }));
assert.equal(claws.length, 6);
const flat = () => 0;
for (const mode of ["studio", "ramp", "swell"]) {
  const studio = mode === "studio";
  const height = studio ? flat : ground.height;
  const stats = {
    hip: 0,
    knee: 0,
    slide: 0,
    contact: 0,
    penetration: 0,
    miss: 0,
    minimumSupport: 8,
  };
  pivot.rotation.set(studio ? 0 : -track.angle, studio ? 0 : -Math.PI / 2, 0);
  data.forEach((d) => (d.last = null));
  for (let frame = 0; frame < 480; frame++) {
    const t = frame / 60;
    if (!studio) track.at(t, pivot.position);
    ground.move(t, mode === "swell");
    walker.update(t, height);
    pivot.updateMatrixWorld(true);
    skin.skeleton.update();
    for (const c of claws) {
      assert.ok(c.b.position.equals(c.anchor), c.b.name + " detached");
      c.rotated ||= c.b.quaternion.angleTo(c.initial) > 0.01;
    }
    stats.minimumSupport = Math.min(
      stats.minimumSupport,
      walker.legs.filter((l) => l.planted).length,
    );
    walker.legs.forEach(({ upper, lower, target, planted }, i) => {
      const d = data[i];
      stats.hip = Math.max(stats.hip, upper.position.distanceTo(d.hip));
      stats.knee = Math.max(stats.knee, lower.position.distanceTo(d.knee));
      const tip = d.tip.clone().applyMatrix4(lower.matrixWorld);
      const aim = target.clone().applyMatrix4(actor.matrixWorld);
      stats.miss = Math.max(stats.miss, tip.distanceTo(aim));
      if (planted) {
        stats.contact = Math.max(
          stats.contact,
          Math.abs(tip.y - height(tip.x, tip.z)),
        );
        if (!studio && d.last)
          stats.slide = Math.max(
            stats.slide,
            Math.hypot(d.last.x - tip.x, d.last.z - tip.z),
          );
      }
      d.last = planted ? tip : null;
      for (const id of d.ids) {
        const v = skin
          .applyBoneTransform(
            id,
            new T.Vector3().fromBufferAttribute(position, id),
          )
          .applyMatrix4(skin.matrixWorld);
        stats.penetration = Math.max(stats.penetration, height(v.x, v.z) - v.y);
      }
    });
  }
  console.log(mode, stats);
  assert.equal(stats.hip, 0);
  assert.equal(stats.knee, 0);
  assert.ok(stats.minimumSupport >= 4);
  assert.ok(
    stats.miss < 0.000001 && stats.contact < 0.000001 && stats.slide < 0.000001,
  );
  assert.ok(stats.penetration < 0.000001);
}
assert.ok(
  claws.every((c) => c.rotated),
  "Claws must animate",
);
