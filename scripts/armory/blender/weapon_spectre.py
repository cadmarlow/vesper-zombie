# SPECTRE 9 — a roller-delayed 9 mm submachine gun in the MP5 pattern:
# stamped receiver welded under its cocking tube, hooded front sight, drum
# rear sight, three-lug muzzle, wide handguard, polymer trigger group, curved
# 30-round magazine and a stock on two flat rails, topped with a micro red dot.
# Bore along z at the origin; breech face at z = 0.
import math
import bpy
import numpy as np
import kit
from arms.fields import step
from kit import (fillet, prism, box, cylinder, lathe, tube, boolean, union, intersect, join, move,
                 rotate, empty, loft, sweep)
from gunkit import mm, handle, finish
from relief import LEFT, REAR, RIGHT, TOP, X, Y, Z, letters

MAG_TOP = (0.0, -0.012, -0.052)
MAG_TILT = 7.0  # the curved magazine leans forward
MAG_LENGTH, MAG_CURVE = 0.188, 0.55
AXIS = 0.0620  # red dot
# Receiver seen from the front: the body, a neck, the ridge of the tube.
KEYHOLE = ((-16.2, -21.5, 3), (16.2, -21.5, 3), (16.2, 7.5, 5), (12.6, 13.5, 3.5), (12.6, 30.4, 12.2),
           (-12.6, 30.4, 12.2), (-12.6, 13.5, 3.5), (-16.2, 7.5, 5))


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


def seat(ob):
    rotate(ob, MAG_TILT, "x")
    move(ob, *MAG_TOP)
    return ob


def receiver():
    body = prism("receiver", mm(KEYHOLE), -0.0800, 0.1880, "z")
    ridge = cylinder("ridge", 0.0126, -0.1120, -0.0700, (0, 0.0178), 36)
    well = box("well", -0.0142, 0.0142, -0.0480, -0.0150, -0.0785, -0.0262, r=0.003)
    lip = box("lip", -0.0152, 0.0152, -0.0482, -0.0440, -0.0797, -0.0250, r=0.0035)
    hollow = box("c", -0.0120, 0.0120, -0.0700, -0.0120, -0.0735, -0.0318, r=0.003)
    for ob in (well, lip, hollow):
        rotate(ob, MAG_TILT, "x", MAG_TOP)
    union(body, [ridge, well, lip])
    boolean(body, [
        # Ejection port, open to the bolt.
        prism("c", mm([(-7, -4.5, 2), (46, -4.5, 2), (46, 12.5, 2), (-7, 12.5, 2)]), -0.0085, 0.05, "x"),
        hollow,
        # The top drops behind the rear sight.
        prism("c", mm([(178, 40), (200, 40), (200, 23)]), -0.03, 0.03, "x"),
    ])
    finish(body, 0.0009)
    cap = prism("cap", mm([(-18.6, -24.0, 5), (18.6, -24.0, 5), (18.6, 9.0, 5), (14.2, 15.0, 4), (14.2, 27.0, 11),
                           (-14.2, 27.0, 11), (-14.2, 15.0, 4), (-18.6, 9.0, 5)]), 0.1870, 0.2030, "z")
    channels = box("channels", -0.0282, 0.0282, -0.0105, 0.0085, 0.1720, 0.2050, r=0.003)
    union(cap, [channels])
    finish(cap, 0.0014, 1)
    latch = prism("latch", mm([(189, -22, 1), (201, -22, 1), (207, -33, 3), (203, -35, 2), (194, -28, 3)]),
                  -0.0085, 0.0085, "x")
    finish(latch, 0.0009)
    loop = sweep("loop", [(0.0265, -0.012, 0.193), (0.0330, -0.016, 0.193), (0.0345, -0.026, 0.194),
                          (0.0300, -0.034, 0.195), (0.0200, -0.031, 0.195), (0.0140, -0.022, 0.194)], 0.0016, 8)
    finish(loop, 0.0002)
    return [body, cap, latch, loop]


