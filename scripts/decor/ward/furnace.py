# Cremation furnace and its loading trolley.
import bmesh, math
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
from parts import Prop, rnd
from technical import gauge, handwheel

FACE = -1.50   # front of the masonry
MOUTH = (0.36, 0.80, 1.30)   # half width, sill, springing of the arch


def arch(half, low, spring, n=10):
    """Outline of an arched opening, counter-clockwise from the lower right."""
    return [(half, low)] + P.arc(half, 0, 180, n, (0, spring)) + [(-half, low)]


def smoke(v):
    """Soot over the mouth and in the hollows of the masonry."""
    plume = math.exp(-(v.x / (0.34 + 0.35 * max(0, v.z - 1.3))) ** 2) * min(1, max(0, (v.z - 1.05) / 0.5))
    foot = max(0, 0.45 - v.z) * 0.8
    return (1.7 * plume + foot) * (0.65 + 0.7 * noise.noise(Vector((v.x * 3, v.y * 3, v.z * 1.6))))


def masonry(p):
    """Firebrick front; the flanks are rendered, and losing it."""
    c, w, h = "concrete.fire", 2.4, 2.36
    rows, bw = 12, 0.40
    bh = h / rows
    core = p.plate("concrete.fire", [(-w / 2 + 0.02, 0), (w / 2 - 0.02, 0), (w / 2 - 0.02, h), (-w / 2 + 0.02, h)], 0.06, (0, FACE + 0.055, 0), b=0, holes=[arch(MOUTH[0] + 0.02, MOUTH[1] - 0.02, MOUTH[2], 8)])
    P.sooty(core, lambda v: 0.9)
    gone = {(9, 1), (10, 1), (3, 5), (0, 0)}
    for r in range(rows):
        x = -w / 2 - (bw / 2 if r % 2 else 0)
        k = 0
        while x < w / 2 - 0.02:
            a, b = max(-w / 2, x) + 0.004, min(w / 2, x + bw) - 0.004
            z0, z1 = r * bh + 0.004, (r + 1) * bh - 0.004
            x += bw
            k += 1
            if z1 > 0.66 and z0 < 1.86:
                # Behind the cast frame: nothing may show in the mouth.
                if a > -0.46 and b < 0.46:
                    continue
                a, b = (a, min(b, -0.46)) if a < -0.46 else (max(a, 0.46), b)
            if b - a < 0.05 or (r, k) in gone:
                continue
            out = rnd(-0.004, 0.006)
            brick = P.box(c, (b - a, 0.075, z1 - z0), ((a + b) / 2, FACE + 0.0375 - out, (z0 + z1) / 2), (rnd(-0.5, 0.5), rnd(-0.4, 0.4), 0), b=0.007, segments=1)
            p.add(P.sooty(brick, smoke))
    for s in (-1, 1):
        x = s * (w / 2 - 0.011)
        flank = P.box("plaster", (0.022, -FACE - 0.077, h), (x, (FACE + 0.077) / 2, h / 2), b=0, cell=0.40)
        f.rough(flank, 0.006, 2.4, s + 3)
        p.add(P.sooty(flank, lambda v: 0.55 * max(0, 0.4 + noise.noise(Vector((v.y * 2, v.z * 1.1, s * 5))) + 0.5 * max(0, v.z - 1.7))))
        # Bricks laid bare where the render came off.
        for (y, z) in ((-1.22, 0.10), (-0.82, 0.10), (-1.02, 0.295), (-1.22, 0.49), (-0.35, 1.67), (-0.55, 1.865), (-0.15, 1.865)):
            p.add(P.sooty(P.box(c, (0.03, 0.39, 0.188), (s * (w / 2 + 0.002), y, z), (0, rnd(-1, 1), 0), b=0.007, segments=1), lambda v: 0.25))
    # Coping slab and the flue that leaves through the wall.
    top = P.box("concrete", (w + 0.08, -FACE + 0.03, 0.085), (0, FACE / 2 - 0.005, h + 0.0425), b=0.012, segments=1, cell=0.4, long=0)
    p.add(P.sooty(top, lambda v: 0.8 * math.exp(-(v.x / 0.7) ** 2) + 0.15))
    p.box("metal", (0.52, 0.62, 0.155), (0, -0.31, h + 0.162), b=0.006, segments=1, cell=0.3)
    p.box("iron", (0.58, 0.035, 0.165), (0, -0.56, h + 0.160), b=0.002, segments=1)


