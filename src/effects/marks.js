import * as T from "three";
import DECALS from "../content/decals.js";
import { markMaterial } from "../site/marks.js";

const LIFT = 0.004;
const up = new T.Vector3(),
  across = new T.Vector3(),
  turning = new T.Quaternion();

/**
 * What the fight leaves on the level: soot and blood, or the holes. One mesh,
 * cut out of the real surfaces (src/site/strike.js) and lit like them. The
 * oldest mark goes when room is needed, so a room remembers a whole fight.
 */
export class Marks {
  /**
   * `most`: triangles kept at once. `cells`: table of the atlas that the
   * `material` shows.
   */
  constructor(
    parent,
    strikes,
    most,
    { cells = DECALS, material = strikes && markMaterial(), order = 2 } = {},
  ) {
    this.strikes = strikes;
    this.most = most;
    this.cells = cells;
    /** Oldest first: { first, count, point, thing, place, growth }. */
    this.kept = [];
    this.head = this.serial = this.used = 0;
    if (!strikes || !material) return;
    const geometry = new T.BufferGeometry();
    for (const [name, size] of [
      ["position", 3],
      ["normal", 3],
      ["uv", 2],
      ["color", 3],
    ])
      geometry.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(most * 3 * size), size).setUsage(
          T.DynamicDrawUsage,
        ),
      );
    geometry.setDrawRange(0, 0);
    this.mesh = new T.Mesh(geometry, material);
    this.mesh.visible = false;
    this.mesh.name = "fresh-marks";
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    // Over the marks that were there before.
    this.mesh.renderOrder = order;
    parent.add(this.mesh);
  }
  /** Tells the renderer which vertices changed, and only those. */
  touch(first, count, names) {
    for (const name of names) {
      const attribute = this.mesh.geometry.attributes[name],
        size = attribute.itemSize * 3;
      attribute.addUpdateRange(first * size, count * size);
      attribute.needsUpdate = true;
    }
  }
  erase(mark) {
    if (mark.gone) return;
    mark.gone = true;
    this.mesh.geometry.attributes.position.array.fill(
      0,
      mark.first * 9,
      (mark.first + mark.count) * 9,
    );
    this.touch(mark.first, mark.count, ["position"]);
  }
  /** First triangle of a free run of `count`, taken from the oldest marks. */
  room(count) {
    const { kept } = this;
    if (this.head + count > this.most) {
      while (kept.length && kept[0].first >= this.head)
        this.erase(kept.shift());
      this.head = 0;
    }
    const first = this.head;
    this.head += count;
    while (kept.length && kept[0].first >= first && kept[0].first < this.head)
      this.erase(kept.shift());
    this.used = Math.max(this.used, this.head);
    return first;
  }
  /**
   * Presses cell `name` of the atlas on the level at `point`. `along`: where
   * the top of the picture points, upwards by default. `turn`: radians around
   * the normal, from there. `scale`: one number, or one for each side. `tone`:
   * a shade, or a linear colour. `depth`: how far it reaches behind and in
   * front. `grow`: seconds it takes to spread. Returns false where nothing is
   * drawn.
   */
  add(
    name,
    point,
    normal,
    {
      scale = 1,
      along = null,
      turn = along ? 0 : Math.random() * 6.28,
      tone = 1,
      depth = null,
      thing = null,
      grow = 0,
    } = {},
  ) {
    const cell = this.cells[name];
    if (!this.mesh || !cell) return false;
    const [width, height] = cell.size.map((v, i) => v * (scale[i] ?? scale));
    if (along && Math.abs(along.dot(normal)) < 0.98) up.copy(along);
    else if (Math.abs(normal.y) > 0.8) up.set(0, 0, -1);
    else up.set(0, 1, 0);
    up.addScaledVector(normal, -up.dot(normal)).normalize();
    turning.setFromAxisAngle(normal, turn);
    up.applyQuaternion(turning);
    across.crossVectors(up, normal);
    const count = this.strikes.drape({
      point,
      normal,
      across,
      up,
      width,
      height,
      depth: depth ?? Math.min(0.16, 0.02 + Math.max(width, height) * 0.2),
      most: Math.min(260, this.most >> 3),
      thing,
    });
    if (!count) return false;
    const first = this.room(count),
      { page } = this.strikes,
      { position, normal: normals, uv, color } = this.mesh.geometry.attributes,
      [u0, v0, u1, v1] = cell.uv,
      // Overlapping marks keep a stable order without a depth fight.
      lift = LIFT + (this.serial++ % 9) * 0.0005;
    for (let i = 0; i < count * 3; i++) {
      const o = (first * 3 + i) * 3,
        w = (first * 3 + i) * 2;
      for (let k = 0; k < 3; k++) {
        const n = page.normal[i * 3 + k];
        position.array[o + k] = page.position[i * 3 + k] + n * lift;
        normals.array[o + k] = n;
        color.array[o + k] = tone[k] ?? tone;
      }
      uv.array[w] = u0 + (u1 - u0) * page.uv[i * 2];
      uv.array[w + 1] = v0 + (v1 - v0) * page.uv[i * 2 + 1];
    }
    const mark = { first, count, point: point.clone(), thing };
    if (thing) mark.place = thing.group.matrixWorld.clone();
    if (grow) {
      mark.growth = {
        age: 0,
        seconds: grow,
        final: position.array.slice(first * 9, (first + count) * 9),
      };
      this.spread(mark, 0);
    }
    this.kept.push(mark);
    this.mesh.visible = true;
    this.mesh.geometry.setDrawRange(0, this.used * 3);
    this.touch(first, count, ["position", "normal", "uv", "color"]);
    return true;
  }
  /** A pool widens fast, then ever more slowly. */
  spread(mark, dt) {
    const g = mark.growth;
    g.age = Math.min(g.seconds, g.age + dt);
    const k = 0.18 + 0.82 * (1 - (1 - g.age / g.seconds) ** 2.2),
      { array } = this.mesh.geometry.attributes.position,
      { x, y, z } = mark.point;
    for (let i = 0; i < g.final.length; i += 3) {
      const o = mark.first * 9 + i;
      array[o] = x + (g.final[i] - x) * k;
      array[o + 1] = y + (g.final[i + 1] - y) * k;
      array[o + 2] = z + (g.final[i + 2] - z) * k;
    }
    this.touch(mark.first, mark.count, ["position"]);
    if (g.age >= g.seconds) mark.growth = null;
  }
  update(dt) {
    for (const mark of this.kept) {
      if (mark.gone) continue;
      if (mark.growth) this.spread(mark, dt);
      // A door that swings open does not leave its holes in the air.
      if (mark.thing && !mark.place.equals(mark.thing.group.matrixWorld))
        this.erase(mark);
    }
  }
}
