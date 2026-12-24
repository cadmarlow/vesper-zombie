# West front: portal with its worn sculpture, oak leaves, rose, gable, and the
# buttresses and parapets of the outside.
import math, random
import bmesh
import numpy as np
from mathutils import Vector
import clay
import forge as f
from joinery import beam, boards, claws, ring_pull, strap, stud
from nave import closing, damp, turned
from stone import (Arch, M, arc, arch_loft, bond, chip, core, done, gather, inside, loft, masonry, moulding, quad, ragged,
                   stain, tint_faces, uv_box)
from walls import colonnette, snap

NEEDS = ("carving", "joinery", "nave", "walls")
TAU = math.pi * 2


# ------------------------------------------------------------------ sculpture
def saint(p, field, at, h, seed=0.0, headless=False, seated=False, wings=False, halo=True, turn=0.0, blend=0.02):
    """Adds a robed figure of height h to a field, facing -Y. Worn down as on
    a real facade: masses, folds, no features."""
    q = p - np.asarray(at, dtype=np.float32)
    near = (np.abs(q[..., 0]) < 0.42 * h) & (np.abs(q[..., 1]) < 0.36 * h) & (q[..., 2] > -0.03 * h) & (q[..., 2] < 1.12 * h)
    if not near.any():
        return field
    q = q[near] / h
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    q = np.stack([q[:, 0] * c + q[:, 1] * s, (-q[:, 0] * s + q[:, 1] * c) / 0.82, q[:, 2]], axis=-1)
    x, z = q[:, 0], q[:, 2]
    if seated:
        d = clay.limb(q, (0, 0.02, 0.3), (0, 0, 0.68), 0.125, 0.105)
        for e in (-1, 1):
            d = clay.smin(d, clay.limb(q, (e * 0.06, 0.0, 0.33), (e * 0.105, -0.2, 0.37), 0.07, 0.06), 0.04)
            d = clay.smin(d, clay.limb(q, (e * 0.105, -0.2, 0.36), (e * 0.085, -0.17, 0.04), 0.062, 0.075), 0.03)
        d = clay.smin(d, clay.slabbox(q, (0, 0.1, 0.17), (0.2, 0.13, 0.17), 0.02), 0.02)
    else:
        d = clay.limb(q, (0, 0, 0.03), (0, 0, 0.5), 0.135, 0.098)
        d = clay.smin(d, clay.limb(q, (0, 0, 0.5), (0, 0, 0.72), 0.098, 0.105), 0.04)
    d = clay.smin(d, clay.limb(q, (-0.095, 0, 0.765), (0.095, 0, 0.765), 0.058), 0.05)
    if not headless:
        d = clay.smin(d, clay.blob(q, (0, -0.025, 0.915), (0.056, 0.066, 0.078)), 0.03)
        d = clay.smin(d, clay.limb(q, (0, 0, 0.8), (0, -0.01, 0.88), 0.036), 0.02)
        if halo:
            d = np.minimum(d, np.maximum(np.hypot(x, z - 0.92) - 0.115, np.abs(q[:, 1] - 0.055) - 0.014))
    else:
        d = clay.smin(d, clay.limb(q, (0, 0, 0.8), (0.01, -0.01, 0.835), 0.04), 0.02)
    rng = random.Random(seed)
    for e in (-1, 1):
        elbow = (e * 0.155, -0.03 - 0.05 * rng.random(), 0.58)
        hand = (e * rng.uniform(0.02, 0.05), -0.135, rng.uniform(0.58, 0.7))
        if seated and e > 0:
            hand = (0.23, -0.1, 0.8)
        d = clay.smin(d, clay.limb(q, (e * 0.125, 0, 0.755), elbow, 0.046, 0.04), 0.03)
        if rng.random() > 0.3:
            d = clay.smin(d, clay.limb(q, elbow, hand, 0.038, 0.027), 0.025)
        if wings:
            d = np.minimum(d, clay.blob(q, (e * 0.19, 0.06, 0.72), (0.075, 0.035, 0.3), (0, e * 16, 0)))
    # Folds fall from the belt, wider toward the ground.
    fold = np.cos(x * 62 + 2.2 * np.sin(z * 6 + seed) + seed) * np.clip((0.62 - z) * 2.4, 0, 1)
    d = d * 0.82 + 0.0095 * fold * (0.6 + 0.8 * np.clip(0.5 - z, 0, 1))
    out = field.copy()
    out[near] = clay.smin(field[near], d * h, blend)
    return out