def chamber(p):
    """Arched muffle seen through the mouth: soot, embers, what is left."""
    half, low, spring = MOUTH
    rings = [[Vector((x, y, z)) for x, z in arch(half * k, low - 0.02, spring - 0.01, 10)] for y, k in ((FACE + 0.02, 1.0), (FACE + 0.35, 1.02), (FACE + 0.75, 1.02), (-0.28, 1.0))]
    vault = P.loft("concrete.fire", rings, start=False, end=True, smooth=50)
    if vault.data.polygons[0].normal.dot(vault.data.polygons[0].center - Vector((0, vault.data.polygons[0].center.y, 1.2))) > 0:
        vault.data.flip_normals()
    p.add(P.sooty(vault, lambda v: 0.85))
    p.box("concrete.fire", (half * 2 + 0.02, 1.22, 0.05), (0, FACE + 0.62, low - 0.035), b=0, long=1)

    def bed(x, y):
        q = Vector((x * 9, y * 9, 1))
        return (x, FACE + 0.72 + y, low + 0.035 + 0.05 * noise.fractal(q, 1.0, 2.0, 3) + 0.05 * math.exp(-(x / 0.2) ** 2))
    p.grid("bulb", 0.70, 1.02, 9, 13, bed)
    # Crust of clinker: plates pulled apart, the glow only shows between them.
    nx, ny = 8, 12
    corner = {(i, j): (-0.35 + 0.70 * (i + (rnd(-0.32, 0.32) if 0 < i < nx else 0)) / nx, -0.51 + 1.02 * (j + (rnd(-0.32, 0.32) if 0 < j < ny else 0)) / ny) for i in range(nx + 1) for j in range(ny + 1)}
    bm = bmesh.new()
    for i in range(nx):
        for j in range(ny):
            around = [corner[i, j], corner[i + 1, j], corner[i + 1, j + 1], corner[i, j + 1]]
            cx, cy = sum(q[0] for q in around) / 4, sum(q[1] for q in around) / 4
            k, up = rnd(0.74, 0.93), rnd(0.008, 0.020)
            top = [bm.verts.new((cx + (x - cx) * k, FACE + 0.72 + cy + (y - cy) * k, bed(x, y)[2] + up + rnd(-0.006, 0.010))) for x, y in around]
            low_ = [bm.verts.new((v.co.x, v.co.y, v.co.z - 0.035)) for v in top]
            bm.faces.new(top)
            for a in range(4):
                bm.faces.new((top[a], low_[a], low_[(a + 1) % 4], top[(a + 1) % 4]))
    p.add(P.grain_uv(f.from_bm(bm, "crust", P.M("leather.char"))))
    # Among it, pieces of bone.
    for i in range(12):
        r = rnd(0.022, 0.050)
        x, y = rnd(-0.29, 0.29), rnd(-0.45, 0.30)
        lump = P.ball("leather.char" if i % 3 else "bone", r, (0, 0, 0), 5, rnd(0.45, 0.8), (rnd(0, 360), rnd(0, 60), rnd(0, 360)))
        P.warp(lump, lambda v: v * (1 + 0.5 * noise.noise(v * 30 + Vector((i, 0, 0)))))
        p.add(f.place(lump, (x, FACE + 0.72 + y, bed(x, y)[2] + 0.02 + r * 0.3)))


