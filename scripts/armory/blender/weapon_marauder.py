# MARAUDER — a 5.56 mm carbine in the AR-15 / M4 pattern: flat-top upper with
# its open dust cover and forward assist, lower with a flared magazine well,
# slotted free-float handguard, birdcage flash hider, folded back-up sights,
# grip, stock and 30-round magazine in flat dark earth, and a holographic
# sight with a thin hood: aiming, the player looks through 32 by 28 mm.
# Bore along z at the origin; the magazine stands under z = -0.026.
import math
import bpy
import numpy as np
import kit
from arms.fields import step
from kit import fillet, prism, box, cylinder, lathe, tube, boolean, union, intersect, join, move, rotate, empty, loft
from gunkit import mm, mirrored, picatinny, handle, finish
from relief import LEFT, REAR, RIGHT, TOP, X, Y, Z, drawing, letters

RAIL = 0.0310  # top of the Picatinny rail
WINDOW = 0.0690  # optical axis
MAG_TOP = (0.0, -0.016, -0.026)
MAG_TILT = 4.0
MAG_LENGTH, MAG_CURVE = 0.180, 0.95


def magazine_line(t):
    """Middle of the magazine at a share of its length (y, z)."""
    y = -t * MAG_LENGTH
    return y, -(y * y) / (2 * MAG_CURVE)


def magazine_frame(t):
    """The seated magazine at that point: middle, way down, way across, as
    (y, z) in mm."""
    c, s = math.cos(math.radians(MAG_TILT)), math.sin(math.radians(MAG_TILT))
    turn = lambda v: np.array([v[0] * c - v[1] * s, v[0] * s + v[1] * c])
    y, z = magazine_line(t)
    down = np.array([-1.0, y / MAG_CURVE])
    down /= np.linalg.norm(down)
    return (turn((y, z)) + MAG_TOP[1:]) * 1000, turn(down), turn((-down[1], down[0]))


def upper():
    body = prism("upper", mirrored([(13.4, -16.5), (15.2, -11, 3), (15.2, 8, 7), (11.0, 17.5, 3), (11.0, 22.5)]),
                 -0.0660, 0.1310, "z")
    boolean(body, [
        # Ejection port, open to the carrier.
        prism("c", mm([(-47, -6.5, 2.5), (16, -6.5, 2.5), (16, 9.5, 2.5), (-47, 9.5, 2.5)]), 0.0050, 0.05, "x"),
        cylinder("c", 0.0128, -0.0500, 0.1050, (0, 0), 32),
        # The rear drops to the charging handle.
        prism("c", mm([(118, 26), (140, 26), (140, 15.5), (126, 15.5, 2)]), -0.03, 0.03, "x"),
    ])
    finish(body, 0.0008)
    deflector = prism("deflector", mm([(17, -6, 2), (36, -3, 4), (36, 6, 4), (22, 12.5, 3), (17, 11)]), 0.0125, 0.0212, "x")
    intersect(deflector, prism("c", mm([(10, 15), (20.0, 20.5, 4), (20.8, 27, 6), (14.5, 40), (10, 40)]), -0.02, 0.03, "y"))
    boss = cylinder("fa", 0.0078, 0.0620, 0.0985, (0.0150, 0.0035), 26)
    knob = lathe("fa_knob", [(0, 0.0975), (0.0050, 0.0975), (0.0050, 0.1015), (0.0072, 0.1020), (0.0078, 0.1030),
                             (0.0078, 0.1110), (0.0070, 0.1125), (0, 0.1125)], (0.0165, 0.0035), 22)
    rotate(boss, -9, "y", (0.0150, 0.0035, 0.0985))
    # Dust cover, sprung open under the port, and its hinge.
    cover = prism("cover", mm([(-46, -8.8, 1.5), (15, -8.8, 1.5), (15, -25.5, 3), (-46, -25.5, 3)]), 0.0170, 0.0186, "x")
    rotate(cover, 7, "z", (0.0170, -0.0088, 0))
    hinge = cylinder("hinge", 0.0015, -0.0500, 0.0190, (0.0168, -0.0084), 10)
    for ob, width in ((deflector, 0.0010), (boss, 0.0005), (knob, 0.0005), (cover, 0.0005), (hinge, 0.0002)):
        finish(ob, width)
    # Back-up sight, folded flat: its leaf runs forward under the main sight.
    foot = prism("bus", mm([(102, 26), (118.5, 26), (118.5, 32.5, 1.5), (113, 37.2, 3), (102, 37.2, 1)]), -0.0124, 0.0124, "x")
    boolean(foot, [box("c", -0.0084, 0.0084, 0.0335, 0.05, 0.09, 0.1125)])
    leaf = prism("bus_leaf", mm([(-7.9, 111.5), (7.9, 111.5), (7.9, 101, 3), (5.0, 96, 2), (5.0, 88), (-5.0, 88), (-5.0, 96, 2),
                                 (-7.9, 101, 3)]), 0.0338, 0.0370, "y")
    pin = lathe("bus_pin", [(0, -0.0140), (0.0022, -0.0140), (0.0027, -0.0135), (0.0027, 0.0135), (0.0022, 0.0140), (0, 0.0140)],
                (0.0338, 0.1078), 16, axis="x")
    for ob, width in ((foot, 0.0008), (leaf, 0.0006), (pin, 0.0004)):
        finish(ob, width)
    rail = picatinny("rail", -0.0655, 0.1175, RAIL, 0.0205)
    return [body, deflector, boss, knob, cover, hinge, foot, leaf, pin, rail]