def weather(p, field, amount, seed):
    """Rain, frost and hammers: pitting, blunt edges, lost pieces."""
    n = clay.fbm(p * 5, 4, seed)
    bite = np.clip((clay.fbm(p * 2.4, 2, seed + 9) - 0.22) * 6, 0, 1)
    return field + amount * (0.35 + n + 0.6 * np.abs(clay.fbm(p * 17, 2, seed + 3)) + 1.6 * bite)


HEAD = Arch(1.4, 2.05, 3.18)


def tympanum(material):
    """Judgement over the door: Christ enthroned, angels, the row of the dead
    on the lintel. Heads knocked off, faces eaten."""
    y = 0.16
    g = clay.Grid((-1.42, y - 0.32, 3.37), (1.42, y + 0.09, 5.28), 0.0145)
    p = g.p
    # The back plate fills everything behind y; the lintel stands out.
    field = np.where(p[..., 2] < 3.93, y - 0.05, y) - p[..., 1]
    # Mandorla behind the judge.
    x, z = p[..., 0], p[..., 2]
    ring = np.abs(np.hypot(np.abs(x) + 0.34, (z - 4.5) * 0.86) - 0.8) - 0.035
    field = np.minimum(field, np.maximum(ring, np.abs(p[..., 1] - y) - 0.07))
    # Ledge between lintel and tympanum.
    field = clay.smin(field, clay.slabbox(p, (0, y - 0.02, 3.93), (1.45, 0.13, 0.045), 0.02), 0.01)
    field = saint(p, field, (0, y - 0.05, 3.97), 1.12, 1.0, seated=True)
    for e in (-1, 1):
        field = saint(p, field, (e * 0.62, y - 0.03, 3.97), 0.72, 2.0 + e, headless=e > 0, wings=True, turn=e * 24)
        field = saint(p, field, (e * 1.0, y - 0.02, 3.97), 0.42, 5.0 + e, headless=e < 0, turn=e * 30)
    for k in range(9):
        cx = -1.2 + 0.3 * k + random.uniform(-0.02, 0.02)
        field = saint(p, field, (cx, y - 0.08, 3.42), random.uniform(0.42, 0.47), k * 1.7, headless=random.random() < 0.45,
                      halo=False, turn=random.uniform(-25, 25))
    field = np.maximum(field, p[..., 1] - (y + 0.06))
    field = np.maximum(field, 3.4 - z)
    r = np.hypot(np.abs(x) + HEAD.c, z - HEAD.z) - HEAD.r
    field = np.maximum(field, np.where(z > HEAD.z, r - 0.03, np.abs(x) - 1.43))
    field = weather(p, field, 0.011, 4.0)
    ob = g.mesh(field, material)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    hidden = [q for q in bm.faces if q.normal.y > 0.8 and q.calc_center_median().y > y]
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    clay.reduce(ob, 2700, angle=60)
    return uv_box(ob)


def column_saint(material, x, y, z, h, seed, headless=True, triangles=650):
    g = clay.Grid((-0.3 * h, -0.3 * h, -0.02), (0.3 * h, 0.24 * h, 1.05 * h), 0.0155)
    field = saint(g.p, np.full(g.p.shape[:-1], 1.0, dtype=np.float32), (0, 0, 0), h, seed, headless, blend=0.001)
    field = np.minimum(field, clay.limb(g.p, (0, 0.1 * h, 0), (0, 0.1 * h, h), 0.07))
    field = weather(g.p, field, 0.012, seed)
    ob = clay.reduce(g.mesh(field, material), triangles, angle=60)
    uv_box(ob)
    return f.place(ob, (x, y, z))


FRONT, BACK = -0.82, 0.9
IMPOST = 3.18


