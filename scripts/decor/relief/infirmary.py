# The aid post of both maps: an enamelled cabinet the depot had hung wherever
# people were bled. Behind its broken window a wheel of syringes turns in front
# of an opal pane; one dose at a time comes down into the tray. Under it, what
# was used and who counted, and the accumulators that never ran out.
#
# It hangs on a wall: back on y = 0, front to -y. The wheel, the dose of the
# tray, the pane and the red cross are props of their own, their places are
# repeated in src/content/machines.js.
import math
from mathutils import Vector, noise
import forge as f
import parts as P
import shop as W
import stock as S
from bounty import cross
from parts import Prop, rnd

NEEDS = ("../machines/shop", "bounty")

# Seen from two metres under a lamp beside the eye: the enamel is dark.
P.PALETTE.update({
    # A lamp behind a pane: whatever soils it takes its light, and browns it.
    "opal": ((1.0, 0.95, 0.86), 0.4, 1.0),
    "painted.ward": ((0.122, 0.116, 0.096), 0.66, 1.1),
    "painted.cream": ((0.098, 0.091, 0.071), 0.7, 0.6),
    "painted.navy": ((0.012, 0.016, 0.032), 0.5, 0.6),
    "ceramic.well": ((0.130, 0.124, 0.106), 0.5, 0.8),
    "steel.nickel": ((0.105, 0.102, 0.095), 0.48, 1.0),
    "rubber.garrot": ((0.190, 0.058, 0.034), 0.75, 0.5),
    "rubber.gum": ((0.165, 0.016, 0.011), 0.70, 0.5),
    "paper.ink": ((0.010, 0.009, 0.008), 0.95, 0.4),
    "paper.red": ((0.150, 0.008, 0.006), 0.9, 0.4),
    "paper.sheet": ((0.150, 0.126, 0.078), 0.95, 0.4),
    "linen.gauze": ((0.165, 0.150, 0.118), 0.95, 0.5),
    "ceramic.dried": ((0.060, 0.0060, 0.0040), 0.55, 0.8),
    "glass.vial": ((0.024, 0.021, 0.017), 0.1, 1.0),
})

WIDE, DEEP, LOW, HIGH = 0.72, 0.225, 0.86, 1.955
MIDST = 1.470                   # height of the wheel
RIM = 0.262                     # radius of the window
SHAFT = -DEEP + 0.082           # where its plane is, behind the front
LAMP = 1.856                    # the cross above it
CLIPS = 8


