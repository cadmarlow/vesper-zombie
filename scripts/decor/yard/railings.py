# Wrought iron: the railing of the churchyard, whole and pushed over, its gate,
# and the iron cross of a village smith.
import math, random
import bpy
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from craft import M, TAU, Skin, crusted, done, engrave, moss, rand, rectangle, skirt, soak, tuft
from fabric import drape
from joinery import scroll
from plants import Tubes
from stone import build, gather, loft, stain, tint_faces, uv_box

NEEDS = ("plants", "fabric")
BORROWS = ("joinery",)
IRON, HEAD = "rust.bar", "rust.dark"


def rod(size, at, slot=IRON, rot=(0, 0, 0), cuts=0, tone=0.35):
    """Square forged bar. cuts: extra rings, for one that has to bend."""
    ob = f.box(M(slot), size, b=0)
    if cuts:
        axis = size.index(max(size))
        co, faces = [], []
        half = [q / 2 for q in size]
        u, v = [i for i in range(3) if i != axis]
        for i in range(cuts + 2):
            for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                p = [0, 0, 0]
                p[axis], p[u], p[v] = half[axis] * (2 * i / (cuts + 1) - 1), half[u] * a, half[v] * b
                co.append(p)
        for i in range(cuts + 1):
            for k in range(4):
                j = (k + 1) % 4
                faces.append([i * 4 + k, i * 4 + j, i * 4 + 4 + j, i * 4 + 4 + k])
        n = (cuts + 1) * 4
        faces += [[3, 2, 1, 0], [n, n + 1, n + 2, n + 3]]
        bpy.data.objects.remove(ob)
        ob = build(co, faces if axis != 1 else [q[::-1] for q in faces], M(slot))
    f.shade(ob, 30)
    return tint_faces(uv_box(f.place(ob, at, rot)), random.random() * tone)


