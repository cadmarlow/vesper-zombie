# Isolation cells and the hydrotherapy room.
import bmesh, math
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
from beds import mattress
from parts import Prop, rnd

TUB_Z = 0.68   # height of the rim


def oval(w, h, z, n=28, square=3.2, foot=0.0, y=0.0):
    """Superellipse seen from above; `foot`: the far end (-y) is narrower."""
    out = []
    for i in range(n):
        a = math.tau * i / n
        c, s = math.cos(a), math.sin(a)
        k = (abs(c) ** square + abs(s) ** square) ** (-1 / square)
        v = s * k
        out.append(Vector((c * k * w / 2 * (1 - foot * max(0, -v)), v * h / 2 + y, z)))
    return out


def tub(p):
    """Cast-iron bath on four feet, head at +y, enamel eaten along the rim."""
    z = TUB_Z
    skin = [oval(0.40, 1.06, 0.170, foot=0.10, y=-0.10), oval(0.52, 1.24, 0.185, foot=0.12, y=-0.07), oval(0.64, 1.46, 0.27, foot=0.10, y=-0.03),
            oval(0.71, 1.64, 0.44, foot=0.07, y=0.0), oval(0.745, 1.73, 0.60, foot=0.05), oval(0.752, 1.745, z - 0.034, foot=0.05)]
    ob = p.loft("painted.cream", skin, end=False, smooth=60)
    f.rough(ob, 0.003, 5, 1)
    # Rolled rim, then the enamel inside.
    lip = [oval(0.752, 1.745, z - 0.034, foot=0.05), oval(0.835, 1.845, z - 0.030, foot=0.05), oval(0.850, 1.870, z - 0.012, foot=0.05), oval(0.836, 1.850, z + 0.004, foot=0.05),
           oval(0.780, 1.780, z + 0.006, foot=0.05), oval(0.715, 1.700, z - 0.012, foot=0.05), oval(0.690, 1.660, z - 0.07, foot=0.06)]
    inside = [oval(0.655, 1.58, 0.44, foot=0.08), oval(0.56, 1.36, 0.27, foot=0.10, y=-0.04), oval(0.40, 1.10, 0.215, foot=0.12, y=-0.09)]
    ob = p.loft("ceramic", lip + inside, start=False, smooth=60)
    for v in ((-0.42, 0.35), (0.425, -0.2), (0.2, -0.92), (-0.1, 0.93)):
        P.dent(ob, (*v, z), 0.075, (-v[0] * 0.02, -v[1] * 0.008, -0.010))
    # Rust running down from the overflow and the lip.
    P.sooty(ob, lambda q: 0.8 * max(0, 0.35 + noise.noise(Vector((q.x * 9, q.y * 7, q.z * 1.2)))) * (0.4 + 0.6 * (q.z < z - 0.05)))
    for sx in (-1, 1):
        for y in (-0.52, 0.50):
            with p.move((sx * 0.235, y, 0), (0, 0, 0 if sx > 0 else 180)):
                p.sweep("iron", P.spline([(-0.04, 0, 0.215), (0.045, 0, 0.225), (0.080, 0, 0.165), (0.052, 0, 0.095), (0.070, 0, 0.035), (0.105, 0, 0.018)], 3), P.rrect(0.028, 0.060, 0.008, 1), up=(0, 0, 1), smooth=50,
                        scales=[1.0, 1.05, 1.1, 1.1, 1.05, 1.0, 0.95, 0.9, 0.85, 0.8, 0.8, 0.85, 0.95, 1.0, 1.1, 1.15])
                p.rod("iron", 0.034, 0.016, (0.090, 0, 0), sides=10)
    taps(p)


