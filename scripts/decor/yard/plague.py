# The last weeks of the epidemic, with neither stone nor mason left: crosses
# knocked together from planks and branches, a grave with its alarm bell, the
# quicklime that went on top of everybody.
import math, random
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
import stone
from burial import Heap, clods_round, nail, pebbles
from camp import bag, block, pipe, turned
from craft import M, TAU, Skin, done, engrave, grimed, hollow, rand, rectangle, skirt, soak, tones, tuft
from graves import step
from joinery import beam, snapped
from plants import Tubes, spline
from ruin import splinters
from stone import build, gather, uv_box

NEEDS = ("camp", "ruin", "burial", "graves", "fabric", "plants")
BORROWS = ("joinery", "carving", "bodies", "bones", "light")
stone.PALETTE.update({
    "brass.bell": ((0.075, 0.08, 0.055), 0.85, 0.4),
    "plaster.quick": ((0.2, 0.2, 0.188), 1.0, 2.0),
    "burlap.sack": ((0.105, 0.092, 0.068), 0.95, 0.5),
    "burlap.lash": ((0.15, 0.125, 0.09), 0.95, 0.5),
    "bark.twig": ((0.085, 0.076, 0.064), 0.95, 0.8),
    "wood.clog": ((0.17, 0.125, 0.085), 0.9, 0.6),
    "steel.pail": ((0.12, 0.123, 0.127), 0.9, 0.8),
})


def lashing(at, wide, deep, slot, r, turns, sides=4, reach=0.05):
    """Cord crossed over a joint. wide: half width of the post, deep: (front,
    back) of the two timbers together."""
    out = []
    for s in (-1, 1):
        for k in range(turns):
            o = (k - (turns - 1) / 2) * r * 2.3
            x, z = wide + r, reach
            pts = [(-x, deep[0] + 0.01, -s * z), (0, deep[0] - r, 0), (x, deep[0] + 0.01, s * z), (x, deep[1] - 0.01, s * z), (0, deep[1] + r, 0), (-x, deep[1] - 0.01, -s * z)]
            out.append(uv_box(f.tube(M(slot), [Vector(at) + Vector((px + o * 0.4, py + rand(-0.001, 0.001), pz + o)) for px, py, pz in pts], r, sides, closed=True)))
    return out


def rag(at, wide, drop, seed, slot="linen.shroud"):
    """Strip torn from a shroud, tied on and left to the wind."""
    verts, faces, n = [], [], 7
    for i in range(n + 1):
        t = i / n
        c = Vector(at) + Vector((0.05 * math.sin(t * 3 + seed) * t + 0.07 * t * t, -0.012 - 0.05 * t * noise.noise(Vector((t * 2.5, seed, 0))), -drop * t))
        w = wide / 2 * (0.3 + 0.7 * min(1, t * 2.6)) * (1 - 0.35 * t * abs(noise.noise(Vector((t * 7, seed, 3)))))
        for k in (-1, 0, 1):
            verts.append(c + Vector((w * k, 0.016 * math.sin(k * 2.4 + t * 6 + seed), 0.09 * t * noise.noise(Vector((k * 3.1, seed, 1))))))
    for i in range(n):
        for k in range(2):
            a = i * 3 + k
            faces.append([a, a + 1, a + 4, a + 3])
    ob = uv_box(build(verts, faces, M(slot), smooth=60))
    return tones(ob, lambda c: 0.35 + 0.4 * noise.noise(c * 14))


def foot(w, d, seed, blades=9):
    return [skirt(rectangle(w, d, 0.05), 0.075, 0.045, seed=seed, deep=0.08), tuft(blades, 0.07, 0.3, (-w, -d - 0.02)), tuft(blades - 3, 0.05, 0.24, (w * 1.2, d))]


