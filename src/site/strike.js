import { Box3, Matrix4, Vector3 } from "three";

const CELL = 2;
/** How a surface answers a blow, whatever its look (see surfaces.js). */
const MATTER = new Map(
  Object.entries({
    plaster: "paint render panels plaster wax",
    ceramic: "tiles tilefloor ceramic",
    stone: "slate cobble masonry ashlar limestone stone",
    concrete: "concrete formwork screed",
    metal: "painted steel iron rust brass metal",
    wood: "boards wood oldwood varnish",
    bark: "bark",
    bone: "bone ossuary skulls",
    cloth: "lino linen ticking leather burlap cloth paper rubber plastic",
    earth: "mud earth",
    // A winding sheet is never empty.
    flesh: "flesh skin shroud",
    glass: "glass stained filth vial soot bulb opal flame",
  }).flatMap(([matter, names]) =>
    names.split(" ").map((name) => [name, matter]),
  ),
);
export const matterOf = (name) => MATTER.get(name) || "plaster";
// Drawn from both sides, so struck from both sides.
const THIN = new Set(
  "linen shroud burlap cloth paper glass stained filth vial soot".split(" "),
);

/** Matters with a grain: it runs along v in all their pictures. */
const GRAINED = new Set(["wood", "bark"]);

const inverse = new Matrix4(),
  inside = new Box3(),
  edge = new Vector3(),
  other = new Vector3();

/** Nearest triangle of a mesh on a ray: its index, or -1. `reach.t` shrinks. */
function nearest(mesh, list, from, to, ray, reach) {
  const { position: p, index, thin } = mesh,
    [ox, oy, oz, dx, dy, dz] = ray;
  let face = -1;
  for (let q = from; q < to; q++) {
    const i = (list ? list[q] : q) * 3,
      a = index[i] * 3,
      b = index[i + 1] * 3,
      c = index[i + 2] * 3;
    const ax = p[a],
      ay = p[a + 1],
      az = p[a + 2],
      ux = p[b] - ax,
      uy = p[b + 1] - ay,
      uz = p[b + 2] - az,
      vx = p[c] - ax,
      vy = p[c + 1] - ay,
      vz = p[c + 2] - az;
    const px = dy * vz - dz * vy,
      py = dz * vx - dx * vz,
      pz = dx * vy - dy * vx;
    const det = ux * px + uy * py + uz * pz;
    // What faces away is not drawn: a round never marks it.
    if (det < 1e-13 && !(thin && det < -1e-13)) continue;
    const k = 1 / det,
      sx = ox - ax,
      sy = oy - ay,
      sz = oz - az;
    const u = (sx * px + sy * py + sz * pz) * k;
    if (u < 0 || u > 1) continue;
    const qx = sy * uz - sz * uy,
      qy = sz * ux - sx * uz,
      qz = sx * uy - sy * ux;
    const v = (dx * qx + dy * qy + dz * qz) * k;
    if (v < 0 || u + v > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) * k;
    if (t > 1e-4 && t < reach.t) {
      reach.t = t;
      face = i / 3;
    }
  }
  return face;
}
/** Which triangles of a mesh reach into a box, out of `list[from…to]`. */
function reaching({ position: p, index }, list, from, to, { min, max }) {
  const kept = [];
  for (let q = from; q < to; q++) {
    const face = list ? list[q] : q,
      a = index[face * 3] * 3,
      b = index[face * 3 + 1] * 3,
      c = index[face * 3 + 2] * 3;
    if (
      (p[a] < min.x && p[b] < min.x && p[c] < min.x) ||
      (p[a] > max.x && p[b] > max.x && p[c] > max.x) ||
      (p[a + 2] < min.z && p[b + 2] < min.z && p[c + 2] < min.z) ||
      (p[a + 2] > max.z && p[b + 2] > max.z && p[c + 2] > max.z) ||
      (p[a + 1] < min.y && p[b + 1] < min.y && p[c + 1] < min.y) ||
      (p[a + 1] > max.y && p[b + 1] > max.y && p[c + 1] > max.y)
    )
      continue;
    kept.push(face);
  }
  return kept;
}
/** Does a ray enter a box before `limit`? */
function enters(box, o, [x, y, z, dx, dy, dz], limit) {
  let near = 0,
    far = limit;
  for (const [p, d, a, b] of [
    [x, dx, box[o], box[o + 3]],
    [y, dy, box[o + 1], box[o + 4]],
    [z, dz, box[o + 2], box[o + 5]],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (p < a || p > b) return false;
      continue;
    }
    const s = (a - p) / d,
      t = (b - p) / d;
    near = Math.max(near, Math.min(s, t));
    far = Math.min(far, Math.max(s, t));
    if (near > far) return false;
  }
  return true;
}
function carry({ elements: m }, [x, y, z, dx, dy, dz]) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
    m[0] * dx + m[4] * dy + m[8] * dz,
    m[1] * dx + m[5] * dy + m[9] * dz,
    m[2] * dx + m[6] * dy + m[10] * dz,
  ];
}

