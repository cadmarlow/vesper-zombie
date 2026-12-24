# Restraint: the continuous bath, whose patients were laced in for days, and the
# oak chair of the treatment room. The bath is the ward's own, seen shut.
import bmesh, math
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
import forge as f
import parts as P
import stock as S
import cloth as C
from cells import TUB_Z as Z, oval, tub
from nursery import lock
from parts import Prop, rnd
from washing import soak

NEEDS = ("nursery", "heap", "washing")
P.PALETTE.update({
    # Skin that has been in cold water for days.
    "varnish.oak": ((0.66, 0.52, 0.39), 0.6, 1.0),
    "wood.raw": ((0.98, 0.80, 0.56), 0.9, 1.2),
})

BELT = "leather.brown"
HOLE = Vector((0, 0.60, 0))


def upper(points):
    """Convex outline seen from outside: what a tight belt really follows."""
    hull = []
    for q in points:
        while len(hull) > 1 and (hull[-1] - hull[-2]).cross(q - hull[-1]) > 0:
            hull.pop()
        hull.append(q)
    return hull


def evenly(points, step):
    """The same line with a point at least every `step` metres."""
    out = [points[0]]
    for a, b in zip(points, points[1:]):
        n = max(1, round((b - a).length / step))
        out += [a.lerp(b, i / n) for i in range(1, n + 1)]
    return out


# ------------------------------------------------------------------------ bath
def patient():
    """Lies under the canvas, knees up, hands on the chest. The head has sunk:
    it must not push the cloth."""
    turns = {"Bip01 L UpperArm": Vector((0.34, -0.90, 0.14)), "Bip01 R UpperArm": Vector((-0.34, -0.92, 0.12)),
             "Bip01 L Forearm": Vector((-0.55, -0.60, 0.40)), "Bip01 R Forearm": Vector((0.60, -0.42, 0.46)),
             "Bip01 L Thigh": Vector((0.13, -0.86, 0.44)), "Bip01 R Thigh": Vector((-0.17, -0.93, 0.28)),
             "Bip01 L Calf": Vector((0.01, -0.68, -0.70)), "Bip01 R Calf": Vector((0.05, -0.84, -0.48)), "Bip01 L Foot": (20, 0, 0), "Bip01 R Foot": (26, 0, 0)}
    ob = C.corpse(turns)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    top = max(v.co.y for v in bm.verts)
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(0, top - 0.30, 0), plane_no=(0, 1, 0), clear_outer=True)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(ob.data)
    bm.free()
    chest = max(v.co.z for v in ob.data.vertices if v.co.y > top - 0.62)
    return f.place(ob, (0, 0.44 - (top - 0.30), Z + 0.050 - chest))


def canvas(solids, eyes):
    """Sheet drawn down over the rim by its eyelets."""
    ob = P.grid("burlap.canvas", 1.06, 2.08, 41, 80)
    C.tear(ob, lambda c: abs(c.x / 0.527) ** 3.2 + abs(c.y / 1.037) ** 3.2 > 1 or (c - HOLE).length < 0.106, 4)
    lift = Z + 0.075
    ob.data.transform(Matrix.Translation((0, 0, lift)))
    flat = oval(1.030, 2.050, lift, eyes, foot=0.02)
    hem = oval(0.874, 1.894, Z - 0.088, eyes, foot=0.05)
    ends = {min(ob.data.vertices, key=lambda v: (v.co - a).length).index: b for a, b in zip(flat, hem)}

    def pull(frame, co):
        t = min(1.0, frame / 26)
        t = t * t * (3 - 2 * t)
        for i, b in ends.items():
            # Outward first, so that the cloth clears the rolled rim.
            q = Vector(co[i]).lerp(b, t)
            co[i] = q + Vector((q.x, q.y, 0)).normalized() * 0.035 * math.sin(math.pi * t)
        return co
    C.simulate(ob, solids, 60, pins=dict.fromkeys(ends, 1.0), moves=pull, self_hit=False, floor=False, fabric="canvas", friction=20, quality=7, gravity=1.4, gap=0.005)
    return C.relax(ob, 1, 0.4), hem