def irons(p):
    """Cast frame, guides, lifting door, counterweight, ash door."""
    half, low, spring = MOUTH
    y = FACE - 0.022
    frame = p.plate("iron", [(-0.58, 0.61), (0.58, 0.61), (0.58, 1.80), (0.48, 1.91), (-0.48, 1.91), (-0.58, 1.80)], 0.044, (0, y, 0), b=0.006, holes=[arch(half, low, spring, 12)])
    P.worn(P.sooty(frame, lambda v: 0.85 * max(0, 1 - abs(v.z - 1.7) / 0.6) * (0.6 + abs(v.x))), 0.04)
    p.screws("iron", [(sx * 0.535, y - 0.021, z) for sx in (-1, 1) for z in (0.68, 0.98, 1.28, 1.58)] + [(x, y - 0.021, 0.655) for x in (-0.3, 0, 0.3)], (0, -1, 0), 0.019)
    # Sill with its roller, rails coming out of the fire.
    p.box("iron", (0.92, 0.115, 0.045), (0, y - 0.065, low - 0.03), b=0.006, segments=1)
    p.tube("steel", [(-0.38, y - 0.088, low + 0.012), (0.38, y - 0.088, low + 0.012)], 0.020, 9)
    for s in (-1, 1):
        p.box("iron", (0.026, 1.08, 0.030), (s * 0.235, FACE + 0.42, low + 0.052), b=0.003, segments=1)
        p.box("iron", (0.036, 0.055, 0.075), (s * 0.40, y - 0.088, low + 0.002), b=0.004, segments=1)
        # Guides of the door, up to the pulley beam.
        gx = s * 0.475
        p.sweep("iron", [(gx, y - 0.050, 0.74), (gx, y - 0.050, 2.36)], [(-0.034, -0.030), (0.034, -0.030), (0.034, 0.030), (0.020, 0.030), (0.020, -0.016), (-0.020, -0.016), (-0.020, 0.030), (-0.034, 0.030)] if s > 0 else
                [(-0.034, -0.030), (-0.020, -0.030), (-0.020, 0.016), (0.020, 0.016), (0.020, -0.030), (0.034, -0.030), (0.034, 0.030), (-0.034, 0.030)], up=(0, 1, 0), smooth=30)
        # Buckstays that hold the masonry together.
        bx = s * 0.80
        p.sweep("iron", [(bx, FACE - 0.028, 0), (bx, FACE - 0.028, 1.2), (bx, FACE - 0.028, 2.40)], [(-0.028, -0.060), (-0.020, -0.060), (-0.020, -0.006), (0.020, -0.006), (0.020, -0.060), (0.028, -0.060), (0.028, 0.060), (0.020, 0.060), (0.020, 0.006), (-0.020, 0.006), (-0.020, 0.060), (-0.028, 0.060)], up=(0, 1, 0), smooth=30)
    for z in (0.34, 2.12):
        p.tube("iron", [(-1.19, FACE - 0.070, z), (1.19, FACE - 0.070, z)], 0.013, 7)
        for s in (-1, 1):
            p.rod("iron", 0.030, 0.022, (s * 1.12, FACE - 0.070, z), (0, 90 * s, 0), 6, b=0.002)
            p.box("iron", (0.10, 0.016, 0.10), (s * 0.80, FACE - 0.064, z), b=0.002, segments=1)
    # The door, stuck half way up.
    with p.move((0, y - 0.058, 1.215), (0, 1.3, 0)):
        slab = p.box("iron", (0.89, 0.034, 0.80), (0, 0, 0.40), b=0.006, segments=1, cell=0.24)
        P.worn(P.sooty(slab, lambda v: 1.1 * max(0, 1 - v.z / 0.7) * (0.7 + 0.6 * noise.noise(v * 5))), 0.03)
        for x, z, a, b in ((0, 0.40, 0.055, 0.70), (0, 0.40, 0.80, 0.055), (0, 0.045, 0.86, 0.050), (0, 0.755, 0.86, 0.050)):
            p.box("iron", (a, 0.024 if a > b else 0.018, b), (x, -0.027, z), b=0.004, segments=1)
        p.box("concrete.fire", (0.76, 0.045, 0.70), (0, 0.038, 0.40), b=0.012, segments=1)
        p.turn("iron", [(0.055, 0), (0.055, 0.016), (0.040, 0.020), (0, 0.020)], 12, (-0.21, -0.017, 0.21), (90, 0, 0), 40)
        p.tube("steel", [(-0.30, -0.030, 0.60), (-0.30, -0.075, 0.60), (-0.12, -0.075, 0.60), (-0.12, -0.030, 0.60)], 0.011, 7, bend=0.02, steps=2)
        p.box("iron", (0.05, 0.030, 0.10), (0, -0.020, 0.82), b=0.004, segments=1)
        p.tube("steel", [(0.026 * math.cos(a), -0.020, 0.878 + 0.026 * math.sin(a)) for a in [math.tau * i / 10 for i in range(10)]], 0.007, 5, closed=True)
    # Pulley beam, cable, counterweight.
    p.box("iron", (1.98, 0.050, 0.075), (0.02, y - 0.050, 2.40), b=0.004, segments=1, long=0)
    for x in (0.02, 0.95):
        p.turn("iron", [(0.020, -0.016), (0.078, -0.016), (0.066, -0.004), (0.066, 0.004), (0.078, 0.016), (0.020, 0.016)], 16, (x, y - 0.095, 2.40), (90, 0, 0), 30)
        p.rod("steel", 0.013, 0.07, (x, y - 0.065, 2.40), (90, 0, 0), 8)
    p.tube("steel", [(0.0, y - 0.095, 2.12), (-0.045, y - 0.095, 2.40), (0.02, y - 0.095, 2.467), (0.95, y - 0.095, 2.467), (1.017, y - 0.095, 2.40), (1.020, y - 0.095, 1.47)], 0.0055, 5, bend=0.04, steps=3)
    p.turn("iron", [(0, 0.0), (0.066, 0.0), (0.072, 0.010), (0.072, 0.29), (0.060, 0.305), (0.018, 0.312), (0.016, 0.35), (0, 0.35)], 14, (1.020, y - 0.095, 1.12), smooth=40)
    # Ash door, ajar, and what fell out of it.
    p.plate("iron", [(-0.29, 0.10), (0.29, 0.10), (0.29, 0.53), (-0.29, 0.53)], 0.036, (0, FACE - 0.018, 0), b=0.005, holes=[P.rrect(0.42, 0.30, 0.02, 2, (0, 0.315))])
    p.box("leather.char", (0.44, 0.02, 0.32), (0, FACE + 0.02, 0.315), b=0)
    with p.move((-0.225, FACE - 0.045, 0.315), (0, 0, -38)):
        p.box("iron", (0.45, 0.026, 0.325), (0.225, 0, 0), b=0.006, segments=1)
        p.plate("iron", P.disc(0.075, 14, (0.225, 0)), 0.016, (0, -0.019, 0), b=0.003)
        for i in range(4):
            a = math.tau * i / 4 + 0.4
            p.box("painted.dark", (0.018, 0.002, 0.032), (0.225 + 0.045 * math.cos(a), -0.028, 0.045 * math.sin(a)), b=0)
        p.tube("steel", [(0.40, -0.012, 0.0), (0.40, -0.055, 0.0), (0.40, -0.060, -0.09)], 0.009, 6, bend=0.02, steps=2)

    def heap(x, y):
        d = math.hypot(x / 0.36, y / 0.24)
        k = max(0.0, 1 - d)
        return (x + 0.02, FACE - 0.13 + y, 0.002 + 0.085 * k ** 1.5 * (0.8 + 0.6 * noise.noise(Vector((x * 14, y * 14, 3)))))
    ash = P.grid("plaster.ash", 0.74, 0.44, 22, 13, heap)
    C.tear(ash, lambda c: c.z < 0.0045, rounds=5, crumbs=10)
    p.add(P.sooty(ash, lambda v: 0.35 + 0.5 * noise.noise(v * 11)))


