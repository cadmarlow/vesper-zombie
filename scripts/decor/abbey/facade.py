# Dress for the plain outer walls: a bay of blind arcades with its niche and
# corbel table, and the string course that runs along the high walls.
#
# Wall pieces: the wall is the plane y = 0, everything stands out toward -Y.
import math, random
import bmesh
import numpy as np
from mathutils import Vector
import clay
import forge as f
from nave import damp
from portal import column_saint
from relief import eaten, flat
from stone import (Arch, M, arch_loft, bond, chip, core, done, gather, inside, loft, masonry, moulding, noise_at, quad, ragged,
                   stain, tint_faces, uv_box)

NEEDS = ("nave", "portal", "relief", "walls", "carving", "joinery")
HALF, FACE = 2.25, -0.17


def eroded_band(x0, x1, profile, triangles, seed, lost=(), voxel=0.0115, flush=True, worn=1.0):
    """Length of moulding eaten by the weather. profile: (y, z) points, wall
    side included. lost: (x0, x1, how deep) of the stretches that broke off.
    flush: both ends keep the exact profile, so that lengths meet."""
    ys, zs = [q[0] for q in profile], [q[1] for q in profile]
    g = clay.Grid((x0 - 0.03, min(ys) - 0.03, min(zs) - 0.03), (x1 + 0.03, max(ys) + 0.005, max(zs) + 0.03), voxel)
    p = g.p
    x = p[..., 0]
    d = flat(p[..., 1], p[..., 2], profile)
    end = np.clip(np.minimum(x - x0, x1 - x) / 0.12, 0, 1) if flush else 1.0
    n = clay.fbm(p * 5.5, 3, seed)
    d = d + end * worn * (0.004 + 0.012 * np.clip(n + 0.1, 0, 1) + eaten(p, seed + 2, 1.2))
    for a, b, deep in lost:
        # The bed of the lost stones: a rough slope left in the wall.
        inner = np.minimum(x - a, b - x) + 0.05 * clay.fbm(p * 8, 3, seed + 5)
        bed = -(p[..., 1] - max(ys)) - (1 - deep) * (max(ys) - min(ys)) + 0.05 * clay.fbm(p * 13, 3, seed + 7)
        d = clay.smax(d, np.minimum(inner * 1.5, bed + 0.0), 0.006)
    # Joints between the stones.
    count = max(1, round((x1 - x0) / 0.75))
    for i in range(1, count):
        c = x0 + (x1 - x0) * i / count
        d = clay.smax(d, 0.013 - np.abs(x - c) - 0.25 * np.clip(-d, 0, 0.03), 0.003)
    d = np.maximum(d, np.maximum(x0 - x, x - x1))
    return uv_box(clay.reduce(g.mesh(d, M("limestone")), triangles, angle=50))


STRING = [(0.03, 0.0), (-0.012, 0.0), (-0.03, 0.03), (-0.045, 0.07), (-0.085, 0.085), (-0.125, 0.1), (-0.14, 0.13), (-0.135, 0.165), (0.03, 0.245)]


def string_course():
    random.seed("string-course")
    ob = eroded_band(-1.25, 1.25, STRING, 620, 3.0, lost=((-0.42, 0.18, 0.35), (0.78, 1.04, 0.5)))
    stain(ob, lambda c: 0.55 * max(0, 0.5 + 1.3 * noise_at(c.x * 2.3, c.y * 3, c.z * 6)) * (1 if c.z < 0.12 else 0.6))
    return done(ob, "string-course", ao=0.25, ground=False)


def shaft(S, x, z0, z1, r, gone=None):
    """Colonnette for a wall seen from afar: the front half only, base and
    capital in one turning. gone: heights between which it broke off."""
    foot = [(0.0, 0.0), (1.75, 0.0), (1.8, 0.035), (1.3, 0.07), (1.35, 0.085), (1.0, 0.105)]
    head = [(1.0, -0.23), (1.22, -0.215), (1.0, -0.185), (1.12, -0.12), (1.7, -0.065)]
    runs = [[(r * k, z0 + z) for k, z in foot] + [(r, gone[0]), (0, gone[0] + 0.05)], [(0, gone[1] - 0.06), (r, gone[1])] + [(r * k, z1 + z) for k, z in head]] if gone else \
           [[(r * k, z0 + z) for k, z in foot] + [(r * k, z1 + z) for k, z in head]]
    parts = [uv_box(f.place(f.lathe(S, run, 6, smooth=45, arc=210), (x, FACE - 0.03, 0), (0, 0, 165))) for run in runs]
    for o in parts:
        # Half a turning has no inside to tell the lathe which way is out.
        if sum(q.normal.y * q.area for q in o.data.polygons) > 0:
            o.data.flip_normals()
    parts.append(uv_box(f.box(S, (r * 3.6, r * 3.6, 0.068), (x, FACE - 0.03, z1 - 0.033), b=0)))
    return parts


