# What the dead let go of: a medic's satchel, a can of rounds, two ampoules in
# their cradle, a skull. Each one brings its own light, whatever is in the slot
# "bulb". They lie on z = 0, the origin under their middle, and are looked at
# from above by somebody who is running.
import math, random
from mathutils import Euler, Vector, noise
from mathutils.bvhtree import BVHTree
import bmesh
import forge as f
import bones as B
import parts as P
import shop as W
import stock as S
from parts import Prop, rnd

NEEDS = ("shop",)

P.PALETTE.update({
    "burlap.canvas": ((0.092, 0.084, 0.046), 0.95, 0.5),
    "burlap.hem": ((0.046, 0.039, 0.023), 0.95, 0.5),
    "burlap.chalk": ((0.210, 0.182, 0.132), 0.95, 0.5),
    "burlap.cross": ((0.170, 0.010, 0.007), 0.95, 0.5),
    "linen.gauze": ((0.205, 0.176, 0.130), 0.95, 0.8),
    "paper.kraft": ((0.130, 0.084, 0.045), 0.95, 0.4),
    "paper.stencil": ((0.280, 0.255, 0.180), 0.95, 0.4),
    "brass.case": ((0.215, 0.145, 0.066), 0.60, 0.4),
    "brass.tip": ((0.185, 0.078, 0.045), 0.60, 0.4),
    "brass.lab": ((0.150, 0.104, 0.052), 0.70, 0.4),
    "brass.base": ((0.052, 0.038, 0.022), 0.75, 0.4),
    "steel.link": ((0.070, 0.068, 0.066), 0.70, 1.0),
    "rubber.tape": ((0.050, 0.048, 0.046), 0.95, 0.5),
    "bone.grave": ((0.255, 0.188, 0.112), 0.92, 0.3),
    "ceramic.drowned": ((0.040, 0.014, 0.006), 0.5, 0.8),
    "glass.vial": ((0.020, 0.018, 0.015), 0.1, 1.0),
})


# --------------------------------------------------------------------- helpers
def stick(p, at, rot=(0, 0, 0), long=0.150, r=0.0090, cap="rubber.tape"):
    """Chemical light along local x: a tube that glows, the hook it hung by."""
    with p.move(at, rot):
        a = long / 2
        p.turn("bulb", [(0, -a), (r * 0.75, -a + 0.002), (r, -a + 0.008), (r, a - 0.022), (r * 0.70, a - 0.016), (r * 0.70, a - 0.010)], 8, rot=(0, 90, 0), smooth=70)
        p.turn(cap, [(r * 0.95, a - 0.012), (r * 0.95, a - 0.004), (0, a - 0.002)], 7, rot=(0, 90, 0), smooth=40)
        p.tube(cap, [(a - 0.004, 0, 0), (a + 0.010, 0.002, 0.004), (a + 0.018, 0.010, 0.004), (a + 0.012, 0.018, 0.002)], 0.0022, 4)


