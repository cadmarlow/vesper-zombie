import { rng } from "../logic.js";

const QUARTER = Math.PI / 2;
export const NORTH = Math.PI,
  SOUTH = 0,
  EAST = QUARTER,
  WEST = -QUARTER;

/** A shroud on a table is no ground, a sheet over a kerb is. */
const ON_THE_FLOOR = 0.3;

/**
 * Axis-aligned rectangles covering a footprint turned by `yaw`: the collision
 * system only knows such rectangles. A long bed at an angle becomes a stair of
 * small squares instead of one box twice its size.
 */
export function footprint(x, z, w, d, yaw = 0) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  if (Math.min(Math.abs(c), Math.abs(s)) < 0.14)
    return Math.abs(c) > Math.abs(s) ? [[x, z, w, d]] : [[x, z, d, w]];
  const alongX = w >= d,
    long = Math.max(w, d),
    short = Math.min(w, d);
  const count = Math.max(1, Math.ceil(long / Math.max(short * 0.75, 0.4))),
    step = long / count;
  // Local X points to (c, -s) on the ground and local Z to (s, c).
  const [ux, uz] = alongX ? [c, -s] : [s, c];
  const width = step * Math.abs(ux) + short * Math.abs(uz),
    depth = step * Math.abs(uz) + short * Math.abs(ux);
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) * step - long / 2;
    return [x + ux * t, z + uz * t, width * 0.94, depth * 0.94];
  });
}

/**
 * A level as plain data, shared by the game, the collision tests and the
 * offline tools. Metres; +Z is south, toward the arrival point; a prop with
 * `yaw` 0 looks south. No renderer is needed to build or check a plan.
 */
