# The camp of the epidemic: site lamp, storm lantern, cable and sandbags. The
# only things of this kit made in a factory, and none of them is clean.
import math, random
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
import stone
from bodies import blood
from craft import M, TAU, bloodied, done, rand, soak, tones
from ruin import ashlar
from stone import gather, loft, tint_faces, uv_box

NEEDS = ("ruin", "burial", "fabric", "plants")
BORROWS = ("joinery", "carving", "bodies", "bones", "light")
stone.PALETTE.update({
    "painted.yellow": ((0.27, 0.18, 0.03), 0.65, 0.6),
    "steel.dull": ((0.13, 0.13, 0.127), 0.85, 1.0),
    "rubber.cable": ((0.34, 0.34, 0.35), 0.75, 0.5),
    "ceramic.lamp": ((0.42, 0.4, 0.36), 0.7, 0.8),
    # A flame ten centimetres away: anything paler burns out.
    "limestone.lit": ((0.05, 0.047, 0.042), 0.95, 1.2),
    "rust.lit": ((0.085, 0.07, 0.058), 0.9, 0.5),
    "brass.lit": ((0.16, 0.13, 0.09), 0.9, 0.4),
    "mud.sand": ((0.62, 0.55, 0.42), 1.0, 2.0),
})


def pipe(slot, points, r, sides=8, smooth=0.0, tone=0.2):
    return uv_box(tint_faces(f.tube(M(slot), points, r, sides, smooth_path=smooth), random.random() * tone))


def turned(slot, profile, sides=12, at=(0, 0, 0), rot=(0, 0, 0), smooth=40, tone=0.2):
    return uv_box(tint_faces(f.lathe(M(slot), profile, sides, at, rot, smooth), random.random() * tone))


def block(slot, size, at=(0, 0, 0), rot=(0, 0, 0), b=0.004, tone=0.2):
    return uv_box(tint_faces(f.box(M(slot), size, at, rot, b=b, segments=1), random.random() * tone))


# ------------------------------------------------------------------ sandbags
def bag(seed, long_=0.54, wide=0.34, high=0.165, empty=0.0, triangles=130):
    """Burlap sack, filled and beaten flat: tight in the middle, thin at the
    seam, with the pleats that run from a tied corner."""
    rng = random.Random(seed)
    g = clay.Grid((-long_ / 2 - 0.05, -wide / 2 - 0.03, -high / 2 - 0.03), (long_ / 2 + 0.05, wide / 2 + 0.03, high / 2 + 0.03), 0.0125)
    p = g.p
    x, y, z = p[..., 0] / (long_ / 2), p[..., 1] / (wide / 2), p[..., 2] / (high / 2)
    plan = (np.abs(x) ** 3.6 + np.abs(y) ** 3.0) ** (1 / 3.3)
    full = np.sqrt(np.clip(1 - np.clip(plan, 0, 1) ** 2.6, 0, 1)) * (1 - 0.35 * empty * (0.5 + 0.5 * x))
    # Sand settles: the belly hangs lower than the top is round.
    d = np.maximum((np.abs(z + 0.08 * (1 - plan)) - full) * high * 0.42, (plan - 1) * wide * 0.4)
    ends = np.clip((np.abs(x) - 0.55) / 0.45, 0, 1)
    pleat = np.cos(np.arctan2(y, 1.25 - np.abs(x)) * 15 + rng.uniform(0, 6)) * ends
    d = d - 0.006 * pleat + 0.009 * clay.fbm(p * 7, 3, seed) + 0.0035 * clay.fbm(p * 24, 2, seed + 4)
    # The sewn end stands up like a hem.
    hem = np.maximum(np.abs(p[..., 0] - long_ / 2 - 0.004) - 0.02, np.maximum(np.abs(p[..., 1]) - wide * 0.4, np.abs(p[..., 2] + 0.01 * np.sin(p[..., 1] * 40 + seed)) - 0.0085))
    d = clay.smin(d, hem, 0.014)
    ob = clay.reduce(clay.crumbs(g.mesh(d, M("burlap.sand")), 0.04), triangles, angle=80)
    return uv_box(tint_faces(ob, rng.random() * 0.35))


