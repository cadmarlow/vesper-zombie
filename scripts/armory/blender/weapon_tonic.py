# The bottle of the four tonics, as the machines sell it: one mould of old brown
# glass, a cork under sealing wax, a paper label for each tonic. The origin is
# the middle of the foot, y points up, the label faces +z.
#
# "cap" leaves with the hand that opens the bottle: it breaks along a torn line
# that it shares with the wax left on the neck. "crumb" is a chip of that wax.
# The labels stand in a row beside the bottle, to be baked without it; the game
# puts one of them back. Above each label is the organ its tonic was made from:
# it comes to light once the bottle is empty. The liquid is drawn by the game:
# see src/armory/bottle.js, whose cavity follows GLASS less WALL.
import math
import os
import sys
import bmesh
import bpy
import numpy as np
import gunkit
import kit
from arms.fields import bell, step
from kit import B, empty
from relief import X, Y, Z, bilinear, blur, drawing, letters

KINDS = ("health", "speed", "rate", "focus")
# Outside of the glass, (radius, height) in millimetres, from the foot up.
GLASS = np.array([
    (11, 5.9), (20.5, 3.4), (25.4, 0.5), (27.6, 0), (30.2, 1.1), (31.6, 3.6), (32, 7.5), (32, 28), (32, 49), (32, 70),
    (32, 90), (31.6, 95.5), (30.3, 100.5), (27.9, 105.6), (24.4, 110.8), (20.4, 115.8), (16.9, 120.4), (14.5, 124.8),
    (13.2, 129.4), (12.8, 134.5), (12.7, 149.4), (13.2, 151.2), (14.7, 152.2), (15, 154), (15, 160.6), (14.3, 162.4),
    (12.6, 163), (10.2, 162.5), (9.1, 160.8)])
WALL = 3.4
HEAD = 162                             # middle of the wax that leaves with the cork
# The plates of tonic-labels.mjs: size of the art, pixels per millimetre.
ART, FINE = (76, 68), 10
WIDE, HIGH, MIDDLE = 70.0, 62.6, 44.8  # the label on the bottle, its centre
PAPER = 32.24                          # radius of its outer face
APART = 200                            # between two labels while they are baked
# Corners that came unstuck: (side, up or down, length, how far it stands off).
LIFTS = (((1, 1, 17, 6.5), (-1, -1, 7, 1.0)), ((1, 1, 11, 3.0), (1, -1, 13, 4.5)),
         ((-1, 1, 12, 4.0), (1, 1, 8, 1.6)), ((1, 1, 21, 5.5), (1, -1, 8, 1.2)))
# What each label lost to a fingernail, (across, up, radius) from its centre.
TORN = ((36, -24, 6), (-37, 30, 8), (37, 32, 13), (12, -35, 7))

kit.PRESETS.update({
    "tonic_glass": ((0.12, 0.08, 0.05), 0.0, 0.10),
    "tonic_bore": ((0.03, 0.02, 0.015), 0.0, 0.20),
    "tonic_wax": ((0.42, 0.09, 0.07), 0.0, 0.40),
    "tonic_cork": ((0.48, 0.35, 0.22), 0.0, 0.90),
    **{f"label_{kind}": ((0.70, 0.62, 0.46 - i / 100), 0.0, 0.93) for i, kind in enumerate(KINDS)},
    **{f"organ_{kind}": ((0.52, 0.30, 0.22 - i / 100), 0.0, 0.25) for i, kind in enumerate(KINDS)},
})


def pack(objects, tight=True, margin=0.0022):
    """These shapes unroll without a fold, so each comes with its own charts, in
    millimetres times the density it deserves. Only their places are missing."""
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, rotate_method="CARDINAL", scale=True, margin_method="FRACTION",
                            margin=margin, shape_method="CONCAVE" if tight else "AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


gunkit.unwrap = pack


def around(n):
    """Angles of n points, from the front: the seams hide under the label."""
    return math.pi / 2 + np.arange(n) * 2 * math.pi / n


def ring(radius, height, turns):
    radius, height = (np.broadcast_to(v, turns.shape) for v in (radius, height))
    return np.stack([radius * np.cos(turns), height, radius * np.sin(turns)], 1)


