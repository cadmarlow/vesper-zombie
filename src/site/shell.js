import { rng } from "../logic.js";
import { FINISHES } from "./surfaces.js";

const CELL = 14,
  STEP = 0.25;

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const paint = (hex, alpha) => [
  linear(((hex >> 16) & 255) / 255) * 255,
  linear(((hex >> 8) & 255) / 255) * 255,
  linear((hex & 255) / 255) * 255,
  alpha * 255,
];

/** Growing vertex arrays of one finish in one cell of the level. */
class Sheet {
  constructor(finish) {
    this.finish = finish;
    this.position = [];
    this.normal = [];
    this.uv = [];
    this.coat = [];
    this.band = [];
    this.index = [];
  }
}

/**
 * The opening of a grave in the grid of a terrain: which squares it takes, and
 * two outlines turning the same way, along those squares and along the hole.
 */
function mouth({ x, z, yaw, w, d }, { origin, side }) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const place = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  // From the middle of the south side, by east, north and west.
  const around = (a, b, n, m) => {
    const list = [];
    const side = (u1, v1, u2, v2, count) => {
      for (let k = 0; k < count; k++)
        list.push([u1 + ((u2 - u1) * k) / count, v1 + ((v2 - v1) * k) / count]);
    };
    side(-a, b, a, b, n);
    side(a, b, a, -b, m);
    side(a, -b, -a, -b, n);
    side(-a, -b, -a, b, m);
    return list;
  };
  const inner = around(w / 2, d / 2, 3, 6).map(([u, v]) => place(u, v));
  const [[i1, i2], [j1, j2]] = [0, 1].map((k) => {
    const squares = inner.map((p) => (p[k] - origin[k]) / side[k]);
    return [
      Math.floor(Math.min(...squares) - 0.12),
      Math.ceil(Math.max(...squares) + 0.12),
    ];
  });
  const cx = origin[0] + ((i1 + i2) / 2) * side[0],
    cz = origin[1] + ((j1 + j2) / 2) * side[1];
  const outer = around(
    ((i2 - i1) / 2) * side[0],
    ((j2 - j1) / 2) * side[1],
    i2 - i1,
    j2 - j1,
  ).map(([u, v]) => [cx + u, cz + v]);
  return { x, z, i1, i2, j1, j2, inner, outer };
}

/** Closes the ground between two outlines, by the shortest rungs. */
function ring(sheet, { outer, inner }, a, b) {
  const gap = (p, q) =>
    Math.hypot(
      outer[p % a.length][0] - inner[q % b.length][0],
      outer[p % a.length][1] - inner[q % b.length][1],
    );
  let i = 0,
    j = 0;
  while (i < a.length || j < b.length) {
    const p = a[i % a.length],
      q = b[j % b.length];
    if (j >= b.length || (i < a.length && gap(i + 1, j) <= gap(i, j + 1)))
      sheet.index.push(p, a[++i % a.length], q);
    else sheet.index.push(p, b[++j % b.length], q);
  }
}

/**
 * Walls, floors, ceilings and their trims as raw vertex arrays, one sheet per
 * finish and cell. Each stretch of wall wears the finish of the room it faces,
 * so a partition is tiled on one side and painted on the other.
 */
