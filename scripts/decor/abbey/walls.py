# Outer walls of the aisles, west portal, rose, gable and buttresses.
#
# Aisle walls: 5 m modules, inner face at y = 0 looking toward -Y, 0.8 thick
# toward +Y. Each edge carries one half of an attached shaft.
import math, random
import bmesh
from mathutils import Vector
import forge as f
from carving import capital as leafy
from nave import BASE, closing, damp, turned, window
from stone import (Arch, M, arc, arch_loft, bond, chip, cluster, core, done, foils, gather, inside, leaded, loft, masonry,
                   moulding, quad, ragged, rock, stain, uv_box)

NEEDS = ("carving", "nave")
TAU = math.pi * 2
HALF, TOP, DEEP = 2.5, 7.2, 0.8


def respond(material, spring=4.4):
    """Half shafts at both edges, from the floor to the springing of the
    aisle vault: base, drums, leaf capital, abacus that carries the ribs."""
    m = [(0, -0.1, 0.125, 7, -90), (0.185, -0.01, 0.065, 5, 0)]
    out = []
    end = spring - 0.42
    for side in (1, -1):
        rings, tones, joints = [], [], []

        def ring(z, g, dx=0.0):
            pts = cluster(m, g, ends=(-90, 60))
            rings.append([Vector((-side * HALF + side * max(0, x + dx), min(y, 0.04), z)) for x, y in pts])

        z = 0.36
        for h, g in BASE:
            if rings:
                tones.append(0.1)
            ring(z + h, g * 0.9)
        z += BASE[-1][0]
        n = 6
        for k in range(n):
            a, b = z + (end - z) * k / n, z + (end - z) * (k + 1) / n
            joints.append(len(tones))
            tones.append(0)
            dx = random.uniform(-0.003, 0.003)
            ring(a + 0.005, 0, dx)
            tones.append(random.random() * 0.25)
            ring(b - 0.005, 0, dx)
        s = loft(material, rings, closed=False, smooth=42, tones=tones, joints=set(joints), flip=side < 0)
        out.append(chip(s, 0.04, 0.016))
        turn = lambda b: b if side > 0 else -180 - b
        out.append(leafy(material, [m[0], m[1], (-0.185, -0.01, 0.065, 5, 180)], end, end + 0.29, [
            dict(bearing=turn(-62), r=0.215, z0=end + 0.02, z1=end + 0.28, width=0.085, out=0.07),
            dict(bearing=turn(-14), r=0.235, z0=end + 0.02, z1=end + 0.28, width=0.075, out=0.05),
            dict(bearing=turn(-38), r=0.17, z0=end + 0.02, z1=end + 0.2, width=0.08, out=0.06, curl=False),
        ], [(0, 0.024), (0.08, 0.024), (0.12, 0.004), (0.7, 0.012), (1, 0.06)], voxel=0.0105, triangles=520,
            at=(-side * HALF, 0), cut=[((0, 0, 0), (-side, 0, 0)), ((0, 0.03, 0), (0, 1, 0))]))
        # Plinth and abacus: the same broken octagon, one low, one high.
        for levels, w, d, c in (((0, 0.2, 0.215, 0.345, 0.36), (0.34, 0.34, 0.32, 0.32, 0.3), 0.0, 0.1),
                                ((end + 0.28, end + 0.31, end + 0.345, end + 0.4, end + 0.42), (0.27, 0.285, 0.335, 0.335, 0.32), 0.05, 0.11)):
            shell_ = [[Vector((-side * HALF, -s - d, h)), Vector((-side * (HALF - s + c), -s - d, h)),
                       Vector((-side * (HALF - s), -s - d + c, h)), Vector((-side * (HALF - s), 0.03, h))] for h, s in zip(levels, w)]
            out.append(chip(loft(material, shell_, closed=False, cap=(True, True), smooth=30, flip=side < 0), 0.25, 0.025))
    return out


