# LONGINUS — a .338 bolt-action chassis rifle: flat-sided action with its
# rail, fluted bolt, heavy fluted barrel and three-chamber brake, painted
# aluminium chassis with a slotted forend, folded bipod, skeleton stock with
# a cheek riser, five-round box magazine, and a 34 mm 5-25x56 scope.
# Bore along z at the origin; the closed bolt faces z = -0.108.
import math
import bpy
import numpy as np
import kit
from arms.fields import step
from kit import fillet, prism, box, cylinder, lathe, boolean, intersect, join, move, rotate, empty, sweep
from gunkit import mm, mirrored, picatinny, handle, finish
from relief import LEFT, REAR, RIGHT, TOP, X, Y, Z, letters

SCOPE = 0.0620  # scope axis above the bore
RAIL = 0.0300
MAG_TOP = (0.0, -0.0220, -0.0660)


def soft(points, segments=2):
    """Rounded outline in millimetres for corners too small to need more."""
    return fillet([tuple(v / 1000 for v in p) for p in points], 0, segments)


def action():
    body = prism("action", mirrored([(14.5, -15, 3), (17.2, -8, 5), (17.2, 9, 8), (10.8, 20.5, 3), (10.8, 22)]), -0.1360, 0.1180, "z")
    boolean(body, [
        prism("c", mm([(-110, -5.5, 4), (-24, -5.5, 4), (-24, 13.0, 4), (-110, 13.0, 4)]), 0.0040, 0.03, "x"),
        # Raceway of the bolt handle.
        prism("c", mm([(60, -8, 3), (124, -8), (124, 9), (60, 9, 3)]), 0.0060, 0.03, "x"),
        cylinder("c", 0.0104, -0.1100, 0.2, (0, 0.004), 28),
        prism("c", mm([(112, 30), (124, 30), (124, 8)]), -0.03, 0.03, "x"),
    ])
    finish(body, 0.0009)
    rail = picatinny("rail", -0.1340, 0.1120, RAIL, 0.0205)
    lug = prism("lug", mirrored([(19.6, -20, 2), (19.6, 6, 6), (15.0, 17, 6)]), -0.1440, -0.1350, "z")
    finish(lug, 0.0009)
    return [body, rail, lug]


def bolt():
    body = cylinder("bolt_body", 0.0098, -0.1080, 0.1335, (0, 0.004), 22)
    stem = sweep("stem", [(0.0060, 0.0040, 0.1010), (0.0200, 0.0030, 0.1030), (0.0340, -0.0030, 0.1080),
                          (0.0460, -0.0120, 0.1150)], 0.0044, 10)
    collar = box("root", 0.0040, 0.0166, -0.0040, 0.0085, 0.0940, 0.1080, r=0.002)
    knob = lathe("knob", [(0, -0.0010), (0.0074, 0.0000), (0.0100, 0.0060), (0.0120, 0.0130), (0.0126, 0.0190),
                          (0.0116, 0.0240), (0.0080, 0.0276), (0, 0.0287)], (0, 0), 18, axis="x")
    rotate(knob, -28, "z")
    move(knob, 0.0440, -0.0110, 0.1145)
    for ob, width in ((body, 0.0004), (stem, 0.0003), (collar, 0.0008), (knob, 0.0004)):
        finish(ob, width)
    metal = join([body, stem, collar], "bolt")
    kit.set_material(metal, "steel_bright")
    kit.set_material(knob, "polymer")
    return [metal, knob]


def shroud():
    """End of the bolt: slides with it, but does not turn with the handle."""
    shell = lathe("shroud", [(0, 0.1335), (0.0112, 0.1335), (0.0128, 0.1358), (0.0128, 0.1545), (0.0114, 0.1592),
                             (0.0088, 0.1604), (0.0060, 0.1604), (0.0056, 0.1580), (0, 0.1580)], (0, 0.004), 26)
    intersect(shell, prism("c", mirrored([(6.0, -9.0), (11.2, -4.0), (11.2, 12.0), (6.0, 17.0)]), 0.1, 0.2, "z"))
    pin = lathe("pin", [(0, 0.1570), (0.0036, 0.1570), (0.0036, 0.1612), (0.0028, 0.1624), (0, 0.1626)], (0, 0.004), 14)
    lever = prism("safety", soft([(142.0, 6.2, 2.4), (159.0, 9.8, 2.6), (159.6, 15.2, 2.6), (142.0, 11.4, 2.4)]), -0.0152, -0.0108, "x")
    for ob, width in ((shell, 0.0007), (pin, 0.0003), (lever, 0.0007)):
        finish(ob, width)
    kit.set_material(shell, "steel_dark")
    small = join([pin, lever], "shroud_steel")
    kit.set_material(small, "steel")
    return [shell, small]


