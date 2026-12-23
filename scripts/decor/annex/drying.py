# Drying lines of the laundry: sheets that were hung and never taken down. Each
# one is simulated from its pegs, so that the folds start where it is held.
import bmesh, bpy, math, random
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
import forge as f
import parts as P
import stock as S
import cloth as C
import clay as K
from parts import Prop, rnd
from washing import soak

NEEDS = ("heap", "washing")
P.PALETTE.update({
    "linen.blood": ((0.115, 0.013, 0.009), 0.55, 0.25),
})

HALF = 1.80   # from the middle of the line to a post
TOP = 2.10


def height(x):
    """The line gives under the wet cotton."""
    return TOP - 0.075 * (1 - (x / HALF) ** 2)


def post(p, side):
    """Free-standing iron post on three bent feet, an eye at its top."""
    x = side * HALF
    P.sooty(p.tube("painted.white", [(x, 0, 0.05), (x, 0, 0.7), (x, 0, 1.4), (x, 0, 2.125)], 0.0205, 9), S.damp(0.30, side, 0.9))
    p.turn("iron", [(0.0205, 0), (0.027, 0.004), (0.024, 0.016), (0.030, 0.030), (0.020, 0.052), (0, 0.056)], 10, (x, 0, 2.115), smooth=50)
    p.turn("iron", [(0.036, 0), (0.040, 0.010), (0.040, 0.075), (0.034, 0.090), (0.0235, 0.100)], 10, (x, 0, 0.075), smooth=40)
    for a in (90, -90, 180 if side > 0 else 0):
        with p.move((x, 0, 0), (0, 0, a)):
            p.sweep("iron", P.spline([(0.030, 0, 0.145), (0.085, 0, 0.140), (0.190, 0, 0.070), (0.285, 0, 0.012), (0.330, 0, 0.0075)], 3), P.rrect(0.011, 0.036, 0.003, 1), up=(0, 0, 1), smooth=50)
            p.screws("iron", [(0.042, 0, 0.115)], (1, 0, 0), 0.008)
    # Eye bolt towards the line, cleat further down.
    p.tube("steel", [(x - side * (0.040 + 0.015 * math.cos(q)), 0, TOP + 0.015 * math.sin(q)) for q in [math.tau * i / 9 for i in range(9)]], 0.0038, 5, closed=True)
    p.tube("steel", [(x, 0, TOP), (x - side * 0.026, 0, TOP)], 0.0045, 5)
    p.tube("iron", [(x, -0.032, 1.13), (x, -0.040, 1.17), (x, -0.040, 1.25), (x, -0.032, 1.29)], 0.007, 6)
    p.tube("iron", [(x, -0.018, 1.21), (x, -0.042, 1.21)], 0.007, 6)


def rope(p):
    """The line, tied on the left, brought down and wound on the right."""
    x = HALF
    pts = [(-x + 0.040, 0, TOP), *[(q, 0, height(q)) for q in [-x + 0.09 + (2 * x - 0.18) * i / 16 for i in range(17)]], (x - 0.040, 0, TOP)]
    p.tube("burlap", pts, 0.0048, 5)
    p.tube("burlap", P.spline([(x - 0.040, 0, TOP), (x - 0.046, -0.010, TOP - 0.10), (x - 0.034, -0.030, 1.75), (x - 0.010, -0.040, 1.32), (x + 0.014, -0.044, 1.27)], 3), 0.0048, 5)
    for k in range(3):
        z = 1.175 + 0.022 * k
        p.tube("burlap", [(x - 0.017, -0.047 - 0.003 * k, z), (x + 0.017, -0.047 - 0.003 * k, z + 0.026)], 0.0050, 5, ends=True)
        p.tube("burlap", [(x + 0.017, -0.050 - 0.003 * k, z), (x - 0.017, -0.050 - 0.003 * k, z + 0.026)], 0.0050, 5, ends=True)
    # What was left over hangs in two loops.
    for k, low in enumerate((0.80, 0.71)):
        s = 0.020 + 0.012 * k
        p.tube("burlap", P.spline([(x - s * 0.5, -0.050, 1.17), (x - s * 1.6, -0.056, 1.02), (x - s, -0.055, low + 0.04), (x + 0.004, -0.054, low), (x + s, -0.052, low + 0.05), (x + s * 1.5, -0.052, 1.03), (x + s * 0.5, -0.050, 1.17)], 2), 0.0046, 4)
    p.tube("burlap", P.spline([(-x + 0.046, 0, TOP + 0.012), (-x + 0.062, -0.012, TOP - 0.02), (-x + 0.058, -0.016, TOP - 0.12)], 3), 0.0046, 4)


