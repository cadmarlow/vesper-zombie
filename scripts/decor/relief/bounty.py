# What the dead let go of: a first-aid case, a can of rounds, two ampoules in
# their cradle, a skull with a crown of nails. They hang in the air and turn,
# held up by their own light (the slot "bulb"), and are recognised from across
# a nave by somebody who is running: each carries its sign on both faces, cut
# out of the metal or set in glass. The origin is the middle of the object.
import math, random
import bmesh
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
import bones as B
import forge as f
import parts as P
import shop as W
from parts import Prop, rnd

NEEDS = ("../machines/shop",)
TAU = math.tau

P.PALETTE.update({
    "painted.enamel": ((0.118, 0.106, 0.079), 0.5, 0.45),
    "painted.can": ((0.052, 0.057, 0.025), 0.75, 0.5),
    "steel.edge": ((0.110, 0.108, 0.103), 0.55, 1.0),
    "iron.lead": ((0.020, 0.018, 0.017), 0.9, 0.5),
    "leather.belt": ((0.070, 0.036, 0.021), 0.8, 0.5),
    "brass.case": ((0.195, 0.128, 0.056), 0.50, 0.4),
    "brass.tip": ((0.170, 0.072, 0.041), 0.50, 0.4),
    "brass.lab": ((0.145, 0.098, 0.047), 0.55, 0.4),
    "brass.base": ((0.046, 0.033, 0.019), 0.75, 0.4),
    "steel.link": ((0.050, 0.048, 0.046), 0.65, 1.0),
    "paper.print": ((0.012, 0.010, 0.009), 0.95, 0.4),
    "paper.stencil": ((0.205, 0.186, 0.130), 0.95, 0.4),
    "bone.crowned": ((0.145, 0.106, 0.064), 0.85, 0.3),
    "iron.nail": ((0.021, 0.015, 0.012), 0.85, 0.5),
    "glass.vial": ((0.020, 0.018, 0.015), 0.1, 1.0),
})