export class Plan {
  constructor(kit, seed = 1) {
    this.kit = kit;
    this.random = rng(seed);
    this.rooms = [];
    this.walls = [];
    this.solids = [];
    this.props = [];
    this.lamps = [];
    this.marks = [];
    this.pools = [];
    /** Soaked or burnt ground: same ellipses as the pools. */
    this.stains = [];
    this.paths = [];
    this.doors = [];
    this.machines = [];
    this.signs = [];
    this.anchors = [];
    /** What raises the ground, as height maps: `{x, y, z, yaw, scale, map}`. */
    this.reliefs = [];
    /** Open graves: `{x, z, yaw, w, d, depth}`. */
    this.pits = [];
    /** Props the map only places once built: levers, shutters, cabinets. */
    this.parts = [];
    /** Props named by the plan that the kit does not provide. */
    this.missing = new Set();
  }
  range(a, b) {
    return a + (b - a) * this.random();
  }
  pick(list) {
    return list[Math.floor(this.random() * list.length)];
  }
  /** Rectangle between wall axes. The first room containing a point wins. */
  room(id, x1, z1, x2, z2, look = {}) {
    const room = { id, x1, z1, x2, z2, height: 3.35, ...look };
    this.rooms.push(room);
    return room;
  }
  roomAt(x, z) {
    return this.rooms.find(
      (r) => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2,
    );
  }
  solid(x, z, w, d, h = 3, extra = {}) {
    const solid = { x, z, w, d, h, ...extra };
    this.solids.push(solid);
    return solid;
  }
  /**
   * A straight wall between two points of its axis. Openings are measured
   * from the first point: { at, width, height, sill }. A doorway has no sill.
   * `base` lifts the wall off the ground, over a portal or an aisle; `crest`
   * tops a ruin with that many metres of broken courses.
   */
  wall(
    x1,
    z1,
    x2,
    z2,
    {
      thick = 0.24,
      height,
      base = 0,
      openings = [],
      solid = base < 1.9,
      ...look
    } = {},
  ) {
    const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
    if ((alongX && x2 < x1) || (!alongX && z2 < z1))
      throw new Error(`Wall drawn backwards at ${x1}, ${z1}`);
    const length = alongX ? x2 - x1 : z2 - z1;
    const holes = [...openings]
      .map((o) => ({ height: 2.2, ...o, sill: Math.max(base, o.sill ?? 0) }))
      .sort((a, b) => a.at - b.at);
    const wall = {
      x1,
      z1,
      x2,
      z2,
      alongX,
      length,
      thick,
      base,
      holes,
      ...look,
    };
    wall.height =
      height ?? this.roomAt((x1 + x2) / 2, (z1 + z2) / 2)?.height ?? 3.35;
    this.walls.push(wall);
    if (!solid) return wall;
    const block = (a, b, h) => {
      if (b - a < 0.02) return;
      const t = (a + b) / 2;
      this.solid(
        alongX ? x1 + t : x1,
        alongX ? z1 : z1 + t,
        alongX ? b - a : thick,
        alongX ? thick : b - a,
        h,
        { wall: true, bloodSurface: { minY: 0, maxY: h } },
      );
    };
    let from = 0;
    for (const hole of holes) {
      block(from, hole.at - hole.width / 2, wall.height);
      if (hole.sill > 0.05)
        block(hole.at - hole.width / 2, hole.at + hole.width / 2, hole.sill);
      from = hole.at + hole.width / 2;
    }
    block(from, length, wall.height);
    return wall;
  }
  /**
   * Places a prop of the kit. What a body bumps into comes from its measured
   * shape (content/decor/shapes.js), from its bounds when they say as much:
   * `solid: false` lets bodies through, a [w, d, h] replaces both, with its
   * centre at [, , , x, z] when the prop does not turn around it. Whatever
   * lies low enough on the floor raises the ground: feet walk over it.
   */
  prop(name, x, z, options = {}) {
    const { y = 0, yaw = 0, scale = 1, solid, tilt = null, ...rest } = options;
    const bounds = this.kit[name];
    const prop = { name, x, y, z, yaw, scale, tilt, ...rest };
    this.props.push(prop);
    if (bounds?.relief && !tilt && y > -0.1 && y < ON_THE_FLOOR)
      this.reliefs.push({ x, y, z, yaw, scale, map: bounds.relief });
    if (!bounds) {
      this.missing.add(name);
      if (!Array.isArray(solid)) return prop;
    }
    if (solid === undefined && bounds.boxes) {
      prop.solids = bounds.boxes
        .filter(([, , , , h]) => h * scale + y >= 0.3 && y <= 1.1)
        .flatMap(([cx, cz, w, d, h]) =>
          this.block(prop, cx, cz, w, d, h * scale + y),
        );
      if (!prop.solids.length) delete prop.solids;
      return prop;
    }
    const low = bounds ? bounds.min[1] * scale + y : y,
      high = bounds ? bounds.max[1] * scale + y : y;
    if (solid === false || (solid === undefined && (high < 0.42 || low > 1.1)))
      return prop;
    if (Array.isArray(solid)) {
      const [w, d, h, cx = 0, cz = 0] = solid;
      prop.solids = this.block({ ...prop, scale: 1 }, cx, cz, w, d, h);
    } else {
      const { min, max } = bounds;
      prop.solids = this.block(
        prop,
        (max[0] + min[0]) / 2,
        (max[2] + min[2]) / 2,
        max[0] - min[0],
        max[2] - min[2],
        high,
      );
    }
    return prop;
  }
  /** Solids for a box given in the frame of a prop, up to the height `h`. */
  block({ name, x, z, yaw, scale }, cx, cz, w, d, h) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    return footprint(
      x + (cx * c + cz * s) * scale,
      z + (cz * c - cx * s) * scale,
      w * scale,
      d * scale,
      yaw,
    ).map(([px, pz, pw, pd]) => this.solid(px, pz, pw, pd, h, { prop: name }));
  }
  /** The same prop on several spots: [x, z, yaw, options]. */
  copies(name, spots) {
    for (const [x, z, yaw = 0, options] of spots)
      this.prop(name, x, z, { yaw, ...options });
  }
  /**
   * A source of light. `fixture` names the prop that carries it. `circuit`
   * tells what feeds it, `mood` how it fails.
   */
  lamp(x, y, z, options = {}) {
    const lamp = {
      x,
      y,
      z,
      yaw: 0,
      color: 0xffe2bd,
      power: 6,
      reach: 8,
      circuit: "mains",
      mood: "steady",
      fixture: null,
      ...options,
    };
    this.lamps.push(lamp);
    return lamp;
  }
  /** A decal. `face`: direction the marked wall looks at; none on a floor. */
  mark(name, x, y, z, { face = null, turn = 0, scale = 1, tone = 1 } = {}) {
    this.marks.push({ name, x, y, z, face, turn, scale, tone });
  }
  /** Standing water, an ellipse with ragged edges. */
  pool(x, z, rx, rz = rx, depth = 1) {
    this.pools.push({ x, z, rx, rz, depth });
  }
  stain(x, z, rx, rz = rx, depth = 1) {
    this.stains.push({ x, z, rx, rz, depth });
  }
  /** Paving showing through the ground of a `terrain` room. */
  path(x1, z1, x2, z2, width) {
    this.paths.push({ x1, z1, x2, z2, width });
  }
  /**
   * A door bought or unlocked during play. `leaves`: [prop, x, z, yaw, swing]
   * with their hinge at (x, z). The passage lies along X unless `turned`.
   */
  door(id, x, z, width, { turned = false, thick = 0.4, height = 3, ...rest }) {
    const solid = this.solid(
      x,
      z,
      turned ? thick : width,
      turned ? width : thick,
      height,
      { door: id },
    );
    const door = { id, x, z, width, turned, solid, leaves: [], ...rest };
    this.doors.push(door);
    return door;
  }
  /**
   * Something the player uses; `yaw` is where its front looks. `size`: its
   * width, depth and height when it stands on the floor.
   */
  machine(kind, x, z, yaw, { size = null, ...extra } = {}) {
    if (size) {
      const [w, d, h] = size,
        turned = Math.abs(Math.sin(yaw)) > 0.5;
      this.solid(x, z, turned ? d : w, turned ? w : d, h, { machine: kind });
    }
    this.machines.push({ kind, x, z, yaw, ...extra });
  }
  /** An enamel plate. (x, y, z) is the centre of its face. */
  sign(text, x, y, z, face, width = 1.2, extra = {}) {
    this.signs.push({ text, x, y, z, face, width, ...extra });
  }
  /**
   * An open grave, `size`: its width, length and depth. The horde walks round
   * it; whoever steps in goes down. Bodies come out of it.
   */
  pit(x, z, yaw, [w, d, depth], extra = {}) {
    const pit = { x, z, yaw, w, d, depth, ...extra };
    this.pits.push(pit);
    for (const [px, pz, pw, pd] of footprint(x, z, w, d, yaw))
      this.solid(px, pz, pw, pd, 0, { pit });
    this.anchor(x, z, { pit });
    return pit;
  }
  /** Where the infected may come from. */
  anchor(x, z, extra = {}) {
    this.anchors.push({ x, z, ...extra });
  }
}