def across(p, bvh, y, buckle, slant=0.0, width=0.050):
    """Belt over the canvas, hooked to the bath on both sides."""
    c = Vector((0, y, Z - 0.10))
    seen = []
    for i in range(75):
        a = math.radians(203 - 226 * i / 74)
        d = Vector((math.cos(a), slant * math.cos(a), math.sin(a))).normalized()
        hit = bvh.ray_cast(c + d * 0.8, -d, 0.8)
        if hit[0]:
            seen.append(Vector((hit[0].x, hit[0].z)))
    line = [Vector((q.x, y + slant * q.x, q.y)) for q in upper(seen)]
    line = [q + (q - c).normalized() * 0.0045 for q in evenly(line, 0.075)]
    t, w = 0.0024, width / 2
    flat = [(-t, -w), (t, -w), (t, w), (-t, w)]
    for s, end in ((-1, line[0]), (1, line[-1])):
        # Iron staple on the tub, the belt folded round its ring.
        p.box("iron", (0.010, 0.074, 0.044), (end.x + s * 0.002, end.y, end.z - 0.014), (0, s * 14, 0), b=0.002, segments=1)
        p.tube("steel", [(end.x + s * 0.012, end.y - 0.031, end.z + 0.004), (end.x + s * 0.022, end.y - 0.031, end.z - 0.004), (end.x + s * 0.022, end.y + 0.031, end.z - 0.004), (end.x + s * 0.012, end.y + 0.031, end.z + 0.004)], 0.0036, 6)
    p.sweep(BELT, line, flat, up=(-1, 0, 0), smooth=50)
    k = min(range(1, len(line) - 1), key=lambda i: abs(line[i].x - buckle))
    q, d = line[k], (line[k + 1] - line[k - 1]).normalized()
    slope = math.degrees(math.atan2(d.z, d.x))
    n = Vector((-d.z, 0, d.x))
    p.buckle(q + n * 0.006, (0, -slope, 90), width + 0.014, 0.040)
    # Its tail, past the buckle, never lies quite flat. It points inward.
    s = -1 if buckle > 0 else 1
    tail = [q + n * 0.0060 - d * s * 0.004, *[line[k + s * i] + n * (0.0056 + 0.0016 * i * i) for i in range(1, 4)]]
    p.sweep(BELT, tail, flat, up=tuple(n), smooth=50)
    p.box(BELT, (0.015, width + 0.008, 0.012), tuple(q + d * s * 0.050 + n * 0.004), (0, -slope, 0), b=0.002, segments=1)


def face(p, water):
    """What the neck hole shows: a face that the water has almost closed over.
    The sockets are under, the mouth has filled."""
    names = [str(n) for n in C._rig("Sports_Male_04")["names"]]
    head = names[names.index("Bip01 Head"):names.index("Bip01 L Clavicle")]
    ob = C.limb([n for n in head if not n.endswith("Eye")], {"Bip01 Head": (-3, 4, 7), "Bip01 MJaw": (6, 0, 0)}, triangles=0)
    ob.data.materials[0] = P.M("plastic.skin")
    P.grain_uv(ob)
    nose = max((v.co for v in ob.data.vertices), key=lambda q: q.z).copy()
    f.place(ob, (0.004 - nose.x, HOLE.y + 0.006 - nose.y, water + 0.034 - nose.z))
    P.keep_faces(ob, [g.index for g in ob.data.polygons if max(ob.data.vertices[i].co.z for i in g.vertices) > water - 0.003])
    P.bloody(ob, lambda v: 0.5 * max(0.0, 1 - (v.z - water) / 0.007))
    livid = P.blot((0.0, HOLE.y, water + 0.02), 0.07, 5, 0.6, 14.0)
    P.sooty(ob, lambda v: 0.30 * livid(v) + 0.35 * max(0.0, 1 - (v.z - water) / 0.012))
    p.add(ob)
    # Hair spread on the surface, above the forehead and past the temples.
    for k in range(26):
        a = math.radians(-14 + 208 * k / 25 + rnd(-5, 5))
        r0, r = 0.066 if 25 < math.degrees(a) < 155 else 0.080, rnd(0.10, 0.155)
        bend = rnd(-0.8, 0.8)
        q = lambda t, side: Vector((0.004, HOLE.y + 0.028, water + 0.0022)) + Matrix.Rotation(a + bend * t, 3, "Z") @ Vector((r0 + (r - r0) * t, 0.008 * side, 0.0006 * (k % 3)))
        lock(p, [q(0, 0), q(0.35, 0.8), q(0.7, -0.6), q(1.0, 0.3)], rnd(0.004, 0.010), (0, 0, 1), tip=0.15, steps=2)


