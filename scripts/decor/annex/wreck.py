# What came down: ceilings, walls, windows, files. And what was put up in a
# hurry: boards and sandbags. Mostly seen from above, at the player's feet.
import bmesh, math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import stock as S
import heap as H
import cloth as C
from parts import Prop, rnd

NEEDS = ("heap",)
P.PALETTE.update({
    "plaster.core": ((0.60, 0.47, 0.33), 0.95, 2.0),
    "concrete.clay": ((1.0, 0.50, 0.31), 0.95, 2.0),
    "linen.batt": ((0.56, 0.48, 0.32), 0.95, 0.8),
    "burlap.sand": ((0.86, 0.80, 0.68), 0.95, 0.5),
    "concrete.sand": ((1.0, 0.82, 0.56), 0.95, 2.0),
    "rubber.blue": ((0.16, 0.30, 0.62), 0.7, 0.5),
    "rubber.yellow": ((0.85, 0.62, 0.12), 0.7, 0.5),
})
SQUARE = [(-0.3, -0.3), (0.3, -0.3), (0.3, 0.3), (-0.3, 0.3)]


def loose(group, at, tilt=20, over=0.4):
    """Pose of a piece before its fall. `over`: chance to start upside down."""
    rot = (rnd(-tilt, tilt) + (180 if rnd(0, 1) < over else 0), rnd(-tilt, tilt), rnd(0, 360))
    for ob in group:
        f.place(ob, at, rot)
    return group


def flat(group):
    return [ob for g in group for ob in g]


def centred(outline):
    c = sum((Vector(q) for q in outline), Vector((0, 0))) / len(outline)
    return [Vector(q) - c for q in outline]


# ------------------------------------------------------------ fallen ceiling
def fibre(outline, cell=0.0, stain=None):
    """Ceiling board: painted face on a brown core of pressed fibre."""
    core = S.slab("plaster.core", outline, 0.0145, chamfer=0.0015, bottom=True)
    face = S.slab("plaster.panel", [(x + rnd(-0.003, 0.001) * (1 if x > 0 else -1), y) for x, y in outline], 0.003, chamfer=0.001)
    if cell:
        f.dense(face, cell)
    f.place(face, (0, 0, 0.0143))
    if stain:
        P.sooty(face, stain)
    return [core, face]


def ring(centre, r, wide=0.04, seed=0):
    """Tide mark that water left on a board."""
    c, off = Vector((*centre, 0)), Vector((seed * 3.1, seed, 0))

    def value(v):
        d = (Vector((v.x, v.y, 0)) - c).length + 0.10 * noise.noise(Vector((v.x * 6, v.y * 6, 0)) + off)
        return 0.95 * math.exp(-((d - r) / wide) ** 2) + (0.45 if d < r else 0)
    return value


def tee(p, path, up=(0, 0, 1), h=0.030, slot="painted.white"):
    """Runner of the suspended ceiling, an inverted T of folded steel."""
    w, t = 0.012, 0.0007
    return p.sweep(slot, path, [(0, -w), (0.0014, -w), (0.0014, -t), (h, -t), (h, t), (0.0014, t), (0.0014, w), (0, w)], up=up, smooth=25)


def wool(w, d, seed):
    """Batt torn from a roll of glass wool: flat, in layers, frayed."""
    pick = random.Random(seed)
    n = 9
    outline = [(math.cos(math.tau * i / n) * w / 2 * pick.uniform(0.85, 1.2), math.sin(math.tau * i / n) * d / 2 * pick.uniform(0.8, 1.2)) for i in range(n)]
    out = []
    z = 0.0
    for k, t in enumerate((0.024, 0.020, 0.014)):
        # Each layer gave way a little further in.
        layer = S.ragged([(x * (1 - 0.13 * k) + pick.uniform(-0.02, 0.02), y * (1 - 0.13 * k) + pick.uniform(-0.02, 0.02)) for x, y in outline], 0.05, 0.014)
        ob = S.slab("linen.batt", layer, t, chamfer=0.006, bottom=k == 0, smooth=70)
        f.dense(ob, 0.13)
        f.place(ob, (0, 0, z))
        f.rough(ob, 0.013, 13, seed + k)
        P.sooty(ob, lambda v: 0.35 + 0.8 * noise.noise(v * 11 + Vector((seed, k, 0))))
        out.append(ob)
        z += t * 0.82
    return out


def fallen_ceiling(name, seed, bars):
    """Two or three bays of the suspended ceiling, with what lay above them."""
    p = Prop(name)
    pick = random.Random(seed)
    dust = S.mound("concrete.dust", 0.52, 0.48, 0.05, seed, rings=6, sides=36, rough=0.7)
    # Ducts and joists stay above; blocks of rendering came down first.
    blocks = [[S.chunk("concrete.dust", pick.uniform(0.05, 0.09), points=11, flat=(1, 0.8, 0.6))] for _ in range(5)]
    for k, g in enumerate(blocks):
        loose(g, (pick.uniform(-0.3, 0.3), pick.uniform(-0.3, 0.3), 0.14 + 0.02 * k), 40)
    lumps = [wool(pick.uniform(0.34, 0.46), pick.uniform(0.24, 0.32), seed + k) for k in range(3)]
    boards = []
    whole = [(-0.3, -0.3), (0.3, -0.3), (0.3, 0.17), (0.21, 0.21), (0.16, 0.3), (-0.3, 0.3)]
    boards.append(fibre(S.ragged(whole, 0.04, 0.008, skip=(0, 1, 4, 5)), 0.11, ring((0.05, -0.05), 0.16, seed=seed)))
    for sites in (2, 3, 5):
        cells = S.fracture(SQUARE, [(pick.uniform(-0.25, 0.25), pick.uniform(-0.25, 0.25)) for _ in range(sites)])
        for cell in cells:
            boards.append(fibre(S.ragged(centred(cell), 0.045, 0.010), 0.14 if sites < 4 else 0, ring((0.05, 0.02), 0.12, seed=sites) if sites == 2 else None))
    pick.shuffle(boards)
    order = boards[:]
    for k, g in enumerate(lumps):
        order.insert(1 + 4 * k, g)
    for k, g in enumerate(order):
        a, r = pick.uniform(0, math.tau), pick.uniform(0.05, 0.40)
        loose(g, (math.cos(a) * r, math.sin(a) * r, 0.36 + 0.11 * k), 30, 0.25)
    H.drop([*blocks, *order], [dust], frames=180, fence=(0.80, 0.78), damping=0.5)
    p.add([dust, *flat(blocks), *flat(order)])
    ground = H.Ground().press(*p.parts)
    for path, up in bars:
        tee(p, [(x, y, ground.at(x, y, 0.03) * k + z) for x, y, z, k in path], up)
    H.sprinkle(p, ground, 46, lambda size: S.chunk(random.choice(("plaster.core", "plaster.panel", "concrete.dust")), size * 1.2, points=7, flat=(1, 1, 0.45)), (0.80, 0.76), near=0.2)
    return p, ground


