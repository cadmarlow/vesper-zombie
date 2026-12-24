# « Nerfs d'acier »: an electrotherapy cabinet. Two induction coils end in
# horns, between them the plaster head on which the electrodes were shown.
import math
from mathutils import Vector, noise
import forge as f
import parts as P
import technical as T
import cloth as C
import office as O
import shop as W
from parts import Prop, rnd

NEEDS = ("shop",)
FRONT, DECK = -0.12, 1.02
HORN = 0.295


def horn(p, x, y, z, lean=0.0):
    """Coil of bare copper, ribbed insulator, brass sphere. Returns the middle
    of the sphere."""
    with p.move((x, y, z), (0, lean, 0)):
        p.turn("ceramic.bakelite", [(0.104, 0), (0.104, 0.018), (0.090, 0.026), (0.070, 0.026)], 12, smooth=35)
        n, z0, z1, r = 10, 0.030, 0.345, 0.078
        turns = [(r + (0.0085 if i % 2 else -0.0010), z0 + (z1 - z0) * i / (2 * n)) for i in range(2 * n + 1)]
        coil = p.turn("brass.copper", turns, 8, smooth=70)
        P.sooty(coil, lambda v: 0.55 * max(0.0, noise.noise(v * 9)) + 0.25)
        P.worn(coil, 0.12)
        for i in range(3):
            c, s = math.cos(math.tau * i / 3 + 0.9) * (r + 0.012), math.sin(math.tau * i / 3 + 0.9) * (r + 0.012)
            p.box("ceramic.bakelite", (0.014, 0.014, z1 - z0 + 0.03), (c, s, (z0 + z1) / 2), (0, 0, math.degrees(math.atan2(s, c))), b=0)
        p.turn("ceramic.bakelite", [(0.070, z1), (0.098, z1 + 0.002), (0.098, z1 + 0.018), (0.055, z1 + 0.026)], 12, smooth=35)
        sheds, k = [], z1 + 0.026
        for i in range(5):
            w = 0.068 - 0.0055 * i
            sheds += [(w * 0.58, k), (w, k + 0.020), (w * 0.60, k + 0.036)]
            k += 0.076
        p.turn("ceramic.shed", [*sheds, (0.022, k), (0, k)], 9, smooth=35)
        p.rod("brass.old", 0.0095, 0.13, (0, 0, k - 0.005), sides=6, b=0)
        p.ball("brass.old", 0.062, (0, 0, k + 0.170), 12)
        p.turn("brass.old", [(0.020, k + 0.004), (0.020, k + 0.018), (0.011, k + 0.024)], 8, smooth=35)
    top = Vector((0, 0, k + 0.170))
    a = math.radians(lean)
    return Vector((x + top.z * math.sin(a), y, z + top.z * math.cos(a)))