def mesh(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def skin(name, rings, charts, start=None, end=None):
    """Closed rings of points in millimetres, from the foot up as seen from
    outside. `start` and `end`: heights that close either end on the axis.
    `charts`: (last ring, density, strips) of each, in the same order; rings are
    unrolled in that many strips, or laid flat as seen along the axis for 0."""
    bm = bmesh.new()
    atlas = bm.loops.layers.uv.new("atlas")
    vertex = lambda p: bm.verts.new(B(*(float(c) / 1000 for c in p)))
    rows = [[vertex(p) for p in r] for r in rings]
    n = len(rows[0])
    wide = [float(np.hypot(*(r - r.mean(0))[:, (0, 2)].T).mean()) for r in rings]
    long = np.concatenate([[0], np.cumsum([np.linalg.norm(b - a, axis=1).mean() for a, b in zip(rings, rings[1:])])])
    flat = lambda p: (float(p[0]), float(p[2]))
    place, shelf = iter(charts), 0
    last, density, strips = next(place)

    def face(corners, where):
        for loop, (u, v) in zip(bm.faces.new(corners).loops, where):
            loop[atlas].uv = ((u * density + shelf) / 1000, v * density / 1000)

    def cap(row, height, way):
        tip = vertex((0, height, 0))
        for k in range(n):
            j = (k + 1) % n
            face((tip, rows[row][k], rows[row][j])[::way], ((0, 0), flat(rings[row][k]), flat(rings[row][j]))[::way])

    if start is not None:
        cap(0, start, 1)
    for i in range(len(rows) - 1):
        if i == last:
            shelf += 1000  # far from the one before
            last, density, strips = next(place)
        for k in range(n):
            j = (k + 1) % n
            corners = (rows[i][k], rows[i + 1][k], rows[i + 1][j], rows[i][j])
            if strips:
                run = n / strips
                strip = k // run
                place_of = lambda row, m: ((m - (strip + 0.5) * run) * 2 * math.pi / n * wide[row] + strip * 240, long[row])
                face(corners, (place_of(i, k), place_of(i + 1, k), place_of(i + 1, k + 1), place_of(i, k + 1)))
            else:
                face(corners, [flat(p) for p in (rings[i][k], rings[i + 1][k], rings[i + 1][j], rings[i][j])])
    if end is not None:
        cap(-1, end, -1)
    return mesh(name, bm)


def bottle(n=48):
    turns = around(n)
    rows = []
    for r, y in GLASS:
        # Blown into an iron mould by a tired hand: nothing is quite round.
        sag = 0.22 * np.sin(2 * turns + y * 0.021) + 0.12 * np.sin(3 * turns + 2 - y * 0.05)
        rows.append(ring(r + sag * min(1, r / 20), y, turns))
    inside = [ring(r, y, turns[::2]) for r, y in ((9.1, 160.8), (8.9, 152), (8.9, 146))]
    glass = skin("bottle", rows, ((4, 0.4, 0), (11, 0.5, 1), (17, 0.5, 4), (25, 0.55, 1), (28, 0.6, 0)), start=6.5)
    return (gunkit.finish(glass, 0.0004, angle=60),
            gunkit.finish(skin("bore", inside, ((1, 0.3, 1), (2, 0.3, 1)), end=146), 0.0002, angle=60))


def tear(turns):
    """Height of the line along which the wax breaks."""
    return 156.3 + 1.5 * np.sin(3 * turns + 1) + 0.9 * np.sin(7 * turns + 2.3) + 0.55 * np.sin(16 * turns + 0.4)


DRIPS = ((72, 14, 9), (128, 7, 8), (196, 19, 8), (252, 5, 10), (318, 12, 9), (15, 3, 12))


def running(turns):
    """How far the wax ran down the neck when the bottle was dipped."""
    total = np.zeros(turns.shape)
    for middle, long, wide in DRIPS:
        away = (np.degrees(turns) - middle + 180) % 360 - 180
        total = np.maximum(total, long * np.exp(-(away / wide) ** 4))
    return total


def wax(n=56):
    turns = around(n)
    drip, line = running(turns), tear(turns)
    low = 146.4 + 0.9 * np.sin(2 * turns + 0.7) + 0.6 * np.sin(5 * turns) - drip
    lump = 0.22 * np.sin(4 * turns + 1.3) + 0.18 * np.sin(9 * turns)
    neck = lambda y: np.interp(y, GLASS[15:21, 1], GLASS[15:21, 0])
    left = []
    for t, thick in ((0, 0.02), (0.05, 0.62), (0.25, 0.95), (0.65, 0.95), (1, 1.1)):
        y = low + (151.0 - low) * t
        left.append(ring(neck(y) + thick * (1 + 0.05 * drip * (1 - t)), y, turns))
    left += [ring(15.5 + lump / 2, 152.4, turns), ring(16.5 + lump, 153.9, turns), ring(16.7 + lump, line - 0.6, turns),
             ring(16.35 + lump, line, turns), ring(15.0, line - 0.5 + 0.5 * np.sin(11 * turns), turns)]
    line = line + 0.12
    gone = [ring(8.5, 163.25, turns), ring(15.1, 163.25, turns), ring(15.15, line - 0.3 * np.sin(11 * turns), turns),
            ring(16.35 + lump, line, turns), ring(16.75 + lump, line + 0.7, turns), ring(16.8 + lump, 162, turns),
            ring(16.5 + lump * 1.6, 166.4, turns), ring(15.4 + lump * 1.8, 169.6, turns),
            ring(13.6 + lump * 1.8, 171.5 + lump, turns), ring(12.1 + lump, 171.9 + lump, turns),
            ring(10.9 + lump, 170.6, turns)]
    few = turns[::2]
    cork = [ring(r, y, few) for r, y in ((7.6, 142.9), (8.25, 144.1), (8.5, 148), (8.5, 163.3))]
    skirt = skin("skirt", left, ((4, 0.75, 1), (8, 0.85, 1), (9, 0.8, 0)))
    dome = skin("dome", gone, ((1, 0.4, 0), (2, 0.4, 1), (3, 0.8, 0), (7, 0.9, 1), (10, 1.0, 0)), end=170.3)
    return (gunkit.finish(skirt, 0.0005, angle=50), gunkit.finish(dome, 0.0006, angle=50),
            gunkit.finish(skin("cork", cork, ((0, 0.6, 0), (3, 0.6, 1)), start=142.6), 0.0005, angle=50))


def crumb():
    luck = np.random.default_rng(9)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
    for v in bm.verts:
        v.co = [c * r * luck.uniform(0.7, 1.25) / 1000 for c, r in zip(v.co, (2.3, 1.7, 0.8))]
    bm.normal_update()
    atlas = bm.loops.layers.uv.new("atlas")
    for f in bm.faces:
        for loop in f.loops:
            loop[atlas].uv = (loop.vert.co.x + (f.normal.z > 0), loop.vert.co.y)
    return gunkit.finish(mesh("chip", bm), 0.0003, angle=12)


def lift(u, v, k):
    """How far the paper stands off the glass."""
    away = np.zeros(np.shape(u))
    for side, up, long, high in LIFTS[k]:
        far = ((WIDE / 2 - u * side) + (HIGH / 2 - v * up)) / math.sqrt(2)
        away = away + high * np.clip(1 - far / long, 0, 1) ** 1.7
    return away


def sheet(k):
    luck = np.random.default_rng(50 + k)
    u, v = np.meshgrid(np.linspace(-1, 1, 19) * WIDE / 2, np.linspace(-1, 1, 10) * HIGH / 2)
    # Cut by hand, chewed since.
    ragged = np.pad(np.zeros((v.shape[0] - 2, v.shape[1] - 2)), 1, constant_values=1)
    u, v = (a + luck.uniform(-0.45, 0.45, a.shape) * ragged for a in (u, v))
    x, y, reach = TORN[k]
    far = np.maximum(np.hypot(u - x, v - y), 1e-3)
    push = np.clip(reach * luck.uniform(0.8, 1.1, u.shape) - far, 0, None) / far
    u, v = u + (u - x) * push, v + (v - y) * push
    away = lift(u, v, k)
    bm = bmesh.new()
    atlas = bm.loops.layers.uv.new("atlas")

    def layer(depth):
        r, a = PAPER + away - depth, u / PAPER
        return [[bm.verts.new(B(r[j, i] * math.sin(a[j, i]) / 1000, (MIDDLE + v[j, i]) / 1000,
                                r[j, i] * math.cos(a[j, i]) / 1000)) for i in range(u.shape[1])] for j in range(u.shape[0])]

    front, back = layer(0), layer(0.14)
    for j in range(u.shape[0] - 1):
        for i in range(u.shape[1] - 1):
            quad = ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))
            # Its back is seen where it curls, and through the empty bottle.
            for side, corners, density, shelf in ((front, quad, 1.0, 0), (back, quad[::-1], 0.4, 1000)):
                for loop, at in zip(bm.faces.new([side[a][b] for a, b in corners]).loops, corners):
                    loop[atlas].uv = ((u[at] * density + shelf) / 1000, v[at] * density / 1000)
    bmesh.ops.delete(bm, geom=[w for w in bm.verts if not w.link_faces], context="VERTS")
    return gunkit.finish(mesh(f"sheet_{KINDS[k]}", bm), 0.00015, angle=50, weighted_normals=False)