def shell(material, holes=((), ()), fallen=None, z1=TOP, footing=True, worn=0.1, open_foot=None):
    """Both faces of an aisle wall with footings. open_foot: half width left
    free at the ground, for a door."""
    edge = (-HALF, 0, HALF, z1)
    inner = bond(-HALF, HALF, 0.0, z1, (0.3, 0.44), (0.5, 1.05))
    outer = bond(-HALF, HALF, 0.0, z1, (0.38, 0.54), (0.7, 1.4))
    parts = [masonry(material, inner, 0.0, holes=holes[0], fallen=[fallen] if fallen else (), border=edge, worn=worn),
             masonry(material, outer, DEEP, back=True, holes=holes[1], fallen=[turned(fallen)] if fallen else (), border=edge, worn=worn)]
    if footing:
        spans = [(-HALF, HALF)] if not open_foot else [(-HALF, -open_foot), (open_foot, HALF)]
        parts += footings(material, spans)
    return parts


def footings(material, spans, chips=0.15):
    parts = []
    for x0, x1 in spans:
        parts.append(chip(moulding(material, [(-0.075, 0), (-0.075, 0.26), (-0.06, 0.29), (0, 0.335)], x0, x1, 0.8), chips, 0.03))
        o = moulding(material, [(-0.1, 0), (-0.1, 0.52), (-0.08, 0.56), (0, 0.66)], -x1, -x0, 0.95)
        parts.append(chip(f.place(o, (0, DEEP, 0), (0, 0, 180)), chips, 0.03))
    return parts


def cap_wall(material, z1=TOP):
    return closing(material, HALF, 0, DEEP, 0, z1) + [
        quad(material, [(-HALF, 0, z1), (HALF, 0, z1), (HALF, DEEP, z1), (-HALF, DEEP, z1)])]


def band(material, z, h=0.15, out=0.08, x0=-HALF, x1=HALF, back=False):
    p = [(0.0, z), (-0.02, z), (-0.035, z + 0.2 * h), (-0.055, z + 0.4 * h), (-out, z + 0.48 * h), (-out, z + 0.8 * h), (0.0, z + h)]
    b = moulding(material, p, x0, x1, 0.9)
    if back:
        f.place(b, (0, DEEP, 0), (0, 0, 180))
    return chip(b, 0.1, 0.02)


LANCET = dict(a=0.85, h=1.35, z=4.35)


def wall_window():
    S = M("limestone")
    arch = Arch(**LANCET)
    parts = window(S, arch, 2.6, 0.0, DEEP, 0.44, ("glass", "glass.amber"), left=0.38, splay=0.3, out=0.2, stones=6)
    parts += shell(S, ([arch.outline(0.415, 2.3, 9)], [arch.outline(0.225, 2.44, 9)]))
    parts += respond(S) + cap_wall(S)
    parts += [band(S, 2.02), band(S, 2.12, back=True)]
    ob = gather(parts)
    stain(ob, damp(1.1, 0.7, (TOP + 0.4, 2.6, 0.5)))
    return done(ob, "wall-window")


def trefoil_arch(cx, half, z, rise, n=5):
    """Trefoil head, from its left springing to its right one."""
    r = half * 0.62
    low, high = (cx - half + r, z + r * 0.35), (cx, z + rise - r * 0.95)
    # The lobes meet in a cusp: where their circles cross, on the outer side.
    dx, dz = high[0] - low[0], high[1] - low[1]
    d = math.hypot(dx, dz)
    h = math.sqrt(max(0.0, r * r - d * d / 4))
    px, pz = (low[0] + high[0]) / 2 - dz / d * h, (low[1] + high[1]) / 2 + dx / d * h
    a = math.degrees(math.atan2(pz - low[1], px - low[0]))
    b = math.degrees(math.atan2(pz - high[1], px - high[0])) % 360
    # The side lobe leaves the jamb where its circle does.
    foot = 180 + math.degrees(math.asin(0.35))
    left = arc(*low, r, foot, a, n)
    return left + arc(*high, r, b, 180 - b, n + 2)[1:-1] + [(2 * cx - x, zz) for x, zz in reversed(left)]


