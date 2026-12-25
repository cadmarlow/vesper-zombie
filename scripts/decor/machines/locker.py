# « Ravitaillement »: an army cabinet that somebody forced from outside while
# somebody else held it shut from inside. One of them is still at his post,
# among what he was guarding. In the other cabinet, there is only his place.
import math, random
import bpy
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import technical as T
import imaging as I
import lamps
import stock as S
import bones as B
import shop as W
from parts import Prop, rnd

NEEDS = ("shop",)

P.PALETTE.update({
    "brass.case": ((0.215, 0.145, 0.066), 0.60, 0.4),
    "brass.tip": ((0.185, 0.078, 0.045), 0.60, 0.4),
    "steel.link": ((0.070, 0.068, 0.066), 0.70, 1.0),
    "paper.stencil": ((0.280, 0.255, 0.180), 0.95, 0.4),
    "linen.field": ((0.034, 0.034, 0.020), 1.0, 0.8),
    "burlap.web": ((0.056, 0.051, 0.034), 1.0, 0.5),
    "mud.boot": ((0.090, 0.072, 0.056), 1.0, 1.0),
    "flesh.dry": ((0.230, 0.185, 0.140), 1.0, 0.4),
    "burlap.helmet": ((0.042, 0.041, 0.027), 1.0, 0.5),
    "bone.dry": ((0.150, 0.112, 0.070), 1.0, 0.3),
    "oldwood.crate": ((0.120, 0.100, 0.066), 0.95, 1.0),
    "paper.carton": ((0.150, 0.108, 0.066), 0.95, 0.4),
    "painted.grenade": ((0.050, 0.060, 0.030), 0.9, 0.6),
    "plaster.brush": ((0.260, 0.245, 0.215), 0.95, 2.0),
    "burlap.shavings": ((0.200, 0.150, 0.085), 0.95, 0.5),
})

COAT = "metal.olive"
# Half width, front, back, floor and roof of the cabinet; top of its shelves.
HALF, FRONT, BACK, FLOOR, ROOF = 0.560, -0.250, 0.250, 0.165, 1.980
SHELVES = (1.175, 1.575)


# ----------------------------------------------------------------------- rounds
def cartridge(p, at, rot):
    """Round of heavy machine gun, its axis along local y, its tip toward -y.
    Only its upper half: the other one lies against the can or the floor."""
    with p.move(at, rot):
        for slot, line in (("brass.case", [(0, -0.062), (0.0104, -0.062), (0.0106, 0.024), (0.0068, 0.037)]), ("brass.tip", [(0.0066, 0.036), (0.0052, 0.056), (0, 0.074)])):
            p.turn(slot, line, 3, rot=(90, 0, 0), smooth=80, arc=180)
        # Both links it hangs by, one band around the case.
        p.turn("steel.link", [(0.0122, -0.030), (0.0122, -0.004)], 3, rot=(90, 0, 0), smooth=80, arc=180)


# ---------------------------------------------------------------------- cabinet
def pallet(p):
    for x in (-0.54, 0.0, 0.54):
        p.box("oldwood.tie", (0.095, 0.62, 0.078), (x, 0, 0.039), (0, 0, rnd(-1, 1)), b=0, long=1)
    for i, y in enumerate((-0.255, -0.130, 0.0, 0.130, 0.255)):
        ob = p.box("oldwood.tie", (1.20 - (0.05 if i == 1 else 0), 0.096, 0.022), (rnd(-0.01, 0.01), y, 0.090), (0, 0, rnd(-0.7, 0.7)), b=0, long=0, cell=0.6)
        P.sooty(ob, lambda v: 0.45 + 0.5 * noise.noise(v * 6))