def cocking_tube():
    body = cylinder("ctube", 0.0110, -0.2860, -0.1000, (0, 0.0175), 32)
    boolean(body, [box("c", -0.02, -0.0080, 0.0147, 0.0203, -0.2520, -0.1560, r=0.002),
                   box("c", -0.02, -0.0080, 0.0147, 0.0262, -0.1640, -0.1560, r=0.002)])
    front = lathe("fcap", [(0, -0.2985), (0.0070, -0.2985), (0.0105, -0.2965), (0.0122, -0.2920), (0.0124, -0.2885),
                           (0.0124, -0.2795), (0.0114, -0.2785), (0, -0.2785)], (0, 0.0175), 32)
    finish(body, 0.0004)
    finish(front, 0.0005)
    # Hooded front sight; its ring stays under the line of the red dot.
    foot = prism("foot", mm([(-289.0, 25), (-274.0, 25), (-275.5, 38.5, 3), (-287.5, 38.5, 3)]), -0.0056, 0.0056, "x")
    boolean(foot, [cylinder("c", 0.0101, -0.30, -0.26, (0, 0.0472), 32)])
    hood = tube("hood", 0.0122, 0.0101, -0.2872, -0.2762, (0, 0.0472), 32)
    post = box("post", -0.0011, 0.0011, 0.0350, 0.0468, -0.2832, -0.2802, r=0.0004)
    for ob in (foot, hood, post):
        finish(ob, 0.0004)
    return [body, front, foot, hood, post]


def rear_sight():
    base = prism("sight_base", mm([(156, 27), (186, 27), (185, 36, 2), (181, 38.5, 2), (161, 38.5, 2), (157, 35, 2)]),
                 -0.0098, 0.0098, "x")
    drum = lathe("drum", [(0, 0.0360), (0.0082, 0.0360), (0.0086, 0.0368), (0.0086, 0.0462), (0.0079, 0.0474),
                          (0.0030, 0.0476), (0.0026, 0.0484), (0, 0.0484)], (0, 0.1705), 28, axis="y")
    boolean(drum, [cylinder("c", 0.0015, 0.1500, 0.1900, (0, 0.0425), 14),
                   box("c", -0.0100, 0.0100, 0.0452, 0.0500, 0.1693, 0.1717)])
    rotate(drum, -14, "x", (0, 0.036, 0.1705))
    finish(base, 0.0007)
    finish(drum, 0.0004)
    ears = []
    for s in (-1, 1):
        ear = prism("ear", mm([(160, 33), (181, 33), (180, 44, 4), (175, 49, 4), (166, 49, 4), (161, 44, 4)]),
                    s * 0.0094, s * 0.0112, "x")
        finish(ear, 0.0004)
        ears.append(ear)
    return [base, drum, *ears]


def lower():
    """Polymer trigger group: housing, guard and grip in one moulding."""
    house = prism("house", mm([(-17.0, -20.8, 1), (17.0, -20.8, 1), (17.0, -39, 4), (13.2, -45.5, 4),
                               (-13.2, -45.5, 4), (-17.0, -39, 4)]), -0.0215, 0.1120, "z")
    guard = prism("guard", mm([(-21.5, -40), (-21.5, -76, 12), (-10, -87.0, 12), (30, -87.0, 11), (47, -74, 12),
                               (56, -40)]), -0.0088, 0.0088, "x")
    grip = handle("grip", (
        (-0.0350, 0.0480, 0.1190, 0.0150, 0.0090, 0.0100), (-0.0420, 0.0500, 0.1140, 0.0151, 0.0095, 0.0110),
        (-0.0500, 0.0525, 0.1040, 0.0152, 0.0100, 0.0120), (-0.0620, 0.0560, 0.0995, 0.0154, 0.0105, 0.0125),
        (-0.0800, 0.0590, 0.1035, 0.0160, 0.0110, 0.0125), (-0.1000, 0.0622, 0.1095, 0.0165, 0.0110, 0.0120),
        (-0.1220, 0.0676, 0.1145, 0.0163, 0.0110, 0.0115), (-0.1420, 0.0716, 0.1180, 0.0163, 0.0110, 0.0110),
        (-0.1520, 0.0742, 0.1195, 0.0158, 0.0100, 0.0100), (-0.1560, 0.0775, 0.1165, 0.0130, 0.0080, 0.0080)))
    union(house, [guard, grip])
    boolean(house, [prism("c", mm([(-16.5, -45.5, 4), (31, -45.5, 4), (43, -58, 8), (30, -81.5, 9), (-8, -81.5, 11),
                                   (-16.5, -72, 9)]), -0.03, 0.03, "x")])
    finish(house, 0.0014, 1, angle=34)
    kit.set_material(house, "polymer_grip")
    house.name = "trigger_group"
    return house