def hydro_cover():
    """Bath of the agitated ward. Whoever is inside was never let out."""
    p = Prop("hydro-cover")
    tub(p)
    rim = [oval(0.70, 1.64, Z - 0.13, 40, foot=0.05), oval(0.835, 1.845, Z - 0.05, 40, foot=0.05), oval(0.852, 1.872, Z - 0.012, 40, foot=0.05), oval(0.836, 1.850, Z + 0.006, 40, foot=0.05),
           oval(0.780, 1.780, Z + 0.008, 40, foot=0.05), oval(0.712, 1.700, Z - 0.016, 40, foot=0.05)]
    solids = [P.loft("iron", rim, start=False, end=False), patient()]
    eyes = 30
    cover, hem = canvas(solids, eyes)
    C.scrap(solids)
    P.bloody(cover, soak((0.03, 0.42, Z), 0.17, 6, 0.40, (1.2, 1.3, 2)))
    tide = [P.blot(c, r, k + 3, 0.30, 4.5, stretch) for k, (c, r, stretch) in enumerate((((0.0, 0.52, Z), 0.30, (1, 1.2, 3)), ((-0.10, -0.12, Z), 0.30, (0.9, 1.3, 3)), ((0.12, -0.55, Z), 0.22, (1.0, 1.2, 3))))]
    P.sooty(cover, lambda v: min(0.9, 0.40 * sum(q(v) for q in tide) + 0.34 * max(0.0, 0.2 + noise.fractal(v * 4, 1.0, 2.0, 3)) + 0.4 * max(0.0, (Z - 0.03 - v.z) / 0.06)))
    p.add(C.skin(cover, 1650, 0.005, floor=False))
    bvh = BVHTree.FromPolygons([v.co for v in cover.data.vertices], [g.vertices[:] for g in cover.data.polygons])
    # Rolled hem of the neck hole.
    edge = []
    for i in range(20):
        out = Vector((math.cos(math.tau * i / 20), math.sin(math.tau * i / 20), 0))
        hit = bvh.ray_cast(HOLE + out * 0.122 + Vector((0, 0, 2)), Vector((0, 0, -1)))
        edge.append(HOLE + out * 0.111 + Vector((0, 0, hit[0].z + 0.002 if hit[0] else Z + 0.010)))
    P.sooty(p.tube("burlap.canvas", edge, 0.0085, 6, closed=True), lambda v: 0.6)
    level = Z - 0.040
    ring = lambda r, z: [HOLE + Vector((r * math.cos(a), r * math.sin(a), z)) for a in [math.tau * i / 20 for i in range(20)]]
    water = P.loft("ceramic.water", [ring(0.25, level), ring(0.10, level + 0.0004)], start=False, smooth=60)
    if water.data.polygons[0].normal.z < 0:
        water.data.flip_normals()
    P.bloody(water, lambda q: 0.92)
    p.add(water)
    face(p, level)
    # Eyelets in the hem, rope zigzagging under the rim.
    low = oval(0.792, 1.777, Z - 0.165, eyes, foot=0.05)
    rope = []
    for i, q in enumerate(hem):
        out = Vector((q.x, q.y, 0)).normalized()
        p.turn("brass", [(0.0125, 0), (0.0115, 0.004), (0.006, 0.004)], 7, q + out * -0.001, (90, 0, math.degrees(math.atan2(q.y, q.x)) + 90), 40)
        r = low[i].lerp(low[(i + 1) % eyes], 0.5)
        rope += [q + out * 0.007, r + out * 0.010]
    p.tube("burlap", rope, 0.0046, 4, closed=True)
    tight = C.tree([cover, *[ob for ob in p.parts if ob.data.materials[0].name.startswith(("painted", "ceramic"))]])
    across(p, tight, 0.27, 0.23, -0.05)
    across(p, tight, -0.16, -0.19, 0.04)
    across(p, tight, -0.60, 0.17, 0.02)
    return p.done(0.4)