def cross_wood_a():
    """Two planks of a coffin nobody had time to finish, and a number."""
    random.seed("cross-wood-a")
    post = beam(M("oldwood.dark"), (0.098, 0.03, 1.36), (0, 0, 0.53), b=0.005, warp=0.016, cuts=4)
    for v in post.data.vertices:
        if v.co.z > 1.15:
            v.co.z += 0.34 * v.co.x
    bar = snapped(beam(M("oldwood.dark"), (0.62, 0.026, 0.094), b=0.005, warp=0.01, cuts=3), 1, 0.045)
    gone = lambda x, z: 0.55 * max(0, noise.noise(Vector((x * 26, z * 26, 2.2))) + 0.3)
    bar = gather([bar, engrave(Skin(bar), [("N.214", 0.058, -0.03, -0.029)], M("plaster.lime"), gone, depth=0.1, fine=1)])
    f.place(bar, (0.02, -0.031, 0.87), (0, 6, 0))
    parts = [post, bar]
    for x, z in ((-0.022, 0.892), (0.026, 0.85)):
        parts.append(nail((x, -0.046, z), (rand(-0.3, 0.3), -1, rand(-0.2, 0.2)), 0.008))
    parts += lashing((0.004, 0, 0.87), 0.05, (-0.046, 0.016), "rust.dark", 0.0022, 2, 3)
    parts.append(rag((-0.2, -0.05, 0.86), 0.11, 0.4, 1.7))
    ob = gather(parts)
    f.place(ob, rot=(5, -4.5, 0))
    ob = gather([ob, *foot(0.11, 0.05, 3.0)])
    soak(ob, lambda c: 0.9 * max(0, 1 - c.z / 0.3 + 0.6 * noise.noise(c * 8)))
    return done(ob, "cross-wood-a", ao=0.2, samples=32, wear=0.4, dirt=1.4, least=0.05)


def clog(triangles=200):
    """Wooden shoe of a child, toe toward -Y."""
    g = clay.Grid((-0.045, -0.112, -0.006), (0.045, 0.1, 0.082), 0.0044)
    p = g.p
    d = clay.smin(clay.blob(p, (0, -0.036, 0.027), (0.037, 0.058, 0.031)), clay.blob(p, (0, 0.042, 0.033), (0.032, 0.05, 0.039)), 0.022)
    d = clay.smin(d, clay.blob(p, (0, -0.09, 0.037), (0.012, 0.021, 0.012), (-24, 0, 0)), 0.016)
    d = clay.smax(d, -clay.blob(p, (0, 0.04, 0.066), (0.0235, 0.044, 0.05)), 0.006)
    d = clay.smax(d, 0.003 - p[..., 2], 0.004)
    d = clay.smax(d, -clay.slabbox(p, (0, 0.004, 0), (0.06, 0.016, 0.009), 0.004), 0.004)
    d = d + 0.0016 * clay.fbm(p * 40, 2, 3)
    ob = clay.reduce(clay.crumbs(g.mesh(d, M("wood.clog")), 0.03), triangles, angle=60)
    return uv_box(grimed(ob, g, d, 0.01, 1.6))