def stem(name, points, radii, n, density, squash=1.0):
    """A cord through points (millimetres), rounded off at both ends."""
    turns = around(n)
    rings = []
    for (x, y, z), r in zip(points, radii):
        rings.append(ring(r, y, turns) * (1, 1, squash) + (x, 0, z))
    (_, low, _), (_, high, _) = points[0], points[-1]
    return skin(name, rings, ((len(rings) - 1, density, 1),), start=low - 0.5 * radii[0], end=high + 0.4 * radii[-1])


def organs():
    """Heart, marrow, finger, eye: about their own middle, along y."""
    turns = around(20)
    # A small heart, its point down and to one side, its great vessels cut short.
    rows = []
    for t in np.linspace(0.03, 1, 12):
        r = 10.4 * math.sin(math.pi * min(t * 0.80 + 0.03, 1)) ** 0.72
        lump = 0.6 * np.sin(2 * turns + 3 * t) + 0.4 * np.sin(5 * turns - 4 * t)
        rows.append(ring(r + lump * min(1, r / 6), -13 + 24 * t, turns) * (1, 1, 0.8) + (-4.2 * (1 - t) ** 2, 0, 1.0 * (1 - t)))
    heart = [skin("heart", rows, ((11, 0.6, 1),), start=-13.2, end=11.4)]
    for i, (x, z, r, lean) in enumerate(((-1.6, 0.6, 3.0, -1.6), (3.0, -1.2, 2.3, 1.4), (4.2, 2.6, 1.6, 2.2))):
        up = np.linspace(0, 1, 4)
        heart.append(stem(f"vessel_{i}", [(x + lean * u * u, 8 + (8.5 - i) * u, z) for u in up],
                          [r * (1.15 - 0.15 * u + 0.12 * (u == 1)) for u in up], 8, 0.5))
    # Marrow, teased out with its roots.
    way = lambda y: (3.4 * math.sin(y * 0.105), y, 2.2 * math.sin(y * 0.07 + 1.2))
    heights = np.linspace(-27, 27, 13)
    marrow = [stem("marrow", [way(y) for y in heights], [2.0 + 0.35 * math.sin(y * 0.5) - 0.9 * max(0, -y / 27) for y in heights], 8, 0.6)]
    for i in range(9):
        y, side = 22 - 5.4 * i, 1 if i % 2 else -1
        x, _, z = way(y)
        long = 13 - 0.5 * i
        wave = lambda u: 1.5 * u * math.sin(u * 5.2 + 1.9 * i)
        marrow.append(stem(f"root_{i}", [(x + side * (1.2 + 6.5 * u ** 0.6) + wave(u), y - long * u, z + (1.5 - i % 3) * 2.2 * u + wave(u + 0.4))
                                         for u in (1, 0.85, 0.66, 0.46, 0.24, 0)], (0.22, 0.34, 0.4, 0.46, 0.54, 0.76), 4, 0.5))
    # The last two bones of a finger: the cut end, the joint, the nail.
    turns = around(18)
    rows = []
    for y, r in ((-20, 6.4), (-19, 7.0), (-14, 7.0), (-8, 6.8), (-3, 7.3), (0.5, 7.6), (4, 7.0), (9, 6.5), (14, 6.4), (18, 5.5), (20.6, 3.6), (21.5, 2.2)):
        bend = 0.012 * max(0, y + 2) ** 2
        rows.append(ring(r, y - 0.18 * bend, turns) * (1, 1, 0.92) + (0, 0, bend - 1.4))
    finger = [skin("finger", rows, ((1, 0.8, 0), (11, 0.75, 1)), start=-19.4, end=21.95)]
    # An eye that looks along y, on the stump of its nerve.
    turns = around(24)
    rows = [ring(r, y, turns) for r, y in ((1.7, -18.5), (2.1, -17), (2.2, -13), (2.9, -10.4))]
    rows[0] = rows[0] + (1.6, 0, 0.8)
    rows[1] = rows[1] + (0.9, 0, 0.4)
    for a in (150, 134, 117, 100, 84, 68, 53, 41, 33):
        rows.append(ring(10.4 * math.sin(math.radians(a)), 10.4 * math.cos(math.radians(a)), turns))
    rows += [ring(r, y, turns) for r, y in ((4.6, 9.75), (3.2, 10.6), (1.6, 11.1))]
    # The iris is what one looks at: four times the texels of the rest.
    eye = [skin("eye", rows, ((3, 0.5, 1), (11, 1.1, 1), (15, 2.0, 0)), start=-18.8, end=11.25)]
    return [[gunkit.finish(ob, 0.0002, angle=70) for ob in pieces] for pieces in (heart, marrow, finger, eye)]