def handguard():
    section = mm([(-20.0, -33, 11), (20.0, -33, 11), (23.0, -10, 9), (18.5, 10.5, 4), (-18.5, 10.5, 4),
                  (-23.0, -10, 9)])
    body = prism("handguard", section, -0.2620, -0.0800, "z")
    # Seen from the side: the ends slope, the front has a stop for the hand.
    intersect(body, prism("c", mm([(-255, 12), (-262, -6, 6), (-262, -31, 5), (-254, -34.0, 4), (-244, -30.0, 8),
                                   (-96, -30.0, 10), (-82, -24, 5), (-80, 12)]), -0.05, 0.05, "x"))
    boolean(body, [cylinder("c", 0.0118, -0.3, -0.0850, (0, 0), 28), cylinder("c", 0.0119, -0.3, 0.0, (0, 0.0175), 28)])
    finish(body, 0.0014, 1)
    kit.set_material(body, "polymer")
    return body


def stock():
    rails = []
    for s in (-1, 1):
        rail = box("rail", *sorted((s * 0.0196, s * 0.0256)), -0.0078, 0.0058, 0.0640, 0.3940)
        finish(rail, 0.0007)
        rails.append(rail)
    yoke = box("yoke", -0.0285, 0.0285, -0.0115, 0.0095, 0.3870, 0.3990, r=0.004)
    neck = prism("neck", mm([(390, 14, 4), (400, 14, 4), (400, -60, 6), (396, -66, 4), (391, -30, 6)]),
                 -0.0110, 0.0110, "x")
    union(yoke, [neck])
    finish(yoke, 0.0013, 1)
    rails.append(yoke)
    pad = prism("butt", mm([(398, 36, 5), (408, 35, 7), (414.5, 8, 30), (415.0, -40, 30), (409, -90, 7),
                            (398, -92, 5), (402, -40, 40), (402, 0, 40)]), -0.0190, 0.0190, "x")
    intersect(pad, prism("c", mm([(-14.5, 37, 8), (14.5, 37, 8), (18.0, -20, 40), (14.5, -93, 9), (-14.5, -93, 9),
                                  (-18.0, -20, 40)]), 0.37, 0.43, "z"))
    finish(pad, 0.0022, 2)
    kit.set_material(pad, "rubber")
    return rails, pad


def optic():
    mount = prism("mount", mm([(34, 28), (146, 28), (146, 41, 2), (34, 41, 2)]), -0.0104, 0.0104, "x")
    teeth = [box("c", -0.03, 0.03, 0.0382, 0.05, z - 0.0026, z + 0.0026) for z in [0.040 + i * 0.010 for i in range(11)]]
    boolean(mount, [join(teeth, "c")])
    parts = [mount]
    for s in (-1, 1):
        claw = prism("claw", mm([(-19.5, 9, 2), (-13.5, 9), (-10, 24), (-10, 35, 1), (-15, 35, 4), (-19.5, 24, 5)]),
                     0.0520, 0.1280, "z")
        if s > 0:
            claw.data.transform(kit.Matrix.Diagonal((-1, 1, 1, 1)))
            claw.data.flip_normals()
        parts.append(claw)
    for z in (0.066, 0.114):
        parts.append(lathe("clamp", [(0, -0.0245), (0.0050, -0.0245), (0.0056, -0.0238), (0.0056, -0.0190), (0, -0.0190)],
                           (0.0200, z), 18, axis="x"))
    ring = box("dot_ring", -0.0135, 0.0135, 0.0395, 0.0494, 0.0740, 0.1060, r=0.003)
    shell = lathe("dot_body", [(0.0122, 0.0600), (0.0150, 0.0600), (0.0158, 0.0610), (0.0158, 0.0660), (0.0148, 0.0675),
                               (0.0148, 0.1125), (0.0158, 0.1140), (0.0158, 0.1195), (0.0150, 0.1205),
                               (0.0122, 0.1205)], (0, AXIS), 40)
    boolean(shell, [cylinder("c", 0.0120, 0.04, 0.14, (0, AXIS), 40)])
    turret = lathe("turret", [(0, 0.0746), (0.0074, 0.0746), (0.0074, 0.0800), (0.0082, 0.0805), (0.0082, 0.0860),
                              (0.0076, 0.0868), (0, 0.0868)], (0.0, 0.0900), 26, axis="y")
    side = lathe("turret", [(0, 0.0126), (0.0074, 0.0126), (0.0074, 0.0180), (0.0082, 0.0185), (0.0082, 0.0240),
                            (0.0076, 0.0248), (0, 0.0248)], (AXIS, 0.0900), 26, axis="x")
    dial = lathe("dial", [(0, -0.0265), (0.0086, -0.0265), (0.0094, -0.0257), (0.0094, -0.0185), (0.0080, -0.0180),
                          (0.0080, -0.0126), (0, -0.0126)], (AXIS, 0.0900), 30, axis="x")
    boolean(dial, [box("c", -0.03, -0.0256, AXIS - 0.0055, AXIS + 0.0055, 0.0893, 0.0907)])
    parts += [ring, shell, turret, side, dial]
    for ob in parts:
        finish(ob, 0.0005)
    body = join(parts, "optic")
    kit.set_material(body, "alloy")
    lens = cylinder("dot_lens", 0.0121, 0.0655, 0.0665, (0, AXIS), 40)
    finish(lens, 0.0, 1, weighted_normals=False)
    kit.set_material(lens, "lens")
    lens["reticle"] = "dot"
    return body, lens