def debris_ceiling():
    bars = [([(-0.80, -0.34, 0.0, 0.2), (-0.30, -0.16, 0.02, 1), (0.10, 0.02, 0.09, 1), (0.42, 0.30, 0.26, 0.2), (0.56, 0.46, 0.31, 0.0)], (0.15, -0.2, 1)),
            ([(0.02, -0.72, 0.004, 1), (0.06, -0.36, 0.012, 1), (0.03, -0.03, 0.10, 1)], (0.6, 0, 1)),
            ([(-0.62, 0.42, 0.004, 1), (-0.36, 0.30, 0.03, 1), (-0.10, 0.36, 0.06, 1)], (0, 1, 0.5))]
    p, ground = fallen_ceiling("debris-ceiling", 3, bars)
    for a, b, c in (((0.55, 0.45, 0.33), (0.50, 0.58, 0.20), (0.62, 0.70, 0.02)), ((-0.32, -0.17, 0.10), (-0.40, -0.02, 0.24), (-0.52, 0.05, 0.12))):
        p.tube("iron", P.spline([a, Vector(a).lerp(Vector(b), 0.5) + Vector((0.03, 0, 0.05)), b, c], 4), 0.0016, 4)
    return p.done(0.3)


def debris_ceiling_b():
    bars = [([(-0.55, 0.62, 0.0, 0.5), (-0.24, 0.24, 0.03, 1), (0.06, -0.12, 0.05, 1), (0.30, -0.52, 0.10, 0.4), (0.38, -0.74, 0.02, 0.5)], (0.3, 0.1, 1)),
            ([(-0.74, -0.18, 0.21, 0.0), (-0.40, -0.10, 0.12, 0.6), (-0.06, 0.02, 0.05, 1)], (0, 0.4, 1))]
    p, ground = fallen_ceiling("debris-ceiling-b", 14, bars)
    # A lamp came down with its bay: tray, bent, one glass tube left in pieces.
    z = ground.at(0.30, 0.28, 0.16)
    with p.move((0.34, 0.26, z + 0.012), (9, -11, 34)):
        w, t = 0.085, 0.0012
        tray = p.sweep("painted.white", [(x, 0, 0) for x in (-0.36, -0.12, 0.10, 0.36)], [(0, -w), (0, w), (0.045, w + 0.022), (0.045 + t, w + 0.021), (t, w - t), (t, -w + t), (0.045 + t, -w - 0.021), (0.045, -w - 0.022)][::-1], smooth=25)
        P.warp(tray, lambda v: v + Vector((0, 0, 0.35 * v.x * v.x)))
        for s in (-1, 1):
            p.box("plastic.cream", (0.016, 0.034, 0.034), (s * 0.335, 0.02, 0.055), b=0.003, segments=1)
        p.turn("ceramic.ice", [(0.0145, 0), (0.0145, 0.21), (0.012, 0.225), (0.0142, 0.232), (0.0125, 0.233)], 9, (0.325, 0.02, 0.058), (0, -90, 0), 40)
    p.tube("rubber", P.spline([(0.16, 0.14, z + 0.03), (0.05, 0.05, z + 0.06), (-0.05, 0.14, 0.09), (-0.22, 0.10, 0.12), (-0.30, 0.02, 0.06)], 4), 0.004, 5)
    return p.done(0.3)


# --------------------------------------------------------------------- rubble
BRICK = (0.22, 0.105, 0.055)


def brick(long=None, seed=0):
    """Brick with the mortar that stayed on it; `long`: where it broke."""
    l, w, h = long or BRICK[0], BRICK[1], BRICK[2]
    ob = P.box("concrete.brick", (l, w, h), b=0.004, segments=1)
    off = Vector((seed * 3.3, seed * 1.7, seed))
    if long:
        f.dense(ob, 0.045)
        P.warp(ob, lambda v: v + Vector((0.030 * noise.noise(Vector((0, v.y * 22, v.z * 22)) + off) - 0.012, 0, 0)) if v.x > l / 2 - 0.02 else v)
    f.rough(ob, 0.0035, 16, seed)
    out = [ob]
    for s in (-1, 1):
        if rnd(0, 1) < 0.55:
            lump = S.chunk("concrete.mortar", rnd(0.03, 0.055), points=11, flat=(1, 0.8, 0.13))
            out.append(f.place(lump, (rnd(-0.2, 0.2) * l, 0, s * (h / 2 + 0.001))))
    return out