def syringe(p, at, rot=(0, 0, 0), sides=10, full=True, gum=True, marks=True, pushed=0.0, wet=False, near=False):
    """The one of the hand (scripts/armory/blender/weapon_syringe.py), life
    size: the needle to -z, the thumb to +z, the wings along x. `near`: seen
    without a pane before it."""
    with p.move(at, rot):
        p.turn("glass.vial", [(0.0094, -0.080), (0.0094, -0.007)], sides, smooth=80)
        if full:
            p.turn("bulb", [(0.0082, -0.080), (0.0082, -0.033), (0, -0.033)], sides, smooth=80)
        top = -0.032 - pushed
        p.turn("rubber.black", [(0.0084, top), (0.0084, top + 0.0085), (0.0025, top + 0.010)], sides, smooth=30)
        p.rod("steel.nickel", 0.0026, 0.0925, (0, 0, top + 0.004), sides=5 if near else 4, b=0)
        p.turn("steel.nickel", [(0.0100, 0.0635 - pushed), (0.0100, 0.0655 - pushed), (0, 0.0660 - pushed)], sides, smooth=30)
        # Collar with the serum behind it, flange for two fingers, nose.
        p.turn("steel.nickel", [(0.0097, -0.009), (0.0108, 0.000), (0.0108, 0.0056), (0.0040, 0.0086)] if near else [(0.0104, -0.009), (0.0108, 0.0050), (0.0040, 0.0086)], sides, smooth=30)
        n = 14 if near else 8
        wings = [(0.023 * math.cos(math.tau * i / n), 0.0112 * math.sin(math.tau * i / n)) for i in range(n)]
        p.add(f.place(P.plate("steel.nickel", wings, 0.0024, b=0.0007 if near else 0), rot=(90, 0, 0)))
        p.turn("steel.nickel", [(0.0098, -0.0784), (0.0104, -0.0795), (0.0104, -0.0866), (0.0074, -0.0904), (0.0036, -0.0926), (0.0031, -0.0985)] if near else [(0.0103, -0.0784), (0.0104, -0.0866), (0.0040, -0.0924), (0.0031, -0.0985)], sides, smooth=35)
        if near or not gum:
            p.turn("brass.old", [(0.0045, -0.0965), (0.0035, -0.0996), (0.0017, -0.106)], 6 if near else 5, smooth=40)
        if gum:
            p.turn("rubber.gum", [(0.0049, -0.0966), (0.0053, -0.0978), (0.0046, -0.103), (0.0030, -0.112), (0.0026, -0.152), (0.0010, -0.1572)] if near else [(0.0053, -0.0970), (0.0030, -0.112), (0.0026, -0.152), (0.0010, -0.1572)], 7 if near else 5, smooth=50)
        else:
            p.turn("ceramic.dried" if wet else "steel.nickel", [(0.0010, -0.105), (0.0010, -0.147), (0, -0.150)], 4, smooth=60)
        if marks:
            y = -0.0097
            p.add(W.flat("paper.ink", [[(-0.0055, y, z), (-0.0055 + w, y, z), (-0.0055 + w, y, z + 0.0007), (-0.0055, y, z + 0.0007)]
                                       for i in range(9) for z, w in ((-0.0786 + i * 0.0051, 0.0066 if i % 2 == 0 else 0.0040),)]))


def spot(a, r, y=0.0):
    a = math.radians(a)
    return Vector((math.cos(a) * r, y, math.sin(a) * r))


def wheel():
    """Eight doses around a ratchet, their needles outwards: a sun."""
    p = Prop("serum-roue")
    for k in range(CLIPS):
        a = 90 + 360 * k / CLIPS
        q = math.radians(a)
        turn = math.degrees(math.atan2(-math.cos(q), -math.sin(q)))
        syringe(p, spot(a, 0.108), (0, turn, 0), sides=8)
        # The arm behind it and two spring clips, bent by all those hands.
        with p.move((0, 0.0145, 0), (0, -a, 0)):
            p.box("steel.nickel", (0.206, 0.0030, 0.0150), (0.148, 0.004, 0), b=0)
            p.box("steel.nickel", (0.0100, 0.0050, 0.0260), (0.249, 0.004, 0), b=0)
        for r in (0.132, 0.186):
            with p.move(spot(a, r), (0, -a, 0)):
                arc = [math.radians(x) for x in range(-126, 127, 42)]
                p.strap("steel.nickel", [(0, 0.0114 * math.cos(b), 0.0114 * math.sin(b)) for b in arc], 0.010, 0.0013, up=(1, 0, 0))
    # Hoop, ratchet, hub.
    p.tube("steel.nickel", [spot(360 * i / 24, 0.2540, 0.0190) for i in range(24)], 0.0040, 4, closed=True)
    teeth = []
    for i in range(24):
        teeth += [(x, z) for x, _, z in (spot(15 * i, 0.0400), spot(15 * i + 3, 0.0470))]
    p.plate("steel.dull", teeth, 0.0050, (0, 0.0060, 0), b=0)
    p.turn("steel.nickel", [(0.0400, 0.0), (0.0400, 0.0060), (0.0345, 0.0100), (0.0200, 0.0125), (0.0185, 0.0200), (0.0110, 0.0215), (0, 0.0215)], 14, (0, 0.0, 0), (90, 0, 0), 35)
    p.screws("steel.dull", [spot(45 + 90 * i, 0.0285, -0.0110) for i in range(4)], r=0.0036)
    p.text("paper.ink", "N 13", 0.0095, (0, -0.0220, 0), res=1)
    return W.finished(p, 0.05, False, 0.5)