def barrel():
    pipe = lathe("barrel", [(0, -0.6060), (0.0118, -0.6060), (0.0119, -0.3400), (0.0134, -0.2300), (0.0152, -0.1700),
                            (0.0152, -0.1350), (0, -0.1350)], (0, 0), 24)
    half = [(8.0, -15.5, 4), (17.5, -9.0, 4), (17.5, 9.0, 4), (8.0, 15.5, 4)]
    brake = prism("brake", soft(half + [(-x, y, r) for x, y, r in reversed(half)]), -0.6900, -0.6100, "z")
    ports = [prism("c", mm([(z + 5, -8.0), (z + 5, 8.0), (z - 9, 8.0), (z - 9, -8.0)]), -0.03, 0.03, "x") for z in (-624, -648, -672)]
    boolean(brake, [*ports, cylinder("c", 0.0058, -0.7, -0.6, (0, 0), 16)])
    ring = lathe("brake_nut", [(0, -0.6110), (0.0146, -0.6110), (0.0146, -0.6040), (0, -0.6030)], (0, 0), 24)
    for ob, width in ((pipe, 0.0005), (brake, 0.0010), (ring, 0.0008)):
        finish(ob, width)
    ob = join([pipe, brake, ring], "muzzle")
    kit.set_material(ob, "steel_dark")


def chassis():
    middle = prism("middle", mm([(-136, -10), (128, -10), (150, -14, 6), (152, -46, 6), (112, -50, 8), (66, -50, 5), (-10, -50),
                                 (-13, -66, 3), (-118, -63, 3), (-121, -48, 6), (-136, -44, 4)]), -0.0205, 0.0205, "x")
    boolean(middle, [box("c", -0.0150, 0.0150, -0.2, -0.0100, -0.1155, -0.0165, r=0.002),
                     prism("c", mirrored([(17.4, -17), (17.4, 30)]), -0.2, 0.2, "z")])
    guard = prism("guard", mm([(-12, -48), (-12, -62, 3), (0, -82.0, 10), (52, -82.0, 9), (62, -66, 6), (66, -48)]),
                  -0.0068, 0.0068, "x")
    boolean(guard, [prism("c", mm([(-6, -40), (54, -40), (54, -60, 8), (46, -77.5, 8), (4, -77.5, 8), (-6, -60, 5)]), -0.03, 0.03, "x")])
    forend = prism("forend", mirrored([(12, -44, 3), (22.5, -34, 4), (24.0, -8, 6), (24.0, 14, 6), (17.0, 24.5, 4)]),
                   -0.4500, -0.1430, "z")
    boolean(forend, [cylinder("c", 0.0178, -0.5, 0.0, (0, 0), 30),
                     prism("c", mm([(-460, -60), (-432, -60), (-444, 0), (-444, 40), (-460, 40)]), -0.05, 0.05, "x")])
    slots = []
    for i in range(6):
        z = -178 - i * 44
        for s in (-1, 1):
            for low, high in ((-27.5, -20.5), (3.0, 10.0)):
                slots.append(prism("c", soft([(z - 16, low, 3.5), (z + 16, low, 3.5), (z + 16, high, 3.5), (z - 16, high, 3.5)]),
                                   *sorted((s * 0.0165, s * 0.03)), "x"))
    boolean(forend, [join(slots, "c")])
    # Skeleton stock: beam, strut, and the hook for the rear hand.
    stock = prism("stock", mm([(146, 0, 4), (438, 0, 5), (447, -6, 4), (447, -122, 5), (430, -127, 8), (404, -112, 8), (398, -96, 14),
                               (360, -92, 12), (262, -56, 24), (168, -46, 10), (146, -46, 4)]), -0.0140, 0.0140, "x")
    boolean(stock, [
        prism("c", mm([(186, -13, 7), (330, -13, 7), (330, -68, 14), (258, -43, 20), (186, -35, 7)]), -0.03, 0.03, "x"),
        prism("c", mm([(352, -13, 7), (427, -13, 7), (427, -104, 7), (414, -98, 8), (408, -82, 12), (352, -77, 9)]), -0.03, 0.03, "x"),
    ])
    for ob, width in ((middle, 0.0012), (guard, 0.0010), (forend, 0.0010), (stock, 0.0013)):
        finish(ob, width)
    frame = join([middle, guard, forend, stock], "chassis")
    kit.set_material(frame, "alloy_grey")

    grip = handle("grip", (
        (-0.0420, 0.0640, 0.1220, 0.0150, 0.0080, 0.0090), (-0.0520, 0.0660, 0.1170, 0.0156, 0.0090, 0.0110),
        (-0.0660, 0.0680, 0.1140, 0.0160, 0.0095, 0.0120), (-0.0820, 0.0690, 0.1165, 0.0166, 0.0100, 0.0125),
        (-0.1000, 0.0715, 0.1225, 0.0170, 0.0105, 0.0125), (-0.1180, 0.0760, 0.1285, 0.0170, 0.0105, 0.0120),
        (-0.1340, 0.0800, 0.1330, 0.0174, 0.0105, 0.0115), (-0.1430, 0.0795, 0.1365, 0.0178, 0.0100, 0.0105),
        (-0.1470, 0.0815, 0.1345, 0.0160, 0.0085, 0.0085)))
    finish(grip, 0.0011, angle=40)
    kit.set_material(grip, "polymer_grip")
    cheek = prism("cheek", mm([(232, 8), (232, 22, 8), (250, 35.5, 14), (392, 35.5, 9), (402, 26, 6), (402, 8)]), -0.0180, 0.0180, "x")
    intersect(cheek, prism("c", mirrored([(17.6, 5), (17.6, 20, 12), (10.5, 36, 8)]), 0.2, 0.5, "z"))
    finish(cheek, 0.0020, 1)
    kit.set_material(cheek, "polymer")
    posts = [cylinder("post", 0.0048, -0.0060, 0.0120, (0, z), 10, axis="y") for z in (0.2650, 0.3750)]
    wheel = cylinder("wheel", 0.0110, -0.0050, 0.0050, (-0.0060, 0.3200), 20, axis="x")
    rods = [cylinder("rod", 0.0042, 0.4400, 0.4580, (0, y), 10) for y in (-0.0200, -0.0940)]
    # Paddle of the magazine catch, in front of the trigger guard.
    catch = prism("catch", mm([(-15.5, -60), (-10.0, -60), (-7.5, -73, 1.5), (-10.5, -74.5, 1.5)]), -0.0085, 0.0085, "x")
    for ob in (*posts, wheel, *rods, catch):
        finish(ob, 0.0005)
    kit.set_material(join([*posts, wheel, *rods, catch], "stock_steel"), "steel")
    pad = prism("butt", mm([(452, 7, 4), (463, 5, 6), (468, -30, 60), (468, -90, 60), (463, -128, 7), (452, -130, 4)]),
                -0.0190, 0.0190, "x")
    intersect(pad, prism("c", mirrored([(14.0, -131, 9), (17.5, -60, 60), (16.0, 8, 9)]), 0.44, 0.48, "z"))
    finish(pad, 0.0020, 1)
    kit.set_material(pad, "rubber")