def build():
    root = empty("tonic", extras={"gear": "tonic"})
    chip = empty("crumb", (0, 0.3, 0), root, {"part": "crumb"})
    glass, bore = bottle()
    skirt, dome, cork = wax()
    # The hand turns it around its middle.
    cap = kit.part("cap", [dome, cork], (0, HEAD / 1000, 0), root, {"part": "cap"})
    pieces = [(glass, "tonic_glass", root), (bore, "tonic_bore", root), (skirt, "tonic_wax", root),
              (dome, "tonic_wax", cap), (cork, "tonic_cork", cap), (crumb(), "tonic_wax", chip)]
    for k, kind in enumerate(KINDS):
        holder = empty(f"label_{kind}", ((k + 1) * APART / 1000, 0, 0), root, {"part": f"label_{kind}"})
        pieces.append((sheet(k), f"label_{kind}", holder))
    for k, (kind, shapes) in enumerate(zip(KINDS, organs())):
        holder = empty(f"organ_{kind}", ((k + 1) * APART / 1000, APART / 1000, 0), root, {"part": f"organ_{kind}"})
        pieces += [(ob, f"organ_{kind}", holder) for ob in shapes]
    for ob, material, parent in pieces:
        kit.set_material(ob, material)
        ob.parent = parent
    return root, {"ao": 0.012, "uv_tile": 0.03, "alone": ("cap",), "meta": {"wall": WALL}}


# ------------------------------------------------------------------- surface


def emblem(a, b):
    """The crescent of the house and its star."""
    moon = step(0.25, -0.25, np.maximum(np.hypot(a, b) - 8.2, 6.6 - np.hypot(a - 2.7, b)))
    r, t = np.hypot(a - 3.4, b), np.arctan2(b, a - 3.4)
    star = step(0.2, -0.2, r - 1.7 - 1.0 * np.cos(5 * t) * step(0, 1.5, r))
    return np.maximum(moon, star)