def sandbags():
    """Four courses in bond; the top one was dragged down by something."""
    random.seed("sandbags")
    parts, k = [], 0
    high = 0.142
    for row in range(4):
        n = (4, 4, 3, 2)[row]
        z = 0.07 + row * high
        for deep in ((-0.24, 0.2) if row < 2 else (-0.1,) if row == 3 else (-0.21, 0.16)):
            for i in range(n):
                k += 1
                x = (i - (n - 1) / 2) * 0.485 + (0.12 if row % 2 else -0.02) * (1 if row != 1 else 0.4) + rand(-0.018, 0.018)
                if row == 2:
                    x -= 0.16
                if row == 3:
                    x -= 0.3
                o = bag(k * 3.7, rand(0.52, 0.56), rand(0.37, 0.41), rand(0.17, 0.185), rand(0, 0.5), triangles=118)
                # Bags bend over the gap between the two they lie on.
                for v in o.data.vertices:
                    v.co.z -= 0.028 * math.cos(v.co.x / 0.27 * math.pi) * (row > 0) * -0.35 + 0.02 * (v.co.x / 0.27) ** 2 * (row > 0)
                f.place(o, rot=(rand(-4, 4), rand(-3, 3), rand(-6, 6) + (180 if random.random() < 0.5 else 0)))
                parts.append(f.place(o, (x, deep + rand(-0.02, 0.02), z + rand(-0.006, 0.006))))
    # One slid down in front, one burst: its sand ran out.
    slid = bag(91.0, 0.54, 0.38, 0.165, 0.6)
    f.place(slid, rot=(31, 6, 74))
    parts.append(f.place(slid, (0.86, -0.2, 0.17)))
    flat = bag(95.0, 0.52, 0.36, 0.11, 1.0)
    f.place(flat, rot=(2, -3, 24))
    parts.append(f.place(flat, (0.42, -0.52, 0.04)))
    cone = np.linspace(0, TAU, 15)[:-1]
    rings = [[Vector((0.7 + r * math.cos(a) * (1.25 + 0.3 * math.sin(a * 2 + 1)), -0.55 + r * math.sin(a) * (1 + 0.25 * math.cos(3 * a)), h + 0.006 * math.sin(5 * a + r * 40) * (h > 0))) for a in cone]
             for r, h in ((0.24, -0.03), (0.21, 0.004), (0.12, 0.034), (0.04, 0.058))]
    sand = loft(M("mud.sand"), rings, cap=(False, True), smooth=60)
    parts.append(uv_box(sand))
    ob = gather(parts)
    # Mud splashed on the lower courses, rain stains on the others.
    tones(ob, lambda c: min(0.75, max(0.0, 0.55 - c.z / 0.42 + 0.35 * noise.noise(c * 5)) + 0.3 * max(0, noise.noise(c * 2.3)) + 0.05))
    tones(ob, lambda c: min(0.85, max(0.0, 0.8 - c.z / 0.3 + 0.6 * noise.noise(c * 4))), "joint")
    bloodied(ob, blood((-0.32, -0.42, 0.42, 0.17, 1.0), (-0.2, -0.45, 0.28, 0.1, 0.8), (-0.45, -0.1, 0.57, 0.12, 0.7), drip=lambda c: 0.8 * (abs(c.x + 0.3 + 0.02 * noise.noise(Vector((0, 0, c.z * 9)))) < 0.024) * (c.y < -0.3) * (0.1 < c.z < 0.42)))
    return done(ob, "sandbags", ao=0.22, samples=40, least=0.04)