def lower():
    body = prism("lower", mm([(-60, -16.5), (131, -16.5), (131, -22, 3), (124, -33.5, 6), (68, -35.5, 3), (8, -35.5),
                              (-60, -35.5)]), -0.0113, 0.0113, "x")
    # Magazine well, flared at the mouth.
    well = prism("well", mm([(-62, -17.2), (7.0, -17.2), (7.6, -61.0), (-64.6, -63.5)]), -0.0144, 0.0144, "x")
    lip = prism("lip", mm([(-64.8, -57.5), (7.9, -55.5), (9.5, -62.5, 2), (-67.0, -65.6, 2)]), -0.0156, 0.0156, "x")
    union(body, [well, lip])
    # Hoop that holds the buffer tube, and its web.
    hoop = cylinder("hoop", 0.0172, 0.1190, 0.1312, (0, 0), 34)
    web = prism("web", mm([(92, -17), (131, -17), (131, -4), (118, -4, 6)]), -0.0148, 0.0148, "x")
    # Raised ring around the magazine release, on the right.
    fence = prism("fence", mm([(6, -20.5, 3), (30, -20.5, 5), (30, -29, 5), (24, -34, 4), (6, -34, 3)]), 0.0100, 0.0143, "x")
    union(body, [hoop, web, fence])
    boolean(body, [
        box("c", -0.0123, 0.0123, -0.09, -0.0100, -0.0575, 0.0022, r=0.0015),
        prism("c", mm([(10, -24, 3), (26, -24, 4), (26, -31, 4), (10, -31, 3)]), 0.0122, 0.02, "x"),
        cylinder("c", 0.0150, 0.10, 0.14, (0, 0), 34),
    ])
    finish(body, 0.0009)
    guard = prism("guard", mm([(7, -52), (7, -59.5, 2), (20, -62.8, 8), (52, -62.8, 8), (69, -50, 4), (69, -36), (62, -36),
                               (62, -47, 4), (49, -59.2, 6), (22, -59.2, 6), (12, -52)]), -0.0054, 0.0054, "x")
    finish(guard, 0.0009)
    return [body, guard]


def controls():
    paddle = prism("paddle", mm([(3, -9.5, 2), (16, -9.5, 2), (16, -19, 2), (12, -21, 1), (12, -31, 2), (6, -31, 2),
                                 (6, -21, 1), (3, -19, 2)]), -0.0172, -0.0140, "x")
    rotate(paddle, -4, "z", (-0.0140, -0.0250, 0))
    button = prism("button", mm([(12.5, -24.8, 2), (22.5, -24.8, 2), (22.5, -30.2, 2), (12.5, -30.2, 2)]), 0.0110, 0.0150, "x")
    lever = prism("selector", mm([(70, -20.5, 4), (76, -18.5, 5), (82, -20.5, 4), (95, -24.0, 2), (95, -28.5, 2),
                                  (80, -29.5, 4), (71, -29, 4)]), -0.0150, -0.0124, "x")
    hub = cylinder("hub", 0.0058, -0.0142, -0.0110, (-0.0245, 0.0760), 22, axis="x")
    stub = cylinder("hub", 0.0050, 0.0110, 0.0124, (-0.0245, 0.0760), 20, axis="x")
    parts = [paddle, button, lever, hub, stub]
    for z, y in ((-0.0525, -0.0232), (0.1080, -0.0232)):
        parts.append(lathe("pin", [(0, -0.0162 if z < 0 else -0.0128), (0.0042, -0.0162 if z < 0 else -0.0128),
                                   (0.0046, -0.0110), (0.0046, 0.0128), (0, 0.0128)], (y, z), 18, axis="x"))
    for ob in parts:
        finish(ob, 0.0005)
    ob = join(parts, "controls")
    kit.set_material(ob, "steel")
    return ob