def portal():
    S = M("limestone")
    arch = HEAD
    p = [(1.22, FRONT), (1.2, FRONT - 0.065), (1.13, FRONT - 0.08), (1.07, FRONT - 0.05), (1.05, FRONT)]
    for u, y in ((0.96, -0.76), (0.64, -0.46), (0.32, -0.16)):
        p += arc(u, y, 0.07, -45, -225, 5) + [(u - 0.06, y + 0.12), (u - 0.09, y + 0.21), (u - 0.17, y + 0.245)]
    p += [(0.0, 0.085), (0.0, 0.42)]
    parts = [arch_loft(S, arch, p, stones=9, jitter=0.005)]
    # Stepped jambs under the archivolts.
    jamb = [(1.05, FRONT), (0.965, FRONT), (0.93, -0.785), (0.93, -0.52), (0.645, -0.52), (0.61, -0.485), (0.61, -0.22), (0.325, -0.22),
            (0.29, -0.185), (0.29, 0.08), (0.0, 0.08), (0.0, 0.42)]
    courses, z = [], 0.55
    while z < IMPOST - 0.2:
        courses.append((z, min(IMPOST - 0.16, z + random.uniform(0.34, 0.46))))
        z = courses[-1][1]
    for side in (1, -1):
        rings, tones, joints = [], [], []
        for a, b in courses:
            if rings:
                joints.append(len(tones))
                tones.append(0)
            d = random.uniform(-0.004, 0.004)
            rings += [[Vector((side * (arch.a + u), y + d, h)) for u, y in jamb] for h in (a + 0.005, b - 0.005)]
            tones.append(random.random() * 0.25)
        parts.append(chip(loft(S, rings, closed=False, smooth=30, tones=tones, joints=set(joints), flip=side > 0), 0.08, 0.025))
        # Socle and impost follow the steps.
        for z0, body in ((0.0, [(0, 0.0), (0.44, 0.0), (0.5, 0.022), (0.55, 0.05)]), (IMPOST - 0.17, [(0, 0.05), (0.05, 0.03), (0.09, 0.0), (0.17, 0.0)])):
            wide = [(1.05, FRONT - 0.05), (0.9, FRONT - 0.05), (0.88, FRONT - 0.03), (0.88, -0.57), (0.58, -0.57), (0.56, -0.55), (0.56, -0.27), (0.27, -0.27),
                    (0.24, -0.25), (0.24, 0.03), (0.0, 0.03) if z0 == 0.0 else (-0.0, 0.03), (0.0, 0.42)]
            rr = [[Vector((side * (arch.a + max(0.0, u + inset * 0.7)), y + inset * 0.7, z0 + h)) for u, y in wide] for h, inset in body]
            parts.append(chip(loft(S, rr, closed=False, smooth=30, flip=side > 0, cap=(False, True)), 0.15, 0.03))
        # Stop of the hood mould, a mask once: the moulding is open below.
        parts.append(chip(uv_box(f.box(S, (0.22, 0.16, 0.17), (side * (arch.a + 1.135), FRONT - 0.04, arch.z - 0.08), b=0.035, segments=2)), 0.45, 0.04))
        # Shafts in the angles, one lost, one snapped; a headless saint outside.
        for k, (u, y) in enumerate(((0.8, -0.65), (0.48, -0.35), (0.16, -0.05))):
            x = side * (arch.a + u)
            if k == 0:
                parts.append(column_saint(S, x, y - 0.02, 0.98, 1.62, 3.0 + side, headless=side > 0))
                parts += colonnette(S, x, y, 0.55, 1.0, 0.085, 10)
                parts.append(chip(uv_box(f.box(S, (0.36, 0.36, 0.2), (x, y - 0.02, 2.9), b=0.03)), 0.4, 0.04))
                continue
            col = colonnette(S, x, y, 0.55, IMPOST - 0.17, 0.068, 10, (0.13, 0.26))
            if (side, k) == (1, 1):
                snap(col[0], 0.95, 2.45)
            parts += col
    parts.append(tympanum(S))
    # Lintel soffit and the flat ceiling behind the tympanum.
    parts.append(quad(S, [(-1.42, 0.05, 3.4), (-1.42, 0.42, 3.4), (1.42, 0.42, 3.4), (1.42, 0.05, 3.4)]))
    inner = Arch(1.5, 0.75, 3.4)
    parts.append(arch_loft(S, inner, [(-0.1, 0.42), (0.0, 0.42), (0.02, 0.6), (0.1, BACK)], stones=6, base=0.0))
    parts.append(quad(S, [(-1.5, 0.42, 3.3), (-1.5, 0.42, 4.3), (1.5, 0.42, 4.3), (1.5, 0.42, 3.3)]))
    # Wall around, both faces.
    w, top = 3.5, 8.1
    hole = [(-arch.a - 1.05, -0.1), (-arch.a - 1.05, IMPOST - 0.02)] + arch.outline(1.18, IMPOST, 10)[1:-1] + [(arch.a + 1.05, IMPOST - 0.02), (arch.a + 1.05, -0.1)]
    edge = (-w, 0, w, 8.5)
    fallen = ragged([(1.4, 8.62), (2.0, 8.05), (2.6, 7.75), (3.05, 7.2), (3.8, 6.9), (3.8, 9), (1.4, 9)], 0.14)
    parts.append(masonry(S, bond(-w, w, 0, top, (0.34, 0.48), (0.55, 1.1)), FRONT, holes=[hole], fallen=[fallen], border=edge))
    rear = [(-1.6, -0.1), (-1.6, 3.4)] + inner.outline(0.1, 3.4, 7)[1:-1] + [(1.6, 3.4), (1.6, -0.1)]
    parts.append(masonry(S, bond(-w, w, 0, 8.5, (0.4, 0.55), (0.8, 1.5)), BACK, back=True, holes=[rear], fallen=[turned(fallen)], border=edge))
    parts.append(core(M("masonry"), lambda x, z: not inside(fallen, x, z), 1.0, w, FRONT, BACK, 6.4, 8.5, voxel=0.07, bite=0.1, triangles=700))
    # Behind the ragged corner the wall goes on: no daylight between the stones.
    for y, turn in ((FRONT + 0.06, 0), (-(BACK - 0.06), 180)):
        backing = quad(M("masonry"), [(-w, y, 6.55), (w, y, 6.55), (w, y, 8.5), (-w, y, 8.5)])
        parts.append(tint_faces(f.place(f.dense(backing, 0.6), rot=(0, 0, turn)), 0.25))
    parts.append(quad(M("masonry"), [(1.2, FRONT + 0.06, 8.49), (w, FRONT + 0.06, 8.49), (w, BACK - 0.06, 8.49), (1.2, BACK - 0.06, 8.49)]))
    parts += closing(S, w, FRONT, BACK, 0, 8.5)
    parts.append(quad(S, [(-w, FRONT, 8.5), (1.5, FRONT, 8.5), (1.5, BACK, 8.5), (-w, BACK, 8.5)]))
    parts.append(chip(moulding(S, [(FRONT - d, z) for d, z in ((0, 6.86), (0.02, 6.86), (0.04, 6.9), (0.08, 6.93), (0.08, 6.99), (0, 7.05))], -w, w, 0.95), 0.12, 0.03))
    # Cornice on carved corbels.
    parts.append(chip(moulding(S, [(FRONT - d, z) for d, z in ((0, 8.1), (0.03, 8.12), (0.05, 8.2), (0.08, 8.24), (0.08, 8.4), (0.0, 8.5))], -w, 1.55, 0.95), 0.12, 0.03))
    x = -w + 0.3
    while x < 1.5:
        c = f.prism(S, [(-0.0, 8.12), (-0.075, 8.12), (-0.075, 8.02), (-0.05, 7.9), (0.0, 7.82)], 0.16, b=0.012, segments=1)
        parts.append(chip(uv_box(f.place(c, (x, FRONT, 0), (0, 0, 90))), 0.3, 0.03))
        x += random.uniform(0.44, 0.52)
    for side in (1, -1):
        a, b = (arch.a + 1.03, w) if side > 0 else (-w, -arch.a - 1.03)
        parts.append(chip(moulding(S, [(FRONT - 0.08, 0), (FRONT - 0.08, 0.5), (FRONT - 0.06, 0.54), (FRONT, 0.62)], a, b, 0.8), 0.15, 0.03))
        o = moulding(S, [(-0.06, 0), (-0.06, 0.26), (0, 0.33)], 1.62, w, 0.95)
        parts.append(f.place(o, (0, BACK, 0) if side < 0 else (side * 5.12, BACK, 0), (0, 0, 180)))
    parts.append(chip(uv_box(f.box(S, (2.76, 1.3, 0.05), (0, 0.2, 0.0), b=0.02)), 0.3, 0.02))
    ob = gather(parts)
    stain(ob, damp(1.2, 0.7, (8.6, 3.4, 0.55)))
    return done(ob, "portal", ao=0.7)