def surface(s):
    x, y, z = s.p.T
    glass, sealing, cork = s.of("tonic_glass"), s.of("tonic_wax"), s.of("tonic_cork")
    r, turn = np.hypot(x, z), np.arctan2(z, x)
    fine, cloud = s.field(1.2, 3, 21), s.field(9, 3, 22)

    # Glass: waves of the gob, orange peel of the iron, the seam of both halves.
    s.ripple(21, 0.085, 1, glass, (1, 1.8, 1))
    s.ripple(6.5, 0.05, 2, glass)
    s.ripple(1.5, 0.016, 3, glass)
    w = np.maximum(0.5, s.grain * 0.8)
    seam = glass * step(6, 12, r) * step(151, 146, y) * step(1.0, 3.0, y)
    s.slope += Z * (-z / (w * w) * 0.30 * bell(z, w) * seam)[:, None]
    s.ring((0, 0, 0), -Y, 27.6, 1.6, -0.35, dirt=0.7)  # the ring it stands on
    # Pressed on the back, where the drinker sees it, low enough to leave a
    # clear view of what lies inside.
    back = (-X, Y)
    on, ink = s.stamp(drawing(emblem, 20, 20), (0, 66.5, -32), back, -0.9, 0.42, reach=6, fill=0, lip=0.3)
    raised = [(on, ink)]
    for text, face, high, up, gap in (("VESPER", "wide", 8.6, 28.5, 1.15), ("PARIS", "wide", 4.2, 18.8, 1.35),
                                      ("25 CL", "wide", 4.2, 11.2, 1.2)):
        raised.append(s.stamp(letters(text, face, high, gap), (0, up, -32), back, -0.8, 0.38, reach=16, fill=0, lip=0.3))
    s.stamp(letters("9", "wide", 13), (0, 6.2, 0), (X, Z), -0.7, 0.4, reach=3, fill=0.2)
    # Dust that settled on the shoulder, grease around the letters, clean where
    # hands have been. The machine that sold it was not cleaned either.
    up = np.clip(s.flat[:, 1], 0, 1)
    settled = step(0.12, 0.75, up) * (0.34 + 0.30 * cloud) * step(6, 12, r)
    film = 0.09 + 0.09 * cloud + 0.06 * s.field(26, 2, 23)
    halo = np.zeros(len(s.p))
    for on, ink in raised:
        halo[on] = np.maximum(halo[on], bell(ink - 0.35, 0.22))
    streaks = step(0.15, 0.6, s.field(2.6, 2, 24, (1, 22, 1))) * step(150, 90, y) * step(4, 30, y)
    grime = np.maximum(settled, film + 0.5 * halo * (0.7 + 0.5 * cloud)) + 0.13 * streaks
    foot = step(9, 2, y) * (0.45 + 0.4 * cloud)
    wiped = step(0.05, 0.4, s.field(17, 2, 25)) * step(20, 40, y) * step(100, 86, y)
    s.dirt[glass] = np.clip(np.maximum(grime * (1 - 0.75 * wiped), foot) + 0.10 * fine * step(0.1, 0.3, grime), 0, 1)[glass]
    # What was spilt when it was filled dried on its way down.
    dried = np.zeros(len(s.p))
    for middle, end, wide in ((152, 63, 2.4), (307, 97, 1.8), (214, 24, 2.9), (268, 84, 1.5)):
        way = middle + 2.2 * np.sin(y * 0.11 + middle) + 1.2 * np.sin(y * 0.27)
        off = np.abs((np.degrees(turn) - way + 180) % 360 - 180) * math.pi / 180 * np.maximum(r, 8)
        # A bead at the bottom, a dark rim all along.
        half = wide * (0.62 + 0.5 * bell(y - end - 2, 2.2)) * step(end - 1, end + 1.5, y)
        run = step(half + 0.35, half - 0.35, off) * (0.42 + 0.58 * bell(off - half + 0.4, 0.5)) * step(0.1, 0.5, half)
        dried = np.maximum(dried, run * (0.85 + 0.3 * fine))
    s.tone[glass] = np.clip(1 - 0.9 * dried, 0, 1)[glass]
    # Knocked against its neighbours for years, at the two bands that touch.
    touch = glass * np.maximum(bell(y - 10, 3.4), bell(y - 87, 3.4))
    s.wear[glass] = np.clip(touch * (0.20 + 0.45 * fine + 0.2 * cloud), 0, 0.7)[glass]
    s.scratches(230, touch > 0.35, None, (1.5, 9), (0.05, 0.16), 0.03, seed=1, bare=0.95)
    s.scratches(70, glass & (y > 12) & (y < 120), None, (4, 26), (0.04, 0.10), 0.0, seed=2, bare=0.6)
    s.dents(34, touch > 0.5, (0.5, 1.7), 0.35, 3, 1.0)
    s.wear[glass] = np.maximum(s.wear, 0.4 * (step(0.55, 0.8, s.crest) * step(0, 0.4, fine)))[glass]

    # Wax: poured, runny, brittle. Pale where it broke, dusty on top.
    s.ripple(4.5, 0.16, 11, sealing)
    s.ripple(1.1, 0.07, 12, sealing)
    s.lines(Y, 1.4, 0.10, 13, sealing & (y < 152), 16)
    s.stamp(drawing(emblem, 20, 20), (0.6, 170.4, 0), (X, -Z), 0.75, 0.22, reach=2.2, turn=24, fill=0.55, lip=0.6)
    s.ring((0, 170.4, 0), Y, 10.0, 0.7, 0.35, dirt=0.4)
    broken = sealing & (np.abs(y - tear(turn)) < 0.55) & (r > 15.0) & (np.abs(s.flat[:, 1]) > 0.35)
    for a in (12, 80, 141, 205, 263, 322):  # cracks that start from the torn line
        a0, h = math.radians(a), tear(math.radians(a))
        way = 1 if a % 2 else -1
        s.groove([((16.8 * math.cos(a0 + d)), h + way * t, 16.8 * math.sin(a0 + d)) for t, d in
                  ((0, 0), (2.2, 0.05), (4.1, -0.03), (6.8, 0.08))], 0.35, 0.35, reach=1.6, dirt=0.75)
    s.rub(0.9, sealing, chip=1.4, seed=4)
    s.wear[broken] = (0.8 + 0.2 * fine)[broken]
    s.dents(60, sealing, (0.5, 1.8), 0.22, 5, 0.5)
    s.scratches(40, sealing, None, (2, 9), (0.06, 0.16), 0.05, seed=6, bare=0.8)
    s.dirt[sealing] = np.maximum(s.dirt, 0.42 * step(0.35, 0.95, up) * (0.7 + 0.8 * cloud) + 0.10)[sealing]
    s.soil(0.9, where=sealing | s.of("tonic_bore"))

    # Cork: pores, and dark as far as it has been drinking.
    pores = step(0.30, 0.42, s.field(1.7, 2, 31, (1, 2.2, 1))) + 0.7 * step(0.38, 0.5, s.field(0.8, 2, 32))
    s.dirt[cork] = np.clip(0.85 * pores + 0.12, 0, 0.95)[cork]
    s.tone[cork] = np.clip(0.95 - 0.8 * step(153, 146.5, y + 2.2 * s.field(5, 2, 33)), 0, 1)[cork]
    s.ripple(1.6, 0.2, 34, cork)

    for k, paint in enumerate((heart, marrow, finger, eye)):
        on = s.of(f"organ_{KINDS[k]}")
        paint(s, on, s.p[on] - np.array([(k + 1) * APART, APART, 0], np.float32))
        s.ao[on] = 0.4 + 0.6 * s.ao[on]

    folder = sys.argv[sys.argv.index("--") + 2]
    plates = np.fromfile(os.path.join(folder, "tonic-labels.raw"), np.uint8)
    plates = plates.reshape(len(KINDS), 2, ART[1] * FINE, ART[0] * FINE) / np.float32(255)
    for k, kind in enumerate(KINDS):
        label(s, k, s.part(f"sheet_{kind}"), plates[k])
    # Alpha is stored whole: a few steps cost far less than a gradient.
    s.tone = np.round(np.round(s.tone * 12) * 255 / 12) / 255