def head(p, at):
    """Cast of a patient, life size, wearing the electrodes."""
    names = [str(n) for n in C._rig("Sports_Male_04")["names"]]
    bones = names[names.index("Bip01 Head"):names.index("Bip01 L Clavicle")]
    ob = C.limb([n for n in bones if not n.endswith("Eye")], {"Bip01 Head": (0, 0, 0), "Bip01 MJaw": (9, 0, 0)}, triangles=0)
    P.grain_uv(ob)
    co = [v.co for v in ob.data.vertices]
    tip = max(co, key=lambda q: q.z).copy()
    f.place(ob, (-tip.x, -tip.y, -tip.z))
    f.place(ob, rot=(90, 0, 0))
    co = [v.co for v in ob.data.vertices]
    low = min(q.z for q in co)
    # The neck was sawn off flat.
    C.tear(ob, lambda c: c.z < low + 0.035, 2)
    ob.data.materials[0] = P.M("plaster.cast")
    C.thin(ob, 640)
    P.sooty(ob, lambda v: 0.55 * max(0.0, 0.25 + noise.noise(v * 14)) + 0.5 * max(0.0, 1 - (v.z - low) / 0.10))
    co = [v.co for v in ob.data.vertices]
    back, top = max(q.y for q in co), max(q.z for q in co)
    middle = Vector((0, back * 0.52, 0))
    with p.move(at, (4, 0, 7)):
        with p.move((0, -middle.y, -low - 0.030)):
            p.add(ob)
            for s in (-1, 1):
                # Nothing was ever put behind the lids.
                p.ball("ceramic.black", 0.0165, (s * 0.033, 0.030, 0.034), 6)
            z = top - 0.075
            r = Vector((0.083, back * 0.56, 0))
            ring = [Vector((math.sin(a) * r.x, middle.y - math.cos(a) * r.y, z + 0.012 * math.cos(a))) for a in [math.tau * i / 16 for i in range(16)]]
            p.sweep("leather.belt", ring, [(-0.014, -0.0025), (0.014, -0.0025), (0.014, 0.0025), (-0.014, 0.0025)], closed=True, up=(0, 0, 1), smooth=60)
            ends = []
            for s in (-1, 1):
                with p.move((s * 0.081, middle.y - 0.030, z - 0.004), (0, s * 90, 0)):
                    p.turn("linen.char", [(0.031, 0), (0.033, 0.008), (0.028, 0.013)], 12, smooth=50)
                    p.turn("steel.dull", [(0.030, 0.012), (0.030, 0.016), (0.010, 0.020), (0.008, 0.034), (0, 0.036)], 12, smooth=35)
                ends.append(Vector((s * 0.115, middle.y - 0.030, z - 0.004)))
        # Turned stand.
        p.turn("varnish", [(0.085, 0.0), (0.085, 0.014), (0.045, 0.024), (0.040, 0.050), (0.052, 0.058), (0, 0.060)], 14, (0, 0, -0.050), smooth=40)
    turn = f.Matrix.LocRotScale(Vector(at), f.Euler([math.radians(q) for q in (4, 0, 7)]), None)
    return [turn @ (q + Vector((0, -middle.y, -low - 0.030))) for q in ends]


def knife(p, x, y, z, angle):
    """Small knife switch on its porcelain base, `angle`: how far it is open."""
    with p.move((x, y, z)):
        p.add(P.plate("ceramic.milk", P.rrect(0.066, 0.130, 0.008, 1), 0.016, (0, -0.008, 0), b=0.003))
        for q in (-0.044, 0.044):
            for s in (-1, 1):
                p.box("brass.old", (0.0035, 0.022, 0.020), (s * 0.012, -0.027, q), b=0)
            p.screws("brass.old", [(0.024, -0.016, q)], r=0.0065)
        with p.move((0, -0.030, -0.044), (angle, 0, 0)):
            p.box("brass.copper", (0.016, 0.0045, 0.108), (0, 0, 0.052), b=0.0008, segments=1)
            p.turn("ceramic.bakelite", [(0.006, 0), (0.011, 0.010), (0.012, 0.030), (0.008, 0.042), (0, 0.044)], 8, (0, 0, 0.098), smooth=60)


def electrodes(p, x, y, z):
    """Two brass grips on their cords, thrown over a hook; two belts beside."""
    p.tube("iron.cast", [(x + 0.012, y, z), (x - 0.075, y, z), (x - 0.090, y, z + 0.030)], 0.0065, 6, bend=0.02)
    for i, (dy, drop, tilt) in enumerate(((-0.020, 0.40, 8), (0.022, 0.31, -11))):
        q = Vector((x - 0.055 - 0.012 * i, y + dy, z + 0.008))
        end = q + Vector((-0.010 - 0.02 * i, dy * 0.8, -drop))
        p.tube("burlap.wire", P.spline([q + Vector((0.055, dy, -0.30)), q + Vector((0.030, dy * 0.4, -0.08)), q, q + Vector((-0.022, 0, -0.07)), end], 3), 0.0046, 4)
        with p.move(tuple(end), (0, tilt, 0)):
            p.turn("varnish", [(0.009, 0.0), (0.016, -0.012), (0.0165, -0.060), (0.012, -0.072)], 9, smooth=50)
            p.turn("brass.old", [(0.0135, -0.070), (0.020, -0.078), (0.020, -0.170), (0.014, -0.180), (0, -0.182)], 10, smooth=40)
            p.turn("linen.char", [(0.0212, -0.098), (0.0225, -0.120), (0.0212, -0.160)], 9, smooth=60)
    for i, (dy, long) in enumerate(((0.10, 0.62), (0.16, 0.44))):
        p.strap("leather.belt", [(x - 0.006, y + dy, z + 0.02), (x - 0.020, y + dy, z + 0.03), (x - 0.028, y + dy, z - 0.05), (x - 0.034 - 0.02 * i, y + dy + 0.008, z - long * 0.6), (x - 0.022, y + dy - 0.006, z - long)], 0.042, 0.0045, (-1, 0, 0.1), 2)
        p.buckle((x - 0.022, y + dy - 0.006, z - long - 0.018), (90, 0, 90), 0.054, 0.042, "steel.dull")


