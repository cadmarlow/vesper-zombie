# Cloister arcades and the stone screen of the choir.
import math, random
import bmesh
import forge as f
from nave import closing, damp
from outside import plate
from stone import (Arch, M, arc, arch_loft, bond, chip, core, done, foils, gather, inside, masonry, moulding, pile,
                   quad, ragged, rock, slab, stain, tint_faces, uv_box)
from walls import colonnette, snap, trefoil_arch

NEEDS = ("nave", "walls", "outside", "carving")
HALF, LOW, SPRING, TOP = 1.5, 0.85, 2.22, 3.4
SHAFT = 0.052


def cornice(material, x0, x1, y=0.17, back=True):
    """Drip, hollow and roll under the roof of the gallery, both sides."""
    p = [(0.0, TOP - 0.02), (-0.015, TOP), (-0.03, TOP + 0.07), (-0.065, TOP + 0.12), (-0.085, TOP + 0.13), (-0.085, TOP + 0.22), (-0.05, TOP + 0.27), (0.0, TOP + 0.3)]
    parts = [chip(moulding(material, [(d - y, z) for d, z in p], x0, x1, 0.75), 0.12, 0.025)]
    if back:
        parts.append(f.place(chip(moulding(material, [(d - y, z) for d, z in p], -x1, -x0, 0.75), 0.12, 0.025), rot=(0, 0, 180)))
    parts.append(quad(material, [(x0, -y, TOP + 0.3), (x1, -y, TOP + 0.3), (x1, y, TOP + 0.3), (x0, y, TOP + 0.3)]))
    return parts


def low_wall(material, x0=-HALF, x1=HALF, broken=None):
    parts = []
    edge = (x0, 0, x1, 0.75)
    for back in (False, True):
        cut = [[(-x, z) for x, z in broken] if back else broken] if broken else ()
        parts.append(masonry(material, bond(x0, x1, 0, 0.75, (0.22, 0.29), (0.45, 0.85)), 0.19 if back else -0.19, back=back, fallen=cut, border=edge, rim=0.17))
    p = [(-0.185, 0.72), (-0.22, 0.74), (-0.228, 0.78), (-0.228, 0.82), (-0.2, LOW), (0.2, LOW), (0.228, 0.82), (0.228, 0.78), (0.22, 0.74), (0.185, 0.72)]
    end = x1 if not broken else 0.55
    parts.append(chip(moulding(material, p, x0, end, 0.95, gap=0.012, jitter=0.005), 0.18, 0.03))
    parts += [quad(material, [(x, y, z) for y, z in (p if x == x0 else p[::-1])]) for x in (x0, end)]
    return parts + closing(material, HALF, -0.19, 0.19, 0, 0.75)


def twins(material, x, z0=LOW, z1=SPRING, gone=None, impost=True):
    """Two little columns, one behind the other, under one impost block."""
    parts = []
    for k, y in enumerate((-0.115, 0.115)):
        col = colonnette(material, x, y, z0, z1 - 0.075, SHAFT, 9)
        if gone and k in gone:
            snap(col[0], *gone[k])
        parts += col
    if impost:
        parts.append(slab(material, [(z1 - 0.075, 0.16), (z1 - 0.05, 0.175), (z1 - 0.02, 0.2), (z1, 0.2)], cut=0.0, chips=0.3))
        f.place(parts[-1], (x, 0, 0), scale=(0.62, 1, 1))
    return parts


def jamb(material, side, z0=0.0, z1=TOP, width=0.2):
    """Half pier at the edge of a bay, a shaft engaged on its inner side."""
    x = side * (HALF - width / 2)
    parts = pile(material, width, 0.44, z0, z1, (0.3, 0.42), (0.5, 0.9), at=(x, 0), chips=0.12)
    edge = side * (HALF - width)
    for y in (-0.115, 0.115):
        parts += colonnette(material, edge, y, max(z0, 0.02) if z0 < 0.5 else z0, SPRING - 0.075, SHAFT * 0.95, 8)
    parts.append(slab(material, [(SPRING - 0.075, 0.2), (SPRING - 0.05, 0.21), (SPRING - 0.02, 0.235), (SPRING, 0.235)], cut=0.0, chips=0.2))
    f.place(parts[-1], (x, 0, 0), scale=(0.62, 1, 1))
    return parts


