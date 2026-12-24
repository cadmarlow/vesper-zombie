# REQUIEM-12 — a 12 gauge pump shotgun: blued receiver with a carrier of four
# shells, 18.5 inch barrel under a vented heat shield, tube magazine and cap,
# grooved walnut pump riding on its action bars, checkered walnut stock with a
# semi-pistol grip, fine ghost ring and a post with a glowing bead.
# Bore along z at the origin; breech face at z = 0.
import math
import bpy
import numpy as np
import kit
from arms.fields import fbm, spread, step
from kit import fillet, prism, box, cylinder, lathe, tube, boolean, union, intersect, join, rotate, empty, loft
from gunkit import mm, mirrored, finish
from relief import LEFT, RIGHT, TOP, X, Y, Z, drawing, letters

TUBE = -0.0265  # magazine tube axis
SIGHT = 0.0340  # sight line above the bore
SHELLS = [(-0.0288, -0.0190, -0.040 + i * 0.024) for i in range(4)]


def shell(name, at, axis="y", segments=16):
    """A 2.75 inch shell, brass head up: (hull, head)."""
    x, y, z = at
    center, t = ((x, z), y) if axis == "y" else ((x, y), z)
    hull = lathe(name + "_hull", [(0, t - 0.0290), (0.0060, t - 0.0290), (0.0072, t - 0.0284), (0.0090, t - 0.0290),
                                  (0.0098, t - 0.0280), (0.0098, t + 0.0170), (0, t + 0.0170)], center, segments, axis=axis)
    head = lathe(name + "_head", [(0, t + 0.0168), (0.0100, t + 0.0168), (0.0101, t + 0.0272), (0.0108, t + 0.0276),
                                  (0.0108, t + 0.0290), (0, t + 0.0290)], center, segments + 4, axis=axis)
    finish(hull, 0.0004)
    finish(head, 0.0003)
    return hull, head


def receiver():
    body = prism("receiver", mm([(-75, 17, 2), (-75, -37, 3), (118, -37, 3), (131, -30, 6), (131, 7, 5), (112, 14.5, 16),
                                 (92, 17, 20)]), -0.0146, 0.0146, "x")
    intersect(body, prism("c", mirrored([(12.6, -38, 3), (14.6, -31, 8), (14.6, 5, 9), (7.5, 17.5, 9)]), -0.3, 0.3, "z"))
    boolean(body, [
        prism("c", mm([(-54, -10.5, 3), (7, -10.5, 3), (7, 10.0, 3), (-54, 10.0, 3)]), 0.0070, 0.03, "x"),
        prism("c", mm([(-10.4, -62, 4), (10.4, -62, 4), (10.4, 26, 6), (-10.4, 26, 6)]), -0.0600, -0.0270, "y"),
        cylinder("c", 0.0108, -0.0700, 0.0400, (0, 0), 28),
    ])
    finish(body, 0.0009)
    lifter = prism("lifter", mm([(-58, -31, 1), (22, -29, 1), (22, -31.5, 1), (-56, -34, 1)]), -0.0096, 0.0096, "x")
    finish(lifter, 0.0006)
    plate = prism("plate", mm([(18, -36), (124, -36), (124, -41.5, 2), (18, -41.5, 2)]), -0.0088, 0.0088, "x")
    guard = prism("guard", mm([(22, -40), (23, -48, 5), (34, -63, 10), (46, -75.5, 13), (86, -76, 15), (102, -60, 12),
                               (108, -46, 8), (116, -40)]), -0.0062, 0.0062, "x")
    boolean(guard, [prism("c", mm([(37, -30), (94, -30), (97, -54, 9), (83, -71.5, 12), (49, -71, 12), (38, -56, 8)]),
                          -0.03, 0.03, "x")])
    safety = cylinder("safety", 0.0040, -0.0102, 0.0102, (-0.0392, 0.1010), 18, axis="x")
    for ob, width in ((plate, 0.0008), (guard, 0.0012), (safety, 0.0005)):
        finish(ob, width, angle=40)
    return [body, lifter, plate, guard, safety]