def bipod():
    head = prism("head", mm([(-436, -40), (-398, -40), (-400, -49, 3), (-408, -57.5, 4), (-430, -57.5, 4), (-436, -49, 3)]),
                 -0.0125, 0.0125, "x")
    axle = cylinder("axle", 0.0050, -0.0215, 0.0215, (-0.0520, -0.4180), 12, axis="x")
    parts = [(head, 0.0009), (axle, 0.0006)]
    for s in (-1, 1):
        x = s * 0.0165
        parts += [(cylinder("leg", 0.0056, -0.4250, -0.2960, (x, -0.0530), 14), 0.0005),
                  (lathe("ferrule", [(0, -0.3080), (0.0070, -0.3080), (0.0070, -0.2950), (0, -0.2950)], (x, -0.0530), 14), 0.0006),
                  (cylinder("inner", 0.0040, -0.2960, -0.2560, (x, -0.0530), 10), 0.0003)]
    for ob, width in parts:
        finish(ob, width)
    kit.set_material(join([ob for ob, _ in parts], "bipod"), "alloy")
    feet = [lathe("foot", [(0, -0.2600), (0.0060, -0.2590), (0.0074, -0.2550), (0.0076, -0.2480), (0.0060, -0.2430), (0, -0.2415)],
                  (s * 0.0165, -0.0530), 12) for s in (-1, 1)]
    for ob in feet:
        finish(ob, 0.0004)
    kit.set_material(join(feet, "feet"), "rubber")