def shell(p):
    t, tall, mid = 0.014, ROOF - 0.105, (ROOF + 0.105) / 2
    for s in (-1, 1):
        ob = p.box(COAT, (t, BACK - FRONT, tall), (s * (HALF - t / 2), 0, mid), b=0, long=2, cell=0.24)
        P.dent(ob, (s * HALF, -0.05, 0.62 + 0.5 * (s > 0)), 0.24, (-s * 0.016, 0, 0))
        W.grimy(ob, 0.105, ROOF, 0.85, 0.25, 4 + s)
        # Folded stile the doors close on.
        ob = p.box(COAT, (0.044, 0.022, tall), (s * (HALF - 0.022), FRONT + 0.011, mid), b=0.003, segments=1, long=2, cell=0.3)
        W.grimy(ob, 0.105, ROOF, 0.85, 0.25, 7 + s)
    ob = p.box(COAT, (2 * HALF, t, tall), (0, BACK - t / 2, mid), b=0, long=2, cell=0.24)
    P.dent(ob, (0.15, BACK, 1.25), 0.30, (0, -0.020, 0))
    W.grimy(ob, 0.105, ROOF, 0.9, 0.25, 9)
    for z in (0.105 + 0.03, ROOF - 0.013):
        p.box(COAT, (2 * HALF - 0.02, BACK - FRONT - 0.02, 0.026 if z > 1 else 0.060), (0, 0, z), b=0, long=0)
    # The back is seen in the churchyard: ribs, rivets, a warning.
    for x in (-HALF + 0.02, 0.0, HALF - 0.02):
        p.box(COAT, (0.036, 0.010, tall - 0.03), (x, BACK + 0.004, mid), b=0, long=2)
    T.rivets(p, [((x, BACK + 0.009, z), (0, 1, 0)) for x in (-HALF + 0.02, 0.0, HALF - 0.02) for z in (0.20, 0.80, 1.40, 1.90)], 0.009, "iron.cast", 5)
    p.add(W.scrawl("plaster.brush", ("N'OUVREZ", "PAS"), 0.165, (0.475, BACK + 0.0095, 1.66), (0, 0, 180), stroke=0.15, seed=5))
    for z in SHELVES:
        ob = p.box("metal.soot", (2 * HALF - 0.03, BACK - FRONT - 0.045, 0.014), (0, 0.008, z - 0.007), b=0, long=0, cell=0.4)
        P.sooty(ob, lambda v: 0.4 + 0.4 * noise.noise(v * 7))
        p.box(COAT, (2 * HALF - 0.09, 0.010, 0.034), (0, FRONT + 0.033, z - 0.017), b=0, long=0)
    # Pediment: the plate of the machine hangs on it.
    crest = [(-0.42, 0), (0.42, 0), (0.42, 0.118), (0.36, 0.150), (-0.36, 0.150), (-0.42, 0.118)]
    p.plate(COAT, crest, 0.012, (0, FRONT + 0.035, ROOF - 0.004), b=0.003)
    for x in (-0.30, 0.30):
        p.box("iron.cast", (0.024, 0.19, 0.006), (x, FRONT + 0.115, ROOF + 0.060), (-32, 0, 0), b=0)


def door(p, hinge, turn, inside, holes=(), hang=0):
    """One leaf, its hinges on the z axis, the leaf toward +x. `inside`: the
    side of y that looks into the cabinet once it is shut. `hang`: degrees it
    sagged by since only the upper hinge holds it."""
    w, h = 0.500, 1.730
    with p.move(hinge + Vector((0, 0, h)), (0, hang, turn)), p.move((0, 0, -h)):
        ob = p.box(COAT, (w, 0.004, h), (w / 2, -inside * 0.008, h / 2), b=0, long=2, cell=0.17)
        P.dent(ob, (w, 0, 0.90), 0.26, (-0.010, -inside * 0.036, 0))
        P.dent(ob, (0.20, 0, 0.40), 0.22, (0, -inside * 0.014, 0))
        W.grimy(ob, 0, h, 0.8, 0.2, turn)
        # Edge folded inwards, and two stiffeners: that is what one sees open.
        for size, at in (((0.018, 0.022, h), (0.009, 0, h / 2)), ((0.018, 0.022, h * 0.40), (w - 0.009, 0, h * 0.20)), ((0.018, 0.022, h * 0.40), (w - 0.009, 0, h * 0.80)), ((w, 0.022, 0.018), (w / 2, 0, 0.009)), ((w, 0.022, 0.018), (w / 2, 0, h - 0.009)), ((w - 0.04, 0.014, 0.030), (w / 2, -inside * 0.001, h * 0.36)), ((w - 0.04, 0.014, 0.030), (w / 2, -inside * 0.001, h * 0.66))):
            p.box(COAT, size, at, b=0)
        # Louvres near the top, outside.
        p.add(P.worn(W.flat("ceramic.black", [[(0.14, -inside * 0.0112, z), (0.38, -inside * 0.0112, z), (0.38, -inside * 0.0112, z + 0.012), (0.14, -inside * 0.0112, z + 0.012)] for z in (1.50, 1.535, 1.57)], (0, -inside, 0)), 0))
        # He shot through it.
        for x, z in holes:
            rim = lambda r, y: [(x + r * k * math.cos(a), y, z + r * k * math.sin(a)) for a, k in ((math.tau * i / 7, 1 + 0.35 * noise.noise(Vector((i * 1.7, x * 9, z * 9)))) for i in range(7))]
            p.add(P.worn(W.flat("ceramic.black", [rim(0.0085, inside * -0.0055)], (0, inside, 0)), 0))
            ob = p.add(P.outward(P.loft("steel.link", [rim(0.012, -inside * 0.0100), rim(0.0145, -inside * 0.0230), rim(0.0085, -inside * 0.0110)], False, False, 30), Vector((0, -inside, 0))))
            p.add(P.worn(W.flat("ceramic.black", [rim(0.0085, -inside * 0.0112)], (0, -inside, 0)), 0))
        yield w, h


