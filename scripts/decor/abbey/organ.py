# What made the abbey sound: the wreck of the great organ and the bell that
# came down through the tower.
import math, random
import numpy as np
from mathutils import Vector
import clay
import forge as f
from furniture import char, cheek, moved
from joinery import beam, snapped
from portal import saint
from relief import flat, hewn, spread
from stone import PALETTE, Arch, M, build, done, foils, gather, loft, noise_at, tint_faces, uv_box, uv_grain

NEEDS = ("furniture", "joinery", "portal", "carving", "nave", "walls", "relief")
TAU = math.pi * 2
# Bronze that hung for centuries in the rain, brown and green.
PALETTE["brass.bell"] = ((0.165, 0.185, 0.155), 0.66, 0.5)


# ------------------------------------------------------------------- pipes
def pipe(r, foot, body, bend=(0.0, 0.0), dent=None, fine=False):
    """Flue pipe standing on z = 0, its mouth toward -Y. bend: how far the
    top leans in x and y. dent: (height 0..1, depth 0..1) of a crushed spot."""
    sides = 10 if fine else 7
    top = foot + body
    full = [(0.0, 0.24, 0), (foot - 1.7 * r, 0.92, 0), (foot, 1.0, 1), (foot + 0.02 * r, 1.0, 2), (foot + 0.55 * r, 1.0, 2), (foot + 0.57 * r, 1.0, 1), (foot + 2.4 * r, 1.0, 0)]
    if not fine:
        full = [full[0], full[2], full[3], full[4], full[5]]
    steps = 5 if dent else 3 if bend != (0.0, 0.0) else 1
    full += [(foot + 2.6 * r + (body - 2.6 * r) * i / steps, 1.0, 0) for i in range(1, steps + 1)]
    full += [(top - 0.001, 0.88, 0), (top - 2.2 * r, 0.86, 0)]
    rings = []
    for z, k, lip in full:
        ring = []
        t = max(0.0, (z - foot) / body)
        squash = 1 - dent[1] * math.exp(-((t - dent[0]) / 0.13) ** 2) if dent else 1
        for i in range(sides):
            a = TAU * (i + 0.5) / sides - math.pi / 2
            x, y = r * k * math.cos(a), r * k * math.sin(a)
            if lip and y < -0.55 * r:
                # Lips flattened, the slot between them.
                y = -0.6 * r if lip == 1 else -0.12 * r
            ring.append(Vector((x * (2 - squash) ** 0.6 + bend[0] * t * t, y * squash + bend[1] * t * t, z)))
        rings.append(ring)
    ob = loft(M("steel.pipe"), rings, cap=(True, True), smooth=42)
    return tint_faces(uv_grain(ob, 2), random.random() * 0.3)


def rank(plan, foot, lost=(), hurt=None, fine=False):
    """Pipes on their toe holes. plan: (x, y, z, radius, body)."""
    out = []
    for i, (x, y, z, r, body) in enumerate(plan):
        if i in lost:
            continue
        o = pipe(r, foot, body * random.uniform(0.985, 1.015), *(hurt or {}).get(i, ()), fine=fine)
        out.append(f.place(o, (x, y, z), (0, random.uniform(-0.5, 0.5), 0)))
    return out


def plan_plate(material, outline, z0, z1, b=0.008):
    """Board cut to an (x, y) outline, lying flat."""
    ob = f.prism(material, [(x, -y) for x, y in outline], z1 - z0, b=b, segments=1)
    return uv_box(f.place(ob, (0, 0, (z0 + z1) / 2), (90, 0, 0)))


def bay(cx, half, out, y0, n=5):
    """Half round plan of a tower: (x, y) outline, bulging toward -Y."""
    pts = [(cx + half * math.cos(math.radians(180 + 180 * i / n)), y0 + out * math.sin(math.radians(180 + 180 * i / n))) for i in range(n + 1)]
    return pts + [(cx + half, y0 + 0.12), (cx - half, y0 + 0.12)]


