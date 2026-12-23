# Laundry of the hospital: machines, carts and what nobody came to wash. The
# linen is simulated: each sheet falls on the ones below it.
import bmesh, math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import stock as S
import heap as H
import cloth as C
from parts import Prop, rnd

NEEDS = ("heap",)
P.PALETTE.update({
    "ceramic.gore": ((0.040, 0.007, 0.004), 0.08, 0.8),
    "ceramic.enamel": ((0.74, 0.76, 0.72), 0.38, 0.8),
    "linen.mop": ((0.50, 0.44, 0.34), 0.95, 0.8),
})


# Heavy cotton, washed a thousand times: it folds round and gives a little.
C.FABRICS["linen"] = (18, 8, 6, 1.1, 0.25, 6)


# ---------------------------------------------------------------------- linen
def dropped(ob, at, turn, seed, tight=0.42, lobes=6, grip=(0.08, 0.05)):
    """Start of a fall: the sheet is held by one point and hangs in folds that
    take up what the cone lacks around. `at`: where its lowest corner is."""
    co = C.coords(ob).copy()
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    amount = 1.5 / lobes * math.sqrt(1 - tight * tight)
    for v in co:
        x, y = float(v[0]) - grip[0], float(v[1]) - grip[1]
        r, a = math.hypot(x, y), math.atan2(y, x)
        drift = 2.6 * noise.noise(Vector((math.cos(a) * 1.2, math.sin(a) * 1.2, seed * 1.7)))
        k = max(0.10, min(0.96, tight + amount * math.sin(lobes * a + drift) + 0.10 * noise.noise(Vector((x * 3, y * 3, seed)))))
        px, py = math.cos(a) * r * k, math.sin(a) * r * k
        v[0], v[1], v[2] = at[0] + px * c - py * s, at[1] + px * s + py * c, -r * math.sqrt(1 - k * k)
    co[:, 2] += at[2] - co[:, 2].min()
    return co


def hung(ob, path, squeeze, lobes, seed, side=(1, 0, 0)):
    """Start of a sheet pulled along a path (over a rail, out of a drum), its
    width gathered in soft pleats."""
    pts = P.spline(path, 8)
    run = [0.0]
    for a, b in zip(pts, pts[1:]):
        run.append(run[-1] + (b - a).length)
    side = Vector(side).normalized()
    co = C.coords(ob).copy()
    wide, long = (float(co[:, i].max() - co[:, i].min()) for i in (0, 1))
    deep = wide * squeeze / (math.tau * lobes) * 2.6
    for v in co:
        u, s = float(v[0]), (0.5 - float(v[1]) / long) * long
        k = min(len(run) - 2, max(0, sum(1 for r in run if r <= s) - 1))
        d = pts[k + 1] - pts[k]
        at = pts[k] + d * ((s - run[k]) / d.length)
        t = d.normalized()
        out = side.cross(t).normalized()
        phase = 1.8 * noise.noise(Vector((s * 1.6, u * 2.0, seed)))
        lift = deep * (0.75 + 0.5 * noise.noise(Vector((s * 2.2, 5, seed)))) * math.sin(math.tau * lobes * u / wide + phase * 2)
        v[:] = at + side * (u * squeeze + 0.03 * noise.noise(Vector((s * 2.5, 9, seed)))) + out * (lift + deep)
    return co


def cloth(size, slot="linen", cell=0.029):
    return P.grid(slot, *size, round(size[0] / cell), round(size[1] / cell))


def settle(ob, start, solids, frames=60, friction=30, floor=True, seed=0):
    C.simulate(ob, solids, frames, start=start, friction=friction, gravity=1.6, quality=6, fabric="linen", floor=floor)
    C.relax(ob, 2, 0.5)
    return f.rough(ob, 0.0045, 13, seed)


def soak(c, r, seed, strong=0.85, stretch=(1, 1, 1)):
    """Old blood in cotton: a dark heart and the paler tide around it."""
    heart, tide = P.blot(c, r * 0.62, seed, 0.7, 7.0, stretch), P.blot(c, r, seed + 3, 0.35, 6.0, stretch)
    return lambda v: max(strong * heart(v), 0.34 * tide(v))


def finish_linen(p, sheets, solids, budgets, stains):
    """Stains, then the light version of each sheet, seen against the others."""
    for ob in sheets:
        P.bloody(ob, lambda v: max(s(v) for s in stains))
        P.sooty(ob, S.damp(0.05, len(p.parts), 0.7))
    full = [f.copy(ob) for ob in sheets]
    for k, (ob, n) in enumerate(zip(sheets, budgets)):
        p.add(C.skin(ob, n, 0.004, [*solids, *(o for j, o in enumerate(full) if j != k)]))
    C.scrap(full)