def masonry(courses, seed=0):
    """Lump of wall that did not come apart: bricks in their mortar, and the
    painted plaster of the room on one side."""
    l, w, h = BRICK
    out = []
    lo, hi = Vector((9, 9)), Vector((-9, -9))
    for j, row in enumerate(courses):
        z = (j - (len(courses) - 1) / 2) * (h + 0.011)
        for x0, x1 in row:
            ob = P.box("concrete.brick", (x1 - x0, w, h), ((x0 + x1) / 2, 0, z), b=0.004, segments=1)
            out.append(f.rough(ob, 0.003, 16, seed + j))
            lo, hi = Vector((min(lo.x, x0), min(lo.y, z - h / 2))), Vector((max(hi.x, x1), max(hi.y, z + h / 2)))
    core = P.box("concrete.mortar", (hi.x - lo.x - 0.03, w - 0.010, hi.y - lo.y - 0.006), ((lo.x + hi.x) / 2, 0, (lo.y + hi.y) / 2), b=0.002, segments=1)
    coat = S.ragged([(lo.x + 0.02, lo.y + 0.03), (hi.x - 0.05, lo.y + 0.01), (hi.x - 0.02, hi.y - 0.05), (lo.x + 0.06, hi.y - 0.01)], 0.05, 0.02)
    for ob in plaster(coat, "ceramic.sea"):
        f.place(ob, rot=(90, 0, 0))
        out.append(f.place(ob, (0, -w / 2 + 0.002, 0)))
    return [core, *out]


def plaster(outline, paint="ceramic.sand", thick=0.018):
    """Flake of wall plaster, its paint still on."""
    core = S.prism_z("concrete.mortar", outline, 0, thick, bottom=True)
    f.rough(core, 0.004, 25, rnd(0, 9))
    # The coat of paint broke further in than the plaster under it.
    worn = [Vector(q) * rnd(0.84, 0.985) for q in outline]
    return [core, S.prism_z(paint, worn, thick - 0.003, thick + 0.0025)]


def flake(r):
    """Outline of a broken piece: few straight breaks, sharp and blunt corners."""
    n = random.randint(4, 6)
    turns = sorted((i + rnd(-0.42, 0.42)) / n * math.tau for i in range(n))
    wide = rnd(0.55, 1.0)
    return S.ragged([(math.cos(a) * r * k, math.sin(a) * r * k * wide) for a, k in ((a, rnd(0.62, 1.30)) for a in turns)], 0.028, 0.0045)


def stack_up(groups, radius, start, step, pick, tilt=50):
    """Poses of falling pieces, one above the other over the heap."""
    for k, g in enumerate(groups):
        a, r = pick.uniform(0, math.tau), radius * pick.uniform(0, 1) ** 0.7
        loose(g, (math.cos(a) * r, math.sin(a) * r * 0.8, start + step * k), tilt)
    return groups


def rubble_a():
    """A brick partition came through: whole bricks, bats, lumps of wall."""
    p = Prop("rubble-a")
    pick = random.Random(5)
    dust = S.mound("concrete.dust", 0.60, 0.50, 0.13, 5, rings=8, sides=26, rough=0.8, power=1.1)
    big = [masonry([[(-0.17, 0.05), (0.06, 0.17)], [(-0.05, 0.17)], [(-0.10, 0.05), (0.06, 0.12)]], 1),
           masonry([[(-0.12, 0.10)], [(-0.16, -0.01), (0.0, 0.14)]], 2), masonry([[(-0.10, 0.02), (0.03, 0.12)], [(-0.05, 0.10)]], 3)]
    bricks = [brick(None if k % 5 < 2 else pick.uniform(0.07, 0.15), k) for k in range(30)]
    flakes = [plaster(flake(pick.uniform(0.07, 0.16)), pick.choice(("ceramic.sand", "ceramic.sea"))) for _ in range(9)]
    lumps = [[S.chunk("concrete.mortar", pick.uniform(0.035, 0.07), points=10, flat=(1, 0.85, 0.7))] for _ in range(12)]
    rest = [*bricks, *lumps, *flakes]
    pick.shuffle(rest)
    stack_up(big, 0.14, 0.30, 0.26, pick, 30)
    stack_up(rest, 0.30, 0.95, 0.05, pick)
    H.drop([*big, *rest], [dust], frames=230, friction=0.95, fence=(0.72, 0.60), damping=0.6)
    p.add([dust, *flat(big), *flat(rest)])
    ground = H.Ground().press(*p.parts)
    H.sprinkle(p, ground, 95, lambda size: S.chunk(random.choice(("concrete.brick", "concrete.brick", "concrete.mortar", "concrete.dust")), size, points=6), (0.80, 0.68), near=0.15)
    return p.done(0.35)


def rubble_b():
    """Lath and plaster of an old partition."""
    p = Prop("rubble-b")
    pick = random.Random(8)
    dust = S.mound("concrete.dust", 0.62, 0.50, 0.12, 8, rings=7, sides=22, rough=0.55)
    laths = []
    for k in range(24):
        long = pick.uniform(0.28, 1.0) if k > 5 else pick.uniform(0.75, 1.1)
        ends = [(-long / 2 + pick.uniform(0, 0.02), -0.013), (long / 2, -0.013), (long / 2 + pick.uniform(-0.05, 0.03), pick.uniform(-0.006, 0.006)), (long / 2 - pick.uniform(0, 0.04), 0.013), (-long / 2, 0.013), (-long / 2 - pick.uniform(-0.03, 0.05), pick.uniform(-0.006, 0.006))]
        lath = S.slab("oldwood", ends, 0.0075, chamfer=0.0008, bottom=True)
        group = [lath]
        if k % 4 == 0:
            # Its plaster still holds on it by the keys.
            for ob in plaster(flake(0.09), "ceramic.sand"):
                group.append(f.place(ob, (pick.uniform(-0.2, 0.2) * long, 0, 0.006)))
        laths.append(group)
    lumps = [plaster(flake(pick.uniform(0.06, 0.17)), pick.choice(("ceramic.sand", "ceramic.sand", "ceramic.sea")), pick.uniform(0.018, 0.028)) for _ in range(15)]
    order = [*lumps, *laths]
    pick.shuffle(order)
    stack_up(order, 0.24, 0.25, 0.055, pick, 40)
    H.drop(order, [dust], frames=200, friction=0.9, fence=(0.74, 0.62), damping=0.6)
    p.add([dust, *flat(order)])
    ground = H.Ground().press(*p.parts)
    H.sprinkle(p, ground, 85, lambda size: S.chunk(random.choice(("concrete.mortar", "concrete.dust", "ceramic.sand")), size, points=6, flat=(1, 1, 0.55)), (0.76, 0.64), near=0.15)
    return p.done(0.35)