def bulb(p):
    """Inspection lamp hooked under the shelf, on a battery of its own."""
    x, y, z = 0.235, -0.150, SHELVES[0] - 0.014
    p.tube("burlap.wire", P.spline([(x, y, z - 0.012), (x + 0.05, y + 0.06, z - 0.045), (x + 0.16, y + 0.16, z - 0.020), (x + 0.24, y + 0.28, z - 0.16), (x + 0.26, y + 0.33, 0.55), (x + 0.20, y + 0.30, 0.36)], 2), 0.0055, 4)
    with p.move((x, y, z), (7, -5, 0)):
        p.turn("iron.cast", [(0, 0), (0.024, 0), (0.026, -0.018), (0.019, -0.040), (0, -0.040)], 8, smooth=35)
        lamps.cage(p, 0.035, 0.125, 3, "iron.cast", 0.0020, 1)
        p.turn("bulb", [(0.010, -0.038), (0.013, -0.050), (0.0235, -0.074), (0.022, -0.092), (0.010, -0.104), (0, -0.106)], 8, smooth=80)


# ------------------------------------------------------------------------ goods
def ammunition(p, at, turn=0, size=(0.290, 0.150, 0.185), words=None, lean=0):
    """Closed can, seen by its end or by its side."""
    w, d, h = size
    with p.move(at, (0, lean, turn)):
        ob = p.box(COAT, (w, d, h * 0.88), (0, 0, h * 0.44), b=0.004, segments=1, long=0)
        P.sooty(ob, lambda v: 0.3 + 0.6 * noise.noise(v * 11))
        p.box(COAT, (w + 0.010, d + 0.010, h * 0.10), (0, 0, h * 0.93), b=0, long=0)
        p.box("iron.cast", (0.030, 0.008, h * 0.36), (0.02, -d / 2 - 0.004, h * 0.70), b=0)
        p.tube("iron.cast", [(-w * 0.26, 0, h * 0.98), (-w * 0.22, 0, h * 1.07), (w * 0.22, 0, h * 1.07), (w * 0.26, 0, h * 0.98)], 0.0042, 4)
        if words:
            p.add(W.scrawl("paper.stencil", (words,), 0.040, (-w * 0.36, -d / 2 - 0.0010, h * 0.60), stroke=0.17, seed=len(words) + turn, shaky=0.01))