def furnace():
    p = Prop("furnace", "wall")
    masonry(p)
    chamber(p)
    irons(p)
    # Burner on the left: oil pipe, wheel, air box. Pyrometer above it.
    x, y = -0.985, FACE - 0.075
    p.tube("iron", [(x, y, 0), (x, y, 0.92), (x, FACE, 0.92)], 0.021, 8, bend=0.05, steps=3)
    p.box("painted.green", (0.20, 0.13, 0.22), (x, FACE - 0.065, 1.12), b=0.010)
    p.tube("rubber", P.spline([(x + 0.06, FACE - 0.10, 1.01), (x + 0.10, FACE - 0.13, 0.80), (x + 0.02, FACE - 0.12, 0.62), (x + 0.04, FACE - 0.05, 0.40), (x + 0.05, FACE, 0.38)], 3), 0.009, 5)
    p.turn("iron", [(0.021, -0.05), (0.036, -0.035), (0.036, 0.035), (0.021, 0.05)], 10, (x, y, 0.52), smooth=40)
    with p.move((x, y, 0.52), (90, 0, 0)):
        p.rod("steel", 0.008, 0.11, (0, 0, 0.02), sides=6)
        handwheel(p, (0, 0, 0.13), (0, 0, 20), 0.062)
    gauge(p, (-0.985, FACE - 0.030, 1.60), (0, 0, 0), 0.085, 62)
    p.tube("brass", [(-0.985, FACE - 0.02, 1.515), (-0.985, FACE - 0.02, 1.42), (-0.985, FACE + 0.02, 1.42)], 0.007, 6, bend=0.02, steps=2)
    # Cast maker's plate.
    p.plate("iron", P.rrect(0.30, 0.11, 0.016, 2), 0.014, (1.00, FACE - 0.008, 1.72 + 0.10), b=0.003)
    p.text("brass", "N° 2 - 1934", 0.044, (1.00, FACE - 0.0165, 1.818), depth=0.003, res=1)
    return p.done(0.5)