def machine():
    p = Prop("nerfs-dacier")
    w, y0, y1, z0, z1 = 0.80, FRONT, 0.46, 0.20, DECK - 0.020
    x, z, a, b = 0.0, 0.535, 0.56, 0.205
    W.casing(p, "metal.nerve", w, y0, y1, z0, z1, [W.mouth(x, z, a, b)], seed=4)
    W.band(p, -w / 2 + 0.036, w / 2 - 0.036, y0, 0.862)
    W.glazed(p, x, z, a, b, y0, 0.15, hub=(-0.10, -0.01), cuts=9, gone=(1, 3, 4, 6, 7, 9, 10, 14))
    for i, q in enumerate((-0.215, -0.125, -0.02, 0.085, 0.185)):
        W.tonic(p, (q, y0 + rnd(0.055, 0.085), z - b / 2), 0.172, 0.032, rot=(0, 9 if i == 2 else 0, 0), label=i != 1)
    for s in (-1, 1):
        W.paw(p, (s * 0.34, y0 + 0.06, 0), s, -1, z0)
        W.paw(p, (s * 0.34, y1 - 0.06, 0), s, 1, z0, plain=True)
    W.tray(p, 0.0, y0 - 0.001, 0.310, 0.42, 0.17, 0.070)
    # Slate with three switches, one of them never opened again.
    p.box("limestone.slate", (0.52, 0.016, 0.178), (0, y0 - 0.008, 0.756), b=0.003, segments=1)
    p.screws("brass.old", [(s * 0.245, y0 - 0.016, 0.756 + t * 0.075) for s in (-1, 1) for t in (-1, 1)], r=0.0065)
    for q, angle in ((-0.150, 0), (0.0, 64), (0.150, 48)):
        knife(p, q, y0 - 0.016, 0.756, angle)
    # Upright slate behind the head: name and ammeter.
    back = 0.345
    p.box("limestone.slate", (0.60, 0.022, 0.93), (0, back, DECK + 0.450), b=0.004, segments=1, cell=0.24)
    p.sweep("iron.cast", [(-0.315, back, DECK), (-0.315, back, DECK + 0.80), (-0.19, back, DECK + 0.955), (0.19, back, DECK + 0.955), (0.315, back, DECK + 0.80), (0.315, back, DECK)],
            [(-0.012, -0.020), (0.012, -0.020), (0.012, 0.020), (-0.012, 0.020)], up=(1, 0, 0), smooth=30)
    for s in (-1, 1):
        p.tube("iron.cast", [(s * 0.29, back + 0.02, DECK + 0.62), (s * 0.29, y1 - 0.02, DECK)], 0.010, 6)
    W.meter(p, (0, back - 0.012, 1.690), r=0.135, ticks=13, span=(200, -20), red=0.35, sides=18)
    tips = [horn(p, s * HORN, 0.150, DECK, s * 1.2) for s in (-1, 1)]
    ends = head(p, (0, 0.085, DECK + 0.050))
    for s, tip, end in zip((-1, 1), tips, ends):
        # From the electrodes to the coils, from the coils to the slate.
        p.tube("burlap.wire", P.spline([end, end + Vector((s * 0.045, -0.02, 0.010)), Vector((s * 0.175, 0.02, DECK + 0.10)), Vector((s * 0.230, 0.055, DECK + 0.035)), Vector((s * 0.262, 0.075, DECK + 0.048))], 3), 0.0044, 4)
        p.tube("rubber.black", P.spline([Vector((s * HORN, 0.232, DECK + 0.330)), Vector((s * 0.315, 0.30, DECK + 0.30)), Vector((s * 0.27, back - 0.014, DECK + 0.38))], 3), 0.0055, 4)
        p.rod("brass.old", 0.012, 0.020, (s * 0.27, back - 0.010, DECK + 0.38), (90, 0, 0), 6, b=0)
    W.jar_lamp(p, (-0.335, -0.060, DECK), r=0.022, h=0.075, broken=True)
    W.jar_lamp(p, (0.335, -0.060, DECK), r=0.022, h=0.075)
    electrodes(p, -w / 2, 0.02, 0.925)
    # Magneto on the right side; its crank is a prop of its own.
    with p.move((w / 2, 0.12, 0.72)):
        p.box("iron.cast", (0.075, 0.170, 0.150), (0.036, 0, 0), b=0.008, segments=1)
        p.turn("iron.cast", [(0.062, 0), (0.062, 0.010), (0.034, 0.018), (0.030, 0.040), (0, 0.040)], 12, (0.072, 0, 0), (0, 90, 0), 40)
        T.rivets(p, [((0.0735, s * 0.068, t * 0.058), (1, 0, 0)) for s in (-1, 1) for t in (-1, 1)], 0.0085, "steel.dull", 6)
    W.armoured(p, [(w / 2 + 0.036, 0.12, 0.640), (w / 2 + 0.050, 0.14, 0.42), (w / 2 + 0.070, 0.22, 0.14), (w / 2 + 0.13, 0.36, 0.020), (w / 2 + 0.20, 0.62, 0.018)], 0.017, sides=5)
    W.armoured(p, [(-0.28, 0.34, z0 + 0.005), (-0.30, 0.37, 0.09), (-0.42, 0.42, 0.022), (-0.60, 0.50, 0.020), (-0.70, 0.66, 0.018)], 0.020, sides=5)
    # A wedge of oak under the foot that broke.
    p.box("oldwood", (0.11, 0.09, 0.028), (0.375, y0 + 0.02, 0.013), (0, 4, 23), b=0.003, segments=1)
    W.litter(p, [(-0.06, 0.24, DECK, 0.12)], 5)
    return W.finished(p, 0.4)


