# VIGILE .45 — a double-stack 1911 pattern pistol (208 mm slide, 127 mm
# barrel, 18 degree grip), black nitride slide over a cerakoted frame,
# stainless barrel and bushing, G10 panels and three tritium sights.
# Bore axis along z at the origin; breech face at z = 0.
import math
import numpy as np
import kit
from arms.fields import step
from kit import fillet, prism, box, cylinder, lathe, loft, tube, boolean, union, intersect, join, move, rotate, empty
from gunkit import finish
from relief import LEFT, REAR, RIGHT, TOP, X, Y, Z, drawing, letters

GRIP = 18.0  # degrees from vertical
MAG_TOP = (0.0, -0.011, 0.0235)
# Side view of a grip panel: z, y and corner radius in mm.
PANEL = ((26.5, -30.5, 4), (61.0, -30.0, 5), (82.5, -110.5, 6), (43.5, -112.5, 6), (30.0, -60.0, 4))


def mag_frame(ob):
    """Built upright (top at origin, down -y, front -z), then tilted with the grip."""
    rotate(ob, -GRIP, "x")
    move(ob, *MAG_TOP)
    return ob


def strap(y):
    """Front and rear of the grip frame at a height (z of both, in metres)."""
    lean = math.tan(math.radians(GRIP))
    return 0.0190 + (-0.0585 - y) * lean, 0.0655 + (-0.0415 - y) * lean


def grip_frame():
    """Grip with half-round straps, as horizontal slices."""
    rings = []
    for y in (-0.0290, -0.0500, -0.0720, -0.0940, -0.1160):
        front, rear = strap(y)
        # A hair wider than the frame: faces in one plane would survive the union.
        pts = fillet([(-0.01045, front, 0.0085), (0.01045, front, 0.0085), (0.01045, rear, 0.0062),
                      (-0.01045, rear, 0.0062)], 0, 3)
        rings.append([(x, y, z) for x, z in pts])
    return loft("grip", rings)


def beavertail():
    """Grip safety: a palm swell that sweeps up under the hammer."""
    rings = []
    path = ((-0.0640, 0.0716, 0.0024, 0.0076), (-0.0560, 0.0700, 0.0034, 0.0080), (-0.0470, 0.0672, 0.0042, 0.0084),
            (-0.0400, 0.0664, 0.0050, 0.0089), (-0.0360, 0.0676, 0.0052, 0.0093), (-0.0325, 0.0710, 0.0050, 0.0095),
            (-0.0298, 0.0758, 0.0044, 0.0095), (-0.0276, 0.0815, 0.0037, 0.0092), (-0.0258, 0.0868, 0.0030, 0.0085),
            (-0.0246, 0.0912, 0.0023, 0.0074), (-0.0239, 0.0940, 0.0016, 0.0058), (-0.0237, 0.0954, 0.0008, 0.0036))
    for i, (y, z, thick, wide) in enumerate(path):
        a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        ty, tz = b[0] - a[0], b[1] - a[1]
        n = math.hypot(ty, tz)
        ty, tz = ty / n, tz / n
        section = fillet([(-wide, -thick), (wide, -thick), (wide, thick), (-wide, thick)], thick * 0.95, 3)
        # Out of the back of the hand is (-tz, ty) turned to face the shooter.
        rings.append([(x, y - tz * d, z + ty * d) for x, d in section])
    return loft("beavertail", rings)