def taps(p):
    """Mixer on two risers at the foot of the bath, waste pipe under it."""
    y, z = -0.965, TUB_Z
    for s in (-1, 1):
        x = s * 0.085
        p.tube("brass", [(x, y, 0), (x, y, z + 0.085)], 0.011, 8)
        p.turn("brass", [(0, 0), (0.030, 0), (0.030, 0.005), (0.013, 0.012), (0.011, 0.02)], 10, (x, y, 0), smooth=40)
        p.turn("brass", [(0.013, -0.02), (0.019, -0.01), (0.019, 0.02), (0.012, 0.035), (0.006, 0.055), (0, 0.055)], 10, (x, y, z + 0.09), smooth=40)
        with p.move((x, y, z + 0.150), (0, 0, 20 + 40 * s)):
            for a in (0, 90):
                p.tube("brass", [(-0.030 * math.cos(math.radians(a)), -0.030 * math.sin(math.radians(a)), 0), (0.030 * math.cos(math.radians(a)), 0.030 * math.sin(math.radians(a)), 0)], 0.0062, 6, ends=True)
            p.turn("ceramic", [(0.010, 0), (0.010, 0.006), (0, 0.008)], 8, smooth=40)
    p.tube("brass", [(-0.085, y, z + 0.09), (0.085, y, z + 0.09)], 0.012, 8)
    p.tube("brass", [(0, y, z + 0.09), (0, y + 0.06, z + 0.13), (0, y + 0.155, z + 0.125), (0, y + 0.170, z + 0.075)], 0.012, 8, bend=0.04, steps=3)
    p.tube("iron", [(0.0, -0.52, 0.20), (0.0, -0.52, 0.085), (0.0, -0.86, 0.070), (0.0, -0.86, 0.0)], 0.024, 8, bend=0.05, steps=3)
    p.turn("iron", [(0.030, 0), (0.034, 0.008), (0.034, 0.030), (0.030, 0.038)], 10, (0, -0.52, 0.12), smooth=40)


def bathtub_a():
    """Wet-pack bath: the patient was laced in, only the head came out."""
    p = Prop("bathtub-a")
    tub(p)
    z = TUB_Z
    # Canvas pulled tight over the rim. Rings from the neck hole outward.
    n = 40
    hole = [Vector((0.105 * math.cos(math.tau * i / n), 0.60 + 0.115 * math.sin(math.tau * i / n), 0)) for i in range(n)]
    rims = [(0.856, 1.878, 0.012), (0.872, 1.894, -0.012), (0.868, 1.888, -0.050), (0.860, 1.878, -0.092)]
    rings = []
    edge = oval(0.846, 1.866, 0, n, foot=0.05)
    for k in range(9):
        t = (k / 8) ** 0.8
        ring = []
        for a, b in zip(hole, edge):
            q = a.lerp(b, t)
            # Nothing sinks where the canvas lies on the rim.
            inner = (abs(q.x / 0.385) ** 3.2 + abs(q.y / 0.885) ** 3.2) ** (1 / 3.2)
            free = min(1.0, max(0.0, (0.985 - inner) / 0.16))
            sag = -0.075 * math.sin(math.pi * min(1, t * 1.02)) ** 1.3 * (1 - 0.35 * abs(q.x) / 0.42) * free * free * (3 - 2 * free)
            # Knees and hands pushed from below, long ago.
            push = 0.060 * math.exp(-((q.x + 0.12) ** 2 + (q.y + 0.20) ** 2) / 0.011) + 0.048 * math.exp(-((q.x - 0.13) ** 2 + (q.y + 0.13) ** 2) / 0.010)
            fan = 0.006 * math.sin(math.atan2(q.y - 0.6, q.x) * 13 + 1) * t * (1 - t) * 4
            collar = 0.028 * (1 - t) ** 6
            ring.append(Vector((q.x, q.y, z + 0.012 + sag + push + fan + collar)))
        rings.append(ring)
    for w, h, dz in rims:
        rings.append([q + Vector((0, 0, z + dz + (0.010 * math.sin(i * math.tau / 5) if dz < -0.04 else 0))) for i, q in enumerate(oval(w, h, 0, n, foot=0.05))])
    ob = P.loft("burlap.canvas", rings, start=False, end=False, smooth=180)
    ob.data.flip_normals()
    P.grain_uv(ob, 1)
    stain = P.blot((0.02, 0.45, z), 0.12, 6, 1.2, 6.0, (1.0, 1.9, 2))
    P.bloody(ob, lambda q: 0.55 * stain(q))
    P.sooty(ob, lambda q: 0.55 * max(0, 0.5 - abs(q.y + 0.25) * 0.4 + noise.fractal(q * 4, 1.0, 2.0, 3)))
    f.rough(ob, 0.004, 7, 2)
    p.add(C.skin(ob, 1150, 0.005, floor=False))
    # Stiff collar around the neck, its two halves tied.
    p.tube("leather.brown", [q + Vector((0, 0, z + 0.044)) for q in hole[::2]], 0.012, 6, closed=True)
    p.tube("burlap", P.spline([(0.0, 0.715, z + 0.05), (0.02, 0.75, z + 0.035), (0.05, 0.80, z + 0.0), (0.03, 0.86, z + 0.01)], 3), 0.004, 4)
    p.tube("burlap", P.spline([(-0.01, 0.715, z + 0.05), (-0.03, 0.76, z + 0.03), (-0.035, 0.83, z - 0.002)], 3), 0.004, 4)
    # Lacing: eyelets in the hem, rope zigzagging under the rim.
    hem = oval(0.872, 1.892, z - 0.070, 26, foot=0.05)
    low = oval(0.790, 1.775, z - 0.150, 26, foot=0.05)
    rope = []
    for i in range(26):
        q, r = hem[i], low[i].lerp(low[(i + 1) % 26], 0.5)
        out = Vector((q.x, q.y, 0)).normalized()
        p.turn("brass", [(0.013, 0), (0.012, 0.004), (0.006, 0.004)], 7, q + out * -0.004, (90, 0, math.degrees(math.atan2(q.y, q.x)) + 90), 40)
        rope += [q + out * 0.004, r + out * 0.006]
    p.tube("burlap", rope, 0.0045, 4, closed=True)
    return p.done(0.4)