# ----------------------------------------------------------------------- chair
OAK = "varnish.oak"
RAKE = 8.5                                 # the back leans, in degrees


def beam(p, size, at, rot=(0, 0, 0), long=None, b=0.006, seed=0, slot=OAK):
    ob = f.dense(P.box(slot, size, b=b, segments=1, long=long), 0.16)
    f.rough(ob, 0.0022, 7, seed + size[0] * 9)
    f.place(ob, at, rot)
    P.sooty(ob, S.damp(0.22, seed, 0.8))
    return p.add(ob)


def bolt(p, at, normal=(0, 0, 1), r=0.013):
    """Head of a carriage bolt on its washer."""
    q = Vector(normal).to_track_quat("Z", "Y").to_euler()
    p.turn("iron", [(r * 1.55, 0), (r * 1.5, 0.0022), (r, 0.0024), (r * 0.86, 0.0065), (r * 0.45, 0.0095), (0, 0.0100)], 9, at, [math.degrees(a) for a in q], 50)


def belt(p, path, width, up, slot=BELT, steps=4, stain=None):
    t, w = 0.0025, width / 2
    ob = p.sweep(slot, P.spline([Vector(q) for q in path], steps), [(-t, -w), (t, -w), (t, w), (-t, w)], up=up, smooth=50)
    if stain:
        P.bloody(ob, stain)
    return ob