# --------------------------------------------------------------------- leaves
def leaf(width, height, thick, top=None, ledges=(), rot=0.12, seed_marks=()):
    """Boarded oak leaf, hinge at x = 0, body toward +X, centred on y = 0.
    top: arch profile above the leaf, as an outline cut away. ledges: heights
    of the rails on the inner face."""
    V, I = M("varnish"), M("iron")
    n = max(5, round(width / 0.19))
    xs = [width * i / n + (random.uniform(-0.02, 0.02) if 0 < i < n else 0) for i in range(n + 1)]
    planks = [(a, 0.0, b, height) for a, b in zip(xs, xs[1:])]
    # Rotten foot: every plank ends in its own splinters, shorter and shorter
    # toward the meeting edge.
    foot = [(-0.1, -0.2), (-0.1, 0.015)]
    for a, b in zip(xs, xs[1:]):
        eaten = rot * 1.9 * ((a + b) / 2 / width) ** 2.2 * random.uniform(0.5, 1.25)
        # Rotten wood breaks along the grain: flat stubs, sudden long splinters.
        x, w = a, b - a
        while x < b - 0.12 * w:
            step = w * random.choice((0.08, 0.14, 0.3, 0.42))
            low = 0.012 + eaten * random.uniform(0.3, 1.5)
            foot += [(x + 0.002, low), (min(b, x + step), low + step * random.uniform(-0.25, 0.25))]
            x += step
    foot += [(width + 0.2, rot * 1.6), (width + 0.2, -0.2)]
    cut = [top] if top else []
    marks = []
    for m in seed_marks:
        marks += claws(*m)
    front = boards(V, planks, -thick / 2, outline=cut, marks=marks, fallen=[foot], raw="wood", border=(0, 0, width, height), rim=thick * 0.45)
    flip = lambda o: [(-x, z) for x, z in o]
    back = boards(V, [(-x1, z0, -x0, z1) for x0, z0, x1, z1 in planks], thick / 2, back=True, outline=[flip(o) for o in cut], fallen=[flip(foot)],
                  border=(-width, 0, 0, height), rim=thick * 0.45)
    parts = front + back
    # Edges of the leaf.
    head = [(0.0, 0.03), (0.0, height)] if not top else [(0.0, 0.03)] + [q for q in top if 0 <= q[0] <= width]
    head = head + ([(width, height)] if not top else []) + [(width, rot * 1.5)]
    rings = [[Vector((x, -thick / 2 + 0.004, z)), Vector((x, thick / 2 - 0.004, z))] for x, z in head]
    parts.append(uv_box(loft(V, rings, closed=False, smooth=30, flip=True)))
    # Ledges and brace on the inner face.
    y = thick / 2 + 0.016
    for z in ledges:
        parts.append(beam(V, (width * 0.94, 0.035, 0.16), (width * 0.5, y, z), b=0.006, warp=0.006, cuts=1))
        for i in range(n):
            x = (xs[i] + xs[i + 1]) / 2
            parts.append(stud(I, x, y + 0.017, z + 0.035, 0.009, 1))
            parts.append(stud(I, x, y + 0.017, z - 0.035, 0.009, 1))
    for a, b in zip(ledges, ledges[1:]):
        d = Vector((width * 0.82, 0, b - a - 0.18))
        parts.append(beam(V, (d.length, 0.032, 0.12), (width * 0.5, y, (a + b) / 2), (0, -math.degrees(math.atan2(d.z, d.x)), 0), b=0.005))
    return parts, xs