def magazine():
    sections = []
    count = 12
    for i in range(count + 1):
        y, z = magazine_line(i / count)
        outline = fillet([(-0.0104, -0.0170), (0.0104, -0.0170), (0.0104, 0.0170), (-0.0104, 0.0170)], 0.0035, 3)
        sections.append([(px, y, z + pz) for px, pz in outline])
    body = loft("mag_body", sections)
    finish(body, 0.0006, weighted_normals=False)
    y, z = magazine_line(1)
    pad = box("mag_pad", -0.0132, 0.0132, y - 0.0075, y + 0.0020, z - 0.0200, z + 0.0195, r=0.003)
    rotate(pad, math.degrees(MAG_LENGTH / MAG_CURVE) * -0.5, "x", (0, y, z))
    finish(pad, 0.0012, 1)
    lips = box("mag_lips", -0.0072, 0.0072, -0.0005, 0.0032, -0.0150, 0.0155, r=0.001)
    finish(lips, 0.0004)
    case = lathe("case", [(0, 0.0120), (0.0046, 0.0120), (0.0049, 0.0115), (0.0043, 0.0108), (0.0049, 0.0100),
                          (0.0047, -0.0072), (0, -0.0072)], (0, 0.0030), 24)
    bullet = lathe("bullet", [(0, -0.0070), (0.0045, -0.0070), (0.0045, -0.0095), (0.0040, -0.0125),
                              (0.0030, -0.0152), (0.0016, -0.0168), (0, -0.0172)], (0, 0.0030), 24)
    finish(case, 0.0003)
    finish(bullet, 0.0, 1, weighted_normals=False)
    steel = join([body, pad, lips], "mag")
    kit.set_material(steel, "steel_dark")
    kit.set_material(case, "brass")
    kit.set_material(bullet, "copper")
    case.name = "mag_round_case"
    bullet.name = "mag_round_bullet"
    return [seat(ob) for ob in (steel, case, bullet)]