def heart(s, on, p):
    """Dark meat, its grooves filled with fat, black where it clotted."""
    s.ripple(5, 0.30, 41, on)
    s.ripple(1.4, 0.16, 42, on, (1, 2, 1))
    f = lambda scale, seed, stretch=(1, 1, 1): s.field(scale, 3, seed, stretch, on)
    groove = bell(p[:, 1] - 4.5 - 1.4 * f(6, 43), 1.5) + bell(p[:, 0] + 0.35 * p[:, 1] - 1.4 * f(7, 44), 0.8) * step(5, 2, p[:, 1])
    fat = np.clip(groove * step(-0.35, 0.25, f(1.8, 45)) + 0.6 * bell(np.abs(f(3.2, 46, (1, 3, 1))), 0.05), 0, 1)
    s.wear[on] = np.where(s.part("vessel_0", "vessel_1", "vessel_2")[on], 0.55 + 0.3 * f(1.5, 47), fat)
    s.tone[on] = np.clip(1 - step(0.05, 0.5, f(4, 48)) * (1 - fat), 0, 1)
    s.dirt[on] = 0.15 + 0.8 * step(16.0, 16.6, p[:, 1])


def marrow(s, on, p):
    """Pale cords, fibrous, with a thread of old blood along them."""
    s.ripple(1.2, 0.22, 51, on, (1, 7, 1))
    f = lambda scale, seed, stretch=(1, 1, 1): s.field(scale, 3, seed, stretch, on)
    thread = bell(p[:, 2] - 2.2 * np.sin(p[:, 1] * 0.07 + 1.2) + 0.9 * f(5, 52), 0.32) * s.part("marrow")[on]
    s.wear[on] = np.clip(0.9 * thread + 0.5 * step(0.2, 0.5, f(2.6, 53)), 0, 1)
    s.tone[on] = np.clip(1 - 0.5 * step(0.15, 0.6, f(6, 54)), 0, 1)
    s.dirt[on] = 0.10 + 0.2 * step(0, 0.5, f(1.5, 55, (1, 5, 1)))


