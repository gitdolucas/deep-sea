import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
export async function loadStoneclaw() {
  // Keep actual geometry, weights and transforms. Skip only browser image decoding.
  const bytes = readFileSync(
    "assets/enemies/versions/v2/stoneclaw/stoneclaw.glb",
  );
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + length).toString());
  assert.equal(json.materials.length, 1);
  json.materials = [{}];
  bytes.write(JSON.stringify(json).padEnd(length, " "), 20);
  return await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    "",
  );
}