def curl(points, deep, thick, slot=IRON, y=0.0, taper=0.5):
    """Flat bar bent on the anvil along (x, z) points, thinner at its end."""
    n = len(points)
    P = [Vector((x, z)) for x, z in points]
    rings = []
    for i, p in enumerate(P):
        d = (P[min(n - 1, i + 1)] - P[max(0, i - 1)]).normalized()
        s = Vector((-d.y, d.x)) * thick / 2
        w = deep / 2 * (1 - (1 - taper) * i / (n - 1))
        rings.append([Vector((p.x + s.x * a, y + w * b, p.y + s.y * a)) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    return tint_faces(loft(M(slot), rings, cap=(True, True), smooth=35), random.random() * 0.35)


def spear(at, size=1.0, slot=HEAD, wide=0.021):
    """Lance head with its collar."""
    ob = f.lathe(M(slot), [(0.0085, -0.004), (0.0165, 0.006), (0.0165, 0.016), (0.008, 0.028), (wide, 0.068), (0.012, 0.125), (0.0, 0.185)], 4, smooth=25)
    f.place(ob, rot=(0, 0, 45))
    f.place(ob, scale=(size, size * 0.62, size))
    return tint_faces(uv_box(f.place(ob, at, (rand(-2, 2), rand(-3, 3), rand(-5, 5)))), random.random() * 0.4)


def panel(cuts=0, lost=(6,), headless=(3, 11)):
    """Length of railing between two stanchions, 2.5 m from end to end."""
    parts = []
    for s in (-1, 1):
        parts.append(rod((0.042, 0.042, 1.98), (s * 1.21, 0, 0.9), cuts=cuts))
        knob = f.lathe(M(HEAD), [(0.026, 0), (0.03, 0.012), (0.014, 0.028), (0.031, 0.056), (0.026, 0.084), (0.008, 0.108), (0, 0.118)], 7, smooth=50)
        parts.append(uv_box(f.place(knob, (s * 1.21, 0, 1.885))))
    for z, h in ((0.2, 0.036), (1.36, 0.03), (1.56, 0.034)):
        parts.append(rod((2.4, 0.014, h), (0, 0, z), cuts=cuts * 2 + 1 if cuts else 0))
    count, pitch = 16, 2.42 / 17
    for k in range(count):
        x = -1.21 + pitch * (k + 1)
        if k in lost:
            # Rusted through: the stub is still in the lower rail.
            parts.append(rod((0.0165, 0.0165, 0.24), (x, 0, 0.2), HEAD))
            continue
        top = 1.72 + 0.035 * (k % 2)
        parts.append(rod((0.0165, 0.0165, top - 0.09), (x + rand(-0.003, 0.003), 0, (top + 0.09) / 2), rot=(0, 0, rand(-9, 9)), cuts=cuts))
        if k not in headless:
            parts.append(spear((x, 0, top), rand(0.93, 1.05)))
        if k < count - 1 and k + 1 not in lost and k % 2 == 0:
            # Pair of scrolls back to back in the frieze.
            c = x + pitch / 2
            for s in (-1, 1):
                pts = scroll((c, 1.46 + s * 0.037), 0.036, -90 * s, 290, 6, 0.6)
                parts.append(curl(pts, 0.012, 0.0055))
    for k in range(8):
        # Short bars between the long ones, against the dogs.
        x = -1.21 + pitch * (2 * k + 1.5)
        if k == 5:
            continue
        parts.append(rod((0.0125, 0.0125, 0.46), (x, 0, 0.32)))
        parts.append(spear((x, 0, 0.55), 0.55))
    return parts


def creeper(path, r=0.007, slot="bark.dead"):
    """Dead bindweed: a stem winding along (x, z) points, a few tendrils."""
    t = Tubes(slot)
    pts = []
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        for i in range(4):
            k = i / 4
            a = (len(pts)) * 1.25
            pts.append(Vector((ax + (bx - ax) * k, 0.019 * math.sin(a), az + (bz - az) * k + 0.016 * math.cos(a))))
    pts.append(Vector((path[-1][0], 0, path[-1][1])))
    n = len(pts)
    t.add(pts, [r * (1 - 0.75 * i / n) for i in range(n)], 3, tip=True, tone=0.2)
    for i in range(2, n - 1, 3):
        d = Vector((rand(-1, 1), rand(-0.9, 0.9), rand(-1.1, 0.3))).normalized()
        q = pts[i] + d * rand(0.05, 0.12)
        t.add([pts[i], q, q + Vector((rand(-0.04, 0.04), rand(-0.03, 0.03), -rand(0.03, 0.09)))], [r * 0.45, r * 0.35, r * 0.2], 3, tip=True, tone=0.2)
    return t.done()


def fence():
    random.seed("fence")
    parts = panel()
    parts.append(creeper([(1.12, 0.0), (1.03, 0.4), (0.86, 0.66), (0.92, 1.02), (0.64, 1.3), (0.22, 1.38), (-0.1, 1.56)]))
    ob = gather(parts)
    ob = gather([ob, tuft(7, 0.06, 0.4, (-0.62, 0.02)), tuft(6, 0.05, 0.36, (0.95, -0.02))])
    return done(ob, "fence", ao=0.1, ground=False, samples=24)


def fence_bent():
    """The crowd leaned on it until it gave way."""
    random.seed("fence-bent")
    ob = gather(panel(cuts=4, lost=(5, 9), headless=(2, 7, 8, 13)))
    for v in ob.data.vertices:
        x, y, z = v.co
        k = max(0, 1 - ((x - 0.12) / 1.25) ** 2) ** 0.75
        # One stanchion was torn out of its lead, the other one held.
        a = math.radians(47 * k + 13 * max(0, x / 1.21) ** 2) * (0.45 + 0.55 * min(1, z / 1.3))
        bar = round((x + 1.21) / (2.42 / 17))
        wild = noise.noise(Vector((bar * 1.7, z * 1.1, 4.0))) * 0.17 * k * min(1, z / 0.5)
        v.co.y = y * math.cos(a) - math.sin(a) * z + noise.noise(Vector((bar * 2.3, z * 1.3, 9.0))) * 0.12 * k * min(1, z / 0.5)
        v.co.z = z * math.cos(a) + y * math.sin(a) - 0.07 * k
        v.co.x = x + wild
    parts = [ob]
    rag = drape("linen.shroud", (0.34, 0.6), (-0.18, -1.02, 1.32), 20, [ob], 150, cell=0.036, frames=34, seed=9.0, torn=0.3, holes=0.12, floor=False)
    stain(rag, lambda c: 0.8 * max(0, 0.45 + noise.noise(c * 7)))
    parts.append(rag)
    parts.append(tuft(8, 0.07, 0.4, (-0.8, 0.02)))
    return done(gather(parts), "fence-bent", ao=0.1, samples=24)


def gate_iron():
    """Leaf of the cemetery gate, hinged at the origin."""
    random.seed("gate-iron")
    w, parts = 1.48, []
    sweep = lambda x: 2.02 + 0.2 * (1 - math.cos(math.pi * x / w)) / 2
    parts.append(rod((0.044, 0.036, 2.42), (0.022, 0, 1.25)))
    parts.append(rod((0.038, 0.032, 2.14), (w - 0.019, 0, 1.14)))
    for z, h in ((0.1, 0.05), (0.78, 0.04), (0.98, 0.034), (1.78, 0.034)):
        parts.append(rod((w - 0.06, 0.022, h), (w / 2, 0, z)))
    top = [(0.03 + (w - 0.06) * i / 9, sweep(0.03 + (w - 0.06) * i / 9)) for i in range(10)]
    parts.append(curl(top, 0.026, 0.034, taper=1.0))
    # Riveted sheet, eaten along the bottom.
    n = 15
    low = [(0.045 + (w - 0.09) * i / n, 0.105 + max(0, 0.17 * noise.noise(Vector((i * 0.7, 3.0, 0))) + rand(-0.01, 0.02)) * (1.6 if 4 < i < 12 else 0.5)) for i in range(n + 1)]
    sheet = f.prism(M("rust.sheet"), low + [(w - 0.045, 0.77), (0.045, 0.77)], 0.004, b=0)
    parts.append(uv_box(sheet))
    for x in np.linspace(0.09, w - 0.09, 9):
        for y in (-0.0035, 0.0035):
            o = f.lathe(M(HEAD), [(0.011, 0), (0.008, 0.005), (0, 0.007)], 5, smooth=60)
            parts.append(uv_box(f.place(o, (x, y, 0.735), (90 if y < 0 else -90, 0, 0))))
    count = 9
    for k in range(count):
        x = 0.044 + (w - 0.082) * (k + 1) / (count + 1)
        if k == 6:
            parts.append(rod((0.019, 0.019, 0.33), (x, 0, 1.13), HEAD))
            continue
        h = sweep(x) + 0.09
        bend = 0 if k != 5 else 2.2
        parts.append(rod((0.019, 0.019, h - 0.78), (x, 0, (h + 0.78) / 2), rot=(0, bend, rand(-6, 6))))
        parts.append(spear((x + (0.03 if bend else 0), 0, h), 1.12))
    for s, cx in ((1, 0.044), (-1, w - 0.038)):
        # Brackets in the upper corners, scrolls under the middle rail.
        parts.append(curl(scroll((cx + s * 0.1, 1.68), 0.085, 90, 300 * s, 10, 0.62), 0.016, 0.007))
    for k in range(5):
        cx = 0.19 + 0.275 * k
        for s in (-1, 1):
            pts = scroll((cx + s * 0.055, 0.88), 0.066, 90 - s * 90, -330 * s, 10, 0.66)
            parts.append(curl(pts, 0.015, 0.0065))
        parts.append(uv_box(f.box(M(HEAD), (0.02, 0.024, 0.04), (cx, 0, 0.88), b=0)))
    # Lock box, handle, the two pintles.
    parts.append(uv_box(f.box(M(HEAD), (0.13, 0.05, 0.17), (w - 0.1, 0, 1.15), b=0.006)))
    for y in (-1, 1):
        parts.append(f.tube(M(HEAD), [(w - 0.075, y * 0.024, 1.18), (w - 0.075, y * 0.06, 1.18), (w - 0.12, y * 0.066, 1.176), (w - 0.18, y * 0.064, 1.165)], 0.008, 5))
    for z in (0.32, 1.92):
        parts.append(uv_box(f.cylinder(M(HEAD), 0.021, 0.085, (0.0, 0, z), sides=8, b=0.003)))
        parts.append(rod((0.3, 0.008, 0.04), (0.15, -0.017, z), HEAD))
        parts.append(rod((0.3, 0.008, 0.04), (0.15, 0.017, z), HEAD))
    # The chain that did not hold.
    for k in range(9):
        o = f.tube(M(HEAD), [(0.011 * math.cos(a), 0, 0.021 * math.sin(a)) for a in np.linspace(0, TAU, 7, endpoint=False)], 0.0036, 3, closed=True)
        p = (w - 0.045 - 0.02 * math.sin(k * 1.3), -0.036 - 0.004 * (k % 2), 1.05 - 0.034 * k)
        parts.append(uv_box(f.place(o, p, (rand(-8, 8), rand(-8, 8), 90 * (k % 2) + rand(-20, 20)))))
    return done(gather(parts), "gate-iron", ao=0.12, ground=False, samples=24)


def fleur(at, turn, size=1.0):
    """Forged lily at the end of an arm; turn: bearing in the XZ plane."""
    outline = [(-0.012, 0), (0.012, 0), (0.014, 0.02), (0.045, 0.03), (0.058, 0.062), (0.04, 0.074), (0.04, 0.052), (0.022, 0.048), (0.03, 0.085), (0.0, 0.142), (-0.03, 0.085), (-0.022, 0.048), (-0.04, 0.052), (-0.04, 0.074), (-0.058, 0.062), (-0.045, 0.03), (-0.014, 0.02)]
    ob = f.prism(M(HEAD), [(x * size, z * size) for x, z in outline], 0.011, b=0.002, segments=1)
    return uv_box(f.place(ob, at, (0, turn, 0)))


def cross_iron():
    """Smith's cross: two parallel bars filled with scrolls, an enamel plate."""
    random.seed("cross-iron")
    parts = []
    base, top, mid, arm, gap = 0.2, 1.42, 1.05, 0.26, 0.043
    for s in (-1, 1):
        parts.append(rod((0.017, 0.026, mid - gap - base), (s * gap, 0, (mid - gap + base) / 2)))
        parts.append(rod((0.017, 0.026, top - mid - gap), (s * gap, 0, (top + mid + gap) / 2)))
        for u in (-1, 1):
            parts.append(rod((arm - gap + 0.008, 0.026, 0.017), (u * (arm + gap) / 2, 0, mid + s * gap)))
    for at, turn in (((0, 0, top), 0), ((arm, 0, mid), 90), ((-arm, 0, mid), -90)):
        d = Vector((math.sin(math.radians(turn)), 0, math.cos(math.radians(turn))))
        parts.append(uv_box(f.box(M(HEAD), (0.112, 0.034, 0.02), at, (0, turn, 0), b=0.003)))
        # The right arm lost its lily.
        if turn != 90:
            parts.append(fleur(Vector(at) + d * 0.008, turn, 1.35))
    # S scrolls between the bars.
    pair = lambda x, z, across: [curl(scroll((x + (s * 0.03 if across else 0), z + (0 if across else s * 0.03)), 0.029, (90 + 90 * s) if across else -90 * s, 300, 6, 0.6), 0.02, 0.008) for s in (-1, 1)]
    for z in (0.3, 0.43, 0.56, 0.69, 1.19, 1.32):
        parts += pair(0, z, False)
    for u in (-1, 1):
        parts += pair(u * 0.165, mid, True)
    # Rays between the arms, great scrolls at the foot.
    for sx in (-1, 1):
        for sz in (-1, 1):
            if sx > 0 and sz > 0:
                continue
            c = (sx * 0.118, mid + sz * 0.118)
            parts.append(curl(scroll(c, 0.075, 180 if sx > 0 else 0, -310 * sx * sz, 9, 0.7), 0.021, 0.0095))
        parts.append(curl(scroll((sx * 0.145, base + 0.12), 0.1, 180 if sx > 0 else 0, -330 * sx, 10, 0.7), 0.022, 0.011))
    # Enamel plate at the crossing, chipped down to the iron.
    wide, high, z0 = 0.105, 0.078, mid
    plate = f.lathe(M("plaster.plate"), [(0, 0.017), (0.6, 0.0145), (0.86, 0.008), (0.93, 0.0105), (1, 0.002), (0.97, -0.004)], 22, smooth=40)
    f.place(plate, scale=(wide, high, 1))
    plate = uv_box(f.place(plate, (0, -0.016, z0), (90, 0, 0)))
    # Grime holds to the rim, and the rain brings the rust of the bars down it.
    crusted(plate, lambda c: 0.75 * max(0, math.hypot(c.x / wide, (c.z - z0) / high) - 0.5) / 0.5 + 0.3 * max(0, (c.z - z0) / high) + 0.6 * noise.noise(Vector((c.x * 26, c.z * 9, 3))) + 0.12)
    skin = Skin(plate)
    lost = lambda x, z: 1.0 if noise.noise(Vector((x * 24, z * 24, 5.5))) > 0.36 else 0.0
    text = [("ICI REPOSE", 0.0115, 0, z0 + 0.036), ("LÉON GUÉRIN", 0.0175, 0, z0 + 0.004), ("1851-1893", 0.015, 0, z0 - 0.026), ("REGRETS", 0.0115, 0, z0 - 0.049)]
    parts += [plate, engrave(skin, text, M("mud.ink"), lost, depth=0.0)]
    for a, k in ((0.6, 0.93), (2.4, 0.9), (3.7, 0.95), (4.4, 0.82), (5.6, 0.92)):
        c = Vector((wide * k * math.cos(a), z0 + high * k * math.sin(a)))
        ring, r = [], rand(0.007, 0.017)
        for i in range(8):
            t = TAU * i / 8
            q = r * rand(0.6, 1.15)
            h = skin.front(c.x + q * math.cos(t), c.y + q * math.sin(t))
            if h:
                ring.append(h[0] + h[1] * 0.0008)
        if len(ring) > 4:
            parts.append(uv_box(build(ring, [list(range(len(ring)))], M(HEAD))))
    ob = gather(parts)
    f.place(ob, (0, 0, -base))
    f.place(ob, (0, 0, base - 0.01), (-3, 3.2, 0))
    # The stone it was leaded into.
    g = clay.Grid((-0.27, -0.21, -0.1), (0.27, 0.21, 0.3), 0.0075)
    d = clay.slabbox(g.p, (0, 0, 0.05), (0.215, 0.155, 0.135), 0.02)
    d = np.maximum(d, (np.abs(g.p[..., 0]) - 0.15) * 0.6 + (g.p[..., 2] - 0.185) * 0.8)
    d = np.maximum(d, (np.abs(g.p[..., 1]) - 0.09) * 0.6 + (g.p[..., 2] - 0.185) * 0.8)
    d = d + 0.011 * clay.fbm(g.p * 9, 3, 3) + 0.004 * np.maximum(0, clay.noise3(g.p * 30, 5))
    block = uv_box(clay.reduce(clay.crumbs(g.mesh(d, M("limestone.grave")), 0.05), 420, angle=50))
    soak(block, lambda c: 0.8 * max(0, 1.1 - c.z / 0.2 + 0.6 * noise.noise(c * 7)))
    green = moss(g, d, lambda p: 0.75 - p[:, 2] / 0.3, 0.01, 160, seed=4.0, floor=-0.03)
    # A wreath of glass beads slid down to the foot: people brought those
    # instead of flowers.
    n, beads = 26, []
    for s in (0, math.pi):
        rings = []
        for i in range(n):
            a = TAU * i / n
            out, u, q = Vector((math.cos(a), 0, 1.08 * math.sin(a))), a * 6 + s, 0.0185 + rand(-0.003, 0.003)
            c = out * 0.115 + (out * math.cos(u) + Vector((0, 1, 0)) * math.sin(u)) * 0.0165
            rings.append([c + (out * math.cos(TAU * k / 4 + u) + Vector((0, 1, 0)) * math.sin(TAU * k / 4 + u)) * q for k in range(4)])
        beads.append(loft(M("ceramic.jet"), [*rings, rings[0]], smooth=170))
    beads = f.place(gather(beads), (0.075, -0.125, 0.31), (-24, 8, 9))
    parts = [ob, block, green, beads, skirt(rectangle(0.43, 0.31, 0.13), 0.06, 0.04, seed=2.0), tuft(10, 0.05, 0.36, (-0.2, -0.17)), tuft(7, 0.05, 0.3, (0.17, -0.18))]
    return done(gather(parts), "cross-iron", ao=0.12, samples=32)


PROPS = {
    "fence": fence,
    "fence-bent": fence_bent,
    "gate-iron": gate_iron,
    "cross-iron": cross_iron,
}