def portal_leaf():
    I = M("iron")
    w, h, t = 1.4, 3.4, 0.09
    marks = [((0.93, 1.5), 0.62, -76, 4, 0.038), ((0.58, 1.3), 0.55, -98, 4, 0.036), ((1.14, 1.0), 0.45, -64, 4, 0.036), ((0.36, 1.62), 0.4, -112, 4, 0.032),
             ((0.8, 0.86), 0.42, -84, 4, 0.035), ((0.5, 0.78), 0.3, -70, 3, 0.035)]
    parts, xs = leaf(w, h, t, ledges=(0.5, 1.72, 2.95), rot=0.1, seed_marks=marks)
    y = -t / 2 - 0.001
    parts += strap(I, -0.01, 1.3, 0.5, y, width=0.07, curls=2, lost=0.42)
    parts += strap(I, -0.01, 1.3, 1.86, y, width=0.07, curls=3)
    parts += strap(I, -0.01, 1.3, 2.95, y, width=0.07, curls=3)
    for z in (0.85, 1.12, 2.2, 2.45, 2.7, 3.2):
        for a, b in zip(xs, xs[1:]):
            if random.random() < 0.88:
                parts.append(stud(I, (a + b) / 2, y + 0.002, z + random.uniform(-0.01, 0.01), 0.015))
    parts += ring_pull(I, 1.2, y, 1.3) + ring_pull(I, 1.2, t / 2, 1.3, side=1)
    # Pintle knuckles.
    for z in (0.5, 1.86, 2.95):
        parts.append(f.cylinder(I, 0.022, 0.11, (0.0, -t / 2 - 0.004, z - 0.055), sides=8, b=0.003))
    # Bar that was nailed across, half torn off.
    parts.append(beam(M("oldwood"), (1.05, 0.035, 0.14), (0.62, t / 2 + 0.05, 1.05), (0, 11, 0), b=0.005, warp=0.02, cuts=2))
    ob = gather(parts)
    stain(ob, lambda c: 0.75 * max(0, min(1, 1.1 - c.z / 0.5)) + (0.7 if c.y < 0 and 0.75 < c.z < 1.35 and 0.55 < c.x < 1.1 else 0))
    return done(ob, "portal-leaf", ao=0.3)