def knee(hip, joint, ankle):
    """Bare leg folded in the water, flesh made of balls melted together."""
    front = (joint - (hip + ankle) / 2).normalized()
    lumps = []

    def flesh(a, b, ra, rb, lift=(0.0, 0.0), n=9):
        for t in (i / n for i in range(n + 1)):
            lumps.append(P.ball("plastic.skin", ra + (rb - ra) * t, tuple(a.lerp(b, t) + front * (lift[0] + (lift[1] - lift[0]) * t)), sides=16))
    flesh(joint, hip, 0.050, 0.086)
    flesh(joint, ankle, 0.047, 0.036)
    # Muscle above the kneecap, calf behind, edge of the shin.
    flesh(joint.lerp(hip, 0.16), joint.lerp(hip, 0.55), 0.044, 0.064, (0.012, 0.016), 5)
    flesh(joint.lerp(ankle, 0.14), joint.lerp(ankle, 0.60), 0.044, 0.048, (-0.012, -0.016), 5)
    flesh(joint.lerp(ankle, 0.10), joint.lerp(ankle, 0.95), 0.021, 0.016, (0.032, 0.022), 10)
    flesh(joint, joint.lerp(ankle, 0.07), 0.033, 0.026, (0.029, 0.030), 2)
    ob = f.join(lumps, "leg")
    f.remesh(ob, 0.007, 6)
    f.shade(ob, 180)
    return C.thin(P.grain_uv(ob), 620)