def carton(p, at, size, turn=0, seal="paper.alarm", open_=False):
    w, d, h = size
    with p.move(at, (0, 0, turn)):
        ob = p.box("paper.carton", size, (0, 0, h / 2), b=0, long=0, cell=0.2)
        P.sooty(ob, lambda v: 0.25 + 0.6 * noise.noise(v * 9 + Vector((at[0] * 9, 0, 0))))
        y = -d / 2 - 0.0009
        p.add(W.flat(seal, [[(-w * 0.34, y, h * 0.62), (w * 0.34, y, h * 0.62), (w * 0.34, y, h * 0.80), (-w * 0.34, y, h * 0.80)]]))
        p.add(W.flat("paper.print", [[(-w * 0.34, y, h * k), (w * e, y, h * k), (w * e, y, h * (k + 0.06)), (-w * 0.34, y, h * (k + 0.06))] for k, e in ((0.46, 0.30), (0.34, 0.12), (0.22, 0.24))]))
        if open_:
            p.box("paper.carton", (w, 0.0025, d * 0.5), (0, -d / 2 - 0.012, h + d * 0.16), (38, 0, 0), b=0)
            p.box("ceramic.black", (w * 0.94, d * 0.94, 0.002), (0, 0, h + 0.001), b=0)
            for i in range(5):
                for j in range(3):
                    p.turn("brass.case", [(0.0095, 0), (0.0095, 0.010), (0, 0.010)], 5, (w * (i - 2) * 0.17, d * (j - 1) * 0.26, h + 0.001), smooth=30)


def canister(p, at, turn=0, fallen=False):
    """Tin of a gas mask, with its fluted sides."""
    line = [(0, 0), (0.058, 0), (0.061, 0.006), (0.061, 0.066), (0.056, 0.074), (0.061, 0.082), (0.061, 0.205), (0.066, 0.207), (0.066, 0.252), (0.058, 0.262), (0, 0.264)]
    with p.move(at, (0, 90, turn) if fallen else (0, 0, turn)):
        ob = P.worn(p.turn("iron.cast", line, 10, smooth=35), 0.2)
        P.sooty(ob, lambda v: 0.4 + 0.6 * noise.noise(v * 12))
        p.box("iron.cast", (0.016, 0.010, 0.050), (0, -0.066, 0.205), b=0)


def grenade(p, at, rot):
    """Fragmentation grenade standing on its base, spoon down its side."""
    with p.move(at, rot):
        body = [(0, 0), (0.018, 0.002), (0.0270, 0.014), (0.0235, 0.0175), (0.0300, 0.021), (0.0310, 0.035), (0.0265, 0.0385), (0.0305, 0.042), (0.0285, 0.056), (0.0230, 0.0595), (0.0225, 0.063), (0.0120, 0.074)]
        ob = p.turn("painted.grenade", body, 8, smooth=30)
        P.sooty(ob, lambda v: 0.3 + 0.7 * noise.noise(v * 40))
        p.turn("iron.cast", [(0.0125, 0.072), (0.0125, 0.092), (0.0080, 0.096), (0, 0.096)], 6, smooth=30)
        p.sweep("steel.link", [(0.004, 0, 0.097), (0.021, 0, 0.094), (0.031, 0, 0.074), (0.0345, 0, 0.030)], [(-0.0055, -0.0008), (0.0055, -0.0008), (0.0055, 0.0008), (-0.0055, 0.0008)], up=(0, 1, 0), smooth=40)
        p.tube("steel.link", [(-0.012 + 0.0125 * math.cos(a), -0.012, 0.086 + 0.0125 * math.sin(a)) for a in [math.tau * i / 7 for i in range(7)]], 0.0014, 3, closed=True)


def crate(p, at, turn=0):
    """Six grenades in wood wool, the one that is missing went a long way."""
    w, d, h = 0.360, 0.235, 0.120
    with p.move(at, (0, 0, turn)):
        for size, spot in (((w, 0.014, h), (0, -d / 2, h / 2)), ((w, 0.014, h), (0, d / 2, h / 2)), ((0.014, d, h), (-w / 2, 0, h / 2)), ((0.014, d, h), (w / 2, 0, h / 2))):
            ob = p.box("oldwood.crate", size, spot, b=0, long=0)
            P.sooty(ob, lambda v: 0.2 + 0.6 * noise.noise(v * 8))
        p.add(S.mound("burlap.shavings", w * 0.47, d * 0.46, 0.030, 3, 3, 14, 0.9, 0.7, (0, 0, h - 0.050)))
        for i in range(3):
            for j in range(2):
                if (i, j) != (1, 0):
                    grenade(p, ((i - 1) * 0.106 + rnd(-0.006, 0.006), (j - 0.5) * 0.100, h - 0.045), (rnd(-10, 10), rnd(-10, 10), rnd(0, 360)))
        p.add(W.scrawl("paper.stencil", ("DANGER",), 0.046, (-0.112, -d / 2 - 0.0082, h * 0.70), stroke=0.17, seed=2, shaky=0.01))