def barrel():
    pipe = lathe("barrel", [(0, -0.4550), (0.0093, -0.4550), (0.0093, -0.4705), (0.0098, -0.4712), (0.0106, -0.4704),
                            (0.0107, -0.3000), (0.0114, -0.1500), (0.0132, -0.0740), (0, -0.0740)], (0, 0), 34)
    shield = tube("shield", 0.0158, 0.0146, -0.3720, -0.1040, (0, 0), 40)
    boolean(shield, [prism("c", mm([(-380, -40), (-90, -40), (-90, -4.5), (-362, -4.5, 6), (-372, 6), (-380, 6)]), -0.03, 0.03, "x")])
    vents = []
    for i in range(7):
        z = -334 + i * 32
        for a in (-52, 0, 52):
            slot = fillet([(sx * 0.0031, (z + sz * 10.5) / 1000, 0.0030) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0, 2)
            vents.append(rotate(prism("c", slot, 0.008, 0.03, "y"), a, "z"))
    boolean(shield, [join(vents, "c")])
    parts = [(pipe, 0.0004), (shield, 0.0003)]
    for z in (-0.3520, -0.1180):
        strap = tube("strap", 0.0166, 0.0154, z - 0.0045, z + 0.0045, (0, 0), 40)
        boolean(strap, [box("c", -0.03, 0.03, -0.04, -0.0085, -0.4, 0.0)])
        lug = box("lug", -0.0175, -0.0120, -0.0135, -0.0040, z - 0.0045, z + 0.0045, r=0.001)
        nut = box("lug", 0.0120, 0.0175, -0.0135, -0.0040, z - 0.0045, z + 0.0045, r=0.001)
        parts += [(strap, 0.0003), (lug, 0.0005), (nut, 0.0005)]
    reserve = cylinder("reserve", 0.0126, -0.4210, -0.0740, (0, TUBE), 32)
    cap = lathe("cap", [(0, -0.4575), (0.0030, -0.4575), (0.0036, -0.4560), (0.0036, -0.4525), (0.0024, -0.4515),
                        (0.0024, -0.4485), (0.0090, -0.4480), (0.0126, -0.4455), (0.0137, -0.4435), (0.0137, -0.4220),
                        (0.0130, -0.4208), (0, -0.4208)], (0, TUBE), 32)
    clamp = cylinder("clamp", 0.0136, -0.4060, -0.3920, (0, 0), 30)
    union(clamp, [cylinder("c", 0.0154, -0.4060, -0.3920, (0, TUBE), 30),
                  box("c", -0.0100, 0.0100, -0.0220, -0.0040, -0.4060, -0.3920)])
    ear = prism("ear", mm([(-404, -40), (-394, -40), (-394, -50, 4), (-404, -50, 4)]), -0.0030, 0.0030, "x")
    boolean(ear, [cylinder("c", 0.0024, -0.01, 0.01, (-0.0455, -0.3990), 12, axis="x")])
    ramp = prism("ramp", mm([(-469, 9), (-432, 9), (-434, 11.5, 2), (-447, 19.5, 5), (-463, 21, 2), (-468, 17, 3)]),
                 -0.0048, 0.0048, "x")
    blade = prism("blade", mm([(-463, 18), (-448, 18), (-450.5, 32.5), (-461.0, 32.5)]), -0.0015, 0.0015, "x")
    bead = cylinder("bead", 0.0027, -0.4615, -0.4495, (0, SIGHT), 18)
    parts += [(reserve, 0.0004), (cap, 0.0005), (clamp, 0.0009), (ear, 0.0006), (ramp, 0.0007), (blade, 0.0003),
              (bead, 0.0003)]
    for ob, width in parts:
        finish(ob, width)
    fiber = cylinder("fiber", 0.0020, -0.4600, -0.4492, (0, SIGHT), 16)
    finish(fiber, 0.0, 1, weighted_normals=False)
    kit.set_material(fiber, "fiber")
    return [ob for ob, _ in parts]


def rear_sight():
    """Fine ghost ring on a slide, on a low base screwed to the receiver."""
    base = prism("sight_base", mm([(26, 15.5), (92, 15.5), (92, 18.0, 1.5), (83, 20.2, 4), (35, 20.2, 4), (26, 18.0, 1.5)]),
                 -0.0064, 0.0064, "x")
    slide = prism("slide", mirrored([(5.6, 19.0), (5.6, 23.2, 1), (3.2, 24.8, 2)]), 0.0570, 0.0745, "z")
    stem = prism("stem", mirrored([(3.6, 23.5), (1.4, 27.0, 5), (1.4, 30.0)]), 0.0638, 0.0668, "z")
    ring = tube("ghost_ring", 0.0050, 0.0039, 0.0636, 0.0670, (0, SIGHT), 40)
    lock = lathe("lock", [(0, 0.0052), (0.0024, 0.0052), (0.0027, 0.0056), (0.0027, 0.0068), (0.0023, 0.0072), (0, 0.0072)],
                 (0.0214, 0.0655), 16, axis="x")
    parts = [(base, 0.0007), (slide, 0.0005), (stem, 0.0003), (ring, 0.0003), (lock, 0.0003)]
    for ob, width in parts:
        finish(ob, width)
    return [ob for ob, _ in parts]


def saddle():
    """Plate screwed on the receiver, moulded loops, the shells they hold."""
    plate = prism("saddle", mm([(-54, -34, 3), (46, -34, 3), (46, 4, 3), (-54, 4, 3)]), -0.0176, -0.0146, "x")
    finish(plate, 0.0006)
    loops = box("loops", -0.0225, -0.0172, -0.0275, -0.0065, -0.0525, 0.0445, r=0.0015)
    for x, _, z in SHELLS:
        union(loops, [cylinder("c", 0.0114, -0.0275, -0.0065, (x, z), 20, axis="y")])
    boolean(loops, [cylinder("c", 0.0098, -0.05, 0.05, (x, z), 16, axis="y") for x, _, z in SHELLS])
    finish(loops, 0.0007)
    carrier = join([plate, loops], "saddle")
    kit.set_material(carrier, "polymer")
    pairs = [shell(f"saddle{i}", at) for i, at in enumerate(SHELLS)]
    hulls = join([p[0] for p in pairs], "saddle_hulls")
    heads = join([p[1] for p in pairs], "saddle_heads")
    kit.set_material(hulls, "shell_red")
    kit.set_material(heads, "brass")


def ring_of(z, top, bottom, half, power, lean, counts=(22, 14)):
    """Egg-shaped section of the stock: `lean` thins its upper side. The
    points of the upper and of the lower half follow the turning of the curve,
    so that no corner shows against the light."""
    out = []
    for side, count in zip((1, -1), counts):
        a = np.linspace(0, math.pi, 721)
        c, s = np.cos(a), side * np.sin(a)
        u = np.copysign(np.abs(c) ** (2 / power), c)
        v = np.copysign(np.abs(s) ** (2 / power), s)
        curve = np.stack([u * half * (1 - lean * (v + 0.2)), (top + bottom) / 2 + v * (top - bottom) / 2], 1)
        run = np.diff(curve, axis=0)
        length = np.hypot(*run.T)
        turn = np.abs(np.diff(np.unwrap(np.arctan2(run[:, 1], run[:, 0])), append=0))
        turn[-1] = 0
        way = np.concatenate([[0], np.cumsum(0.4 * length / length.sum() + 0.6 * turn / turn.sum())])
        at = np.interp((np.arange(count) + 0.5) / count, way, a)
        points = [np.interp(at, a, curve[:, k]) for k in (0, 1)]
        out += [(px / 1000, py / 1000, z / 1000) for px, py in zip(*points)][::1 if side > 0 else -1]
    return out


# z, comb, belly, half width, squareness, thinner on top
STOCK = (
    (130.5, 8.5, -38.0, 14.2, 4.2, 0.02), (140, 6.0, -41.0, 15.0, 3.4, 0.03), (152, 0.0, -47.0, 16.4, 2.7, 0.05),
    (164, -6.5, -57.0, 17.0, 2.4, 0.06), (176, -11.0, -71.0, 16.8, 2.4, 0.04), (186, -13.5, -83.5, 16.6, 2.5, 0.02),
    (194, -14.6, -90.0, 16.7, 2.6, 0.02), (204, -14.4, -92.0, 17.0, 2.6, 0.03), (213, -12.2, -88.5, 17.4, 2.6, 0.06),
    (222, -10.2, -83.0, 17.8, 2.6, 0.10), (238, -10.4, -80.0, 18.4, 2.6, 0.15), (270, -13.2, -90.0, 19.2, 2.6, 0.18),
    (320, -18.2, -112.0, 20.0, 2.7, 0.16), (370, -23.4, -134.5, 20.6, 2.8, 0.13), (402, -26.8, -148.5, 20.8, 2.9, 0.11),
)


def furniture():
    stock = loft("stock", [ring_of(*row) for row in STOCK])
    finish(stock, 0.0010, angle=50, weighted_normals=False)
    kit.set_material(stock, "wood")
    pad = loft("buttpad", [ring_of(*row, (11, 9)) for row in (
        (402.0, -26.6, -148.7, 21.0, 2.9, 0.11), (404.0, -26.6, -148.7, 21.0, 2.9, 0.11), (404.0, -27.0, -148.3, 20.5, 2.9, 0.11),
        (405.4, -27.0, -148.3, 20.5, 2.9, 0.11), (405.4, -26.6, -148.7, 21.0, 2.9, 0.11), (420.0, -27.6, -148.0, 20.6, 2.9, 0.11),
        (425.0, -30.0, -146.0, 18.6, 2.8, 0.11), (426.5, -36.0, -140.0, 14.0, 2.6, 0.11))])
    finish(pad, 0.0012, weighted_normals=False)
    kit.set_material(pad, "rubber")
    stud = lathe("stud", [(0, -0.1430), (0.0030, -0.1430), (0.0036, -0.1420), (0.0036, -0.1390), (0.0024, -0.1380),
                          (0.0024, -0.1320), (0, -0.1320)], (0, 0.3550), 14, axis="y")
    finish(stud, 0.0004)
    cap = prism("grip_cap", mm([(-12.5, 183, 9), (12.5, 183, 9), (12.5, 213, 11), (-12.5, 213, 11)]), -0.0945, -0.0900, "y")
    rotate(cap, -3, "x", (0, -0.092, 0.198))
    finish(cap, 0.0008)
    kit.set_material(stud, "steel_dark")
    kit.set_material(cap, "polymer")


def pump():
    rings = []

    def ring(z, grow):
        middle, half = TUBE * 1000 - 3.0, 19.2 * grow
        rings.append(ring_of(z * 1000, middle + half - 0.4, middle - half, 23.4 * grow, 2.9, -0.04, (12, 10)))

    ring(-0.3050, 0.90)
    ring(-0.3025, 0.985)
    ring(-0.2975, 1.0)
    for i in range(10):
        z = -0.2890 + i * 0.0130
        ring(z - 0.0036, 1.0)
        ring(z - 0.0014, 0.925)
        ring(z + 0.0014, 0.925)
        ring(z + 0.0036, 1.0)
    ring(-0.1635, 1.0)
    ring(-0.1600, 0.93)
    wood = loft("pump", rings)
    finish(wood, 0.0007, angle=24)
    kit.set_material(wood, "wood")
    parts = [box("bar", *sorted((s * 0.0128, s * 0.0148)), TUBE - 0.0042, TUBE + 0.0042, -0.1650, -0.0500, r=0.0008) for s in (-1, 1)]
    parts.append(tube("collar", 0.0152, 0.0127, -0.3095, -0.3030, (0, TUBE), 30))
    parts.append(tube("collar", 0.0152, 0.0127, -0.1620, -0.1540, (0, TUBE), 30))
    for ob in parts:
        finish(ob, 0.0004)
    bars = join(parts, "action_bars")
    kit.set_material(bars, "steel")
    return [wood, bars]


def build():
    root = empty("requiem", extras={"weapon": "requiem"})
    for name, parts, material in (("receiver", receiver(), "steel_dark"), ("barrel", barrel(), "steel_dark"),
                                  ("rear_sight", rear_sight(), "steel")):
        kit.set_material(join(parts, name), material)
    saddle()
    furniture()
    kit.part("pump", pump(), (0, TUBE, -0.215), root, {"part": "pump"})

    bolt = lathe("bolt", [(0, -0.0620), (0.0088, -0.0620), (0.0100, -0.0605), (0.0104, -0.0560), (0.0104, 0.0200), (0, 0.0200)], (0, 0), 28)
    extractor = prism("extractor", mm([(-63, -2.6, 1), (-26, -2.6, 1), (-26, 2.6, 1), (-63, 2.6, 1)]), 0.0080, 0.0109, "x")
    for ob in (bolt, extractor):
        finish(ob, 0.0005)
    block = join([bolt, extractor], "bolt")
    kit.set_material(block, "steel_bright")
    kit.part("bolt", block, (0, 0, 0), root, {"part": "bolt"})
    trigger = prism("trigger", mm([(71, -38), (78.5, -38), (77.5, -50, 8), (74.5, -58.5, 4), (70.0, -63.0, 2), (67.8, -61.5, 1.5),
                                   (71.6, -52, 8)]), -0.0034, 0.0034, "x")
    finish(trigger, 0.0006)
    kit.set_material(trigger, "steel")
    kit.part("trigger", trigger, (0, -0.0380, 0.0750), root, {"part": "trigger"})

    # A loose shell for the reload hand (hidden until picked up).
    hull, head = shell("load_shell", (0, 0, 0), axis="z", segments=20)
    kit.set_material(hull, "shell_red")
    kit.set_material(head, "brass")
    kit.part("shell", [hull, head], (0, 0, 0), root, {"part": "shell"})

    empty("socket_muzzle", (0, 0, -0.474), root)
    empty("socket_eject", (0.016, 0.0, -0.022), root)
    empty("socket_port", (0, -0.045, -0.02), root)
    empty("socket_sight_rear", (0, SIGHT, 0.0670), root)
    empty("socket_sight_front", (0, SIGHT, -0.4495), root)
    for ob in list(bpy.context.scene.objects):
        if ob.parent is None and ob is not root:
            ob.parent = root
    return root, {"ao": 0.02, "uv_tile": 0.04, "alone": ("shell",), "meta": {"class": "shotgun"}}


def surface(s):
    x, y, z = s.p.T
    sides = np.abs(s.flat[:, 0]) > 0.85
    steel, wood = s.of("steel_dark"), s.of("wood")
    body, pipes, stock, slide = s.part("receiver"), s.part("barrel"), s.part("stock"), s.part("pump")
    # Hand-polished receiver, turned tubes, both hot blued.
    tang = body & (s.flat[:, 1] > 0.5) & (s.flat[:, 2] > 0.12)
    s.lines(Z, 0.35, 0.030, 1, body & ~tang, 30)
    s.lines(np.array([0, -0.34, 0.94]), 0.35, 0.022, 1, tang, 30)  # down its slope
    s.ripple(7, 0.014, 2, body)
    s.lines(np.array([1, 0.5, 0]), 0.4, 0.030, 3, pipes, 14)
    s.ripple(0.6, 0.05, 4, s.of("steel", "polymer"))
    s.lines(np.array([1, 0.4, 0]), 0.4, 0.05, 5, s.of("steel_bright"), 12)

    # Markings.
    s.stamp(letters("REQUIEM", "serif", 5.2, 1.2), (-14.6, -7.5, 101), LEFT, 0.24, fill=0.15, bare=0.9)
    s.stamp(letters("CAL. 12/76 MAGNUM", "narrow", 2.4, 1.14), (-14.6, -14.0, 101), LEFT, 0.15, fill=0.2, bare=0.75)
    s.stamp(letters("MANUFACTURE NATIONALE", "narrow", 2.1, 1.12), (-14.6, -18.4, 101), LEFT, 0.14, fill=0.2, bare=0.7)
    s.stamp(letters("R 12 1313", "arial", 3.0, 1.12), (-14.6, -27.5, 101), LEFT, 0.17, fill=0.3, bare=0.55)
    s.stamp(letters("REQVIESCAT IN PACE", "serif", 4.6, 1.25), (14.6, -22.0, 28), RIGHT, 0.22, fill=0.2, bare=0.85)
    for side in (-1, 1):
        for a, b in ((-31.8, 1), (12.0, 1)):
            s.groove([(side * 14.6, a, -72 if side > 0 else 80), (side * 14.6, a, 126)], 0.3, 0.12, facing=(side, 0, 0), dirt=0.3)
    for i, sign in enumerate(("N", "P", "13")):
        s.stamp(letters(sign, "serif", 2.4), (14.6, 1.5, 24 + i * 5.2), RIGHT, 0.2, turn=(-8, 4, 9)[i], fill=0.7)
        s.ring((14.6, 1.5, 24 + i * 5.2), X, 2.0, 0.2, 0.15)
    s.stamp(letters("18,5  CHOKE CYL.", "narrow", 2.0, 1.12), (-10.8, 1.0, -424), LEFT, 0.14, reach=4, fill=0.2, bare=0.7)
    # Pins of the trigger group and screws of the straps and of the carrier.
    for at in ((-29.0, 40.0), (-29.0, 108.0)):
        for side in (-1, 1):
            s.ring((side * 14.4, *at), (side, 0, 0), 2.6, 0.3, 0.22, 3, dome=0.10, dirt=0.8)
    for z0 in (-352, -118):
        s.socket((-17.5, -8.8, z0), -X, 2.0, 6, 0.7)
        s.ring((17.5, -8.8, z0), X, 2.6, 0.3, 0.25, dirt=0.8)
    for z0 in (-50.0, 42.0):
        for y0 in (0.0, -30.0):
            s.ring((-17.6, y0, z0), -X, 2.6, 0.3, 0.3, dirt=0.8)
            s.socket((-17.6, y0, z0), -X, 1.4, 6, 0.6)
    s.socket((13.6, -13.5, -399), X, 2.0, 6, 0.6)
    s.flutes(pipes & s.box(z=(-442.5, -423), y=(-42, -12)) & (np.abs(s.flat[:, 2]) < 0.4), (0, TUBE * 1000, -430), Z, 40, 0.4)
    # Rear sight: screws of the base, scale of the slide, knurled lock. A
    # matted band along the receiver keeps glare out of the ring.
    sight = s.part("rear_sight")
    for z0 in (42.0, 80.0):
        s.ring((0, 20.2, z0), Y, 2.9, 0.3, 0.25, dirt=0.8)
        s.groove([(-2.4, 20.2, z0 - 0.6), (2.4, 20.2, z0 + 0.6)], 0.7, 0.35, facing=Y, dirt=0.9)
    for k in range(-3, 4):
        s.groove([(k * 1.3, 24.8 - abs(k) * 0.55, 74.4), (k * 1.3, 24.8 - abs(k) * 0.55, 73.0 - (k % 3 == 0) * 1.4)], 0.25, 0.12, dirt=0.2)
    s.flutes(sight & s.box(x=(5.3, 7.4), y=(18, 25)) & (np.abs(s.flat[:, 0]) < 0.4), (6.2, 21.4, 65.5), X, 16, 0.3)
    s.ribs(sight & s.facing(Z, 0.4) & s.box(z=(83, 93)), Y, 1.0, 0.2)
    s.ribs(body & s.facing(Y) & s.box(x=(-5.6, 5.6), z=(-73, 108)), X, 0.9, 0.12, 0.5, dirt=0.3)
    s.ribs(pipes & s.box(z=(-448, -432), y=(11, 21)) & (s.flat[:, 1] > 0.3), Z, 1.4, 0.25)
    s.ring((0, -39.2, 101), -X, 3.0, 0.3, 0.2)

    # Shells: flutes of the hull, primer and headstamp.
    for i, (sx, sy, sz) in enumerate(SHELLS):
        where = s.part("saddle_hulls") & (np.abs(z - sz * 1000) < 11) & (np.abs(s.flat[:, 1]) < 0.4)
        s.flutes(where, (sx * 1000, 0, sz * 1000), Y, 34, 0.18, dirt=0.25)
        top = (sx * 1000, (sy + 0.029) * 1000, sz * 1000)
        s.ring(top, Y, 3.1, 0.35, 0.35, dome=0.10, dirt=0.9)
        for k, sign in enumerate(("12", "*", "13", "*")):
            a = math.radians(k * 90 + 35 * i + 20)
            s.stamp(letters(sign, "arial", 1.9), (top[0] + 6.6 * math.sin(a), top[1], top[2] - 6.6 * math.cos(a)), TOP, 0.15,
                    turn=-math.degrees(a), fill=0.8)
    s.flutes(s.part("load_shell_hull") & (np.abs(s.flat[:, 2]) < 0.4), (0, 0, 0), Z, 34, 0.18, dirt=0.25)
    # The folded front of the loose one: six pleats meeting in the middle.
    pleats = lambda a, b: (np.hypot(a, b) < 8.0) * np.clip(1.4 - np.abs(np.sin(3 * np.arctan2(b, a))) * np.hypot(a, b) * 0.9, 0, 1)
    s.stamp(drawing(pleats, 18, 18), (0, 0, -28.6), (-X, Y), 0.5, 0.15, reach=2, fill=0.8)
    s.ring((0, 0, 29), Z, 3.1, 0.35, 0.35, dome=0.10, dirt=0.9)

    # Walnut: growth rings sliced lengthwise, no two alike, a smoky figure,
    # pores open along the grain, under a worn oil finish.
    warp = 9 * s.field(70, 2, 31, (1, 1, 4)) + 2.0 * s.field(15, 2, 32, (1, 1, 7))
    deep = np.hypot(x * 0.9 + 26, y * 0.75 + 60) + warp + z * 0.045
    rings = spread(lambda q: fbm(q, 4.2, 3, seed=1231), np.stack([deep, np.zeros_like(deep), z * 0.02], 1))
    smoky = s.field(30, 3, 33, (1, 1, 5))
    pores = s.field(0.7, 2, 34, (1, 1, 30))
    figure = 0.66 + 0.30 * rings + 0.20 * smoky - 0.36 * step(0.25, 0.75, pores)
    s.tone[wood] = np.clip(figure, 0.05, 1)[wood]
    s.ripple(0.8, 0.10, 35, wood, (1, 1, 24))
    s.ripple(20, 0.02, 36, wood)
    # Checkering on the wrist, inside a double line; the armoury's brand.
    wrist = fillet([(158, -14, 4), (181, -20, 6), (206, -24, 6), (207, -58, 9), (203, -80, 6), (190, -78, 6), (172, -56, 9)])
    face = stock & (np.abs(s.flat[:, 0]) > 0.25)
    s.emboss(face, wrist, 2, 1, 0.16, 0.35, 0.5)
    rim = s.inside(wrist, 2, 1)
    s.checker(face & (rim < -1.2), Z + Y * 0.35, Y - Z * 0.35, 1.9, 0.5, 31, 0.10)
    for side, frame in ((-1, LEFT), (1, RIGHT)):
        s.stamp(letters("PAV. 13", "wide", 8.0, 1.12), (side * 20.0, -70, 335), frame, 0.5, 0.14, 6, fill=0.95)
        s.stamp(letters("N° 86", "wide", 6.0, 1.12), (side * 20.0, -83, 335), frame, 0.5, 0.14, 6, fill=0.95)
    brand = stock & s.box(z=(306, 364), y=(-90, -62))
    s.tone[brand] = np.minimum(s.tone[brand], 1 - 0.9 * np.clip(s.dirt[brand], 0, 1))
    s.ribs(s.of("rubber") & sides & s.box(z=(406.5, 419)), Y, 9.0, 1.6, 0.55, dirt=0.9)
    s.ribs(s.of("rubber") & s.facing(Z, 0.4), Y, 2.4, 0.5, 0.5, dirt=0.6)
    s.ripple(1.0, 0.08, 8, s.of("rubber"))
    # Brass goes brown in a pocket, the hulls get grubby.
    dull = s.of("brass")
    s.tone[dull] = np.clip(0.34 + 0.35 * s.field(5, 3, 51) - 0.25 * step(0.9, 0.5, s.near), 0.03, 0.8)[dull]
    s.dirt[dull] = np.maximum(s.dirt, 0.34 + 0.30 * s.field(3.5, 3, 52))[dull]
    # Palms have darkened the wood where they hold it.
    palm = np.clip(step(60, 20, np.abs(z - 185)) * stock + slide * 0.7, 0, 1)
    s.tone[wood] = np.clip(s.tone - palm * (0.16 + 0.10 * s.field(12, 3, 41)), 0.04, 1)[wood]

    # Burnt powder at the muzzle, bluing gone plum where it is hot.
    s.tone[pipes] = np.clip(0.2 + step(-471, -400, z) * 0.8 + 0.2 * s.field(5, 2, 12), 0, 1)[pipes]

    s.rub(1.15, steel | s.of("steel"))
    s.rub(0.8, wood, chip=2.4)
    s.rub(0.5, s.of("polymer", "rubber", "steel_bright", "brass", "copper", "shell_red"))
    s.polish(body & sides, Z, 0.26 + step(60, 120, z) * 0.16, 1)
    s.polish(body & ~sides, Z, 0.30, 2)
    s.polish(pipes & (y > 8), Z, 0.36, 3)
    s.polish(pipes & (y <= 8), Z, 0.22, 4)
    s.polish(pipes & s.box(z=(-320, -74), y=(-40, -13)), Z, 0.55, 5)
    s.polish(s.part("action_bars"), Z, 0.5, 6)
    s.scratches(90, steel, Z, (8, 60), (0.04, 0.10), 0.03, seed=1, bare=0.7, spray=0.12)
    s.scratches(90, wood, Z, (4, 40), (0.10, 0.30), 0.07, seed=2, bare=0.55, spray=0.5)
    s.scratches(30, s.of("polymer", "shell_red", "brass"), None, (2, 10), (0.05, 0.12), 0.03, seed=3, bare=0.4)
    s.dents(90, steel, (0.4, 1.5), 0.12, 1)
    s.dents(70, wood, (0.8, 3.0), 0.22, 2, 0.10)
    # Blacked so that the lamp never shines back from the line of sight.
    ring = sight & (y > 29)
    s.wear[ring] *= 0.15
    s.slope[ring] *= 0.35
    matt = (body & s.facing(Y) & s.box(x=(-6.2, 6.2), z=(-75, 108))) | (sight & (s.flat[:, 1] > 0.8)) | ring
    s.dirt[matt] = np.maximum(s.dirt[matt], 0.55)
    s.wear[matt] *= 0.5
    s.soil(1.0)