def furniture():
    grip = handle("grip", (
        (-0.0300, 0.0690, 0.1190, 0.0116, 0.0045, 0.0070), (-0.0360, 0.0695, 0.1180, 0.0126, 0.0060, 0.0085),
        (-0.0440, 0.0712, 0.1140, 0.0136, 0.0070, 0.0100), (-0.0560, 0.0755, 0.1150, 0.0142, 0.0080, 0.0110),
        (-0.0700, 0.0815, 0.1210, 0.0145, 0.0080, 0.0110), (-0.0880, 0.0890, 0.1300, 0.0148, 0.0080, 0.0110),
        (-0.1060, 0.0970, 0.1395, 0.0150, 0.0080, 0.0110), (-0.1200, 0.1025, 0.1470, 0.0150, 0.0080, 0.0100),
        (-0.1270, 0.1045, 0.1500, 0.0147, 0.0075, 0.0090), (-0.1300, 0.1070, 0.1470, 0.0128, 0.0060, 0.0070)))
    finish(grip, 0.0010, angle=40)
    kit.set_material(grip, "polymer_tan")

    stock = prism("stock", mm([(236, -20, 3), (236, 17, 5), (246, 21, 6), (394, 21, 5), (404, 16, 4), (404, -101, 5),
                               (393, -104, 6), (380, -98, 9), (262, -39, 10), (246, -35, 5)]), -0.0190, 0.0190, "x")
    intersect(stock, prism("c", mirrored([(11.5, -110), (12.0, -34, 14), (18.6, -14, 12), (18.6, 9, 12), (9, 21.5, 6)]),
                           0.2, 0.5, "z"))
    boolean(stock, [
        prism("c", mm([(292, -27, 4), (384, -27, 5), (384, -84, 6), (300, -42, 6)]), -0.03, 0.03, "x"),
        cylinder("c", 0.0151, 0.20, 0.38, (0, 0), 34),
    ])
    finish(stock, 0.0014, 1)
    latch = prism("latch", mm([(258, -30, 3), (290, -30.5, 3), (290, -37, 2), (274, -41, 3), (258, -37, 3)]), -0.0082, 0.0082, "x")
    finish(latch, 0.0009)
    kit.set_material(stock, "polymer_tan")
    kit.set_material(latch, "polymer")
    pad = prism("butt", mm([(403, 20, 3), (411, 19, 5), (416, 0, 40), (415, -60, 40), (409, -107, 6), (400, -107, 4),
                            (403, -100)]), -0.0170, 0.0170, "x")
    intersect(pad, prism("c", mirrored([(11.8, -108, 7), (13.0, -60, 40), (17.0, -10, 30), (15.0, 21, 9)]), 0.38, 0.43, "z"))
    finish(pad, 0.0018, 1)
    kit.set_material(pad, "rubber")

    buffer = cylinder("tube", 0.0147, 0.1310, 0.3880, (0, 0), 34)
    plate = prism("plate", mirrored([(12, -21, 4), (17.6, -8, 9), (17.6, 8, 9), (12, 17.6, 6)]), 0.1310, 0.1345, "z")
    nut = cylinder("nut", 0.0184, 0.1345, 0.1455, (0, 0), 34)
    boolean(nut, [join([rotate(box("c", -0.0032, 0.0032, 0.0158, 0.03, 0.1410, 0.1500), 60 * i, "z") for i in range(6)], "c")])
    for ob, width in ((buffer, 0.0004), (plate, 0.0006), (nut, 0.0005)):
        finish(ob, width)
    return [buffer, plate, nut]


def handguard():
    body = prism("handguard", mirrored([(10.5, -27), (19.4, -18.5), (19.4, 12.5), (14.5, 20.8)]), -0.3460, -0.0640, "z")
    # The muzzle end is cut back under the barrel.
    boolean(body, [cylinder("c", 0.0150, -0.40, 0.0, (0, 0), 30),
                   prism("c", mm([(-360, -40), (-336, -40), (-344, 10), (-344, 40), (-360, 40)]), -0.05, 0.05, "x")])
    slots = []
    for i in range(6):
        z = -0.0925 - i * 0.040
        for s in (-1, 1):
            slots.append(prism("c", mm([(z * 1000 - 16, -6.5, 3.5), (z * 1000 + 16, -6.5, 3.5), (z * 1000 + 16, 0.5, 3.5),
                                        (z * 1000 - 16, 0.5, 3.5)]), *sorted((s * 0.0145, s * 0.03)), "x"))
        slots.append(prism("c", mm([(-3.5, z * 1000 - 16, 3.5), (3.5, z * 1000 - 16, 3.5), (3.5, z * 1000 + 16, 3.5),
                                    (-3.5, z * 1000 + 16, 3.5)]), -0.04, -0.0200, "y"))
    boolean(body, [join(slots, "c")])
    finish(body, 0.0008)
    rail = picatinny("rail", -0.3435, -0.0665, RAIL, 0.0195)
    foot = prism("bus", mm([(-341, 26), (-316, 26), (-316, 36.5, 1.5), (-336, 36.5, 1.5), (-341, 34.5, 1)]), -0.0125, 0.0125, "x")
    leaf = prism("bus_leaf", mm([(-333, 33), (-300, 32.5, 1), (-300, 38.0, 1.5), (-331, 40.0, 1.5), (-334, 38, 1.5)]),
                 -0.0070, 0.0070, "x")
    for ob in (foot, leaf):
        finish(ob, 0.0006)
    stop = prism("hand_stop", mm([(-322, -26), (-268, -26), (-268, -29, 2), (-288, -31, 8), (-303, -45, 5), (-313, -46, 4),
                                  (-322, -31, 4)]), -0.0088, 0.0088, "x")
    finish(stop, 0.0016, 1)
    kit.set_material(stop, "polymer_tan")
    return [body, rail, foot, leaf]


def barrel():
    tube_ = tube("barrel", 0.0094, 0.0029, -0.3740, -0.0660, (0, 0), 30)
    gas = box("gas", -0.0095, 0.0095, -0.0115, 0.0150, -0.2600, -0.2400, r=0.003)
    washer = cylinder("washer", 0.0106, -0.3735, -0.3700, (0, 0), 30)
    hider = lathe("hider", [(0, -0.3735), (0.0098, -0.3735), (0.0110, -0.3750), (0.0110, -0.4140), (0.0098, -0.4160),
                            (0.0068, -0.4160), (0.0062, -0.4145), (0.0062, -0.3800), (0, -0.3800)], (0, 0), 34)
    boolean(hider, [join([rotate(prism("c", mm([(-1.7, -411, 1.6), (1.7, -411, 1.6), (1.7, -384, 1.6), (-1.7, -384, 1.6)]),
                                       0.004, 0.02, "y"), a, "z") for a in (-100, -50, 0, 50, 100)], "c")])
    for ob in (tube_, gas, washer, hider):
        finish(ob, 0.0004)
    ob = join([tube_, gas, washer, hider], "muzzle")
    kit.set_material(ob, "steel_dark")
    return ob