def ash_tray():
    """Loading trolley. The shape on it burnt in its sheet, arms drawn up."""
    p = Prop("ash-tray")
    deck, half = 0.60, 0.95
    for s in (-1, 1):
        p.sweep("iron", [(s * 0.262, -half, deck - 0.03), (s * 0.262, 0, deck - 0.03), (s * 0.262, half, deck - 0.03)], [(-0.040, -0.005), (0.040, -0.005), (0.040, 0.005), (-0.030, 0.005), (-0.030, 0.035), (-0.040, 0.035)] if s > 0 else
                [(-0.040, -0.035), (-0.030, -0.035), (-0.030, -0.005), (0.040, -0.005), (0.040, 0.005), (-0.040, 0.005)], up=(0, 0, 1), smooth=30)
        for y in (-0.62, 0.62):
            p.tube("iron", [(s * 0.255, y, deck - 0.05), (s * 0.215, y, 0.12)], 0.015, 7)
            with p.move((s * 0.235, y, 0.105), (0, 90, 0)):
                p.turn("iron", [(0.080, -0.018), (0.105, -0.018), (0.105, 0.010), (0.112, 0.012), (0.112, 0.018), (0.080, 0.018)], 16, smooth=30)
                p.turn("iron", [(0, -0.026), (0.024, -0.026), (0.026, 0.026), (0, 0.026)], 8, smooth=40)
                for i in range(4):
                    p.box("iron", (0.168, 0.022, 0.010), (0, 0, 0), (0, 0, 45 * i), b=0)
        p.tube("iron", [(s * 0.225, -0.62, 0.23), (s * 0.225, 0.62, 0.23)], 0.010, 6)
    for y in (-0.62, 0.62):
        p.tube("iron", [(-0.235, y, 0.105), (0.235, y, 0.105)], 0.012, 6)
    for i in range(7):
        y = -0.87 + i * 0.29
        p.box("iron", (0.53, 0.055, 0.010), (0, y, deck - 0.058), (rnd(-2, 2), rnd(-0.6, 0.6), rnd(-1.5, 1.5)), b=0)
    pan = P.box("metal", (0.50, 1.84, 0.006), (0, 0, deck - 0.047), b=0, cell=0.22, long=1)
    p.add(P.sooty(f.rough(pan, 0.006, 5, 1), lambda v: 0.75))
    p.tube("iron", [(-0.24, half, deck - 0.03), (-0.24, half + 0.05, 0.80), (0.24, half + 0.05, 0.80), (0.24, half, deck - 0.03)], 0.014, 7, bend=0.05, steps=3)
    # Body: heat bends the arms and knees, the skin splits.
    turns = {"Bip01 L UpperArm": Vector((0.52, -0.60, 0.60)), "Bip01 R UpperArm": Vector((-0.48, -0.66, 0.58)), "Bip01 L Forearm": Vector((-0.42, 0.46, 0.78)), "Bip01 R Forearm": Vector((0.30, 0.52, 0.80)),
             "Bip01 L Hand": Vector((-0.55, 0.10, 0.50)), "Bip01 R Hand": Vector((0.50, 0.25, 0.45)), "Bip01 L Thigh": Vector((0.20, -0.86, 0.47)), "Bip01 R Thigh": Vector((-0.24, -0.90, 0.36)),
             "Bip01 L Calf": Vector((-0.10, -0.86, -0.50)), "Bip01 R Calf": Vector((0.02, -0.92, -0.38)), "Bip01 Head": (-24, 4, 9)}
    body = C.corpse(turns, voxel=0.012)
    f.place(body, (0, 0.0, deck - 0.040), scale=(0.94, 0.94, 0.90))
    f.rough(body, 0.016, 7, 4)
    f.rough(body, 0.007, 24, 5)
    f.place(body, (0, 0.02 - (max(v.co.y for v in body.data.vertices) + min(v.co.y for v in body.data.vertices)) / 2, 0))
    s = P.grid("linen.char", 1.02, 1.80, 48, 84)
    start = C.coords(s).copy()
    start[:, 2] = deck + 0.52 + 0.016 * np.sin(start[:, 1] * 17 + 2 * start[:, 0]) + 0.012 * np.sin(start[:, 0] * 29 + 4 * start[:, 1])
    start[:, 0] *= 0.90
    start[:, 1] = start[:, 1] * 0.95 + 0.02
    base = [P.box("iron", (0.54, 1.9, 0.03), (0, 0, deck - 0.058), b=0)] + [P.box("iron", (0.014, 1.9, 0.05), (q * 0.262, 0, deck - 0.02), b=0) for q in (-1, 1)]
    C.simulate(s, [body, *base], 60, start=start, friction=45, gravity=1.8)
    C.scrap(base)
    C.relax(s, 1)
    f.rough(s, 0.010, 16, 7)
    # The fire ate through wherever something stood up.
    C.tear(s, lambda c: 0.62 * noise.fractal(c * 4.2, 1.0, 2.0, 4) + 0.30 * noise.noise(c * 17) + 0.55 * max(0, (c.z - deck - 0.16) / 0.25) > 0.16)
    p.add(C.skin(s, 1150, 0.004, [body]))
    C.thin(body, 1700)
    body.data.materials[0] = P.M("leather.char")
    P.grain_uv(body)
    P.worn(body, lambda v: max(0.01, min(0.6, 0.12 + 1.1 * noise.fractal(v * 7, 1.0, 2.0, 3))))
    P.keep_faces(body, [g.index for g in body.data.polygons if g.center.z > deck - 0.05])
    p.add(body)
    return p.done(0.4)


PROPS = {"furnace": furnace, "ash-tray": ash_tray}