def peg(p, x, gone=False):
    z = height(x)
    with p.move((x, 0, z - 0.018), (0, rnd(-7, 7), rnd(-6, 6))):
        for s in (-1, 1):
            p.box("wood", (0.0115, 0.0075, 0.074), (0, s * 0.0088, 0), (s * 5, 0, 0), b=0.0012, segments=1, long=2)
        p.tube("steel", [(-0.0075, 0, 0.012), (0.0075, 0, 0.012)], 0.0052, 6, ends=True)


# ---------------------------------------------------------------------- sheets
def blank(slot, wide, long, cell=0.032):
    return P.grid(slot, wide, long, round(wide / cell), round(long / cell))


def lean(ob, degrees):
    """Tip the scene around x: gravity then pushes a sheet against what stands
    behind it."""
    ob.data.transform(Matrix.Rotation(math.radians(degrees), 4, "X"))
    ob.data.update()
    return ob


def pegged(ob, x0, x1, pegs, folds, seed, solids=(), push=0.0, bow=0.0, frames=55):
    """Hang a flat sheet by a few points of its upper edge, `pegs` given from
    0 to 1 along it. `bow`: how far it starts in front of the line."""
    flat = C.coords(ob).copy()
    wide, long = np.ptp(flat[:, 0]), np.ptp(flat[:, 1])
    k = (x1 - x0) / wide
    wave = 2 * math.sqrt(max(0.0, 1 / k - 1)) * (x1 - x0) / (math.tau * folds)
    start = flat.copy()
    top = flat[:, 1].max()
    for v in start:
        u, s = float(v[0]) / wide + 0.5, top - float(v[1])
        x = x0 + (x1 - x0) * u
        phase = math.tau * folds * u + 1.6 * noise.noise(Vector((u * 3.1, s * 0.8, seed)))
        ease = min(1.0, s / 0.30)
        front = bow * min(1.0, s / 0.38) ** 0.7
        v[:] = (x, wave * math.sin(phase) * (0.35 + 0.65 * ease) - front, height(x) - 0.004 - s)
    pins = {}
    for at in pegs:
        for i in np.nonzero((flat[:, 1] > top - 0.012) & (np.abs(flat[:, 0] / wide + 0.5 - at) < 0.024))[0]:
            x = x0 + (x1 - x0) * (float(flat[i, 0]) / wide + 0.5)
            start[i] = (x, 0.0, height(x) - 0.004)
            pins[int(i)] = 1.0
    # First pushed against what stands behind it, then left to hang.
    for angle, n in ((push, frames), (push * 0.22, 22)) if push else ((0, frames),):
        turn = Matrix.Rotation(math.radians(-angle), 3, "X")
        for s in solids:
            lean(s, -angle)
        ob.data.vertices.foreach_set("co", flat.ravel())
        C.simulate(ob, solids, n, start=start @ np.array(turn, np.float32).T, pins=pins, self_hit=False, floor=False, fabric="linen", friction=18, quality=6, gravity=1.3)
        for s in (ob, *solids):
            lean(s, angle)
        start = C.coords(ob).copy()
    return C.relax(ob, 1, 0.45)


def thrown(ob, x0, x1, front, seed, frames=50):
    """Hang a sheet over the line itself; `front`: length on the near side."""
    flat = C.coords(ob).copy()
    wide, low = np.ptp(flat[:, 0]), flat[:, 1].min()
    start = flat.copy()
    for v in start:
        u, s = float(v[0]) / wide + 0.5, float(v[1]) - low - front
        x = x0 + (x1 - x0) * u
        # Half a turn over the rope, then straight down on both sides.
        r = 0.016
        bend = max(-1.0, min(1.0, s / (r * math.pi / 2)))
        down = max(0.0, abs(s) - r * math.pi / 2)
        y = math.sin(bend * math.pi / 2) * r
        z = height(x) + math.cos(bend * math.pi / 2) * r - down
        ripple = 0.034 * min(1.0, down / 0.4) * math.sin(math.tau * 3.4 * u + seed + 1.5 * noise.noise(Vector((u * 3, seed, 0))))
        v[:] = (x, y + ripple + math.copysign(0.010, s) * min(1.0, down / 0.2), z)
    bar = P.tube("iron", [(q, 0, height(q)) for q in [x0 - 0.1 + (x1 - x0 + 0.2) * i / 8 for i in range(9)]], 0.0095, 8)
    C.simulate(ob, [bar], frames, start=start, self_hit=True, floor=False, fabric="linen", friction=80, quality=6, gravity=1.2, gap=0.005)
    C.scrap([bar])
    return C.relax(ob, 1, 0.45)