def hollow(long, seed=0, broken=True):
    """Hollow clay block of the partitions, its cells open at the break."""
    w, h, wall = 0.20, 0.05, 0.007
    cells = 4
    step = (w - wall) / cells
    holes = [[(-w / 2 + wall + step * k + x * (step - wall), -h / 2 + wall + z * (h - 2 * wall)) for x, z in ((0, 0), (1, 0), (1, 1), (0, 1))] for k in range(cells)]
    ob = P.plate("concrete.clay", P.rrect(w, h, 0.004, 1), long, b=0, holes=holes)
    off = Vector((seed * 2.1, seed * 4.3, 0))
    P.warp(ob, lambda v: v + Vector((0, (0.07 * noise.noise(Vector((v.x * 11, v.z * 16, 0)) + off) - 0.02) if broken and v.y > 0 else 0, 0)))
    f.place(ob, rot=(0, 0, 90))
    out = [ob]
    if seed % 2:
        for q in plaster([(x * 0.7, y * 0.45) for x, y in flake(0.11)], "ceramic.sand", 0.012):
            out.append(f.place(q, (0, 0, h / 2 - 0.002)))
    return out


def rubble_c():
    """A few hollow blocks burst on the floor."""
    p = Prop("rubble-c")
    pick = random.Random(21)
    dust = S.mound("concrete.dust", 0.52, 0.42, 0.055, 2, rings=6, sides=20, rough=0.7)
    blocks = [hollow(pick.uniform(0.09, 0.27), k, k != 3) for k in range(8)]
    chips = [plaster(flake(pick.uniform(0.045, 0.11)), pick.choice(("ceramic.sea", "ceramic.sand"))) for _ in range(9)]
    shells = []
    for k in range(9):
        # Flat walls of the cells.
        ob = S.slab("concrete.clay", flake(pick.uniform(0.03, 0.065)), 0.007, chamfer=0.0008, bottom=True)
        shells.append([ob])
    order = [*blocks, *chips, *shells]
    stack_up(order, 0.28, 0.16, 0.045, pick, 60)
    H.drop(order, [dust], frames=180, fence=(0.58, 0.50), damping=0.6)
    p.add([dust, *flat(order)])
    ground = H.Ground().press(*p.parts)
    H.sprinkle(p, ground, 80, lambda size: S.chunk(random.choice(("concrete.clay", "concrete.mortar", "concrete.dust")), size * 0.9, points=6, flat=(1, 1, 0.5)), (0.66, 0.56), near=0.1)
    return p.done(0.3)


# ---------------------------------------------------------------------- tiles
def tile(cell, thick=0.0065):
    """Piece of wall tile: glaze above, ribbed mortar below."""
    glaze = S.slab("ceramic.white", cell, thick, chamfer=0.0012, bottom=False)
    bed = S.slab("plaster.core", [(x * 0.975, y * 0.975) for x, y in cell], 0.005, chamfer=0.001, bottom=True)
    f.place(bed, (0, 0, -0.0045))
    f.place(glaze, (0, 0, 0))
    return [bed, glaze]


def tiles_fallen():
    p = Prop("tiles-fallen")
    pick = random.Random(31)
    s = 0.075
    square = [(-s, -s), (s, -s), (s, s), (-s, s)]
    dust = S.mound("concrete.dust", 0.50, 0.44, 0.030, 9, rings=6, sides=20, rough=0.8)
    # A patch that slid down in one go, cracked across.
    bed = S.slab("concrete.mortar", S.ragged([(-0.25, -0.16), (0.24, -0.17), (0.26, 0.10), (0.06, 0.17), (-0.24, 0.15)], 0.05, 0.016), 0.020, chamfer=0.004, bottom=True)
    patch = [bed]
    for i in range(3):
        for j in range(2):
            if (i, j) == (2, 1):
                continue
            at = (-0.152 + 0.152 * i, -0.078 + 0.152 * j)
            cells = [square] if (i + j) % 2 else S.fracture(square, [(pick.uniform(-0.05, 0.05), pick.uniform(-0.05, 0.05)) for _ in range(3)], 0.0016)
            for cell in cells:
                patch.append(f.place(S.slab("ceramic.white", cell, 0.0065, chamfer=0.0012), (*at, 0.0195), (rnd(-0.8, 0.8), rnd(-0.8, 0.8), 0)))
    p.add(dust)
    ground = H.Ground().press(dust)
    H.rest(p, ground, patch, 0.17, 0.10, 24, 1)
    for k in range(27):
        n = (1, 2, 3, 2, 4)[k % 5]
        cells = [square] if n == 1 else S.fracture(square, [(pick.uniform(-s, s) * 0.8, pick.uniform(-s, s) * 0.8) for _ in range(n)])
        # The pieces of one tile did not go far from each other.
        a, r = pick.uniform(0, math.tau), pick.uniform(0.08, 1) ** 0.7
        x, y = math.cos(a) * r * 0.52, math.sin(a) * r * 0.46
        for cell in cells:
            H.rest(p, ground, tile(centred(cell)), x + pick.uniform(-0.09, 0.09), y + pick.uniform(-0.09, 0.09), pick.uniform(0, 360), 9, 0.15)
    H.sprinkle(p, ground, 60, lambda size: S.chunk(random.choice(("concrete.mortar", "ceramic.white", "concrete.dust")), size * 0.8, points=6, flat=(1, 1, 0.5)), (0.64, 0.58), near=0.1)
    return p.done(0.25)


# ---------------------------------------------------------------------- glass
def shard(cell, thick=0.0032):
    """Window glass: the pane itself is hardly seen, its broken edge shines."""
    pts = [Vector(q) for q in cell]
    if S.area(pts) < 0:
        pts.reverse()
    pane = S.slab("glass", pts, thick, chamfer=0.0004)
    n = len(pts)
    bm = bmesh.new()
    low, high = ([bm.verts.new((q.x, q.y, z)) for q in pts] for z in (0.0, thick + 0.0002))
    for i in range(n):
        bm.faces.new((low[i], low[(i + 1) % n], high[(i + 1) % n], high[i]))
        # The bevel of a break catches the light from above too.
        a, b = pts[i], pts[(i + 1) % n]
        side = Vector((-(b - a).y, (b - a).x)).normalized() * 0.0011
        bm.faces.new([bm.verts.new((q.x, q.y, thick + 0.0004)) for q in (a, b, b + side, a + side)])
    return [S.raw("ceramic.ice", bm), pane]