def tower(V, cx, half, z0, z1, y0, crown=True, spikes=5):
    """Toe board, corbel under it and crown of a pipe tower."""
    parts = []
    for grow, a, b in ((-0.2, -0.34, -0.2), (-0.1, -0.2, -0.09), (0.0, -0.09, 0.0), (0.05, 0.0, 0.05)):
        parts.append(plan_plate(V, bay(cx, half + grow * half, 0.3 + grow * 0.3, y0), z0 + a, z0 + b))
    if crown:
        top = []
        for grow, a, b in ((0.0, 0.0, 0.07), (0.07, 0.07, 0.12), (0.14, 0.12, 0.17)):
            top.append(plan_plate(V, bay(cx, half + grow * half, 0.3 + grow * 0.3, y0), z1 + a, z1 + b))
        for i in range(spikes):
            a = math.radians(180 + 180 * (i + 0.5) / spikes)
            x, y = cx + (half * 1.05) * math.cos(a), y0 + 0.32 * math.sin(a)
            h = 0.3 if i == spikes // 2 else 0.2
            crest = f.prism(V, [(-0.045, 0), (0.045, 0), (0.03, 0.05), (0.055, 0.09), (0.016, 0.1), (0, h), (-0.016, 0.1), (-0.055, 0.09), (-0.03, 0.05)], 0.026, b=0)
            top.append(uv_box(f.place(crest, (x, y, z1 + 0.165), (0, 0, math.degrees(a) + 90))))
        parts += top
    return parts


def keyboard(y, z, width, lost=()):
    """One manual: ivory and ebony, some keys torn out, some sunk."""
    n = 26
    w = width / n
    v, fc, dark, dfc = [], [], [], []
    for i in range(n):
        if i in lost:
            continue
        x = -width / 2 + w * (i + 0.5)
        dz = -0.007 if random.random() < 0.18 else random.uniform(-0.001, 0.001)
        g, a = w / 2 - 0.0009, len(v)
        v += [(x - g, y, z + dz - 0.016), (x + g, y, z + dz - 0.016), (x + g, y, z + dz), (x - g, y, z + dz), (x + g, y + 0.13, z), (x - g, y + 0.13, z)]
        fc += [[a, a + 1, a + 2, a + 3], [a + 3, a + 2, a + 4, a + 5]]
        if i % 7 in (0, 1, 3, 4, 5) and random.random() > 0.1:
            c, e, b = x + w / 2, 0.0055, len(dark)
            dark += [(c - e, y + 0.05, z - 0.002), (c + e, y + 0.05, z - 0.002), (c + e, y + 0.056, z + 0.012), (c - e, y + 0.056, z + 0.012), (c + e, y + 0.13, z + 0.012), (c - e, y + 0.13, z + 0.012),
                     (c + e, y + 0.13, z - 0.002), (c - e, y + 0.13, z - 0.002)]
            dfc += [[b, b + 1, b + 2, b + 3], [b + 3, b + 2, b + 4, b + 5], [b + 1, b + 6, b + 4, b + 2], [b + 7, b, b + 3, b + 5]]
    return [uv_box(build(v, fc, M("bone"))), uv_box(build(dark, dfc, M("oldwood.char")))]