def cross_wood_b():
    """Two branches and a rope, for somebody small."""
    random.seed("cross-wood-b")
    wood = Tubes("bark.twig")
    wood.add([Vector((0.013 * math.sin(i * 1.7), 0.01 * math.cos(i * 2.1), -0.14 + 0.151 * i)) for i in range(8)], [0.029 - 0.0014 * i for i in range(8)], 7, ridge=0.3, seed=2.0)
    wood.add([Vector((-0.28 + 0.112 * i, -0.047 + 0.008 * math.sin(i * 2), 0.665 + 0.02 * math.sin(i * 1.3) + 0.012 * i)) for i in range(6)], [0.022, 0.0215, 0.021, 0.02, 0.018, 0.017], 7, base=True, ridge=0.3, seed=5.0)
    for at, d in (((0.01, 0, 0.36), (0.8, -0.35, 0.6)), ((-0.01, 0, 0.53), (-0.75, -0.2, 0.7)), ((0.15, -0.05, 0.7), (0.35, -0.2, 0.9)), ((-0.17, -0.05, 0.675), (-0.3, 0.1, -0.9))):
        d = Vector(d).normalized()
        wood.add([Vector(at), Vector(at) + d * 0.045, Vector(at) + d * 0.075], [0.013, 0.0105, 0.009], 5)
    parts = [wood.done()]
    parts += lashing((0, 0, 0.69), 0.024, (-0.069, 0.027), "burlap.lash", 0.0048, 3, 4, 0.034)
    # A rosary left on the arm: beads, then a cross that turned on its thread.
    drop, low = [], None
    for i in range(15):
        a = i / 14
        x = -0.19 + 0.1 * a
        q = Vector((x, -0.072, 0.655 - 0.2 * math.sin(math.pi * a) ** 0.8))
        drop.append(q)
        low = q if low is None or q.z < low.z else low
        parts.append(turned("ceramic.jet", [(0, -0.0058), (0.0058, 0), (0, 0.0058)], 5, q, (rand(0, 90), rand(0, 90), 0), smooth=70))
    parts.append(uv_box(f.tube(M("burlap.lash"), drop, 0.0011, 3)))
    parts.append(block("rust.dark", (0.006, 0.004, 0.05), low + Vector((0, 0, -0.034)), (0, 7, 25), b=0))
    parts.append(block("rust.dark", (0.03, 0.004, 0.006), low + Vector((0, 0, -0.026)), (0, 7, 25), b=0))
    ob = gather(parts)
    f.place(ob, rot=(-4, 7, 0))
    one, two = clog(), clog()
    f.place(one, (-0.085, -0.17, -0.004), (0, 0, 9))
    f.place(two, rot=(6, 97, 0))
    f.place(two, (0.03, -0.2, 0.03), (0, 0, -31))
    ob = gather([ob, one, two, *foot(0.07, 0.07, 6.0, 8)])
    soak(ob, lambda c: 0.9 * max(0, 1 - c.z / 0.26 + 0.6 * noise.noise(c * 8)))
    return done(ob, "cross-wood-b", ao=0.18, samples=32, wear=0.4, dirt=1.4, least=0.05)