def glass_shards():
    """A pane that fell flat and burst, with a bar of its window."""
    p = Prop("glass-shards")
    pick = random.Random(12)
    w, h = 0.36, 0.27
    blow = Vector((0.05, -0.03))
    sites = []
    for _ in range(46):
        a, r = pick.uniform(0, math.tau), pick.uniform(0.02, 1) ** 1.5 * 0.42
        q = blow + Vector((math.cos(a), math.sin(a))) * r
        if abs(q.x) < w and abs(q.y) < h:
            sites.append(q)
    pieces = []
    for k, cell in enumerate(S.fracture([(-w, -h), (w, -h), (w, h), (-w, h)], sites)):
        c = sum(cell, Vector((0, 0))) / len(cell)
        g = shard(centred(cell))
        away = (c - blow) * pick.uniform(1.25, 1.75) + Vector((pick.gauss(0, 0.05), pick.gauss(0, 0.05)))
        for ob in g:
            f.place(ob, (away.x, away.y, 0.02 + 0.012 * k), (pick.uniform(-16, 16), pick.uniform(-16, 16), pick.gauss(0, 35)))
        pieces.append(g)
    H.drop(pieces, frames=130, friction=0.5, fence=(0.66, 0.60))
    p.add(flat(pieces))
    ground = H.Ground().press(*[g[0] for g in pieces])
    # Glazing bar with putty, and teeth of glass still in it.
    with p.move((-0.12, 0.33, 0.012), (0, 0, 14)):
        bar = [(-0.33, -0.014), (0.30, -0.014), (0.34, -0.002), (0.29, 0.006), (0.31, 0.014), (-0.31, 0.014), (-0.36, 0.004), (-0.32, -0.003)]
        p.plate("painted.white", bar, 0.030, rot=(90, 0, 0), b=0.002)
        for x, a, b in ((-0.18, 0.05, 0.07), (0.04, 0.04, 0.05), (0.17, 0.05, 0.09)):
            for ob in shard([(x - a, 0), (x + a * 0.8, 0), (x + a * 0.1, b)]):
                p.add(f.place(ob, (0, 0.012, -0.004)))
    crumbs = []
    for k in range(80):
        a, r = pick.uniform(0, math.tau), pick.uniform(0, 1) ** 0.7 * 0.6
        x, y, size = math.cos(a) * r, math.sin(a) * r * 0.85, pick.uniform(0.0025, 0.0085)
        ob = S.chunk("ceramic.ice", size, points=4, flat=(1, 1, 0.5))
        crumbs.append(f.place(ob, (x, y, ground.at(x, y) + size * 0.25)))
    p.add(crumbs)
    return p.done(0.15)


# ---------------------------------------------------------------------- paper
def folder(p, ground, x, y, turn, card="paper.buff", sheets=5):
    """File fallen open, its pages sliding out in a fan."""
    H.lay(p, ground, x, y, turn, (0.47, 0.32), 0.022, slot=card, nx=6, ny=3)
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    for k in range(sheets):
        u, v = 0.115 + 0.016 * k + rnd(-0.01, 0.01), -0.035 * k * rnd(0.4, 1.2)
        H.lay(p, ground, x + u * c - v * s, y + u * s + v * c, turn - 7 * k + rnd(-4, 4), curl=0.018, lines=15 if k == sheets - 1 else 0)


def scatter(p, ground, pick, n, reach, inked, stain=None, slots=("paper",)):
    """Loose sheets over about `reach` metres."""
    for k in range(n):
        a, r = pick.uniform(0, math.tau), reach * pick.uniform(0.02, 1) ** 0.55
        x, y = math.cos(a) * r, math.sin(a) * r * 0.9
        small = pick.random() < 0.2
        size = (0.148, 0.21) if small else (0.21, 0.297)
        soaked = stain and stain(Vector((x, y, 0))) > 0.02
        sheet = H.lay(p, ground, x, y, pick.uniform(0, 360), size, pick.choice((0.012, 0.02, 0.035, 0.05)), lines=0 if small or k not in inked else pick.choice((14, 17, 20)),
                      slot=pick.choice(slots), nx=6 if soaked else 3, ny=8 if soaked else 4)
        if soaked:
            P.bloody(sheet, stain)
        elif pick.random() < 0.4:
            P.sooty(sheet, S.damp(0.02, k, 0.8) if pick.random() < 0.3 else P.blot((x + pick.uniform(-0.1, 0.1), y, 0), 0.10, k, 0.6, 14.0))


def papers_a():
    p = Prop("papers-a")
    pick = random.Random(41)
    ground = H.Ground()
    pool = P.blot((0.30, 0.22, 0), 0.20, 4, 0.35, 9.0)
    scatter(p, ground, pick, 11, 0.66, (3, 6, 9), pool)
    folder(p, ground, -0.22, -0.10, 28)
    scatter(p, ground, pick, 9, 0.72, (1, 4, 7), pool, ("paper", "paper", "paper", "paper.rose", "paper.blue"))
    H.flatten(p.parts)
    ground = H.Ground().press(*p.parts)
    for k, (x, y) in enumerate(((0.52, -0.38), (-0.55, 0.36), (0.05, 0.52))):
        p.add(S.crumple("paper", rnd(0.028, 0.042), (x, y, ground.at(x, y, 0.02) + 0.026), k, 70))
    return p.done(0.12)