def linen_pile(name, seed, drops, stains, budgets):
    p = Prop(name)
    sheets = []
    for k, (size, at, turn, tight, lobes, slot) in enumerate(drops):
        ob = cloth(size, slot)
        sheets.append(settle(ob, dropped(ob, at, turn, seed + k, tight, lobes), sheets[:], seed=seed + k))
    finish_linen(p, sheets, [], budgets, stains)
    return p.done(0.35)


def linen_pile_a():
    drops = [((1.5, 1.2), (0.0, 0.0, 0.04), 10, 0.50, 5, "linen"), ((1.4, 1.1), (0.12, 0.08, 0.30), 74, 0.42, 6, "linen.body"),
             ((1.3, 1.1), (-0.14, -0.04, 0.40), 131, 0.40, 5, "linen"), ((0.95, 0.75), (0.08, -0.12, 0.50), 38, 0.44, 5, "linen.green")]
    stains = [soak((-0.12, -0.20, 0.22), 0.27, 3), soak((0.34, 0.18, 0.10), 0.17, 8, 0.6)]
    return linen_pile("linen-pile-a", 3, drops, stains, (650, 700, 850, 600))


def linen_pile_b():
    drops = [((1.4, 1.1), (0.05, 0.02, 0.04), 100, 0.58, 6, "linen.body"), ((1.5, 1.0), (-0.16, 0.05, 0.28), 25, 0.46, 5, "linen"),
             ((0.75, 0.6), (0.22, -0.16, 0.34), 160, 0.50, 5, "linen")]
    stains = [soak((0.16, -0.10, 0.14), 0.32, 5), soak((-0.40, 0.20, 0.06), 0.12, 2, 0.6)]
    return linen_pile("linen-pile-b", 11, drops, stains, (650, 900, 450))


# ----------------------------------------------------------------------- cart
def cart_frame(p, w=0.94, d=0.58, h=0.83, bent=0.0):
    """Tube frame on castors; returns the rounded outline of its top rail."""
    x, y = w / 2, d / 2
    top = P.rrect(w, d, 0.06, 3)
    p.add(P.dent(P.tube("painted.white", [(a, b, h) for a, b in top], 0.0125, 8, closed=True), (x, -y, h), 0.32, (-0.02, 0.03, -bent)))
    p.tube("painted.white", [(a, b, 0.20) for a, b in top], 0.0110, 7, closed=True)
    for sx in (-1, 1):
        for sy in (-1, 1):
            q = (sx * (x - 0.028), sy * (y - 0.028))
            p.tube("painted.white", [(*q, 0.115), (*q, h - 0.004)], 0.0115, 7)
            p.castor((*q, 0), 0.046, 0.125)
    for sx in (-1, 1):
        p.tube("painted.white", [(sx * 0.02, -y, 0.20), (sx * 0.02, y, 0.20)], 0.009, 6)
    # Push bar at one end.
    p.tube("painted.white", [(x - 0.01, -y + 0.07, h), (x + 0.075, -y + 0.07, h + 0.055), (x + 0.075, y - 0.07, h + 0.055), (x - 0.01, y - 0.07, h)], 0.0115, 8, bend=0.04)
    p.tube("rubber", [(x + 0.075, -0.13, h + 0.055), (x + 0.075, 0.13, h + 0.055)], 0.0150, 8, ends=True)


