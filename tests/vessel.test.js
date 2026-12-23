import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { FINISHES } from "../src/armory/material.js";
import { Vessel } from "../src/armory/vessel.js";
import { Discharge } from "../src/effects/discharge.js";

const file = new URL("../public/models/armory/eclipse.glb", import.meta.url);

/** What a finish pours into its glass, without a renderer. */
function poured(name, dull = false) {
  const material = {
    userData: { armory: { uniforms: {}, dull } },
    onBeforeCompile() {},
    customProgramCacheKey: () => "",
  };
  FINISHES[name].dress(material);
  return material.userData.armory.uniforms;
}

test("eclipse: the glass is as large as its shader believes", async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  const doc = await io.read(fileURLToPath(file));
  const found = new Map();
  for (const node of doc.getRoot().listNodes())
    for (const primitive of node.getMesh()?.listPrimitives() ?? [])
      found.set(primitive.getMaterial().getName(), node);
  for (const name of ["ampoule", "phial"]) {
    const node = found.get(name);
    assert.ok(node, `${name} in the model`);
    const { vesselForm } = poured(name);
    // The packer scales a mesh to its longest half: millimetres per unit.
    const unit = node.getWorldScale()[0] * 1000;
    assert.ok(Math.abs(unit - vesselForm.value.x) < 0.3, `${name}: ${unit}`);
  }
  const needle = doc
    .getRoot()
    .listNodes()
    .find((node) => node.getExtras().part === "needle");
  assert.ok(Math.abs(Math.hypot(...needle.getExtras().axis) - 1) < 1e-3);
});

/** The weapon as the vessel sees it, and a way to let time pass. */
function instrument() {
  const [needle, magazine, core] = [1, 2, 3].map(() => new T.Object3D());
  needle.userData.axis = [0, 0, 1];
  const weapon = new T.Group();
  weapon.userData.armory = {
    parts: { needle, magazine },
    rest: new Map([[needle, { quaternion: new T.Quaternion() }]]),
    sockets: { core },
  };
  const vessel = new Vessel(new T.Group(), false);
  let time = 0;
  const pass = (seconds, state) => {
    for (let i = 0; i < seconds * 60; i++)
      vessel.update(1 / 60, weapon, {
        charge: 1,
        magazine: "in",
        working: false,
        yaw: 0,
        pitch: 0,
        tilt: 0,
        time: (time += 1 / 60),
        ...state,
      });
    return vessel.gauge.value.x;
  };
  return { vessel, pass };
}

test("eclipse: the gauge tells what is left", () => {
  const { pass } = instrument();
  for (const charge of [1, 0.5, 0.1, 0])
    assert.ok(Math.abs(pass(1.5, { charge }) - charge) < 0.04, `${charge}`);
});

test("eclipse: the core starves without its vial and wakes with the new one", () => {
  const { vessel, pass } = instrument();
  const reload = { working: true, charge: 0.2 };
  assert.ok(pass(0.8, { ...reload, magazine: "spent" }) < 0.05);
  assert.ok(vessel.life < 0.4, `${vessel.life}`);
  assert.ok(pass(0.5, { ...reload, magazine: "cast" }) < 0.05);
  assert.ok(pass(0.5, { ...reload, magazine: "hand" }) < 0.05);
  // Seated: full, even if the rules only count it at the end of the gesture.
  assert.ok(pass(0.8, { ...reload, magazine: "in" }) > 0.95);
  assert.ok(vessel.life > 0.9, `${vessel.life}`);
});

test("eclipse: a copy in the level never mirrors the one in hand", () => {
  const { pass } = instrument();
  const [held, shown] = [false, true].map((dull) => poured("ampoule", dull));
  pass(2, { charge: 0 });
  assert.ok(held.vesselLife.value.x < 0.4);
  assert.deepEqual(shown.vesselLife.value.toArray(), [1, 0, 1]);
});

test("discharge: an unbroken thread from the barrel to the target", () => {
  const drawn = [];
  const from = new T.Vector3(0.2, 1.5, 0),
    to = new T.Vector3(0, 1.7, -14);
  let rolls = 0;
  const discharge = new Discharge(
    { add: (a, b, how) => drawn.push([a.clone(), b.clone(), how]) },
    (wait, act) => rolls++ || act(),
    { mobile: true },
  );
  discharge.strike(() => from.clone(), to);
  // The main thread alone wears a halo; each part of it is drawn twice.
  const halo = drawn.filter(([, , how]) => how.width > 0.02);
  assert.ok(halo.length > 6);
  const way = new T.Line3(from, to);
  for (const [i, [a, b]] of halo.entries()) {
    if (i && b.distanceTo(to) > 1e-6 && a.distanceTo(from) > 1e-6)
      assert.ok(a.distanceTo(halo[i - 1][1]) < 1e-6, `joint ${i}`);
    const near = way.closestPointToPoint(a, true, new T.Vector3());
    assert.ok(a.distanceTo(near) < 0.25, "close to the line of sight");
  }
  assert.ok(halo.some(([a]) => a.distanceTo(from) < 1e-6));
  assert.ok(halo.some(([, b]) => b.distanceTo(to) < 1e-6));
  assert.ok(drawn.length < 160, `${drawn.length} pieces fit in the pool`);
});