def papers_b():
    """Charts, radiographs and the box they were in."""
    p = Prop("papers-b")
    pick = random.Random(57)
    ground = H.Ground()
    scatter(p, ground, pick, 9, 0.66, (2, 5, 8))
    folder(p, ground, 0.20, 0.16, 205, "paper.sage", 4)
    folder(p, ground, -0.34, -0.26, 122, "paper.rose", 3)
    for x, y, a in ((0.36, -0.30, 14), (0.18, -0.42, 62), (-0.10, 0.46, -31)):
        # Radiographs are stiff: they hardly follow what lies under them.
        H.lay(p, ground, x, y, a, (0.24, 0.30), 0.018, slot="glass.film", nx=3, ny=3, stiff=0.06)
    scatter(p, ground, pick, 7, 0.70, (0, 3, 6), None, ("paper", "paper", "paper.buff"))
    H.flatten(p.parts)
    ground = H.Ground().press(*p.parts)
    with p.move((-0.40, 0.36, ground.at(-0.40, 0.36, 0.14) + 0.002), (0, 0, 34)):
        burst_case(p)
    return p.done(0.12)


def burst_case(p, w=0.26, d=0.335, h=0.10):
    """Archive case trodden on, lying flat, its papers slid out toward -y."""
    skin, t = "paper.kraft", 0.0022
    off = Vector((rnd(0, 9), rnd(0, 9), 0))

    def crushed(v):
        """The mouth sagged, one side folded in."""
        k = max(0.0, min(1.0, v.z / h))
        front = max(0.0, 0.5 - v.y / d)
        return v + Vector((0.026 * k * front, 0.012 * k * noise.noise(v * 9 + off), -k * (0.040 * front * (1 - 0.5 * abs(v.x) / (w / 2)) + 0.012 * noise.noise(v * 7 + off))))
    walls = [((w, d, t), (0, 0, t / 2), 0), ((w, d, t), (0, 0, h), 0), ((t, d, h), (-w / 2, 0, h / 2), 1), ((t, d, h), (w / 2, 0, h / 2), 1), ((w, t, h), (0, d / 2, h / 2), 0)]
    for size, at, long in walls:
        p.add(P.warp(P.box(skin, size, at, b=0, cell=0.06, long=long), crushed))
    # Flap torn along its fold, and the label still on it.
    flap = p.grid(skin, w, 0.098, 6, 3, lambda x, y: Vector((x + 0.08 * (y + 0.049), -d / 2 - 0.049 + y, 0.004 + 0.030 * ((y + 0.049) / 0.098) ** 2 + 0.006 * math.sin(x * 21))))
    P.outward(flap, (0, 0, 1))
    top = 0.004
    for k in range(5):
        out = 0.05 + 0.034 * k + rnd(-0.01, 0.01)
        thick = rnd(0.005, 0.011)
        p.box("paper" if k != 2 else "paper.buff", (0.215, 0.30, thick), (rnd(-0.012, 0.012), -out, top + thick / 2), (0, 0, rnd(-5, 5)), b=0, long=1)
        top += thick
    for k in range(4):
        S.page(p, (rnd(-0.04, 0.04), -0.19 - 0.045 * k, top + 0.002 + 0.001 * k), rnd(-24, 24), lines=(17, 0, 14, 0)[k], tilt=(rnd(4, 9), rnd(-4, 4)), curl=0.022)


# --------------------------------------------------------------------- boards
def board(slot, long, wide, thick, seed, split=0.05):
    """Plank along x, seen from both sides, its ends torn along the grain."""
    pick = random.Random(seed)
    n = 5

    def end(sign):
        return [(sign * (long / 2 - pick.uniform(0, split) * (1 if i % 2 else 0.25)), wide * (i / n - 0.5) * sign) for i in range(n + 1)]
    outline = [*end(1), *end(-1)]
    ob = P.plate(slot, outline, thick, b=0.002, long=0)
    f.dense(ob, 0.32)
    twist, bow = pick.uniform(-0.02, 0.02), pick.uniform(-0.006, 0.006)
    P.warp(ob, lambda v: Vector((v.x, v.y + twist * v.x * v.z * 2 + bow * (1 - (2 * v.x / long) ** 2), v.z + 0.004 * noise.noise(Vector((v.x * 2.4, seed, 0))))))
    return ob


def planks():
    """Boards nailed in a hurry across an opening, on what was at hand."""
    p = Prop("planks", "wall")
    # height at the middle, slope, length, width, layer, slot
    rows = [(0.13, 1.2, 1.98, 0.17, 0, "oldwood"), (0.36, -2.4, 1.94, 0.20, 0, "wood"), (0.62, 1.8, 2.00, 0.15, 0, "oldwood"), (0.86, -1.0, 1.96, 0.19, 0, "oldwood"),
            (1.07, 3.0, 1.90, 0.15, 0, "wood"), (1.52, -2.6, 1.99, 0.18, 0, "oldwood"), (1.76, 1.4, 1.95, 0.21, 0, "oldwood"), (2.06, -1.6, 1.98, 0.16, 0, "wood"),
            (0.98, 27.0, 2.02, 0.14, 1, "varnish"), (1.60, -17.0, 1.96, 0.13, 1, "oldwood")]
    nails = []
    for k, (z, slope, long, wide, layer, slot) in enumerate(rows):
        thick = 0.024 if slot != "varnish" else 0.019
        y = -0.016 - 0.030 * layer - (0.028 if k == 9 else 0)
        with p.move((rnd(-0.02, 0.02), y, z), (0, slope, 0)):
            ob = p.add(board(slot, long, wide, thick, k))
            P.sooty(ob, S.damp(0.12, k, 0.7))
        c, s = math.cos(math.radians(slope)), math.sin(math.radians(slope))
        for side in (-1, 1):
            for q in (-0.28, 0.25):
                u = side * (long / 2 - 0.075) + rnd(-0.02, 0.02)
                nails.append((u * c + q * wide * s, y - thick / 2 - 0.0005, z - u * s + q * wide * c))
    p.screws("iron", nails, r=0.0068)
    # One board gave way at the height of the eyes: both halves hang on.
    for side, long, drop in ((-1, 0.86, 11), (1, 0.62, -17)):
        with p.move((side * 0.985, -0.017, 1.30), (0, drop, 0)):
            with p.move((-side * long / 2, 0, 0)):
                p.add(board("oldwood", long, 0.17, 0.024, 40 + side, 0.16))
        p.screws("iron", [(side * 0.92, -0.030, 1.30 + q) for q in (-0.03, 0.04)], r=0.0068)
    # Nails driven askew, others that came through on the other side.
    for x, z, a in ((-0.90, 0.99, 24), (0.88, 1.55, -31), (0.91, 0.64, 18)):
        p.tube("iron", [(x, -0.030, z), (x + 0.004, -0.052, z + 0.004), (x + 0.016, -0.066, z + 0.0005 * a)], 0.0019, 5)
    for x, z in ((-0.42, 1.36), (0.31, 0.93), (0.52, 1.20)):
        p.tube("iron", [(x, -0.012, z), (x + 0.002, 0.0, z)], 0.0018, 5)
    # Something scratched at them for a long time.
    scratches = []
    for x, z, lean, n in ((-0.36, 0.86, 0.10, 4), (0.24, 1.52, -0.16, 5), (-0.12, 1.77, 0.05, 4)):
        for k in range(n):
            wide, long = rnd(0.0009, 0.0018), rnd(0.045, 0.085)
            scratches.append(((x + 0.021 * k, -0.0312, z + rnd(-0.012, 0.012)), (wide, 0, 0), (lean * long, 0, long)))
    p.add(S.marks("wood.fresh", scratches))
    return p.done(0.35)