def light(p, ob, triangles, spare=None):
    """Cotton is drawn from both sides in the game: one layer is enough."""
    if spare:
        ob = K.reduce(ob, triangles, spare=spare)
    else:
        C.thin(ob, triangles)
    return p.add(ob)


def old(ob, seed, low, amount=0.6):
    """Yellow tide marks: the hem drank more than the rest."""
    P.sooty(ob, lambda v: amount * max(0.0, 0.15 + 0.9 * noise.fractal(Vector((v.x * 2.6, seed, v.z * 2.2)), 1.0, 2.0, 3)) + 0.55 * max(0.0, 1 - (v.z - low) / 0.22))


# ------------------------------------------------------------------------ hand
def smears(sheet, seed, length=1.0, dry=0.52):
    """Blood wiped down something that hangs. Returns `smear`, one trail of
    threads that dry out, and `mesh(slot)`, all of them as one part.
    `dry`: how thin the threads end, when the surface shows between them."""
    bvh = BVHTree.FromPolygons([v.co for v in sheet.data.vertices], [g.vertices[:] for g in sheet.data.polygons])
    pick = random.Random(seed)
    bm = bmesh.new()

    def stroke(points, tip=(0.0, 0.0)):
        rows, last = [], None
        for i, (a, b, w) in enumerate(points):
            hit, n, _, _ = bvh.ray_cast(Vector((a, -1.5, b)), Vector((0, 1, 0)))
            # Past the border, or on the next strip behind.
            if hit is None or (last is not None and abs(hit.y - last) > 0.02):
                break
            last = hit.y
            n = n if n.y < 0 else -n
            p0, p1 = points[max(0, i - 1)], points[min(len(points) - 1, i + 1)]
            along = Vector((p1[0] - p0[0], 0, p1[1] - p0[1])).normalized()
            across = n.cross(along).normalized() * w / 2
            rows.append([bm.verts.new(hit + n * 0.0013 + across * s + along * (tip[s > 0] if i == 0 else 0.0)) for s in (-1, 1)])
        for A, B in zip(rows, rows[1:]):
            bm.faces.new((A[0], A[1], B[1], B[0]))

    def smear(cx, cz, wide, long, threads, slant=0.0, blunt=0.006):
        # The threads start on one arc: the end of a finger is round.
        dome = lambda q: blunt * (2 * q) ** 2 * 1.6
        for t in range(threads):
            q = (t + 0.5) / threads - 0.5
            run = length * long * pick.uniform(0.40, 1.0) * (1 - 0.5 * abs(q))
            top, tip = cz - dome(q), [dome(q + e * 0.725 / threads) - dome(q) for e in (-1, 1)]
            steps = max(4, int(run / 0.035))
            line = []
            for i in range(steps + 1):
                k = i / steps
                w = wide / threads * 1.45 * (1 - dry * k) * pick.uniform(0.8, 1.15)
                a = cx + q * wide * (1 - 0.15 * k) + slant * run * k + 0.010 * k * noise.noise(Vector((cx * 40, k * 2.5, seed + t * 0.15)))
                line.append((a, top - run * k, w if i < steps else w * 0.45))
                # The cloth folded under the finger: a gap, then it marks again.
                if k > 0.40 and pick.random() < 0.13 and len(line) > 2:
                    stroke(line, tip)
                    line, tip = [], (0.0, 0.0)
            if len(line) > 1:
                stroke(line, tip)
    return smear, lambda slot: P.outward(S.raw(slot, bm, 180), (0, -1, 0))