// Corners of a polygon being cut: x, y, z in the stamp's frame, then a normal.
const SIZE = 6,
  MOST = 14;
let shape = new Float32Array(MOST * SIZE),
  spare = new Float32Array(MOST * SIZE);
/** Keeps the part of the polygon where side * coordinate <= limit. */
function cut(count, axis, side, limit) {
  let kept = 0;
  for (let i = 0; i < count; i++) {
    const a = i * SIZE,
      b = ((i + 1) % count) * SIZE,
      da = limit - side * shape[a + axis],
      db = limit - side * shape[b + axis];
    if (da >= 0) {
      for (let k = 0; k < SIZE; k++) spare[kept * SIZE + k] = shape[a + k];
      kept++;
    }
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      for (let k = 0; k < SIZE; k++)
        spare[kept * SIZE + k] =
          shape[a + k] + (shape[b + k] - shape[a + k]) * t;
      kept++;
    }
  }
  [shape, spare] = [spare, shape];
  return kept;
}

/**
 * The level as it is drawn, for the eye only. The rules of the game cast
 * against broad boxes; a bullet hole belongs on the plaster itself. This walks
 * a grid of the real triangles, and cuts marks out of them.
 */
export class Strikes {
  /**
   * `sheets`: [{ finish, position, normal, uv, index }] of the built shell.
   * `copies`: fixed props of a DecorSet. `loose`: its moving parts.
   * `wet(x, z)`: does water stand there?
   */
  constructor({ sheets, copies, loose, wet = () => false }) {
    this.wet = wet;
    this.copies = copies;
    this.loose = loose;
    this.flat = new WeakMap();
    this.back = new Array(copies.length);
    this.seen = new Uint32Array(copies.length);
    this.turn = 0;
    this.join(sheets);
    this.frame();
    this.box = new Float32Array(copies.length * 6);
    copies.forEach((copy, k) => this.measure(copy, k * 6));
    const { position, index } = this.shell;
    this.walls = this.sort(index.length / 3, (t, add) => {
      let x1 = Infinity,
        x2 = -Infinity,
        z1 = Infinity,
        z2 = -Infinity;
      for (let k = 0; k < 3; k++) {
        const v = index[t * 3 + k] * 3;
        x1 = Math.min(x1, position[v]);
        x2 = Math.max(x2, position[v]);
        z1 = Math.min(z1, position[v + 2]);
        z2 = Math.max(z2, position[v + 2]);
      }
      add(x1, x2, z1, z2);
    });
    this.props = this.sort(copies.length, (k, add) => {
      const o = k * 6,
        { box } = this;
      add(box[o], box[o + 3], box[o + 2], box[o + 5]);
    });
    // Result of drape(): a page of triangles, reused by every mark.
    this.page = {
      position: new Float32Array(0),
      normal: new Float32Array(0),
      uv: new Float32Array(0),
    };
  }
  /** One mesh out of every sheet, with the matter of each triangle. */
  join(sheets) {
    const sum = (key) => sheets.reduce((n, sheet) => n + sheet[key].length, 0);
    const position = new Float32Array(sum("position")),
      normal = new Float32Array(position.length),
      uv = new Float32Array((position.length / 3) * 2),
      index = new Uint32Array(sum("index")),
      finish = new Uint16Array(index.length / 3);
    let v = 0,
      i = 0;
    sheets.forEach((sheet, order) => {
      position.set(sheet.position, v);
      normal.set(sheet.normal, v);
      if (sheet.uv) uv.set(sheet.uv, (v / 3) * 2);
      for (let k = 0; k < sheet.index.length; k++)
        index[i + k] = sheet.index[k] + v / 3;
      finish.fill(order, i / 3, (i + sheet.index.length) / 3);
      v += sheet.position.length;
      i += sheet.index.length;
    });
    this.shell = { position, normal, uv, index, finish, thin: false };
    this.finishes = sheets.map((sheet) => sheet.finish);
  }
  frame() {
    const { position } = this.shell;
    let x1 = Infinity,
      x2 = -Infinity,
      z1 = Infinity,
      z2 = -Infinity;
    for (let i = 0; i < position.length; i += 3) {
      x1 = Math.min(x1, position[i]);
      x2 = Math.max(x2, position[i]);
      z1 = Math.min(z1, position[i + 2]);
      z2 = Math.max(z2, position[i + 2]);
    }
    this.x = x1;
    this.z = z1;
    this.columns = Math.max(1, Math.ceil((x2 - x1) / CELL) || 1);
    this.rows = Math.max(1, Math.ceil((z2 - z1) / CELL) || 1);
  }
  column(x) {
    return Math.min(
      this.columns - 1,
      Math.max(0, Math.floor((x - this.x) / CELL)),
    );
  }
  row(z) {
    return Math.min(
      this.rows - 1,
      Math.max(0, Math.floor((z - this.z) / CELL)),
    );
  }
  /** Which cells each item touches: items of cell c are list[at[c]…at[c+1]]. */
  sort(count, bounds) {
    const at = new Uint32Array(this.columns * this.rows + 1);
    const visit = (then) => {
      for (let k = 0; k < count; k++)
        bounds(k, (x1, x2, z1, z2) => {
          for (let r = this.row(z1); r <= this.row(z2); r++)
            for (let c = this.column(x1); c <= this.column(x2); c++)
              then(r * this.columns + c, k);
        });
    };
    visit((cell) => at[cell + 1]++);
    for (let c = 1; c < at.length; c++) at[c] += at[c - 1];
    const list = new Uint32Array(at[at.length - 1]),
      next = at.slice();
    visit((cell, k) => {
      list[next[cell]++] = k;
    });
    return { at, list };
  }
  /** World box of a copy, all its parts together. */
  measure({ parts, place }, o) {
    const { box } = this;
    box.fill(Infinity, o, o + 3);
    box.fill(-Infinity, o + 3, o + 6);
    for (const { geometry } of parts) {
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      for (let corner = 0; corner < 8; corner++) {
        edge
          .set(
            corner & 1 ? max.x : min.x,
            corner & 2 ? max.y : min.y,
            corner & 4 ? max.z : min.z,
          )
          .applyMatrix4(place);
        for (let k = 0; k < 3; k++) {
          const v = edge.getComponent(k);
          box[o + k] = Math.min(box[o + k], v);
          box[o + 3 + k] = Math.max(box[o + 3 + k], v);
        }
      }
    }
  }
  mesh({ kind, geometry }) {
    let mesh = this.flat.get(geometry);
    if (!mesh) {
      mesh = {
        position: geometry.attributes.position.array,
        normal: geometry.attributes.normal.array,
        uv: geometry.attributes.uv?.array,
        index: geometry.index.array,
        thin: THIN.has(kind),
      };
      this.flat.set(geometry, mesh);
    }
    return mesh;
  }
  /**
   * First surface on a ray: { t, point, normal, matter, name, grain, thing }
   * or null. `name`: what it is made of (see surfaces.js), `grain`: the way
   * its fibres run, null without any. `thing` is the moving part that was hit,
   * if any.
   */
  cast(origin, direction, reach = 60) {
    const ray = [
      origin.x,
      origin.y,
      origin.z,
      direction.x,
      direction.y,
      direction.z,
    ];
    const best = { t: reach };
    let struck = null;
    const parts = (list, back, place, thing) => {
      const local = carry(back, ray);
      for (const part of list) {
        const mesh = this.mesh(part),
          face = nearest(mesh, null, 0, mesh.index.length / 3, local, best);
        if (face >= 0) struck = { mesh, face, place, thing, name: part.kind };
      }
    };
    for (const thing of this.loose) {
      const { group, reach: size, parts: list } = thing;
      if (!group.visible) continue;
      const { elements: m } = group.matrixWorld;
      edge.set(m[12] - ray[0], m[13] - ray[1], m[14] - ray[2]);
      const along = edge.dot(direction);
      if (along < -size || along - size > best.t) continue;
      if (edge.lengthSq() - along * along > size * size) continue;
      parts(
        list,
        inverse.copy(group.matrixWorld).invert(),
        group.matrixWorld,
        thing,
      );
    }
    this.turn++;
    const { columns, rows, walls, props } = this;
    const [ox, , oz, dx, , dz] = ray,
      stepX = dx < 0 ? -1 : 1,
      stepZ = dz < 0 ? -1 : 1;
    let column = Math.floor((ox - this.x) / CELL),
      row = Math.floor((oz - this.z) / CELL),
      t = 0;
    const wideX = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity,
      wideZ = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
    let nextX =
        wideX < Infinity
          ? ((column + (dx > 0 ? 1 : 0)) * CELL + this.x - ox) / dx
          : Infinity,
      nextZ =
        wideZ < Infinity
          ? ((row + (dz > 0 ? 1 : 0)) * CELL + this.z - oz) / dz
          : Infinity;
    while (t <= best.t) {
      if (column >= 0 && row >= 0 && column < columns && row < rows) {
        const cell = row * columns + column;
        const face = nearest(
          this.shell,
          walls.list,
          walls.at[cell],
          walls.at[cell + 1],
          ray,
          best,
        );
        if (face >= 0)
          struck = {
            mesh: this.shell,
            face,
            place: null,
            thing: null,
            name: this.finishes[this.shell.finish[face]],
          };
        for (let q = props.at[cell]; q < props.at[cell + 1]; q++) {
          const k = props.list[q];
          if (this.seen[k] === this.turn) continue;
          this.seen[k] = this.turn;
          if (!enters(this.box, k * 6, ray, best.t)) continue;
          const copy = this.copies[k];
          this.back[k] ||= copy.place.clone().invert();
          parts(copy.parts, this.back[k], copy.place, null);
        }
      } else if (
        (column < 0 && stepX < 0) ||
        (column >= columns && stepX > 0) ||
        (row < 0 && stepZ < 0) ||
        (row >= rows && stepZ > 0)
      )
        break;
      if (nextX < nextZ) {
        t = nextX;
        nextX += wideX;
        column += stepX;
      } else {
        t = nextZ;
        nextZ += wideZ;
        row += stepZ;
      }
    }
    return struck && this.answer(struck, origin, direction, best.t);
  }
  /**
   * What stands in a small box of the world, for whoever looks at one place
   * many times over. Its `cast` answers like the one above, as long as the ray
   * stays in the box, and only goes through the triangles that are there.
   */
  around(box) {
    const { walls, props } = this,
      found = [];
    const gather = (mesh, list, from, to, limits, rest) => {
      const near = reaching(mesh, list, from, to, limits);
      if (near.length) found.push({ mesh, list: near, ...rest });
    };
    const parts = (list, back, place, thing) => {
      inside.copy(box).applyMatrix4(back);
      for (const part of list) {
        const mesh = this.mesh(part),
          rest = { back, place, thing, name: part.kind };
        gather(mesh, null, 0, mesh.index.length / 3, inside, rest);
      }
    };
    for (const thing of this.loose) {
      const { matrixWorld: place, visible } = thing.group;
      edge.setFromMatrixPosition(place);
      if (visible && box.distanceToPoint(edge) <= thing.reach)
        parts(thing.parts, place.clone().invert(), place, thing);
    }
    this.turn++;
    for (let r = this.row(box.min.z); r <= this.row(box.max.z); r++)
      for (let c = this.column(box.min.x); c <= this.column(box.max.x); c++) {
        const cell = r * this.columns + c,
          shell = { back: null, place: null, thing: null, name: null };
        gather(
          this.shell,
          walls.list,
          walls.at[cell],
          walls.at[cell + 1],
          box,
          shell,
        );
        for (let q = props.at[cell]; q < props.at[cell + 1]; q++) {
          const k = props.list[q];
          if (this.seen[k] === this.turn) continue;
          this.seen[k] = this.turn;
          inside.min.fromArray(this.box, k * 6);
          inside.max.fromArray(this.box, k * 6 + 3);
          if (!inside.intersectsBox(box)) continue;
          const copy = this.copies[k];
          this.back[k] ||= copy.place.clone().invert();
          parts(copy.parts, this.back[k], copy.place, null);
        }
      }
    const cast = (origin, direction, reach) => {
      const ray = [...origin.toArray(), ...direction.toArray()],
        best = { t: reach };
      let struck = null;
      for (const { mesh, list, back, place, thing, name } of found) {
        const local = back ? carry(back, ray) : ray,
          face = nearest(mesh, list, 0, list.length, local, best);
        if (face < 0) continue;
        struck = { mesh, face, place, thing, name };
        struck.name ??= this.finishes[mesh.finish[face]];
      }
      return struck && this.answer(struck, origin, direction, best.t);
    };
    return { cast };
  }
  /** What is told about a triangle that was struck: see `cast`. */
  answer(struck, origin, direction, t) {
    const point = new Vector3().copy(origin).addScaledVector(direction, t),
      normal = this.facing(struck);
    // The back of a sheet or of a pane answers like its front.
    if (normal.dot(direction) > 0) normal.negate();
    let matter = matterOf(struck.name);
    if (normal.y > 0.7 && point.y < 0.12 && this.wet(point.x, point.z))
      matter = "water";
    return {
      t,
      point,
      normal,
      matter,
      name: struck.name,
      grain: GRAINED.has(matter) ? this.grain(struck) : null,
      thing: struck.thing,
    };
  }
  /** Where v grows on a struck triangle, in world space. */
  grain({ mesh, face, place }) {
    const { position: p, uv, index } = mesh;
    if (!uv) return null;
    const [a, b, c] = [0, 1, 2].map((k) => index[face * 3 + k]),
      ub = uv[b * 2] - uv[a * 2],
      vb = uv[b * 2 + 1] - uv[a * 2 + 1],
      uc = uv[c * 2] - uv[a * 2],
      vc = uv[c * 2 + 1] - uv[a * 2 + 1],
      area = ub * vc - uc * vb;
    if (Math.abs(area) < 1e-12) return null;
    const way = new Vector3().fromArray(
      [0, 1, 2].map(
        (k) =>
          (ub * (p[c * 3 + k] - p[a * 3 + k]) -
            uc * (p[b * 3 + k] - p[a * 3 + k])) /
          area,
      ),
    );
    if (place) way.transformDirection(place);
    return way.lengthSq() > 1e-12 ? way.normalize() : null;
  }
  /** Plane of a struck triangle, in world space. */
  facing({ mesh, face, place }) {
    const { position: p, index } = mesh,
      [a, b, c] = [0, 1, 2].map((k) => index[face * 3 + k] * 3);
    edge.set(p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]);
    other.set(p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]);
    const normal = new Vector3().crossVectors(edge, other);
    if (place) normal.transformDirection(place);
    return normal.normalize();
  }
  /**
   * Cuts the level under a stamp of `width` by `height` metres held against
   * it: the triangles found in this.page follow mouldings and stop at edges.
   * Returns how many there are.
   */
  drape({ point, normal, across, up, width, height, depth, most, thing }) {
    const { page } = this;
    if (page.position.length < most * 9) {
      page.position = new Float32Array(most * 9);
      page.normal = new Float32Array(most * 9);
      page.uv = new Float32Array(most * 6);
    }
    let count = 0;
    const halfX = width / 2,
      halfY = height / 2;
    const stamp = (mesh, list, from, to, place) => {
      // Each axis of the stamp as a linear form of the mesh's own coordinates.
      const m = place?.elements;
      const [fx, fy, fz] = [across, up, normal].map((axis) => {
        const rest = -axis.dot(point);
        return m
          ? [
              m[0] * axis.x + m[1] * axis.y + m[2] * axis.z,
              m[4] * axis.x + m[5] * axis.y + m[6] * axis.z,
              m[8] * axis.x + m[9] * axis.y + m[10] * axis.z,
              m[12] * axis.x + m[13] * axis.y + m[14] * axis.z + rest,
            ]
          : [axis.x, axis.y, axis.z, rest];
      });
      const { position: p, normal: n, index, thin } = mesh;
      for (let q = from; q < to && count < most; q++) {
        const i = (list ? list[q] : q) * 3;
        for (let k = 0; k < 3; k++) {
          const v = index[i + k] * 3,
            x = p[v],
            y = p[v + 1],
            z = p[v + 2],
            o = k * SIZE;
          shape[o] = fx[0] * x + fx[1] * y + fx[2] * z + fx[3];
          shape[o + 1] = fy[0] * x + fy[1] * y + fy[2] * z + fy[3];
          shape[o + 2] = fz[0] * x + fz[1] * y + fz[2] * z + fz[3];
        }
        const s = shape;
        if (
          Math.min(s[0], s[6], s[12]) > halfX ||
          Math.max(s[0], s[6], s[12]) < -halfX ||
          Math.min(s[1], s[7], s[13]) > halfY ||
          Math.max(s[1], s[7], s[13]) < -halfY ||
          Math.min(s[2], s[8], s[14]) > depth ||
          Math.max(s[2], s[8], s[14]) < -depth
        )
          continue;
        // Only what looks toward the stamp, or nearly.
        const ux = s[6] - s[0],
          uy = s[7] - s[1],
          uz = s[8] - s[2],
          vx = s[12] - s[0],
          vy = s[13] - s[1],
          vz = s[14] - s[2];
        const nx = uy * vz - uz * vy,
          ny = uz * vx - ux * vz,
          nz = ux * vy - uy * vx,
          slope = nz / (Math.hypot(nx, ny, nz) || 1);
        const behind = thin && slope < 0;
        if ((behind ? -slope : slope) < 0.28) continue;
        for (let k = 0; k < 3; k++) {
          const v = index[i + k] * 3,
            o = k * SIZE + 3,
            sign = behind ? -1 : 1;
          s[o] = (fx[0] * n[v] + fx[1] * n[v + 1] + fx[2] * n[v + 2]) * sign;
          s[o + 1] =
            (fy[0] * n[v] + fy[1] * n[v + 1] + fy[2] * n[v + 2]) * sign;
          s[o + 2] =
            (fz[0] * n[v] + fz[1] * n[v + 1] + fz[2] * n[v + 2]) * sign;
        }
        let corners = 3;
        for (const [axis, limit] of [
          [0, halfX],
          [1, halfY],
          [2, depth],
        ]) {
          if (corners > 2) corners = cut(corners, axis, 1, limit);
          if (corners > 2) corners = cut(corners, axis, -1, limit);
        }
        for (let k = 1; k + 1 < corners && count < most; k++, count++)
          [0, behind ? k + 1 : k, behind ? k : k + 1].forEach((corner, j) => {
            const c = corner * SIZE,
              o = count * 9 + j * 3,
              w = count * 6 + j * 2;
            const x = shape[c],
              y = shape[c + 1],
              z = shape[c + 2],
              l = Math.hypot(shape[c + 3], shape[c + 4], shape[c + 5]) || 1,
              a = shape[c + 3] / l,
              b = shape[c + 4] / l,
              d = shape[c + 5] / l;
            page.position[o] = point.x + across.x * x + up.x * y + normal.x * z;
            page.position[o + 1] =
              point.y + across.y * x + up.y * y + normal.y * z;
            page.position[o + 2] =
              point.z + across.z * x + up.z * y + normal.z * z;
            page.normal[o] = across.x * a + up.x * b + normal.x * d;
            page.normal[o + 1] = across.y * a + up.y * b + normal.y * d;
            page.normal[o + 2] = across.z * a + up.z * b + normal.z * d;
            page.uv[w] = x / width + 0.5;
            page.uv[w + 1] = y / height + 0.5;
          });
      }
    };
    if (thing) {
      for (const part of thing.parts) {
        const mesh = this.mesh(part);
        stamp(mesh, null, 0, mesh.index.length / 3, thing.group.matrixWorld);
      }
      return count;
    }
    const spanOf = (k) =>
      Math.abs(across.getComponent(k)) * halfX +
      Math.abs(up.getComponent(k)) * halfY +
      Math.abs(normal.getComponent(k)) * depth;
    const [sx, sy, sz] = [0, 1, 2].map(spanOf);
    this.turn++;
    for (let r = this.row(point.z - sz); r <= this.row(point.z + sz); r++)
      for (
        let c = this.column(point.x - sx);
        c <= this.column(point.x + sx);
        c++
      ) {
        const cell = r * this.columns + c,
          { walls, props, box } = this;
        // A triangle that spans two cells must not be cut out twice.
        const first = [];
        for (let q = walls.at[cell]; q < walls.at[cell + 1]; q++)
          if (this.owns(walls.list[q], r, c, point, sx, sz))
            first.push(walls.list[q]);
        stamp(this.shell, first, 0, first.length, null);
        for (let q = props.at[cell]; q < props.at[cell + 1]; q++) {
          const k = props.list[q],
            o = k * 6;
          if (this.seen[k] === this.turn) continue;
          this.seen[k] = this.turn;
          if (
            box[o] > point.x + sx ||
            box[o + 3] < point.x - sx ||
            box[o + 1] > point.y + sy ||
            box[o + 4] < point.y - sy ||
            box[o + 2] > point.z + sz ||
            box[o + 5] < point.z - sz
          )
            continue;
          const { parts, place } = this.copies[k];
          for (const part of parts) {
            const mesh = this.mesh(part);
            stamp(mesh, null, 0, mesh.index.length / 3, place);
          }
        }
      }
    return count;
  }
  /** Is (r, c) the first cell of the search that holds this triangle? */
  owns(t, r, c, point, sx, sz) {
    const { position: p, index } = this.shell;
    let x = Infinity,
      z = Infinity;
    for (let k = 0; k < 3; k++) {
      const v = index[t * 3 + k] * 3;
      x = Math.min(x, p[v]);
      z = Math.min(z, p[v + 2]);
    }
    return (
      c === Math.max(this.column(x), this.column(point.x - sx)) &&
      r === Math.max(this.row(z), this.row(point.z - sz))
    );
  }
}