def dose():
    """The one that waits in the tray, lying on its side."""
    p = Prop("serum-dose")
    syringe(p, (0.045, 0, 0), (0, 90, 0), sides=12, near=True)
    return W.finished(p, 0.03, False, 0.5)


def glow():
    """Opal pane behind the wheel. Years of splashes keep it from being a clean
    disc, a flat black hub keeps the light off the axle."""
    p = Prop("serum-fond")
    r = RIM + 0.004
    n = 12
    pane = p.turn("opal", [(r * (1 - i / n), 0) for i in range(n + 1)], 36, rot=(90, 0, 0))
    runs = [(rnd(-0.19, 0.19), rnd(-0.02, 0.16), rnd(0.08, 0.20), rnd(0.005, 0.011)) for _ in range(7)]

    def soil(v):
        q = v.length / r
        broad = 0.5 + 0.5 * noise.fractal(v * 9 + Vector((3, 0, 7)), 1, 2, 4)
        fine = 0.5 + 0.5 * noise.fractal(v * 34 + Vector((0, 9, 1)), 1, 2, 3)
        # The filament stands behind the middle; dust lies at the bottom.
        value = 0.10 + 0.50 * q ** 2.4 + 0.55 * max(0.0, broad - 0.52) + 0.40 * max(0.0, fine - 0.66)
        value += 0.75 * max(0.0, -v.z / r - 0.55 + 0.35 * (broad - 0.5)) * 1.6
        # Serum that ran down it, and dried.
        for x, z, long, wide in runs:
            if z - long < v.z < z:
                value += 0.42 * max(0.0, 1 - abs(v.x - x - 0.006 * noise.noise(Vector((x * 90, 0, v.z * 25)))) / wide) * (0.4 + 0.6 * (z - v.z) / long)
        return value
    P.sooty(pane, soil)
    return W.finished(p, 0.02, False, 0)


def red_cross():
    p = Prop("serum-croix")
    p.plate("bulb", cross(0.0165, 0.0480), 0.0030, b=0)
    return W.finished(p, 0.02, False, 0)


def enamel(slot, x, z, w, h, r, y0, y1, n=4):
    """Pressed box without its front: rounded rectangles carried along y."""
    rings = [[(x + a, y, z + b) for a, b in P.rrect(w - 2 * q, h - 2 * q, max(0.004, r - q), n)]
             for y, q in ((y0, 0.0100), (y0 + 0.0030, 0.0032), (y0 + 0.0095, 0.0), ((y0 + y1) / 2, 0.0), (y1, 0.0))]
    return P.outward(P.loft(slot, rings, False, False, 42), lambda c: Vector((c.x - x, 0, c.z - z)))


def dropped(p, top, bottom, spin=0.0, **how):
    """A syringe thrown in, its thumb rest at `top`, its needle toward `bottom`."""
    top, bottom = Vector(top), Vector(bottom)
    axis = (top - bottom).normalized()
    turn = axis.to_track_quat("Z", "Y").to_euler()
    syringe(p, tuple(top - axis * how.pop("length", 0.0200)), tuple(math.degrees(a) for a in turn), **how)


