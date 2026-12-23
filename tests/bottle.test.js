import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as T from "three";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { FULL, levelOf } from "../src/armory/bottle.js";
import { inside } from "../src/armory/glass.js";
import { FINISHES } from "../src/armory/material.js";
import { TonicView } from "../src/armory/tonic.js";
import { PERKS } from "../src/content/rules.js";
import { TONIC } from "../src/content/services.js";

const folder = new URL("../public/models/armory/", import.meta.url);
const bytes = (file) => fs.statSync(new URL(file, folder)).size;
await MeshoptDecoder.ready;
const doc = await new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder })
  .read(fileURLToPath(new URL("tonic.glb", folder)));
const nodes = doc.getRoot().listNodes(),
  kinds = Object.keys(PERKS);

/** The model as three sees it, its triangles in metres. */
function model() {
  const build = (node) => {
    const mesh = node.getMesh(),
      o = mesh ? new T.Mesh(new T.BufferGeometry()) : new T.Group();
    o.name = node.getName();
    o.userData = { ...node.getExtras() };
    o.applyMatrix4(new T.Matrix4().fromArray(node.getMatrix()));
    if (mesh) {
      const [primitive] = mesh.listPrimitives(),
        position = primitive.getAttribute("POSITION"),
        place = [];
      for (const i of primitive.getIndices().getArray())
        place.push(...position.getElement(i, []));
      o.geometry.setAttribute(
        "position",
        new T.Float32BufferAttribute(place, 3),
      );
      const name = primitive.getMaterial().getName();
      o.material = new T.MeshBasicMaterial({ name, side: T.DoubleSide });
      o.material.userData.bottle = name === "tonic_glass";
    }
    for (const child of node.listChildren()) o.add(build(child));
    return o;
  };
  const root = new T.Group();
  for (const node of doc.getRoot().listScenes()[0].listChildren())
    root.add(build(node));
  root.updateMatrixWorld(true);
  return root;
}

test("tonic: every kind has its label and what it is made from, within budget", () => {
  const parts = nodes.map((node) => node.getExtras().part);
  for (const part of [
    "cap",
    "crumb",
    ...kinds.flatMap((kind) => [`label_${kind}`, `organ_${kind}`]),
  ])
    assert.ok(parts.includes(part), part);
  let triangles = 0;
  for (const mesh of doc.getRoot().listMeshes())
    for (const primitive of mesh.listPrimitives()) {
      triangles += primitive.getIndices().getCount() / 3;
      assert.ok(FINISHES[primitive.getMaterial().getName()], "known finish");
    }
  assert.ok(triangles < 11000, `${triangles} triangles`);
  const [desktop, phone] = [1024, 768].map(
    (size) =>
      bytes("tonic.glb") +
      bytes(`tonic-normal-${size}.webp`) +
      bytes(`tonic-wear-${size}.webp`),
  );
  assert.ok(phone < desktop && desktop < 400_000, `${phone}, ${desktop} bytes`);
});

test("tonic: the neck is open once the cork is out", () => {
  const root = model();
  root.traverse((o) => {
    if (o.userData.part) o.visible = false;
  });
  const whole = [];
  root.traverseVisible((o) => o.isMesh && whole.push(o));
  const down = new T.Raycaster(
    new T.Vector3(0.002, 0.25, 0.001),
    new T.Vector3(0, -1, 0),
  );
  const [first] = down.intersectObjects(whole, false);
  assert.ok(first.point.y < 0.15, `closed at ${first.point.y} m`);
});

test("tonic: a liquid keeps its volume whichever way the bottle turns", () => {
  const up = new T.Vector3();
  for (let i = 0; i < 40; i++) {
    up.set(Math.sin(i * 2.4), Math.cos(i * 0.9), Math.sin(i * 1.7)).normalize();
    let last = -Infinity;
    for (const volume of [10, 42, 150, FULL]) {
      const level = levelOf(volume, up);
      assert.ok(level > last, `${volume} ml at ${level} mm`);
      last = level;
    }
  }
  // Standing, it fills the shoulder and leaves the neck free; the label hides
  // the level of a half empty one.
  const full = levelOf(FULL, up.set(0, 1, 0));
  assert.ok(full > 100 && full < 125, `${full} mm`);
  assert.ok(levelOf(100, up) < 76);
});