def tree_of(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def height(tree, x, y, floor=0.0):
    hit = tree.ray_cast(Vector((x, y, 1.0)), Vector((0, 0, -1)))[0]
    return hit.z if hit else floor


def pressed(slot, polys, tree, lift=0.0022):
    """Paint on a crumpled surface: flat shapes dropped on it from above."""
    return W.flat(slot, [[(x, y, height(tree, x, y) + lift) for x, y in poly] for poly in polys], (0, 0, 1))


def over(tree, path, width, slot, thick=0.003, lift=0.0028, bump=None):
    """Strap laid over an object along `path` (x, y), touching what is under."""
    pts = [Vector((x, y, height(tree, x, y, 0.0) + lift + (bump(x, y) if bump else 0))) for x, y in path]
    ups = []
    for i, q in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = Vector((0, 0, 1)).cross(d).normalized()
        ups.append(d.cross(side).normalized())
    return P.ribbon(slot, pts, ups, width, thick)


# -------------------------------------------------------------------- dressings
def roll(p, at, r=0.026, h=0.055, rot=(0, 0, 0), seed=0, soaked=0.0):
    """Rolled bandage; `soaked`: how far it has drunk."""
    with p.move(at, rot):
        ob = p.turn("linen.gauze", [(0, h * 0.05), (r * 0.34, 0), (r * 0.92, 0), (r, h * 0.08), (r * 1.01, h * 0.92), (r * 0.92, h), (r * 0.34, h), (0, h * 0.95)], 9, smooth=50)
    if soaked:
        P.bloody(ob, P.blot(Vector(at) + Vector((0, 0, r)), soaked, seed, 0.4, 16))
    return ob


def satchel():
    """Medic's canvas satchel on its back, flap thrown open, its dressings out
    on the floor."""
    p = Prop("drop-health")
    n = 18
    rows = ((0.150, 0.018, 0.146), (0.140, 0.064, 0.160), (0.105, 0.096, 0.169), (0.050, 0.108, 0.172), (-0.010, 0.100, 0.171), (-0.065, 0.088, 0.168), (-0.110, 0.080, 0.166), (-0.128, 0.086, 0.169))

    def ring(y, h, half):
        out = []
        for i in range(n):
            c, s = math.cos(math.tau * i / n), math.sin(math.tau * i / n)
            out.append((half * math.copysign(abs(c) ** 0.55, c), y, 0.003 + h * (0.5 + 0.5 * math.copysign(abs(s) ** 0.72, s))))
        return out

    def rumple(v):
        up = min(1.0, v.z / 0.06)
        fold = 0.0075 * noise.noise(Vector((v.x * 17, v.y * 9, 2.0))) + 0.010 * noise.noise(Vector((v.x * 7 + 5, v.y * 15, 7.0)))
        sag = 0.022 * math.exp(-((v.x - 0.03) ** 2 + (v.y + 0.02) ** 2) / 0.007)
        return Vector((v.x + 0.006 * noise.noise(v * 13), v.y + 0.006 * noise.noise(v * 11 + Vector((3, 0, 0))), max(0.0015, v.z + up * (fold - sag))))

    sack = P.warp(P.loft("burlap.canvas", [ring(*r) for r in rows], True, False, 180), rumple)
    P.sooty(sack, lambda v: 0.35 + 0.5 * noise.noise(v * 9))
    p.add(P.outward(sack, lambda c: Vector((c.x, 0, c.z - 0.05))))
    tree = tree_of(sack)
    lip = [rumple(Vector(q)) for q in ring(*rows[-1])]
    p.tube("burlap.hem", lip, 0.0034, 4, closed=True)

    # The flap belongs to the panel underneath: open, it lies on the floor.
    def flap(x, y):
        t = 0.5 - y / 0.215
        round_off = 1 - 0.16 * max(0.0, (t - 0.72) / 0.28) ** 2
        curl = 0.055 * max(0.0, (t - 0.70) / 0.30) ** 2 * (0.6 + 0.8 * abs(noise.noise(Vector((x * 7, 0, 1)))))
        return (x * round_off + 0.012 * t, -0.120 - 0.205 * t + 0.012 * noise.noise(Vector((x * 6, y * 6, 4))), 0.0035 + 0.011 * abs(noise.noise(Vector((x * 11, y * 13, 9)))) * min(1, t * 4) + curl)

    sheet = p.add(P.outward(P.grid("burlap.canvas", 0.322, 0.215, 10, 6, flap), (0, 0, 1)))
    P.sooty(sheet, lambda v: 0.4 + 0.5 * noise.noise(v * 8))
    edge = [Vector(flap(x, y)) for x, y in [(-0.161, 0.09), (-0.161, 0.0), (-0.161, -0.07), (-0.150, -0.1075), (-0.05, -0.1075), (0.05, -0.1075), (0.150, -0.1075), (0.161, -0.07), (0.161, 0.0), (0.161, 0.09)]]
    p.tube("burlap.hem", edge, 0.0030, 4)

    # Red cross, painted by hand on a chalked disc.
    c = Vector((0.052, -0.018))
    spokes = [[(c.x + math.cos(a) * r, c.y + math.sin(a) * r) for r in (0.0, 0.024, 0.048)] for a in [math.tau * i / 14 for i in range(14)]]
    disc = []
    for i, A in enumerate(spokes):
        C = spokes[(i + 1) % 14]
        disc += [[A[0], A[1], C[1]], [A[1], A[2], C[2], C[1]]]
    p.add(pressed("burlap.chalk", disc, tree, 0.0022))
    a, b = 0.011, 0.034
    arms = [[(-a, -a), (a, -a), (a, a), (-a, a)]]
    for i in range(4):
        u, v = Vector((math.cos(i * math.pi / 2), math.sin(i * math.pi / 2))), Vector((-math.sin(i * math.pi / 2), math.cos(i * math.pi / 2)))
        arms += [[tuple(u * r + v * s) for r, s in ((r0, -a), (r1, -a), (r1, a), (r0, a))] for r0, r1 in ((a, (a + b) / 2), ((a + b) / 2, b))]
    p.add(pressed("burlap.cross", [[(c.x + x, c.y + y) for x, y in q] for q in arms], tree, 0.0036))

    # The belt that held it shut, and the light somebody pushed under it.
    x0, y0 = -0.070, 0.030
    lifted = lambda x, y: 0.017 * math.exp(-((x - x0) / 0.020) ** 2)
    xs = [-0.190, -0.176, -0.160, -0.130, -0.100, -0.088, -0.070, -0.052, -0.040, 0.0, 0.045, 0.090, 0.130, 0.160, 0.176, 0.190]
    p.add(over(tree, [(x, y0 + 0.02 * x) for x in xs], 0.030, "leather.belt", bump=lifted))
    top = height(tree, x0, y0)
    slope = math.degrees(math.atan2(height(tree, x0, y0 + 0.05) - height(tree, x0, y0 - 0.06), 0.11))
    stick(p, (x0, y0 - 0.012, top + 0.0115), (0, -slope, 97), cap="leather.pad")
    for s in (-1, 1):
        q = [(s * 0.085, y) for y in (-0.050, -0.085, -0.112)]
        p.add(over(tree, q, 0.020, "leather.belt", 0.0026))
        p.strap("leather.belt", [Vector(flap(s * 0.085, y)) + Vector((0, 0, 0.004)) for y in (0.09, 0.03, -0.03, -0.09)] + [Vector((s * 0.098, -0.352, 0.012)), Vector((s * 0.120, -0.385, 0.003))], 0.020, 0.0026)
    p.buckle((-0.085, -0.050, height(tree, -0.085, -0.050) + 0.006), (6, 0, 0), 0.030, 0.026, "brass.old")

    # Carrying strap, torn from its ring on one side.
    path = P.spline([(0.160, 0.100, 0.060), (0.205, 0.112, 0.022), (0.262, 0.060, 0.004), (0.250, -0.060, 0.004), (0.218, -0.150, 0.004), (0.262, -0.245, 0.004), (0.215, -0.305, 0.004)], 3)
    p.add(P.ribbon("burlap.hem", path, [Vector((0, 0, 1)) if i > 3 else Vector((0.7, 0, 0.7)).normalized() for i in range(len(path))], 0.030, 0.0020))

    # What was inside: three rolls, one of them half undone, packets, iodine.
    roll(p, (-0.055, -0.135, 0.030), rot=(0, 90, 24), h=0.060)
    roll(p, (0.020, -0.215, 0.031), 0.025, 0.058, (0, 90, -38), 3, 0.030)
    roll(p, (-0.115, -0.245, 0.006), 0.027, 0.052, (4, -5, 0))
    tail = [Vector((0.036, -0.205, 0.0085)), Vector((0.075, -0.232, 0.010)), Vector((0.115, -0.268, 0.013)), Vector((0.146, -0.318, 0.017)), Vector((0.150, -0.352, 0.004)), Vector((0.128, -0.396, 0.003)), Vector((0.080, -0.420, 0.005)), Vector((0.052, -0.446, 0.003))]
    ob = p.add(P.ribbon("linen.gauze", P.spline(tail, 2), [Vector((0, 0, 1))] * (2 * len(tail) - 1), 0.046, 0.0012))
    P.bloody(ob, P.blot((0.142, -0.345, 0.0), 0.075, 8, 0.4, 12))
    for at, turn, size in (((0.085, -0.150, 0.020), 14, (0.078, 0.056, 0.022)), ((0.062, -0.146, 0.041), -9, (0.074, 0.054, 0.020))):
        with p.move(at, (rnd(-3, 3), rnd(-3, 3), turn)):
            p.box("paper.kraft", size, b=0.0022, segments=1)
            p.add(W.flat("paper.alarm", [[(x * k, y * k, size[2] / 2 + 0.0006) for x, y in q] for k in (0.010,) for q in (((-1.6, -0.5), (1.6, -0.5), (1.6, 0.5), (-1.6, 0.5)), ((-0.5, 0.5), (0.5, 0.5), (0.5, 1.6), (-0.5, 1.6)), ((-0.5, -1.6), (0.5, -1.6), (0.5, -0.5), (-0.5, -0.5)))], (0, 0, 1)))
    W.tonic(p, (-0.022, -0.292, 0.0205), 0.092, 0.0165, seal="ceramic.milk", rot=(-90, 0, 62))
    return W.finished(p, 0.10, True, 0.5)


# ----------------------------------------------------------------- ammunition
def outline(w, d, r, step=0.075):
    """Rounded rectangle whose long sides have vertices to be dented by."""
    q, out = P.rrect(w, d, r, 2), []
    for a, b in zip(q, q[1:] + q[:1]):
        n = max(1, round(math.dist(a, b) / step))
        out += [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n) for i in range(n)]
    return out