def gable(V, cx, half, z, h, y):
    """Steep pierced gable with crockets, over a flat of small pipes."""
    slope = math.atan2(h, half)
    edge = [(-half, 0), (half, 0), (half, 0.05), (0, h), (-half, 0.05)]
    hole = [[(q, w) for q, w in foils(0, h * 0.4, half * 0.24, 3, math.pi / 2, n=4)]]
    parts = [uv_box(f.prism(V, edge, 0.03, (cx, y, z), b=0.005, segments=1, holes=hole))]
    for s in (-1, 1):
        for k in range(1, 4):
            t = k / 4
            leaf = f.prism(V, [(-0.03, -0.01), (0.03, -0.01), (0.045, 0.035), (0.012, 0.05), (-0.02, 0.075), (-0.012, 0.035)], 0.024, b=0)
            parts.append(uv_box(f.place(leaf, (cx + s * half * (1 - t), y, z + 0.05 + (h - 0.05) * t), (0, math.degrees(slope) * s, 0))))
    finial = f.prism(V, [(-0.02, -0.05), (0.02, -0.05), (0.016, 0.06), (0.06, 0.1), (0.02, 0.12), (0, 0.21), (-0.02, 0.12), (-0.06, 0.1), (-0.016, 0.06)], 0.026, b=0)
    return parts + [uv_box(f.place(finial, (cx, y, z + h)))]


def wing(V, s, x, y, z):
    """Pierced scroll that hides the side of the case from the nave."""
    curve = [(0, 0), (0.2, 0.0)]
    for i in range(6):
        # A hollow sweep, a tooth between two bites.
        t = i / 6
        reach = 0.17 * (1 - t) ** 1.7 + 0.03
        curve += [(reach + 0.03, 0.05 + 1.2 * t), (reach + 0.034, 0.085 + 1.2 * t), (reach * 0.86, 0.15 + 1.2 * t)]
    curve += [(0.02, 1.3), (0, 1.3)]
    holes = [foils(0.095, 0.14, 0.05, 3, 0.4, n=3), foils(0.066, 0.34, 0.036, 3, 2.2, n=3)]
    turn = lambda line: [(s * a, b) for a, b in line][:: s]
    return uv_box(f.prism(V, turn(curve), 0.03, (x, y, z), b=0.006, segments=1, holes=[turn(h) for h in holes]))