def optic():
    """Holographic sight: a thin bent hood over a flat housing, on a low
    quick-release mount."""
    mount = prism("mount", mirrored([(11.2, 28.3), (11.2, 24.6), (13.4, 24.6, 1), (15.0, 29.5, 2), (15.0, 40, 1)]), 0.0330, 0.0930, "z")
    boolean(mount, [prism("c", mirrored([(11.2, 20), (11.2, 28.3), (8.4, 31.1)]), 0.03, 0.10, "z"),
                    # Two clamps, daylight over the rail between them.
                    prism("c", mm([(52, 20), (75, 20), (75, 34.5, 3), (52, 34.5, 3)]), -0.03, 0.03, "x")])
    lever = prism("lever", mm([(38, 28.0, 2.5), (44, 34.0, 3), (80, 33.2, 3), (91, 28.8, 2), (89, 25.6, 2), (44, 25.0, 3)]),
                  -0.0184, -0.0152, "x")
    pivot = lathe("pivot", [(0, -0.0198), (0.0034, -0.0198), (0.0040, -0.0192), (0.0040, -0.0150), (0, -0.0150)], (0.0295, 0.0455), 20,
                  axis="x")
    nuts = [lathe("nut", [(0, 0.0200), (0.0036, 0.0200), (0.0042, 0.0194), (0.0042, 0.0148), (0, 0.0148)], (0.0290, z), 6, axis="x")
            for z in (0.0425, 0.0840)]
    # The hood: 2.4 mm of bent sheet, open toward the eye.
    hood = prism("hood", mirrored([(18.6, 44.0, 1), (18.6, 78.0, 4.5), (13.0, 84.2, 4.5)]), 0.0280, 0.0820, "z")
    boolean(hood, [prism("c", mirrored([(16.2, 40), (16.2, 77.0, 3.5), (11.9, 81.8, 3.5)]), 0.0, 0.2, "z")])
    intersect(hood, prism("c", mm([(28, 40), (28, 61, 14), (37.5, 85), (71, 85, 5), (82, 71, 14), (82, 40)]), -0.03, 0.03, "x"))
    cap = lathe("cap", [(0, 0.0170), (0.0086, 0.0170), (0.0086, 0.0186), (0.0092, 0.0192), (0.0092, 0.0242), (0.0084, 0.0252),
                        (0, 0.0252)], (0.0462, 0.0345), 28, axis="x")
    boolean(cap, [box("c", 0.0243, 0.04, 0.0454, 0.0470, 0.0270, 0.0420)])
    metal = [mount, lever, pivot, *nuts, hood, cap]
    for ob, width in zip(metal, (0.0007, 0.0007, 0.0004, 0.0004, 0.0004, 0.0006, 0.0005)):
        finish(ob, width)
    body = join(metal, "optic")
    kit.set_material(body, "alloy")

    # Electronics and battery box, in black polymer.
    house = prism("house", mm([(23, 39, 1.5), (23, 49.5, 4), (28.5, 53.5, 3), (96.5, 53.5, 3), (101, 48.5, 2.5), (101, 39, 1.5)]),
                  -0.0174, 0.0174, "x")
    finish(house, 0.0012)
    frame = prism("frame", mirrored([(16.4, 52.8), (16.4, 77.2), (12.0, 82.0)]), 0.0690, 0.0712, "z")
    boolean(frame, [prism("c", mirrored([(15.4, 54.5, 1.5), (15.4, 76.6, 3.2), (11.4, 80.9, 3.2)]), 0.0, 0.2, "z")])
    finish(frame, 0.0004)
    kit.set_material(join([house, frame], "house"), "polymer")
    keys = [prism("key", mm([(x - 5.4, 42.2, 2.2), (x + 5.4, 42.2, 2.2), (x + 5.4, 48.0, 2.2), (x - 5.4, 48.0, 2.2)]),
                  0.1005, 0.1026, "z") for x in (-7.2, 7.2)]
    for ob in keys:
        finish(ob, 0.0009)
    kit.set_material(join(keys, "keys"), "rubber")

    pane = mirrored([(16.3, 53.0), (16.3, 77.1), (11.95, 81.9)])
    for name, z, material in (("holo_front_glass", 0.0405, "glass"), ("holo_window", 0.0700, "lens")):
        glass = prism(name, pane, z - 0.0004, z + 0.0004, "z")
        finish(glass, 0.0, 1, weighted_normals=False)
        kit.set_material(glass, material)
        if material == "lens":
            glass["reticle"] = "holo"


