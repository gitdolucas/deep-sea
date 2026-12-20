// Read the exported skins directly. Blender's glTF importer adds a bone display mesh.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { AnimationMixer, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

globalThis.ProgressEvent ??= class extends Event {};

for (const [suffix, limit] of [
  ["", 12000],
  ["-lod1", 6000],
  ["-lod2", 2000],
]) {
  const url = new URL(
    "../assets/enemies/versions/v2/zombie-gunner/zombie-gunner" +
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
  assert.equal(skeleton.bones.length, 19);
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
  const gun = joint("Cannon"),
    muzzle = joint("Muzzle"),
    socket = joint("GripSocket");
  assert.ok(gun && muzzle && socket);
  assert.equal(mesh.parent.userData.shotSeconds, 1.2);
  scene.updateMatrixWorld(true);
  const mixer = new AnimationMixer(scene);
  const world = (bone) => bone.getWorldPosition(new Vector3());
  const relative = (bone, offset) =>
    offset.clone().applyMatrix4(bone.matrixWorld.clone().invert());
  const supports = [
    [-1, "BootR", 0.5],
    [1, "BootL", 0],
  ].map(([side, name, start]) => {
    const bone = joint(name);
    return {
      bone,
      side,
      start,
      offset: relative(bone, new Vector3(side * 0.313, 0, 0)),
    };
  });
  const right = relative(
    gun,
    new Vector3(-0.456 - 0.174, 1.948 + 0.012, 0.024 + 0.208),
  );
  const head = joint("Head");
  const skull = relative(head, new Vector3(0.028, 2.02, 0.117));
  let stance = 0,
    grip = 0,
    clearance = Infinity,
    recoil = 0;
  for (const clip of animations) {
    const action = mixer.clipAction(clip).play();
    let before;
    const steps = Math.round(clip.duration * 120);
    for (let i = 0; i < steps; i++) {
      const t = i / 120;
      mixer.setTime(t);
      scene.updateMatrixWorld(true);
      for (const bone of skeleton.bones)
        assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
      const axis = world(muzzle).sub(world(gun)).normalize();
      if (clip.name === "Death" && i === steps - 1) {
        // Skin the actual exported vertices, including the rolling hoops.
        const lowest = [Infinity, Infinity];
        const weights = geometry.getAttribute("skinIndex");
        const vertex = new Vector3();
        for (let k = 0; k < positions.count; k++) {
          const group = skeleton.bones[weights.getX(k)] === gun ? 1 : 0;
          mesh.getVertexPosition(k, vertex).applyMatrix4(mesh.matrixWorld);
          lowest[group] = Math.min(lowest[group], vertex.y);
        }
        console.log("Body / cannon floor offsets", lowest);
        assert.ok(lowest.every((y) => Math.abs(y) < 0.003));
      }
      {
        const point = skull
          .clone()
          .applyMatrix4(head.matrixWorld)
          .sub(world(gun));
        const along = Math.min(0.818, Math.max(-0.68, point.dot(axis)));
        clearance = Math.min(
          clearance,
          point.addScaledVector(axis, -along).length(),
        );
      }
      if (clip.name === "Ability") {
        if (t >= 0.94 && t <= 1.57)
          grip = Math.max(
            grip,
            world(socket).distanceTo(world(joint("HandL"))),
            world(joint("HandR")).distanceTo(
              right.clone().applyMatrix4(gun.matrixWorld),
            ),
          );
        if (i === 144) before = world(muzzle);
        if (i === 156) recoil = before.sub(world(muzzle)).dot(axis);
      }
      if (clip.name !== "Walk") continue;
      for (const { bone, side, start, offset } of supports) {
        const phase = (t / clip.duration + start) % 1;
        if (phase < 0.04 || phase > 0.58) continue;
        const expected = new Vector3(
          0.341 * side,
          0,
          0.82 * (0.31 - phase) - side * 0.071,
        );
        stance = Math.max(
          stance,
          offset.clone().applyMatrix4(bone.matrixWorld).distanceTo(expected),
        );
      }
    }
    action.stop();
  }
  console.log(suffix || "near", triangles, { stance, grip, clearance, recoil });
  assert.ok(stance < 0.002);
  assert.ok(grip < 0.002);
  assert.ok(clearance > 0.38);
  assert.ok(recoil > 0.12);
}