export class Shell {
  constructor(plan) {
    this.plan = plan;
    this.sheets = new Map();
    this.random = rng(911);
    for (const room of plan.rooms)
      if (room.terrain) this.terrain(room);
      else this.slab(room);
    for (const wall of plan.walls) this.raise(wall);
  }
  sheet(finish, x, z) {
    if (!FINISHES[finish]) throw new Error("Unknown finish: " + finish);
    const key = `${finish}|${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    if (!this.sheets.has(key)) this.sheets.set(key, new Sheet(finish));
    return this.sheets.get(key);
  }
  /**
   * A rectangle from corner `o` along `u` then `v` (both in metres). Its
   * normal is u × v. Texture coordinates follow the world, so neighbours meet.
   */
  quad(finish, o, u, v, look = {}) {
    const normal = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    const size = Math.hypot(...normal);
    if (size < 1e-6) return;
    const n = normal.map((k) => k / size);
    const sheet = this.sheet(
      finish,
      o[0] + (u[0] + v[0]) / 2,
      o[2] + (u[2] + v[2]) / 2,
    );
    const first = sheet.position.length / 3,
      { metres } = FINISHES[finish];
    const coat = paint(look.coat ?? 0xffffff, look.decay ?? 0.5),
      band = paint(look.band ?? 0x000000, (look.bandAt ?? 0) / 4);
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const p = o.map((k, i) => k + u[i] * a + v[i] * b);
      sheet.position.push(...p);
      sheet.normal.push(...n);
      const flat = Math.abs(n[1]) > 0.7;
      sheet.uv.push(
        (flat
          ? p[0]
          : Math.abs(n[0]) > Math.abs(n[2])
            ? -p[2] * Math.sign(n[0])
            : p[0] * Math.sign(n[2])) / metres,
        (flat ? -p[2] : p[1]) / metres,
      );
      sheet.coat.push(...coat);
      sheet.band.push(...band);
    }
    sheet.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  /**
   * Bare earth: never quite flat, hollow under the puddles, with the paving
   * of the paths showing through. The band's alpha carries that share.
   */
  terrain(room) {
    const { x1, z1, x2, z2 } = room,
      { pools, paths } = this.plan,
      step = 0.5;
    const nx = Math.round((x2 - x1) / step),
      nz = Math.round((z2 - z1) / step);
    const wave = (x, z) =>
      Math.sin(x * 1.31 + Math.sin(z * 0.73) * 1.7) *
        Math.sin(z * 1.13 + Math.sin(x * 0.61) * 1.9) *
        0.5 +
      Math.sin(x * 3.7 + z * 2.3) * Math.sin(z * 4.1 - x * 1.9) * 0.22;
    const height = (x, z) => {
      let h = -0.018 + wave(x, z) * 0.018;
      for (const pool of pools) {
        const r = Math.hypot((x - pool.x) / pool.rx, (z - pool.z) / pool.rz);
        if (r < 1.3) h -= 0.02 * (1 - r / 1.3);
      }
      return h;
    };
    const paved = (x, z) => {
      let share = 0;
      for (const path of paths) {
        const dx = path.x2 - path.x1,
          dz = path.z2 - path.z1,
          t = Math.max(
            0,
            Math.min(
              1,
              ((x - path.x1) * dx + (z - path.z1) * dz) / (dx * dx + dz * dz),
            ),
          );
        const off = Math.hypot(x - path.x1 - dx * t, z - path.z1 - dz * t);
        share = Math.max(
          share,
          1.25 - off / (path.width / 2) + wave(z, x) * 0.5,
        );
      }
      return Math.max(0, Math.min(1, share));
    };
    const { metres } = FINISHES[room.terrain],
      coat = paint(room.floorCoat ?? 0xffffff, room.decay ?? 0.5);
    const vertex = (sheet, x, z) => {
      const e = 0.2;
      const n = [
        (height(x - e, z) - height(x + e, z)) / (2 * e),
        1,
        (height(x, z - e) - height(x, z + e)) / (2 * e),
      ];
      const l = Math.hypot(...n);
      sheet.position.push(x, height(x, z), z);
      sheet.normal.push(n[0] / l, n[1] / l, n[2] / l);
      sheet.uv.push(x / metres, -z / metres);
      sheet.coat.push(...coat);
      sheet.band.push(0, 0, 0, Math.round(paved(x, z) * 255));
      return sheet.position.length / 3 - 1;
    };
    const x = (k) => x1 + ((x2 - x1) * k) / nx,
      z = (k) => z1 + ((z2 - z1) * k) / nz;
    // Open graves: the squares they touch are drawn as a ring around the hole.
    const grid = {
      origin: [x1, z1],
      side: [(x2 - x1) / nx, (z2 - z1) / nz],
    };
    const holes = this.plan.pits
      .filter((pit) => pit.x > x1 && pit.x < x2 && pit.z > z1 && pit.z < z2)
      .map((pit) => mouth(pit, grid));
    const dug = (i, j) =>
      holes.some((h) => i >= h.i1 && i < h.i2 && j >= h.j1 && j < h.j2);
    // One vertex per corner and cell of the level: neighbours share them.
    const known = new Map();
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        if (dug(i, j)) continue;
        const sheet = this.sheet(room.terrain, x(i + 0.5), z(j + 0.5));
        if (!known.has(sheet)) known.set(sheet, new Map());
        const corner = (a, b) => {
          const list = known.get(sheet),
            key = a * 10000 + b;
          if (!list.has(key)) list.set(key, vertex(sheet, x(a), z(b)));
          return list.get(key);
        };
        const a = corner(i, j + 1),
          b = corner(i + 1, j + 1),
          c = corner(i + 1, j),
          d = corner(i, j);
        sheet.index.push(a, b, c, a, c, d);
      }
    for (const hole of holes) {
      const sheet = this.sheet(room.terrain, hole.x, hole.z);
      const add = (points) => points.map(([px, pz]) => vertex(sheet, px, pz));
      ring(sheet, hole, add(hole.outer), add(hole.inner));
    }
  }
  /** Floor and ceiling of a room, ceiling gaps open on a dark void. */
  slab(room) {
    const { x1, z1, x2, z2 } = room,
      w = x2 - x1,
      d = z2 - z1;
    if (room.floor)
      this.quad(room.floor, [x1, 0, z2], [w, 0, 0], [0, 0, -d], {
        coat: room.floorCoat,
        decay: room.decay,
      });
    if (!room.ceiling) return;
    const look = { coat: room.ceilingCoat, decay: room.decay },
      h = room.height;
    const gaps = (room.gaps || []).map((g) => ({
      x1: g.x - g.w / 2,
      x2: g.x + g.w / 2,
      z1: g.z - g.d / 2,
      z2: g.z + g.d / 2,
    }));
    const cuts = (a, b, low, high) =>
      [...new Set([a, b, ...gaps.flatMap((g) => [g[low], g[high]])])]
        .filter((v) => v >= a && v <= b)
        .sort((p, q) => p - q);
    const xs = cuts(x1, x2, "x1", "x2"),
      zs = cuts(z1, z2, "z1", "z2");
    for (let i = 1; i < xs.length; i++)
      for (let j = 1; j < zs.length; j++) {
        const cx = (xs[i] + xs[i - 1]) / 2,
          cz = (zs[j] + zs[j - 1]) / 2;
        if (gaps.some((g) => cx > g.x1 && cx < g.x2 && cz > g.z1 && cz < g.z2))
          continue;
        this.quad(
          room.ceiling,
          [xs[i - 1], h, zs[j - 1]],
          [xs[i] - xs[i - 1], 0, 0],
          [0, 0, zs[j] - zs[j - 1]],
          look,
        );
      }
    const VOID = 0.55,
      dark = { coat: 0x4a4640, decay: 1 };
    for (const g of gaps) {
      const gw = g.x2 - g.x1,
        gd = g.z2 - g.z1,
        top = h + VOID;
      this.quad("formwork", [g.x1, top, g.z1], [gw, 0, 0], [0, 0, gd], dark);
      for (const [o, u] of [
        [
          [g.x1, h, g.z1],
          [gw, 0, 0],
        ],
        [
          [g.x2, h, g.z2],
          [-gw, 0, 0],
        ],
        [
          [g.x1, h, g.z2],
          [0, 0, -gd],
        ],
        [
          [g.x2, h, g.z1],
          [0, 0, gd],
        ],
      ])
        this.quad("formwork", o, u, [0, VOID, 0], dark);
    }
  }
  raise(wall) {
    const { alongX, x1, z1, length, thick, holes, height, base } = wall;
    const at = (t, y, side) =>
      alongX
        ? [x1 + t, y, z1 + (side * thick) / 2]
        : [x1 + (side * thick) / 2, y, z1 + t];
    const along = (t) => (alongX ? [t, 0, 0] : [0, 0, t]);
    const facing = (t, side) => {
      const [x, , z] = at(t, 0, side);
      return this.plan.roomAt(
        x + (alongX ? 0 : side * 0.15),
        z + (alongX ? side * 0.15 : 0),
      );
    };
    // Along X the outward side of `u × up` is +Z, along Z it is -X.
    const face = (finish, a, b, y0, y1, side, look, lift = 0) => {
      if (b - a < 1e-3 || y1 - y0 < 1e-3) return;
      const forward = alongX ? side > 0 : side < 0;
      const o = at(forward ? a : b, y0, side);
      if (lift) o[alongX ? 2 : 0] += side * lift;
      this.quad(
        finish,
        o,
        along(forward ? b - a : a - b),
        [0, y1 - y0, 0],
        look,
      );
    };
    const dress = (room) => ({
      coat: wall.coat ?? room?.coat,
      band: wall.band ?? room?.band,
      bandAt: wall.bandAt ?? room?.bandAt,
      decay: wall.decay ?? room?.decay,
    });
    for (const side of [1, -1]) {
      // Stretches facing one room each.
      const runs = [];
      for (let t = 0; t < length - 1e-6; t += STEP) {
        const end = Math.min(length, t + STEP),
          room = facing((t + end) / 2, side);
        const last = runs.at(-1);
        if (last && last.room === room) last.b = end;
        else runs.push({ a: t, b: end, room });
      }
      for (const { a, b, room } of runs) {
        const finish = wall.finish ?? room?.wall;
        if (!finish) continue;
        const look = dress(room),
          tileTo = room?.tileTo ?? 0;
        const stack = (from, to, y0, y1) => {
          y0 = Math.max(y0, base);
          if (tileTo > y0) {
            face("tiles", from, to, y0, Math.min(tileTo, y1), side, look);
            y0 = Math.min(tileTo, y1);
          }
          face(finish, from, to, y0, y1, side, look);
        };
        let from = a;
        for (const hole of holes) {
          const left = Math.max(a, hole.at - hole.width / 2),
            right = Math.min(b, hole.at + hole.width / 2);
          if (right <= left) continue;
          stack(from, left, 0, height);
          this.trims(face, from, left, side, room, wall);
          if (hole.sill > base) stack(left, right, base, hole.sill);
          stack(left, right, hole.sill + hole.height, height);
          from = right;
        }
        stack(from, b, 0, height);
        this.trims(face, from, b, side, room, wall);
      }
    }
    this.edges(wall, at, along, facing, dress);
  }
  /** Skirting and hand rail: thin profiles that catch a grazing lamp. */
  trims(face, a, b, side, room, wall) {
    if (b - a < 0.05 || wall.plain || wall.base > 0) return;
    for (const trim of room?.trims || []) {
      const { y, h, depth, finish = "paint", coat } = trim,
        look = { coat, decay: 1 };
      face(finish, a, b, y, y + h, side, look, depth);
      const forward = wall.alongX ? side > 0 : side < 0;
      const start = forward ? a : b,
        run = forward ? b - a : a - b;
      const base = wall.alongX
        ? [wall.x1 + start, 0, wall.z1 + (side * wall.thick) / 2]
        : [wall.x1 + (side * wall.thick) / 2, 0, wall.z1 + start];
      const out = wall.alongX ? [0, 0, side * depth] : [side * depth, 0, 0],
        way = wall.alongX ? [run, 0, 0] : [0, 0, run];
      const back = out.map((k) => -k);
      const lifted = (height) => [base[0] + out[0], height, base[2] + out[2]];
      this.quad(finish, lifted(y + h), way, back, look);
      if (y > 0.01) this.quad(finish, [base[0], y, base[2]], way, out, look);
    }
  }
  /** Jambs, lintels, sills, free ends and the top of a ruined wall. */
  edges(wall, at, along, facing, dress) {
    const { alongX, length, thick, holes, height, base } = wall;
    const across = alongX ? [0, 0, thick] : [thick, 0, 0],
      back = across.map((k) => -k);
    const finishOf = (t) => {
      const room = facing(t, 1) || facing(t, -1);
      return [wall.finish ?? room?.wall ?? "formwork", dress(room)];
    };
    const upright = (t, y0, y1, toward) => {
      const [finish, look] = finishOf(t);
      // The normal u × up points along +t when `toward` is 1.
      const flip = alongX ? toward > 0 : toward < 0;
      this.quad(
        finish,
        at(t, y0, flip ? 1 : -1),
        flip ? back : across,
        [0, y1 - y0, 0],
        look,
      );
    };
    const level = (a, b, y, up) => {
      const [finish, look] = finishOf((a + b) / 2);
      const run = along(b - a);
      const facingUp = alongX === up;
      this.quad(
        finish,
        at(a, y, facingUp ? 1 : -1),
        run,
        facingUp ? back : across,
        look,
      );
    };
    for (const hole of holes) {
      const a = hole.at - hole.width / 2,
        b = hole.at + hole.width / 2,
        top = hole.sill + hole.height;
      upright(a, hole.sill, Math.min(top, height), 1);
      upright(b, hole.sill, Math.min(top, height), -1);
      if (top < height) level(a, b, top, false);
      if (hole.sill > base) level(a, b, hole.sill, true);
    }
    upright(0, base, height, -1);
    upright(length, base, height, 1);
    if (base > 0) level(0, length, base, false);
    if (!wall.crest) {
      if (wall.top) level(0, length, height, true);
      return;
    }
    // Broken courses: blocks of uneven length, whole courses high.
    const COURSE = 0.34,
      blocks = [];
    let drift = this.random();
    for (let t = 0; t < length - 0.05;) {
      const end = Math.min(length, t + 0.35 + this.random() * 0.5);
      drift = Math.max(0, Math.min(1, drift + (this.random() - 0.5) * 0.7));
      blocks.push({
        a: t,
        b: end,
        top: height + Math.round((drift * wall.crest) / COURSE) * COURSE,
      });
      t = end;
    }
    blocks.forEach(({ a, b, top }, i) => {
      if (top > height)
        for (const side of [1, -1]) {
          const forward = alongX ? side > 0 : side < 0;
          const [finish, look] = finishOf((a + b) / 2);
          this.quad(
            finish,
            at(forward ? a : b, height, side),
            along(forward ? b - a : a - b),
            [0, top - height, 0],
            look,
          );
        }
      level(a, b, top, true);
      const before = blocks[i - 1]?.top ?? height,
        after = blocks[i + 1]?.top ?? height;
      if (before < top) upright(a, before, top, -1);
      if (after < top) upright(b, after, top, 1);
    });
  }
}