def colonnette(material, x, y, z0, z1, r, sides=9, order=(0.055, 0.1)):
    """Little column: base, shaft, bell and square abacus."""
    base, cap = order
    # Closed at both ends: that is how the lathe knows its outside.
    p = [(0, z0), (r * 1.55, z0), (r * 1.62, z0 + base * 0.25), (r * 1.4, z0 + base * 0.45), (r * 1.18, z0 + base * 0.7), (r * 1.25, z0 + base * 0.85), (r, z0 + base)]
    p += [(r * 0.98, z1 - cap * 1.55), (r * 1.22, z1 - cap * 1.5), (r * 1.22, z1 - cap * 1.38), (r, z1 - cap * 1.3), (r * 1.08, z1 - cap * 0.9), (r * 1.6, z1 - cap * 0.4),
          (0, z1 - cap * 0.4)]
    parts = [f.place(f.lathe(material, p, sides, smooth=45), (x, y, 0))]
    # Curled leaves reduced to four knobs under the corners of the abacus.
    for b in (45, 135, 225, 315):
        a = math.radians(b + random.uniform(-6, 6))
        k = f.lathe(material, [(0, -1), (0.8, -0.5), (0.95, 0.2), (0, 1)], 5, smooth=70)
        parts.append(f.place(k, (x + math.cos(a) * r * 1.45, y + math.sin(a) * r * 1.45, z1 - cap * 0.62), scale=r * random.uniform(0.32, 0.45)))
    parts.append(f.box(material, (r * 3.5, r * 3.5, cap * 0.42), (x, y, z1 - cap * 0.21), b=0.008, segments=1))
    parts.append(f.box(material, (r * 3.4, r * 3.4, base * 0.6), (x, y, z0 + base * 0.12), b=0.006, segments=1))
    return parts