def cartridge(p, at, rot):
    """Round of heavy machine gun, its axis along local y, its tip toward -y.
    Only its upper half: the other one lies against the can or the floor."""
    with p.move(at, rot):
        for slot, line in (("brass.case", [(0, -0.062), (0.0104, -0.062), (0.0106, 0.024), (0.0068, 0.037)]), ("brass.tip", [(0.0066, 0.036), (0.0052, 0.056), (0, 0.074)])):
            p.turn(slot, line, 3, rot=(90, 0, 0), smooth=80, arc=180)
        # Both links it hangs by, one band around the case.
        p.turn("steel.link", [(0.0122, -0.030), (0.0122, -0.004)], 3, rot=(90, 0, 0), smooth=80, arc=180)


def can():
    """Steel ammunition can somebody dropped more than once, lid open, the belt
    running out over its side."""
    p = Prop("drop-ammo")
    w, d, h, coat = 0.300, 0.158, 0.186, "metal.olive"
    level = lambda z, grow: [(x, y, z) for x, y in outline(w + 2 * grow, d + 2 * grow, 0.012)]
    beaten = lambda ob: [P.dent(ob, *q) for q in (((0.100, -0.080, 0.045), 0.085, (0, 0.017, 0)), ((-0.152, -0.02, 0.120), 0.080, (0.015, 0, 0)), ((0.02, 0.080, 0.10), 0.11, (0, -0.014, 0)), ((-0.150, -0.079, 0.010), 0.055, (0.010, 0.009, 0.004)))]
    shell = P.loft(coat, [level(0.000, -0.007), level(0.005, 0), level(0.045, 0), level(0.100, 0), level(0.158, 0), level(0.170, 0.0035), level(h - 0.004, 0.0035), level(h, 0.001), level(h - 0.003, -0.002)], True, False, 40)
    beaten(shell)
    P.sooty(shell, lambda v: 0.45 * max(0.0, 1 - v.z / 0.07) + 0.4 * noise.noise(v * 14))
    p.add(P.outward(shell, lambda c: Vector((c.x, c.y, 0)) if 0.01 < c.z < 0.15 else Vector()))
    inside = P.loft("metal.soot", [level(h - 0.003, -0.002), level(0.120, -0.003), level(0.100, -0.004)], False, True, 40)
    p.add(P.outward(inside, lambda c: Vector((-c.x, -c.y, 0)) if c.z > 0.101 else Vector((0, 0, 1))))

    # Lid, past the vertical on a hinge that has had enough.
    with p.move((0.004, d / 2 + 0.006, h - 0.004), (-111, 3.5, 0)):
        lw, ld = w + 0.012, d + 0.012
        top = p.box(coat, (lw, ld, 0.0025), (0, -ld / 2, 0.0165), b=0, cell=0.09)
        for size, at in (((lw, 0.0022, 0.017), (0, -ld, 0.0095)), ((lw, 0.0022, 0.017), (0, 0, 0.0095)), ((0.0022, ld, 0.017), (-lw / 2, -ld / 2, 0.0095)), ((0.0022, ld, 0.017), (lw / 2, -ld / 2, 0.0095))):
            p.box(coat, size, at, b=0)
        p.plate("rubber.tape", P.rrect(lw - 0.012, ld - 0.012, 0.010, 1), 0.005, (0, -ld / 2, 0.0135), (90, 0, 0), b=0, holes=[P.rrect(lw - 0.032, ld - 0.032, 0.006, 1)])
        p.add(W.flat("paper.old", [[(x, y, 0.0146) for x, y in ((-0.085, -0.125), (0.048, -0.121), (0.050, -0.048), (0.010, -0.050), (-0.004, -0.044), (-0.083, -0.047))]], (0, 0, -1)))
        p.add(W.flat("paper.print", [[(x, y, 0.0140) for x, y in ((-0.074, q), (e, q + 0.0005), (e, q + 0.0045), (-0.074, q + 0.004))] for q, e in ((-0.112, 0.020), (-0.100, 0.034), (-0.088, 0.005), (-0.076, 0.030), (-0.062, -0.030))], (0, 0, -1)))
        P.dent(top, (0.09, -0.10, 0.0165), 0.09, (0, 0, -0.010))
    for x in (-0.085, 0.085):
        p.tube("steel.link", [(x - 0.028, d / 2 + 0.007, h - 0.002), (x + 0.028, d / 2 + 0.007, h - 0.002)], 0.0048, 4, ends=True)
    # Latch that nobody will close again.
    p.plate("steel.link", [(-0.016, 0), (0.016, 0), (0.013, 0.050), (-0.013, 0.050)], 0.003, (-0.02, -d / 2 - 0.012, h - 0.066), (-14, 0, 0), b=0)

    # Bail of wire swung forward, and the light taped along it.
    y, z, a = -d / 2 - 0.030, h - 0.022, w / 2
    p.tube("steel.link", [(-a - 0.004, 0.000, h - 0.050), (-a - 0.006, y, z), (a + 0.006, y, z), (a + 0.004, 0.000, h - 0.050)], 0.0036, 5, bend=0.020, steps=2)
    for s in (-1, 1):
        p.rod("steel.link", 0.010, 0.006, (s * (a - 0.001), 0.0, h - 0.050), (0, 90 * s, 0), 7, b=0)
    stick(p, (0.030, y - 0.0115, z + 0.0050), (4, 1.5, 0))
    for x in (-0.012, 0.066):
        with p.move((x, y - 0.0058, z + 0.0025), (0, 90, 0)):
            p.turn("rubber.tape", [(0.0118, -0.010), (0.0165, -0.009), (0.0172, 0.0), (0.0160, 0.009), (0.0118, 0.010)], 8, smooth=50)

    # The belt: layers in the can, then over the rim and down to the floor.
    pitch, x = 0.0246, -0.126
    while x < 0.086:
        cartridge(p, (x, rnd(-0.003, 0.003), 0.1500 + rnd(-0.002, 0.002)), (0, rnd(-6, 6), rnd(-2.5, 2.5)))
        x += pitch
    line = P.spline([(0.092, 0, 0.154), (0.128, 0, 0.186), (0.160, 0, 0.203), (0.186, -0.002, 0.184), (0.193, -0.004, 0.130), (0.197, -0.007, 0.070), (0.222, -0.012, 0.026), (0.262, -0.020, 0.0125), (0.310, -0.034, 0.0125), (0.350, -0.052, 0.0125)], 8)
    run, last = 0.0, line[0]
    due = pitch * 0.5
    for q in line[1:]:
        step = (q - last).length
        if run + step >= due:
            k = last.lerp(q, (due - run) / step)
            tilt = math.degrees(math.atan2(q.z - last.z, q.x - last.x))
            heading = math.degrees(math.atan2(q.y - last.y, max(1e-4, abs(q.x - last.x)))) if abs(q.z - last.z) < step * 0.5 else 0
            cartridge(p, k, (0, -tilt, heading + rnd(-4, 4)))
            due += pitch
        run, last = run + step, q
    ob = P.text("paper.stencil", "7,5 · 250", 0.038, (-0.035, -d / 2 - 0.0012, 0.098), res=0)
    p.add(P.worn(ob, 0.0))
    return W.finished(p, 0.10, True, 0.5)