def bin_(p, x, y, z):
    """Hospital bin hooked under the cabinet, brimming."""
    w, d, h = 0.395, 0.168, 0.185
    with p.move((x, y, z)):
        rings = [[(a, b, up) for a, b in P.rrect(w - 2 * q, d - 2 * q, 0.030, 3)] for up, q in ((0, 0.026), (0.004, 0.020), (h * 0.5, 0.009), (h, 0.0))]
        shell = P.outward(P.loft("painted.cream", rings, True, False, 45), lambda c: Vector((c.x, c.y, 0 if c.z > 0.01 else -1)))
        f.dense(shell, 0.05)
        P.dent(shell, (0.10, -d / 2, h * 0.45), 0.06, (0, 0.010, 0))
        P.bloody(shell, lambda v: 0.8 * max(P.blot((0.075, -d / 2, h * 0.96), 0.042, 5, 0.8, 30, (1, 1, 2.6))(v), P.blot((-0.13, -d / 2, h), 0.030, 9, 0.8, 34, (1, 1, 2.2))(v)))
        p.add(P.sooty(shell, lambda v: 0.30 + 0.45 * noise.noise(v * 11) + 0.5 * max(0.0, 1 - v.z / 0.05)))
        inner = [[(a, b, up) for a, b in P.rrect(w - 2 * q, d - 2 * q, 0.028, 3)] for up, q in ((h * 0.62, 0.010), (h, 0.003))]
        p.add(P.outward(P.loft("painted.cream", inner, False, False, 45), lambda c: Vector((-c.x, -c.y, 0))))
        p.tube("painted.navy", [(a, b, h) for a, b in P.rrect(w, d, 0.030, 3)], 0.0042, 5, closed=True)
        # Cotton that drank, between what was used.
        p.add(S.mound("ceramic.dried", w * 0.41, d * 0.36, 0.020, 4, 4, 14, 0.5, 1.2, (0, 0, h * 0.70)))
        for i, (a, b, r) in enumerate(((-0.12, 0.02, 0.030), (0.03, -0.03, 0.034), (0.14, 0.02, 0.028), (-0.05, 0.035, 0.026))):
            wad = S.crumple("linen.gauze", r, (a, b, h * 0.76), i + 3, 70)
            p.add(P.bloody(wad, P.blot((a + 0.008, b - 0.012, h * 0.76 + r * 0.6), r * 1.1, i, 0.7, 26)))
        # Emptied to the last drop, needles down, needles up.
        used = dict(sides=6, full=False, gum=False, marks=False, pushed=0.046, wet=True)
        for top, low in (((-0.170, -0.020, h + 0.032), (-0.075, 0.030, h * 0.55)), ((-0.060, 0.050, h + 0.044), (-0.120, -0.030, h * 0.5)),
                         ((0.020, -0.045, h + 0.030), (0.085, 0.045, h * 0.5)), ((0.165, 0.035, h + 0.036), (0.070, -0.010, h * 0.55)),
                         ((0.118, -0.050, h + 0.022), (0.030, 0.020, h * 0.62))):
            dropped(p, top, low, length=0.0200, **used)
        for needle, low in (((-0.020, 0.035, h + 0.062), (-0.055, -0.010, h * 0.4)), ((0.142, -0.030, h + 0.070), (0.110, 0.030, h * 0.4))):
            axis = (Vector(needle) - Vector(low)).normalized()
            turn = (-axis).to_track_quat("Z", "Y").to_euler()
            syringe(p, tuple(Vector(needle) - axis * 0.150), tuple(math.degrees(a) for a in turn), **used)
        for s in (-1, 1):
            p.tube("steel.dull", [(s * 0.13, d / 2 + 0.002, h * 0.55), (s * 0.13, d / 2 + 0.010, h + 0.012), (s * 0.13, d / 2 + 0.030, h + 0.012), (s * 0.13, d / 2 + 0.034, h - 0.02)], 0.0040, 5)