def grave_bell():
    """Grave of somebody who feared to be buried alive: a pipe for the air, a
    cord for the hand, a bell for the sexton. The cord is taut."""
    random.seed("grave-bell")
    heap = Heap((0.68, 1.22), 0.019, 0.62)
    X, Y = heap.x, heap.y
    q = np.stack([X, Y, 0 * X], axis=-1)
    r = (np.abs(X / 0.5) ** 2.3 + np.abs(Y / 1.04) ** 2.8) ** (1 / 2.5) + 0.16 * clay.fbm(q * 1.9, 2, 3)
    h = 0.31 * np.clip(1 - np.abs(r) ** 1.7, 0, 1) ** 1.25 + 0.03 * clay.fbm(q * 5, 2, 6) * (r < 0.95)
    # Pushed up from below, then fallen in.
    h = h + 0.09 * np.exp(-(((X - 0.02) / 0.2) ** 2 + ((Y - 0.2) / 0.25) ** 2)) - 0.2 * np.exp(-(((X + 0.05) / 0.12) ** 2 + ((Y + 0.05) / 0.17) ** 2))
    h = np.clip(h, 0, None) * step(1.06 - r, 0.2)
    parts = [heap.mesh(h, "mud.dark", 1350, 5.0, 1.2), *pebbles(heap, 20, (0.42, 0.9))]
    rim = [(0.5 * math.cos(TAU * k / 14), 1.02 * math.sin(TAU * k / 14)) for k in range(14)]
    parts += clods_round(rim, 13, 0.14)

    # Stove pipe, driven in askew.
    px, py = 0.07, 0.5
    base = heap.at(px, py)
    chimney = [turned("rust.sheet", [(0.037, -0.16), (0.037, 0.1), (0.041, 0.104), (0.041, 0.112), (0.037, 0.116), (0.037, 0.27), (0.044, 0.276), (0.044, 0.287), (0.033, 0.287), (0.032, 0.2)], 12, smooth=35),
               hollow(turned("steel.pit", [(0.033, 0.205), (0, 0.205)], 12, tone=0))]
    pipe_ = f.place(gather(chimney), (px, py, base), (7, -5, 0))
    parts.append(pipe_)
    mouth = Vector((px, py, base)) + Vector((-0.025, -0.035, 0.28))

    # Crook of a lamp: it was the only iron left.
    path, _ = spline([(0.13, 1.0, -0.22, 1), (0.125, 0.99, 0.5, 1), (0.115, 0.97, 1.02, 1), (0.1, 0.9, 1.17, 1), (0.09, 0.77, 1.225, 1), (0.08, 0.645, 1.18, 1), (0.078, 0.6, 1.09, 1), (0.08, 0.625, 1.045, 1), (0.08, 0.65, 1.065, 1)], 0.09)
    parts.append(pipe("rust.bar", path, 0.0115, 7))
    hang = Vector((0.079, 0.603, 1.056))
    bell = [turned("brass.bell", [(0, -0.026), (0.021, -0.028), (0.034, -0.038), (0.04, -0.058), (0.045, -0.088), (0.056, -0.116), (0.071, -0.134), (0.07, -0.14), (0.055, -0.13), (0.04, -0.092), (0.032, -0.05), (0, -0.044)], 16, smooth=50),
            uv_box(f.tube(M("rust.dark"), [(0.014 * math.cos(TAU * k / 7), 0, -0.014 + 0.016 * math.sin(TAU * k / 7)) for k in range(7)], 0.0035, 4, closed=True)),
            turned("rust.dark", [(0.003, -0.04), (0.004, -0.13), (0.013, -0.142), (0.015, -0.155), (0.009, -0.168), (0, -0.17)], 7)]
    bell = f.place(gather(bell), rot=(17, 3, 0))
    tip = f.place(f.box(M("rust.dark"), (0.001,) * 3, (0, 0, -0.165), b=0), rot=(17, 3, 0))
    end = hang + sum((v.co for v in tip.data.vertices), Vector()) / 8
    stone.bpy.data.objects.remove(tip)
    parts.append(f.place(bell, hang))
    line = [end.lerp(mouth, t) + Vector((0, 0, -0.004 * math.sin(math.pi * t))) for t in (0, 0.25, 0.5, 0.75, 1)] + [mouth + Vector((0, 0.004, -0.09))]
    parts.append(pipe("burlap.lash", line, 0.0042, 5))
    # What is left of the wreath its knot was hidden with.
    parts += [tuft(12, 0.07, 0.3, (0.2, 0.96)), tuft(9, 0.08, 0.26, (-0.42, -0.7)), tuft(8, 0.08, 0.3, (0.47, 0.3))]
    ob = gather(parts)
    soak(ob, lambda c: 0.6 * max(0, 0.3 + noise.noise(c * 2.4) + 0.4 * (0.2 - c.z)))
    return done(ob, "grave-bell", ao=0.3, samples=32, least=0.05)


def open_sack():
    """Sack standing with its hem rolled down, half its lime gone."""
    g = clay.Grid((-0.23, -0.21, -0.012), (0.23, 0.21, 0.47), 0.0118)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    a, r = np.arctan2(y, x), np.hypot(x / 0.17, y / 0.148)
    wide = np.interp(z, [0, 0.05, 0.2, 0.33, 0.42], [0.88, 1.05, 1.08, 0.94, 0.98])
    d = np.maximum((r - wide + 0.05 * np.cos(a * 7 + 5 * np.sin(z * 9)) * np.clip(z / 0.4, 0, 1) ** 2) * 0.145, np.maximum(-z, z - 0.41))
    hem = np.hypot((r - 1.0 + 0.05 * np.cos(a * 5 + 1)) * 0.15, z - 0.402 - 0.012 * np.sin(a * 2)) - 0.02
    d = np.maximum(clay.smin(d, hem, 0.014), -np.maximum((r - 0.84) * 0.145, 0.33 - z))
    d = d + 0.008 * clay.fbm(p * 7, 3, 4)
    ob = clay.reduce(clay.crumbs(g.mesh(d, M("burlap.sack")), 0.05), 420, angle=80)
    lime = f.rough(f.lathe(M("plaster.quick"), [(0.142, 0.315), (0.1, 0.35), (0.045, 0.372), (0, 0.376)], 12, smooth=70), 0.014, 9)
    return gather([uv_box(grimed(ob, g, d, 0.018, 1.4)), uv_box(f.place(lime, scale=(1, 0.88, 1)))])