# ---------------------------------------------------------------- Project IX
def ampoule(p, y, z, turn, seed):
    """Sealed glass lying along x. The fluid is drawn as what it lights: the
    lower wall of the tube, from both sides, so that whatever floats in it
    stands out against its glow."""
    r, a = 0.0285, 0.080
    with p.move((0, y, z), (0, 90, 0)):
        p.turn("glass.vial", [(0, -a - 0.012), (r * 0.72, -a - 0.007), (r, -a + 0.008), (r, a - 0.012), (r * 0.60, a + 0.006), (0.0065, a + 0.018), (0.0045, a + 0.040), (0, a + 0.046)], 11, smooth=60)
    q, n, wave = r * 0.93, 8, lambda x: 9 * noise.noise(Vector((x * 20, seed, 0)))
    rows = [(-a - 0.009, 0.30), (-a - 0.004, 0.72), (-a + 0.009, 1.0), (0.0, 1.0), (a - 0.013, 1.0), (a + 0.003, 0.60), (a + 0.012, 0.28)]
    for sign in (1, -1):
        rings = [[(x, y + q * k * math.cos(math.radians(t)), z + q * k * math.sin(math.radians(t))) for t in [168 + wave(x) + (204 - 2 * wave(x)) * i / n for i in range(n + 1)]] for x, k in rows]
        ob = P.loft("bulb", rings, False, False, 180, closed=False)
        p.add(P.outward(ob, lambda c, s=sign: Vector((0, c.y - y, c.z - z)) * s))
    # Something that was alive, or will be: head, spine, the buds of limbs.
    with p.move((0, y, z - 0.002), (turn, 0, 0)):
        spine = P.spline([(-0.052, 0.000, 0.004), (-0.030, 0.004, 0.012), (0.000, 0.002, 0.013), (0.028, -0.003, 0.007), (0.045, -0.004, -0.003), (0.040, -0.002, -0.013), (0.024, 0.002, -0.015)], 2)
        p.tube("ceramic.drowned", spine, 0.0088, 6, scales=[1.0 - 0.075 * i for i in range(len(spine))])
        p.ball("ceramic.drowned", 0.0150, (-0.056, 0.002, -0.004), 8, 1.2, (20, 30, 0))
        for x, long, lean in ((-0.026, 0.020, 24), (0.010, 0.017, -18)):
            for s in (-1, 1):
                p.tube("ceramic.drowned", [(x, s * 0.005, 0.006), (x + 0.004, s * 0.013, -0.003), (x + 0.010, s * 0.011, -long * 0.7)], 0.0030, 4)


