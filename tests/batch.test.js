import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { Batch } from "../src/site/batch.js";

const phone = { extensions: { has: () => true } },
  bare = { extensions: { has: () => false } };

/** Copies of a sphere of one metre, ahead of the camera or not. */
function setup(places) {
  const geometry = new T.IcosahedronGeometry(1, 3),
    light = new T.IcosahedronGeometry(1, 1);
  for (const g of [geometry, light])
    g.setIndex([...Array(g.attributes.position.count).keys()]);
  const total = (name) =>
    geometry[name].count + (light[name]?.count ?? light.index.count);
  const batch = new Batch(places.length, total("index"), total("index"));
  const id = batch.addPart({ geometry, light });
  for (const [x, z, scale = 1] of places)
    batch.setMatrixAt(
      batch.addInstance(id),
      new T.Matrix4().makeScale(scale, scale, scale).setPosition(x, 0, z),
    );
  const camera = new T.PerspectiveCamera(75, 2, 0.1, 200);
  camera.updateMatrixWorld();
  const look = (z = 0) => {
    camera.position.z = z;
    camera.updateMatrixWorld();
  };
  look();
  const drawn = () =>
    Array.from({ length: batch._multiDrawCount }, (_, i) => ({
      copy: batch._indirectTexture.image.data[i],
      count: batch._multiDrawCounts[i],
      start: batch._multiDrawStarts[i],
    }));
  return { batch, camera, look, drawn, geometry, light };
}

test("a part far away is drawn from its light model, and hidden copies are not", () => {
  const { batch, camera, drawn, geometry, light } = setup([
    [0, -6],
    [0, 8],
    [0, -40],
  ]);
  const { version } = batch._indirectTexture;
  batch.onBeforeRender(phone, null, camera);
  assert.deepEqual(
    drawn().map(({ copy, count }) => [copy, count]),
    [
      [0, geometry.index.count],
      [1, 0],
      [2, light.index.count],
    ],
  );
  const bytes = batch.geometry.index.array.BYTES_PER_ELEMENT;
  assert.equal(drawn()[2].start, geometry.index.count * bytes);
  // Nothing to send while the picture is being drawn.
  assert.equal(batch._indirectTexture.version, version);
});

test("models do not flicker at the limit, and a scope brings the fine one back", () => {
  const { batch, camera, look, drawn, geometry, light } = setup([[0, 0]]);
  const count = (z) => {
    look(z);
    batch.onBeforeRender(phone, null, camera);
    return drawn()[0].count;
  };
  assert.equal(count(16.8), geometry.index.count);
  assert.equal(count(17.2), light.index.count);
  assert.equal(count(16.8), light.index.count);
  assert.equal(count(15), geometry.index.count);
  assert.equal(count(40), light.index.count);
  camera.fov = 20;
  camera.updateProjectionMatrix();
  assert.equal(count(40), geometry.index.count);
});

test("a dot in the distance is left out", () => {
  const { batch, camera, drawn } = setup([
    [0, -50, 0.1],
    [0, -50, 1],
  ]);
  batch.onBeforeRender(phone, null, camera);
  assert.deepEqual(
    drawn().map(({ count }) => count > 0),
    [false, true],
  );
});

test("the lamp casts the shadow of the model that is shown, the moon of the fine one", () => {
  const { batch, camera, drawn, geometry, light } = setup([[0, -40]]);
  const lamp = new T.PerspectiveCamera(60, 1, 0.1, 100);
  lamp.updateMatrixWorld();
  batch.onBeforeShadow(phone, batch, camera, lamp);
  assert.equal(drawn()[0].count, light.index.count);
  const moon = new T.OrthographicCamera(-60, 60, 60, -60, 0.1, 200);
  moon.updateMatrixWorld();
  batch.onBeforeShadow(phone, batch, camera, moon);
  assert.equal(drawn()[0].count, geometry.index.count);
});

test("without multi-draw only the visible copies are listed", () => {
  const { batch, camera, drawn } = setup([
    [0, 8],
    [0, -6],
    [0, 9],
    [0, -40],
  ]);
  batch.onBeforeRender(bare, null, camera);
  assert.deepEqual(
    drawn().map(({ copy }) => copy),
    [1, 3],
  );
  batch.onBeforeRender(phone, null, camera);
  assert.deepEqual(
    drawn().map(({ copy }) => copy),
    [0, 1, 2, 3],
  );
});