def magazine():
    sections = []
    count = 11
    for i in range(count + 1):
        y, z = magazine_line(i / count)
        half = 0.0112 if i else 0.0100
        outline = fillet([(-half, -0.0305), (half, -0.0305), (half, 0.0305), (-half, 0.0305)], 0.0035, 3)
        sections.append([(px, y, z + pz) for px, pz in outline])
    body = loft("mag_body", sections)
    finish(body, 0.0008, weighted_normals=False)
    y, z = magazine_line(1)
    pad = prism("mag_pad", mm([(z * 1000 - 36, y * 1000 + 3, 2), (z * 1000 + 33, y * 1000 + 3, 2), (z * 1000 + 33, y * 1000 - 8, 3),
                               (z * 1000 - 32, y * 1000 - 9, 3), (z * 1000 - 37, y * 1000 - 4, 2)]), -0.0142, 0.0142, "x")
    rotate(pad, -math.degrees(MAG_LENGTH / MAG_CURVE) * 0.8, "x", (0, y, z))
    finish(pad, 0.0013, 1)
    case = lathe("case", [(0, 0.0240), (0.0045, 0.0240), (0.0048, 0.0235), (0.0048, 0.0225), (0.0042, 0.0215),
                          (0.0048, 0.0200), (0.0046, -0.0120), (0.0033, -0.0160), (0.0032, -0.0205), (0, -0.0205)],
                 (0, -0.0040), 24)
    bullet = lathe("bullet", [(0, -0.0200), (0.0028, -0.0200), (0.0028, -0.0250), (0.0023, -0.0305), (0.0014, -0.0345),
                              (0.0004, -0.0372), (0, -0.0374)], (0, -0.0040), 24)
    finish(case, 0.0003)
    finish(bullet, 0.0, 1, weighted_normals=False)
    lips = box("mag_lips", -0.0085, 0.0085, -0.0010, 0.0030, 0.0020, 0.0290, r=0.001)
    finish(lips, 0.0004)
    shell = join([body, pad, lips], "mag")
    kit.set_material(shell, "polymer_tan")
    kit.set_material(case, "brass")
    kit.set_material(bullet, "copper")
    case.name, bullet.name = "mag_round_case", "mag_round_bullet"
    for ob in (shell, case, bullet):
        rotate(ob, MAG_TILT, "x")
        move(ob, *MAG_TOP)
    return [shell, case, bullet]


def build():
    root = empty("marauder", extras={"weapon": "marauder"})
    top = join(upper(), "upper")
    bottom = join([*lower(), *furniture()], "lower")
    front = join(handguard(), "handguard")
    for ob in (top, bottom, front):
        kit.set_material(ob, "alloy")
    controls()
    barrel()
    optic()

    # Charging handle: a bar under the rail and a latch swept back on each
    # side, the pieces nearest to the eye.
    bar = prism("bar", mm([(118, 16.5), (139, 16.5), (139, 24.6, 2), (118, 24.6)]), -0.0064, 0.0064, "x")
    middle = prism("middle", mm([(-8.0, 130.6, 1), (8.0, 130.6, 1), (8.0, 140.6, 2.5), (-8.0, 140.6, 2.5)]), 0.0158, 0.0254, "y")
    wings = [prism("wing", mm([(s * x, *r) for x, *r in ((6.5, 131.4), (15.5, 127.4, 4), (24.6, 125.2, 3), (27.4, 129.6, 2.4),
                                                         (26.2, 136.8, 3.4), (17.0, 139.6, 8), (6.5, 140.2))]), 0.0168, 0.0246, "y")
             for s in (-1, 1)]
    for ob, width in ((bar, 0.0008), (middle, 0.0011), (wings[0], 0.0012), (wings[1], 0.0012)):
        finish(ob, width)
    charging = join([bar, middle, *wings], "charging")
    kit.set_material(charging, "alloy")
    kit.part("charging_handle", charging, (0, 0.020, 0.130), root, {"part": "charging_handle"})

    carrier = lathe("carrier", [(0, -0.0480), (0.0086, -0.0480), (0.0092, -0.0470), (0.0092, -0.0400), (0.0078, -0.0395),
                                (0.0078, -0.0350), (0.0118, -0.0345), (0.0124, -0.0335), (0.0124, 0.0980), (0, 0.0980)],
                    (0, 0), 30)
    finish(carrier, 0.0004)
    kit.set_material(carrier, "steel_bright")
    kit.part("bolt", carrier, (0, 0, 0), root, {"part": "bolt"})
    trigger = prism("trigger", mm([(42.5, -34), (50, -34), (49, -44, 8), (46.5, -53, 4), (42.0, -57.0, 2), (39.6, -55.5, 1.5),
                                   (43.5, -47, 8)]), -0.0033, 0.0033, "x")
    finish(trigger, 0.0006)
    kit.set_material(trigger, "steel")
    kit.part("trigger", trigger, (0, -0.0320, 0.0460), root, {"part": "trigger"})
    kit.part("magazine", magazine(), MAG_TOP, root,
             {"part": "magazine", "axis": [0, -math.cos(math.radians(MAG_TILT)), -math.sin(math.radians(MAG_TILT))]})

    empty("socket_muzzle", (0, 0, -0.418), root)
    empty("socket_eject", (0.017, 0.002, -0.012), root)
    empty("socket_sight_rear", (0, WINDOW, 0.082), root)
    empty("socket_sight_front", (0, WINDOW, 0.030), root)
    empty("socket_reticle", (0, WINDOW, 0.0700), root)
    for ob in list(bpy.context.scene.objects):
        if ob.parent is None and ob is not root:
            ob.parent = root
    return root, {"ao": 0.02, "uv_tile": 0.035, "meta": {"class": "rifle"}}