def build():
    root = empty("spectre", extras={"weapon": "spectre"})
    rails, pad = stock()
    steel = join([*receiver(), *cocking_tube(), *rear_sight()], "receiver")
    kit.set_material(steel, "steel_dark")
    rail = join(rails, "stock")
    kit.set_material(rail, "steel_dark")

    arm = sweep("arm", [(-0.0075, 0.0175, -0.2400), (-0.0150, 0.0183, -0.2412), (-0.0230, 0.0212, -0.2415),
                        (-0.0320, 0.0258, -0.2405)], 0.0031, 10)
    knob = lathe("knob", [(0, -0.0435), (0.0040, -0.0433), (0.0062, -0.0415), (0.0070, -0.0380), (0.0070, -0.0345),
                          (0.0060, -0.0315), (0.0040, -0.0300), (0, -0.0300)], (0.0262, -0.2405), 20, axis="x")
    finish(arm, 0.0002)
    finish(knob, 0.0004)
    cocking = join([arm, knob], "cocking_handle")
    kit.set_material(cocking, "steel")
    kit.part("charging_handle", cocking, (-0.012, 0.018, -0.236), root, {"part": "charging_handle"})

    barrel = tube("barrel", 0.0084, 0.0046, -0.2930, -0.1000, (0, 0), 32)
    lugs = cylinder("lugs", 0.0110, -0.2850, -0.2700, (0, 0), 30)
    boolean(lugs, [rotate(box("c", -0.0046, 0.0046, 0.0083, 0.02, -0.29, -0.26), 60 + i * 120, "z") for i in range(3)]
            + [cylinder("c", 0.0083, -0.30, -0.25, (0, 0), 32)])
    for ob in (barrel, lugs):
        finish(ob, 0.0004)
    muzzle = join([barrel, lugs], "barrel")
    kit.set_material(muzzle, "steel")

    handguard()
    lower()
    trigger = prism("trigger", mm([(3.5, -40), (11, -40), (9.5, -56, 6), (7.0, -67, 2), (1.5, -69, 1.5), (2.8, -62, 5),
                                   (4.6, -53, 6)]), -0.0036, 0.0036, "x")
    finish(trigger, 0.0006)
    kit.set_material(trigger, "steel")
    kit.part("trigger", trigger, (0, -0.040, 0.007), root, {"part": "trigger"})
    lever = prism("selector", mm([(55.5, -30, 4), (58, -26, 4), (64, -26, 4), (87, -31.5, 2), (87, -36, 2),
                                  (64, -37, 4)]), -0.0212, -0.0172, "x")
    hub = cylinder("hub", 0.0062, -0.0224, -0.0170, (-0.0315, 0.0610), 22, axis="x")
    stub = cylinder("hub", 0.0062, 0.0168, 0.0188, (-0.0315, 0.0610), 22, axis="x")
    release = prism("release", mm([(-27.5, -28), (-22.5, -28), (-17.5, -52, 3), (-21.0, -55, 2), (-24, -47, 6)]),
                    -0.0068, 0.0068, "x")
    for ob in (lever, hub, stub, release):
        finish(ob, 0.0006)
    controls = join([lever, hub, stub, release], "controls")
    kit.set_material(controls, "steel")

    optic()
    bolt = box("bolt", -0.0060, 0.0098, -0.0030, 0.0108, -0.0045, 0.0520, r=0.0015)
    finish(bolt, 0.0005)
    kit.set_material(bolt, "steel_bright")
    kit.part("bolt", bolt, (0, 0, 0), root, {"part": "bolt"})
    kit.part("magazine", magazine(), MAG_TOP, root,
             {"part": "magazine", "axis": [0, -math.cos(math.radians(MAG_TILT)), -math.sin(math.radians(MAG_TILT))]})

    empty("socket_muzzle", (0, 0, -0.294), root)
    empty("socket_eject", (0.022, 0.006, 0.022), root)
    empty("socket_sight_rear", (0, AXIS, 0.1205), root)
    empty("socket_sight_front", (0, AXIS, 0.0600), root)
    empty("socket_reticle", (0, AXIS, 0.0660), root)
    empty("socket_grip", (0, -0.1, 0.09), root)
    for ob in list(bpy.context.scene.objects):
        if ob.parent is None and ob is not root:
            ob.parent = root
    return root, {"ao": 0.02, "uv_tile": 0.035, "meta": {"class": "smg", "mag_tilt": MAG_TILT}}