def canvas(p, w=0.94, d=0.58, h=0.83, bottom=0.235, seed=0, tear=None):
    """Bag laced to the top rail; it bulges between the posts."""
    off = Vector((seed * 2.3, seed, 0))
    levels = 9
    n = 44
    outline = []
    base = P.rrect(w - 0.05, d - 0.05, 0.05, 2)
    total = [0.0]
    for a, b in zip(base, base[1:] + base[:1]):
        total.append(total[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    for i in range(n):
        s = total[-1] * i / n
        k = max(j for j in range(len(base)) if total[j] <= s)
        t = (s - total[k]) / max(1e-6, total[k + 1] - total[k])
        outline.append(Vector(base[k]).lerp(Vector(base[(k + 1) % len(base)]), t))
    rings = []
    for j in range(levels + 1):
        t = j / levels
        z = h - 0.006 - (h - bottom) * t
        ring = []
        for q in outline:
            bulge = 1 + 0.075 * math.sin(math.pi * min(1, t * 1.1)) - 0.16 * max(0, t - 0.8) / 0.2
            fold = 0.010 * math.sin((q.x - q.y) * 34 + 3 * noise.noise(Vector((q.x * 3, q.y * 3, 0)) + off)) * t * (1 - 0.4 * t)
            n3 = noise.noise(Vector((q.x * 5, q.y * 5, z * 5)) + off) * 0.014 * math.sin(math.pi * t)
            r = q.normalized() * (fold + n3)
            ring.append(Vector((q.x * bulge + r.x, q.y * bulge + r.y, z)))
        rings.append(ring)
    bag = P.loft("burlap.canvas", rings, start=False, end=True, smooth=75)
    P.sooty(bag, lambda v: max(0.0, 0.9 - (v.z - bottom) / 0.22) * (0.7 + noise.noise(v * 7 + off)))
    p.add(bag)
    # Hem rolled over the rail, and its lacing.
    rail = [Vector((a, b, h)) for a, b in P.rrect(w, d, 0.06, 3)]
    p.sweep("burlap.canvas", rail, [(0.0165 * math.cos(math.tau * i / 8), 0.0165 * math.sin(math.tau * i / 8)) for i in range(8)], closed=True, smooth=70)
    p.sweep("burlap.canvas", [(a * 1.030, b * 1.050, h - 0.012) for a, b in P.rrect(w, d, 0.06, 3)], [(-0.045, -0.0012), (0.012, -0.0012), (0.012, 0.0012), (-0.045, 0.0012)], closed=True, up=(0, 0, 1), smooth=60)
    return bag


def laundry_cart(name="laundry-cart", seed=4):
    """Canvas cart full of theatre linen. Seven of them stand in the map."""
    p = Prop(name)
    first = seed == 4
    cart_frame(p, bent=0.03 if first else 0.0)
    bag = canvas(p, seed=seed)
    P.bloody(bag, P.blot((-0.22 if first else 0.3, -0.30, 0.60), 0.17, seed, 0.7, 6.0, (1, 1, 1.7)))
    # What fills the cart and holds the sheets up; it is never seen.
    fill = S.mound("linen", 0.47, 0.30, 0.17, seed, rings=5, sides=20, rough=0.5, power=0.6, at=(0, 0, 0.70))
    rails = [P.box("iron", (0.94, 0.03, 0.06), (0, s * 0.285, 0.81), b=0) for s in (-1, 1)] + [P.box("iron", (0.03, 0.58, 0.06), (s * 0.465, 0, 0.81), b=0) for s in (-1, 1)]
    walls = [P.box("iron", (0.96, 0.60, 0.50), (0, 0, 0.51), b=0)]
    solids = [fill, *rails, *walls]
    sheets = []

    def lay(size, slot, pose, *how):
        ob = cloth(size, slot)
        sheets.append(settle(ob, pose(ob, *how), [*solids, *sheets], 65, 45, seed=seed + len(sheets)))
    # One sheet across the load, one pulled over the rail, one thrown on top.
    if first:
        lay((1.35, 1.1), "linen", dropped, (0.10, 0.04, 0.96), 15, 1, 0.52, 5)
        lay((0.95, 1.25), "linen", hung, [(0.02, 0.16, 1.00), (-0.12, -0.06, 1.06), (-0.20, -0.27, 0.93), (-0.22, -0.345, 0.80), (-0.23, -0.36, 0.40), (-0.23, -0.36, 0.15)], 0.36, 4, 2)
        lay((1.0, 0.8), "linen.green", dropped, (0.16, 0.02, 1.06), 140, 3, 0.42, 5)
        budgets = (650, 1100, 700)
        stains = [soak((-0.22, -0.33, 0.72), 0.27, 6, stretch=(1, 1, 1.4)), soak((0.20, 0.05, 1.0), 0.15, 2, 0.6)]
    else:
        lay((1.35, 1.1), "linen.body", dropped, (-0.10, 0.02, 0.96), 100, 4, 0.50, 6)
        lay((0.85, 1.15), "linen", hung, [(-0.05, 0.02, 1.03), (0.22, 0.08, 1.04), (0.45, 0.10, 0.94), (0.525, 0.10, 0.80), (0.535, 0.10, 0.45), (0.535, 0.10, 0.20)], 0.40, 4, 5, (0, 1, 0))
        budgets = (900, 1100)
        stains = [soak((0.42, 0.05, 0.88), 0.24, 12), soak((-0.30, -0.10, 0.92), 0.16, 9, 0.6)]
    finish_linen(p, sheets, [fill, *walls], budgets, stains)
    C.scrap(solids)
    return p.done(0.45)


def laundry_cart_b():
    return laundry_cart("laundry-cart-b", 9)


# --------------------------------------------------------------------- washer
def machine(p, front, swing, seed):
    """Industrial washer: enamel body, steel mouth, door on a cast hinge.
    `swing`: how far the door stands open. The body goes from y = `front` + 0
    to 0.425."""
    w, d, h = 0.90, 0.425 - front, 1.21
    x, back, foot = w / 2, 0.425, 0.095
    skin = "ceramic.enamel"
    cy = (front + back) / 2
    zc, r = 0.665, 0.232
    for s in (-1, 1):
        side = p.box(skin, (0.016, d - 0.03, h - foot), (s * (x - 0.008), cy + 0.012, (h + foot) / 2), b=0.005, segments=1, cell=0.30, long=2)
        P.dent(side, (s * x, cy - 0.1, 0.42), 0.26, (-s * 0.012, 0, 0))
        P.sooty(side, S.damp(0.16, seed + s, 0.9))
        # Louvres.
        p.add(S.marks("plastic.black", [((s * (x + 0.0005), cy + 0.12, 0.30 + 0.034 * k), (0, s * 0.085, 0), (0, 0, 0.0055)) for k in range(6)]))
    p.box(skin, (w - 0.02, 0.012, h - foot - 0.02), (0, back - 0.006, (h + foot) / 2), b=0, long=2)
    p.box(skin, (w, d, 0.020), (0, cy, h - 0.010), b=0.006, segments=1, cell=0.4)
    # Front plate, pierced for the mouth.
    face = p.plate(skin, P.rrect(w - 0.034, h - foot - 0.022, 0.012, 2, (0, (h + foot) / 2 - 0.006)), 0.014, (0, front + 0.007, 0), b=0.003, holes=[P.disc(r + 0.040, 28, (0, zc))])
    f.dense(face, 0.23)
    run = P.blot((-0.06, front, zc - 0.36), 0.10, seed, 0.7, 9.0, (1.1, 1, 2.6))
    P.bloody(face, run)
    P.sooty(face, S.damp(0.13, seed + 5, 1.0))
    # Plinth with its bolts to the floor.
    p.box("painted.dark", (w - 0.05, d - 0.05, foot), (0, cy + 0.01, foot / 2), b=0.004, segments=1)
    for s in (-1, 1):
        p.box("iron", (0.07, 0.05, 0.010), (s * (x - 0.045), front + 0.012, 0.005), b=0.002, segments=1)
        p.rod("iron", 0.011, 0.018, (s * (x - 0.045), front + 0.004, 0.009), sides=6, b=0.002)

    def ring(slot, profile, sides=28, smooth=45, at=0.0):
        return p.turn(slot, profile, sides, (0, front + at, zc), (90, 0, 0), smooth)
    # Mouth: steel collar, bolts, black gasket.
    ring("steel", [(r + 0.004, -0.03), (r + 0.004, 0.022), (r + 0.012, 0.030), (r + 0.050, 0.030), (r + 0.058, 0.022), (r + 0.058, 0.0)][::-1])
    ring("rubber", [(r - 0.012, -0.02), (r - 0.012, 0.030), (r - 0.004, 0.038), (r + 0.006, 0.036), (r + 0.010, 0.028)][::-1], 30, 60)
    p.screws("steel", [(math.cos(a) * (r + 0.034), front - 0.0302, zc + math.sin(a) * (r + 0.034)) for a in [math.tau * (k + 0.5) / 12 for k in range(12)]], r=0.0066)
    # Drum: pierced steel with three lifters, seen from the inside.
    deep = 0.44
    drum = r + 0.045
    p.turn("steel", [(r - 0.006, 0.018), (r - 0.002, 0.030), (drum, 0.055), (drum, 0.055 + deep), (drum - 0.03, 0.075 + deep), (0.05, 0.062 + deep), (0, 0.055 + deep)][::-1], 24, (0, front, zc), (-90, 0, 0), 40)
    holes = []
    for k in range(17):
        for j in range(5):
            a = math.tau * (k + 0.5 * (j % 2)) / 17
            if -0.3 < math.sin(a) or j == 0:
                c, s = math.cos(a), math.sin(a)
                holes.append(((c * (drum - 0.0015), front + 0.10 + 0.075 * j, zc + s * (drum - 0.0015)), (-s * 0.0055, 0, c * 0.0055), (0, 0.0055, 0)))
    p.add(S.marks("plastic.black", [(c, v, u) for c, u, v in holes]))
    for k in range(3):
        a = math.tau * k / 3 + 0.5 + seed
        with p.move((0, front + 0.06 + deep / 2, zc), (0, 0, 0)):
            with p.move((0, 0, 0), (0, math.degrees(a), 0)):
                p.sweep("steel", [(0, -deep / 2, -drum + 0.002), (0, deep / 2, -drum + 0.002)], [(0.0, -0.045), (0.055, -0.012), (0.060, 0.0), (0.055, 0.012), (0.0, 0.045)], up=(0, 0, 1), smooth=40)
    # Door: cast ring, bowl of thick glass, dog lever.
    hinge = Vector((-(r + 0.085), front - 0.040, zc))
    first = len(p.parts)
    ring("steel", [(r - 0.070, 0.046), (r - 0.066, 0.066), (r - 0.050, 0.076), (r + 0.030, 0.076), (r + 0.046, 0.068), (r + 0.050, 0.052), (r + 0.046, 0.040), (r - 0.052, 0.036)][::-1])
    ring("steel", [(r - 0.052, 0.036), (r - 0.070, 0.046)][::-1])
    if swing:
        ring("glass", [(r - 0.060, 0.058), (r - 0.066, 0.030), (r - 0.090, 0.002), (r - 0.150, -0.018), (0, -0.026)][::-1], 24, 80)
    ring("glass", [(0, 0.052), (r - 0.120, 0.052), (r - 0.062, 0.050)][::-1], 24, 80)
    for z in (-0.070, 0.070):
        p.tube("iron", [(-(r + 0.085), front - 0.040, zc + z), (-(r + 0.03), front - 0.070, zc + z), (-(r - 0.02), front - 0.080, zc + z * 0.9)], 0.013, 8, bend=0.02)
    p.box("iron", (0.035, 0.040, 0.10), (r + 0.052, front - 0.058, zc), b=0.006)
    p.tube("iron", [(r + 0.054, front - 0.078, zc), (r + 0.056, front - 0.105, zc + 0.012), (r + 0.050, front - 0.112, zc + 0.13)], 0.0095, 8, bend=0.02)
    p.ball("plastic.black", 0.020, (r + 0.050, front - 0.112, zc + 0.145), 10)
    for ob in p.parts[first:]:
        f.place(ob, -hinge)
        f.place(ob, hinge, (0, 0, -swing))
    p.rod("iron", 0.0135, 0.22, (hinge.x, hinge.y, zc - 0.11), sides=10)
    for z in (-0.095, 0.095):
        p.box("iron", (0.07, 0.044, 0.030), (hinge.x - 0.016, front - 0.020, zc + z), b=0.004, segments=1)
    p.box("iron", (0.030, 0.034, 0.085), (r + 0.090, front - 0.016, zc), b=0.005, segments=1)
    # Fascia: thermometer, timer, lamps, buttons, plate of the maker.
    z = 1.085
    p.box("steel", (w - 0.09, 0.014, 0.155), (0, front - 0.006, z), b=0.004, segments=1, cell=0.3, long=0)
    y = front - 0.013
    for cx, rr in ((-0.30, 0.052), (-0.17, 0.038)):
        p.turn("plastic.black", [(0, 0.004), (rr * 0.86, 0.004), (rr * 0.90, 0.012), (rr, 0.012), (rr, 0), (0, 0)][::-1], 18, (cx, y, z), (90, 0, 0), 40)
        p.turn("paper", [(0, 0.0045), (rr * 0.85, 0.0045)][::-1], 18, (cx, y, z), (90, 0, 0))
        ticks = []
        for k in range(11):
            a = math.radians(-130 + 26 * k)
            c, s = math.sin(a), math.cos(a)
            ticks.append(((cx + c * rr * 0.70, y - 0.0052, z + s * rr * 0.70), (s * 0.0009, 0, -c * 0.0009), (c * rr * 0.10, 0, s * rr * 0.10)))
        a = rnd(-2, 2)
        ticks.append(((cx + math.sin(a) * rr * 0.28, y - 0.0056, z + math.cos(a) * rr * 0.28), (math.cos(a) * 0.0014, 0, -math.sin(a) * 0.0014), (math.sin(a) * rr * 0.36, 0, math.cos(a) * rr * 0.36)))
        p.add(S.marks("plastic.black", ticks))
    p.turn("plastic.black", [(0.036, 0), (0.036, 0.008), (0.027, 0.012), (0.025, 0.030), (0.020, 0.034), (0, 0.034)], 16, (0.02, y, z), (90, 0, 0), 40)
    p.box("plastic.cream", (0.004, 0.003, 0.022), (0.026, y - 0.034, z + 0.006), (0, 22, 0), b=0)
    for k, slot in enumerate(("plastic.red", "plastic.green", "plastic.black")):
        p.turn(slot, [(0.013, 0), (0.013, 0.010), (0.010, 0.014), (0, 0.015)], 12, (0.13 + 0.048 * k, y, z - 0.022), (90, 0, 0), 50)
        p.turn(("glass.amber", "plastic.red", "plastic.cream")[k], [(0.0085, 0), (0.0075, 0.005), (0, 0.008)], 9, (0.13 + 0.048 * k, y, z + 0.034), (90, 0, 0), 70)
    p.box("brass", (0.100, 0.002, 0.055), (0.335, y - 0.001, z), b=0)
    p.add(S.marks("plastic.black", [((0.335, y - 0.0024, z + 0.017 - 0.011 * k), ((0.036, 0.028, 0.040, 0.020)[k], 0, 0), (0, 0, 0.0030 if k == 0 else 0.0011)) for k in range(4)]))
    p.screws("steel", [(s * 0.385, y, z + t * 0.060) for s in (-1, 1) for t in (-1, 1)], r=0.005)
    # Soap box on top, valves and pipes behind.
    with p.move((-0.21, cy + 0.02, h)):
        p.box("steel.zinc", (0.27, 0.23, 0.095), (0, 0, 0.0475), b=0.005, segments=1)
        with p.move((0, 0.112, 0.098), (24 if swing else 3, 0, 0)):
            p.box("steel.zinc", (0.28, 0.24, 0.006), (0, -0.112, 0.003), b=0.002, segments=1)
            p.rod("plastic.black", 0.010, 0.018, (0, -0.205, 0.006), sides=8)
    for px, slot in ((0.12, "iron"), (0.27, "iron")):
        p.tube(slot, [(px, back - 0.085, h - 0.01), (px, back - 0.085, 1.345)], 0.0165, 9)
        p.turn("brass", [(0.024, -0.030), (0.027, -0.026), (0.027, -0.012), (0.021, -0.008), (0.021, 0.008), (0.027, 0.012), (0.027, 0.026), (0.024, 0.030)], 8, (px, back - 0.085, h + 0.060), smooth=30)
        p.tube("brass", [(px, back - 0.085, h + 0.060), (px, back - 0.135, h + 0.060)], 0.008, 7)
        p.turn("plastic.red" if px < 0.2 else "rubber.blue", [(0.008, -0.004), (0.028, -0.004), (0.031, 0.002), (0.028, 0.007), (0.008, 0.007)], 10, (px, back - 0.135, h + 0.060), (90, 0, 0), 50)
    return zc, r, drum, deep


def washer():
    """The door was opened in the middle of a wash: what hangs out is stiff
    with blood."""
    p = Prop("washer")
    front = -0.325
    zc, r, drum, deep = machine(p, front, 78, 2)
    # Obstacles: lower half of the drum, the lip of the mouth, the front.
    n = 14
    shell = []
    for i in range(n):
        a = math.pi + math.pi * (i + 0.5) / n
        shell.append(P.box("iron", (0.012, deep + 0.05, drum * math.pi / n * 1.15), (math.cos(a) * (drum + 0.004), front + 0.05 + deep / 2, zc + math.sin(a) * (drum + 0.004)), (0, 90 - math.degrees(a) + 90, 0), b=0))
    lip = [P.box("iron", (0.012, 0.062, 0.075), (math.cos(a) * (r + 0.010), front + 0.002, zc + math.sin(a) * (r + 0.010)), (0, -math.degrees(a), 0), b=0) for a in [math.pi + math.pi * (i + 0.5) / 12 for i in range(12)]]
    wall = [P.box("iron", (0.9, 0.03, 0.44), (0, front + 0.012, 0.215), b=0)]
    wad = S.mound("linen", 0.22, 0.19, 0.17, 4, rings=4, sides=14, rough=0.6, power=0.7, at=(0, front + 0.29, zc - drum + 0.05))
    solids = [*shell, *lip, *wall, wad]
    sheets = []

    def lay(size, slot, pose, *how, floor=False):
        ob = cloth(size, slot, 0.026)
        sheets.append(settle(ob, pose(ob, *how), [*solids, *sheets], 65, 45, floor, len(sheets)))
    lay((0.85, 0.75), "linen.body", dropped, (0.02, front + 0.27, zc - 0.10), 20, 2, 0.34, 5)
    lay((0.80, 0.90), "linen.body", hung, [(0.06, front + 0.38, zc - 0.10), (0.04, front + 0.16, zc - 0.10), (0.05, front - 0.01, zc - 0.14), (0.06, front - 0.080, zc - 0.29), (0.06, front - 0.085, 0.10)], 0.32, 3, 7)
    lay((0.70, 1.20), "linen", hung, [(-0.05, front + 0.30, zc - 0.04), (-0.03, front + 0.02, zc - 0.08), (-0.05, front - 0.085, zc - 0.22), (-0.06, front - 0.115, 0.25), (-0.05, front - 0.140, 0.07), (0.0, front - 0.26, 0.045), (0.09, front - 0.36, 0.04)], 0.30, 3, 4, floor=True)
    C.scrap(solids)
    stains = [soak((0.0, front - 0.05, zc - 0.22), 0.27, 7, stretch=(1, 1.2, 1.4)), soak((-0.05, front + 0.25, zc - 0.10), 0.20, 1), soak((0.04, front - 0.30, 0.03), 0.11, 5, 0.6)]
    finish_linen(p, sheets, [], (500, 700, 1100), stains)
    return p.done(0.4)


def washer_b():
    """Shut on a load that was never taken out; the glass is painted red,
    except where something wiped it. The film lies on the pane: behind it, the
    reflection of a torch would hide it."""
    p = Prop("washer-b")
    front = -0.325
    zc, r, drum, deep = machine(p, front, 0, 6)
    inner = r - 0.068
    bm = bmesh.new()
    rings, sides = 9, 30
    rows = []
    for i in range(rings + 1):
        k = i / rings
        rows.append([bm.verts.new((math.cos(a) * inner * k, front - 0.0532 + 0.002 * k ** 4, zc + math.sin(a) * inner * k)) for a in [math.tau * j / sides for j in range(sides)]] if i else [bm.verts.new((0, front - 0.0532, zc))])

    def dirty(q):
        """The four strokes of a hand sliding down."""
        x, z = q.x + 0.02, q.z - zc
        for k in range(4):
            c = -0.055 + 0.030 * k + 0.22 * (z - 0.05) * 0.5
            if abs(x - c) < 0.0095 and -0.10 < z < 0.085 - 0.012 * abs(k - 1.4):
                return False
        return True
    for A, B in zip(rows, rows[1:]):
        for j in range(sides):
            q = (A[j], B[j], B[(j + 1) % sides], A[(j + 1) % sides]) if len(A) > 1 else (A[0], B[j], B[(j + 1) % sides])
            bm.faces.new(q)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=1, use_grid_fill=True)
    bmesh.ops.delete(bm, geom=[g for g in bm.faces if not dirty(g.calc_center_median())], context="FACES")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    film = S.raw("ceramic.gore", bm, 60)
    P.outward(film, (0, -1, 0))
    p.add(film)
    wad = [S.crumple("linen", 0.17, (x, front + 0.12, zc + z), k, 240, (1, 0.6, 1), 60) for k, (x, z) in enumerate(((-0.07, -0.10), (0.09, -0.08), (0.0, 0.02)))]
    for ob in wad:
        P.bloody(ob, P.blot((0, front, zc - 0.05), 0.22, 3, 0.7, 7.0))
    p.add(wad)
    return p.done(0.4)


# ----------------------------------------------------------------- mop bucket
def mop_bucket():
    """Bucket with a wringer. What is in it is not water any more."""
    p = Prop("mop-bucket")

    def oval(w, d, z, r=0.09):
        return [(x, y, z) for x, y in P.rrect(w, d, r, 4)]
    wall = [oval(0.31, 0.25, 0.075, 0.08), oval(0.335, 0.27, 0.10), oval(0.40, 0.315, 0.345), oval(0.425, 0.340, 0.352), oval(0.427, 0.342, 0.362), oval(0.402, 0.317, 0.362), oval(0.385, 0.30, 0.340), oval(0.350, 0.275, 0.215)]
    body = p.loft("steel.zinc", wall, start=True, end=False, smooth=40)
    P.dent(body, (0.17, -0.12, 0.22), 0.12, (-0.022, 0.020, 0))
    P.bloody(body, P.blot((-0.10, -0.15, 0.30), 0.09, 4, 0.7, 11.0, (1, 1, 1.8)))
    P.sooty(body, S.damp(0.08, 1))
    water = p.grid("ceramic.gore", 0.352, 0.277, 9, 7, lambda x, y: Vector((x, y, 0.222 + 0.0016 * noise.noise(Vector((x * 17, y * 17, 0))))))
    P.warp(water, lambda v: Vector((v.x * (1 - 0.13 * (abs(v.y) / 0.139) ** 6), v.y * (1 - 0.10 * (abs(v.x) / 0.176) ** 6), v.z)))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.castor((sx * 0.13, sy * 0.095, 0), 0.026, 0.078, "steel.zinc")
    # Bail handle, fallen to the front.
    for s in (-1, 1):
        p.box("steel.zinc", (0.006, 0.035, 0.045), (s * 0.212, 0, 0.335), b=0.001, segments=1)
    p.tube("steel", P.spline([(-0.218, 0, 0.335), (-0.225, -0.09, 0.318), (-0.17, -0.205, 0.300), (0, -0.245, 0.294), (0.17, -0.205, 0.300), (0.225, -0.09, 0.318), (0.218, 0, 0.335)], 3), 0.0032, 6)
    # Wringer: a pierced funnel clamped on the rim, and its lever.
    with p.move((0.085, 0.01, 0.37)):
        cone = [[(x, y, z) for x, y in P.rrect(a, b, 0.03, 2)] for a, b, z in ((0.115, 0.13, -0.085), (0.185, 0.235, 0.075), (0.195, 0.245, 0.078), (0.190, 0.240, 0.070), (0.175, 0.225, 0.066), (0.105, 0.12, -0.085))]
        p.loft("painted.dark", cone, start=False, end=False, smooth=35)
        slots = []
        for j in range(4):
            z = -0.05 + 0.032 * j
            t = (z + 0.085) / 0.16
            for i in range(4):
                slots.append(((-0.045 + 0.030 * i, -(0.065 + 0.0525 * t) - 0.0012, z), (0.0085, 0, 0), (0, -0.0035, 0.0095)))
        p.add(S.marks("plastic.black", slots))
        p.tube("iron", [(0.098, 0.0, 0.02), (0.125, 0.0, 0.03), (0.128, 0.0, 0.135), (0.128, -0.075, 0.175)], 0.0065, 7, bend=0.015)
        p.ball("plastic.red", 0.015, (0.128, -0.082, 0.178), 9)
    # Mop: handle leaning out, head of wet strands over the rim.
    foot, head = Vector((-0.085, -0.01, 0.30)), Vector((-0.36, 0.16, 1.42))
    p.tube("wood", [foot, foot.lerp(head, 0.35), foot.lerp(head, 0.7) + Vector((0.004, 0, 0)), head], 0.0125, 8, ends=True)
    axis = (head - foot).normalized()
    p.turn("steel.zinc", [(0.016, 0), (0.020, 0.012), (0.020, 0.070), (0.015, 0.085)], 9, tuple(foot - axis * 0.01), [math.degrees(a) for a in axis.to_track_quat("Z", "Y").to_euler()], 40)
    clump = P.blot((-0.09, -0.02, 0.20), 0.16, 2, 0.7, 9.0)
    for k in range(26):
        a = math.tau * k / 26 + rnd(-0.12, 0.12)
        out = Vector((math.cos(a), math.sin(a), 0))
        reach = rnd(0.045, 0.085)
        outside = k in (14, 15, 16, 17, 18, 13)
        start = foot + out * 0.010 - Vector((0, 0, 0.004))
        if outside:
            y = -0.02 + 0.026 * (k - 15.5) + rnd(-0.01, 0.01)
            path = [start, Vector((-0.150, y * 0.8, 0.352)), Vector((-0.208, y, 0.372)), Vector((-0.226, y * 1.1, 0.325)), Vector((-0.222 + rnd(-0.006, 0.006), y * 1.2, rnd(0.13, 0.22)))]
        else:
            path = [start, start + out * reach * 0.6 + Vector((0, 0, -0.012)), start + out * reach + Vector((0, 0, -0.05)), start + out * reach * rnd(0.8, 1.2) + Vector((0, 0, -0.095))]
            path = [Vector((max(-0.17, min(0.17, q.x)), max(-0.13, min(0.13, q.y)), q.z)) for q in path]
        strand = p.tube("linen.mop", P.spline(path, 3), rnd(0.0050, 0.0068), 5)
        P.bloody(strand, clump)
    return p.done(0.25)


PROPS = {"washer": washer, "washer-b": washer_b, "laundry-cart": laundry_cart, "laundry-cart-b": laundry_cart_b, "linen-pile-a": linen_pile_a, "linen-pile-b": linen_pile_b, "mop-bucket": mop_bucket}