def organ():
    """Case of three towers and two flats, gutted by a fire on the left and by
    whoever needed the lead. Its back stands against the wall."""
    random.seed("organ")
    V, O = M("varnish.dark"), M("oldwood.oak")
    parts, face, rear = [], -0.05, 0.68
    # Lower case.
    parts.append(beam(V, (4.3, 0.8, 0.14), (0, 0.29, 0.07), b=0.012, cuts=7))
    for x0, x1 in ((-2.08, -0.78), (0.78, 2.08)):
        w = x1 - x0
        holes = [[(x + x0 + w * (k + 0.5) / 3, z) for x, z in Arch(w / 6 - 0.05, 0.24, 1.55).outline(0, 0.3, 5)] for k in range(3)]
        front = f.prism(V, [(x0, 0.14), (x1, 0.14), (x1, 1.98), (x0, 1.98)], 0.04, (0, face, 0), b=0.009, segments=1, holes=holes)
        parts.append(uv_box(front))
        for k in range(3):
            if (x0 < 0) and k == 1:
                continue
            c = x0 + w * (k + 0.5) / 3
            parts.append(beam(V, (w / 3 - 0.03, 0.016, 1.72), (c, face + 0.024, 1.08), b=0.002, cuts=2, tone=0.3))
    for s in (-1, 1):
        parts.append(beam(V, (0.035, rear - face, 1.86), (s * 2.07, (rear + face) / 2, 1.06), b=0.004, cuts=2))
        for x, wide in ((2.09, 0.1), (0.79, 0.08)):
            parts.append(beam(V, (wide, 0.075, 1.86), (s * x, face - 0.025, 1.06), b=0.012))
    # What the lost panel shows: back boards, the wind trunk, rows of trackers.
    parts.append(beam(O, (4.1, 0.02, 1.9), (0, 0.63, 1.06), b=0, cuts=3, tone=0.5))
    parts.append(beam(O, (0.24, 0.24, 1.75), (-1.62, 0.36, 1.02), (0, 3, 0), b=0.006))
    for i in range(7):
        parts.append(beam(O, (0.012, 0.02, 1.8), (-1.42 + 0.052 * i, 0.3, 1.04), (0, random.uniform(-1, 1) * (9 if i == 4 else 1), 0), b=0, tone=0.2))
    # Recess of the console.
    parts.append(beam(O, (1.5, 0.02, 1.86), (0, 0.32, 1.06), b=0.002, cuts=3, tone=0.4))
    for s in (-1, 1):
        parts.append(cheek(V, [(-0.36, 0.14), (0.32, 0.14), (0.32, 1.98), (-0.02, 1.98), (-0.02, 1.2), (-0.1, 1.08), (-0.34, 0.98), (-0.38, 0.92), (-0.36, 0.7), (-0.2, 0.6), (-0.2, 0.3), (-0.36, 0.2)], 0.045, s * 0.72))
    parts.append(beam(V, (1.4, 0.44, 0.05), (0, -0.12, 0.7), b=0.008, cuts=2))
    parts.append(beam(V, (1.4, 0.3, 0.035), (0, 0.17, 1.12), b=0.006, cuts=1))
    parts.append(beam(V, (1.4, 0.03, 0.4), (0, 0.03, 0.92), b=0.004, cuts=1))
    parts += keyboard(-0.3, 0.765, 0.96, (3, 4, 17)) + keyboard(-0.18, 0.835, 0.96, (9, 21, 22, 23))
    for y, z in ((-0.235, 0.735), (-0.115, 0.805)):
        parts.append(beam(V, (1.0, 0.13, 0.03), (0, y, z), b=0.003))
    for s in (-1, 1):
        for i in range(4):
            for k in range(2):
                if random.random() < 0.2:
                    continue
                knob = f.lathe(M("bone"), [(0.006, 0), (0.007, 0.03 + 0.02 * random.random()), (0.014, 0.034), (0.013, 0.046), (0, 0.049)], 7)
                parts.append(uv_box(f.place(knob, (s * (0.55 + 0.075 * k), -0.045 if k else -0.05, 0.86 + 0.065 * i), (90, 0, 0))))
    parts.append(beam(V, (0.62, 0.016, 0.3), (0.05, 0.04, 1.3), (-14, 0, 0), b=0.004))
    parts += [f.place(o, (0.02, -0.01, 1.215), (62, 0, 0)) for o in spread(0.15, 0.2, 0.012, "paper", "leather", loose=2)]
    for i in range(15):
        parts.append(beam(O, (0.028, 0.5, 0.03), (-0.56 + 0.08 * i, -0.42, 0.13 + (0.0 if i != 6 else -0.04)), (3, 0, 0), b=0, tone=0.3))
    parts.append(beam(O, (1.24, 0.05, 0.09), (0, -0.67, 0.05), b=0.004))
    # Bench, one foot broken.
    bench = [beam(O, (1.25, 0.27, 0.035), (0, 0, 0.54), b=0.007, cuts=2, segments=2)]
    for s in (-1, 1):
        bench.append(cheek(O, [(-0.13, 0), (0.13, 0), (0.09, 0.12), (0.08, 0.4), (0.12, 0.525), (-0.12, 0.525), (-0.08, 0.4), (-0.09, 0.12)], 0.035, s * 0.52, b=0.004))
    parts += moved(bench, (0.1, -0.56, 0.0), (0, 0, 7))
    # Impost.
    crown = [(0.0, 1.95), (0.012, 1.98), (0.05, 2.02), (0.07, 2.06), (0.1, 2.075), (0.1, 2.12), (0.0, 2.14)]
    parts.append(uv_grain(loft(V, [[Vector((x, face - 0.03 - d, z)) for d, z in crown] for x in (-2.22, -0.7, 0.7, 2.22)], closed=False, cap=(True, True), smooth=30, flip=True), 0))
    for s in (-1, 1):
        run = [[Vector((s * (2.1 + d), y, z)) for d, z in crown] for y in (face - 0.04, rear)]
        parts.append(uv_grain(loft(V, run, closed=False, cap=(True, True), smooth=30, flip=s > 0), 1))
    parts.append(beam(V, (4.24, 0.78, 0.04), (0, 0.3, 2.12), b=0.003, cuts=5))
    # Upper case: posts, sides, dark boards behind the pipes.
    for s in (-1, 1):
        # The posts carry the crowns; the left one fell with its tower.
        for x, top in ((0.5, 4.74), (1.36, 4.3 if s > 0 else 4.0), (2.1, 4.3 if s > 0 else 4.0)):
            post = beam(V, (0.085, 0.085, top - 2.14), b=0.01, cuts=1)
            if s < 0 and x == 2.1:
                snapped(post, 1, 0.16, axis=2)
            parts.append(f.place(post, (s * x, face + 0.03, (top + 2.14) / 2)))
        side = beam(V, (0.03, rear - face - 0.05, 1.86), b=0.004, cuts=3)
        if s < 0:
            snapped(side, 1, 0.2, axis=2)
        parts.append(f.place(side, (s * 2.1, (rear + face) / 2 + 0.05, 3.07)))
    for i in range(13):
        x = -1.98 + 0.33 * i
        top = 3.9 + (0.5 if abs(x) < 0.6 else 0) - (0.9 * random.random() if x < -1.1 else 0)
        o = beam(O, (0.322, 0.018, top - 2.14), b=0, cuts=3, tone=0.4)
        if x < -1.1:
            snapped(o, 1, 0.15, axis=2)
        parts.append(f.place(o, (x, 0.42 + random.uniform(-0.006, 0.006), (top + 2.14) / 2)))
    # Towers and flats with their pipes.
    parts += tower(V, 0.0, 0.46, 2.42, 4.72, face, spikes=7)
    parts += tower(V, 1.73, 0.33, 2.34, 4.28, face)
    parts += tower(V, -1.73, 0.33, 2.34, 4.28, face, crown=False)
    for cx, half, n, r, z, low, high, lost, hurt in ((0.0, 0.36, 7, 0.062, 2.47, 1.35, 1.95, (1,), {4: ((0.03, -0.05), (0.7, 0.5))}),
                                                    (1.73, 0.25, 5, 0.058, 2.39, 1.2, 1.6, (3,), {0: ((0.0, 0.0), (0.55, 0.6))}),
                                                    (-1.73, 0.25, 5, 0.058, 2.39, 1.2, 1.6, (0, 2), {3: ((-0.16, -0.42), (0.35, 0.7)), 4: ((0.1, -0.12), None)})):
        plan = []
        for i in range(n):
            t = i / (n - 1)
            a = math.radians(188 + 164 * t)
            plan.append((cx + half * math.cos(a), face + 0.02 + 0.22 * math.sin(a), z, r, low + (high - low) * math.sin(math.pi * (0.12 + 0.76 * t)) ** 1.4))
        parts += rank(plan, 0.27, lost, hurt, fine=True)
    for s, lost, hurt in ((1, (2, 6), {4: ((0.05, -0.16), (0.5, 0.6))}), (-1, (0, 1, 4, 5, 8), {3: ((0.12, -0.3), (0.4, 0.7)), 7: ((-0.06, -0.1), None)})):
        plan = [(s * (0.6 + 0.088 * i), face + 0.06, 2.16, 0.0385, 0.85 + 0.55 * (i / 8) ** 1.3) for i in range(9)]
        parts += rank(plan, 0.2, lost, hurt)
        # Carved shade over the flat.
        if s > 0:
            holes = [[(q + x, z) for q, z in Arch(0.115, 0.15, 3.82).outline(0, 3.7, 4)] for x in (0.66, 0.93, 1.2)] + [foils(x, 3.86, 0.045, 3, math.pi / 2, n=3) for x in (0.795, 1.065)]
            holes = [[(q, z) for q, z in h if z > 3.685] for h in holes]
            parts.append(uv_box(f.prism(V, [(0.52, 3.68), (1.34, 3.68), (1.34, 4.0), (0.52, 4.0)], 0.026, (0, face - 0.015, 0), b=0.005, segments=1, holes=holes)))
            parts += gable(V, 0.93, 0.39, 4.06, 0.62, face - 0.01)
        parts.append(beam(V, (0.84, 0.1, 0.06), (s * 0.93, face, 4.03 if s > 0 else 3.86), (0, 0 if s > 0 else 9, 0), b=0.01, cuts=1))
    parts.append(wing(V, 1, 2.14, face + 0.06, 2.15))
    # The other wing came off and leans on the case.
    parts.append(f.place(wing(V, -1, 0, 0, 0), (-1.98, -0.42, 0.03), (-14, 0, 6)))
    parts.append(beam(V, (4.2, 0.5, 0.03), (0.0, 0.2, 2.15), b=0.002, cuts=3))
    # Pipes that came down.
    for r, foot, body, at, rot, dent in ((0.055, 0.25, 1.35, (-1.35, -0.33, 0.06), (0, 92, 14), (0.4, 0.7)), (0.04, 0.2, 1.05, (0.95, -0.5, 0.045), (0, 91, -24), (0.7, 0.6)),
                                         (0.06, 0.26, 1.5, (-1.0, -0.62, 0.03), (0, 0, 0), (0.45, 0.55))):
        o = pipe(r, foot, body, (0.03, 0.02), dent, fine=True)
        if at[0] == -1.0:
            # Leaning on the case, mouth to the room.
            f.place(o, (-1.16, -0.62, 0.0), (-19.5, 4, 0))
        else:
            f.place(o, at, rot)
        parts.append(o)
    ob = done(gather(parts), "organ", ao=0.4, least=0.05)
    return char(ob, lambda p: 1.15 * (p.z - 2.7) / 1.4 - 0.62 * (p.x + 0.9) + 0.6 * noise_at(p.x * 2.4, p.y * 2.4, p.z * 1.9))