def build():
    root = empty("vigil", extras={"weapon": "vigil"})

    # ------------------------------------------------------------------ slide
    slide = prism("slide", fillet([
        (-0.128, 0.0125, 0.0022),
        (-0.128, -0.0160, 0.0),
        (-0.1245, -0.0185, 0.0),
        (0.079, -0.0185, 0.0008),
        (0.079, 0.0125, 0.0016),
    ]), -0.0117, 0.0117, "x", "steel")
    intersect(slide, prism("section", fillet([
        (-0.0117, -0.0185, 0.0008), (0.0117, -0.0185, 0.0008),
        (0.0117, 0.0125, 0.0085), (-0.0117, 0.0125, 0.0085)]), -0.2, 0.2, "z"))
    cuts = [
        cylinder("c", 0.0094, -0.135, -0.1238, (0, 0), 40),
        cylinder("c", 0.0044, -0.135, -0.1215, (0, -0.0138), 24),
        # Lowered, flared ejection port on the right.
        prism("c", fillet([(-0.0145, -0.0030, 0.0012), (0.0185, -0.0030, 0.0012),
                           (0.0215, 0.03), (-0.0175, 0.03)]), 0.0038, 0.03, "x"),
        # Slide stop notch, lower left.
        box("c", -0.02, -0.0104, -0.0190, -0.0142, 0.0035, 0.0105),
        # Rear face: firing pin stop recess.
        box("c", -0.0052, 0.0052, -0.0125, 0.0045, 0.0785, 0.09),
    ]
    grooves = []
    for s in (-1, 1):
        for i in range(10):
            z = 0.0445 + i * 0.0033
            g = box("c", s * 0.0106 if s > 0 else -0.03, 0.03 if s > 0 else -0.0106,
                    -0.0170, 0.0080, z - 0.00075, z + 0.00075)
            rotate(g, -10, "x", (0, 0, z))
            grooves.append(g)
        for i in range(5):
            z = -0.1135 + i * 0.0033
            g = box("c", s * 0.0106 if s > 0 else -0.03, 0.03 if s > 0 else -0.0106,
                    -0.0160, 0.0060, z - 0.00075, z + 0.00075)
            rotate(g, -10, "x", (0, 0, z))
            grooves.append(g)
    # A flat for the sight plane.
    cuts.append(box("c", -0.02, 0.02, 0.0119, 0.03, -0.2, 0.2))
    cuts.append(join(grooves, "c"))
    boolean(slide, cuts)
    # Extractor, flush on the right, and the firing pin stop plate.
    extractor = box("extractor", 0.0112, 0.0121, 0.0022, 0.0078, 0.012, 0.074, r=0.0014)
    pin_stop = box("pin_stop", -0.0049, 0.0049, -0.0122, 0.0042, 0.0775, 0.0792, r=0.0018)
    pin = cylinder("pin", 0.0016, 0.0788, 0.0797, (0, -0.0036), 16)
    # Novak-style rear sight with a U-notch and two tritium dots.
    rear = prism("rear_sight", fillet([(0.0565, 0.0105), (0.0772, 0.0105), (0.0772, 0.0215, 0.0006),
                                       (0.0680, 0.0215, 0.0008), (0.0575, 0.0160, 0.002)]),
                 -0.0066, 0.0066, "x")
    boolean(rear, [join([box("c", -0.00165, 0.00165, 0.0168, 0.03, 0.05, 0.09),
                         cylinder("c", 0.00165, 0.05, 0.09, (0, 0.0168), 20)], "c")])
    front = prism("front_sight", fillet([(-0.1200, 0.0105), (-0.1080, 0.0105), (-0.1080, 0.0215, 0.0005),
                                         (-0.1130, 0.0215, 0.0006), (-0.1200, 0.0150, 0.0012)]),
                  -0.0017, 0.0017, "x")
    for ob, w in ((slide, 0.00055), (rear, 0.0004), (front, 0.0003)):
        finish(ob, w, 2)
    for ob in (extractor, pin_stop, pin):
        finish(ob, 0.0003, 2)
    slide_steel = join([slide, extractor, pin_stop, pin, rear, front], "slide")
    kit.set_material(slide_steel, "steel")
    dots = []
    for x in (-0.0040, 0.0040):
        dots.append(cylinder("dot", 0.00105, 0.0766, 0.0776, (x, 0.0187), 16))
    dots.append(cylinder("dot", 0.00105, -0.1086, -0.1077, (0, 0.0189), 16))
    rings = []
    for x in (-0.0040, 0.0040):
        rings.append(tube("ring", 0.0016, 0.00105, 0.0764, 0.0774, (x, 0.0187), 20))
    rings.append(tube("ring", 0.0016, 0.00105, -0.1084, -0.1079, (0, 0.0189), 20))
    for d in dots + rings:
        finish(d, 0.0002, 1)
    tritium = join(dots, "slide_tritium")
    kit.set_material(tritium, "tritium")
    ring = join(rings, "slide_rings")
    kit.set_material(ring, "bone")
    # The nose of the slide holds the spring, and leaves the barrel behind.
    bushing = tube("bushing", 0.0093, 0.0074, -0.1305, -0.1240, (0, 0), 44)
    plug = lathe("plug", [(0, -0.1302), (0.0024, -0.1300), (0.0037, -0.1292), (0.0042, -0.1280),
                          (0.0042, -0.1220), (0, -0.1220)], (0, -0.0138), 28)
    boolean(plug, [cylinder("c", 0.0026, -0.14, -0.126, (0, -0.0138), 20)])
    finish(bushing, 0.0004, 2)
    finish(plug, 0.0002, 2)
    nose = join([bushing, plug], "slide_nose")
    kit.set_material(nose, "steel_bright")
    slide_group = empty("slide_action", (0, 0, 0), root, {"part": "slide", "travel": 0.052})
    for ob in (slide_steel, tritium, ring, nose):
        ob.parent = slide_group

    # -------------------------------------------------- barrel, spring guide
    barrel = tube("barrel", 0.0074, 0.0057, -0.1283, -0.024, (0, 0), 40)
    hood = box("hood", -0.0078, 0.0078, -0.0070, 0.0086, -0.0262, 0.0, r=0.0016)
    boolean(hood, [cylinder("c", 0.0058, -0.03, 0.01, (0, 0), 24)])
    crown = tube("crown", 0.0074, 0.0061, -0.1290, -0.1283, (0, 0), 40)
    guide = cylinder("guide", 0.0025, -0.1300, -0.0500, (0, -0.0138), 20)
    for ob, w in ((barrel, 0.0003), (hood, 0.0004), (crown, 0.0002), (guide, 0.0005)):
        finish(ob, w, 2)
    kit.set_material(hood, "steel_bright")
    hood.parent = root
    # Bare in front of the open slide: baked on their own, or they would keep
    # the darkness of the closed one.
    bared = join([barrel, crown, guide], "barrel")
    kit.set_material(bared, "steel_bright")
    kit.part("barrel_seat", bared, (0, 0, 0), root)

    # ------------------------------------------------------------------ frame
    frame = prism("frame", fillet([
        (-0.1210, -0.0185, 0.001),
        (0.0790, -0.0185, 0.0),
        (0.0800, -0.0250, 0.002),
        (0.0700, -0.0380, 0.0),
        (0.0180, -0.0400, 0.0),
        (0.0190, -0.0585, 0.004),
        (-0.0115, -0.0620, 0.010),
        (-0.0240, -0.0480, 0.008),
        (-0.0255, -0.0305, 0.002),
        (-0.1210, -0.0305, 0.0015),
    ]), -0.0102, 0.0102, "x")
    guard_hole = prism("c", fillet([(-0.0180, -0.0292, 0.001), (0.0115, -0.0292, 0.001),
                                    (0.0135, -0.0525, 0.004), (-0.0080, -0.0555, 0.007),
                                    (-0.0180, -0.0460, 0.006)]), -0.03, 0.03, "x")
    narrow = [box("c", s * 0.0052 if s > 0 else -0.03, 0.03 if s > 0 else -0.0052,
                  -0.07, -0.0335, -0.030, 0.0165) for s in (-1, 1)]
    well = prism("c", fillet([(-0.0185, -0.2), (0.0185, -0.2), (0.0185, 0.0), (-0.0185, 0.0)]),
                 -0.0106, 0.0106, "x")
    mag_frame(well)
    # Only open the well at the grip base (magazine seats from below).
    boolean(well, [box("c", -0.05, 0.05, -0.095, 0.1, -0.1, 0.2)])
    rail = prism("rail", [(-0.0106, -0.0303), (0.0106, -0.0303), (0.0106, -0.0318), (0.0080, -0.0335),
                          (0.0080, -0.0346), (-0.0080, -0.0346), (-0.0080, -0.0335), (-0.0106, -0.0318)],
                 -0.1170, -0.0360, "z")
    slots = [box("c", -0.03, 0.03, -0.0400, -0.0322, z - 0.0026, z + 0.0026)
             for z in (-0.1080, -0.0980, -0.0880, -0.0780, -0.0680, -0.0580, -0.0480)]
    boolean(rail, [join(slots, "c")])
    boolean(frame, [guard_hole, join(narrow, "c")])
    union(frame, [grip_frame(), rail])
    boolean(frame, [well])
    finish(frame, 0.0006)
    tail = beavertail()
    finish(tail, 0.0008, angle=40)
    frame = join([frame, tail], "frame")
    kit.set_material(frame, "alloy")
    frame.parent = root

    # Grip panels, G10, with two slotted screws each.
    panels, screws = [], []
    outline = fillet([(z / 1000, y / 1000, r / 1000) for z, y, r in PANEL])
    for s in (-1, 1):
        p = prism("panel", outline, 0.0100 * s, 0.0145 * s, "x")
        wells = []
        for (z, y) in ((0.0445, -0.0405), (0.0640, -0.1000)):
            wells.append(cylinder("c", 0.0033, 0.0137 * s, 0.03 * s, (y, z), 24, axis="x"))
            sc = cylinder("screw", 0.0028, 0.0131 * s, 0.0143 * s, (y, z), 24, axis="x")
            finish(sc, 0.0004)
            screws.append(sc)
        boolean(p, wells)
        finish(p, 0.0021, 2, angle=25)
        panels.append(p)
    grips = join(panels, "grips")
    kit.set_material(grips, "g10")
    grips.parent = root
    screw = join(screws, "grip_screws")
    kit.set_material(screw, "steel_bright")
    screw.parent = root

    # Controls: ambidextrous thumb safety, slide stop, magazine release.
    safety_outline = fillet([(0.0685, -0.0172, 0.003), (0.0455, -0.0188, 0.002), (0.0420, -0.0222, 0.002),
                             (0.0480, -0.0262, 0.002), (0.0650, -0.0272, 0.004), (0.0712, -0.0225, 0.003)])
    safety_l = prism("safety", safety_outline, -0.0127, -0.0101, "x")
    safety_r = prism("safety", safety_outline, 0.0101, 0.0120, "x")
    # Shelves for the thumb.
    shelf = fillet([(0.0470, -0.0186, 0.001), (0.0680, -0.0174, 0.002), (0.0705, -0.0200, 0.0015),
                    (0.0670, -0.0218, 0.001), (0.0480, -0.0216, 0.001)])
    shelf_l = prism("shelf", shelf, -0.0172, -0.0120, "x")
    shelf_r = prism("shelf", shelf, 0.0115, 0.0152, "x")
    stop = prism("stop", fillet([(-0.0225, -0.0200, 0.003), (-0.0120, -0.0183, 0.002), (0.0050, -0.0180, 0.001),
                                 (0.0085, -0.0205, 0.002), (0.0050, -0.0245, 0.002), (-0.0120, -0.0240, 0.002),
                                 (-0.0215, -0.0268, 0.004)]), -0.0126, -0.0101, "x")
    stop_pin = cylinder("stop_pin", 0.0028, 0.0100, 0.0107, (-0.0232, -0.0188), 20, axis="x")
    release = cylinder("release", 0.0042, -0.0128, -0.0100, (-0.0360, 0.0245), 28, axis="x")
    for ob in (safety_l, safety_r, shelf_l, shelf_r, stop, stop_pin, release):
        finish(ob, 0.0004)
    controls = join([safety_l, safety_r, shelf_l, shelf_r, stop_pin, release], "controls")
    kit.set_material(controls, "steel")
    controls.parent = root
    kit.set_material(stop, "steel")
    kit.part("slide_stop", stop, (0, -0.0235, -0.0185), root, {"part": "slide_stop"})

    # Skeletonised hammer, cocked.
    hammer = prism("hammer", fillet([(0.0745, -0.0150, 0.002), (0.0815, -0.0165, 0.003),
                                     (0.0935, 0.0020, 0.004), (0.0925, 0.0085, 0.0025),
                                     (0.0870, 0.0095, 0.002), (0.0830, 0.0030, 0.003),
                                     (0.0765, -0.0060, 0.002)]), -0.0034, 0.0034, "x")
    boolean(hammer, [cylinder("c", 0.0022, -0.01, 0.01, (0.0035, 0.0885), 24, axis="x")])
    for i in range(3):
        g = box("c", -0.01, 0.01, 0.0060 + i * 0.0014, 0.0068 + i * 0.0014, 0.0915, 0.1)
        boolean(hammer, [g])
    finish(hammer, 0.0003, 2)
    kit.set_material(hammer, "steel")
    kit.part("hammer", hammer, (0, -0.0115, 0.0775), root, {"part": "hammer"})

    # Flat-faced skeleton trigger.
    trigger = prism("trigger", fillet([(0.0045, -0.0290), (0.0115, -0.0290), (0.0112, -0.0480, 0.002),
                                       (0.0068, -0.0515, 0.0025), (0.0042, -0.0482, 0.001)]),
                    -0.0036, 0.0036, "x")
    boolean(trigger, [cylinder("c", 0.0012, -0.01, 0.01, (-0.0335, 0.0088), 16, axis="x"),
                      cylinder("c", 0.0012, -0.01, 0.01, (-0.0380, 0.0088), 16, axis="x")])
    finish(trigger, 0.0003, 2)
    kit.set_material(trigger, "steel_bright")
    kit.part("trigger", trigger, (0, -0.030, 0.008), root, {"part": "trigger"})

    # ---------------------------------------------------------------- magazine
    body = box("mag_body", -0.0104, 0.0104, -0.1115, -0.004, -0.0180, 0.0180, r=0.0022)
    lips = box("mag_lips", -0.0078, 0.0078, -0.0045, 0.0, -0.0175, 0.0175, r=0.0015)
    witness = [cylinder("c", 0.0012, -0.02, -0.009, (-0.030 - i * 0.012, 0.004), 12, axis="x") for i in range(5)]
    boolean(body, [join(witness, "c")])
    finish(body, 0.0004, 2)
    finish(lips, 0.0003, 2)
    pad = prism("mag_pad", fillet([(-0.0205, -0.1115, 0.0015), (0.0215, -0.1115, 0.0015),
                                   (0.0215, -0.1225, 0.004), (-0.0205, -0.1225, 0.004)]),
                -0.0128, 0.0128, "x")
    finish(pad, 0.0008, 3)
    case = lathe("case", [(0, 0.0162), (0.0059, 0.0162), (0.0061, 0.0155), (0.0055, 0.0148), (0.0055, 0.0140),
                          (0.0059, 0.0135), (0.0059, -0.0068), (0, -0.0068)], (0, -0.0060), 32)
    bullet = lathe("bullet", [(0, -0.0070), (0.0057, -0.0070), (0.0057, -0.0095), (0.0052, -0.0125),
                              (0.0040, -0.0150), (0.0022, -0.0162), (0, -0.0165)], (0, -0.0060), 32)
    finish(case, 0.0002, 1)
    finish(bullet, 0.0, 1, weighted_normals=False)
    for ob in (body, lips, pad, case, bullet):
        mag_frame(ob)
    mag_steel = join([body, lips], "mag")
    kit.set_material(mag_steel, "steel")
    kit.set_material(pad, "polymer")
    kit.set_material(case, "brass")
    kit.set_material(bullet, "copper")
    case.name = "mag_round_case"
    bullet.name = "mag_round_bullet"
    kit.part("magazine", [mag_steel, pad, case, bullet], MAG_TOP, root,
             {"part": "magazine", "axis": [0, -math.cos(math.radians(GRIP)), math.sin(math.radians(GRIP))]})

    # ------------------------------------------------------------------ sockets
    empty("socket_muzzle", (0, 0, -0.131), root)
    empty("socket_eject", (0.012, 0.006, 0.002), root)
    empty("socket_sight_rear", (0, 0.0215, 0.0772), root)
    empty("socket_sight_front", (0, 0.0215, -0.1080), root)
    empty("socket_grip", (0, -0.070, 0.058), root)
    empty("socket_trigger", (0, -0.040, 0.004), root)
    info = {
        "ao": 0.012,
        "uv_tile": 0.03,
        "alone": ("magazine", "barrel_seat"),
        "meta": {"class": "pistol", "grip_angle": GRIP},
    }
    for ob in list(bpy_objects()):
        if ob.parent is None and ob is not root:
            ob.parent = root
    return root, info