def arcade_plate(material, broken=(), n=3, w=1.3):
    pitch = 2 * w / n
    outline = [(-w, TOP), (-w, SPRING)]
    for k in range(n):
        c = -w + pitch * (k + 0.5)
        a = pitch / 2 - 0.07
        outline += [(c - a, SPRING)] + trefoil_arch(c, a, SPRING, 0.6, 5) + [(c + a, SPRING)]
    outline += [(w, SPRING), (w, TOP)]
    holes = [foils(-w + pitch * k, 3.06, 0.15, 4, math.pi / 4, 0.46, 4) for k in range(1, n)]
    return chip(plate(material, outline, 0.34, holes, 0.032, broken), 0.03, 0.016)


def cloister_bay():
    S = M("limestone")
    parts = low_wall(S) + jamb(S, -1, LOW) + jamb(S, 1, LOW)
    third = 2.6 / 3
    parts += twins(S, -third / 2) + twins(S, third / 2, gone={0: (LOW + 0.24, LOW + 0.72)})
    parts.append(arcade_plate(S))
    parts += cornice(S, -HALF, HALF)
    ob = gather(parts)
    stain(ob, damp(0.8, 0.6, (TOP + 0.4, 1.0, 0.45)))
    return done(ob, "cloister-bay")


def cloister_open():
    S = M("limestone")
    a = Arch(1.3, 1.12, 1.9)
    p = [(0.14, -0.2), (0.13, -0.225), (0.09, -0.225), (0.075, -0.2)] + arc(0.04, -0.15, 0.04, -60, -200, 4) + [(0.0, -0.09), (0.0, 0.09)]
    p += [(u, -y) for u, y in reversed(arc(0.04, -0.15, 0.04, -60, -200, 4))] + [(0.075, 0.2), (0.09, 0.225), (0.13, 0.225), (0.14, 0.2)]
    parts = [arch_loft(S, a, p, stones=7)]
    hole = a.outline(0.13, 1.9, 9)
    edge = (-HALF, 1.9, HALF, TOP)
    for back in (False, True):
        parts.append(masonry(S, bond(-HALF, HALF, 1.9, TOP, (0.26, 0.36), (0.4, 0.8)), 0.17 if back else -0.17, back=back, holes=[hole], border=edge))
    for side in (-1, 1):
        x = side * 1.4
        parts += pile(S, 0.2, 0.42, 0.2, 1.82, (0.34, 0.46), (0.5, 0.9), at=(x, 0), chips=0.16)
        # Springer: the arch leaves 6 cm of wall here, too little for a bond.
        parts.append(tint_faces(uv_box(f.box(S, (0.12, 0.33, TOP - 1.92), (side * 1.44, 0, (TOP + 1.92) / 2))), 0.2))
        for z0, z1, w in ((0, 0.2, 0.5), (1.82, 1.9, 0.5)):
            parts.append(chip(uv_box(f.box(S, (0.2, w * 0.9, z1 - z0), (x, 0, (z0 + z1) / 2), b=0.02, segments=1)), 0.2, 0.03))
    parts += closing(S, HALF, -0.17, 0.17, 1.9, TOP) + cornice(S, -HALF, HALF)
    ob = gather(parts)
    stain(ob, damp(0.8, 0.6, (TOP + 0.4, 1.0, 0.45)))
    return done(ob, "cloister-open")