def cradle():
    """Two ampoules of Project IX in the brass cradle they travelled in."""
    p = Prop("drop-double")
    gap, z = 0.0345, 0.0560
    for s, turn in ((-1, 24), (1, -160)):
        ampoule(p, s * gap, z, turn, s)
    base = p.box("brass.base", (0.226, 0.150, 0.0055), (0, 0, 0.0165), b=0.0014, segments=1)
    P.sooty(base, lambda v: 0.55 + 0.5 * noise.noise(v * 18))
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.turn("brass.lab", [(0, 0), (0.0085, 0.0015), (0.0110, 0.0065), (0.0085, 0.0115), (0.0060, 0.0140)], 7, (sx * 0.097, sy * 0.060, 0), smooth=70)
        # End plates, cut out for the glass, a scroll on each shoulder.
        half = [(0.070, 0.0), (0.070, 0.018), (0.0665, 0.030)]
        seat = [(gap + 0.0295 * math.cos(math.radians(t)), z - 0.0165 + 0.0295 * math.sin(math.radians(t))) for t in (-5, -40, -90, -140, -175)]
        side = half + seat + [(0.0030, z + 0.006), (0.0, z + 0.010)]
        shape = side + [(-a, b) for a, b in side[-2::-1]]
        p.plate("brass.lab", shape, 0.0050, (sx * 0.070, 0, 0.0180), (0, 0, 90), b=0)
        # Straps over the glass, held by a wing nut.
        for sy in (-1, 1):
            band = [Vector((sx * 0.070, sy * gap + 0.0312 * math.cos(math.radians(t)), z + 0.0312 * math.sin(math.radians(t)))) for t in range(-8, 189, 28)]
            ups = [Vector((0, math.cos(math.radians(t)), math.sin(math.radians(t)))) for t in range(-8, 189, 28)]
            p.add(P.ribbon("brass.lab", band, ups, 0.0110, 0.0018))
    # Carrying bar, bent when it fell.
    path = [(-0.070, 0, 0.060), (-0.070, 0, 0.112), (-0.052, 0.002, 0.124), (0.0, 0.007, 0.120), (0.052, 0.003, 0.125), (0.070, 0, 0.114), (0.070, 0, 0.060)]
    p.tube("brass.lab", path, 0.0042, 6)
    p.turn("varnish", [(0.0060, -0.040), (0.0092, -0.034), (0.0102, 0.0), (0.0092, 0.034), (0.0060, 0.040)], 8, (0, 0.0055, 0.1215), (0, 90, 0), 60)
    p.add(W.flat("ceramic.black", [[(x, -0.0765, zz) for x, zz in q] for q in (((-0.022, 0.0140), (0.022, 0.0140), (0.022, 0.0192), (-0.022, 0.0192)),)]))
    p.add(P.worn(P.text("ceramic.black", "IX", 0.040, (0.0, 0.0, 0.0200), (0, 0, 0), res=0), 0.0))
    return W.finished(p, 0.07, True, 0.6)