def belt(p, x, z, long, seed):
    """Belt of a machine gun hung over the edge of a shelf."""
    pitch, y = 0.0252, FRONT + 0.012
    for i in range(round(long / pitch)):
        sway = 0.010 * math.sin(i * 0.55 + seed)
        cartridge(p, (x + sway, y - 0.006 * math.sin(i * 0.4), z - 0.004 - i * pitch), (rnd(-3, 3), 90, -90 + rnd(-4, 4)))
    for i in range(3):
        cartridge(p, (x, y + 0.016 + i * pitch, z + 0.016 - 0.004 * (i > 0)), (0, 0, -90 + rnd(-4, 4)))


def goods(p):
    a, b = SHELVES
    # At eye level: what runs out first.
    carton(p, (-0.395, 0.02, b), (0.230, 0.300, 0.145), 3)
    carton(p, (-0.385, 0.03, b + 0.145), (0.215, 0.280, 0.120), -7, "paper.old")
    carton(p, (-0.130, -0.03, b), (0.200, 0.240, 0.150), -4, open_=True)
    canister(p, (0.075, -0.045, b))
    canister(p, (0.215, 0.060, b), 40)
    canister(p, (0.135, -0.165, b + 0.062), 7, True)
    ammunition(p, (0.420, 0.05, b), 86)
    # Below: grenades, belts over the edge.
    crate(p, (0.265, -0.055, a), -5)
    ammunition(p, (-0.390, -0.02, a), 6)
    ammunition(p, (-0.375, 0.02, a + 0.190), -5)
    ammunition(p, (-0.105, 0.04, a), 88)
    belt(p, -0.235, a, 0.36, 1)
    belt(p, -0.085, a, 0.24, 3)
    # On the floor of the cabinet, beside him.
    ammunition(p, (0.400, 0.03, FLOOR), 82)
    ammunition(p, (0.405, 0.04, FLOOR + 0.198), 97)
    ammunition(p, (-0.445, 0.08, FLOOR), 91)


def cabinet():
    p = Prop("armoire-munitions")
    pallet(p)
    shell(p)
    goods(p)
    bulb(p)
    # The leaf on the right came with its lock, the other lost a hinge.
    for w, h in door(p, Vector((HALF, FRONT - 0.004, FLOOR + 0.018)), -66, -1, ((0.30, 1.02), (0.37, 0.93), (0.255, 0.80))):
        P.worn(p.box("iron.cast", (0.070, 0.030, 0.120), (w - 0.050, -0.006, 0.900), (0, 8, 0), b=0.004, segments=1), 0.2)
    for w, h in door(p, Vector((-HALF - 0.040, FRONT - 0.006, FLOOR + 0.018)), -106, 1, ((0.33, 1.08),), 5):
        p.tube("iron.cast", [(w - 0.060, -0.010, 0.960), (w - 0.060, -0.046, 0.960), (w - 0.060, -0.046, 0.840), (w - 0.060, -0.010, 0.840)], 0.0065, 5)
        I.chain(p, [(w - 0.060, -0.050, 0.850), (w - 0.050, -0.056, 0.70), (w - 0.060, -0.054, 0.56), (w - 0.052, -0.050, 0.44)], 0.058, 0.0050, "iron.cast")
    for z in (0.42, 1.68):
        p.rod("iron.cast", 0.012, 0.110, (HALF - 0.002, FRONT - 0.010, z), sides=7, b=0)
    p.rod("iron.cast", 0.012, 0.080, (-HALF + 0.004, FRONT - 0.010, 0.40), (0, -14, 0), sides=7, b=0)
    p.box("iron.cast", (0.075, 0.010, 0.050), (-HALF - 0.014, FRONT - 0.008, 1.800), (0, 8, 0), b=0)
    # What they opened it with.
    p.sweep("iron.cast", [(0.360, -0.500, 0.010), (0.366, -0.482, 0.052), (0.430, -0.330, 0.480), (0.452, -0.274, 0.640), (0.470, -0.262, 0.672), (0.486, -0.300, 0.676)], P.disc(0.0105, 6), up=(1, 0, 0), smooth=50, scales=[0.7, 1, 1, 1, 1, 0.6])
    return W.finished(p, 0.36)