def drag(p, sheet, x, z, seed, side=1, slot="linen.blood", length=1.0, dry=0.52, palm=True):
    """A hand that held on to the cloth and slid down it: finger ends, the heel
    of the palm, the thumb."""
    smear, mesh = smears(sheet, seed, length, dry)
    for fx, up, w, long in ((-0.041, 0.066, 0.0155, 0.58), (-0.014, 0.084, 0.0165, 0.86), (0.013, 0.078, 0.0165, 0.74), (0.038, 0.054, 0.0140, 0.47)):
        smear(x + side * fx, z + up, w, long, 4, 0.03 * side)
    if palm:
        smear(x + side * 0.002, z + 0.014, 0.082, 0.34, 9, 0.02 * side, 0.010)
    smear(x - side * 0.066, z + 0.004, 0.018, 0.22, 4, 0.12 * side)
    return p.add(mesh(slot))


# ----------------------------------------------------------------------- lines
def sheet_line_a():
    """Washed, not clean. Somebody held on to the middle one."""
    p = Prop("sheet-line-a")
    for s in (-1, 1):
        post(p, s)
    rope(p)
    first = thrown(blank("linen", 1.10, 2.72), -1.52, -0.58, 1.50, 3)
    old(first, 2, 0.5)
    stain = soak((-1.12, -0.03, 1.15), 0.22, 4, 0.40, (1, 3, 1.5))
    P.bloody(first, stain)
    light(p, first, 900)
    middle = pegged(blank("linen", 1.36, 1.64), -0.44, 0.54, (0.02, 0.34, 0.68, 0.98), 5, 11)
    old(middle, 5, 0.4, 0.45)
    pale, hem = soak((-0.22, 0.0, 0.86), 0.15, 9, 0.28, (0.9, 3, 1.6)), soak((0.30, 0.0, 0.48), 0.13, 2, 0.35, (1.5, 3, 1))
    P.bloody(middle, lambda v: max(pale(v), hem(v)))
    light(p, middle, 1000)
    drag(p, middle, 0.03, 1.40, 7)
    # Its last peg let go.
    last = pegged(blank("linen.body", 1.15, 1.34), 0.70, 1.52, (0.02, 0.40, 0.72), 4, 23)
    old(last, 8, 0.45, 0.8)
    P.bloody(last, soak((1.02, 0.0, 0.92), 0.24, 14, 0.42, (1, 3, 1)))
    light(p, last, 850)
    for x in (-1.36, -0.74, -0.42, -0.11, 0.23, 0.52, 0.72, 1.03, 1.29):
        peg(p, x)
    return p.done(0.35)