# ---------------------------------------------------------------------- skull
def skull():
    """Human skull that somebody made a lantern of: a light between its teeth,
    another, unexplained, behind its eyes."""
    p = Prop("drop-insta")
    random.seed("drop-insta")
    head = B.a_skull(1, 1000, True)
    for i in range(len(head.data.materials)):
        head.data.materials[i] = P.M("bone.grave")
    # It lies on its chin and on the back of its head.
    points = [v.co.copy() for v in head.data.vertices]

    def gap(pitch):
        turn = Euler((math.radians(pitch), math.radians(5), 0)).to_matrix()
        q = [turn @ v for v in points]
        return abs(min(v.z for v in q if v.y < -0.02) - min(v.z for v in q if v.y > 0.02))
    pose = (min(range(-60, 0), key=gap), 5, 0)
    f.place(head, rot=pose)
    low = min(v.co.z for v in head.data.vertices)
    f.place(head, (0, 0.012, -low - 0.002))
    P.bloody(head, P.blot((0.0, -0.075, 0.035), 0.055, 4, 0.6, 14))
    # Earth in every hollow, and in patches where it lay against the ground.
    P.sooty(head, lambda v: 0.80 * max(0.0, 1 - v.z / 0.07) + 1.6 * max(0.0, noise.noise(v * 14 + Vector((2, 7, 1))) - 0.02) + 0.35 * noise.noise(v * 40))
    p.add(head)
    with p.move((0, 0.012, -low - 0.002), pose):
        # Behind each orbit and the nose: the light that comes from inside.
        for s in (-1, 1):
            hole, way = Vector((s * 0.0242, -0.0500, -0.0070)), Vector((s * 0.30, -0.95, -0.05)).normalized()
            q = way.to_track_quat("Z", "Y")
            rim = [hole + q @ Vector((math.cos(t) * 0.0098 * rnd(0.7, 1.1), math.sin(t) * 0.0085 * rnd(0.7, 1.1), 0)) for t in [math.tau * i / 8 for i in range(8)]]
            p.add(W.flat("bulb", [rim], tuple(way)))
        p.add(W.flat("bulb", [[(-0.0065, -0.0515, -0.040), (0.0060, -0.0515, -0.041), (0.0045, -0.0515, -0.026), (-0.0025, -0.0515, -0.021)]]))
        stick(p, (0.006, -0.0745, -0.0745), (0, 4, 11), cap="bone.grave")
    return W.finished(p, 0.08, True, 0.8)


def larger(make, k):
    """A little over life size: they are looked for by somebody who runs. The
    origin goes to the middle, it is what they turn about."""
    def made():
        ob = make()
        xs, ys = [v.co.x for v in ob.data.vertices], [v.co.y for v in ob.data.vertices]
        f.place(ob, (-(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, 0))
        return f.place(ob, scale=k)
    return made


PROPS = {"drop-health": larger(satchel, 1.12), "drop-ammo": larger(can, 1.08), "drop-double": larger(cradle, 1.42), "drop-insta": larger(skull, 1.15)}