def scope():
    """34 mm scope. The eye is a hand's breadth from the eyepiece: that end
    gets the segments, a rubber ring and a domed, coated lens."""
    y = SCOPE
    front = lathe("scope", [
        (0, -0.2050), (0.0284, -0.2050), (0.0284, -0.2240), (0.0310, -0.2305), (0.0318, -0.2292), (0.0318, -0.2190),
        (0.0310, -0.2186), (0.0310, -0.2154), (0.0324, -0.2150), (0.0324, -0.1720), (0.0310, -0.1600), (0.0240, -0.1340),
        (0.0190, -0.1210), (0.0170, -0.1140), (0.0170, -0.0980), (0, -0.0980)], (0, y), 34)
    middle = cylinder("middle", 0.0170, -0.0990, 0.1110, (0, y), 24)
    body = prism("saddle", soft([(12, 41.5, 5), (21.0, 52, 7), (21.0, 72, 7), (12, 82.5, 5),
                                 (-12, 82.5, 5), (-21.0, 72, 7), (-21.0, 52, 7), (-12, 41.5, 5)]), -0.0260, 0.0360, "z")
    eye = lathe("eyepiece", [
        (0, 0.1100), (0.0170, 0.1100), (0.0177, 0.1145), (0.0206, 0.1230), (0.0218, 0.1262), (0.0218, 0.1508),
        (0.0207, 0.1512), (0.0207, 0.1538), (0.0229, 0.1542), (0.0229, 0.1876), (0.0209, 0.1880), (0.0209, 0.1912),
        (0.0186, 0.1914), (0.0186, 0.2016), (0.0170, 0.2004), (0.0168, 0.1960), (0, 0.1960)], (0, y), 38)
    finish(front, 0.0006)
    finish(middle, 0.0005)
    finish(eye, 0.0006)
    finish(body, 0.0022, 1)

    def knob(at, axis, segments):
        return lathe("turret", [(0, at), (0.0122, at), (0.0122, at + 0.0030), (0.0171, at + 0.0036), (0.0171, at + 0.0098),
                                (0.0163, at + 0.0101), (0.0163, at + 0.0109), (0.0171, at + 0.0112), (0.0171, at + 0.0196),
                                (0.0162, at + 0.0204), (0, at + 0.0204)], (0, 0.0050) if axis == "y" else (y, 0.0050), segments, axis=axis)

    up, side = knob(y + 0.0190, "y", 28), knob(0.0200, "x", 20)
    # Parallax and illumination, on the left.
    left = lathe("parallax", [(0, -0.0480), (0.0100, -0.0480), (0.0104, -0.0380), (0.0156, -0.0372), (0.0156, -0.0244),
                              (0.0120, -0.0236), (0.0120, -0.0190), (0, -0.0190)], (y, 0.0050), 24, axis="x")
    lever = prism("lever", soft([(-3.6, 82, 1), (3.6, 82, 1), (2.6, 97, 2.4), (-2.6, 97, 2.4)]), 0.1660, 0.1760, "z")
    rotate(lever, -62, "z", (0, y, 0))
    parts = [(up, 0.0006), (side, 0.0006), (left, 0.0006), (lever, 0.0008)]
    for z in (-0.0860, 0.0830):
        parts.append((cylinder("ring", 0.0218, z - 0.0125, z + 0.0125, (0, y), 30), 0.0009))
        parts.append((prism("foot", soft([(14.0, 24.4), (15.8, 30), (15.8, 36, 4), (9.0, 46), (-9.0, 46), (-15.8, 36, 4), (-15.8, 30), (-14.0, 24.4)]),
                            z - 0.0125, z + 0.0125, "z"), 0.0009))
        for s in (-1, 1):
            parts.append((box("ear", *sorted((s * 0.0180, s * 0.0265)), y - 0.0055, y + 0.0055, z - 0.0125, z + 0.0125), 0.0010))
        parts.append((lathe("nut", [(0, 0.0140), (0.0064, 0.0140), (0.0064, 0.0204), (0.0046, 0.0208), (0.0046, 0.0230), (0, 0.0230)],
                            (0.0300, z), 6, axis="x"), 0.0006))
    for ob, width in parts:
        finish(ob, width)
    kit.set_material(join([front, middle, eye, body, *[ob for ob, _ in parts]], "scope"), "alloy")
    cup = lathe("eyecup", [(0, 0.1920), (0.0222, 0.1920), (0.0234, 0.1932), (0.0234, 0.2082), (0.0222, 0.2112), (0.0204, 0.2120),
                           (0.0190, 0.2106), (0.0185, 0.2070), (0.0185, 0.1935), (0, 0.1935)], (0, y), 38)
    finish(cup, 0.0008)
    kit.set_material(cup, "rubber")
    objective = cylinder("scope_objective", 0.0286, -0.2120, -0.2095, (0, y), 28)
    finish(objective, 0.0, 1, weighted_normals=False)
    kit.set_material(objective, "glass")
    lens = lathe("scope_ocular", [(0, 0.1990), (0.0171, 0.1990), (0.0150, 0.2005), (0.0110, 0.2023), (0.0058, 0.2036), (0, 0.2040)], (0, y), 32)
    finish(lens, 0.0, 1, angle=60, weighted_normals=False)
    kit.set_material(lens, "lens")
    lens["scope"] = 1