/** A drink without a renderer; `each(view, places, time)` in every frame. */
function drink(kind, { mobile = false, until = TONIC.duration, each } = {}) {
  const places = {},
    vm = {
      mobile,
      root: new T.Group(),
      muzzleLight: {},
      drawn: 0,
      draw: () => vm.drawn++,
      arms: {
        root: new T.Group(),
        shoulderOffset: { left: new T.Vector3(), right: new T.Vector3() },
        solve: (side, hand) => (places[side] = hand.knuckle.clone()),
      },
    };
  new T.Group().add(vm.root, new T.HemisphereLight(), new T.PointLight());
  const view = new TonicView(vm);
  view.prepare(model());
  const play = (kind, until, each) => {
    const state = { kind, elapsed: 0 },
      dt = 1 / 120;
    for (let time = 0; time <= until; time += dt) {
      state.elapsed = time;
      const shown = view.draw({ tonic: state, dt, time, speed: 1 });
      if (shown) each?.(view, places, time);
    }
  };
  play(kind, until, each);
  return { view, vm, play };
}
/** A point of a part, in the view. */
const seen = (o, y = 0) => new T.Vector3(0, y, 0).applyMatrix4(o.matrixWorld);

for (const kind of kinds)
  test(`tonic: ${kind} is opened, drunk and thrown away in one movement`, () => {
    const last = {};
    let sip = null;
    const { view, vm } = drink(kind, {
      each({ current, organ }, places, time) {
        for (const [side, place] of Object.entries(places)) {
          const speed = last[side] ? place.distanceTo(last[side]) * 120 : 0;
          assert.ok(speed < 12, `${side} hand at ${speed} m/s, ${time} s`);
          last[side] = place;
        }
        if (time > TONIC.crack && time < 1.26)
          assert.ok(
            seen(current.cap).distanceTo(places.right) < 0.05,
            `the cork stays in the hand, ${time} s`,
          );
        if (Math.abs(time - TONIC.consume) < 0.005)
          sip = seen(current.root, 0.163);
        // What lies in it never comes through the glass.
        const { x, y, z } = organ.at;
        assert.ok(y > 8 && Math.hypot(x, z) < 26, `it lies at ${[x, y, z]}`);
        assert.ok(organ.parts[kind].visible);
        assert.equal(
          Object.values(organ.parts).filter((part) => part.visible).length,
          1,
        );
      },
    });
    // At the mouth, give or take the sway of a body.
    assert.ok(sip.distanceTo(new T.Vector3(-0.075, -0.13, -0.105)) < 0.02);
    assert.equal(view.root.visible, false);
    assert.equal(vm.drawn, 1, "the weapon comes back once");
    assert.ok(Math.abs(view.draught.volume - 42) < 1);
  });

test("tonic: phones show the label above the ammunition, then drink alike", () => {
  const heights = (mobile) => {
    const at = {};
    drink("speed", {
      mobile,
      each({ current }, _, time) {
        for (const key of [0.6, TONIC.consume])
          if (Math.abs(time - key) < 0.005) at[key] = seen(current.root).y;
      },
    });
    return at;
  };
  const desktop = heights(false),
    phone = heights(true);
  assert.ok(phone[0.6] - desktop[0.6] > 0.035);
  assert.ok(Math.abs(phone[TONIC.consume] - desktop[TONIC.consume]) < 1e-3);
});

test("tonic: an interrupted drink leaves nothing to the next one", () => {
  for (const until of [0.5, TONIC.crack + 0.05, 1.6, TONIC.toss + 0.1]) {
    const { view, play } = drink("health", { until });
    view.stop();
    assert.equal(view.root.visible, false);
    let first = null;
    play("focus", TONIC.duration, ({ labels, draught, current }) => {
      first ??= [draught.volume, seen(current.root).y];
      assert.ok(labels.focus.visible && !labels.health.visible);
    });
    assert.equal(first[0], FULL);
    assert.ok(first[1] < -0.3, "a new bottle comes from below");
  }
});

test("tonic: both renderers are told the same of the glass", () => {
  const [glsl, wgsl] = ["armory", "gpu"].map((name) =>
    fs.readFileSync(
      new URL(`../src/${name}/glass.js`, import.meta.url),
      "utf8",
    ),
  );
  for (const name of Object.keys(inside)) {
    assert.match(glsl, new RegExp(`uniform \\w+ ${name};`));
    assert.match(wgsl, new RegExp(`param\\("${name}"`));
  }
});