def cling(ob, body, x, low, high, deep=0.095, rounds=60):
    """Wet cotton is sucked against what it touches: the temples, the chin and
    the neck come out. It sinks by `deep` at most, less away from the body."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    near = [g for g in bm.faces if low < g.calc_center_median().z < high and abs(g.calc_center_median().x - x) < 0.30]
    bmesh.ops.subdivide_edges(bm, edges=list({e for g in near for e in g.edges}), cuts=1, use_grid_fill=True)
    bm.to_mesh(ob.data)
    bm.free()
    bvh = BVHTree.FromPolygons([v.co for v in body.data.vertices], [g.vertices[:] for g in body.data.polygons])
    co = C.coords(ob).astype(np.float64)
    ends = np.array([e.vertices[:] for e in ob.data.edges])
    links = np.bincount(ends.ravel(), minlength=len(co))[:, None]
    ease = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    # Distance to the outline of the body, seen from the front.
    outline = KDTree(len(body.data.vertices))
    for i, v in enumerate(body.data.vertices):
        outline.insert((v.co.x, 0, v.co.z), i)
    outline.balance()
    away = np.array([outline.find((a, 0, b))[2] for a, _, b in co])
    hold = (ease(1.05 - away / 0.17) * ease((high - co[:, 2]) / 0.14) * ease((co[:, 2] - low) / 0.24))[:, None]
    limit = co[:, 1] + deep * hold[:, 0]
    for _ in range(rounds):
        around = np.zeros_like(co)
        np.add.at(around, ends[:, 0], co[ends[:, 1]])
        np.add.at(around, ends[:, 1], co[ends[:, 0]])
        co += hold * 0.28 * (around / links - co)
        co[:, 1] = np.minimum(limit, co[:, 1] + hold[:, 0] * 0.0035)
        for i in np.nonzero(hold[:, 0] > 0.01)[0]:
            q = Vector(co[i])
            at, n, _, _ = bvh.find_nearest(q)
            if (q - at).dot(n) < 0.005:
                co[i] = at + n * 0.005
    C.put(ob, co.astype(np.float32))
    return C.relax(ob, 1, 0.3)


def someone(x, y, lean=8):
    """Head and shoulders of a man who leans into the cloth, his face at
    `y`: only the cotton will know that he was there. Returns his mouth too."""
    v, tris, _ = C.pose({"Bip01 L UpperArm": (0, 48, 0), "Bip01 R UpperArm": (0, -48, 0), "Bip01 Head": (-7, 9, 0)})
    me = bpy.data.meshes.new("someone")
    me.from_pydata(v.tolist(), [], tris.tolist())
    me.materials.append(P.M("plastic.skin"))
    ob = f.remesh(f.link(bpy.data.objects.new("someone", me)), 0.007, 2)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, 0, 1.02), plane_no=(0, 0, 1), clear_inner=True)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.transform(Matrix.Rotation(math.radians(lean), 4, "X"))
    co = C.coords(ob)
    head = co[co[:, 2] > co[:, 2].max() - 0.22]
    nose = head[head[:, 1].argmin()]
    move = Vector((x - float(head[:, 0].mean()), y - float(nose[1]), 0))
    return f.place(ob, move), Vector(map(float, nose)) + move - Vector((0, 0, 0.05))


def sheet_line_b():
    """One sheet is torn. Behind the next one, nobody."""
    p = Prop("sheet-line-b")
    for s in (-1, 1):
        post(p, s)
    rope(p)
    ripped = blank("linen", 1.20, 1.58, 0.030)

    def eaten(c):
        """Ripped from the hem up along one side; that strip lost its end."""
        up = (c.y + 0.79) / 1.58
        middle = 0.30 - 0.22 * (0.72 - up) + 0.03 * noise.noise(Vector((0, c.y * 9, 3)))
        wide = 0.022 + 0.10 * max(0.0, 0.70 - up) + 0.016 * noise.noise(Vector((1, c.y * 26, 5)))
        hole = Vector(((c.x + 0.26) / 0.085, (c.y + 0.05) / 0.14, 0)).length + 0.5 * noise.noise(c * 17)
        end = -0.30 + 0.5 * (c.x - 0.45) if c.x > middle else -0.73 + 0.25 * max(0.0, -0.2 - c.x)
        ragged = 0.09 * noise.noise(Vector((c.x * 5, 2, 0))) + 0.05 * noise.noise(Vector((c.x * 21, 6, 0)))
        return (up < 0.70 and abs(c.x - middle) < wide) or hole < 0.72 or c.y < end + ragged
    C.tear(ripped, eaten, 3)
    ripped = pegged(ripped, -1.52, -0.62, (0.02, 0.33, 0.70, 0.98), 4, 31)
    old(ripped, 3, 0.45)
    P.bloody(ripped, soak((-0.98, 0.0, 0.95), 0.20, 6, 0.45, (0.8, 3, 1.8)))
    light(p, ripped, 1050)
    # The shape: the scene is tipped so that the wet cotton clings to it.
    x = 0.05
    man, mouth = someone(x, -0.30)
    shape = pegged(blank("linen", 1.50, 1.66, 0.0225), x - 0.60, x + 0.60, (0.02, 0.28, 0.72, 0.98), 5, 17, [man], push=46, bow=0.42, frames=70)
    cling(shape, man, x, 1.12, 1.98)
    C.scrap([man])
    old(shape, 6, 0.4, 0.35)
    # Where it breathes.
    P.bloody(shape, soak(tuple(mouth - Vector((0, 0, 0.022))), 0.070, 3, 0.75, (0.85, 2.5, 1.2)))
    light(p, shape, 2700, lambda c: (np.abs(c[:, 0] - x) < 0.28) & (c[:, 2] > 1.25) & (c[:, 2] < 1.92))
    last = thrown(blank("linen.body", 0.86, 2.40), 0.82, 1.52, 1.38, 8)
    old(last, 9, 0.55, 0.8)
    P.bloody(last, soak((1.24, -0.03, 0.85), 0.17, 21, 0.5, (1, 3, 1.4)))
    light(p, last, 800)
    for q in (-1.50, -1.22, -0.89, -0.64, x - 0.57, x - 0.265, x + 0.265, x + 0.57, 0.96, 1.40):
        peg(p, q)
    return p.done(0.35)


PROPS = {"sheet-line-a": sheet_line_a, "sheet-line-b": sheet_line_b}