# --------------------------------------------------------------- the last guard
WHO = "Military_Male_03"
B_ = "Bip01 "
SEATED = {
    B_ + "Spine": (12, 3, 0), B_ + "Spine1": (13, 4, 0), B_ + "Spine2": (12, 4, -4), B_ + "Neck": (10, 0, 0),
    B_ + "L Thigh": Vector((0.26, 0.585, 0.77)), B_ + "R Thigh": Vector((-0.13, 0.60, 0.79)),
    B_ + "L Calf": Vector((0.02, -0.93, 0.30)), B_ + "R Calf": Vector((-0.02, -0.98, 0.10)),
    B_ + "L Foot": (25, 0, 0), B_ + "R Foot": (13, 0, 0),
    B_ + "L UpperArm": Vector((0.26, -0.82, 0.52)), B_ + "R UpperArm": Vector((-0.26, -0.90, 0.34)),
    B_ + "L Forearm": Vector((-0.62, 0.00, 0.78)), B_ + "R Forearm": Vector((0.34, -0.42, 0.84)),
}
# The avatar sits on the floor of the cabinet, his boots on the flagstones.
SEAT = Vector((-0.050, 0.060, 0.0))


def under(rig, *roots):
    """Bones hanging from others, themselves included."""
    names, out = [str(n) for n in rig["names"]], set()
    for i, n in enumerate(names):
        j = i
        while j >= 0:
            if names[j] in roots:
                out.add(i)
                break
            j = rig["parents"][j]
    return sorted(out)


def islands(verts, tris):
    """Number of the separate piece each triangle belongs to, biggest first."""
    key = {}
    ids = np.array([key.setdefault(tuple(np.round(v, 4)), len(key)) for v in verts])
    boss = list(range(len(key)))

    def find(a):
        while boss[a] != a:
            boss[a] = boss[boss[a]]
            a = boss[a]
        return a
    for t in ids[tris]:
        a = find(t[0])
        for q in t[1:]:
            boss[find(q)] = a
    owner = np.array([find(t[0]) for t in ids[tris]])
    order = {o: k for k, (o, _) in enumerate(sorted(((o, (owner == o).sum()) for o in set(owner)), key=lambda q: -q[1]))}
    return np.array([order[o] for o in owner])


def piece(slot, verts, tris, triangles, swell=0.0):
    """Part of the avatar as a light object of its own."""
    used, inverse = np.unique(tris, return_inverse=True)
    me = bpy.data.meshes.new("piece")
    me.from_pydata(verts[used].tolist(), [], inverse.reshape(-1, 3).tolist())
    me.materials.append(P.M(slot))
    ob = f.link(bpy.data.objects.new("piece", me))
    m = ob.modifiers.new("w", "WELD")
    m.merge_threshold = 0.0006
    f.apply(ob)
    f.shade(ob, 180)
    C.thin(ob, triangles)
    if swell:
        normals = [v.normal.copy() for v in ob.data.vertices]
        for v, n in zip(ob.data.vertices, normals):
            v.co += n * swell
    return P.grain_uv(ob)


def guard(posed=True):
    """Vertices of the seated man, his triangles by kind, the root of his neck."""
    rest, tris, rig = C.pose({}, WHO)
    verts = C.pose(SEATED, WHO, True)[0] if posed else rest
    share = lambda *roots: rig["weights"][:, under(rig, *roots)].sum(1)
    head, hand, foot = share(B_ + "Head"), share(B_ + "L Hand", B_ + "R Hand"), share(B_ + "L Foot", B_ + "R Foot")
    part = islands(rest, tris)
    if posed:
        verts = verts + np.array(SEAT) - np.array([0, 0, verts[:, 2].min()])
    neck = (head > 0.3) & (head < 0.7) & np.isin(np.arange(len(rest)), tris[part == 0])
    return verts, tris, part, head[tris].mean(1), hand[tris].mean(1), foot[tris].mean(1), Vector(verts[neck].mean(0))