def magazine():
    body = prism("mag", mm([(-47, 0, 2), (47, 0, 2), (47, -98, 3), (-47, -93, 3)]), -0.0138, 0.0138, "x")
    pad = prism("mag_pad", mm([(-52, -90.5, 2), (50, -96, 2), (50, -104, 3), (-49, -99.5, 4)]), -0.0156, 0.0156, "x")
    lips = [box("lips", *sorted((s * 0.0085, s * 0.0138)), -0.001, 0.0050, -0.0300, 0.0460, r=0.0015) for s in (-1, 1)]
    case = lathe("case", [(0, 0.0440), (0.0068, 0.0440), (0.0074, 0.0434), (0.0074, 0.0420), (0.0066, 0.0410), (0.0074, 0.0392),
                          (0.0070, -0.0110), (0.0048, -0.0170), (0.0047, -0.0255), (0, -0.0255)], (0, -0.0040), 16)
    bullet = lathe("bullet", [(0, -0.0250), (0.0043, -0.0250), (0.0043, -0.0290), (0.0037, -0.0360), (0.0024, -0.0425),
                              (0.0008, -0.0465), (0, -0.0467)], (0, -0.0040), 16)
    for ob, width in ((body, 0.0014), (pad, 0.0013), (lips[0], 0.0005), (lips[1], 0.0005), (case, 0.0003)):
        finish(ob, width)
    finish(bullet, 0.0, 1, weighted_normals=False)
    steel = join([body, pad, *lips], "mag")
    kit.set_material(steel, "steel_dark")
    kit.set_material(case, "brass")
    kit.set_material(bullet, "copper")
    case.name, bullet.name = "mag_round_case", "mag_round_bullet"
    return [move(ob, *MAG_TOP) for ob in (steel, case, bullet)]


def build():
    root = empty("longinus", extras={"weapon": "longinus"})
    kit.set_material(join(action(), "action"), "steel_dark")
    barrel()
    chassis()
    bipod()
    scope()
    kit.part("bolt_handle", bolt(), (0, 0.004, 0.0), root, {"part": "bolt_handle"})
    kit.part("bolt_end", shroud(), (0, 0.004, 0.0), root, {"part": "bolt"})
    trigger = prism("trigger", mm([(24, -46), (32, -46), (31, -56, 8), (28.5, -65, 4), (24.4, -70.5, 2), (22.2, -69, 1.5),
                                   (25.6, -58, 9)]), -0.0036, 0.0036, "x")
    finish(trigger, 0.0006)
    kit.set_material(trigger, "steel")
    kit.part("trigger", trigger, (0, -0.0450, 0.0290), root, {"part": "trigger"})
    kit.part("magazine", magazine(), MAG_TOP, root, {"part": "magazine", "axis": [0, -1, 0]})

    empty("socket_muzzle", (0, 0, -0.694), root)
    empty("socket_eject", (0.018, 0.008, -0.060), root)
    empty("socket_sight_rear", (0, SCOPE, 0.212), root)
    empty("socket_sight_front", (0, SCOPE, -0.230), root)
    for ob in list(bpy.context.scene.objects):
        if ob.parent is None and ob is not root:
            ob.parent = root
    return root, {"ao": 0.02, "uv_tile": 0.045, "meta": {"class": "sniper", "scope_axis": SCOPE}}