def accumulators(p, x, y):
    """Two cells in a deal box: no current needed, none ever came."""
    w, d, h = 0.340, 0.180, 0.170
    with p.move((x, y, 0), (0, 0, 4)):
        for sx, sy, a, b in ((0, -1, w, 0.018), (0, 1, w, 0.018), (-1, 0, 0.018, d - 0.036), (1, 0, 0.018, d - 0.036)):
            for k in range(2):
                board = p.box("oldwood.tie", (a, b, h / 2 - 0.003), (sx * (w / 2 - 0.009), sy * (d / 2 - 0.009), h * (0.25 + 0.5 * k)), (0, rnd(-0.6, 0.6), 0), b=0.003 if sy < 0 else 0, segments=1)
                P.sooty(board, lambda v: 0.6 * max(0.0, 1 - v.z / 0.08))
        for s in (-1, 1):
            p.box("rubber.black", (0.138, 0.128, 0.200), (s * 0.077, 0, 0.112), b=0.006, segments=1)
            for i in range(3):
                p.turn("rubber.black", [(0.012, 0), (0.012, 0.009), (0, 0.011)], 6, (s * 0.077 + (i - 1) * 0.040, 0.030, 0.212), smooth=35)
            for k in (-1, 1):
                p.turn("steel.lead", [(0.0095, 0), (0.0085, 0.018), (0, 0.020)], 7, (s * 0.077 + k * 0.045, -0.036, 0.211), smooth=35)
        # Acid came out and dried on the lead.
        p.add(P.warp(P.ball("plaster.cast", 0.013, (0.122, -0.036, 0.222), 8, 0.6), lambda v: v + Vector([0.005 * noise.noise(v * 90 + Vector((i, 0, 0))) for i in range(3)])))
        p.box("steel.lead", (0.082, 0.014, 0.005), (0, -0.036, 0.231), b=0.0012, segments=1)
        p.strap("leather.belt", [(-w / 2 - 0.004, 0.02, 0.10), (-w / 2 - 0.004, 0.02, 0.185), (-0.14, 0.02, 0.232), (0.14, 0.02, 0.232), (w / 2 + 0.004, 0.02, 0.185), (w / 2 + 0.004, 0.02, 0.10)], 0.026, 0.004, up=(0, 0, 1))
    for s, ink in ((-1, "rubber.black"), (1, "rubber.garrot")):
        p.tube(ink, P.spline([(x + s * 0.122, y - 0.036, 0.232), (x + s * 0.130, y - 0.030, 0.300), (x + s * 0.215, y + 0.040, 0.420), (x + s * 0.245, y + 0.062, 0.640), (x + s * 0.235, y + 0.058, 0.800), (x + s * 0.200, y + 0.040, LOW + 0.004)], 3), 0.0052, 5)
        p.turn("brass.old", [(0.0100, 0), (0.0100, 0.010), (0.0060, 0.014)], 7, (x + s * 0.200, y + 0.040, LOW), (180, 0, 0), 35)


def notice(p, at, turn=0):
    """How it is done, for those who had never held one."""
    with p.move(at, (0, turn, 0)):
        w, h = 0.150, 0.205
        sheet = p.plate("paper.sheet", [(-w / 2, -h / 2 + 0.012), (-w / 2 + 0.010, -h / 2), (w / 2, -h / 2), (w / 2, h / 2 - 0.020), (w / 2 - 0.016, h / 2), (-w / 2, h / 2)], 0.0010, b=0)
        P.bloody(sheet, lambda v: 0.7 * P.blot((0.052, 0, -0.078), 0.026, 2, 0.8, 34)(v))
        y = -0.0011
        p.text("paper.red", "MODE D'EMPLOI", 0.0155, (0, y, 0.082), res=0)
        for i, words in enumerate(("OTER LA GAINE", "CHASSER L'AIR", "PIQUER", "POUSSER A FOND")):
            z = 0.052 - i * 0.030
            p.text("paper.ink", str(i + 1), 0.0185, (-0.060, y, z), res=0)
            p.text("paper.ink", words, 0.0105, (0.010, y, z), res=0)
        p.add(W.flat("paper.ink", [[(-0.060, y, -0.076), (0.050, y, -0.076), (0.050, y, -0.0772), (-0.060, y, -0.0772)], [(-0.060, y, -0.086), (0.028, y, -0.086), (0.028, y, -0.0872), (-0.060, y, -0.0872)]]))
        p.screws("brass.old", [(-w / 2 + 0.012, y, h / 2 - 0.012), (w / 2 - 0.024, y, h / 2 - 0.012), (-w / 2 + 0.022, y, -h / 2 + 0.012)], r=0.0036)