def keeper():
    """He counted the days on the door, then he stopped counting."""
    p = Prop("munitions-gardien")
    verts, tris, part, head, hand, foot, neck = guard()
    size = np.bincount(part)
    main = part == 0
    # Every sleeve covers the wrist, every trouser leg the boot.
    cloth = p.add(piece("linen.field", verts, tris[main & (head < 0.5) & (hand < 0.55) & (foot < 0.55)], 860, 0.0025))
    gear = p.add(piece("burlap.web", verts, tris[~main & (head < 0.5) & (size[part] > 180)], 640))
    p.add(P.worn(piece("mud.boot", verts, tris[main & (foot > 0.3)], 230), 0.1))
    p.add(P.worn(piece("flesh.dry", verts, tris[main & (hand > 0.3)], 380), 0))
    # Dry for a long time: brown, no longer red, but for the middle of it.
    old = P.blot((0.03, -0.20, 0.58), 0.24, 3, 0.8, 7, (1, 1.2, 1.4))
    wound = P.blot((0.03, -0.26, 0.62), 0.07, 3, 0.9, 9, (1, 1.4, 1.5))
    dirt = lambda v: 0.30 + 0.5 * noise.noise(v * 7) + 0.4 * max(0.0, 1 - v.z / 0.3) + 0.7 * old(v)
    P.worn(gear, 0.15)
    for ob in (cloth, gear):
        P.sooty(ob, dirt)
        P.bloody(ob, lambda v: 0.42 * wound(v))
    # What he still holds out.
    with p.move((0.030, -0.395, 0.335), (-8, 0, 12)):
        ob = p.box(COAT, (0.150, 0.130, 0.140), (0, 0, 0.070), b=0.004, segments=1, long=0)
        P.sooty(ob, lambda v: 0.4 + 0.5 * noise.noise(v * 14))
        p.box("ceramic.black", (0.136, 0.116, 0.002), (0, 0, 0.1412), b=0)
        for i in range(5):
            cartridge(p, ((i - 2) * 0.0252, rnd(-0.004, 0.004), 0.143), (0, rnd(-8, 8), rnd(-5, 5)))
    story(p, ("# # # #", "# #"), 0.074, 1.42)
    story(p, ("ILS", "FRAPPENT"), 0.070, 1.16)
    return W.finished(p, 0.30, True, 0.3)


def story(p, lines, size, z):
    """Words scratched inside the door on the right."""
    with p.move((HALF, FRONT - 0.004, FLOOR + 0.018), (0, 0, -66)):
        p.add(W.scrawl("plaster.brush", lines, size, (0.050, 0.0052, z), stroke=0.105, seed=len(lines[0]) + len(lines) * 3))


def his_head():
    """Helmet and what is under it. Origin at the root of the neck."""
    p = Prop("munitions-tete")
    random.seed("munitions-tete")
    verts, tris, part, head, hand, foot, neck = guard(False)
    size = np.bincount(part)
    high = np.array([verts[tris[part == k]].reshape(-1, 3)[:, 2].min() for k in range(len(size))])
    home = -neck

    def take(slot, keep, triangles):
        ob = piece(slot, verts, tris[keep], triangles)
        return p.add(f.place(ob, tuple(home)))
    bowl = take("burlap.helmet", (part > 0) & (head > 0.5) & (high[part] > 1.650) & (size[part] > 500), 300)
    P.sooty(bowl, lambda v: 0.3 + 0.6 * noise.noise(v * 13))
    take("iron.cast", (part > 0) & (head > 0.5) & (high[part] > 1.700) & (size[part] > 60) & (size[part] < 200), 70)
    P.worn(take("burlap.web", (part > 0) & (head > 0.5) & (high[part] < 1.60) & (size[part] == 192), 90), 0)
    skull = B.a_skull(2, 620, True)
    for i in range(len(skull.data.materials)):
        skull.data.materials[i] = P.M("bone.dry")
    f.place(skull, tuple(home + Vector((0, -0.036, 1.692))), scale=1.08)
    P.sooty(skull, lambda v: 0.45 + 0.6 * noise.noise(v * 22) + 0.5 * max(0.0, (v.z - home.z - 1.70) / 0.05))
    p.add(skull)
    ob = p.turn("flesh.dry", [(0.046, -0.075), (0.040, -0.020), (0.044, 0.040), (0.052, 0.075)], 9, (0, 0.006, 0.0), smooth=60)
    P.warp(ob, lambda v: v + v.normalized() * 0.007 * noise.noise(v * 40))
    return W.finished(p, 0.12, False, 0.3)