def door_leaf():
    I = M("iron")
    w, h, t = 1.0, 2.9, 0.062
    arch = Arch(1.0, 1.4, 1.5)
    curve = [(arch.at(-1 + i / 10)[0] + 1.0, arch.at(-1 + i / 10)[1] - 0.012) for i in range(11)]
    top = [(-0.2, 1.49)] + curve + [(1.2, 2.9), (1.2, 3.2), (-0.2, 3.2)]
    marks = [((0.66, 1.35), 0.44, -80, 4, 0.034), ((0.36, 1.1), 0.36, -100, 4, 0.032), ((0.72, 0.8), 0.3, -70, 3, 0.034)]
    parts, xs = leaf(w, h, t, top=top, ledges=(0.45, 1.55), rot=0.15, seed_marks=marks)
    parts += strap(I, -0.01, 0.92, 0.45, -t / 2 - 0.001, width=0.055, curls=1)
    parts += strap(I, -0.01, 0.92, 1.62, -t / 2 - 0.001, width=0.055, curls=2)
    for z in (0.75, 1.0, 1.95, 2.25, 2.55):
        for a, b in zip(xs, xs[1:]):
            x = (a + b) / 2
            if random.random() < 0.9 and not inside(top, x, z + 0.05):
                parts.append(stud(I, x, -t / 2 - 0.002, z, 0.013))
    parts += ring_pull(I, 0.86, -t / 2, 1.2) + ring_pull(I, 0.86, t / 2, 1.2, side=1)
    for z in (0.45, 1.38):
        parts.append(f.cylinder(I, 0.018, 0.09, (0.0, -t / 2 - 0.003, z - 0.045), sides=8, b=0.003))
    ob = gather(parts)
    stain(ob, lambda c: 0.75 * max(0, min(1, 1.1 - c.z / 0.45)))
    return done(ob, "door-leaf", ao=0.3)


PROPS = {
    "portal": portal,
    "portal-leaf": portal_leaf,
    "door-leaf": door_leaf,
}