def cloister_corner():
    S = M("limestone")
    parts = pile(S, 0.6, 0.6, 0, 0.26, (0.25, 0.27), (0.8, 1.0), chips=0.25)
    parts.append(slab(S, [(0.26, 0.3), (0.32, 0.25)], cut=0.0))
    parts += pile(S, 0.44, 0.44, 0.32, TOP, (0.32, 0.46), (0.6, 0.9), chips=0.12)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts += colonnette(S, sx * 0.215, sy * 0.215, 0.32, SPRING - 0.075, 0.05, 8)
    parts.append(slab(S, [(SPRING - 0.075, 0.25), (SPRING - 0.05, 0.26), (SPRING - 0.02, 0.292), (SPRING, 0.292)], cut=0.0, chips=0.3))
    parts.append(slab(S, [(TOP - 0.02, 0.22), (TOP + 0.07, 0.24), (TOP + 0.13, 0.3), (TOP + 0.22, 0.3), (TOP + 0.3, 0.24)], cut=0.0, chips=0.35))
    ob = gather(parts)
    stain(ob, damp(0.8, 0.6, (TOP + 0.4, 1.0, 0.45)))
    return done(ob, "cloister-corner")


def cloister_broken():
    S, R = M("limestone"), M("masonry")
    third = 2.6 / 3
    gap = ragged([(0.72, 0.95), (0.85, 0.5), (1.12, 0.36), (1.28, 0.44), (1.34, 0.95)], 0.05, 0.13)
    parts = low_wall(S, broken=gap)
    parts.append(core(R, lambda x, z: not inside(gap, x, z), -HALF, HALF, -0.17, 0.17, 0, 0.74, voxel=0.04, bite=0.05, triangles=260))
    parts += jamb(S, -1, LOW) + pile(S, 0.2, 0.42, 0.73, 1.52, (0.3, 0.36), (0.5, 0.9), at=(1.4, 0), chips=0.5)
    parts += twins(S, -third / 2) + twins(S, third / 2, gone={0: (LOW + 0.2, 9), 1: (LOW + 0.62, 9)}, impost=False)
    fallen = ragged([(0.0, 2.0), (-0.02, 2.55), (-0.4, 2.7), (-0.32, 3.1), (-0.75, 3.3), (-0.7, 3.9), (1.6, 3.9), (1.6, 2.0)], 0.06, 0.14)
    parts.append(arcade_plate(S, [fallen]))
    parts += cornice(S, -HALF, -0.8)
    parts += [quad(S, [(-0.8, -0.2, TOP), (-0.8, 0.2, TOP), (-0.8, 0.2, TOP + 0.28), (-0.8, -0.2, TOP + 0.28)])]
    for x, y, z, s in ((1.0, -0.5, 0.1, 0.3), (0.5, -0.62, 0.08, 0.22), (1.25, 0.42, 0.12, 0.34), (0.2, 0.5, 0.06, 0.18), (0.98, 0.02, 0.48, 0.24)):
        q = rock(S, (s * 1.5, s, s * 0.7), 2)
        parts.append(f.place(q, (x, y, z), (random.uniform(-16, 16), random.uniform(-16, 16), random.uniform(0, 180))))
    # The lost shaft rolled along the wall.
    parts.append(f.place(f.lathe(S, [(0, 0), (SHAFT, 0.01), (SHAFT, 0.62), (0, 0.66)], 9), (-0.35, -0.42, 0.05), (90, 0, 74)))
    ob = gather(parts)
    # Colonnettes of the ruined side ended above the break: drop the crumbs.
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    loose = [q for q in bm.faces if q.calc_center_median().z > 1.56 and q.calc_center_median().x > 0.2]
    bmesh.ops.delete(bm, geom=loose, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    stain(ob, damp(0.9, 0.65, (TOP + 0.4, 1.6, 0.5)))
    return done(ob, "cloister-broken")


# -------------------------------------------------------------------- screen
def screen():
    """Stone screen closing the choir: blind panels below, open tracery and
    rusted bars above, a cresting of leaves. The east corner is smashed."""
    S, I = M("limestone"), M("rust")
    w, foot, spring, top = 1.75, 1.2, 2.95, 3.95
    parts = []
    base = [(-0.3, 0), (-0.3, 0.16), (-0.27, 0.2), (-0.22, 0.24), (-0.2, 0.28)]
    rail = [(-0.2, 1.04), (-0.215, 1.05), (-0.25, 1.1), (-0.25, 1.15), (-0.2, foot), (0.0, foot)]
    for turn in (0, 180):
        parts += [f.place(chip(moulding(S, p, -w, w, 0.85), 0.14, 0.025), rot=(0, 0, turn)) for p in (base, rail)]
        # Blind panels: a pierced slab in front of a dark ground.
        n, pitch = 5, 2 * w / 5
        holes = []
        for k in range(n):
            c, a = -w + pitch * (k + 0.5), pitch / 2 - 0.06
            holes.append([(c - a, 0.36)] + [(c - a, 0.72)] + trefoil_arch(c, a, 0.72, 0.27, 5) + [(c + a, 0.72), (c + a, 0.36)])
        panel = plate(S, [(-w, 0.24), (w, 0.24), (w, 1.08), (-w, 1.08)], 0.08, holes, 0.018, y=-0.16)
        parts.append(f.place(chip(panel, 0.03, 0.014), rot=(0, 0, turn)))
        parts.append(f.place(quad(S, [(-w, -0.115, 0.24), (w, -0.115, 0.24), (w, -0.115, 1.08), (-w, -0.115, 1.08)]), rot=(0, 0, turn)))
    # Solid ends: one of them is the jamb of the passage into the choir.
    ends = [[(-0.293, 0), (0.293, 0), (0.293, 0.155), (0.263, 0.195), (0.21, 0.236), (-0.21, 0.236), (-0.263, 0.195), (-0.293, 0.155)],
            [(-0.198, 0.23), (0.198, 0.23), (0.198, 0.66), (-0.198, 0.66)], [(-0.198, 0.67), (0.198, 0.67), (0.198, 1.05), (-0.198, 1.05)],
            [(-0.196, 1.045), (0.196, 1.045), (0.243, 1.1), (0.243, 1.15), (0.196, 1.194), (-0.196, 1.194), (-0.243, 1.15), (-0.243, 1.1)]]
    for s in (-1, 1):
        for o in ends:
            # Dense: the corners are buried in the panels, only the middle sees light.
            block = f.dense(f.prism(S, o, 0.055, b=0), 0.11)
            parts.append(tint_faces(chip(uv_box(f.place(block, (s * (w - 0.0305), 0, 0), (0, 0, 90))), 0.12, 0.012), random.random() * 0.25))
    # Three open lights under small roundels.
    n, pitch = 3, (2 * w - 0.16) / 3
    lights, eyes = [], []
    for k in range(n):
        c, a = -w + 0.08 + pitch * (k + 0.5), pitch / 2 - 0.06
        lights.append([(c - a, foot + 0.03), (c - a, spring)] + trefoil_arch(c, a, spring, 0.62, 6) + [(c + a, spring), (c + a, foot + 0.03)])
        if k:
            eyes.append(foils(c - pitch / 2, 3.62, 0.17, 4, math.pi / 4, 0.46, 5))
    gap = ragged([(1.02, 4.3), (0.9, 3.5), (1.12, 3.05), (0.98, 2.7), (1.35, 2.5), (1.62, 2.05), (1.9, 1.85), (1.9, 4.3)], 0.07, 0.17)
    body = plate(S, [(-w, foot - 0.02), (w, foot - 0.02), (w, top), (-w, top)], 0.26, [*lights, *eyes], 0.045, [gap])
    parts.append(chip(body, 0.03, 0.02))
    # Buttress shafts with pinnacles on the mullions.
    for x, z1 in ((-w + 0.08, 4.4), (-w + 0.08 + pitch, 4.4), (-w + 0.08 + 2 * pitch, 3.35)):
        for y in (-0.17, 0.17):
            parts.append(chip(uv_box(f.box(S, (0.1, 0.12, min(z1, 3.98) - foot), (x + (0.0 if x > -1.6 else 0.02), y, (foot + min(z1, 3.98)) / 2), b=0.022, segments=1)), 0.2, 0.02))
        if z1 > 4:
            for y in (-0.17, 0.17):
                parts.append(chip(f.place(f.lathe(S, [(0.075, 3.96), (0.085, 4.0), (0.055, 4.03), (0.012, 4.32), (0.03, 4.35), (0.0, 4.4)], 4, smooth=20), (x + (0.0 if x > -1.6 else 0.02), y, 0), (0, 0, 0)), 0.1, 0.02))
    # Cornice and its cresting of leaves.
    end = 0.88
    crest = [(-0.13, 3.86), (-0.15, 3.88), (-0.2, 3.95), (-0.2, 4.03), (-0.14, 4.08), (0.14, 4.08), (0.2, 4.03), (0.2, 3.95), (0.15, 3.88), (0.13, 3.86)]
    parts.append(chip(moulding(S, crest, -w, end, 0.8), 0.14, 0.025))
    parts += [quad(S, [(x, y, z) for y, z in (crest if x < 0 else crest[::-1])]) for x in (-w, end)]
    x = -w + 0.17
    while x < end - 0.1:
        if random.random() > 0.16:
            h = random.uniform(0.24, 0.3)
            leaf = f.prism(S, [(x - 0.09, 4.06), (x + 0.09, 4.06), (x + 0.045, 4.12), (x + 0.1, 4.19), (x + 0.03, 4.2), (x + 0.015, 4.07 + h), (x - 0.02, 4.06 + h), (x - 0.03, 4.2), (x - 0.1, 4.18), (x - 0.045, 4.12)],
                           0.09, b=0.022, segments=1)
            parts.append(chip(uv_box(leaf), 0.2, 0.02))
        x += 0.235
    # Iron bars let into the stone, some forced apart, some gone.
    for k in range(len(lights)):
        c, a = -w + 0.08 + pitch * (k + 0.5), pitch / 2 - 0.06
        for z in (1.62, 2.72):
            if k < 2 or z < 2:
                parts.append(f.tube(I, [(c - a - 0.03, 0, z), (c, random.uniform(-0.015, 0.015), z + random.uniform(-0.01, 0.01)), (c + a + 0.03, 0, z)], 0.012, 5))
        for i in range(6):
            x = c - a + (i + 0.5) * 2 * a / 6
            if k == 2 and i > 2:
                continue
            bend = 0.0 if k != 1 or i not in (2, 3) else (-0.1 if i == 2 else 0.12)
            head = 3.42 - 0.9 * abs(x - c) if k < 2 else random.uniform(1.7, 2.5)
            if k == 1 and i == 4:
                continue
            pts = [(x, 0.012, foot), (x + bend * 0.6, 0.012 + abs(bend) * 0.3, 1.75), (x + bend, 0.012 + abs(bend) * 0.4, 2.15), (x + bend * 0.5, 0.012, 2.6), (x, 0.012, head)]
            parts.append(f.tube(I, [q for q in pts if q[2] <= head + 0.01], 0.0095, 5))
    for x, y, s in ((1.45, -0.52, 0.26), (1.2, 0.5, 0.2)):
        q = rock(S, (s * 1.5, s, s * 0.8), 2)
        parts.append(f.place(q, (x, y, s * 0.3), (10, -8, random.uniform(0, 180))))
    ob = gather(parts)
    stain(ob, damp(0.7, 0.6, (4.5, 1.4, 0.35)))
    return done(ob, "screen", ao=0.4)


PROPS = {
    "cloister-bay": cloister_bay,
    "cloister-open": cloister_open,
    "cloister-corner": cloister_corner,
    "cloister-broken": cloister_broken,
    "screen": screen,
}