def bpy_objects():
    import bpy
    return bpy.context.scene.objects


def proof(sign, r=1.55):
    """A struck mark: a letter in a ring."""
    glyph, (wide, high) = letters(sign, "serif", r * 0.95, border=0.1)

    def ring(x, y):
        d = np.hypot(x, y * 1.0)
        out = step(0.16, 0.09, np.abs(d - r))
        row = np.clip(((high / 2 - y) / high * glyph.shape[0]).astype(int), 0, glyph.shape[0] - 1)
        column = np.clip(((x + wide / 2) / wide * glyph.shape[1]).astype(int), 0, glyph.shape[1] - 1)
        inside = (np.abs(x) < wide / 2) & (np.abs(y) < high / 2)
        return np.maximum(out, glyph[row, column] * inside)

    return drawing(ring, r * 2.6, r * 2.6)


def surface(s):
    steel, bright, alloy, g10 = s.of("steel"), s.of("steel_bright"), s.of("alloy"), s.of("g10")
    slide = steel & s.box(y=(-19, 23), x=(-11.9, 11.9))
    sides = np.abs(s.flat[:, 0]) > 0.9
    # Ground along the bore, polished by hand, then coated.
    s.lines(Z, 0.42, 0.035, 1, slide & ~s.facing(Z, 0.6) & ~s.facing(-Z, 0.6), 30)
    s.lines(Y, 0.42, 0.04, 2, slide & (s.facing(Z, 0.6) | s.facing(-Z, 0.6)), 20)
    s.ripple(11, 0.016, 3, slide, (1, 1, 2.4))
    s.lines(Z, 0.35, 0.05, 4, bright & s.box(y=(-18, 10), z=(-140, 1)), 14)
    s.ripple(0.55, 0.075, 5, alloy)
    s.ripple(9, 0.02, 6, alloy)
    s.ripple(1.2, 0.05, 7, steel & ~slide)

    # Slide: name, calibre and maker on the left, model and proofs opposite.
    left, right = -11.7, 11.7
    s.stamp(letters("VIGILE", "wide", 5.0, 1.32), (left, -3.4, -46), LEFT, 0.18, fill=0.25, bare=0.7)
    s.stamp(letters("CAL. .45 ACP", "narrow", 2.7, 1.16), (left, -10.7, -61.0), LEFT, 0.14, fill=0.3, bare=0.55)
    s.stamp(letters("MANUFACTURE NATIONALE  1987", "narrow", 2.1, 1.14), (left, -10.7, -23.0), LEFT, 0.13, fill=0.3,
            bare=0.5)
    s.stamp(letters("MLE 87 / 13", "narrow", 3.2, 1.18), (right, -10.6, -70.0), RIGHT, 0.14, fill=0.3, bare=0.6)
    s.stamp(letters("NE PAS UTILISER SANS CHARGEUR", "narrow", 1.55, 1.10), (right, -14.2, -58.0), RIGHT, 0.10)
    for i, sign in enumerate(("N", "P", "V")):
        s.stamp(proof(sign), (right, -4.6, -30.0 - i * 4.6), RIGHT, 0.17, turn=(-7, 5, 12)[i], fill=0.8)
    # Frame: serial number on a milled flat, the inspector's punches.
    s.stamp(letters("G 04417", "arial", 2.7, 1.14), (-10.2, -24.6, -55.0), LEFT, 0.15, fill=0.8)
    s.stamp(letters("G 04417", "arial", 2.7, 1.14), (10.2, -24.6, -62.0), RIGHT, 0.15, fill=0.8)
    s.stamp(proof("13", 1.7), (-10.2, -24.6, -84.0), LEFT, 0.17, turn=9, fill=0.8)
    s.stamp(letters("04417", "arial", 1.9, 1.1), (0.6, 8.6, -13.0), TOP, 0.11, turn=90)
    s.stamp(letters("45 ACP", "arial", 2.1, 1.1), (7.8, 3.2, -13.0), RIGHT, 0.12)
    # Sight plane: fine lines against the glare. Border line of the slide.
    top = slide & s.facing(Y, 0.9) & s.box(x=(-3.2, 3.2), y=(11.5, 12.4), z=(-106, 56))
    s.ribs(top, X, 1.05, 0.16, 0.5, 0.0, 0.35)
    for x in (-1, 1):
        s.groove([(x * 11.7, 5.2, -96), (x * 11.7, 5.2, 41)], 0.35, 0.14, facing=(x, 0, 0), dirt=0.35)
    # Rear sight: serrated face. Firing pin stop, extractor, plunger tube.
    s.ribs(steel & s.facing(Z, 0.8) & s.box(x=(-6.8, 6.8), y=(13.2, 21), z=(76, 78.5)), Y, 0.75, 0.13, 0.5, 0, 0.3)
    s.ring((-9.0, 1.5, 79.0), Z, 1.05, 0.18, 0.14)
    s.ring((9.0, 1.5, 79.0), Z, 1.05, 0.18, 0.14)
    # Frame pins.
    for x in (-1, 1):
        for y, z, r in ((-27.4, 70.2, 1.75), (-28.4, 57.0, 1.35), (-105.4, 82.0, 1.3)):
            s.ring((x * 10.2, y, z), (x, 0, 0), r, 0.22, 0.16, dome=0.05)
        s.ring((x * 10.2, -23.6, 28.6), (x, 0, 0), 1.9, 0.22, 0.16, dome=0.05)
    # Shelves and pads that a thumb must find: cross cuts.
    s.ribs(steel & s.box(x=(-18, -12.6), y=(-19.6, -16.5), z=(48, 69)) & s.facing(Y, 0.6), Z, 1.15, 0.22)
    s.ribs(steel & s.box(x=(11.4, 16), y=(-19.6, -16.5), z=(48, 69)) & s.facing(Y, 0.6), Z, 1.15, 0.22)
    s.ribs(steel & s.box(x=(-13.2, -12.3), y=(-25, -17.8), z=(-3, 7)) & s.facing(-X, 0.8), Z, 1.3, 0.24)
    s.ribs(steel & s.box(x=(-13.2, -12.5), y=(-41, -31), z=(20, 29)) & s.facing(-X, 0.8), Y, 1.2, 0.24)
    # Backstrap and front strap: checkered steel under the palm.
    lean = math.radians(GRIP)
    down, out = np.array([0, -math.cos(lean), math.sin(lean)]), np.array([0, math.sin(lean), math.cos(lean)])
    s.checker(alloy & s.box(x=(-6.4, 6.4), y=(-113, -67)) & (s.flat @ out > 0.8), X, down, 1.25, 0.32)
    s.checker(alloy & s.box(x=(-6.4, 6.4), y=(-113, -61)) & (s.flat @ -out > 0.8), X, down, 1.25, 0.32)
    s.groove([(-6.8, -65.2, 73.6), (6.8, -65.2, 73.6)], 0.4, 0.25, facing=out)

    # Grip panels: diamonds inside a smooth border, screws left clear.
    face = g10 & sides
    rim = s.inside(PANEL, 2, 1)
    screws = np.minimum(np.hypot(s.p[:, 2] - 44.5, s.p[:, 1] + 40.5), np.hypot(s.p[:, 2] - 64.0, s.p[:, 1] + 100.0))
    emblem = np.hypot(s.p[:, 2] - 54.0, s.p[:, 1] + 70.5)
    on, low = s.checker(face & (rim < -4.0) & (screws > 5.2) & (emblem > 8.2), Z, Y, 1.55, 0.42, 34)
    lift = np.zeros(len(s.p))
    lift[on] = low
    for side in (-1, 1):
        for z, y in ((44.5, -40.5), (64.0, -100.0)):
            s.ring((side * 14.4, y, z), (side, 0, 0), 4.9, 0.3, 0.16)
            s.socket((side * 14.3, y, z), (side, 0, 0), 1.35, 6, 0.7)
        s.ring((side * 14.5, -70.5, 54.0), (side, 0, 0), 7.9, 0.35, 0.2)
        s.stamp(letters("13", "serif", 7.0, 0.95), (side * 14.5, -70.5, 54.0), LEFT if side < 0 else RIGHT, 0.32, 0.1)
    # Woven glass in layers: cutting through them leaves contour lines.
    layer = np.sin((np.abs(s.p[:, 0]) - 0.42 * lift + 0.12 * s.field(9, 2, 11)) * 2 * math.pi / 0.78)
    s.tone[g10] = (0.5 + 0.5 * step(-0.5, 0.5, layer))[g10]

    # Hot gases: straw then blue at the muzzle, soot around the breech.
    z = s.p[:, 2]
    heat = step(-116, -131, z) * 0.85 + step(-9, 0, z) * 0.35
    s.tone[bright] = np.clip(1 - heat - 0.16 * s.field(6, 2, 13), 0, 1)[bright]

    # Twenty years of leather: bare front corners, polished serrations.
    s.rub(1.1, slide)
    y = s.p[:, 1]
    leather = np.maximum(step(-74, -134, z) * 0.62, step(24, 70, z) * 0.36) + step(-12, -18.5, y) * 0.2 + 0.12
    s.polish(slide & sides, Z, leather, 1)
    s.polish(slide & s.facing(Y, 0.3) & ~sides, Z, 0.24 + step(-90, -130, z) * 0.25, 2)
    s.polish(alloy & sides, Z, 0.16 + step(-60, -118, z) * 0.22, 3)
    s.polish(alloy & ~sides, Y, 0.3, 4)
    s.rub(1.15, steel & ~slide)
    s.rub(0.9, alloy)
    s.rub(0.5, bright | g10 | s.of("polymer", "brass", "copper"))
    s.scratches(70, slide & sides, Z, (12, 90), (0.03, 0.08), 0.02, seed=1, bare=0.6, spray=0.07)
    s.scratches(14, slide, None, (3, 12), (0.04, 0.1), seed=2, bare=0.6)
    s.scratches(40, alloy, Z, (3, 22), (0.03, 0.09), seed=3, bare=0.6)
    s.scratches(50, steel & s.box(y=(-130, -20)), Y, (10, 70), (0.03, 0.08), 0.02, seed=4, bare=0.7, spray=0.05)
    s.scratches(40, g10, None, (2, 9), (0.08, 0.2), 0.05, seed=5, bare=0.5)
    s.dents(70, steel | alloy, (0.3, 1.0), 0.09, 1)
    s.dents(26, g10 | s.of("polymer"), (0.5, 1.6), 0.16, 2, 0.4)
    s.soil(1.0)
