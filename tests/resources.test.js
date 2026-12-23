import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { disposeModel } from "../src/resources.js";
import { prepareSurfaces } from "../src/surfaces.js";

test("disposing a model releases instance buffers and preserves shared textures", () => {
  const geometry = new T.BoxGeometry();
  const shared = new T.Texture();
  shared.userData.sharedSurface = true;
  const owned = new T.Texture();
  const material = new T.MeshBasicMaterial({ map: shared, alphaMap: owned });
  const model = new T.InstancedMesh(geometry, material, 2);
  const events = [];
  for (const [name, object] of Object.entries({
    model,
    geometry,
    material,
    shared,
    owned,
  }))
    object.addEventListener("dispose", () => events.push(name));
  disposeModel(model);
  assert.deepEqual(events.sort(), ["geometry", "material", "model", "owned"]);
});
test("disposing one sprite leaves the geometry that every sprite shares", () => {
  const spent = new T.Sprite(new T.SpriteMaterial());
  const alive = new T.Sprite(new T.SpriteMaterial());
  let released = 0;
  alive.geometry.addEventListener("dispose", () => released++);
  disposeModel(spent);
  assert.equal(released, 0);
});
test("failed surface channels are retried on the next load", async (t) => {
  let calls = 0;
  t.mock.method(console, "warn", () => {});
  t.mock.method(T.TextureLoader.prototype, "loadAsync", async () => {
    calls++;
    throw new Error("offline");
  });
  await prepareSurfaces(false, "ward");
  const initial = calls;
  assert.equal(initial, 8 * 3); // Eight PBR sets of three channels.
  await prepareSurfaces(false, "ward");
  assert.equal(calls, initial * 2);
});