def surface(s):
    x, y, z = s.p.T
    sides = np.abs(s.flat[:, 0]) > 0.85
    receiver, optics = s.part("receiver"), s.part("optic")
    # Folded sheet, sandblasted, lacquered over phosphate.
    s.ripple(13, 0.022, 1, receiver)
    s.ripple(0.6, 0.06, 2, s.of("steel_dark"))
    s.ripple(0.5, 0.05, 3, s.of("alloy"))
    s.ripple(1.0, 0.05, 4, s.of("steel"))
    s.lines(Z, 0.4, 0.05, 5, s.part("bolt", "barrel"), 20)

    for side, frame in ((-1, LEFT), (1, RIGHT)):
        wall = receiver & (s.flat[:, 0] * side > 0.8)
        # Long stiffening rib, the pressed step over the magazine housing.
        s.emboss(wall & s.box(z=(50, 178), y=(-18, 9)), fillet([(58, -6, 3.4), (170, -6, 3.4), (170, 1.5, 3.4), (58, 1.5, 3.4)]),
                 2, 1, 0.9, 0.9)
        s.emboss(wall & s.box(z=(-84, 0), y=(-50, 9)), fillet([(-78, -12, 3), (-12, -12, 5), (-12, 5.5, 3), (-78, 5.5, 3)]),
                 2, 1, -0.6, 0.8)
        # Weld under the ridge, spot welds, trunnion pins.
        s.groove([(side * 13.6, 12.2, -80), (side * 13.6, 12.2, 186)], 0.9, -0.22, 2.5, dirt=0.25)
        for at in ((-15.5, -70), (-15.5, 14), (-15.5, 176), (4.5, 54), (-17, 100)):
            s.ring((side * 16.2, *at), (side, 0, 0), 2.3, 0.5, 0.14, dirt=0.3)
        for at in ((-6.5, -70.5), (-6.5, 181.5)):
            s.ring((side * 16.4, *at), (side, 0, 0), 2.6, 0.25, 0.2, dome=0.08, dirt=0.7)
        s.ring((side * 18.5, -17.0, 195.0), (side, 0, 0), 3.0, 0.3, 0.25, dirt=0.8)
    s.stamp(letters("SPECTRE 9", "wide", 5.4, 1.25), (-16.8, -3.2, -45), LEFT, 0.22, fill=0.25, bare=0.75)
    s.stamp(letters("MANUFACTURE NATIONALE  PAV. 13", "narrow", 2.2, 1.14), (-16.2, -16.4, 100), LEFT, 0.14, fill=0.3, bare=0.55)
    s.stamp(letters("CAL. 9 x 19", "narrow", 2.8, 1.14), (-14.4, -31.5, -54.0), LEFT, 0.15, reach=2.5, fill=0.3, bare=0.55)
    s.stamp(letters("11 / 87", "arial", 2.3, 1.1), (-14.4, -37.0, -54.0), LEFT, 0.14, reach=2.5, fill=0.4, bare=0.4)
    s.stamp(letters("S 0786", "arial", 3.4, 1.2), (16.8, -3.4, -50), RIGHT, 0.18, fill=0.3, bare=0.6)
    s.stamp(letters("MLE 87 / 9", "narrow", 2.8, 1.14), (14.4, -32, -54.0), RIGHT, 0.15, reach=2.5, fill=0.3, bare=0.5)
    for i, sign in enumerate(("N", "P", "V")):
        s.stamp(letters(sign, "serif", 2.4), (-16.8, 3.2, -72 + i * 4.4), LEFT, 0.2, turn=(6, -9, 4)[i], fill=0.7)
        s.ring((-16.8, 3.2, -72 + i * 4.4), -X, 1.9, 0.2, 0.15)

    # Cocking tube: turned, a scale of small lines by the slot.
    tube_ = receiver & s.box(z=(-300, -112))
    s.lines(np.array([1, 0.3, 0]), 0.5, 0.03, 6, tube_ & ~s.facing(-Z, 0.7), 10)
    s.flutes(receiver & s.box(z=(-292, -279), y=(4, 26)) & (np.abs(s.flat[:, 2]) < 0.5), (0, 17.5, -285), Z, 44, 0.32)
    s.flutes(receiver & s.box(z=(158, 184), y=(37.5, 46.5), x=(-9.2, 9.2)) & (np.abs(s.flat[:, 1]) < 0.6),
             (0, 40, 170.5), Y, 30, 0.3)
    s.ribs(receiver & s.facing(Z, 0.8) & s.box(z=(180, 187), y=(26, 39)), Y, 1.1, 0.2)

    # Trigger group: moulded grain, stippled grip, pictograms of the selector.
    group = s.of("polymer_grip")
    s.ripple(0.7, 0.07, 7, group)
    grip = fillet([(63, -68, 7), (96, -66, 7), (104.5, -98, 20), (112.5, -143, 7), (78, -148, 7), (69, -112, 20)])
    flank = group & (np.abs(s.flat[:, 0]) > 0.35) & s.box(y=(-152, -58))
    s.emboss(flank, grip, 2, 1, 0.45, 0.6, 0.5)
    rim = s.inside(grip, 2, 1)
    emblem = np.hypot(z - 86, y + 84)
    s.ripple(1.25, 0.34, 8, flank & (rim < -1.6) & (emblem > 7.6))
    s.ribs(group & s.facing(-Z, 0.6) & s.box(y=(-148, -62), x=(-9, 9)), Y, 2.4, 0.4, 0.45)
    s.ribs(group & s.facing(Z, 0.6) & s.box(y=(-148, -70), x=(-9, 9)), Y, 2.4, 0.4, 0.45)
    for side, frame in ((-1, LEFT), (1, RIGHT)):
        s.ring((side * 16.2, -84, 86), (side, 0, 0), 7.0, 0.5, 0.35, 3)
        s.stamp(letters("13", "serif", 6.0, 0.95), (side * 16.2, -84, 86), frame, -0.3, 0.12, 3, fill=0, lip=0.35)
        for at in ((-27.5, 3.0), (-28.5, 101.0)):
            s.ring((side * 17.0, *at), (side, 0, 0), 2.9, 0.3, 0.3, dome=0.1, dirt=0.8)
        for text, dz, dy in (("S", 12.0, 5.4), ("1", 15.0, -2.6), ("R", 11.0, -9.5)):
            s.stamp(letters(text, "wide", 3.0), (side * 17.0, -31.5 + dy + (1.5 if dy > 0 else -1.5), 61.0 - dz),
                    frame, 0.2, fill=0, bare=0.95, lip=0.6)
    s.groove([(-17.2, -21.8, -20), (-17.2, -21.8, 112)], 0.5, 0.3, dirt=0.8)
    s.groove([(17.2, -21.8, -20), (17.2, -21.8, 112)], 0.5, 0.3, dirt=0.8)
    s.groove([(0, -87, -12), (0, -87, 34)], 0.35, -0.12, facing=-Y, dirt=0.2)

    # Handguard: a waffle for the fingers inside a plain border.
    guard = s.of("polymer")
    s.ripple(0.7, 0.07, 9, guard)
    panel = fillet([(-250, -24, 5), (-92, -24, 5), (-92, 1.5, 5), (-250, 1.5, 5)])
    face = guard & (np.abs(s.flat[:, 0]) > 0.45)
    s.emboss(face, panel, 2, 1, 0.5, 0.6)
    inner = s.inside(panel, 2, 1) < -2.2
    s.ribs(face & inner, Z, 5.2, 0.9, 0.26, dirt=0.75)
    s.ribs(face & inner, Y, 5.2, 0.9, 0.26, 1.2, dirt=0.75)
    s.ribs(guard & s.facing(-Y, 0.75) & s.box(z=(-240, -98)), Z, 5.2, 0.6, 0.34)
    s.stamp(letters("PA6 GF30   13-87", "narrow", 2.0, 1.1), (18.6, 5.6, -112), RIGHT, -0.12, reach=3, fill=0, lip=0.2)

    # Stock rails: a long groove, notches of the two positions; the pad.
    rail = s.part("stock")
    for side in (-1, 1):
        s.groove([(side * 25.6, -1, 72), (side * 25.6, -1, 382)], 2.2, 0.55, facing=(side, 0, 0), dirt=0.45)
    s.ribs(s.of("rubber") & s.facing(Z, 0.4), Y, 4.2, 0.8, 0.45, dirt=0.7)
    s.ripple(1.1, 0.10, 10, s.of("rubber"))
    s.stamp(letters("13", "serif", 9, 0.95), (0, 24.5, 411), REAR, -0.4, 0.15, 6, fill=0, lip=0.2)

    # Red dot: coin slot dial with its ten settings, arrows on the caps.
    around = optics & (np.abs(s.flat[:, 0]) < 0.4) & s.box(x=(-26.5, -18), y=(51, 73), z=(79, 101))
    s.flutes(around, (-22, 62, 90), X, 36, 0.3)
    for k in range(10):
        a = math.radians(90 - k * 34)
        s.stamp(letters("0123456789"[k], "wide", 1.9), (-26.5, 62 + 6.9 * math.sin(a), 90 - 6.9 * math.cos(a)), LEFT,
                0.14, fill=0, bare=0.9, turn=math.degrees(a) - 90)
    s.flutes(optics & (np.abs(s.flat[:, 1]) < 0.4) & s.box(y=(80.2, 86.4), x=(-9, 9), z=(81, 99)), (0, 83, 90), Y, 32, 0.3)
    s.flutes(optics & (np.abs(s.flat[:, 0]) < 0.4) & s.box(x=(18.2, 24.4), y=(53, 71), z=(81, 99)), (21, 62, 90), X, 32, 0.3)
    s.stamp(letters("HAUT", "narrow", 2.0, 1.1), (0, 86.8, 90), TOP, 0.12, fill=0, bare=0.8)
    s.stamp(letters("MICRO 4 MOA", "narrow", 2.1, 1.12), (-13.5, 45.0, 90.5), LEFT, 0.12, fill=0, bare=0.8)
    s.stamp(letters("N° 03391", "narrow", 1.8, 1.1), (13.5, 45.0, 90), RIGHT, 0.12, fill=0, bare=0.7)
    for at in ((20.0, 66), (20.0, 114)):
        s.flutes(optics & (np.abs(s.flat[:, 0]) < 0.4) & s.box(x=(-24.4, -19), y=(14, 26), z=(at[1] - 6, at[1] + 6)),
                 (-22, *at), X, 24, 0.25)
        s.groove([(-24.5, at[0], at[1] - 4), (-24.5, at[0], at[1] + 4)], 1.1, 0.6, facing=-X, dirt=0.9)
        s.ring((19.5, 19, at[1]), X, 2.8, 0.3, 0.25, dirt=0.7)
    for i in range(10):
        s.stamp(letters(str(i + 1), "narrow", 1.7), (6.2, 41.0, 45.0 + i * 10), TOP, 0.10, fill=0, bare=0.7)

    # Magazine: stamped ribs, numbered holes, the seam along its spine.
    mag = s.part("mag")
    for k in range(5):
        middle, down, across = magazine_frame(0.17 + k * 0.165)
        for off in (-7.6, 7.6):
            rib = [tuple((middle + down * u + across * (off + v))[::-1]) + (3,)
                   for u, v in ((-11, -3.4), (11, -3.4), (11, 3.4), (-11, 3.4))]
            s.emboss(mag & sides & s.box(y=(middle[0] - 16, middle[0] + 16)), fillet(rib), 2, 1, -0.8, 0.8, 0.55)
    s.lines(Y, 0.5, 0.04, 11, mag, 30)
    s.stamp(letters("30", "arial", 3.0), (-10.4, -168, -92), LEFT, 0.15, reach=3, fill=0.3, bare=0.6)
    s.stamp(letters("9 x 19", "arial", 2.6), (-10.4, -62, -60.5), LEFT, 0.15, reach=3, fill=0.3, bare=0.6)

    # Heat at the muzzle; the bolt is blued by its own work.
    metal = s.part("barrel")
    s.tone[metal] = np.clip(0.25 + step(-296, -262, z) * 0.75 + 0.2 * s.field(5, 2, 12), 0, 1)[metal]

    s.rub(1.15, receiver)
    s.rub(1.0, rail | mag | s.of("steel"))
    s.rub(0.95, optics)
    s.rub(0.45, group | guard | s.of("rubber", "steel_bright", "brass", "copper"))
    s.polish(rail & sides, Z, 0.40 + 0.4 * step(3.0, 6.0, np.abs(y + 1)), 1)
    # Rubbed by the hand that brings the magazine, clear of the lettering.
    s.polish(receiver & sides, Y, 0.42 * step(-14, -44, y) * step(-22, -40, z), 2)
    s.polish(receiver & ~sides, Z, 0.26 + step(-230, -296, z) * 0.3, 3)
    s.polish(receiver & sides, Z, 0.16 + step(-8, -21, y) * 0.24, 4)
    s.polish(mag, Y, 0.22 + 0.3 * step(8.5, 12.5, np.abs(x)) * step(-150, -60, y), 5)
    s.polish(optics & ~sides, Z, 0.24, 6)
    s.scratches(70, receiver, Z, (10, 70), (0.04, 0.10), 0.03, seed=1, bare=0.6, spray=0.10)
    s.scratches(50, mag, Y, (10, 60), (0.04, 0.10), 0.03, seed=2, bare=0.7, spray=0.06)
    s.scratches(60, group | guard, None, (3, 18), (0.08, 0.2), 0.05, seed=3, bare=0.35)
    s.scratches(30, optics, None, (2, 12), (0.05, 0.12), 0.03, seed=4, bare=0.7)
    s.dents(90, s.of("steel_dark", "alloy", "steel"), (0.4, 1.4), 0.12, 1)
    s.dents(30, group | guard, (0.5, 1.8), 0.16, 2, 0.35)
    s.soil(1.0)