def surface(s):
    x, y, z = s.p.T
    sides = np.abs(s.flat[:, 0]) > 0.85
    alloy, tan, steel = s.of("alloy"), s.of("polymer_tan"), s.of("steel", "steel_dark")
    low, top, front = s.part("lower"), s.part("upper"), s.part("handguard")
    optics, house = s.part("optic"), s.part("house")
    # Forged, shot-peened and anodised; extruded handguard.
    s.ripple(9, 0.012, 1, top | low)
    s.ripple(0.55, 0.055, 2, alloy)
    s.lines(Z, 0.6, 0.02, 3, front, 60)
    s.ripple(0.7, 0.05, 4, steel)
    s.lines(np.array([1, 0.4, 0]), 0.7, 0.05, 5, s.part("muzzle") & s.box(z=(-420, -346)), 8)
    s.lines(np.array([1, 0.4, 0]), 0.5, 0.04, 6, s.part("carrier"), 12)
    s.ripple(0.8, 0.08, 7, tan)

    # Maker's marks on the magazine well, inspector's on the right.
    s.stamp(letters("MARAUDER", "wide", 4.0, 1.22), (-14.4, -29.6, -28.5), LEFT, 0.22, fill=0.1, bare=0.95)
    s.stamp(letters("CAL. 5,56 x 45 MM", "narrow", 2.6, 1.14), (-14.4, -36.4, -28.5), LEFT, 0.16, fill=0.15, bare=0.85)
    s.stamp(letters("MANUFACTURE NATIONALE", "narrow", 2.2, 1.14), (-14.4, -41.2, -28.5), LEFT, 0.15, fill=0.15, bare=0.8)
    s.stamp(letters("PAVILLON 13", "narrow", 2.2, 1.14), (-14.4, -45.2, -28.5), LEFT, 0.15, fill=0.15, bare=0.8)
    s.stamp(letters("N° M13 0417", "arial", 3.0, 1.1), (-14.4, -51.5, -28.5), LEFT, 0.18, fill=0.2, bare=0.7)
    s.stamp(letters("13", "serif", 11, 0.92), (14.4, -38.0, -31), RIGHT, 0.3, 0.1, fill=0.2, bare=0.75)
    s.ring((14.4, -38.0, -31), X, 9.4, 0.7, 0.25)
    for i, sign in enumerate(("N", "13", "V")):
        s.stamp(letters(sign, "serif", 2.4), (14.4, -23.5, -8 - i * 5.0), RIGHT, 0.2, turn=(-7, 5, 10)[i], fill=0.7)
        s.ring((14.4, -23.5, -8 - i * 5.0), X, 2.0, 0.2, 0.15)
    s.stamp(letters("ZK 8", "arial", 3.4, 1.1), (15.2, -2.0, 112), RIGHT, -0.25, 0.12, fill=0, lip=0.5)
    for text, dz, dy in (("SÛR", -9.0, 5.0), ("1", 0.0, 8.6), ("R", 9.0, 5.0)):
        s.stamp(letters(text, "wide", 2.2), (-11.3, -24.5 + dy * 0.9, 76 + dz), LEFT, 0.18, reach=4, fill=0, bare=0.95)
    # Hammer and trigger pins, machining around them.
    for at in ((-21.5, 31.0), (-26.5, 51.0)):
        for side in (-1, 1):
            s.ring((side * 11.3, *at), (side, 0, 0), 1.9, 0.25, 0.2, dome=0.08, dirt=0.8)
    s.ribs(low & s.facing(-Z, 0.8) & s.box(z=(-68, -58), y=(-60, -24)), Y, 2.2, 0.4)
    s.groove([(-15.6, -56.8, -64), (-15.6, -55.4, 7)], 0.4, 0.12)
    s.groove([(-15.2, -13.2, -65), (-15.2, -13.2, 130)], 0.45, 0.2, dirt=0.4)
    s.groove([(15.2, -13.2, 40), (15.2, -13.2, 130)], 0.45, 0.2, dirt=0.4)
    s.flutes(top & s.box(z=(103, 111), x=(8, 26), y=(-6, 13)) & (np.abs(s.flat[:, 2]) < 0.5), (16.5, 3.5, 107), Z, 24, 0.35)
    s.ribs(s.part("controls") & s.box(x=(-19, -13), z=(2, 17), y=(-20, -9)), Y, 1.4, 0.3)
    s.ribs(s.part("controls") & s.box(x=(13, 16), z=(12, 23)), Z, 1.3, 0.25)
    s.ribs(s.part("controls") & s.box(x=(-16, -14), z=(86, 96)), Z, 1.5, 0.3)
    # Charging handle: serrated latches, their pins, the maker's roundel.
    charging = s.part("charging")
    s.ribs(charging & (np.abs(x) > 17.5) & (np.abs(s.flat[:, 1]) < 0.5), X * 0.5 + Z, 1.5, 0.32)
    for side in (-1, 1):
        s.ring((side * 11.6, 24.6, 134.6), Y, 1.5, 0.25, 0.2, dome=0.08, dirt=0.8)
        s.groove([(side * 8.1, 24.7, 130), (side * 8.1, 24.7, 141)], 0.4, 0.2, facing=Y)
    s.ring((0, 25.4, 135.6), Y, 3.4, 0.35, 0.2)
    s.stamp(letters("13", "serif", 3.0, 0.95), (0, 25.4, 135.6), TOP, 0.18, fill=0.2, bare=0.8)
    # Bolt carrier in the port: extractor and its pin, gas vents.
    s.groove([(8.6, 2.6, -47), (12.1, 2.6, -28), (12.1, -1.6, -28), (8.6, -1.6, -47)], 0.5, 0.3, 3, dirt=0.8)
    s.ring((12.2, 0.5, -31.5), X, 1.1, 0.25, 0.15, dirt=0.8)
    for z0 in (-14.0, -7.5):
        s.ring((12.2, 1.5, z0), X, 1.5, 0.35, 0.3, dirt=0.9)
    for i in range(4):
        s.ring((14.0, -17.0, -38 + i * 15), X, 1.0, 0.25, 0.12)

    # Rail numbers, on every other lug; handguard screws and name.
    for k, z0 in enumerate(np.arange(-54, 10, 20)):
        s.stamp(letters(f"T{2 * k + 2}", "narrow", 2.0, 1.1), (4.2, 31.0, z0), TOP, 0.12, fill=0, bare=0.8)
    for k, z0 in enumerate(np.arange(-82, -310, -20)):
        s.stamp(letters(str(2 * k + 2), "narrow", 2.0, 1.1), (4.8, 31.0, z0), TOP, 0.12, fill=0, bare=0.8)
    for side in (-1, 1):
        for z0 in (-70.0, -76.5):
            s.socket((side * 19.4, -13.0, z0 + 0.5), (side, 0, 0), 1.7, 6, 0.6)
    s.stamp(letters("RIS-13", "wide", 2.6, 1.15), (-19.4, 7.0, -83), LEFT, 0.15, fill=0, bare=0.85)

    # Sight: labels, screws, adjusters, arrows on the keys. Fine ridges on
    # the floor of the hood and black walls keep the torch out of the glass.
    s.stamp(letters("HOLO 13", "wide", 3.2, 1.15), (-17.4, 46.6, 91.0), LEFT, 0.12, fill=0, bare=0.9, scale=0.8)
    s.stamp(letters("LASER CLASSE 2", "narrow", 1.9, 1.12), (-17.4, 42.4, 74), LEFT, 0.10, fill=0, bare=0.75)
    s.stamp(letters("MODELE 87   68 MOA", "narrow", 2.0, 1.12), (17.4, 42.2, 72), RIGHT, 0.10, fill=0, bare=0.75)
    s.stamp(letters("CR 123", "narrow", 2.0, 1.1), (17.4, 51.0, 91), RIGHT, 0.10, fill=0, bare=0.7)
    for side in (-1, 1):
        for z0 in (35.5 if side < 0 else 50.0, 75.5):
            s.socket((side * 18.6, 48.6, z0), (side, 0, 0), 1.9, 6, 0.7)
            s.ring((side * 18.6, 48.6, z0), (side, 0, 0), 3.1, 0.3, 0.2)
        s.groove([(side * 18.6, 54.6, 30), (side * 18.6, 54.6, 81)], 0.35, 0.18, facing=(side, 0, 0))
    for z0 in (86.0, 94.0):
        s.ring((17.4, 46.2, z0), X, 2.4, 0.35, 0.25, dirt=0.8)
        s.groove([(17.4, 46.2 - 1.3, z0 - 1.3), (17.4, 46.2 + 1.3, z0 + 1.3)], 0.6, 0.3, facing=X, dirt=0.9)
    s.flutes(optics & s.box(x=(19.0, 25), y=(36, 57), z=(24, 45)) & (np.abs(s.flat[:, 0]) < 0.4), (22, 46.2, 34.5), X, 30, 0.35)
    s.ribs(optics & s.box(x=(-19, -15), z=(80, 92), y=(24, 34)), Z, 1.6, 0.35)
    s.ribs(house & s.facing(Y) & s.box(x=(-15.5, 15.5), z=(30, 81)), Z, 1.6, 0.25, 0.5, dirt=0.3)
    arrow = drawing(lambda a, b: (b > -1.2) * (np.abs(a) < (1.3 - b) * 0.72) * 1.0, 5, 4)
    for sx, turn in ((-7.2, 180), (7.2, 0)):
        s.stamp(arrow, (sx, 45.1, 102.6), REAR, 0.25, 0.1, turn=turn, fill=0, bare=0.55, lip=0.3)
    s.stamp(letters("N° 10313", "narrow", 1.9, 1.1), (0, 50.6, 99.2), REAR, 0.10, reach=3, fill=0, bare=0.75)
    lining = optics & s.box(y=(53.6, 90)) & ((s.flat[:, 0] * x + np.clip(s.flat[:, 1], -1, 1) * (y - 66)) < -4)
    s.tone[lining | (house & s.facing(Y) & s.box(z=(30, 81)))] = 0.15

    # Grip: rough panels, moulded roundel; stock: ribs and the size mark.
    grip = tan & s.box(z=(60, 160), y=(-135, -28))
    panel = fillet([(77, -52, 5), (108, -52, 9), (139, -118, 8), (106, -118, 7)])
    rim = s.inside(panel, 2, 1)
    flank = grip & (np.abs(s.flat[:, 0]) > 0.3)
    s.emboss(flank, panel, 2, 1, 0.4, 0.6, 0.45)
    s.checker(flank & (rim < -1.6) & (np.hypot(z - 101, y + 73) > 7.4), Y + Z * 0.47, Z - Y * 0.47, 2.1, 0.5, 30, 0.2)
    s.ribs(grip & s.facing(-Z, 0.5) & s.box(x=(-8, 8), y=(-120, -56)), Y, 2.6, 0.4, 0.45)
    s.ribs(grip & s.facing(Z, 0.5) & s.box(x=(-8, 8), y=(-120, -56)), Y, 2.6, 0.4, 0.45)
    for side, frame in ((-1, LEFT), (1, RIGHT)):
        s.ring((side * 14.5, -73, 101), (side, 0, 0), 6.8, 0.5, 0.3, 4)
        s.stamp(letters("13", "serif", 6.0, 0.95), (side * 14.5, -73, 101), frame, -0.3, 0.12, 4, fill=0, lip=0.3)
        s.groove([(side * 12.0, -30, 286), (side * 12.0, -88, 392)], 1.2, 0.35, 4, dirt=0.4)
        s.ring((side * 12.0, -90, 392), (side, 0, 0), 4.6, 0.6, 0.5, 4, dirt=0.8)
        for k in range(5):
            s.groove([(side * 18.6, 4.5 - k * 4.4, 330), (side * 18.6, 4.5 - k * 4.4, 392)], 1.0, 0.45, 3, dirt=0.5)
    s.stamp(letters("CROSSE MLE 87", "narrow", 2.4, 1.12), (-18.6, -2.0, 290), LEFT, -0.14, reach=4, fill=0, lip=0.2)
    s.ribs(s.of("rubber") & s.facing(Z, 0.4) & s.box(z=(398, 420)), Y, 4.6, 0.8, 0.42, dirt=0.7)
    s.ripple(1.0, 0.08, 8, s.of("rubber"))

    # Magazine: smooth above, ribbed below, a raised lozenge between.
    mag = s.part("mag")
    for t0, t1, depth in ((0.10, 0.40, 0.35), (0.50, 0.95, 0.35)):
        (a, _, ga), (b, _, gb) = magazine_frame(t0), magazine_frame(t1)
        rim = [tuple(p[::-1]) + (4,) for p in (a - ga * 24, a + ga * 24, b + gb * 24, b - gb * 24)]
        s.emboss(mag & sides, fillet(rim), 2, 1, depth, 0.7, 0.4)
    for t in np.arange(0.545, 0.94, 0.052):
        middle, down, across = magazine_frame(t)
        ends = [tuple((middle + across * w)[::-1]) for w in (-20, 20)]
        for side in (-1, 1):
            s.groove([(side * 11.2, ends[0][1], ends[0][0]), (side * 11.2, ends[1][1], ends[1][0])], 2.6, 0.55,
                     facing=(side, 0, 0), dirt=0.55)
    middle, _, _ = magazine_frame(0.24)
    s.stamp(letters("30", "wide", 7.0, 1.05), (-11.2, middle[0], middle[1] + 9), LEFT, -0.3, 0.15, fill=0, lip=0.3)
    s.stamp(letters("5,56 x 45", "narrow", 3.0, 1.12), (-11.2, middle[0], middle[1] - 9), LEFT, -0.2, 0.1, fill=0, lip=0.3)
    s.ribs(mag & (np.abs(s.flat[:, 2]) > 0.7) & s.box(y=(-190, -100)), Y, 5.0, 0.6, 0.45)

    # Sweat and grease darken the sand-coloured polymer where it is held.
    held = np.clip(step(30, 5, np.abs(y + 84)) * grip + step(-95, -60, y) * mag * 0.4 + step(395, 330, z) * (z > 200) * 0.25, 0, 1)
    s.tone[tan] = np.clip(1 - held * (0.30 + 0.35 * s.field(9, 3, 21)) - 0.10 * s.field(28, 2, 22), 0.2, 1)[tan]
    # Heat and powder at the muzzle.
    s.tone[s.part("muzzle")] = np.clip(0.2 + step(-418, -350, z) * 0.8 + 0.2 * s.field(5, 2, 12), 0, 1)[s.part("muzzle")]

    s.rub(1.1, alloy)
    s.rub(0.95, steel)
    s.rub(0.5, tan | s.of("polymer", "rubber", "steel_bright", "brass", "copper"))
    s.polish(top & ~sides, Z, 0.22, 1)
    s.polish(low & sides & s.box(z=(-70, 12)), Y, 0.16 * step(-46, -62, y), 2)
    s.polish(front & ~sides, Z, 0.24 + step(-250, -340, z) * 0.2, 3)
    s.polish(front & sides, Z, 0.20, 4)
    s.polish(low & s.box(z=(146, 260)), Z, 0.16, 5)
    s.polish(top & sides, Z, 0.16, 6)
    s.polish(optics & ~sides & ~lining, Z, 0.10, 7)
    s.scratches(80, alloy, Z, (6, 50), (0.04, 0.10), 0.03, seed=1, bare=0.7, spray=0.15)
    s.scratches(60, low, None, (3, 22), (0.05, 0.12), 0.03, seed=2, bare=0.6)
    s.scratches(70, tan, None, (3, 24), (0.08, 0.22), 0.05, seed=3, bare=0.3)
    s.dents(90, alloy | steel, (0.4, 1.4), 0.12, 1)
    s.dents(50, tan, (0.5, 2.0), 0.16, 2, 0.3)
    s.soil(1.0)