def chair_restraint():
    """Made by the hospital's own carpenter: oak, bolts, harness leather."""
    p = Prop("chair-restraint")
    lean = lambda z: 0.250 + max(0.0, z - 0.42) * math.tan(math.radians(RAKE))
    seat = 0.455
    for s in (-1, 1):
        beam(p, (0.070, 0.070, 0.660), (s * 0.305, -0.265, 0.330), long=2, seed=s)
        # Back post: upright to the seat, then leaning.
        post = p.sweep(OAK, [(s * 0.255, 0.250, 0.0), (s * 0.255, 0.250, 0.20), (s * 0.255, 0.250, 0.42), (s * 0.255, lean(0.80), 0.80), (s * 0.255, lean(1.30), 1.30)], [(-0.028, -0.035), (0.028, -0.035), (0.034, -0.029), (0.034, 0.029), (0.028, 0.035), (-0.028, 0.035), (-0.034, 0.029), (-0.034, -0.029)], up=(0, 1, 0), smooth=30)
        P.sooty(post, S.damp(0.22, s, 0.8))
        # Rails and stretchers, tenoned.
        beam(p, (0.036, 0.470, 0.105), (s * 0.283, -0.005, seat - 0.075), long=1, seed=3 + s)
        beam(p, (0.034, 0.460, 0.058), (s * 0.281, -0.005, 0.125), long=1, seed=5 + s)
        # Arm: a plank wide enough for the forearm, its end rounded by hands.
        outline = [(-0.056, 0.285), (-0.056, -0.300), (-0.046, -0.338), (-0.022, -0.358), (0.022, -0.358), (0.046, -0.338), (0.056, -0.300), (0.056, 0.285)]
        arm = S.prism_z(OAK, outline, -0.020, 0.020, bottom=True)
        bev = arm.modifiers.new("b", "BEVEL")
        bev.width, bev.segments, bev.limit_method, bev.angle_limit = 0.007, 1, "ANGLE", math.radians(50)
        f.apply(arm)
        f.shade(arm, 40)
        P.grain_uv(arm, 1)
        f.rough(f.dense(arm, 0.12), 0.0022, 8, 9 + s)
        f.place(arm, (s * 0.305, 0, 0.680))
        wrist = soak((s * 0.305, -0.19, 0.70), 0.11 if s > 0 else 0.07, 4 + s, 0.95 if s > 0 else 0.6, (0.8, 1.7, 2))
        P.bloody(arm, wrist)
        p.add(arm)
        for y in (-0.265, 0.245):
            bolt(p, (s * 0.305 - (s * 0.022 if y > 0 else 0), y, 0.6995))
        bolt(p, (s * 0.3405, -0.265, seat - 0.075), (s, 0, 0))
        bolt(p, (s * 0.2895, 0.250, seat - 0.075), (s, 0, 0))
        bolt(p, (s * 0.3405, -0.265, 0.125), (s, 0, 0), 0.010)
        # Nails dug into the varnish, down to the pale wood.
        pick = [(k, rnd(0.028, 0.075), rnd(-0.4, 0.4)) for k in range(5)]
        p.add(S.marks("wood.raw", [((s * 0.305 - 0.026 + 0.013 * k + 0.002 * d, -0.318 + 0.012 * d + long / 2, 0.7012), (0.0011 + 0.0005 * (k % 2), 0, 0), (0.0025 * d, long / 2, 0)) for k, long, d in pick if (k + s) % 4]))
        # Feet bolted to the floor.
        for y, x in ((-0.265, 0.305), (0.250, 0.255)):
            p.box("iron", (0.004, 0.052, 0.085), (s * (x + 0.0375), y, 0.0425), b=0.001, segments=1)
            p.box("iron", (0.062, 0.052, 0.005), (s * (x + 0.066), y, 0.0025), b=0.001, segments=1)
            p.screws("iron", [(s * (x + 0.074), y, 0.005)], (0, 0, 1), 0.010)
            p.screws("iron", [(s * (x + 0.0395), y, 0.062)], (s, 0, 0), 0.009)
    # Front and back rails, cross stretcher.
    beam(p, (0.545, 0.036, 0.105), (0, -0.268, seat - 0.075), long=0, seed=8)
    beam(p, (0.445, 0.034, 0.105), (0, 0.250, seat - 0.075), long=0, seed=9)
    beam(p, (0.530, 0.034, 0.058), (0, 0.0, 0.125), long=0, seed=10)
    # Seat: four boards, one of them split.
    wet = soak((0.05, -0.12, seat), 0.21, 12, 0.72, (1.2, 0.9, 2))
    y = -0.312
    for k, d in enumerate((0.128, 0.136, 0.124, 0.140)):
        long = 0.534 if k == 0 else 0.640
        if k == 3:
            long = 0.436
        y += d / 2
        board = beam(p, (long, d - 0.005, 0.034), (rnd(-1, 1) * 0.002, y, seat - 0.006 + rnd(-1, 1) * 0.0015), (rnd(-0.4, 0.4), 0, 0), long=0, b=0.005, seed=20 + k)
        P.bloody(board, wet)
        for s in (-1, 1):
            p.screws("iron", [(s * (long / 2 - 0.030 if k != 3 else 0.19), y + 0.03 * (-1) ** k, seat + 0.0115)], (0, 0, 1), 0.007)
        y += d / 2
    p.add(S.marks("paper.dark", [((0.17 + 0.030 * i, -0.112 + 0.005 * math.sin(i * 1.9), seat + 0.0125), (0.0155, 0.0024 * math.cos(i * 1.9), 0), (0, 0.0016 - 0.0002 * i, 0)) for i in range(5)]))
    # Back: slats behind, one wide board in front of them, up to the head.
    with p.move((0, lean(seat) - 0.004, seat), (-RAKE, 0, 0)):
        for z, h in ((0.155, 0.118), (0.440, 0.118), (0.725, 0.105)):
            beam(p, (0.452, 0.030, h), (0, 0.006, z), long=0, seed=z * 30)
        outline = [(-0.118, 0.030), (0.118, 0.030), (0.118, 0.905), (0.104, 0.960), (0.066, 0.992), (0.0, 1.003), (-0.066, 0.992), (-0.104, 0.960), (-0.118, 0.905)]
        board = f.rough(f.dense(P.plate(OAK, outline, 0.030, (0, -0.024, 0), b=0.005), 0.15), 0.0022, 7, 40)
        sweat = P.blot((0, -0.04, 0.72), 0.17, 8, 0.8, 5.0, (0.9, 2, 1.7))
        P.sooty(board, lambda v: 0.55 * sweat(v))
        P.bloody(board, soak((0.03, -0.04, 0.84), 0.085, 6, 0.8, (0.8, 2, 1.9)))
        p.add(board)
        for z in (0.155, 0.440, 0.725):
            for s in (-1, 1):
                bolt(p, (s * 0.082, -0.0392, z + 0.012 * s), (0, -1, 0), 0.011)
        # Head rest: horsehair under leather, nailed on; it has burst.
        with p.move((0, -0.039, 0.885), (90, 0, 0)):
            S.cushion(p, BELT, 0.196, 0.150, 0.040, seed=4, corner=0.030, crown=0.010, hollow=0.010, wound=(0.055, 0.030, 0.022))
        # Forehead band, still buckled around nobody.
        z = 0.900
        ring = [Vector((0.116 * math.cos(a), -0.125 + 0.104 * math.sin(a), z - 0.024 * (1 - math.sin(a)))) for a in [math.radians(q) for q in range(62, -243, -19)]]
        ring = [Vector((0.112, -0.018, z)), *ring, Vector((-0.112, -0.018, z))]
        belt(p, ring, 0.040, (0, 1, 0), steps=2, stain=soak((0.0, -0.22, z - 0.04), 0.07, 5, 0.9, (1.4, 1, 1)))
        for s in (-1, 1):
            p.box("iron", (0.006, 0.040, 0.060), (s * 0.1215, -0.024, z), b=0.001, segments=1)
            p.screws("iron", [(s * 0.1250, -0.024, z + dz) for dz in (-0.018, 0.018)], (s, 0, 0), 0.006)
        p.buckle((0.099, -0.180, z - 0.036), (90, 0, 40), 0.052, 0.036)
        # Chin strap, undone on one side.
        belt(p, [(-0.119, -0.034, 0.775), (-0.128, -0.055, 0.755), (-0.110, -0.075, 0.690), (-0.085, -0.066, 0.600), (-0.078, -0.052, 0.520)], 0.030, (0, -1, 0))
        p.buckle((-0.077, -0.053, 0.512), (90, 0, 0), 0.040, 0.030)
        # Chest strap: one half across the seat, the other behind the post.
        belt(p, [(-0.226, 0.030, 0.445), (-0.246, -0.020, 0.450), (-0.205, -0.050, 0.430), (-0.120, -0.052, 0.330), (-0.060, -0.055, 0.180), (-0.035, -0.075, 0.060), (-0.010, -0.140, 0.022), (0.050, -0.230, 0.030)], 0.058, (0, -1, 0))
        p.buckle((0.060, -0.243, 0.0325), (8, 0, 34), 0.074, 0.050)
    y = lean(0.90)
    belt(p, [(0.215, y - 0.050, 0.90), (0.262, y - 0.054, 0.895), (0.303, y - 0.020, 0.885), (0.306, y + 0.015, 0.80), (0.312, y - 0.010, 0.62), (0.330, y - 0.030, 0.40), (0.325, y - 0.020, 0.24)], 0.058, (0, -1, 0))
    # Wrists: the left cuff is still shut, the right one was opened.
    for s, shut in ((-1, True), (1, False)):
        x, y, z = s * 0.305, -0.185, 0.700
        # Under the plank and up its sides.
        belt(p, [(x + s * 0.061, y, z + 0.004), (x + s * 0.0615, y, z - 0.030), (x + s * 0.050, y, z - 0.0465), (x - s * 0.050, y, z - 0.0465), (x - s * 0.0615, y, z - 0.030), (x - s * 0.061, y, z + 0.004)], 0.044, (s, 0, 0), steps=1)
        stain = soak((x, y, z + 0.03), 0.09, 7, 0.9)
        if shut:
            belt(p, [(x + 0.061, y, z), (x + 0.058, y, z + 0.032), (x + 0.030, y, z + 0.056), (x - 0.012, y + 0.002, z + 0.060), (x - 0.047, y + 0.002, z + 0.038), (x - 0.061, y, z)], 0.044, (1, 0, 0), steps=3, stain=stain)
            p.buckle((x + 0.022, y, z + 0.0635), (0, 18, 90), 0.058, 0.036)
            belt(p, [(x + 0.020, y, z + 0.0645), (x - 0.016, y + 0.001, z + 0.0670), (x - 0.050, y + 0.006, z + 0.0560), (x - 0.074, y + 0.012, z + 0.0600)], 0.034, (0, 0, 1), steps=2)
        else:
            belt(p, [(x + 0.061, y, z), (x + 0.068, y, z + 0.030), (x + 0.090, y - 0.004, z + 0.034), (x + 0.104, y - 0.010, z - 0.010), (x + 0.106, y - 0.014, z - 0.105)], 0.044, (1, 0, 0), stain=stain)
            p.buckle((x + 0.1065, y - 0.0145, z - 0.112), (90, 0, 90), 0.058, 0.036)
            belt(p, [(x - 0.061, y, z), (x - 0.066, y, z + 0.034), (x - 0.036, y + 0.004, z + 0.050), (x + 0.010, y + 0.016, z + 0.028), (x + 0.048, y + 0.032, z + 0.0055)], 0.034, (-1, 0, 0), stain=stain)
        # Elbow strap, drawn flat round the plank.
        y = 0.075
        ring = [(x + a, y, z + b) for a, b in ((0.050, 0.0035), (0.0615, -0.008), (0.0615, -0.034), (0.050, -0.0465), (-0.050, -0.0465), (-0.0615, -0.034), (-0.0615, -0.008), (-0.050, 0.0035))]
        t = 0.0022
        p.sweep(BELT, ring, [(-t, -0.020), (t, -0.020), (t, 0.020), (-t, 0.020)], closed=True, up=(0, 0, 1), smooth=50)
        p.buckle((x + 0.010, y, z + 0.0080), (0, 0, 90), 0.052, 0.034)
    # Ankles: a board with two notches, a cuff over each.
    notch = lambda x: [(x + 0.050 * math.cos(a), 0.205 - 0.062 * math.sin(a)) for a in [math.radians(q) for q in (180, 150, 120, 90, 60, 30, 0)]]
    outline = [(-0.268, 0.085), (0.268, 0.085), (0.268, 0.205), *notch(0.125)[::-1], *notch(-0.125)[::-1], (-0.268, 0.205)]
    stocks = P.plate(OAK, outline, 0.042, (0, -0.262, 0), b=0.004, long=0)
    P.bloody(stocks, soak((0.125, -0.28, 0.15), 0.075, 3, 0.9))
    P.sooty(stocks, S.damp(0.22, 5, 0.9))
    p.add(stocks)
    belt(p, [(-0.190, -0.2865, 0.178), (-0.180, -0.292, 0.192), (-0.160, -0.330, 0.204), (-0.125, -0.350, 0.206), (-0.090, -0.330, 0.204), (-0.070, -0.292, 0.192), (-0.060, -0.2865, 0.178)], 0.040, (0, -1, 0), steps=3)
    p.buckle((-0.125, -0.3545, 0.206), (90, 0, 0), 0.036, 0.052)
    belt(p, [(0.190, -0.2865, 0.176), (0.194, -0.294, 0.150), (0.196, -0.300, 0.080), (0.205, -0.322, 0.018), (0.225, -0.375, 0.0045), (0.275, -0.440, 0.0045)], 0.040, (0, -1, 0))
    p.screws("iron", [(x, -0.2895, 0.170) for x in (-0.196, -0.054, 0.186)], (0, -1, 0), 0.007)
    return p.done(0.4)


PROPS = {"hydro-cover": hydro_cover, "chair-restraint": chair_restraint}