# --------------------------------------------------------------------- cables
def cables():
    """What hangs out of the ceiling where a fitting was torn away."""
    p = Prop("cables", "ceiling")
    # Junction box, its lid on the last screw.
    w = 0.085
    for x, y, a, b in ((0, -w, 2 * w, 0.0015), (0, w, 2 * w, 0.0015), (-w, 0, 0.0015, 2 * w), (w, 0, 0.0015, 2 * w)):
        p.box("painted.grey", (a, b, 0.062), (x, y, -0.031), b=0)
    p.box("painted.grey", (2 * w, 2 * w, 0.0015), (0, 0, -0.0015), b=0)
    with p.move((w - 0.004, w - 0.004, -0.064), (14, 71, 20)):
        p.box("painted.grey", (0.176, 0.176, 0.0016), (0.080, -0.080, 0), b=0.0005, segments=1)
    p.screws("iron", [(-0.055, -0.055, -0.0025), (0.055, 0.055, -0.0025)], (0, 0, -1), 0.0055)
    # Flexible conduit, torn out of its gland.
    path = P.spline([(-0.05, 0.03, -0.02), (-0.085, 0.045, -0.14), (-0.115, 0.03, -0.27), (-0.075, -0.03, -0.38), (0.0, -0.055, -0.415)], 9)
    p.tube("steel.zinc", path, 0.0105, 8, scales=[1.0 if i % 2 else 0.80 for i in range(len(path))])
    # Mains taped in a bundle; below the tape each core goes its own way.
    axis = P.spline([(0.012, 0.0, -0.005), (0.022, -0.010, -0.10), (0.006, 0.004, -0.20), (0.010, 0.0, -0.27)], 4)
    cores = [("rubber", 0.0088, 20, 0.030, -0.63), ("rubber", 0.0080, 105, 0.075, -0.49), ("painted.grey", 0.0075, 190, 0.050, -0.56), ("rubber", 0.0066, 262, 0.110, -0.41), ("rubber.red", 0.0042, 330, 0.085, -0.47),
             ("rubber.blue", 0.0042, 62, 0.120, -0.37), ("rubber.yellow", 0.0042, 228, 0.090, -0.52), ("rubber.blue", 0.0042, 145, 0.060, -0.60)]
    for k, (slot, r, turn, splay, low) in enumerate(cores):
        a = math.radians(turn)
        out = Vector((math.cos(a), math.sin(a), 0))
        held = 0.0115 if k < 4 else 0.0185
        path = [q + out * held for q in axis[::3]]
        last = axis[-1]
        curl = Vector((-out.y, out.x, 0)) * rnd(-0.05, 0.05)
        path += [last + out * splay * 0.55 + Vector((0, 0, (low + 0.27) * 0.38)), last + out * splay + curl * 0.6 + Vector((0, 0, (low + 0.27) * 0.78)), last + out * splay * rnd(0.6, 1.1) + curl + Vector((0, 0, low + 0.27))]
        path = P.spline(path, 3)
        p.tube(slot, path, r, 8 if r > 0.006 else 5)
        # Bare copper, splayed.
        d = (path[-1] - path[-2]).normalized()
        for _ in range(4 if k < 4 else 2):
            side = Vector((rnd(-1, 1), rnd(-1, 1), rnd(-0.4, 0.4))) * 0.6
            p.tube("brass", [path[-1] - d * 0.004, path[-1] + (d + side * 0.4) * 0.014, path[-1] + (d + side) * 0.032], 0.0011, 3)
    for lo, hi in ((5, 7), (10, 11)):
        p.tube("rubber", [axis[lo], *axis[lo + 1:hi], axis[hi]], 0.0245, 9, scales=[0.9, *([1.0] * (hi - lo - 1)), 0.93])
    # Two runs that still go back up into the ceiling.
    for slot, r, points in (("rubber", 0.0078, [(-0.04, 0.0, -0.01), (-0.12, 0.02, -0.17), (-0.20, 0.03, -0.27), (-0.29, 0.02, -0.20), (-0.34, 0.0, -0.002)]),
                            ("rubber", 0.0060, [(0.03, 0.03, -0.01), (0.10, 0.09, -0.21), (0.19, 0.15, -0.31), (0.27, 0.20, -0.16), (0.29, 0.21, -0.002)])):
        p.tube(slot, P.spline(points, 5), r, 7)
    for at in ((-0.34, 0.0), (0.29, 0.21)):
        p.box("steel", (0.026, 0.012, 0.004), (*at, -0.004), b=0)
    return p.done(0.3)