def finger(s, on, p):
    """Dead skin, creased at the joint, oil under the nail, bone in the cut."""
    f = lambda scale, seed, stretch=(1, 1, 1): s.field(scale, 3, seed, stretch, on)
    x, y, z = p.T
    s.ripple(0.9, 0.16, 61, on)
    s.ripple(4, 0.10, 62, on)
    # The back of it looks to -z, the pulp to +z.
    back = step(1, -3, z - 0.012 * np.clip(y + 2, 0, None) ** 2 + 1.4)
    folds = np.zeros(len(x))
    for at, side in ((-1.6, 1), (0.3, 1), (2.2, 1), (3.8, 1), (0.6, -1), (-1.4, -1), (12.5, -1)):
        d = y - at - 0.7 * f(5, 63 + int(at * 10) % 9)
        line = bell(d, 0.30) * (back if side > 0 else 1 - back)
        folds = np.maximum(folds, line)
        s.slope[on] += Y * (-0.5 * d / 0.30 * line)[:, None]
    # The nail: long, ridged, black along its border.
    out = np.maximum(np.abs(x) / 4.7, np.abs(y - 14.6) / 5.6)
    out = np.where((np.abs(x) / 4.7 > 0.6) & (np.abs(y - 14.6) / 5.6 > 0.6),
                   0.6 + np.hypot(np.abs(x) / 4.7 - 0.6, np.abs(y - 14.6) / 5.6 - 0.6), out)
    nail = step(1.02, 0.96, out) * step(0.2, 0.6, back)
    border = bell(out - 1.03, 0.055) * step(0.2, 0.6, back)
    s.slope[on] += X * (0.10 * np.sin(x * 7) * nail)[:, None]
    cut = step(-18.6, -19.3, y)
    bone = cut * step(3.0, 2.6, np.hypot(x, z + 1.2))
    s.wear[on] = np.clip(np.maximum(0.62 * nail, bone), 0, 1)
    s.tone[on] = np.clip(1 - np.maximum(cut * (1 - bone), 0.85 * step(-15.5, -18.5, y + 1.5 * f(2.5, 70))), 0, 1)
    bruise = 0.35 * step(0.1, 0.6, f(6, 71)) + 0.25 * step(0.2, 0.6, f(1.8, 72))
    s.dirt[on] = np.clip(np.maximum.reduce([0.85 * folds, 0.9 * border, bruise * (1 - nail), 0.5 * bell(y - 19.6, 0.9) * nail]), 0, 0.95)


def eye(s, on, p):
    """Clouded, bloodshot, still looking."""
    f = lambda scale, seed, stretch=(1, 1, 1): s.field(scale, 3, seed, stretch, on)
    x, y, z = p.T
    r, turn = np.hypot(x, z), np.arctan2(z, x)
    s.ripple(2.6, 0.05, 81, on)
    front = step(6.5, 7.5, y)
    pupil = step(2.35, 2.05, r + 0.10 * np.sin(2 * turn + 1) + 0.04 * np.sin(3 * turn)) * front
    iris = step(5.5, 5.1, r) * front * (1 - pupil)
    spokes = 0.5 + 0.5 * np.sin(turn * 41 + 3 * np.sin(turn * 7) + 0.8 * r)
    s.wear[on] = np.clip(iris * (0.55 + 0.45 * spokes) * step(2.0, 3.0, r + 0.6) + 0.10 * pupil, 0, 1)
    # Its veins come from the back and fade before the iris.
    far = np.arctan2(r, -y)
    veins = np.zeros(len(x))
    for i, (many, seed, wide) in enumerate(((5, 82, 0.30), (9, 83, 0.24), (15, 84, 0.20))):
        # Millimetres across the globe, whatever its girth there.
        d = np.sin((turn * many + 3.4 * f(4.2 - 0.8 * i, seed)) / 2 + i) * np.maximum(r, 2) * 2 / many
        veins = np.maximum(veins, bell(d, wide) * step(2.56 - 0.16 * i, 1.7, far) * step(-0.5 + 0.1 * i, 0.1, f(5, 86 + i)) * (1 - 0.2 * i))
    veins = veins * (1 - front)
    nerve = step(-9.2, -10.6, y)
    ring_ = bell(r - 5.35, 0.42) * front
    s.tone[on] = np.clip(1 - np.maximum.reduce([pupil, 0.75 * ring_, 0.25 * iris * (1 - spokes)]), 0, 1)
    s.dirt[on] = np.clip(np.maximum.reduce([0.85 * veins, 0.30 * nerve + 0.6 * step(-17.6, -18.6, y),
                                            0.12 + 0.30 * step(-0.1, 0.5, f(4, 85))]) * (1 - pupil) * (1 - 0.8 * iris), 0, 0.9)