# -------------------------------------------------------------------- bell
def bell():
    """Bourdon on its side among the slabs it broke, split from the lip up."""
    random.seed("bell")
    g = clay.Grid((-0.64, -0.64, -0.03), (0.64, 0.64, 1.16), 0.0115)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    rho = np.hypot(x, y)
    outer = [(0.6, 0.0), (0.592, 0.045), (0.555, 0.115), (0.497, 0.205), (0.437, 0.33), (0.392, 0.48), (0.364, 0.63), (0.347, 0.76), (0.322, 0.84), (0.268, 0.892), (0.15, 0.92), (-0.1, 0.93)]
    inner = [(-0.1, 0.872), (0.18, 0.862), (0.255, 0.818), (0.297, 0.735), (0.32, 0.61), (0.348, 0.465), (0.389, 0.315), (0.444, 0.19), (0.497, 0.09), (0.53, 0.0)]
    d = flat(rho, z, (outer + inner)[::-1])
    # Mouldings, a band of lettering worn to strokes, a saint on the waist.
    for h, r, w in ((0.135, 0.545, 0.011), (0.165, 0.525, 0.007), (0.3, 0.451, 0.008), (0.325, 0.441, 0.008), (0.68, 0.358, 0.009), (0.795, 0.34, 0.009)):
        d = clay.smin(d, np.hypot(rho - r, z - h) - w, 0.006)
    ang = np.arctan2(y, x)
    cell = ang * 34 / TAU
    k = np.floor(cell)
    u = (cell - k - 0.5) * 0.062
    glyph = clay.noise3(np.stack([k * 3.1, 0 * k, 0 * k], axis=-1), 4)
    v = z - 0.738
    bars = np.minimum(np.abs(u + 0.014) - 0.0042, np.where(glyph > 0, np.abs(u - 0.013) - 0.0042, np.abs(v - 0.02 * np.sign(glyph + 0.3)) - 0.0042))
    bars = np.where(np.abs(glyph) > 0.3, np.minimum(bars, np.abs(v + 0.9 * u) - 0.0045), bars)
    letters = np.maximum(np.maximum(bars, np.abs(u) - 0.02), np.abs(v) - 0.026)
    d = clay.smin(d, np.maximum(letters, np.abs(rho - 0.352) - 0.013), 0.004)
    d = saint(p, d, (0.0, -0.405, 0.375), 0.25, 3.0, halo=True, blend=0.012)
    # Loops that held it to the beam.
    for a in range(6):
        b = a * TAU / 6 + 0.3
        c, s = math.cos(b), math.sin(b)
        pts = [(0.075 * c, 0.075 * s, 0.9), (0.155 * c, 0.155 * s, 0.97), (0.15 * c, 0.15 * s, 1.06), (0.05 * c, 0.05 * s, 1.105)]
        if a == 4:
            pts = pts[:2]
        for q, w in zip(pts, pts[1:]):
            d = clay.smin(d, clay.limb(p, q, w, 0.026, 0.026), 0.01)
    d = clay.smin(d, clay.limb(p, (0, 0, 0.9), (0, 0, 1.1), 0.04), 0.012)
    # The crack, and the piece of lip that never was found: on the upper side
    # once the bell lies down.
    c, s = math.cos(-0.85), math.sin(-0.85)
    line = y * c - x * s + 0.035 * clay.fbm(p * 6, 3, 9)
    crack = np.maximum(np.abs(line) - 0.013 * np.clip(1.05 - z / 0.7, 0, 1), np.maximum(-x * c - y * s, z - 0.7))
    lost = clay.blob(p, (0.6 * c, 0.6 * s, 0.0), (0.16, 0.16, 0.13)) + 0.05 * clay.fbm(p * 9, 3, 4)
    d = clay.smax(d, -np.minimum(crack, lost), 0.004)
    d = d + 0.0012 * clay.fbm(p * 18, 3, 2) + 0.004 * np.clip(clay.noise3(p * 14, 7) - 0.45, 0, 1)
    ob = uv_box(clay.reduce(g.mesh(d, M("brass.bell")), 4200, angle=50))
    parts = [ob]
    # Clapper, fallen against the wall that is now the bottom.
    I = M("rust")
    parts.append(uv_box(f.place(f.lathe(I, [(0, -0.66), (0.03, -0.65), (0.035, -0.6), (0.075, -0.55), (0.085, -0.5), (0.07, -0.45), (0.03, -0.4), (0.022, -0.2), (0.02, 0.0), (0, 0.01)], 10), (0, 0, 0.84), (32.7, 0, 7))))
    # It rests on its lip and its shoulder, the mouth a little up.
    moved(parts, rot=(-108, 0, 0))
    moved(parts, rot=(0, 0, -16))
    low = float(clay.coords(ob)[:, 2].min())
    centre = (clay.coords(ob).max(axis=0) + clay.coords(ob).min(axis=0)) / 2
    moved(parts, (-float(centre[0]), -float(centre[1]), -low - 0.02))
    # Slabs it broke.
    for px, py, sx, sy, tilt, turn, seed in ((-0.5, -0.38, 0.5, 0.36, 9, 20, 1.0), (0.42, -0.5, 0.42, 0.34, -7, -28, 2.0), (0.6, 0.25, 0.36, 0.3, 6, 40, 3.0), (-0.55, 0.32, 0.4, 0.28, -8, -12, 4.0)):
        parts.append(hewn((sx, sy, 0.06), (px, py, 0.02), (tilt, tilt * 0.6, turn), seed=seed, triangles=80, worn=1.3))
    return done(gather(parts), "bell", ao=0.35, wear=1.0, least=0.05)


PROPS = {
    "organ": organ,
    "bell": bell,
}