def lancet_bay(S, x, arch, base, back, r=0.05, broken=False):
    """Blind lancet: moulded frame, shafts, and the wall set back in it."""
    p = [(0.13, FACE), (0.12, FACE - 0.036), (0.07, FACE - 0.03), (0.05, FACE), (0.0, back)]
    parts = [f.place(arch_loft(S, arch, p, stones=4, base=base, jamb=2.0), (x, 0, 0))]
    edge = (-arch.a - 0.06, base - 0.02, arch.a + 0.06, arch.z + arch.h + 0.02)
    rear = masonry(S, bond(edge[0], edge[2], edge[1], edge[3], (0.42, 0.6), (0.5, 0.95)), back, border=edge, chips=0.05, worn=0.06)
    parts.append(f.place(rear, (x, 0, 0)))
    for s in (-1, 1):
        parts += shaft(S, x + s * (arch.a + 0.035), base, arch.z, r, (base + 0.33, arch.z - 0.42) if broken and s > 0 else None)
    return parts


def shown(ob, high):
    """Drop what nobody sees of a buttress stone: its back, and its upper bed
    when it lies above the eye."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    y = max(v.co.y for v in bm.verts)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if (high and q.normal.z > 0.9) or q.calc_center_median().y > y - 0.03], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def facade_bay():
    random.seed("facade-bay")
    S, R = M("limestone"), M("masonry")
    parts = []
    # Half buttresses at both edges: two bays side by side make a whole one.
    steps = [(0.0, 1.0, 0.42, 0.3), (1.0, 3.95, 0.36, 0.26), (3.95, 7.0, 0.27, 0.22)]
    for s in (-1, 1):
        for i, (z0, z1, deep, wide) in enumerate(steps):
            z, k = z0, 0
            while z < z1 - 0.05:
                h = min(random.uniform(0.32, 0.46), z1 - z)
                if z1 - z - h < 0.2:
                    h = z1 - z
                w = wide + (0.0 if k % 2 else 0.05)
                o = shown(chip(f.box(S, (w, deep, h - 0.008), b=0.013, segments=1), 0.2, 0.035), z > 1.8)
                tint_faces(uv_box(o), random.random() ** 1.6 * 0.3)
                parts.append(f.place(o, (s * (HALF - w / 2), -deep / 2 + random.uniform(-0.004, 0.004), z + h / 2)))
                z, k = z + h, k + 1
            # Mortar behind the joints.
            fill = f.box(S, (wide - 0.024, deep - 0.012, z1 - z0), (s * (HALF - wide / 2), -deep / 2 + 0.006, (z0 + z1) / 2), b=0)
            parts.append(tint_faces(uv_box(fill), 0.6))
            # Weathering stone.
            low = steps[i + 1][2] if i < 2 else 0.02
            tall = 0.26 if i < 2 else 0.62
            ring = [(-deep - 0.045, z1), (-deep - 0.045, z1 + 0.05), (-low, z1 + tall), (0.0, z1 + tall), (0.0, z1)]
            a, b = sorted((s * HALF, s * (HALF - wide - 0.07)))
            cap = loft(S, [[Vector((x, y, z)) for y, z in ring] for x in (a, (a + b) / 2, b)], cap=(True, True), smooth=30, flip=True)
            parts.append(chip(uv_box(cap), 0.3, 0.035))
    # Lower register: three blind lancets on a bench-like plinth.
    inner = HALF - 0.24
    low = [Arch(0.44, 0.62, 2.72) for _ in range(3)]
    spots = [-1.24, 0.0, 1.24]
    tall = Arch(0.4, 0.62, 5.95)
    niche = Arch(0.42, 0.56, 5.9)
    holes = [[(x + c, z) for x, z in a.outline(0.1, 1.24, 6)] for a, c in zip(low, spots)]
    holes += [[(x + c, z) for x, z in tall.outline(0.1, 4.45, 6)] for c in (-1.24, 1.24)] + [niche.outline(0.12, 4.6, 6)]
    top = 7.75
    fallen = ragged([(0.55, 8.9), (0.7, 7.62), (1.15, 7.42), (1.55, 7.5), (2.05, 7.3), (2.6, 7.42), (2.6, 8.9)], 0.1, 0.17)
    parts.append(masonry(S, bond(-inner, inner, 0.9, top, (0.32, 0.46), (0.5, 1.05)), FACE, holes=holes, fallen=[fallen], border=(-inner, 0.9, inner, top), rim=0.15))
    parts.append(core(R, lambda x, z: not inside(fallen, x, z), -0.1, HALF, FACE + 0.02, 0.02, 6.9, 8.4, voxel=0.045, bite=0.06, triangles=340))
    parts.append(chip(moulding(S, [(-0.3, 0), (-0.3, 0.78), (-0.27, 0.83), (-0.235, 0.87), (-0.23, 0.92), (FACE + 0.02, 0.98)], -inner, inner, 0.82), 0.16, 0.035))
    for k, (a, c) in enumerate(zip(low, spots)):
        parts += lancet_bay(S, c, a, 1.24, -0.025, broken=k == 2)
    for c in (-1.24, 1.24):
        parts += lancet_bay(S, c, tall, 4.45, -0.025, 0.045)
    # Sills: they carry the shafts and close the openings from below.
    for x0, x1, z in ((-inner, inner, 1.24), (-1.8, -0.68, 4.45), (0.68, 1.8, 4.45)):
        sill = [(FACE + 0.01, z - 0.17), (FACE - 0.05, z - 0.13), (FACE - 0.13, z - 0.06), (FACE - 0.13, z - 0.006), (-0.02, z + 0.014)]
        parts.append(chip(moulding(S, sill, x0, x1, 0.95), 0.12, 0.03))
        for x, side in ((x0, 1), (x1, -1)):
            parts.append(quad(S, [(x, y, h) for y, h in ([(FACE + 0.01, z + 0.01)] + sill[:-1])[::side]]))
    # Niche: shallow shell, bracket, headless saint, gable over it.
    frame = [(0.14, FACE), (0.135, FACE - 0.05), (0.08, FACE - 0.06), (0.0, FACE + 0.01), (-0.05, -0.03)]
    parts.append(arch_loft(S, niche, frame, stones=4, base=4.6, jamb=0.7))
    parts.append(tint_faces(f.dense(quad(S, [(-0.42, -0.028, 4.58), (0.42, -0.028, 4.58), (0.42, -0.028, 6.5), (-0.42, -0.028, 6.5)]), 0.5), 0.3))
    bracket = [(0.0, 4.22), (0.07, 4.27), (0.1, 4.36), (0.19, 4.44), (0.24, 4.5), (0.26, 4.53), (0.26, 4.6), (0.0, 4.62)]
    parts.append(chip(uv_box(f.lathe(S, bracket, 10, at=(0, FACE + 0.06, 0), smooth=35)), 0.25, 0.03))
    for s in (-1, 1):
        parts.append(chip(uv_box(f.box(S, (0.19, 0.16, 0.1), (s * 0.485, FACE + 0.005, 4.555), b=0.012, segments=1)), 0.3, 0.03))
    parts.append(f.place(column_saint(S, 0, 0, 0, 1.36, 11.0, True, 560), (0, FACE - 0.03, 4.6)))
    for s in (-1, 1):
        # Raking moulding of the gable, one stone per side is gone.
        a, b = Vector((s * 0.66, 0, 6.02)), Vector((0, 0, 6.98))
        d = b - a
        for i in range(3):
            if (s, i) == (1, 2):
                continue
            m = a + d * ((i + 0.5) / 3)
            o = chip(f.box(S, (d.length / 3 - 0.012, 0.16, 0.105), b=0.018, segments=1), 0.3, 0.03)
            parts.append(f.place(uv_box(o), (m.x, FACE - 0.07, m.z), (0, -math.degrees(math.atan2(d.z, d.x)), 0)))
    # String courses, corbel table, and what is left of the cornice.
    bands = [(3.78, ((0.6, 1.0, 0.45),), 300, 21.0), (7.02, ((-1.5, -1.12, 0.4),), 260, 24.0)]
    for z, lost, count, seed in bands:
        o = eroded_band(-inner, inner, [(y + (0 if y > 0 else FACE), h) for y, h in STRING], count, seed, lost, voxel=0.0165, flush=False)
        parts.append(f.place(o, (0, 0, z)))
    x = -inner + 0.2
    while x < 0.7:
        c = f.prism(S, [(-0.0, 7.78), (-0.17, 7.78), (-0.17, 7.68), (-0.12, 7.55), (-0.02, 7.45), (0.0, 7.45)], 0.17, b=0.012, segments=1)
        parts.append(chip(uv_box(f.place(c, (x, FACE + 0.005, 0), (0, 0, 90))), 0.35, 0.035))
        x += random.uniform(0.4, 0.47)
    cornice = [(FACE - d, z) for d, z in ((0.0, 7.76), (0.17, 7.78), (0.19, 7.86), (0.235, 7.93), (0.29, 7.96), (0.29, 8.12), (0.26, 8.16), (-FACE * -1.0, 8.42))]
    cornice = cornice[:-1] + [(0.0, 8.42), (0.0, 7.76)]
    o = eroded_band(-HALF, 0.62, cornice, 440, 31.0, voxel=0.0175, flush=False, worn=1.5)
    parts.append(o)
    parts += [quad(S, [(-HALF, 0, 0), (-HALF, FACE, 0), (-HALF, FACE, top), (-HALF, 0, top)]), quad(S, [(HALF, FACE, 0), (HALF, 0, 0), (HALF, 0, 7.3), (HALF, FACE, 7.3)])]
    ob = gather(parts)
    stain(ob, damp(1.4, 0.75, (8.6, 2.6, 0.55)))
    return done(ob, "facade-bay", ao=0.5)


PROPS = {
    "facade-bay": facade_bay,
    "string-course": string_course,
}