def crank():
    """Hand crank of the magneto, turning about x."""
    p = Prop("nerfs-crank")
    p.rod("steel.dull", 0.013, 0.046, (0.108, 0, 0), (0, 90, 0), 8, b=0)
    p.sweep("iron.cast", [(0.146, 0, 0.012), (0.146, 0, -0.045), (0.150, 0, -0.125)], P.rrect(0.026, 0.011, 0.004, 1), up=(0, 1, 0), smooth=50, scales=[1.3, 1.0, 0.85])
    p.turn("varnish", [(0.009, 0), (0.015, 0.008), (0.017, 0.045), (0.014, 0.078), (0, 0.084)], 9, (0.154, 0, -0.118), (0, 90, 0), 60)
    return W.finished(p, 0.05, False)


def spark():
    """Three arcs between the spheres, the game shows them for an instant."""
    p = Prop("nerfs-arc")
    reach = HORN - 0.040
    for k in range(3):
        n, line = 15, []
        for i in range(n + 1):
            t = i / n
            off = 0.055 * math.sin(math.pi * t) ** 0.7
            line.append(Vector((-reach + 2 * reach * t, off * rnd(-1, 1), 0.045 * math.sin(math.pi * t) * (k - 0.3) + off * rnd(-1, 1))))
        p.sweep("bulb", line, P.disc(0.0023 - 0.0005 * k, 3))
        fork = line[4 + k]
        p.sweep("bulb", [fork, fork + Vector((0.035, rnd(-0.03, 0.03), 0.045)), fork + Vector((0.050, rnd(-0.05, 0.05), 0.100))], P.disc(0.0010, 3))
    return W.finished(p, 0.02, False, 0)


PROPS = {"nerfs-dacier": machine, "nerfs-crank": crank, "nerfs-arc": spark,
         "nerfs-needle": lambda: W.needle("nerfs-needle", 0.135), "nerfs-pane": lambda: W.backlight("nerfs-pane", 0.56, 0.205, 2)}