def label(s, k, on, plates):
    """Two inks on cheap paper, then everything that happened to it."""
    on = np.nonzero(on)[0]
    p = s.p[on] - np.array([(k + 1) * APART, 0, 0], np.float32)
    turn = np.arctan2(p[:, 0], p[:, 2])
    u, v = turn * PAPER, p[:, 1] - MIDDLE
    out = np.stack([np.sin(turn), np.zeros(len(u)), np.cos(turn)], 1)
    right = np.stack([out[:, 2], np.zeros(len(u)), -out[:, 0]], 1)
    front = (s.flat[on] * out).sum(1) > 0
    field = lambda scale, octaves, seed, stretch=(1, 1, 1): s.field(scale, octaves, seed + 40 * k, stretch, on)
    fine, cloud = field(0.7, 3, 101), field(12, 3, 102)
    fibre = field(0.5, 2, 103, (6, 1, 6))
    luck = np.random.default_rng(80 + k)

    # Slightly crooked under the press, the colour a hair off the black.
    soft = 0.55 * float(np.median(s.grain[on])) * FINE * ART[0] / WIDE

    def pressed(image, dx, dy, turned):
        c, q = math.cos(turned), math.sin(turned)
        a, b = u * c + v * q + dx, v * c - u * q + dy
        return bilinear(blur(image, soft), (a / WIDE + 0.5) * ART[0] * FINE - 0.5, (0.5 - b / HIGH) * ART[1] * FINE - 0.5)

    slant = math.radians(luck.uniform(-0.6, 0.6))
    ink = pressed(plates[0], 0, 0, slant) * front
    tint = pressed(plates[1], luck.uniform(-0.35, 0.35), luck.uniform(-0.3, 0.3), slant) * front

    # Distance to its edge, folds, and blisters where the glue let go.
    edge = np.minimum(WIDE / 2 - np.abs(u), HIGH / 2 - np.abs(v)) + 0.9 * field(5, 3, 104)
    for (far, _, long) in [(np.hypot(u - TORN[k][0], v - TORN[k][1]) - TORN[k][2], 0, 0)]:
        edge = np.minimum(edge, far + 0.8 * fine)
    crease = np.zeros(len(on))
    folds = [(side * WIDE / 2, up * HIGH / 2, side * up * -1.0, long * 1.25) for side, up, long, _ in LIFTS[k]]
    for cx, cy, lean, long in folds:  # across every corner that lifted
        n = np.array([-np.sign(cx), -np.sign(cy)]) / math.sqrt(2)
        for more in (0.72, 1.0):
            d = (u - cx) * n[0] + (v - cy) * n[1] - long * more + 0.7 * field(6, 2, 105)
            line = bell(d, 0.32) * step(0.0, 0.35, field(7, 2, 106 + int(more * 10)) + 0.35)
            crease = np.maximum(crease, line)
            s.slope[on] += (right * n[0] + Y * n[1]) * (-0.5 * d / 0.32 * line)[:, None]
    for i in range(4):  # and where it wrinkled when it was wet
        a, c = math.radians(luck.uniform(60, 120)), luck.uniform(-26, 26)
        d = u * math.sin(a) - v * math.cos(a) - c + 2.4 * field(17, 2, 120 + i)
        some = step(0.05, 0.5, field(13, 2, 130 + i))
        line = bell(d, 0.45) * some
        crease = np.maximum(crease, 0.75 * line)
        s.slope[on] += (right * math.sin(a) - Y * math.cos(a)) * (-0.42 * d / 0.45 * line)[:, None]
    for axis, seed in ((right, 107), (np.broadcast_to(Y, right.shape), 108)):
        s.slope[on] += axis * (0.075 * field(9, 2, seed) + 0.05 * fibre + 0.03 * fine)[:, None]
    # Letterpress bites into the paper.
    s.dirt[on] = 0.0

    # Damp that rose from the foot and left its lines, grease of thumbs, mould.
    tide = v + HIGH / 2 - luck.uniform(9, 17) - 5.5 * field(16, 3, 109)
    damp = step(1.5, -1.5, tide)
    rim = bell(tide, 0.55) + 0.5 * bell(tide + 4.5 + 1.5 * cloud, 0.5)
    grease = np.zeros(len(on))
    for i in range(3):
        a, b, size = luck.uniform(-28, 28), luck.uniform(-20, 22), luck.uniform(6, 9)
        d = np.hypot((u - a) / 0.8, v - b)
        whorl = 0.75 + 0.25 * np.sin(np.hypot(u - a, (v - b + 2) * 0.8) * 6.3 + 1.5 * field(4, 2, 140 + i))
        grease = np.maximum(grease, step(size, size * 0.55, d) * whorl * luck.uniform(0.12, 0.26))
    spots = step(0.42, 0.62, field(2.3, 3, 110) + 0.35 * step(6, 0, edge) + 0.12 * damp)
    border = step(5.5, 0, edge)
    stain = 0.05 + 0.10 * np.clip(cloud, 0, 1) + 0.12 * damp + 0.26 * rim + grease + 0.42 * spots + 0.30 * border
    stain = stain + 0.35 * crease
    s.dirt[on] = np.clip(np.where(front, stain, 0.42 + 0.25 * cloud + 0.3 * spots + 0.2 * step(0.1, 0.5, field(3, 2, 112, (8, 1, 8)))), 0, 0.85)

    # The ink left first where it was rubbed: folds, borders, blisters.
    rubbed = np.clip(0.85 * crease + 0.75 * step(1.6, 0.2, edge) + 0.5 * step(0.30, 0.62, field(5, 3, 111)), 0, 1)
    rubbed = step(0.25, 0.85, rubbed + 0.35 * fine)
    solid = (0.90 + 0.10 * np.clip(fibre + 0.6 * fine, -1, 1)) * (1 - 0.82 * rubbed)
    bitten = step(-0.55, -0.35, 0.7 * fine + 0.5 * fibre)  # paper shows through a big solid
    s.tone[on] = np.clip(1 - 0.96 * ink * solid * bitten, 0, 1)
    s.wear[on] = np.clip(tint * (1 - ink) * solid * bitten, 0, 1)
    s.ao[on] = np.where(front, 1 - 0.45 * crease, 0.45)