def bathtub_b():
    """Same bath, open: black water up to the rim, an arm left outside."""
    p = Prop("bathtub-b")
    tub(p)
    z = TUB_Z - 0.080
    water = P.loft("ceramic.water", [oval(0.70, 1.675, z, 28, foot=0.06), oval(0.35, 0.9, z + 0.0005, 28, foot=0.06)], start=False, smooth=60)
    if water.data.polygons[0].normal.z < 0:
        water.data.flip_normals()
    # More blood than water: the mask also keeps the dust off the surface.
    P.bloody(water, lambda q: 0.92)
    p.add(water)
    # Everything with a corner above the water stays, or the edge would show.
    afloat = lambda ob, more=lambda c: False: [g.index for g in ob.data.polygons if max(ob.data.vertices[i].co.z for i in g.vertices) > z - 0.004 or more(g.center)]
    # Arm lying across the rim, the elbow outside.
    over = Vector((0.80, -0.12, 0.58))
    turns = {"Bip01 L UpperArm": over, "Bip01 L Forearm": Vector((0.16, -0.16, -0.97)), "Bip01 L Hand": Vector((-0.10, -0.06, -1.0))}
    arm = C.limb(["Bip01 L UpperArm", "Bip01 L Forearm", "Bip01 L Hand", "Bip01 L Finger"], turns, triangles=0, voxel=0.0045)
    f.place(arm, (0.530 - max(v.co.x for v in arm.data.vertices), 0.30 - sum(v.co.y for v in arm.data.vertices) / len(arm.data.vertices), 0))
    f.place(arm, (0, 0, TUB_Z + 0.001 - min(v.co.z for v in arm.data.vertices if 0.33 < v.co.x < 0.39)))
    # The skin was cut at the armpit: a shoulder takes it under water, in line
    # with a full section of the arm.
    over.normalize()
    inside = [v.co for v in arm.data.vertices if v.co.x < 0.36]
    cut = min(q.dot(over) for q in inside)
    ring = [q for q in inside if 0.055 < q.dot(over) - cut < 0.080]
    middle = sum(ring, Vector()) / len(ring)
    thick = sum(((q - middle) - over * (q - middle).dot(over)).length for q in ring) / len(ring)
    bm = bmesh.new()
    bm.from_mesh(arm.data)
    part = [g for g in bm.faces if max(v.co.x for v in g.verts) < 0.36]
    part += list({e for g in part for e in g.edges}) + list({v for g in part for v in g.verts})
    bmesh.ops.bisect_plane(bm, geom=part, plane_co=middle, plane_no=over, clear_inner=True)
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
    bm.to_mesh(arm.data)
    bm.free()
    shoulder = [P.ball("plastic.skin", thick + 0.0022 * i, tuple(middle - over * 0.024 * i - Vector((0, 0, 0.0016 * i * i))), sides=16) for i in range(8)]
    arm = f.join([arm, *shoulder], "arm")
    f.remesh(arm, 0.0055, 5)
    f.shade(arm, 180)
    C.thin(P.grain_uv(arm), 950)
    p.add(P.keep_faces(arm, afloat(arm, lambda c: c.x > 0.36)))
    # Knees of the body lying at the bottom.
    for hip, joint, ankle in (((0.09, 0.24, -0.24), (0.105, -0.19, 0.072), (0.06, -0.47, -0.27)), ((-0.08, 0.25, -0.26), (-0.150, -0.13, 0.030), (-0.05, -0.43, -0.27))):
        leg = knee(*(Vector(q) + Vector((0, 0, z)) for q in (hip, joint, ankle)))
        p.add(P.keep_faces(leg, afloat(leg)))
    return p.done(0.4)


def cuff(p, at, yaw, side):
    """Restraint cuff on its short strap, hanging from a ring of the bunk."""
    x, y, z = at
    p.tube("steel", [(x + side * 0.008, y + 0.026 * math.cos(a), z - 0.022 + 0.026 * math.sin(a)) for a in [math.tau * i / 10 for i in range(10)]], 0.0042, 5, closed=True)
    low = z - 0.17
    p.strap("leather.brown", P.spline([(x + side * 0.004, y, z - 0.050), (x + side * 0.012, y, z - 0.036), (x + side * 0.020, y, z - 0.055), (x + side * 0.020, y + 0.006, low)], 2), 0.030, 0.004, up=(side, 0, 0))
    # Loop of leather, squashed by its own weight, seen on its width.
    with p.move((x + side * 0.022, y + 0.006, low - 0.045), (90, 0, yaw)):
        p.sweep("leather.brown", [(0.019 * math.cos(a), 0.050 * math.sin(a), 0) for a in [math.tau * i / 14 for i in range(14)]], [(0.0, -0.027), (0.005, -0.026), (0.005, 0.026), (0.0, 0.027)], closed=True, up=(1, 0, 0), smooth=60)
        p.box("steel", (0.006, 0.030, 0.036), (side * 0.024, -0.012, 0), b=0.001, segments=1)