def surface(s):
    x, y, z = s.p.T
    sides = np.abs(s.flat[:, 0]) > 0.85
    steel, paint, glass = s.of("steel_dark"), s.of("alloy_grey"), s.part("scope")
    body, pipe = s.part("action"), s.part("muzzle")
    s.lines(Z, 0.5, 0.025, 1, body, 40)
    round_ = np.abs(s.flat[:, 2]) < 0.4
    s.lines(np.array([1, 0.4, 0]), 0.5, 0.035, 2, pipe & s.box(z=(-606, -130)), 14)
    s.flutes(pipe & round_ & s.box(z=(-594, -262)), (0, 0, -400), Z, 6, 2.0, 0.46, 0.35)
    s.ripple(0.55, 0.05, 3, s.of("steel", "alloy"))
    s.ripple(0.8, 0.055, 4, paint)  # baked paint over blasted aluminium
    s.ripple(14, 0.010, 5, paint)
    s.lines(Z, 0.4, 0.04, 6, s.part("bolt"), 30)

    # Markings of the action; the centurion's words on its left.
    s.stamp(letters("LONGINUS", "serif", 5.4, 1.25), (-17.2, 2.0, -98), LEFT, 0.24, fill=0.1, bare=0.95)
    s.stamp(letters("CAL. 8,6 x 70 MM", "narrow", 2.6, 1.14), (-17.2, -4.6, -98), LEFT, 0.16, fill=0.15, bare=0.8)
    s.stamp(letters("VERE FILIVS DEI ERAT ISTE", "serif", 3.6, 1.2), (-17.2, 2.4, 0), LEFT, 0.20, fill=0.15, bare=0.85)
    s.stamp(letters("MANUFACTURE NATIONALE  PAV. 13", "narrow", 2.3, 1.14), (-17.2, -3.6, 0), LEFT, 0.15, fill=0.2, bare=0.75)
    s.stamp(letters("L 338 0033", "arial", 3.0, 1.12), (-17.2, -0.5, 86), LEFT, 0.17, fill=0.25, bare=0.6)
    for i, sign in enumerate(("N", "13", "P")):
        s.stamp(letters(sign, "serif", 2.4), (17.2, 0.5, 4 + i * 5.4), RIGHT, 0.2, turn=(7, -6, 3)[i], fill=0.7)
        s.ring((17.2, 0.5, 4 + i * 5.4), X, 2.0, 0.2, 0.15)
    s.stamp(letters("338 LM   1-10\"", "narrow", 2.2, 1.12), (-15.2, 0.0, -153), LEFT, 0.14, reach=4, fill=0.2, bare=0.7)
    for k, z0 in enumerate(np.arange(-127, 100, 20)):
        s.stamp(letters(str(2 * k + 1), "narrow", 2.0, 1.1), (4.8, 30.0, z0 + 3.5), TOP, 0.12, fill=0, bare=0.8)

    # Bolt: spiral flutes; its handle blued, so that the lamp does not turn
    # it into a white stripe right in front of the eye.
    stem = s.part("bolt") & s.box(x=(11, 70))
    s.tone[stem] = 0.12
    s.ripple(1.4, 0.16, 32, stem)
    around = s.part("bolt") & s.box(z=(-104, 90), x=(-10.5, 10.5), y=(-6.5, 14.5))
    turn = np.arctan2(y - 4, x) / (2 * math.pi) * 6 + z / 95
    wave = turn - np.floor(turn) - 0.5
    skin = np.nonzero(around & (np.abs(s.flat[:, 2]) < 0.4))[0]
    flank = np.stack([-(y - 4), x, np.zeros_like(x)], 1)[skin] / 9.8
    t = wave[skin]
    s.slope[skin] += flank * (np.sign(t) * np.exp(-((np.abs(t) - 0.26) / 0.05) ** 2) * 0.55)[:, None]
    s.dirt[skin] = np.maximum(s.dirt[skin], step(0.28, 0.22, np.abs(t)) * 0.45)
    knob = s.part("knob")
    s.ripple(0.8, 0.10, 7, knob)
    end = s.part("shroud")
    s.lines(np.array([1, 0.4, 0]), 0.35, 0.05, 31, end, 10)
    s.ribs(s.part("shroud_steel") & s.box(x=(-16, -14.9)), Z, 2.2, 0.5)
    s.stamp(letters("S", "wide", 2.6), (-11.2, -0.2, 145.0), LEFT, 0.16, fill=0, bare=1.0)
    s.stamp(letters("F", "wide", 2.6), (-11.2, -0.2, 153.5), LEFT, 0.16, fill=0, bare=1.0)

    # Chassis: darker bands sprayed over the green by hand, machined pockets,
    # screws, a name plate, the shooter's tally.
    drift, mist = 8 * s.field(60, 2, 21) + 2.5 * s.field(10, 2, 22), 3.5 * s.field(0.9, 2, 23)
    spray = np.zeros(len(z), np.float32)
    for at, lean, half in ((-404, 0.5, 17), (-322, -0.4, 12), (-226, 0.6, 21), (-128, -0.5, 12), (-38, 0.5, 17), (70, 0.8, 13),
                           (136, -0.4, 14), (222, 0.6, 19), (322, -0.6, 13), (408, 0.5, 18)):
        spray = np.maximum(spray, step(6, -6, np.abs(z - at - lean * (y + 10) + drift) - half + mist))
    s.tone[paint] = (1 - 0.62 * spray)[paint]
    for side, frame in ((-1, LEFT), (1, RIGHT)):
        wall = paint & (s.flat[:, 0] * side > 0.8)
        s.emboss(wall & s.box(z=(-120, -8), y=(-66, -20)), fillet([(-112, -58, 4), (-22, -60, 4), (-22, -26, 4), (-112, -26, 4)]),
                 2, 1, 0.7, 0.6)
        s.emboss(wall & s.box(z=(0, 150), y=(-48, -12)), fillet([(4, -43, 4), (138, -41, 5), (138, -21, 5), (4, -21, 4)]), 2, 1, 0.6, 0.6)
        for at in ((-16.0, -128), (-16.0, 142), (-33.0, -5.0), (-16.0, 58)):
            s.ring((side * 20.5, *at), (side, 0, 0), 3.6, 0.35, 0.35, dirt=0.8)
            s.socket((side * 20.5, *at), (side, 0, 0), 2.0, 6, 0.8)
        for z0 in (-160, -434):
            s.ring((side * 24.0, -4.0, z0), (side, 0, 0), 3.2, 0.35, 0.3, dirt=0.8)
            s.socket((side * 24.0, -4.0, z0), (side, 0, 0), 1.8, 6, 0.7)
        s.ring((side * 14.0, -110, 434), (side, 0, 0), 5.0, 0.7, 0.6, dirt=0.8)
        s.ring((side * 14.0, -25, 166), (side, 0, 0), 4.6, 0.6, 0.5, dirt=0.8)
        s.groove([(side * 14.0, -6.8, 160), (side * 14.0, -6.8, 440)], 1.4, 0.35, facing=(side, 0, 0), dirt=0.3)
        s.ribs(wall & s.box(z=(-138, -121), y=(-42, -24)), Z, 2.0, 0.4)
    s.stamp(letters("13", "serif", 15, 0.92), (-20.5, -42.0, -64), LEFT, 0.4, 0.12, fill=0.1, bare=0.95)
    s.ring((-20.5, -42.0, -64), -X, 12.4, 0.8, 0.3)
    s.stamp(letters("338 LM", "wide", 4.2, 1.15), (20.5, -42.0, -66), RIGHT, 0.2, fill=0, bare=0.9)
    wobble = np.random.default_rng(13)
    for group in range(2):
        for k in range(4 if group == 0 else 3):
            z0 = 20 + group * 17 + k * 3.0
            a, b = wobble.uniform(-0.8, 0.8, 2)
            s.groove([(-20.5, -25.5 + a, z0), (-20.5, -36.5 + b, z0 + a * 0.7)], 0.45, 0.22, dirt=0)
        if group == 0:
            s.groove([(-20.5, -36.0, 17.5), (-20.5, -26.5, 32.5)], 0.45, 0.22, dirt=0)
    tally = paint & s.box(x=(-22, -18), y=(-39, -23), z=(15, 50)) & (np.linalg.norm(s.slope, axis=1) > 0.16)
    s.wear[tally] = 0.85
    s.ribs(paint & s.facing(-Y, 0.8) & s.box(z=(-430, -150)), Z, 9.0, 0.8, 0.35)

    # Scope: black anodising, numbers around the turrets and the zoom ring,
    # knurls, screws.
    s.tone[glass] = np.clip(0.30 + 0.14 * s.field(28, 2, 24), 0, 1)[glass]
    s.lines(np.array([1, 0.4, 0]), 0.4, 0.03, 25, glass & round_, 16)
    top = SCOPE * 1000 + 19
    s.flutes(glass & s.box(y=(top + 3.6, top + 9.6), x=(-18, 18), z=(-13, 23)) & (np.abs(s.flat[:, 1]) < 0.4), (0, top, 5), Y, 60, 0.35)
    s.flutes(glass & s.box(x=(23.6, 29.6), y=(44, 80), z=(-13, 23)) & (np.abs(s.flat[:, 0]) < 0.4), (25, 62, 5), X, 60, 0.35)
    s.flutes(glass & s.box(x=(-37.4, -25)) & (np.abs(s.flat[:, 0]) < 0.4), (-30, 62, 5), X, 44, 0.35)
    s.flutes(glass & s.box(x=(-48, -38)) & (np.abs(s.flat[:, 0]) < 0.4), (-43, 62, 5), X, 30, 0.3)
    for k in range(12):
        a = math.radians(k * 30)
        out = np.array([math.sin(a), 0, math.cos(a)])
        across = np.array([math.cos(a), 0, -math.sin(a)])
        at = np.array([0, top + 14.0, 5]) + out * 17.0
        s.stamp(letters(str(k), "wide", 3.2), tuple(at + Y * 1.6), (tuple(across), (0, 1, 0)), 0.16, reach=1.6, fill=0, bare=1.0)
        for j in range(-2, 3):
            b = a + math.radians(j * 6)
            foot = np.array([17.0 * math.sin(b), top + 11.4, 5 + 17.0 * math.cos(b)])
            s.groove([tuple(foot), tuple(foot + Y * (2.0 if j == 0 else 1.1))], 0.3, 0.12, dirt=0)
    marks = glass & s.box(y=(top + 11.0, top + 13.6), x=(-18, 18), z=(-13, 23)) & (np.abs(s.flat[:, 1]) < 0.4) & (np.linalg.norm(s.slope, axis=1) > 0.10)
    s.wear[marks] = 0.95
    s.stamp(letters("HAUT", "wide", 2.6, 1.15), (0, top + 20.4, 9), TOP, 0.14, fill=0, bare=0.95)
    s.stamp(letters("1 CLIC 0,1 MRAD", "narrow", 2.0, 1.12), (0, top + 20.4, 2), TOP, 0.12, fill=0, bare=0.85)
    s.flutes(glass & round_ & s.box(z=(157, 184.5)), (0, 62, 170), Z, 34, 0.9, 0.42)
    s.flutes(s.part("eyecup") & round_ & s.box(z=(194.5, 207)), (0, 62, 200), Z, 48, 0.6, 0.4)
    s.flutes(glass & round_ & s.box(z=(-228, -219.5)), (0, 62, -225), Z, 90, 0.3)
    for k, text in enumerate(("5", "8", "12", "16", "20", "25")):
        a = math.radians(-70 + k * 24)
        out = np.array([math.sin(a), math.cos(a), 0])
        across = (0.0, 0.0, 1.0)
        s.stamp(letters(text, "wide", 3.0), tuple(np.array([0, 62, 138]) + out * 21.8), (across, (-math.cos(a), math.sin(a), 0.0)), 0.16,
                reach=1.6, fill=0, bare=1.0)
    s.stamp(letters("5-25 x 56", "wide", 4.6, 1.12), (-32.4, 62.0, -194), LEFT, 0.14, reach=4, fill=0, bare=0.95)
    s.stamp(letters("MANUFACTURE NATIONALE", "narrow", 2.2, 1.14), (-32.4, 56.6, -194), LEFT, 0.12, reach=4, fill=0, bare=0.85)
    for z0 in (-86.0, 83.0):
        for side in (-1, 1):
            for dz in (-7.0, 7.0):
                s.ring((side * 22.6, 67.5, z0 + dz), Y, 2.5, 0.3, 0.3, dirt=0.8)
                s.socket((side * 22.6, 67.5, z0 + dz), Y, 1.5, 5, 0.8)
        s.stamp(letters("34", "wide", 3.0), (0, 83.8, z0), TOP, 0.14, reach=3, fill=0, bare=0.85)

    # Bipod: notches of the inner legs, springs.
    for side in (-1, 1):
        inner = s.part("bipod") & s.box(z=(-295, -257), x=tuple(sorted((side * 21, side * 12))))
        s.ribs(inner, Z, 7.5, 0.9, 0.3, dirt=0.6)
    s.stamp(letters("AV", "wide", 4.0), (-12.5, -50.0, -418), LEFT, 0.2, fill=0, bare=0.8)

    # Grip, cheek piece, butt, magazine.
    s.ripple(0.8, 0.08, 8, s.of("polymer", "polymer_grip"))
    panel = fillet([(75, -66, 7), (108, -64, 10), (127, -132, 8), (87, -134, 8)])
    face = s.of("polymer_grip") & (np.abs(s.flat[:, 0]) > 0.3)
    s.emboss(face, panel, 2, 1, 0.4, 0.6, 0.45)
    s.ripple(1.3, 0.36, 9, face & (s.inside(panel, 2, 1) < -1.4))
    s.ribs(s.of("polymer_grip") & s.facing(-Z, 0.5), Y, 3.0, 0.45, 0.45)
    s.ribs(s.of("rubber") & s.facing(Z, 0.4) & s.box(z=(450, 480)), Y, 5.0, 0.9, 0.42, dirt=0.7)
    s.ripple(1.1, 0.09, 10, s.of("rubber"))
    s.stamp(letters("LONGINUS", "serif", 6.5, 1.3), (-17.4, 18.0, 318), LEFT, -0.3, 0.12, 5, fill=0, lip=0.35)
    mag = s.part("mag")
    for side in (-1, 1):
        wall = mag & (s.flat[:, 0] * side > 0.8)
        for z0, z1 in ((-105, -72), (-60, -27)):
            s.emboss(wall, fillet([(z0, -112, 4), (z1, -113, 4), (z1, -66, 4), (z0, -66, 4)]), 2, 1, -0.7, 0.8, 0.45)
        for k in range(5):
            s.ring((side * 13.8, -72 - k * 9.0, -22.6), (side, 0, 0), 1.5, 0.25, 0.4, dirt=0.9)
    s.stamp(letters("5", "wide", 6.0), (-13.8, -98, -66), LEFT, 0.2, fill=0.2, bare=0.6)

    # Burnt powder in the brake, heat along the barrel.
    s.tone[pipe] = np.clip(0.15 + step(-690, -606, z) * 0.55 + step(-600, -480, z) * 0.3 + 0.2 * s.field(6, 2, 12), 0, 1)[pipe]

    s.rub(1.1, steel | glass | s.of("alloy", "steel"))
    s.rub(1.15, paint, chip=2.2)
    s.rub(0.5, s.of("polymer", "polymer_grip", "rubber", "steel_bright", "brass", "copper"))
    s.polish(body & sides, Z, 0.26, 1)
    s.polish(body & ~sides, Z, 0.24, 2)
    s.polish(pipe, Z, 0.22, 3)
    s.polish(glass, Z, 0.16, 4)
    s.polish(mag, Y, 0.34, 5)
    s.polish(paint & s.box(z=(-300, -180)), Z, 0.20, 6)
    s.scratches(90, steel, Z, (6, 60), (0.04, 0.10), 0.03, seed=1, bare=0.7, spray=0.12)
    s.scratches(90, paint, None, (4, 34), (0.06, 0.16), 0.04, seed=2, bare=0.75)
    s.scratches(40, glass, None, (2, 14), (0.04, 0.10), 0.03, seed=3, bare=0.7)
    s.dents(80, steel | glass, (0.4, 1.4), 0.12, 1)
    s.dents(90, paint, (0.4, 1.6), 0.14, 2, 0.8)
    s.soil(1.0)