def snap(ob, z0, z1):
    """Break a column between two heights, leaving two slanted stumps."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for z, no in ((z0, (0.2, 0.1, 1)), (z1, (-0.15, 0.2, 1))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=no)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if z0 < q.calc_center_median().z < z1 and
                               min(v.co.z for v in q.verts) > z0 - 0.05 and max(v.co.z for v in q.verts) < z1 + 0.05], context="FACES")
    bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if len(e.link_faces) == 1], sides=16)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def wall_blind():
    S = M("limestone")
    parts = shell(S) + respond(S) + cap_wall(S)
    n, x0, x1 = 4, -2.12, 2.12
    pitch = (x1 - x0) / n
    seat, spring, crown = 0.46, 1.86, 2.78
    # Bench along the foot of the wall.
    parts.append(chip(moulding(S, [(-0.4, 0), (-0.4, 0.36), (-0.44, 0.375), (-0.44, seat - 0.02), (-0.42, seat), (0, seat)], x0, x1, 1.05), 0.2, 0.03))
    parts += [quad(S, [(x0, 0, 0), (x0, -0.4, 0), (x0, -0.42, seat), (x0, 0, seat)]), quad(S, [(x1, -0.4, 0), (x1, 0, 0), (x1, 0, seat), (x1, -0.42, seat)])]
    outline = [(x0, crown + 0.02), (x0, spring)]
    for k in range(n):
        c = x0 + pitch * (k + 0.5)
        outline += [(c - pitch / 2 + 0.085, spring)] + trefoil_arch(c, pitch / 2 - 0.085, spring, 0.72, 5) + [(c + pitch / 2 - 0.085, spring)]
    outline += [(x1, spring), (x1, crown + 0.02)]
    plate = f.prism(S, outline, 0.17, (0, -0.075, 0), b=0.028, segments=1)
    parts.append(chip(uv_box(plate), 0.06, 0.018))
    parts.append(band(S, crown, 0.16, 0.24, x0 - 0.02, x1 + 0.02))
    for k in range(n + 1):
        column = colonnette(S, x0 + pitch * k, -0.13, seat, spring, 0.052)
        if k == 1:
            # One shaft was torn away: its base and its capital remain.
            snap(column[0], seat + 0.17, spring - 0.33)
        parts += column
    ob = gather(parts)
    stain(ob, damp(1.2, 0.75, (TOP + 0.3, 3.0, 0.6)))
    return done(ob, "wall-blind")


def circle(cx, cz, r, n=20):
    return [(cx + r * math.cos(TAU * k / n), cz + r * math.sin(TAU * k / n)) for k in range(n)]


def wall_door():
    S = M("limestone")
    arch = Arch(1.0, 1.4, 1.5)
    p = [(0.5, 0.0), (0.49, -0.055), (0.45, -0.07), (0.41, -0.05), (0.4, 0.0), (0.33, 0.0)]
    p += arc(0.275, 0.05, 0.055, -50, -215, 4)
    p += [(0.215, 0.115), (0.2, 0.17), (0.12, 0.175)] + arc(0.06, 0.23, 0.058, -45, -215, 4)
    p += [(0.0, 0.3), (0.0, 0.42), (0.06, 0.425), (0.075, 0.6)] + arc(0.17, 0.66, 0.06, 200, 60, 4) + [(0.24, 0.7), (0.3, DEEP)]
    parts = [arch_loft(S, arch, p, base=0.0, stones=6)]
    # Oculus over the door.
    oz, r = 4.95, 0.62
    parts += shell(S, ([arch.outline(0.49, -0.1, 9), circle(0, oz, r + 0.2)], [arch.outline(0.29, -0.1, 9), circle(0, oz, r + 0.12)]), open_foot=1.42)
    section = [(r + 0.22, 0.0), (r + 0.2, -0.04), (r + 0.13, -0.045), (r + 0.1, 0.0), (r + 0.07, 0.05), (r, 0.3), (r, 0.52), (r + 0.13, DEEP)]
    rings = [[Vector((q * math.cos(TAU * k / 18), y, oz + q * math.sin(TAU * k / 18))) for q, y in section] for k in range(19)]
    parts.append(loft(S, rings, closed=False, smooth=40, flip=True, tones=[random.random() * 0.2 for _ in range(18)]))
    six = foils(0, oz, r - 0.05, 6, math.pi / 6, lobe=0.36, n=5)
    parts.append(uv_box(f.prism(S, circle(0, oz, r + 0.02), 0.13, (0, 0.41, 0), b=0.025, segments=1, holes=[six])))
    parts += leaded([six], 0.41, ("glass", "glass.amber"), 0.4, bars=0)
    parts += respond(S) + cap_wall(S)
    parts.append(chip(uv_box(f.box(S, (2.3, 0.86, 0.05), (0, 0.4, 0.0), b=0.02)), 0.3, 0.02))
    ob = gather(parts)
    stain(ob, damp(1.1, 0.7, (TOP + 0.4, 2.6, 0.5)))
    return done(ob, "wall-door")


def wall_breach():
    S, R = M("limestone"), M("masonry")
    fallen = ragged([(-1.28, -0.4), (-1.3, 0.5), (-1.12, 1.1), (-1.38, 1.7), (-1.05, 2.3), (-0.55, 2.75), (-0.2, 3.25), (0.4, 3.1), (0.85, 2.6),
                     (1.35, 2.2), (1.2, 1.5), (1.42, 0.9), (1.24, 0.4), (1.3, -0.4)], 0.13, 0.17)
    parts = shell(S, fallen=fallen, worn=0.2, footing=False)
    parts.append(core(R, lambda x, z: not inside(fallen, x, z), -HALF, HALF, 0, DEEP, 0.0, 4.6, voxel=0.05, bite=0.08, triangles=1300))
    parts += footings(S, ((-HALF, -1.55), (1.6, HALF)), 0.2)
    parts += respond(S) + cap_wall(S)
    # Stones that came down, pushed aside: the way through stays clear.
    for k in range(17):
        side = random.choice((-1, 1))
        s = random.uniform(0.12, 0.4)
        y = random.choice((random.uniform(-0.75, 0.0), random.uniform(0.0, 0.8), random.uniform(0.8, 1.45)))
        x = side * (random.uniform(1.12, 1.75) if s > 0.2 else random.uniform(0.4, 1.7))
        if s < 0.2:
            s *= 0.75
        q = rock(R if k % 3 == 0 else S, (s * random.uniform(1.1, 1.7), s, s * random.uniform(0.65, 0.95)), 2)
        f.place(q, rot=(random.uniform(-20, 20), random.uniform(-20, 20), random.uniform(0, 360)))
        low = min(v.co.z for v in q.data.vertices)
        parts.append(f.place(q, (x, y, -low - 0.02)))
    ob = gather(parts)
    stain(ob, damp(1.0, 0.7, (TOP + 0.4, 2.6, 0.5)))
    return done(ob, "wall-breach")


PROPS = {
    "wall-window": wall_window,
    "wall-blind": wall_blind,
    "wall-door": wall_door,
    "wall-breach": wall_breach,
}