# --------------------------------------------------------------------- lights
def coil(centre, r, turns, thick, seed=0):
    """Cable thrown on the ground in loops that never quite match."""
    pts, n = [], 15
    for i in range(int(turns * n)):
        a = TAU * i / n
        k = i / (turns * n)
        q = r * (1 + 0.16 * math.sin(a * 0.31 + seed) + 0.05 * math.sin(a * 1.7))
        pts.append((centre[0] + q * math.cos(a) + 0.03 * math.sin(a * 0.4), centre[1] + 0.88 * q * math.sin(a) + 0.03 * math.cos(a * 0.27), centre[2] + thick * (0.9 + 1.5 * k + 0.7 * math.sin(a * 0.52 + seed) ** 2)))
    return pts


def lamp_pole():
    """Halogen floodlight of the clean-up teams on a telescopic tripod."""
    random.seed("lamp-pole")
    parts = []
    # Legs, their braces, rubber feet. One leg sank further into the floor.
    hub, foot_z = 0.92, -0.02
    for k, a in enumerate((205, 335, 90)):
        d = Vector((math.cos(math.radians(a)), math.sin(math.radians(a)), 0))
        out = d * (0.56 if k != 2 else 0.6)
        top, end = d * 0.045 + Vector((0, 0, hub)), out + Vector((0, 0, foot_z + 0.02))
        side = Vector((-d.y, d.x, 0)) * 0.016
        parts.append(pipe("steel.dull", [top, end], 0.0125, 7))
        parts.append(turned("rubber", [(0, -0.025), (0.021, -0.02), (0.019, 0.05), (0.0125, 0.055)], 8, end, (0, 0, 0)))
        half = top.lerp(end, 0.52)
        for s in (-1, 1):
            parts.append(pipe("steel.dull", [Vector((0, 0, 0.33)) + d * 0.03 + side * s, half + side * s], 0.006, 5))
        parts.append(block("painted.yellow", (0.05, 0.034, 0.055), top + Vector((0, 0, -0.01)), (0, 0, a), b=0.005))
        parts.append(pipe("steel.dull", [half - side * 1.5, half + side * 1.5], 0.008, 6))
    # Mast in two lengths, with the clamps that hold them.
    parts.append(pipe("steel.dull", [(0, 0, 0.27), (0, 0, 1.24)], 0.019, 9))
    parts.append(pipe("steel.dull", [(0, 0, 1.2), (0.004, 0, 1.9)], 0.0145, 9))
    for z, r in ((0.33, 0.032), (0.92, 0.036), (1.235, 0.029)):
        parts.append(turned("painted.yellow", [(0.018, -0.03), (r, -0.026), (r, 0.026), (0.018, 0.03)], 10, (0, 0, z)))
        a = rand(0, 360)
        parts.append(pipe("steel.dull", [(0, 0, z), (0.062 * math.cos(math.radians(a)), 0.062 * math.sin(math.radians(a)), z)], 0.005, 5))
        parts.append(turned("rubber", [(0, 0), (0.015, 0.003), (0.017, 0.012), (0.009, 0.02), (0, 0.02)], 7, (0.055 * math.cos(math.radians(a)), 0.055 * math.sin(math.radians(a)), z), (0, 90, a)))
    # Head, tilted down, on its yoke.
    head = []
    w, h, deep = 0.31, 0.215, 0.105
    ring = lambda k, y: [Vector((sx * w / 2 * k, y, sz * h / 2 * k)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    shell = loft(M("painted.yellow"), [ring(0.55, deep), ring(0.86, deep * 0.55), ring(0.97, 0.0), ring(1.07, -0.012), ring(1.07, -0.03), ring(0.95, -0.03), ring(0.9, -0.006)][::-1], cap=(False, True), smooth=25)
    head.append(uv_box(shell))
    # Reflector, tube, and the pane that a stone has starred.
    dish = loft(M("steel"), [ring(0.9, -0.006), ring(0.74, 0.03), ring(0.42, 0.05)][::-1], cap=(True, False), smooth=25)
    head.append(uv_box(dish))
    head.append(uv_box(f.tube(M("bulb"), [(-0.082, 0.012, 0), (0.082, 0.012, 0)], 0.0125, 8)))
    for s in (-1, 1):
        head.append(block("ceramic.lamp", (0.026, 0.03, 0.03), (s * 0.094, 0.016, 0), b=0.004))
        head.append(block("steel.dull", (0.006, 0.03, 0.17), (s * (w / 2 + 0.022), 0.03, -0.085), b=0))
        head.append(turned("rubber", [(0, 0), (0.021, 0.003), (0.023, 0.016), (0.012, 0.024), (0, 0.024)], 8, (s * (w / 2 + 0.024), 0.03, 0), (0, s * 90, 0)))
    head.append(block("steel.dull", (w + 0.05, 0.03, 0.006), (0, 0.03, -0.17), b=0))
    for k in range(6):
        # Cooling fins on the back.
        head.append(block("painted.yellow", (0.007, 0.05, h * 0.8), ((k - 2.5) * 0.044, 0.088, 0), b=0))
    for k in range(5):
        x = (k - 2) * 0.058
        head.append(uv_box(f.tube(M("steel.dull"), [(x, -0.026, -h / 2 - 0.004), (x, -0.052, -h / 2 + 0.03), (x, -0.056, 0), (x, -0.052, h / 2 - 0.03), (x, -0.026, h / 2 + 0.004)], 0.0024, 4)))
    for z in (-0.045, 0.045):
        head.append(uv_box(f.tube(M("steel.dull"), [(-w / 2 - 0.004, -0.028, z), (-w / 2 + 0.03, -0.054, z), (w / 2 - 0.03, -0.054, z), (w / 2 + 0.004, -0.028, z)], 0.0024, 4)))
    head.append(pipe("rubber", [(-0.07, 0.06, h / 2), (-0.068, 0.08, h / 2 + 0.05), (0.068, 0.08, h / 2 + 0.05), (0.07, 0.06, h / 2)], 0.0085, 6))
    head = gather(head)
    f.place(head, rot=(14, 0, 4))
    parts.append(f.place(head, (0.004, -0.145, 2.05)))
    parts.append(pipe("steel.dull", [(0.004, 0, 1.88), (0.004, -0.004, 1.9), (0.002, -0.07, 1.893)], 0.014, 7))
    # Switch box on the mast, cable down the pole and across the floor.
    parts.append(block("painted.black", (0.085, 0.055, 0.125), (0.0, 0.043, 1.06), b=0.008))
    parts.append(block("rust.dark", (0.03, 0.006, 0.05), (0, 0.073, 1.075), b=0))
    way = [(0.03, -0.05, 2.0), (0.05, 0.03, 1.86), (0.026, 0.022, 1.7), (-0.02, 0.026, 1.5), (0.02, 0.028, 1.3), (0.0, 0.05, 1.12)]
    parts.append(pipe("rubber.cable", way, 0.0055, 5, tone=0))
    way = [(0.0, 0.055, 1.0), (-0.03, 0.05, 0.86), (0.03, 0.026, 0.66), (-0.024, 0.03, 0.46), (0.03, 0.05, 0.24), (0.1, 0.12, 0.06)] + coil((0.25, 0.27, 0), 0.17, 2.6, 0.008, seed=2) + [(0.5, 0.5, 0.008), (0.62, 0.44, 0.008)]
    parts.append(pipe("rubber.cable", way, 0.0065, 5, tone=0))
    parts.append(block("rubber", (0.06, 0.034, 0.034), (0.645, 0.428, 0.016), (0, 0, -28), b=0.006))
    # Rag tied round the mast by the last shift.
    parts.append(tint_faces(uv_box(f.rough(turned("linen.shroud", [(0.02, 1.33), (0.031, 1.345), (0.034, 1.37), (0.026, 1.39), (0.02, 1.4)], 9), 0.012, 30)), 0.4))
    for s in (-1, 1):
        strip = [[Vector((s * 0.012 + s * 0.02 * k + 0.012 * u, -0.03 - 0.012 * k + 0.01 * math.sin(k * 2 + s), 1.36 - 0.045 * k)) for u in (-1, 0.1, 1)] for k in range(5)]
        parts.append(tint_faces(uv_box(loft(M("linen.shroud"), strip, closed=False, smooth=60)), 0.3))
    ob = gather(parts)
    return done(ob, "lamp-pole", ao=0.12, samples=32)


def lantern_old():
    """Storm lantern of the gravediggers, on a stone so that it lights the pit."""
    random.seed("lantern-old")
    slab_ = ashlar((0.4, 0.33, 0.27), 97, breaks=1, triangles=130, slot="limestone.lit")
    f.place(slab_, (0, 0, 0.112), (2, -1.5, 14))
    soak(slab_, lambda c: 0.8 * max(0, 1 - c.z / 0.2 + 0.6 * noise.noise(c * 7)))
    top = max(v.co.z for v in slab_.data.vertices if math.hypot(v.co.x, v.co.y) < 0.13)
    iron, parts = "rust.lit", []
    # Tank with its cap, burner, gallery.
    parts.append(turned(iron, [(0, 0), (0.078, 0.0), (0.084, 0.008), (0.084, 0.034), (0.076, 0.05), (0.045, 0.062), (0.034, 0.066), (0.034, 0.078), (0, 0.078)], 14, smooth=35))
    parts.append(turned("brass.lit", [(0, 0), (0.013, 0), (0.013, 0.01), (0, 0.012)], 7, (0.055, -0.02, 0.056), (0, 18, 0)))
    parts.append(turned("brass.lit", [(0.03, 0.078), (0.036, 0.082), (0.036, 0.095), (0.019, 0.108), (0.006, 0.112), (0, 0.112)], 10))
    # Globe: thin, sooty at the top.
    globe = turned("glass", [(0.036, 0.095), (0.052, 0.115), (0.0605, 0.15), (0.056, 0.185), (0.041, 0.215), (0.036, 0.228)], 14, smooth=80, tone=0)
    parts.append(globe)
    # Flame on its wick.
    flame = turned("bulb", [(0, 0.112), (0.0085, 0.12), (0.0125, 0.134), (0.009, 0.152), (0.0035, 0.17), (0, 0.18)], 7, smooth=80, tone=0)
    parts.append(f.place(flame, scale=(1.25, 0.6, 1)))
    # Chimney and hood with its row of holes.
    parts.append(turned(iron, [(0.034, 0.224), (0.044, 0.23), (0.044, 0.24), (0.034, 0.246), (0.034, 0.262), (0.058, 0.268), (0.052, 0.285), (0.027, 0.298), (0.024, 0.312), (0, 0.316)], 14, smooth=35))
    for k in range(8):
        a = TAU * k / 8
        parts.append(block("steel.pit", (0.004, 0.011, 0.008), (0.0335 * math.cos(a), 0.0335 * math.sin(a), 0.254), (0, 0, math.degrees(a)), b=0, tone=0))
    # Side tubes, guard wires, bail.
    for s in (-1, 1):
        parts.append(pipe(iron, [(s * 0.07, 0, 0.045), (s * 0.093, 0, 0.07), (s * 0.096, 0, 0.15), (s * 0.093, 0, 0.235), (s * 0.075, 0, 0.268), (s * 0.04, 0, 0.274)], 0.0085, 7))
        parts.append(turned(iron, [(0, 0), (0.008, 0.001), (0.008, 0.007), (0, 0.008)], 6, (s * 0.1, 0, 0.222), (0, s * 90, 0)))
    for z, r in ((0.128, 0.068), (0.176, 0.07)):
        parts.append(uv_box(f.tube(M(iron), [(r * 1.38 * math.cos(TAU * k / 14) if abs(math.cos(TAU * k / 14)) > 0.95 else r * 1.12 * math.cos(TAU * k / 14), r * math.sin(TAU * k / 14), z) for k in range(14)], 0.0021, 4, closed=True)))
    bail = [(s, z) for s, z in ((-0.106, 0.222), (-0.112, 0.27), (-0.095, 0.345), (-0.05, 0.395), (0, 0.41), (0.05, 0.395), (0.095, 0.345), (0.112, 0.27), (0.106, 0.222))]
    swing = [(x, 0.62 * (z - 0.222), 0.222 + 0.78 * (z - 0.222)) for x, z in bail]
    parts.append(uv_box(f.tube(M(iron), swing, 0.0028, 5)))
    parts.append(turned("wood.worn", [(0, -0.034), (0.008, -0.034), (0.0095, 0), (0.008, 0.034), (0, 0.034)], 7, (0, 0.62 * 0.186, 0.222 + 0.78 * 0.186), (0, 90, 0)))
    lamp = gather(parts)
    f.place(lamp, scale=1.12)
    f.place(lamp, (0.012, -0.01, top - 0.004), (1.5, -1.5, 21))
    # Matches and drips of somebody who had to light it again and again.
    bits = []
    for _ in range(5):
        x, y = rand(-0.13, 0.13), rand(-0.15, -0.09)
        bits.append(block("oldwood.pale", (0.045, 0.0028, 0.0028), (x, y, top + 0.001), (0, 0, rand(0, 180)), b=0))
    ob = gather([slab_, lamp, *bits])
    return done(ob, "lantern-old", ao=0.12, samples=40)


def cable_run():
    """Two cables and a bare wire hung from hook to hook, 3 m along Y. Both
    ends sit at the same place, so that runs follow each other."""
    random.seed("cable-run")
    parts, n = [], 14
    sag = lambda t, deep: -deep * (1 - (2 * t - 1) ** 2)
    lines = []
    for deep, x, r, slot, seed in ((0.34, 0.012, 0.0115, "rubber.cable", 1.0), (0.4, -0.014, 0.0095, "rubber.cable", 4.0), (0.27, 0.0, 0.0045, "rust.bar", 7.0)):
        pts = []
        for i in range(n + 1):
            t = i / n
            loose = math.sin(math.pi * t)
            pts.append(Vector((x + 0.03 * loose * noise.noise(Vector((t * 5, seed, 0))), (t - 0.5) * 3, -0.075 + sag(t, deep) + 0.02 * loose * noise.noise(Vector((t * 6, 0, seed))))))
        lines.append(pts)
        parts.append(pipe(slot, pts, r, 6 if r > 0.008 else 4, tone=0))
    for i in (3, 6, 9, 11):
        # Bound together with whatever was at hand.
        a, b = lines[0][i], lines[1][i]
        c, half = (a + b) / 2, (a - b).length / 2 + 0.014
        slot = "linen.shroud" if i == 6 else "painted.black"
        ring = [[c + Vector((half * math.cos(TAU * k / 8), y, half * 1.05 * math.sin(TAU * k / 8))) for k in range(8)] for y in ((-0.012, 0.012) if i != 6 else (-0.03, 0.034))]
        parts.append(uv_box(loft(M(slot), ring, smooth=60)))
        tail = [[c + Vector((0.004 * u, y, -half - 0.05 * k + 0.004 * math.sin(k * 3 + i))) for y in (-0.006 - 0.01 * (i == 6), 0.007 + 0.012 * (i == 6))] for k, u in ((0, 0), (1, 1), (2, -1), (3, 2))]
        parts.append(uv_box(loft(M(slot), tail, closed=False)))
    for s in (-1, 1):
        # Hook driven in the stone, porcelain insulator under it.
        y = s * 1.48
        parts.append(pipe("rust.dark", [(0, y, 0.05), (0, y, -0.028), (0.026, y, -0.05), (0.03, y, -0.085), (0, y, -0.106), (-0.028, y, -0.085)], 0.0055, 5))
        parts.append(turned("ceramic.lamp", [(0.006, -0.03), (0.02, -0.026), (0.024, -0.012), (0.015, -0.006), (0.024, 0.0), (0.02, 0.014), (0.006, 0.018)], 9, (0, y, -0.018)))
    ob = gather(parts)
    return done(ob, "cable-run", ao=0.08, ground=False, samples=24)


PROPS = {
    "lamp-pole": lamp_pole,
    "lantern-old": lantern_old,
    "cable-run": cable_run,
    "sandbags": sandbags,
}
