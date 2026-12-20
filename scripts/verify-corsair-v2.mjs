// Read the exported skins directly. Blender's glTF importer adds a bone display mesh.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AnimationMixer, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

globalThis.ProgressEvent ??= class extends Event {};

for (const [suffix, limit] of [
  ["", 8000],
  ["-lod1", 4000],
  ["-lod2", 1500],
]) {
  const url = new URL(
    "../assets/enemies/versions/v2/skeleton-corsair/skeleton-corsair" +
      suffix +
      ".glb",
    import.meta.url,
  );
  const bytes = await readFile(url);
  const doc = JSON.parse(
    bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12)),
  );
  assert.equal(doc.meshes.length, 1);
  assert.equal(doc.meshes[0].primitives.length, 1);
  const [mat] = doc.materials;
  for (const map of [
    mat.normalTexture,
    mat.emissiveTexture,
    mat.occlusionTexture,
    mat.pbrMetallicRoughness.baseColorTexture,
    mat.pbrMetallicRoughness.metallicRoughnessTexture,
  ]) {
    const image = doc.images[doc.textures[map.index].source];
    assert.ok(doc.bufferViews[image.bufferView].byteLength > 0);
  }
  // Load the original binary buffer, skipping browser-only texture decoding.
  const offset = 28 + bytes.readUInt32LE(12);
  doc.buffers[0].uri =
    "data:application/octet-stream;base64," +
    bytes.subarray(offset).toString("base64");
  doc.materials = [{}];
  const { scene, animations } = await new GLTFLoader().parseAsync(
    JSON.stringify(doc),
    "",
  );
  assert.deepEqual(animations.map((a) => a.name).sort(), [
    "Ability",
    "Death",
    "Hit",
    "Idle",
    "Spawn",
    "Walk",
  ]);
  const mesh = scene.getObjectByProperty("isSkinnedMesh", true);
  const { geometry, skeleton } = mesh;
  const triangles = geometry.index.count / 3;
  assert.ok(triangles <= limit);
  assert.equal(skeleton.bones.length, 17);
  // Count edges by position to account for vertices split across UV and
  // normal seams. Disjoint equipment is expected, open surfaces are not.
  const positions = geometry.getAttribute("position");
  const ids = Array.from({ length: positions.count }, (_, i) =>
    new Vector3().fromBufferAttribute(positions, i).toArray().join(","),
  );
  const edges = new Map();
  for (let i = 0; i < geometry.index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = ids[geometry.index.getX(i + j)];
      const b = ids[geometry.index.getX(i + ((j + 1) % 3))];
      assert.notEqual(a, b);
      const key = a < b ? a + "|" + b : b + "|" + a;
      edges.set(key, (edges.get(key) ?? 0) + (a < b ? 1 : -1));
    }
  }
  assert.ok(
    [...edges.values()].every((n) => n === 0),
    "Open edge or inconsistent winding",
  );
  const joint = (name) => skeleton.bones.find((b) => b.name === name);
  const peg = joint("ShinL"),
    boot = joint("BootR");
  assert.ok(peg && boot);
  scene.updateMatrixWorld(true);
  const mixer = new AnimationMixer(scene);
  const point = new Vector3();
  const pegTip = new Vector3(0.217, 0, -0.013).applyMatrix4(
    peg.matrixWorld.clone().invert(),
  );
  const sole = new Vector3(-0.217, 0, -0.013).applyMatrix4(
    boot.matrixWorld.clone().invert(),
  );
  let maxError = 0;
  for (const clip of animations) {
    const action = mixer.clipAction(clip).play();
    if (clip.name === "Ability") assert.equal(clip.duration, 1.5);
    for (let i = 0; i < 120; i++) {
      const phase = i / 120;
      mixer.setTime(phase * clip.duration);
      scene.updateMatrixWorld(true);
      for (const bone of skeleton.bones)
        assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
      if (clip.name !== "Walk") continue;
      for (const [bone, offset, start, duty] of [
        [peg, pegTip, 0.42, 0.46],
        [boot, sole, 0, 0.62],
      ]) {
        const t = (phase + start) % 1;
        if (t < 0.05 || t > duty - 0.05) continue;
        point.copy(offset).applyMatrix4(bone.matrixWorld);
        const z = mesh.parent.userData.strideMeters * (duty / 2 - t) - 0.035;
        maxError = Math.max(
          maxError,
          Math.hypot(
            point.x - (bone === peg ? 0.22 : -0.22),
            point.y,
            point.z - z,
          ),
        );
      }
    }
    action.stop();
  }
  console.log(
    url.pathname.split("/").pop(),
    triangles,
    "triangles, max stance error",
    maxError,
    "m",
  );
  assert.ok(maxError < 0.002);
}