# ------------------------------------------------------------------- sandbags
def sack(seed, l=0.56, w=0.33, h=0.165):
    """Filled jute bag: two faces, a seam all around, the mouth sewn up."""
    off = Vector((seed * 5.3, seed * 2.9, seed * 1.1))
    nx, ny = 26, 16
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("uv")

    def spot(i, j, side):
        u, v = 2 * i / nx - 1, 2 * j / ny - 1
        # The cloth is drawn in between the corners.
        x = u * l / 2 * (1 - 0.06 * (1 - v * v) * abs(u) ** 6)
        y = v * w / 2 * (1 - 0.09 * (1 - u * u) * abs(v) ** 6)
        full = max(0.0, 1 - abs(u) ** 3.4) ** 0.62 * max(0.0, 1 - abs(v) ** 3.0) ** 0.58
        z = side * h / 2 * full
        q = Vector((x, y, z))
        edge = max(abs(u), abs(v)) ** 5
        pleat = 0.013 * edge * full ** 0.35 * math.sin((v if abs(u) > abs(v) else u) * 19 + seed + 3 * noise.noise(q * 6 + off))
        q.z += side * pleat + 0.020 * noise.noise(q * 4.5 + off) * full + side * 0.008 * noise.noise(q * 13 + off) * full
        return q
    rows = {s: [[None] * (nx + 1) for _ in range(ny + 1)] for s in (-1, 1)}
    for s in (-1, 1):
        for j in range(ny + 1):
            for i in range(nx + 1):
                rim = i in (0, nx) or j in (0, ny)
                rows[s][j][i] = rows[-1][j][i] if rim and s == 1 else bm.verts.new(spot(i, j, s))
        for j in range(ny):
            for i in range(nx):
                ids = ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))
                face = bm.faces.new([rows[s][a][b] for a, b in (ids if s == 1 else ids[::-1])])
                for loop, (a, b) in zip(face.loops, ids if s == 1 else ids[::-1]):
                    loop[layer].uv = (b / nx * l + seed * 0.31, a / ny * w + s * 0.2)
    ob = f.from_bm(bm, "sack", P.M("burlap.sand"), 180)
    # Deep pleats can fool the automatic orientation.
    if max(ob.data.polygons, key=lambda g: g.center.z).normal.z < 0:
        ob.data.flip_normals()
    return ob


def sandbags():
    """Low wall of sandbags at the end of a corridor; one of them is empty."""
    p = Prop("sandbags")
    # Along the wall, across it, layer, turn.
    lay = [(-0.72, -0.21, 0, 2), (-0.15, -0.24, 0, -3), (0.43, -0.20, 0, 4), (0.84, 0.02, 0, 87), (-0.55, 0.17, 0, -4), (0.02, 0.15, 0, 3), (0.56, 0.20, 0, -2), (-0.88, 0.0, 0, 92),
           (-0.46, -0.20, 1, -2), (0.12, -0.18, 1, 5), (0.66, -0.12, 1, -7), (-0.30, 0.15, 1, 3), (0.30, 0.17, 1, -5), (-0.86, -0.05, 1, 80),
           (-0.62, -0.10, 2, 7), (-0.06, -0.12, 2, -4), (0.44, -0.08, 2, 6),
           (-0.36, -0.06, 3, -9), (0.20, -0.08, 3, 5), (-0.12, -0.05, 4, 12)]
    ground = H.Ground(1.3, 0.016)
    for k, (x, y, level, turn) in enumerate(lay):
        h = 0.205 - 0.010 * (4 - level)
        ob = sack(k, h=h, l=rnd(0.53, 0.58))
        f.place(ob, rot=(0, 0, turn))
        co = C.coords(ob)
        # The bag sinks until it rests on what is below, and takes its shape.
        under = [ground.at(x + q[0], y + q[1], 0.02) for q in co]
        core = sorted(u for u, q in zip(under, co) if abs(q[0]) < 0.17 and abs(q[1]) < 0.12)
        base = core[int(len(core) * 0.72)] + h * 0.46
        for v, u in zip(ob.data.vertices, under):
            z = v.co.z + base
            low = u + 0.002
            soft = 0.03
            if z < low + soft:
                z = low + soft * math.exp((z - low - soft) / soft)
            # Ends without anything below them hang down.
            hang = max(0.0, base - h * 0.5 - u - 0.02)
            z -= min(hang, 0.05) * min(1.0, (abs(v.co.x) + abs(v.co.y)) / 0.30) ** 2
            v.co = Vector((v.co.x + x, v.co.y + y, max(0.002, z)))
        ob.data.update()
        ground.press(ob)
        P.sooty(ob, S.damp(0.16, k, 0.8))
        p.add(C.thin(ob, 330))
    # The one that burst: its sand, and the empty jute on it.
    sand = p.add(S.mound("concrete.sand", 0.30, 0.17, 0.085, 6, rings=6, sides=18, rough=0.25, at=(0.60, -0.35, 0)))
    ground.press(sand)
    c, q = math.cos(math.radians(24)), math.sin(math.radians(24))

    def limp(x, y):
        a, b = 0.66 + x * c - y * q, -0.40 + x * q + y * c
        fold = 0.012 * abs(math.sin(x * 15 + 6 * noise.noise(Vector((x * 4, y * 5, 1))))) + 0.018 * max(0.0, noise.noise(Vector((x * 7, y * 7, 3))))
        return Vector((a, b, ground.at(a, b, 0.02) + 0.006 + fold))
    empty = P.outward(P.grid("burlap.sand", 0.50, 0.30, 18, 11, limp), (0, 0, 1))
    P.sooty(empty, S.damp(0.10, 4, 0.8))
    p.add(C.skin(empty, 240, 0.004, [sand]))
    return p.done(0.4)


PROPS = {"debris-ceiling": debris_ceiling, "debris-ceiling-b": debris_ceiling_b, "rubble-a": rubble_a, "rubble-b": rubble_b, "rubble-c": rubble_c,
         "papers-a": papers_a, "papers-b": papers_b, "glass-shards": glass_shards, "tiles-fallen": tiles_fallen, "planks": planks, "cables": cables, "sandbags": sandbags}