def empty_place():
    """The other cabinet: a uniform still sitting there, open from the neck
    down, and nobody in it any more."""
    p = Prop("munitions-place-vide")
    verts, tris, part, head, hand, foot, neck = guard()
    size = np.bincount(part)
    main = part == 0
    slack = lambda v: v + Vector((0.012 * noise.noise(v * 13), 0.012 * noise.noise(v * 13 + Vector((5, 0, 0))) + 0.05 * max(0.0, v.z - 0.45), -0.13 * max(0.0, v.z - 0.45)))
    mouth = neck + Vector((0.010, -0.055, -0.045))
    open_ = lambda c: (Vector(((c.x - mouth.x) * 1.5, c.y - mouth.y, (c.z - mouth.z) * 0.78))).length < 0.128 + 0.05 * noise.noise(c * 17)
    cloth = piece("linen.field", verts, tris[main & (head < 0.5) & (hand < 0.45) & (foot < 0.55)], 2600, 0.0025)
    C.tear(cloth, open_, 3)
    f.decimate(cloth, 860)
    web = piece("burlap.web", verts, tris[~main & (head < 0.5) & (size[part] > 100)], 480)
    C.tear(web, open_, 1, 12)
    for ob in (cloth, web):
        f.shade(ob, 70)
        soaked, rim = P.blot(tuple(mouth), 0.27, 5, 0.8, 8, (1, 1, 1.4)), P.blot(tuple(mouth), 0.145, 5, 0.5, 11, (1, 1, 1.35))
        P.sooty(ob, lambda v: 0.30 + 0.5 * noise.noise(v * 7) + 0.4 * max(0.0, 1 - v.z / 0.3) + 0.8 * soaked(v))
        # What came out of there was not dry.
        P.bloody(ob, lambda v: 0.38 * rim(v))
        p.add(P.warp(ob, slack))
    p.add(P.worn(piece("mud.boot", verts, tris[main & (foot > 0.3)], 200), 0.1))
    # His helmet between his knees, full of rounds.
    rest, *_ = C.pose({}, WHO)
    high = np.array([rest[tris[part == k]].reshape(-1, 3)[:, 2].min() for k in range(len(size))])
    bowl = piece("burlap.helmet", rest, tris[(part > 0) & (head > 0.5) & (high[part] > 1.650) & (size[part] > 500)], 300)
    f.place(bowl, (0, 0.018, -1.75))
    f.place(bowl, (0.040, -0.470, 0.092), (171, 8, 24))
    P.sooty(bowl, lambda v: 0.4 + 0.6 * noise.noise(v * 13))
    p.add(bowl)
    p.turn("ceramic.black", [(0.094, 0), (0, 0.004)], 9, (0.040, -0.470, 0.128))
    for i in range(13):
        a, r = i * 2.4, 0.0205 * math.sqrt(i)
        cartridge(p, (0.040 + r * math.cos(a), -0.470 + r * math.sin(a), 0.134 + rnd(0, 0.012)), (rnd(-24, 24), rnd(-20, 20), rnd(0, 360)))
    story(p, ("# # # #", "# # # #"), 0.074, 1.42)
    story(p, ("IL EST", "SORTI"), 0.090, 1.16)
    return W.finished(p, 0.30, True, 0.3)


PROPS = {"armoire-munitions": cabinet, "munitions-gardien": keeper, "munitions-tete": his_head, "munitions-place-vide": empty_place}