def cell_bunk():
    """Poured concrete bunk with an iron deck. Same on its two long sides: the
    map puts either against the wall."""
    p = Prop("cell-bunk")
    w, l, h = 0.78, 1.93, 0.345
    base = P.box("concrete.grey", (w - 0.06, l - 0.05, h), (0, 0, h / 2), b=0.016, segments=2, cell=0.105, long=1)
    # Two corners kicked off over the years, the edges chewed.
    f.rough(base, 0.006, 7, 3)

    def chewed(v):
        for cx, cy, cz, r in ((-0.36, -0.94, h, 0.16), (0.37, 0.55, h, 0.11), (0.36, -0.95, 0.0, 0.10)):
            d = Vector((v.x - cx, v.y - cy, v.z - cz))
            if d.length < r:
                inward = Vector((-cx, -cy * 0.4, (h / 2 - cz) * 1.4)).normalized()
                v = v + inward * (r - d.length) * (0.75 + 0.7 * noise.noise(v * 24))
        return v
    P.warp(base, chewed)
    p.add(P.sooty(base, lambda v: 0.55 * max(0, 1 - v.z / 0.16) + 0.45 * max(0, noise.noise(Vector((v.x * 4, v.y * 4, v.z * 2))))))
    for q in (((-0.330, -0.80, h - 0.055), (-0.352, -0.905, h - 0.060)), ((-0.300, -0.905, h - 0.105), (-0.325, -0.965, h - 0.112))):
        p.tube("rust", q, 0.006, 6, ends=True)
    # Days scratched in the flanks.
    for s in (-1, 1):
        for i in range(17):
            y = 0.58 - 0.026 * i - 0.022 * (i // 5)
            if i % 5 == 4:
                p.box("plastic.black", (0.0014, 0.118, 0.0035), (s * (w / 2 - 0.0305), y + 0.058, 0.205), (24, 0, 0), b=0)
            else:
                p.box("plastic.black", (0.0014, 0.0032, 0.068 + rnd(-0.010, 0.012)), (s * (w / 2 - 0.0305), y, 0.205 + rnd(-0.006, 0.006)), (rnd(-7, 7), 0, 0), b=0)
    # Angle-iron frame bolted in, sheet deck, rings for the straps.
    for s in (-1, 1):
        p.sweep("painted.green", [(s * w / 2, -l / 2, h + 0.018), (s * w / 2, 0, h + 0.018), (s * w / 2, l / 2, h + 0.018)], [(-0.045, -0.002), (0.002, -0.002), (0.002, 0.045), (-0.002, 0.045), (-0.002, 0.002), (-0.045, 0.002)] if s < 0 else [(-0.045, -0.002), (-0.045, 0.002), (-0.002, 0.002), (-0.002, 0.045), (0.002, 0.045), (0.002, -0.002)][::-1], smooth=30)
        p.sweep("painted.green", [(-w / 2, s * l / 2, h + 0.018), (0, s * l / 2, h + 0.018), (w / 2, s * l / 2, h + 0.018)], P.rrect(0.046, 0.005, 0.001, 1), smooth=30)
        for y in (-0.72, 0.52):
            p.box("iron", (0.010, 0.070, 0.045), (s * (w / 2 + 0.005), y, h - 0.012), b=0.002, segments=1)
            p.screws("steel", [(s * (w / 2 + 0.010), y + d, h - 0.012) for d in (-0.024, 0.024)], (s, 0, 0), 0.0075)
        cuff(p, (s * (w / 2 + 0.010), (-0.72, 0.52)[s > 0], h - 0.012), 20 * s, s)
        y = (0.52, -0.72)[s > 0]
        p.tube("steel", [(s * (w / 2 + 0.018), y + 0.026 * math.cos(a), h - 0.034 + 0.026 * math.sin(a)) for a in [math.tau * i / 10 for i in range(10)]], 0.0042, 5, closed=True)
    p.box("metal", (w - 0.012, l - 0.012, 0.004), (0, 0, h + 0.017), b=0, cell=0.30, long=1)
    # Mattress, gutted in the middle, slid askew.
    m = mattress(0.70, 1.80, 0.105, 0.024, 9, 0.042)
    gash = lambda c: abs(c.x - 0.04 - 0.10 * math.sin((c.y - 0.05) * 5)) < 0.062 * math.sqrt(max(0, 1 - ((c.y - 0.06) / 0.34) ** 2)) + 0.012 * noise.noise(c * 30) and c.z > 0.055
    C.tear(m, gash, rounds=3, crumbs=8)
    P.bloody(m, P.blot((-0.14, -0.30, 0.1), 0.10, 3, 0.9, 6.0, (1, 1.5, 2)))
    P.sooty(m, lambda v: 0.55 * max(0, 0.45 + noise.fractal(v * 2.6 + Vector((0, 0, 7)), 1.0, 2.0, 3)))
    f.place(m, (0.012, -0.030, h + 0.019), (0, 0, 2.2))
    p.add(C.thin(m, 900))
    # Flock swelling out of the gash.
    w, l, high, floor = 0.150, 0.63, 0.066, h + 0.019 + 0.055

    def wad(u, v):
        k = max(0.0, 1 - (2 * u / w) ** 2) ** 0.6 * max(0.0, 1 - (2 * v / l) ** 2) ** 0.35
        q = Vector((u * 21, v * 16, 0.3))
        swell = 1 + 0.55 * noise.noise(q) + 0.34 * noise.noise(q * 2.3) + 0.2 * noise.noise(q * 5.1)
        pull = noise.noise_vector(q * 1.4) * 0.018 + noise.noise_vector(q * 4) * 0.005
        return (0.03 + 0.10 * math.sin(v * 5 + 0.05) + u + pull.x, 0.030 + v + pull.y, floor + high * k * swell)
    flock = P.grid("linen", w, l, round(w / 0.008), round(l / 0.010), wad)
    f.shade(P.outward(flock, (0, 0, 1)), 180)
    p.add(P.sooty(C.thin(flock, 260), lambda c: 0.30 + 0.9 * max(0, noise.noise(c * 11))))
    return p.done(0.45)


def toilet():
    """Cell closet: no seat, no cistern, the rim smashed. Back toward +y, 0.32
    from the origin; the flush pipe stands against that wall."""
    p = Prop("toilet")
    c = "ceramic.white"
    # Break line of the rim, (degrees, height); columns are closer along it.
    crack = [(186, 0.420), (193, 0.379), (201, 0.388), (211, 0.312), (218, 0.322), (227, 0.258), (234, 0.281), (243, 0.268), (251, 0.342), (257, 0.334), (265, 0.420)]
    turns = sorted({a for a in range(0, 360, 12) if not 186 < a < 265} | {a for a, _ in crack} | {197, 206, 214, 222, 231, 239, 247, 254, 261})

    def point(w, l, z, y, a):
        """Egg seen from above, blunt end at the back."""
        x, v = math.cos(math.radians(a)), math.sin(math.radians(a))
        return Vector((x * w / 2 * (1 - 0.14 * max(0, -v)), y + v * l / 2, z))
    outer = [(0.255, 0.40, 0.0, 0.055), (0.250, 0.395, 0.030, 0.055), (0.215, 0.345, 0.055, 0.060), (0.200, 0.320, 0.150, 0.060), (0.230, 0.360, 0.225, 0.030), (0.310, 0.440, 0.300, -0.010),
             (0.352, 0.490, 0.355, -0.035), (0.366, 0.505, 0.385, -0.042), (0.372, 0.512, 0.400, -0.044), (0.362, 0.502, 0.412, -0.044)]
    inner = [(0.268, 0.400, 0.412, -0.048), (0.256, 0.386, 0.402, -0.048), (0.270, 0.404, 0.375, -0.048), (0.262, 0.390, 0.320, -0.046), (0.196, 0.286, 0.235, -0.012), (0.110, 0.150, 0.170, 0.030)]
    n = len(outer)

    def height(a):
        for (a0, z0), (a1, z1) in zip(crack, crack[1:]):
            if a0 <= a <= a1:
                return z0 + (z1 - z0) * (a - a0) / (a1 - a0)
        return 1.0

    def profile(a, above):
        """Column of the wall at angle a, cut at the break line: what stayed on
        the foot, or the piece that fell."""
        q, z = [point(*r, a) for r in outer + inner], height(a)
        if z >= 0.412:
            return [q[n - 1]] * len(q) if above else q
        i = next(k for k in range(n) if q[k].z > z)
        j = next(k for k in range(n, len(q)) if q[k].z <= z)
        out = q[i - 1].lerp(q[i], (z - q[i - 1].z) / (q[i].z - q[i - 1].z))
        back = q[j - 1].lerp(q[j], (z - q[j - 1].z) / (q[j].z - q[j - 1].z))
        if above:
            return [out] * i + q[i:j] + [back] * (len(q) - j)
        return q[:i] + [out] * (n - i) + [back] * (j - n) + q[j:]

    def wall(columns, above, broken, ring):
        """Glazed faces, or the raw ones along the break."""
        bm = bmesh.new()
        pairs = list(zip(columns, columns[1:] + columns[:1])) if ring else list(zip(columns, columns[1:]))
        for a, b in pairs:
            A, B = profile(a, above), profile(b, above)
            raw = min(height(a), height(b)) < 0.412
            quads = [(A[k], B[k], B[k + 1], A[k + 1], raw and not above and k == n - 1) for k in range(len(A) - 1)]
            if above:
                quads.append((A[-1], B[-1], B[0], A[0], True))
            for *corners, is_raw in quads:
                loop = [q for k, q in enumerate(corners) if (q - corners[k - 1]).length > 1e-5]
                if is_raw == broken and len(loop) > 2:
                    bm.faces.new([bm.verts.new(q) for q in loop])
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
        return P.grain_uv(f.from_bm(bm, "wall", P.M("plaster" if broken else c), 42))
    middle = lambda q: Vector((q.x, q.y + 0.04, 0)) * (1 if q.z < 0.17 or math.hypot(q.x, q.y + 0.04) > 0.145 else -1)
    stain = P.blot((0.12, -0.10, 0.39), 0.065, 4, 0.9, 11.0, (1, 1.4, 2))
    bowl = wall(turns, False, False, True)
    P.outward(P.bloody(bowl, stain), middle)
    P.sooty(bowl, lambda v: (1.0 if 0.16 < v.z < 0.34 and math.hypot(v.x, v.y + 0.04) < 0.135 else 0.0) * (0.75 + 0.4 * noise.noise(v * 18)) + 0.5 * max(0, 1 - v.z / 0.07) + 0.30 * max(0, noise.noise(v * 7)))
    p.add(bowl)
    p.add(P.outward(wall(turns, False, True, True), (0, 0, 1)))
    # What is left at the bottom.
    pond = P.loft("ceramic.water", [[point(w, l, z, -0.020, a) for a in range(0, 360, 20)] for w, l, z in ((0.215, 0.316, 0.262), (0.10, 0.15, 0.2625))], start=False, end=True, smooth=60)
    p.add(P.outward(pond, (0, 0, 1)))
    # The piece that fell out of the rim, on its outer face, and splinters.
    side = [a for a in turns if 186 <= a <= 265]
    fallen = []
    for broken in (False, True):
        piece = wall(side, True, broken, False)
        P.outward(piece, (lambda q: Vector((0, 0, -1))) if broken else (lambda q: Vector((q.x, q.y + 0.04, 0)) * (1 if math.hypot(q.x / 0.150, (q.y + 0.046) / 0.215) > 1 else -1)))
        P.warp(piece, lambda v: v - Vector((-0.125, -0.165, 0.34)))
        fallen.append(f.place(piece, (0, 0, 0), (74, 0, 52)))
    low = min(v.co.z for ob in fallen for v in ob.data.vertices)
    for ob in fallen:
        p.add(f.place(ob, (-0.150, -0.265, 0.001 - low)))
    for i in range(7):
        t = rnd(0.010, 0.027)
        chip = P.plate(c, [(-t, -t * rnd(0.3, 0.8)), (t * rnd(0.2, 0.5), -t * rnd(0.6, 0.9)), (t * rnd(0.7, 1), -t * 0.1), (t * rnd(-0.2, 0.5), t * rnd(0.5, 1))], rnd(0.006, 0.013), b=0)
        p.add(f.place(chip, (rnd(-0.33, -0.10), rnd(-0.40, -0.24), 0.006), (90 + rnd(-9, 9), rnd(-9, 9), rnd(0, 360))))
    # Outlet bend and flush pipe with its push valve.
    p.tube(c, [(0, 0.20, 0.175), (0, 0.245, 0.175), (0, 0.265, 0.0)], 0.050, 12, bend=0.05, steps=3)
    p.turn(c, [(0.050, 0.225), (0.062, 0.232), (0.062, 0.262), (0.050, 0.268)], 12, (0, 0, 0.175), (-90, 0, 0), 40)
    p.tube("steel", [(0, 0.175, 0.350), (0, 0.262, 0.350), (0, 0.262, 1.02)], 0.016, 9, bend=0.035, steps=4)
    p.turn("rubber", [(0.017, 0), (0.030, 0.004), (0.033, 0.030), (0.026, 0.048), (0.017, 0.052)], 11, (0, 0.165, 0.350), (-90, 0, 0), 50)
    p.turn("steel", [(0.016, -0.05), (0.026, -0.045), (0.028, 0.0), (0.028, 0.045), (0.020, 0.055), (0, 0.055)], 12, (0, 0.262, 1.05), smooth=40)
    p.turn("steel", [(0.020, 0.0), (0.020, 0.030), (0.014, 0.034), (0.014, 0.048), (0, 0.050)], 11, (0, 0.250, 1.055), (90, 0, 0), 40)
    p.tube("steel", [(0.0, 0.262, 1.05), (0.075, 0.262, 1.05), (0.075, 0.322, 1.05)], 0.0105, 8, bend=0.02, steps=3)
    p.turn("steel", [(0.011, 0.0), (0.026, 0.002), (0.024, 0.010), (0.011, 0.012)], 11, (0.075, 0.322, 1.05), (90, 0, 0), 40)
    p.turn("steel", [(0.017, -0.010), (0.021, -0.008), (0.021, 0.008), (0.017, 0.010)], 10, (0, 0.262, 0.70), smooth=30)
    p.box("steel", (0.014, 0.052, 0.010), (0, 0.296, 0.70), b=0)
    # Floor bolts.
    for s in (-1, 1):
        p.turn("brass", [(0.011, 0), (0.010, 0.006), (0.005, 0.012), (0, 0.013)], 7, (s * 0.108, 0.10, 0.030), smooth=60)
    return p.done(0.35)


PROPS = {"bathtub-a": bathtub_a, "bathtub-b": bathtub_b, "cell-bunk": cell_bunk, "toilet": toilet}