def lime_sacks():
    """Quicklime for the pits: two sacks, a third opened, the pail, the paddle."""
    random.seed("lime-sacks")
    parts = []
    for seed, size, at, rot, words in ((21.0, (0.64, 0.42, 0.2), (-0.26, 0.12, 0.085), (0, 0, 9), None), (34.0, (0.62, 0.4, 0.19), (-0.21, 0.09, 0.245), (4, -3, -21), [("CHAUX", 0.075, 0, 0.012), ("VIVE", 0.075, 0, -0.092)])):
        o = bag(seed, *size, 0.15, triangles=260)
        o.data.materials[0] = M("burlap.sack")
        if words:
            skin = Skin(o)
            gone = lambda x, z: 0.6 * max(0, noise.noise(Vector((x * 20, z * 20, 5.5))) + 0.25)
            o = gather([o, engrave(skin, words, M("plaster.lime"), gone, depth=0.1, cut=lambda x, y: skin.cast((x, y, 1), (0, 0, -1)), fine=1)])
        # Mud from the ground up; the lime itself stays white.
        parts.append(tones(f.place(o, at, rot), lambda c: min(0.7, max(0.0, 0.7 - c.z / 0.16 + 0.5 * noise.noise(c * 5))), "joint"))
    parts.append(f.place(open_sack(), (0.31, 0.14, -0.006), (0, 2, 35)))
    # Pail, scalded white inside, and what missed the grave.
    pail = [turned("steel.pail", [(0, 0.012), (0.104, 0.012), (0.106, 0.0), (0.11, 0.012), (0.137, 0.235), (0.145, 0.239), (0.145, 0.25), (0.133, 0.25), (0.112, 0.085)], 16, smooth=35),
            uv_box(f.rough(f.lathe(M("plaster.quick"), [(0.116, 0.115), (0.07, 0.088), (0, 0.08)], 12, smooth=70), 0.012, 12)),
            pipe("rust.dark", [(0.141 * math.cos(t), -0.05 * math.sin(t), 0.225 - 0.09 * math.sin(t)) for t in (0, 0.5, 1.05, math.pi / 2, 2.09, 2.64, math.pi)], 0.004, 5)]
    for s in (-1, 1):
        pail.append(block("rust.dark", (0.008, 0.03, 0.036), (s * 0.139, 0, 0.222), b=0.002))
    parts.append(f.place(gather(pail), (0.16, -0.3, -0.008), (2, -2, 24)))
    paddle = gather([beam(M("oldwood.dark"), (0.028, 0.024, 0.66), (0, 0, 0.49), b=0.006, warp=0.008, cuts=2), beam(M("oldwood.dark"), (0.085, 0.017, 0.2), (0, 0, 0.1), b=0.005)])
    parts.append(f.place(paddle, (0.1, -0.265, 0.075), (13, 17, 30)))
    # Spilled lime: a real heap, thin and ragged, its crumbs all around.
    heap = Heap((0.62, 0.46), 0.0125, 0.2)
    q = np.stack([heap.x, heap.y, 0 * heap.x], axis=-1)
    r = np.minimum(np.hypot((heap.x - 0.2) / 0.36, (heap.y + 0.13) / 0.24), np.hypot((heap.x + 0.26) / 0.2, (heap.y + 0.26) / 0.13)) + 0.5 * clay.fbm(q * 4.5, 3, 7)
    h = np.clip(0.05 * np.clip(1 - np.abs(r), 0, 1) ** 0.8 + 0.018 * (r < 1), 0, None) * step(1.02 - r, 0.12)
    parts.append(heap.mesh(h, "plaster.quick", 420, 3.0, 0.45))
    parts += splinters(26, (0.75, 1.5), 8, "plaster.quick", (0.42, 0.34))
    return done(gather(parts), "lime-sacks", ao=0.25, samples=40, wear=0.2, least=0.04)


PROPS = {
    "cross-wood-a": cross_wood_a,
    "cross-wood-b": cross_wood_b,
    "grave-bell": grave_bell,
    "lime-sacks": lime_sacks,
}