def cabinet():
    p = Prop("poste-serum", "wall")
    mid, tall = (LOW + HIGH) / 2, HIGH - LOW
    slot = "painted.ward"

    # The carcass, pressed in one piece, then hung crooked and knocked about.
    body = enamel(slot, 0, mid, WIDE, tall, 0.036, -DEEP, 0)
    f.dense(body, 0.18)
    P.dent(body, (WIDE / 2, -0.13, 1.14), 0.11, (-0.014, 0, 0))
    P.dent(body, (-WIDE / 2, -0.10, 1.72), 0.09, (0.010, 0, 0))
    p.add(W.grimy(body, LOW, HIGH, 0.9, 0.45, 2))
    front = P.plate(slot, P.rrect(WIDE - 0.020, tall - 0.020, 0.027, 4), 0.0030, (0, -DEEP + 0.0015, mid), b=0, holes=[P.disc(RIM + 0.002, 36, (0, MIDST - mid))])
    f.dense(front, 0.11)
    W.buckled(front, 0.0022, 3.1, 7)
    P.dent(front, (-0.26, -DEEP, 1.02), 0.07, (0, 0.008, 0))
    P.bloody(front, lambda v: 0.6 * max(P.blot((0.235, -DEEP, 1.180), 0.045, 3, 0.9, 30, (1, 1, 1.6))(v), P.blot((-0.12, -DEEP, 1.005), 0.030, 6, 0.9, 34, (1, 1, 2.2))(v)))
    p.add(W.grimy(front, LOW, HIGH, 0.75, 0.35, 5))
    back = p.add(f.place(W.skin("iron.soot", -WIDE / 2 + 0.03, WIDE / 2 - 0.03, -0.2, 0, cell=0.4), (0, 0, LOW), (90, 0, 0)))

    # The well of the wheel and what is left of its window.
    well = P.turn("ceramic.well", [(RIM + 0.004, 0), (RIM + 0.004, 0.148)], 28, (0, -DEEP, MIDST), (-90, 0, 0), 80)
    p.add(P.sooty(P.outward(well, lambda c: Vector((-c.x, 0, MIDST - c.z))), lambda v: 0.35 + 0.5 * noise.noise(v * 9) + (0.35 if v.z < MIDST - 0.15 else 0)))
    p.turn("steel.nickel", [(RIM - 0.006, -0.010), (RIM - 0.006, 0.0085), (RIM + 0.001, 0.0145), (RIM + 0.020, 0.0145), (RIM + 0.030, 0.0080), (RIM + 0.032, -0.001)], 32, (0, -DEEP, MIDST), (90, 0, 0), 40)
    p.screws("steel.dull", [spot(15 + 30 * i, RIM + 0.0115, 0) + Vector((0, -DEEP - 0.0145, MIDST)) for i in range(12) if i != 7], r=0.0050)
    shards = []
    for k in range(17):
        a = 360 * k / 17 + rnd(-6, 6)
        if 250 < a < 290:
            continue
        wide, long = rnd(7, 14), rnd(0.022, 0.085)
        tip = spot(a + rnd(-7, 7), RIM - long)
        shards.append([tuple(q + Vector((0, -DEEP + 0.004, MIDST))) for q in (spot(a - wide, RIM - 0.004), spot(a + wide, RIM - 0.004), tip)])
    p.add(W.flat("glass.filth", shards))

    # The hood over the clip that gives, and the chute under it.
    path = [(0, -DEEP - 0.0060, MIDST - 0.058), (0, -DEEP - 0.0120, MIDST - 0.075), (0, -DEEP - 0.0135, MIDST - RIM * 0.6), (0, -DEEP - 0.0135, MIDST - RIM - 0.028), (0, -DEEP - 0.0060, MIDST - RIM - 0.050)]
    p.sweep("steel.nickel", path, [(-0.010, -0.037), (0.0, -0.033), (0.0075, -0.018), (0.0100, 0.0), (0.0075, 0.018), (0.0, 0.033), (-0.010, 0.037)], up=(0, -1, 0), smooth=60)
    y = -DEEP - 0.0265
    p.add(W.flat("paper.red", [[(-0.0125, y, MIDST - 0.185), (0.0125, y, MIDST - 0.185), (0, y, MIDST - 0.212)], [(-0.0045, y, MIDST - 0.150), (0.0045, y, MIDST - 0.150), (0.0045, y, MIDST - 0.186), (-0.0045, y, MIDST - 0.186)]]))
    p.text("paper.ink", "1 DOSE", 0.0125, (0, y, MIDST - 0.130), res=1)
    p.screws("steel.dull", [(s * 0.0285, -DEEP - 0.0145, MIDST - z) for s in (-1, 1) for z in (0.095, 0.275)], r=0.0036)
    p.add(W.flat("ceramic.black", [[(-0.150, -DEEP - 0.0035, 1.100), (0.150, -DEEP - 0.0035, 1.100), (0.150, -DEEP - 0.0035, 1.150), (-0.150, -DEEP - 0.0035, 1.150)]]))
    p.plate("steel.nickel", P.rrect(0.330, 0.074, 0.010, 2), 0.0060, (0, -DEEP - 0.0025, 1.127), b=0.0016, holes=[P.rrect(0.300, 0.048, 0.006, 2)])
    W.tray(p, 0.0, -DEEP - 0.001, 1.034, 0.360, 0.128, 0.060, slot="metal.lead", lip="steel.nickel")
    wad = S.crumple("linen.gauze", 0.024, (-0.135, -DEEP - 0.062, 1.066), 8, 80)
    p.add(P.bloody(wad, P.blot((-0.130, -DEEP - 0.075, 1.080), 0.030, 1, 0.7, 24)))

    # The lamp of the post.
    p.turn("steel.nickel", [(0.0700, -0.004), (0.0700, 0.0060), (0.0745, 0.0100), (0.0835, 0.0100), (0.0880, 0.0055), (0.0890, -0.001)], 22, (0, -DEEP, LAMP), (90, 0, 0), 40)
    p.turn("bulb", [(0.0705, 0.0030), (0, 0.0045)], 24, (0, -DEEP, LAMP), (90, 0, 0), 80)
    p.screws("steel.dull", [spot(45 + 90 * i, 0.0790) + Vector((0, -DEEP - 0.0100, LAMP)) for i in range(4)], r=0.0036)

    # What it is, and whose.
    p.add(P.worn(P.text("paper.red", "SERUM HUMAIN", 0.0470, (0, -DEEP - 0.0016, 0.955), res=1), 0))
    p.add(P.worn(P.text("paper.ink", "DONNEUR UNIQUE  N 13", 0.0215, (0, -DEEP - 0.0016, 0.910), res=1), 0))
    notice(p, (-0.255, -DEEP - 0.0015, 1.822), -2.5)
    # A meter nobody read, a bell pull that calls nobody.
    W.meter(p, (0.262, -DEEP - 0.001, 1.822), r=0.047, slot="steel.nickel", sides=16, ticks=9)
    p.plate("paper.print", [(-0.0016, -0.010), (0.0016, -0.010), (0.0004, 0.034), (-0.0004, 0.034)], 0.0012, (0.262, -DEEP - 0.0185, 1.822), (0, 38, 0), b=0)
    # Somebody counted the doses.
    p.add(W.scrawl("iron.soot", ["## #", "# '''"], 0.036, (0.205, -DEEP - 0.0016, 1.150), stroke=0.09, seed=5))

    # Tourniquet of red rubber on its hook, a roll of gauze on its spindle.
    x = WIDE / 2
    p.tube("steel.dull", [(x - 0.002, -0.120, 1.600), (x + 0.034, -0.120, 1.596), (x + 0.040, -0.120, 1.612)], 0.0040, 5)
    loop = [(x + 0.026, -0.118, 1.604), (x + 0.030, -0.092, 1.560), (x + 0.020, -0.080, 1.400), (x + 0.016, -0.086, 1.220), (x + 0.018, -0.110, 1.165), (x + 0.022, -0.136, 1.215), (x + 0.024, -0.148, 1.400), (x + 0.032, -0.140, 1.565), (x + 0.028, -0.120, 1.606),
            (x + 0.036, -0.104, 1.560), (x + 0.040, -0.100, 1.420), (x + 0.032, -0.106, 1.300), (x + 0.038, -0.112, 1.262)]
    p.tube("rubber.garrot", P.spline([Vector(q) for q in loop], 2), 0.0060, 6)
    with p.move((-x - 0.072, -0.118, 1.500)):
        p.rod("steel.dull", 0.0042, 0.150, (0.075, 0, 0), (0, -90, 0), 6, b=0)
        p.turn("steel.dull", [(0.020, 0), (0.020, 0.004), (0.009, 0.007), (0.0042, 0.018)], 9, (0.072, 0, 0), (0, -90, 0), 35)
        p.turn("steel.dull", [(0.013, 0), (0.013, 0.003), (0, 0.004)], 9, (-0.071, 0, 0), (0, -90, 0), 35)
        p.turn("linen.gauze", [(0.010, -0.056), (0.040, -0.056), (0.0425, -0.052), (0.0425, 0.052), (0.040, 0.056), (0.010, 0.056)], 14, rot=(0, 90, 0), smooth=35)
        # Its end hangs in front, wiped on by many hands.
        fall = [(0, -0.020, 0.0385), (0, -0.0425, 0.010), (0.001, -0.0455, -0.060), (-0.002, -0.0410, -0.150), (0.003, -0.0470, -0.250), (-0.001, -0.0400, -0.345), (0.004, -0.0450, -0.430)]
        tail = p.strap("linen.gauze", P.spline([Vector(q) for q in fall], 3), 0.102, 0.0014, up=(0, -1, 0))
        P.warp(tail, lambda v: v + Vector((0, 0.007 * noise.noise(Vector((v.x * 26, 3, v.z * 8))), 0.018 * noise.noise(Vector((v.x * 60, 2, 0))) if v.z < -0.41 else 0)))
        P.bloody(tail, lambda v: 0.75 * max(P.blot((0.016, -0.045, -0.335), 0.034, 7, 0.85, 40, (1, 1, 1.5))(v), P.blot((-0.028, -0.045, -0.225), 0.018, 3, 0.9, 50)(v)))

    bin_(p, -0.010, -0.128, 0.500)
    accumulators(p, 0.020, -0.120)
    # Conduit that goes into the wall, brackets, those of the sign above.
    p.tube("steel.lead", [(-0.300, -0.052, HIGH - 0.004), (-0.300, -0.052, 2.245), (-0.300, 0.020, 2.245)], 0.0110, 7, bend=0.04, steps=4)
    p.turn("iron.cast", [(0.020, 0), (0.020, 0.012), (0.013, 0.018), (0.013, 0.034)], 8, (-0.300, -0.052, HIGH - 0.002), smooth=35)
    p.turn("iron.cast", [(0.026, 0), (0.024, 0.006), (0.012, 0.009)], 8, (-0.300, 0, 2.245), (90, 0, 0), 35)
    for s in (-1, 1):
        p.box("iron.cast", (0.022, 0.006, 0.112), (s * 0.200, -DEEP + 0.030, HIGH + 0.046), b=0.0015, segments=1)
        p.box("iron.cast", (0.030, 0.050, 0.110), (s * 0.290, -0.028, LOW - 0.050), b=0.003, segments=1)
    W.litter(p, [(0.12, -0.10, HIGH + 0.001, 0.085)], 6)
    return W.finished(p, 0.30, True, 0.45)


PROPS = {"poste-serum": cabinet, "serum-roue": wheel, "serum-dose": dose, "serum-fond": glow, "serum-croix": red_cross}
