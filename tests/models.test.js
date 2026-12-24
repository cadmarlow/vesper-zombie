import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SURFACES } from "../src/site/surfaces.js";

const MODELS = new URL("../public/models/", import.meta.url);

/** The descriptive part of a binary glTF. */
function header(file) {
  const data = fs.readFileSync(file);
  return JSON.parse(data.toString("utf8", 20, 20 + data.readUInt32LE(12)));
}

// Under WebGPU three.js gives two models of one make the same pipeline. It
// compares the name, size and normalisation of their attributes but not their
// number type: the second model would be read in the format of the first, and
// which one comes first changes from one loading to the next.
test("models that can share a pipeline store their vertices alike", () => {
  const first = new Map();
  for (const name of fs.readdirSync(MODELS, { recursive: true })) {
    if (!name.endsWith(".glb")) continue;
    const { meshes = [], accessors } = header(new URL(name, MODELS));
    for (const { attributes } of meshes.flatMap((mesh) => mesh.primitives)) {
      const all = Object.entries(attributes)
        .map(([label, i]) => ({ label, ...accessors[i] }))
        .sort((a, b) => (a.label < b.label ? -1 : 1));
      const make = all
        .map((a) => `${a.label} ${a.type}${a.normalized ? " n" : ""}`)
        .join(", ");
      const types = all.map((a) => a.componentType).join(" ");
      if (!first.has(make)) first.set(make, { name, types });
      const { name: other, types: expected } = first.get(make);
      assert.equal(types, expected, `${name} against ${other}: ${make}`);
    }
  }
  assert.ok(first.size > 0);
});

// The name of a material says what a thing is made of. A tool that merges the
// materials of the same colour turns every sheet and mattress into paper.
test("the kits of the decor keep the name of every stuff", () => {
  const stuffs = (kit) => {
    const { materials, meshes } = header(new URL(`decor/${kit}.glb`, MODELS));
    return new Set(
      meshes
        .flatMap((mesh) => mesh.primitives)
        .map((primitive) => materials[primitive.material].name),
    );
  };
  const expected = {
    ward: ["linen", "ticking", "burlap", "plaster", "paper"],
    annex: ["linen", "ticking", "burlap", "concrete.mortar", "paper"],
    abbey: ["linen", "shroud", "burlap.rope"],
    yard: ["linen.shroud", "burlap.sand"],
  };
  for (const [kit, names] of Object.entries(expected)) {
    const found = stuffs(kit);
    for (const name of names) assert.ok(found.has(name), `${kit}: ${name}`);
    for (const name of found)
      assert.ok(
        name.split(".")[0] in SURFACES || /^(bulb|glass|skin)\b/.test(name),
        `${kit}: nobody knows how to draw ${name}`,
      );
  }
});