def tree_of(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    tree = BVHTree.FromBMesh(bm)
    bm.free()
    return tree


def both(p, draw):
    """The same thing on the front and on the back."""
    draw()
    with p.move((0, 0, 0), (0, 0, 180)):
        draw()


def outward(ob):
    return P.outward(ob, lambda c: Vector(c))


def pressed(slot, w, h, r, stations, n=5):
    """Pressed steel around the origin: a rounded rectangle (x, z) carried along
    y through `stations`, (y, how much smaller it is there)."""
    rings = [[(x, y, z) for x, z in P.rrect(w - 2 * q, h - 2 * q, min(max(0.004, r - q * 0.6), min(w, h) * 0.49 - q), n)] for y, q in stations]
    return outward(P.loft(slot, rings, True, True, 42))


# ------------------------------------------------------------------ first aid
def cross(a, b):
    return [(-a, -b), (a, -b), (a, -a), (b, -a), (b, a), (a, a), (a, b), (-a, b), (-a, a), (-b, a), (-b, -a), (-a, -a)]


def medkit():
    """Enamelled case of a field medic, its cross in red glass lit from
    inside."""
    p = Prop("drop-health")
    w, h, d = 0.420, 0.312, 0.156
    y = d / 2
    body = pressed("painted.enamel", w, h, 0.030, [
        (-y, 0.016), (-y + 0.003, 0.007), (-y + 0.011, 0.001), (-y + 0.020, 0.0), (-0.006, 0.0), (-0.0045, -0.0045),
        (0.0045, -0.0045), (0.006, 0.0), (y - 0.020, 0.0), (y - 0.011, 0.001), (y - 0.003, 0.007), (y, 0.016)])
    f.dense(body, 0.05)
    for at, reach, push in (((0.205, -0.03, 0.10), 0.07, (-0.012, 0, -0.004)), ((-0.15, -y, -0.13), 0.06, (0, 0.010, 0)),
                            ((0.13, y, 0.12), 0.07, (0, -0.011, 0)), ((-0.20, 0.03, -0.12), 0.06, (0.010, 0, 0.006))):
        P.dent(body, at, reach, push)
    P.sooty(body, lambda v: 0.55 * max(0.0, noise.noise(v * 9 + Vector((3, 1, 0)))) + 0.55 * max(0.0, 1 - (v.z + h / 2) / 0.05) + 0.3 * noise.noise(v * 30))
    P.bloody(body, lambda v: max(P.blot((0.150, -y, -0.090), 0.062, 4, 0.5, 13)(v), P.blot((-0.165, y, 0.03), 0.055, 8, 0.5, 15)(v)))
    p.add(body)

    a, b = 0.036, 0.107

    def face():
        # A frame of pressed steel, the lead behind the glass, the glass.
        p.plate("steel.edge", cross(a + 0.0115, b + 0.0115), 0.0130, (0, -y - 0.0045, 0), b=0.0022, holes=[cross(a, b)])
        p.add(W.flat("iron.lead", [[(x, -y - 0.0012, z) for x, z in q] for q in (
            [(-a, -b), (a, -b), (a, b), (-a, b)], [(-b, -a), (-a, -a), (-a, a), (-b, a)], [(a, -a), (b, -a), (b, a), (a, a)])]))
        cells = [(0, 0, 2 * a, 2 * a)]
        arm = (b - a) / 2
        for k in (0, 1):
            q = a + arm * (k + 0.5)
            cells += [(q, 0, arm, 2 * a), (-q, 0, arm, 2 * a), (0, q, 2 * a, arm), (0, -q, 2 * a, arm)]
        for x, z, sx, sz in cells:
            m = 0.0022
            p.box("bulb", (sx - m, 0.0050, sz - m), (x, -y - 0.0036, z), b=0.0014, segments=1)
        # Thick clear glass over it: what the lamp of the runner sees shine.
        pane = p.plate("glass.vial", cross(a - 0.0008, b - 0.0008), 0.0030, (0, -y - 0.0086, 0), b=0.0009)
        P.worn(pane, 0.0)
        p.screws("steel.edge", [(sx * (b + 0.0045), -y - 0.011, sz * (a - 0.006)) for sx in (-1, 1) for sz in (-1, 1)], r=0.0036)
        p.add(P.worn(P.text("paper.print", "PREMIERS SECOURS", 0.0215, (0.0, -y - 0.0008, -0.1375), res=1), 0.0))
        # Straps, their buckles, the ends that hang.
        for s in (-1, 1):
            x = s * 0.1500
            p.strap("leather.belt", [(x, -y + 0.004, h / 2 + 0.0035), (x, -y - 0.0030, h / 2 - 0.010), (x + rnd(-0.001, 0.001), -y - 0.0034, 0.02), (x, -y - 0.0030, -h / 2 + 0.010), (x, -y + 0.004, -h / 2 - 0.0035)], 0.030, 0.0042, up=(0, -1, 0))
            p.buckle((x, -y - 0.0085, 0.060), (90, 0, 0), 0.042, 0.034, "steel.edge")
            p.strap("leather.belt", [(x, -y - 0.0085, 0.058), (x + 0.001, -y - 0.0105, 0.030), (x + 0.003, -y - 0.0095, 0.000), (x + 0.005, -y - 0.0180, -0.030)], 0.026, 0.0036, up=(0, -1, 0), smooth=3)
    both(p, face)
    for s in (-1, 1):
        for z in (-1, 1):
            x = s * 0.1500
            p.strap("leather.belt", [(x, -y + 0.004, z * (h / 2 + 0.0035)), (x, 0, z * (h / 2 + 0.0075)), (x, y - 0.004, z * (h / 2 + 0.0035))], 0.030, 0.0042, up=(0, 0, z))
    # Corners, taken by the falls before this one.
    for sx in (-1, 1):
        for sz in (-1, 1):
            for sy in (-1, 1):
                cap = pressed("steel.edge", 0.052, 0.052, 0.022, [(-0.0265, 0.010), (-0.0250, 0.0045), (-0.0215, 0.0012), (-0.0150, 0.0), (0.016, 0.0)], 4)
                with p.move((sx * (w / 2 - 0.0235), sy * (y - 0.0215), sz * (h / 2 - 0.0235)), (0, 0, 0 if sy < 0 else 180)):
                    p.add(cap)
    # Handle of leather over a steel bail, hinges, two spring latches.
    z = h / 2
    p.tube("steel.edge", [(-0.062, 0, z + 0.004), (-0.060, 0, z + 0.040), (0.060, 0, z + 0.040), (0.062, 0, z + 0.004)], 0.0046, 6, bend=0.016, steps=3)
    p.turn("leather.belt", [(0.0080, -0.040), (0.0118, -0.034), (0.0128, 0.0), (0.0118, 0.034), (0.0080, 0.040)], 10, (0, 0, z + 0.040), (0, 90, 0), 70)
    for s in (-1, 1):
        p.box("steel.edge", (0.026, 0.034, 0.008), (s * 0.061, 0, z + 0.004), b=0.0025)
        p.box("steel.edge", (0.030, 0.046, 0.0070), (s * 0.102, 0, z + 0.003), b=0.0020)
        p.box("steel.edge", (0.020, 0.020, 0.0100), (s * 0.102, -0.010, z + 0.008), (14, 0, 0), b=0.0025)
        p.rod("steel.edge", 0.0056, 0.070, (s * 0.110 - 0.035, 0, -z - 0.0035), (0, 90, 0), 8)
    # The light also escapes by the seam, on both sides.
    for s in (-1, 1):
        p.box("bulb", (0.0022, 0.0052, 0.150), (s * (w / 2 + 0.0043), 0, 0), b=0.0008, segments=1)
        for z0 in (-0.050, 0.0, 0.050):
            p.box("steel.edge", (0.0062, 0.018, 0.0110), (s * (w / 2 + 0.0044), 0, z0), b=0.0016, segments=1)
    return W.finished(p, 0.10, False, 0.55)


# ----------------------------------------------------------------- ammunition
def bullet(half, foot, shoulder, tip, n=5):
    """Outline (x, z) of a round standing up: flat foot, pointed head."""
    ogive = [(half * math.cos(math.radians(90 * k / n)) ** 0.8, shoulder + (tip - shoulder) * math.sin(math.radians(90 * k / n))) for k in range(1, n)]
    side = [(half, foot), (half, shoulder)] + ogive
    return side + [(0, tip)] + [(-x, z) for x, z in reversed(side)]


def cartridge(p, at, rot=(0, 0, 0), k=1.0, sides=12):
    """Round of heavy machine gun standing on its base."""
    with p.move(at, rot, k):
        p.turn("brass.case", [(0, 0), (0.0142, 0), (0.0150, 0.0014), (0.0150, 0.0050), (0.0122, 0.0066), (0.0122, 0.0098), (0.0148, 0.0120), (0.0144, 0.0780), (0.0100, 0.0905), (0.0098, 0.1040), (0.0088, 0.1042)], sides, smooth=34)
        p.turn("brass.tip", [(0.0092, 0.1010), (0.0092, 0.1100), (0.0082, 0.1240), (0.0058, 0.1390), (0.0022, 0.1500), (0, 0.1510)], sides, smooth=80)


def can():
    """Steel can that keeps on giving: rounds standing in its light, three more
    cut out of its sides."""
    p = Prop("drop-ammo")
    w, d, h, coat = 0.396, 0.176, 0.236, "painted.can"
    low, y = -0.176, d / 2
    top = low + h
    slots = [bullet(0.0235, low + 0.036, low + 0.122, low + 0.182) for _ in range(3)]
    where = (-0.108, 0.0, 0.108)
    moved = lambda shape, x, grow=0.0: [(x + q * (1 + grow / 0.0235), z + (grow if z > low + 0.1 else -grow)) for q, z in shape]

    def side():
        sheet = p.plate(coat, P.rrect(w, h, 0.012, 2, (0, low + h / 2)), 0.0050, (0, -y, 0), b=0.0010, holes=[moved(s, x) for s, x in zip(slots, where)])
        P.sooty(sheet, lambda v: 0.5 * max(0.0, noise.noise(v * 10 + Vector((0, 5, 2)))) + 0.6 * max(0.0, 1 - (v.z - low) / 0.05))
        for s, x in zip(slots, where):
            # A folded edge around each opening, the light behind it.
            p.plate("steel.edge", moved(s, x, 0.0042), 0.0070, (0, -y - 0.0012, 0), b=0.0012, holes=[moved(s, x)])
            p.add(W.flat("bulb", [[(q, -y + 0.0085, z) for q, z in moved(s, x, 0.0030)]]))
            # Base of the cartridge, and the line of its bullet.
            for z, thick in ((low + 0.0495, 0.0042), (low + 0.1205, 0.0034)):
                p.box("iron.lead", (0.050, 0.0030, thick), (x, -y + 0.0040, z), b=0.0006, segments=1)
        # Ribs pressed into the sheet.
        for x in (-0.054, 0.054, -0.168, 0.168):
            p.box(coat, (0.0090, 0.0060, 0.150), (x, -y - 0.0030, low + 0.108), b=0.0028)
        p.add(P.worn(P.text("paper.stencil", "MUNITIONS", 0.0340, (0.0, -y - 0.0031, top - 0.0240), res=1), 0.0))
        # Rolled rim.
        p.tube(coat, [(-w / 2, -y - 0.001, top), (w / 2, -y - 0.001, top)], 0.0062, 8)
    both(p, side)
    for s in (-1, 1):
        end = p.box(coat, (0.0050, d, h), (s * w / 2, 0, low + h / 2), b=0.0012, cell=0.06)
        P.dent(end, (s * w / 2, -0.03 * s, -0.09), 0.09, (-0.010 * s, 0, 0))
        P.sooty(end, lambda v: 0.4 * max(0.0, noise.noise(v * 12)) + 0.5 * max(0.0, 1 - (v.z - low) / 0.05))
        p.tube(coat, [(s * w / 2, -y, top), (s * w / 2, y, top)], 0.0062, 8)
        # Bail and its plate.
        p.box("steel.link", (0.0060, 0.090, 0.030), (s * (w / 2 + 0.0050), 0, 0.012), b=0.0018)
        x = s * (w / 2 + 0.0130)
        p.tube("steel.link", [(x, -0.036, 0.012), (x + s * 0.016, -0.038, -0.030), (x + s * 0.016, 0.038, -0.030), (x, 0.036, 0.012)], 0.0044, 6, bend=0.012, steps=2)
        for q in (-0.036, 0.036):
            p.ball("steel.link", 0.0078, (s * (w / 2 + 0.0110), q, 0.012), 7)
        # What runs over the side: five rounds in their links.
        pts = P.spline([(s * 0.176, 0, top + 0.006), (s * 0.196, 0, top + 0.026), (s * 0.222, 0, top + 0.012), (s * 0.236, 0, top - 0.032), (s * 0.240, 0, top - 0.090), (s * 0.238, 0, top - 0.130)], 5)
        run, due, last = 0.0, 0.004, pts[0]
        for q in pts[1:]:
            step = (q - last).length
            while run + step >= due:
                k = last.lerp(q, (due - run) / step)
                tilt = math.degrees(math.atan2(q.z - last.z, q.x - last.x))
                with p.move(k, (0, -tilt, 0)):
                    cartridge(p, (0, 0.046, 0), (90 + rnd(-2, 2), 0, rnd(-3, 3)), 0.66, 7)
                    p.box("steel.link", (0.0230, 0.0120, 0.0040), (0, 0.010, -0.0100 * s), b=0.0008, segments=1)
                due += 0.0222
            run, last = run + step, q
    p.box(coat, (w, d, 0.0050), (0, 0, low), b=0.0012)
    p.box("iron.lead", (w - 0.008, 0.0040, h - 0.02), (0, 0, low + h / 2 - 0.005), b=0)
    # The light they stand in.
    p.add(W.flat("bulb", [[(-w / 2 + 0.004, -y + 0.004, top - 0.030), (w / 2 - 0.004, -y + 0.004, top - 0.030), (w / 2 - 0.004, y - 0.004, top - 0.030), (-w / 2 + 0.004, y - 0.004, top - 0.030)]], (0, 0, 1)))
    for i in range(7):
        for j, q in enumerate((-0.040, 0.040)):
            x = -0.156 + 0.052 * i
            cartridge(p, (x + rnd(-0.002, 0.002), q + rnd(-0.002, 0.002), top - 0.0310), (rnd(-3, 3), rnd(-3, 3), rnd(0, 360)), 1.34 + rnd(-0.03, 0.03), 11)
    return W.finished(p, 0.07, False, 0.5)


# ----------------------------------------------------------------- Project IX
def ampoule(p, x, phase):
    """Sealed glass standing up. What glows in it never stopped turning."""
    with p.move((x, 0, 0)):
        p.turn("glass.vial", [(0, -0.146), (0.026, -0.143), (0.046, -0.130), (0.0535, -0.108), (0.0540, 0.050), (0.0500, 0.074), (0.0360, 0.094), (0.0180, 0.106), (0.0115, 0.122), (0.0125, 0.134), (0.0070, 0.156), (0, 0.166)], 20, smooth=70)
        for k in (0, 1):
            strand = []
            for i in range(43):
                t = i / 42
                a = phase + math.pi * k + t * TAU * 2.6
                r = 0.0300 * math.sin(math.pi * min(1, 0.10 + t * 0.92)) ** 0.5
                strand.append((r * math.cos(a), r * math.sin(a), -0.124 + 0.206 * t))
            p.tube("bulb", strand, 0.0036, 5, scales=[0.45 + 0.75 * math.sin(math.pi * i / 42) for i in range(43)])
        for i in range(1, 12):
            t = i / 12
            a = phase + t * TAU * 2.6
            r = 0.0300 * math.sin(math.pi * min(1, 0.10 + t * 0.92)) ** 0.5
            z = -0.124 + 0.206 * t
            p.tube("bulb", [(r * math.cos(a), r * math.sin(a), z), (-r * math.cos(a), -r * math.sin(a), z)], 0.0013, 4)
        # Brass at both ends, screwed on by somebody who was afraid of it.
        p.turn("brass.lab", [(0.030, -0.158), (0.058, -0.158), (0.0605, -0.153), (0.0605, -0.120), (0.0575, -0.116), (0.0545, -0.116)], 20, smooth=35)
        p.turn("brass.lab", [(0.0545, 0.040), (0.0590, 0.042), (0.0600, 0.048), (0.0590, 0.056), (0.0540, 0.058)], 20, smooth=50)
        p.turn("brass.lab", [(0.0195, 0.102), (0.0210, 0.105), (0.0210, 0.113), (0.0150, 0.117)], 14, smooth=40)
        for k in range(8):
            a = TAU * (k + 0.5) / 8
            p.box("brass.base", (0.0050, 0.0060, 0.0260), (0.0600 * math.cos(a), 0.0600 * math.sin(a), -0.1370), (0, 0, math.degrees(a)), b=0.0015, segments=1)


def cradle():
    """Two ampoules of Project IX, upright in the brass cradle they travelled
    in."""
    p = Prop("drop-double")
    gap = 0.0800
    for s in (-1, 1):
        ampoule(p, s * gap, 0.7 * s)
    foot = [(x, z) for x, z in P.rrect(0.330, 0.150, 0.070, 6)]
    for z, thick, grow, slot in ((-0.1700, 0.0120, 1.0, "brass.base"), (-0.1610, 0.0070, 0.95, "brass.lab")):
        p.plate(slot, [(x * grow, y * grow) for x, y in foot], thick, (0, 0, z), (90, 0, 0), b=0.0028, segments=2)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p.turn("brass.lab", [(0, -0.030), (0.0100, -0.027), (0.0135, -0.019), (0.0100, -0.011), (0.0070, -0.006), (0.0090, 0.0)], 9, (sx * 0.128, sy * 0.048, -0.1740), smooth=70)
        # Columns at both ends, the arch that ties them.
        p.turn("brass.lab", [(0.0130, 0), (0.0130, 0.010), (0.0080, 0.016), (0.0072, 0.090), (0.0098, 0.098), (0.0072, 0.106), (0.0066, 0.196), (0.0110, 0.204), (0.0110, 0.212)], 10, (sx * 0.1560, 0, -0.1580), smooth=45)
    p.tube("brass.lab", P.spline([(-0.1560, 0, 0.050), (-0.1520, 0, 0.105), (-0.1080, 0, 0.158), (0.0, 0, 0.182), (0.1080, 0, 0.158), (0.1520, 0, 0.105), (0.1560, 0, 0.050)], 5), 0.0068, 8)
    p.turn("varnish", [(0.0080, -0.044), (0.0126, -0.036), (0.0138, 0.0), (0.0126, 0.036), (0.0080, 0.044)], 10, (0, 0, 0.1815), (0, 90, 0), 60)
    for s in (-1, 1):
        p.turn("brass.lab", [(0.0158, -0.004), (0.0158, 0.004), (0.0090, 0.008)], 10, (s * 0.0455, 0, 0.1770), (0, 90 * s, 0), 40)
        p.tube("brass.lab", [(s * gap, 0, 0.112), (s * gap, 0, 0.170)], 0.0044, 6)
        # Copper wound around the foot: something still flows in it.
        coil = [(s * gap + 0.0640 * math.cos(a), 0.0640 * math.sin(a), -0.1090 + 0.0065 * a / TAU) for a in [TAU * i / 14 for i in range(0, 57)]]
        p.tube("brass.tip", coil, 0.0026, 5)

    def plaque():
        # The sign: what it does, on enamel, between the two.
        y = -0.0860
        p.plate("brass.lab", P.disc(0.0800, 28, (0, -0.048)), 0.0100, (0, y, 0), b=0.0026)
        p.plate("brass.base", P.disc(0.0690, 28, (0, -0.048)), 0.0030, (0, y - 0.0052, 0), b=0.0008)
        p.add(P.worn(P.text("bulb", "×2", 0.1080, (0.0, y - 0.0090, -0.0480), depth=0.0050, res=2), 0.0))
        for k in range(12):
            a = TAU * (k + 0.5) / 12
            p.screws("brass.base", [(0.0744 * math.cos(a), y - 0.0052, -0.048 + 0.0744 * math.sin(a))], r=0.0034)
        for s in (-1, 1):
            p.tube("brass.lab", [(s * 0.060, y + 0.006, -0.090), (s * 0.072, -0.052, -0.110), (s * 0.080, -0.040, -0.160)], 0.0048, 6, bend=0.01, steps=2)
    both(p, plaque)
    return W.finished(p, 0.07, False, 0.6)


# ---------------------------------------------------------------------- skull
def crowned():
    """Human skull, a crown of nails driven into it, and what burns inside
    finding its way out by every crack."""
    p = Prop("drop-insta")
    random.seed("drop-insta crowned")
    k = 1.92
    head = B.a_skull(1, 5200, True)
    for i in range(len(head.data.materials)):
        head.data.materials[i] = P.M("bone.crowned")
    lift = Vector((0, 0.010, 0.032))
    f.place(head, (0, 0, 0), (0, 0, 0), k)
    f.place(head, lift)
    P.sooty(head, lambda v: 0.60 * max(0.0, noise.noise(v * 7 + Vector((2, 7, 1)))) + 0.30 * abs(noise.noise(v * 22)) + 0.35 * max(0.0, 1 - (v.z + 0.17) / 0.07))
    P.bloody(head, lambda v: max(0.0, 0.9 * P.blot((0.0, -0.110, 0.135), 0.052, 4, 0.6, 9, (1.9, 1, 0.8))(v)))
    p.add(head)
    tree = tree_of(head)
    veins = []
    axis = lambda z: Vector((0, 0.026, z))

    def skin(a, z, off=0.0):
        """Point of the vault at bearing a (0: the brow) and height z."""
        way = Vector((math.sin(a), -math.cos(a), 0))
        hit, normal = tree.ray_cast(axis(z) + way * 0.5, -way)[:2]
        if hit is None:
            hit, normal = axis(z) + way * 0.10, way
        return hit + normal * off, normal

    # Iron around the brow, thorns driven through it. It rests on the widest of
    # the bone, whatever is missing under it.
    n = 44
    brow = lambda a: 0.118 + 0.010 * math.cos(a) + 0.003 * math.sin(3 * a)
    raw = []
    for i in range(n):
        a = TAU * i / n
        raw.append((skin(a, brow(a))[0] - axis(brow(a))).length)
    wide = [max(raw[(i + k) % n] for k in range(-4, 5)) for i in range(n)]
    wide = [sum(wide[(i + k) % n] for k in range(-3, 4)) / 7 for i in range(n)]

    def ring(a, z, off):
        at = (a / TAU * n) % n
        i, t = int(at) % n, at % 1
        r = wide[i] * (1 - t) + wide[(i + 1) % n] * t
        return axis(z) + Vector((math.sin(a), -math.cos(a), 0)) * (r + off)

    band = [(ring(TAU * i / n, brow(TAU * i / n), 0.0035), Vector((math.sin(TAU * i / n), -math.cos(TAU * i / n), 0.12)).normalized()) for i in range(n + 1)]
    p.add(P.ribbon("iron.nail", [q for q, _ in band], [u for _, u in band], 0.0300, 0.0040))
    for edge in (-0.0150, 0.0150):
        p.tube("iron.nail", [q + Vector((0, 0, edge)) for q, _ in band[:-1]], 0.0034, 5, closed=True)
    for i in range(15):
        a = TAU * (i + 0.5) / 15
        z = brow(a) + rnd(-0.004, 0.004)
        at = ring(a, z, 0.0060)
        long = rnd(0.052, 0.088) * (1.15 if i % 3 == 0 else 0.9)
        way = Vector((math.sin(a) * rnd(0.55, 0.8), -math.cos(a) * rnd(0.55, 0.8), rnd(0.75, 1.1))).normalized()
        rot = [math.degrees(q) for q in way.to_track_quat("Z", "Y").to_euler()]
        p.turn("iron.nail", [(0.0098, -0.006), (0.0098, 0.0), (0.0062, 0.004), (0.0048, long * 0.55), (0.0026, long * 0.9), (0, long)], 7, tuple(at), rot, 40)

    # What burns in there: two pupils deep in the orbits, a glow in the nose
    # and behind the teeth.
    place = lambda q: Vector(q) * k + lift
    for s in (-1, 1):
        p.ball("bulb", 0.0150, tuple(place((s * 0.0238, -0.0465, -0.0072))), 9, 0.9)
        # The rim of the orbit is cracked by the heat: light runs in it.
        hole, way = place((s * 0.0242, -0.0500, -0.0070)), Vector((s * 0.30, -0.95, -0.05)).normalized()
        turn = way.to_track_quat("Z", "Y")
        for t0, far in ((0.6, 0.052), (1.45, 0.060), (2.6, 0.050), (4.0, 0.048), (5.3, 0.050)):
            pts, ups = [], []
            for i in range(7):
                r = 0.0290 + (far - 0.0290) * i / 6
                t = t0 * (1 if s > 0 else -1) + (0 if s > 0 else math.pi) + rnd(-0.11, 0.11)
                aim = hole + turn @ Vector((math.cos(t) * r, math.sin(t) * r * 0.9, 0))
                hit, normal = tree.ray_cast(aim + way * 0.12, -way)[:2]
                if hit is None or (hit - aim).length > 0.040:
                    break
                pts.append(hit + normal * 0.0012)
                ups.append(normal)
            veins.append((pts, ups, 0.0034))
    p.add(W.flat("bulb", [[tuple(place(q)) for q in ((-0.0085, -0.0490, -0.0410), (0.0080, -0.0490, -0.0420), (0.0058, -0.0490, -0.0250), (0.0, -0.0490, -0.0180), (-0.0050, -0.0490, -0.0240))]]))
    p.ball("bulb", 0.0300, tuple(place((0.0, -0.0400, -0.0740))), 10, 0.55)

    # Cracks that run over the vault from under the crown, and fork.
    def crack(a, z, lean, up, steps, wide, fork=True):
        pts, ups = [], []
        for i in range(steps):
            at, normal = skin(a, z, 0.0013)
            if pts and (at - pts[-1]).length > 0.024:
                break
            pts.append(at)
            ups.append(normal)
            if fork and i in (3, 6) and rnd(0, 1) < 0.8:
                crack(a, z, -lean * 1.6, up, rnd_steps(3, 5), wide * (1 - i / steps) * 0.75, False)
            slope = max(0.35, normal.x ** 2 + normal.y ** 2)
            a += lean * rnd(0.2, 1.0) * 0.12 + rnd(-0.075, 0.075) / slope
            z += up * rnd(0.0035, 0.0080) * slope ** 0.5
        veins.append((pts, ups, wide))

    rnd_steps = lambda lo, hi: int(round(rnd(lo, hi)))
    for a0, lean in ((0.30, 0.8), (1.05, -0.5), (1.90, 0.7), (2.75, -0.8), (3.60, 0.6), (4.45, -0.6), (5.45, 0.7)):
        crack(a0, brow(a0) + 0.018, lean, 1, rnd_steps(10, 15), 0.0046)
    for a0, lean in ((0.75, -0.6), (1.75, 0.6), (2.95, 0.5), (3.75, -0.6), (4.70, -0.5), (5.70, 0.6)):
        crack(a0, brow(a0) - 0.018, lean, -1, rnd_steps(6, 9), 0.0036)
    for pts, ups, wide in veins:
        if len(pts) < 3:
            continue
        # What the heat did to the bone on either side, then the light in it.
        for i in range(len(pts) - 1):
            thin = 1 - i / len(pts)
            p.add(P.ribbon("iron.lead", [pts[i] - ups[i] * 0.0008, pts[i + 1] - ups[i + 1] * 0.0008], [ups[i], ups[i + 1]], wide * 2.4 * thin + 0.0022, 0.0003))
            p.add(P.ribbon("bulb", [pts[i], pts[i + 1]], [ups[i], ups[i + 1]], wide * thin + 0.0009, 0.0004))
    return W.finished(p, 0.09, False, 0.75)


PROPS = {"drop-health": medkit, "drop-ammo": can, "drop-double": cradle, "drop-insta": crowned}
