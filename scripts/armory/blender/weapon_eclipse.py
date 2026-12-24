# ÉCLIPSE — apparatus no. 3 of Project IX, a laboratory instrument turned into
# a weapon around 1950. A sealed ampoule lies in a cage of steel rods between a
# brass collar and a concave mirror; a vial feeds it from below, a copper coil
# and three tines on porcelain send what comes out of it forward. The gauge on
# the left counts the shots that are left. Walnut stock, grip of old bone.
# The axis runs along z at the origin; the player looks down on it from behind.
import math
import bpy
import numpy as np
import gunkit
import kit
from arms.fields import bell, fbm, spread, step
from kit import fillet, prism, box, cylinder, lathe, tube, boolean, union, intersect, join, move, rotate, empty, loft, sweep
from gunkit import mm, mirrored, finish
from relief import LEFT, REAR, RIGHT, TOP, X, Y, Z, drawing, letters

# Finishes of src/armory/vessel.js. Only the names matter to the game, but the
# packer merges materials that look the same.
kit.PRESETS.update({
    "ampoule": ((0.04, 0.42, 0.36), 0.0, 0.08), "phial": ((0.05, 0.50, 0.42), 0.0, 0.10), "mirror": ((0.62, 0.52, 0.34), 1.0, 0.18),
    "porcelain": ((0.70, 0.66, 0.56), 0.0, 0.25), "wax": ((0.30, 0.03, 0.02), 0.0, 0.40), "paper": ((0.66, 0.58, 0.42), 0.0, 0.90),
    "old_brass": ((0.42, 0.31, 0.14), 1.0, 0.45), "old_bone": ((0.55, 0.47, 0.32), 0.0, 0.45), "old_steel": ((0.09, 0.08, 0.08), 0.8, 0.46),
})
# Outline of the ampoule: a neck in the collar, a blown body, a neck in the mirror.
GLASS = ((15.0, -50), (15.6, -60), (18.6, -65.5), (22.2, -71), (24.2, -80), (24.8, -100), (24.8, -144),
         (24.2, -164), (22.2, -173), (18.6, -178.5), (15.6, -184), (15.0, -195))
RODS = (68, 188, 308)  # azimuths: none crosses the player's view
VIAL = -0.052
FOREGRIP = -0.119
BUSHINGS = ((0.0300, 0.0085), (0.0300, -0.0085))
SIGHT = 0.074
DIAL = (-0.0275, 0.0165, 0.0600)  # centre of the gauge, its lean back, its turn to the left
LEAN, TURN = 25, 23
SEAL, CHAMFER = 0.0820, 57  # paper and wax on the left edge of the deck, and its slope


def through_glass(objects, seen=gunkit._visible):
    """Charts get texels by what the player sees of them, and the unwrapper
    takes the glass of the gauge for a wall: the dial behind it is read more
    than any other surface of the weapon."""
    solid = [ob for ob in objects if ob.name != "gauge_glass"]
    views = {ob.name: view for ob, view in zip(solid, seen(solid))}
    views["gauge_glass"] = np.full(len(objects[[ob.name for ob in objects].index("gauge_glass")].data.polygons), 0.04)
    for name, reach in (("porcelain", 11.9), ("needle_mesh", 11.9)):
        ob = next(ob for ob in objects if ob.name == name)
        for i, p in enumerate(ob.data.polygons):
            at = ob.matrix_world @ p.center
            if math.dist((at.x, at.z, -at.y), DIAL) * 1000 < reach:
                views[name][i] = 1.0
    return [views[ob.name] for ob in objects]


gunkit._visible = through_glass


def rows(*points):
    """Profile of a lathe, in millimetres."""
    return [(r / 1000, t / 1000) for r, t in points]


def polar(radius, azimuth):
    a = math.radians(azimuth)
    return radius * math.cos(a), radius * math.sin(a)


def face(obs):
    """Turns pieces built around z toward the player's eye, onto the gauge."""
    for ob in obs:
        rotate(ob, -LEAN, "x")
        rotate(ob, -TURN, "y")
        move(ob, *DIAL)
    return obs


def receiver():
    body = prism("receiver", mm([(-33, 22, 3), (-33, -34, 2), (58, -34, 3), (112, -30, 16), (134, -21, 8), (134, 8, 10),
                                 (92, 23, 22), (60, 23, 4)]), -0.0185, 0.0185, "x")
    intersect(body, prism("c", mirrored([(14, -35, 4), (18.5, -30, 6), (18.5, 9, 10), (9.5, 23.5, 12)]), -0.3, 0.3, "z"))
    boolean(body, [box("c", -0.0042, 0.0042, -0.06, -0.018, 0.002, 0.030, r=0.002)])
    flange = lathe("flange", rows((0, -37), (21.4, -37), (22.4, -36), (22.4, -28), (21.4, -27), (0, -27)), (0, 0), 32)
    end = lathe("end", rows((0, 131), (17.4, 131), (18.6, 132.4), (18.6, 142), (17, 144), (0, 144)), (0, -0.0060), 28)
    # The bar that carries the front, and the mouth of the vial.
    rail = prism("rail", mm([(-28, -27.2), (-28, -39, 2), (-186, -39, 6), (-203, -32, 3), (-203, -27.2)]), -0.0090, 0.0090, "x")
    boolean(rail, [prism("c", mm([(-146, -30.5, 2.4), (-172, -30.5, 2.4), (-172, -35.5, 2.4), (-146, -35.5, 2.4)]), -0.02, 0.02, "x")])
    mouth = lathe("mouth", rows((0, -28), (17.2, -30), (17.2, -42), (18.6, -43.2), (18.6, -48), (17.4, -49), (14.4, -49), (14.4, -46), (0, -46)),
                  (0, VIAL), 22, axis="y")
    # Cover of the mechanism, screwed on the left; sole of the condenser.
    cover = prism("cover", mm([(-22, -28, 4), (50, -28, 4), (50, 5, 4), (-22, 5, 4)]), -0.0203, -0.0180, "x")
    sole = prism("sole", mm([(-20, -12, 3), (64, -12, 3), (64, 12, 3), (-20, 12, 3)]), 0.0180, 0.0212, "x")
    for ob, width in ((body, 0.0013), (flange, 0.0007), (end, 0.0008), (rail, 0.0008), (mouth, 0.0006), (cover, 0.0005), (sole, 0.0005)):
        finish(ob, width)
    return [body, flange, end, rail, mouth, cover, sole]


def lantern():
    """What holds the ampoule: collar, rods, and the mirror in front of it,
    set in rays like the glass of a monstrance."""
    collar = lathe("collar", rows((17, -31), (21.6, -37.6), (28.4, -44.2), (28.8, -45.2), (28.8, -56.0), (27.4, -57.6), (15.6, -58.6)),
                   (0, 0), 44)
    finish(collar, 0.0005)
    nuts, rods = [], []
    for a in RODS:
        x, y = polar(0.0325, a)
        ear = lathe("ear", rows((0, -57.4), (4.2, -57.4), (4.2, -48.4), (3.4, -48.2), (3.2, -44.6), (2.2, -42.8), (0, -42)), (x, y), 10)
        web = box("web", -0.0032, 0.0032, 0.0255, 0.0325, -0.0560, -0.0496)
        rotate(web, a - 90, "z")
        rod = cylinder("rod", 0.0020, -0.193, -0.052, (x, y), 8)
        for ob, width in ((ear, 0.0003), (web, 0.0003), (rod, 0.0)):
            finish(ob, width)
        nuts += [ear, web]
        rods.append(rod)
    mirror = lathe("mirror", rows((15.7, -183.5), (18.5, -190.0), (24, -192.2), (30, -190.6), (35.0, -186.6), (37.2, -187.0), (37.2, -197),
                                  (35.6, -199.4), (18, -203)), (0, 0), 44)
    finish(mirror, 0.0005)
    rays = []
    for i in range(40):
        a = i * 9
        # Open above for the line of sight, below for the hand and the bar.
        if 66 < a < 114 or 238 < a < 302:
            continue
        long, wide = ((15.5, 1.9), (8.5, 1.5), (13.0, 2.2), (8.5, 1.5))[i % 4]
        if i % 4 == 2:  # a flame between the straight ones
            half = ((0, 1.0, 0.0), (0.28, 0.95, 0.55), (0.55, 0.62, -0.45), (0.80, 0.34, 0.30))
            outline = [(wide * w + s, 36.6 + long * t) for t, w, s in half] + [(-0.2, 36.6 + long)]
            outline += [(-wide * w + s, 36.6 + long * t) for t, w, s in reversed(half)]
        else:
            outline = [(wide, 36.6), (wide * 0.8, 36.6 + long * 0.8), (0, 36.6 + long), (-wide * 0.8, 36.6 + long * 0.8), (-wide, 36.6)]
        ray = prism("ray", [(u / 1000, v / 1000) for u, v in outline], -0.1938, -0.1916, "z")
        # Hand cut, knocked about since.
        rotate(ray, 5 * math.sin(i * 2.3), "x", (0, 0.0366, -0.193))
        rotate(ray, a - 90 + 1.1 * math.sin(i * 5.1), "z")
        finish(ray, 0.0004)
        rays.append(ray)
    return [collar, *nuts], rods, mirror, rays


def ampoule():
    glass = lathe("ampoule", rows(*GLASS), (0, 0), 36)
    finish(glass, 0.0, 1, weighted_normals=False)
    return glass


def accelerator():
    """Coil on its porcelain former, three tines on their insulators."""
    former = lathe("former", rows((12, -202), (19.4, -203.4), (19.4, -208.4), (18.4, -209.8), (14.6, -210), (14.6, -251), (18.4, -251.4),
                                  (19.4, -252.8), (19.4, -257), (12, -258)), (0, 0), 24)
    winding = lathe("winding", rows((14.6, -210.4), (17.2, -211.6), (17.2, -249.4), (14.6, -250.6)), (0, 0), 28)
    plate = lathe("plate", rows((0, -256), (22.2, -256), (23.6, -257.6), (23.6, -264), (22.2, -265.6), (0, -265.6)), (0, 0), 28)
    finish(former, 0.0006)
    finish(winding, 0.0)
    finish(plate, 0.0007)
    shell, metal = [former], [plate]
    for a in (90, 210, 330):
        cup = lathe("cup", rows((0, -264), (6.8, -265), (6.6, -268), (4.6, -269.4), (6.3, -272.4), (4.4, -275.4), (5.7, -278.2), (4.0, -281),
                                (4.8, -283.6), (3.2, -287), (0, -287)), (0.0150, 0), 10)
        finish(cup, 0.0005)
        rotate(cup, a, "z")
        shell.append(cup)
        # Forged tines: an oval that thins toward the mouth.
        spine = [(15.0, -280, 2.7, 3.0), (15.6, -305, 3.0, 3.7), (15.2, -340, 2.9, 3.7), (13.2, -385, 2.5, 3.2), (10.4, -430, 2.0, 2.6),
                 (8.4, -468, 1.5, 2.0)]
        rings = [[((c + u * math.cos(k * math.pi / 4)) / 1000, v * math.sin(k * math.pi / 4) / 1000, z / 1000) for k in range(8)]
                 for c, z, u, v in spine]
        tine = loft("tine", rings)
        finish(tine, 0.0, 1, weighted_normals=False)
        rotate(tine, a, "z")
        metal.append(tine)
    for x, y in BUSHINGS:
        bush = lathe("bush", rows((3.0, -181), (4.4, -182.4), (4.4, -203), (3.0, -204.4)), (x, y), 10)
        finish(bush, 0.0005)
        shell.append(bush)
    for z, inner, outer, long in ((-0.3560, 0.0108, 0.0132, 0.0060), (-0.4640, 0.0050, 0.0100, 0.0090)):
        hoop = tube("hoop", outer, inner, z - long, z, (0, 0), 16)
        finish(hoop, 0.0004)
        metal.append(hoop)
    return shell, winding, metal


def gauge():
    bezel = lathe("bezel", rows((0, -11), (7.5, -11), (13.6, -8.4), (13.9, -7.6), (13.9, 1.4), (13.0, 2.7), (11.8, 2.3), (11.5, 0), (0, 0)), (0, 0), 28)
    finish(bezel, 0.0004)
    dial = lathe("dial", rows((0, 0.3), (11.55, 0.3)), (0, 0), 28)
    cover = lathe("cover", rows((0, 2.3), (6, 2.1), (11.8, 1.5)), (0, 0), 24)
    for ob in (dial, cover):
        finish(ob, 0.0, 1, weighted_normals=False)
    hand = prism("needle", mm([(-0.8, -3.6), (0.8, -3.6), (0.5, 4), (0.2, 9.6), (-0.2, 9.6), (-0.5, 4)]), 0.0008, 0.0011, "z")
    hub = cylinder("hub", 0.0014, 0.0006, 0.0015, (0, 0), 10)
    for ob in (hand, hub):
        finish(ob, 0.0)
    needle = join([hand, hub], "needle")
    face([bezel, dial, cover, needle])
    stem = cylinder("stem", 0.0052, -0.0260, -0.0150, (0.0130, 0.0570), 14, axis="x")
    finish(stem, 0.0003)
    return [bezel, stem], dial, cover, needle


def valve():
    """Bleed valve of the collar, on the side away from the eye."""
    seat = lathe("seat", rows((0, 26), (4.0, 26), (4.0, 31), (3.0, 32), (3.0, 34.4), (3.9, 34.8), (3.9, 36.6), (1.4, 37.2), (1.4, 42.6), (0, 43)),
                 (0, -0.0505), 8, axis="y")
    rim = sweep("rim", [(0.0084 * math.cos(math.radians(a)), 0.0412, -0.0505 + 0.0084 * math.sin(math.radians(a))) for a in range(0, 360, 24)],
                0.0014, 5, closed=True)
    finish(seat, 0.0003)
    finish(rim, 0.0, 1, weighted_normals=False)
    out = [seat, rim]
    for a in (20, 140, 260):
        spoke = box("spoke", 0.0012, 0.0078, 0.0404, 0.0420, -0.0010, 0.0010)
        rotate(spoke, a, "y")
        move(spoke, 0, 0, -0.0505)
        finish(spoke, 0.0002)
        out.append(spoke)
    for ob in out:
        rotate(ob, -52, "z")
    return out


def condenser():
    """High-tension condenser, wax paper between two brass caps, strapped to
    the right side: the leads of the coil start there."""
    at = (0.0315, 0.0)
    body = cylinder("wax", 0.0106, -0.0120, 0.0570, at, 24)
    finish(body, 0.0008)
    caps = [lathe("end", rows((0, t0), (11.2, t0), (11.8, t0 + d), (11.8, t0 + 9 * d), (0, t0 + 9 * d)), at, 24) for t0, d in ((-19.6, 1), (64.6, -1))]
    caps += [lathe("post", rows((0, -27), (1.5, -27), (1.5, -24.6), (2.5, -24.2), (2.5, -21.6), (1.6, -21), (1.6, -19), (0, -19)), (at[0], y), 8)
             for y in (-0.0045, 0.0045)]
    # Its earth, on the side of the eye: a stud, a nut, a lead to the frame.
    caps += [cylinder("stud", 0.0015, 0.0640, 0.0705, at, 8), cylinder("nut", 0.0033, 0.0645, 0.0672, at, 6)]
    straps = []
    for z in (-0.0020, 0.0440):
        strap = tube("strap", 0.0117, 0.0104, z - 0.0035, z + 0.0035, at, 16)
        straps.append(strap)
    for ob in caps + straps:
        finish(ob, 0.0004)
    return body, caps, straps


def curve(points, count):
    """Smooth path through points in millimetres (Catmull-Rom)."""
    p = np.array(points, float) / 1000
    p = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    out = []
    for t in np.linspace(0, len(points) - 1, count):
        i = min(int(t), len(points) - 2)
        f, (a, b, c, d) = t - i, p[i:i + 4]
        out.append(tuple(0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)))
    return out


def lines():
    """Two cotton-covered leads to the coil, the capillary of the gauge."""
    leads = [sweep("lead", curve(points, 18), 0.0021, 7) for points in (
        [(31.5, 4.5, -23), (32.5, 5.5, -34), (33.5, 7, -52), (35, 6, -84), (34.5, 5, -120), (32, 7, -156), (30, 8.5, -180), (30, 8.5, -204),
         (28, 7, -218), (17, 4, -226)],
        [(31.5, -4.5, -23), (32.5, -5, -34), (33.8, -6, -52), (36, -10, -88), (35.5, -12, -126), (32.5, -10, -160), (30, -8.5, -180),
         (30, -8.5, -204), (28.5, -7, -224), (17, -4, -238)])]
    leads.append(sweep("earth", curve([(31.5, 0, 68), (30.5, -4.5, 69.5), (27.5, -11, 67.5), (22, -15.5, 62), (18.2, -16.5, 55)], 10), 0.0016, 6))
    turns = [(-26.0 + 3.4 * math.sin(a), -1.0 - 3.4 * math.cos(a), 36 - 2.8 * a / math.pi) for a in np.linspace(0, 4 * math.pi, 13)]
    pipe = sweep("capillary", curve([(-25, 5, 55), (-26.5, -3, 47), *turns, (-24.5, -3, 12), (-23, 1, -8), (-24, 3, -28), (-26, 3, -46)], 32), 0.0012, 5)
    for ob in (*leads, pipe):
        finish(ob, 0.0, 1, weighted_normals=False)
    return leads, pipe


def sight():
    """A lens of the optical bench: brass ring on a steel post, clamped in a
    foot, its height set by a knurled screw."""
    foot = prism("foot", mm([(-20, 22, 1), (38, 22, 1), (38, 26, 2), (30, 29, 5), (-12, 29, 5), (-20, 26, 2)]), -0.0068, 0.0068, "x")
    clamp = lathe("clamp", rows((0, 27), (6.4, 27), (6.4, 37.4), (5.6, 38.4), (0, 38.4)), (0, 0.0115), 16, axis="y")
    post = cylinder("post", 0.0033, 0.030, 0.0590, (0, 0.0115), 12, axis="y")
    neck = lathe("neck", rows((0, 50.5), (4.4, 50.5), (4.4, 55.4), (5.6, 57), (5.6, 60), (0, 60)), (0, 0.0115), 14, axis="y")
    screw = lathe("screw", rows((0, 5.6), (1.7, 5.6), (1.7, 9.4), (4.6, 9.8), (4.6, 13.4), (4.0, 14), (0, 14)), (0.0328, 0.0115), 14, axis="x")
    for ob, width in ((foot, 0.0009), (clamp, 0.0005), (post, 0.0), (neck, 0.0004), (screw, 0.0003)):
        finish(ob, width)
    ring = tube("ring", 0.0172, 0.0152, 0.0040, 0.0180, (0, SIGHT), 34)
    lip = tube("lip", 0.0181, 0.0150, 0.0172, 0.0202, (0, SIGHT), 34)
    knob = lathe("knob", rows((0, 16.5), (3.2, 16.5), (3.2, 18.5), (4.9, 19), (4.9, 23.6), (0, 24)), (SIGHT, 0.0120), 14, axis="x")
    for ob in (ring, lip, knob):
        finish(ob, 0.0003)
    glass = lathe("sight_glass", rows((0, 11.6), (15.2, 11.6)), (0, SIGHT), 32)
    finish(glass, 0.0, 1, weighted_normals=False)
    kit.set_material(glass, "lens")
    glass["reticle"] = "eclipse"
    return [foot, clamp, post], [neck, screw, ring, lip, knob]


def marks():
    """Maker's plate; the strip of paper and the wax that seal the mechanism."""
    plate = prism("plate", mm([(-15, -24, 1.5), (43, -24, 1.5), (43, -6, 1.5), (-15, -6, 1.5)]), -0.0212, -0.0200, "x")
    finish(plate, 0.0003)
    # The strip runs from the deck over its edge and down the left flank.
    under = ((-1.5, 23.3), (-9.4, 23.3), (-18.4, 9.6), (-18.4, -13))
    over = ((-18.85, -13), (-18.9, 9.8), (-9.7, 23.85), (-1.5, 23.85))
    strip = prism("strip", mm([*under, *over]), SEAL - 0.0072, SEAL + 0.0072, "z")
    torn = ((-9, -30), (-9, -10.4), (-5.6, -11.9), (-3.8, -10.9), (-1.9, -12.6), (0.4, -11.9), (2.0, -9.6), (3.7, -10.7), (5.6, -7.4), (9, -8.3), (9, -30))
    boolean(strip, [prism("c", [(SEAL + a / 1000, b / 1000) for a, b in torn], -0.03, 0.0, "x")])
    finish(strip, 0.0)
    wax = lathe("wax", rows((8.8, 0.0), (8.6, 1.3), (7.2, 2.5), (6.2, 1.8), (0, 1.8)), (0, 0), 16, axis="y")
    for v in wax.data.vertices:  # it ran before it set
        x, z = v.co.x, -v.co.y
        a = math.atan2(z, x)
        k = 1 + (0.10 * math.sin(2 * a + 0.6) + 0.07 * math.sin(3 * a + 2) + 0.05 * math.sin(5 * a)) * min(1, math.hypot(x, z) / 0.008) ** 3
        v.co.x, v.co.y = x * k, -z * k
    rotate(wax, CHAMFER, "z")
    move(wax, -0.0140, 0.0166, SEAL)
    finish(wax, 0.0005, weighted_normals=False)
    return plate, strip, wax


def grip():
    """Two scales of bone riveted on a steel tang; brass pommel and guard."""
    slope = math.tan(math.radians(16))

    def middle(y):
        return 78 + (-y - 28) * slope

    def slab(name, half, more, r, levels):
        # Each level: height, scale, front and rear edges off the middle.
        return loft(name, [[(x / 1000, y / 1000, (middle(y) + d) / 1000) for x, d in
                            fillet([(-half * k, a - more, r), (half * k, a - more, r), (half * k, b + more, r), (-half * k, b + more, r)], 0, 3)]
                           for y, k, a, b in levels])

    levels = [(-31, 0.96, -21.5, 18.5), (-42, 0.98, -19.6, 19.4), (-56, 1.03, -19.6, 21.6), (-74, 1.06, -21.4, 22.8), (-94, 1.05, -22.0, 21.6),
              (-112, 1.0, -20.6, 20.2), (-129, 0.98, -21.6, 20.6)]
    bone = slab("scales", 13.6, 0.0, 9.5, levels)
    finish(bone, 0.0006, weighted_normals=False)
    tang = slab("tang", 2.6, 0.9, 1.0, levels)
    finish(tang, 0.0004)
    pommel = lathe("pommel", rows((0, -141), (9, -141), (16.5, -138.5), (18.4, -135), (18.4, -131.5), (16.8, -129), (0, -129)), (0, 0), 22, axis="y")
    for v in pommel.data.vertices:  # oval, like the grip
        v.co.x *= 0.80
        v.co.y *= 1.14
    rotate(pommel, -9, "x", (0, -0.135, 0))
    move(pommel, 0, 0, middle(-135) / 1000)
    finish(pommel, 0.0005)
    guard = prism("guard", mm([(-6, -30), (-5, -42, 9), (6, -54, 13), (29, -57.4, 14), (50, -52, 12), (58, -40, 8), (63, -30)]), -0.0050, 0.0050, "x")
    boolean(guard, [prism("c", mm([(-2.4, -20), (-1.6, -40, 7), (8, -50.6, 11), (29, -53.8, 12), (47.6, -48.8, 10), (54.2, -38, 6), (58, -20)]),
                          -0.03, 0.03, "x")])
    finish(guard, 0.0009, angle=40)
    trigger = prism("trigger", mm([(30, -26), (37, -26), (36.4, -36, 9), (32.8, -44.4, 5), (27.8, -49.2, 2), (26, -47.8, 1.4), (29.4, -38, 9)]),
                    -0.0032, 0.0032, "x")
    finish(trigger, 0.0006)
    return bone, tang, [pommel, guard], trigger


def stock():
    """Walnut, hollowed for the shoulder, with a crescent plate of brass."""
    shape = ((142, 15.4, 9.4, -21.4, 2.3), (150, 15.8, 10.2, -23.0, 2.4), (170, 15.4, 9.6, -29.0, 2.4), (200, 15.6, 7.0, -40.0, 2.5),
             (232, 16.2, 4.0, -54.0, 2.6), (262, 17.0, 1.4, -68.0, 2.7), (292, 17.6, -1.0, -83.0, 2.9), (318, 18.0, -2.6, -97.0, 3.0))
    rings = []
    for z, half, top, low, power in shape:
        ring = []
        for k in range(22):
            a = 2 * math.pi * (k + 0.5) / 22
            c, s = math.cos(a), math.sin(a)
            u, v = (math.copysign(abs(q) ** (2 / power), q) for q in (c, s))
            ring.append((u * half * (1 - 0.12 * v) / 1000, ((top + low) / 2 + v * (top - low) / 2) / 1000, z / 1000))
        rings.append(ring)
    wood = loft("stock", rings)
    hollow = (0.3990, -0.0440)  # centre of the crescent
    boolean(wood, [cylinder("c", 0.1000, -0.05, 0.05, (hollow[1], hollow[0]), 60, axis="x")])
    finish(wood, 0.0010, angle=40, weighted_normals=False)
    outline, inner = ([(hollow[0] - r * math.cos(math.radians(a)), hollow[1] + r * math.sin(math.radians(a))) for a in turns]
                      for r, turns in ((0.0996, range(-34, 35, 4)), (0.0962, range(34, -35, -4))))
    butt = prism("butt", outline + inner, -0.0176, 0.0176, "x")
    finish(butt, 0.0008)
    return wood, butt


def foregrip():
    wood = lathe("foregrip", rows((0, -44), (13.0, -44), (14.2, -47), (15.6, -56), (15.9, -64), (14.6, -80), (14.0, -92), (14.8, -105),
                                  (15.8, -114), (15.2, -121), (13.4, -125.5), (0, -125.5)), (0, FOREGRIP), 22, axis="y")
    finish(wood, 0.0008, angle=40, weighted_normals=False)
    ends = [lathe("ferrule", rows((0, -33), (12.4, -33), (13.8, -35), (13.8, -44.6), (13.2, -45.4), (0, -45.4)), (0, FOREGRIP), 22, axis="y"),
            lathe("cap", rows((0, -125), (13.6, -125.4), (13.0, -129.4), (8, -131.5), (3.0, -131.8), (2.8, -134.4), (0, -134.6)),
                  (0, FOREGRIP), 22, axis="y")]
    for ob in ends:
        finish(ob, 0.0005)
    return wood, ends


def vial(root):
    """The charge: a glass tube between brass caps, a ring to pull it by."""
    glass = lathe("phial", rows((8, -50), (11.4, -51.5), (11.8, -54), (11.8, -90), (11.4, -92.5), (8, -94)), (0, VIAL), 24, axis="y")
    finish(glass, 0.0, 1, weighted_normals=False)
    head = lathe("head", rows((0, -31), (9, -31), (10.5, -32.5), (13.4, -33.4), (13.4, -53), (12.8, -54), (0, -54)), (0, VIAL), 24, axis="y")
    foot = lathe("foot", rows((0, -90), (12.8, -90), (13.4, -91), (13.4, -101), (12.4, -102.8), (0, -103.4)), (0, VIAL), 24, axis="y")
    for ob in (head, foot):
        finish(ob, 0.0004)
    loop = sweep("loop", [(0.0062 * math.cos(math.radians(a)), -0.1090 + 0.0062 * math.sin(math.radians(a)), VIAL) for a in range(0, 360, 30)],
                 0.0012, 5, closed=True)
    finish(loop, 0.0, 1, weighted_normals=False)
    kit.set_material(glass, "phial")
    caps = join([head, foot, loop], "phial_caps")
    kit.set_material(caps, "old_brass")
    kit.part("magazine", [glass, caps], (0, -0.0300, VIAL), root, {"part": "magazine", "axis": [0, -1, 0]})


def build():
    root = empty("eclipse", extras={"weapon": "eclipse"})
    collar, rods, mirror, rays = lantern()
    porcelain, winding, tines = accelerator()
    bezel, dial, cover, needle = gauge()
    wax, caps, straps = condenser()
    leads, capillary = lines()
    dark, bright = sight()
    bone, tang, trim, trigger = grip()
    wood, butt = stock()
    fore, ends = foregrip()
    glass = ampoule()
    plate, strip, wax_seal = marks()
    for name, parts, material in (
        ("receiver", receiver() + dark, "old_steel"), ("tines", [*tines, *rods, *straps, tang], "steel"),
        ("collar", [*collar, *valve(), *rays, *bezel, *caps], "old_brass"), ("trim", [*trim, *ends, butt, *bright, plate], "old_brass"),
        ("mirror", [mirror], "mirror"), ("porcelain", [*porcelain, dial], "porcelain"), ("winding", [winding, capillary], "copper"),
        ("leads", leads, "cloth"), ("scales", [bone], "old_bone"),
        ("walnut", [wood, fore], "wood"), ("gauge_glass", [cover], "glass"), ("ampoule", [glass], "ampoule"),
        ("seal", [wax_seal], "wax"), ("paper", [strip, wax], "paper"),
    ):
        kit.set_material(join(parts, name), material)
    vial(root)
    kit.set_material(needle, "porcelain")  # painted: what burns the steel spares it
    lean, turn = math.radians(LEAN), math.radians(TURN)
    kit.part("needle", needle, DIAL, root, {"part": "needle", "axis": [-math.sin(turn) * math.cos(lean), math.sin(lean), math.cos(turn) * math.cos(lean)]})
    kit.set_material(trigger, "old_brass")
    kit.part("trigger", trigger, (0, -0.0260, 0.0330), root, {"part": "trigger"})

    empty("socket_muzzle", (0, 0, -0.476), root)
    empty("socket_eject", (0, -0.08, VIAL), root)
    empty("socket_sight_rear", (0, SIGHT, 0.0116), root)
    empty("socket_sight_front", (0, SIGHT, -0.200), root)
    empty("socket_core", (0, 0, (GLASS[0][1] + GLASS[-1][1]) / 2000), root)
    for ob in list(bpy.context.scene.objects):
        if ob.parent is None and ob is not root:
            ob.parent = root
    return root, {"ao": 0.02, "uv_tile": 0.04, "alone": ("magazine",), "meta": {"class": "energy"}}


def around(s, text, face, high, radius, centre, middle, tilt, step_deg, **how):
    """A legend along a circle of the axis z, on a cone that leans back by
    `tilt` degrees: read from behind, centred on the azimuth `middle`."""
    c, k = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    for i, sign in enumerate(text):
        if sign == " ":
            continue
        a = math.radians(middle - (i - (len(text) - 1) / 2) * step_deg)
        out = np.array([math.cos(a), math.sin(a), 0])
        n, v = out * c + np.array([0, 0, k]), out * k - np.array([0, 0, c])
        at = np.array([out[0] * radius, out[1] * radius, centre])
        s.stamp(letters(sign, face, high), at, (np.cross(v, n), v), **how)


def dial(s):
    """White enamel: eighteen divisions over three quarters of a turn."""
    lean, turn = math.radians(LEAN), math.radians(TURN)
    u = np.array([math.cos(turn), 0, math.sin(turn)])
    v = np.array([math.sin(turn) * math.sin(lean), math.cos(lean), -math.cos(turn) * math.sin(lean)])
    at = np.array(DIAL) * 1000

    def scale(a, b):
        r = np.hypot(a, b)
        t = (135 - np.degrees(np.arctan2(-a, b))) / 270 * 18  # divisions from zero
        off = np.abs(t - np.round(t)) * math.radians(15) * r
        major = np.round(t) % 3 == 0
        on = (t > -0.4) & (t < 18.4)
        tick = step(np.where(major, 0.36, 0.20), np.where(major, 0.24, 0.10), off) * (r > np.where(major, 7.2, 8.6)) * (r < 10.4) * on
        line = step(0.24, 0.12, np.abs(r - 10.3)) * on
        low = (t > -0.05) & (t < 3) & (r > 8.8) & (r < 10.3)  # the last shots
        return np.maximum(np.maximum(tick, line), low)

    how = dict(depth=0.02, soft=0.03, reach=0.9, fill=1.0, lip=0.0)
    s.stamp(drawing(scale, 23, 23, 30), at, (u, v), **how)
    for value in (0, 6, 12, 18):
        a = math.radians(135 - value * 15)
        s.stamp(letters(str(value), "narrow", 3.2), at + (-math.sin(a) * u + math.cos(a) * v) * 5.0, (u, v), **how)
    s.stamp(letters("IX", "serif", 2.6), at - 7.4 * v, (u, v), **how)


def surface(s):
    x, y, z = s.p.T
    flank = np.abs(s.flat[:, 0]) > 0.85
    steel, brass, wood, bone = s.of("steel_dark", "old_steel"), s.of("old_brass"), s.of("wood"), s.of("old_bone")
    body, paper, glass = s.part("receiver"), s.of("paper"), s.of("ampoule", "phial")
    off = np.linalg.norm(s.p - np.array(DIAL) * 1000, axis=1)  # from the centre of the gauge
    enamel, china = s.part("porcelain") & (off < 12), s.part("porcelain") & (off >= 12)
    # Shaped by hand, turned on a small lathe, blued.
    s.lines(Z, 0.35, 0.022, 1, body & flank, 30)
    s.ripple(9, 0.010, 2, body)
    s.lines(np.array([1, 0.6, 0]), 0.4, 0.022, 3, brass & (np.abs(s.flat[:, 2]) < 0.7), 14)
    s.ripple(6, 0.012, 4, brass)
    s.ripple(5, 0.055, 5, s.part("tines") & (z < -270))  # forged
    s.ripple(1.2, 0.05, 6, s.part("tines") & (z < -270))

    # Slotted screws of the cover, of the foot of the lens, of the flange.
    for i, (y0, z0) in enumerate(((1.6, -18.6), (1.6, 46.6), (-25.4, -18.6), (-25.4, 46.6))):
        s.ring((-20.3, y0, z0), -X, 1.8, 0.3, 0.3, dirt=0.9)
        a = 0.7 + i * 1.9
        s.groove([(-20.3, y0 - 1.5 * math.sin(a), z0 - 1.5 * math.cos(a)), (-20.3, y0 + 1.5 * math.sin(a), z0 + 1.5 * math.cos(a))], 0.5, 0.35,
                 facing=-X, dirt=0.95)
    for z0 in (-5.0, 29.0):
        s.ring((0, 29, z0), Y, 2.3, 0.35, 0.3, dirt=0.9)
        s.groove([(-1.7, 29, z0 - 0.9), (1.7, 29, z0 + 0.9)], 0.6, 0.4, facing=Y, dirt=0.95)
    # Stencilled number, proof marks, the rule of the house.
    s.stamp(letters("IX — 950", "narrow", 8.0, 1.12), (-18.5, -21.0, 96), LEFT, 0.0, 0.12, fill=0.0, bare=0.5, lip=0.0)
    s.stamp(letters("NE RIEN PROMETTRE AV VIDE", "serif", 3.0, 1.14), (18.5, -20.5, 84), RIGHT, 0.2, fill=0.25, bare=0.8)
    for i, sign in enumerate(("P", "9", "+")):
        s.stamp(letters(sign, "serif", 2.2), (-18.5, -4.5, 100 + i * 5), LEFT, 0.2, turn=(6, -5, 11)[i], fill=0.8)
        s.ring((-18.5, -4.5, 100 + i * 5), -X, 1.9, 0.2, 0.15)
    s.stamp(letters("3", "arial", 2.6), (0, 21.5, 48), TOP, 0.2, reach=4, fill=0.8)
    # Knurls: ring nut of the stock, collar, screws of the lens, pommel.
    turned = np.abs(s.flat[:, 2]) < 0.4
    s.flutes(body & s.box(z=(133.4, 141)) & turned, (0, -6, 137), Z, 72, 0.35)
    s.flutes(s.part("collar") & s.box(z=(-53.6, -47.6)) & turned & (np.hypot(x, y) > 28), (0, 0, -50), Z, 110, 0.35)
    for z0 in (-46.8, -54.4):
        s.groove([(28.8 * math.cos(a), 28.8 * math.sin(a), z0) for a in np.linspace(0, 2 * math.pi, 49)], 0.5, 0.3, dirt=0.8)
    for at, low, high in (((0, 32.8, 11.5), 9.6, 13.6), ((0, 74, 12), 18.9, 23.7)):
        s.flutes(s.part("trim") & s.box(x=(low, high), y=(at[1] - 6, at[1] + 6), z=(5, 18)) & (np.abs(s.flat[:, 0]) < 0.4), at, X, 28, 0.35)
    # Matthew 27:45, along the bezel, where only its bearer reads it.
    around(s, "ET TENEBRÆ FACTÆ SVNT", "serif", 3.6, 25.0, -40.9, 112, 45.8, 8.2, depth=0.25, reach=1.0, fill=0.95, bare=0.0, lip=0.8)
    # Divisions on the ears of the mirror, numbered insulators.
    s.ribs(s.part("mirror") & s.box(z=(-196, -188)) & turned, Z, 2.2, 0.2, 0.4)

    # Gauge. The bake takes its glass for an obstacle, and the dial for a hole.
    under = enamel | s.part("needle_mesh")
    s.ao[under], s.near[under], s.crest[under] = 0.8, 1.0, 0.0
    s.tone[enamel] = np.clip(1.0 - 0.6 * step(8.5, 11.5, off) * (0.7 + 0.8 * s.field(5, 2, 75)), 0.1, 1)[enamel]
    dial(s)

    # Condenser: impregnated paper, its label, the skull everybody ignores.
    way = (np.array([0, 0, -1.0]), np.array([-0.55, 0.835, 0]))
    out = np.array([0.835, 0.55, 0]) * 10.6 + np.array([31.5, 0, 0])
    for text, face, high, up in (("CONDENSATEUR", "narrow", 2.6, 3.4), ("0,05 µF   25 000 V", "narrow", 2.1, 0.0), ("NE PAS TOUCHER", "narrow", 1.8, -3.0)):
        s.stamp(letters(text, face, high, 1.15), (out + way[1] * up) * (1, 1, 0) + (0, 0, 21), way, 0.0, reach=3, fill=0.9, lip=0.0)
    s.stamp(letters("DANGER", "narrow", 3.6, 1.2), (29.5, 10.4, 21), (Z, X), 0.0, reach=3, fill=0.95, lip=0.0)
    s.ring((31.5, 0, 64.6), Z, 9.6, 0.35, 0.3, dirt=0.8)
    s.stamp(letters("HT", "narrow", 3.0, 1.2), (31.5, 6.3, 64.6), REAR, 0.2, reach=0.6, fill=0.9)
    s.stamp(letters("+", "arial", 3.4), (36.8, -3.6, 64.6), REAR, 0.2, reach=0.6, fill=0.9)
    # The strip of the seal: printed form, date in ink, a signature.
    s.stamp(letters("SCELLÉ", "narrow", 2.9, 1.1), (-18.9, 3.6, 82), LEFT, 0.0, reach=0.8, fill=0.95, lip=0.0)
    s.stamp(letters("N° 9", "serif", 2.2), (-18.9, -0.4, 82), LEFT, 0.0, reach=0.8, fill=0.9, lip=0.0)
    s.stamp(letters("NE PAS ROMPRE", "narrow", 1.3, 1.1), (-18.9, -3.8, 82), LEFT, 0.0, reach=0.8, fill=0.9, lip=0.0)
    hand = lambda a, b: step(0.34, 0.12, np.abs(b - 1.1 * np.sin(a * 2.3 + 0.6 * np.sin(a * 5)) * np.exp(-np.square(a / 4.2)) - 0.16 * a)) * (np.abs(a) < 5)
    s.stamp(drawing(hand, 11, 5), (-18.9, -8.2, 82), LEFT, 0.0, reach=0.8, fill=0.75, lip=0.0)
    # Wax: a black sun pressed by a ring, cracked since.
    slope = math.radians(CHAMFER)
    up = np.array([-math.sin(slope), math.cos(slope), 0])
    side = np.array([math.cos(slope), math.sin(slope), 0])

    def sun(a, b):
        r, t = np.hypot(a, b), np.arctan2(b, a)
        rays = step(0.25, 0.75, 0.5 + 0.5 * np.cos(t * 14)) * (r > 3.2) * (r < 4.9 + 0.5 * np.cos(t * 7))
        return np.maximum(step(2.6, 2.4, r), rays)

    top = np.array([-14.0, 16.6, 82]) + up * 1.8
    s.stamp(drawing(sun, 12, 12), top, (side, np.array([0, 0, -1.0])), 0.55, 0.12, reach=1.6, fill=0.75, lip=0.5)
    crack = [top + side * a + np.array([0, 0, -b]) for a, b in ((-8.5, -2.6), (-5, -1.2), (-3.4, -2.2), (-0.5, 0.2), (1.8, -0.4), (4.2, 1.9), (8.5, 2.6))]
    s.groove(crack, 0.45, 0.5, reach=1.6, dirt=1.0)

    # Coil: enamelled wire, turn by turn, scorched in the middle.
    coil = s.part("winding") & s.box(z=(-251, -210)) & (np.hypot(x, y) > 14)
    s.ribs(coil, Z, 1.25, 0.42, 0.34, dirt=0.75)
    s.tone[coil] = np.clip(0.75 - 0.6 * bell(z + 232, 8) + 0.35 * s.field(6, 2, 61), 0.05, 1)[coil]
    # Cotton braid.
    s.checker(s.of("cloth"), Z, np.array([1.0, 1.0, 0]), 1.1, 0.35, 42, 0.10)
    # Tines: straw, then blue, then burnt, toward the mouth.
    fork = s.part("tines") & (z < -262)
    s.tone[fork] = np.clip(0.95 - 0.95 * step(-300, -445, z) + 0.22 * s.field(9, 2, 62), 0, 1)[fork]
    s.dirt[fork] = np.maximum(s.dirt, 0.7 * step(-425, -470, z + 6 * s.field(4, 2, 63)))[fork]

    # Seventy years in a cellar: the bluing went plum, then brown in patches,
    # and rust has eaten the corners that nobody wiped. Heat behind the collar.
    age = s.field(15, 3, 24) + 0.3 * s.field(3.5, 1, 25) + 0.8 * step(0.95, 0.45, s.near)
    s.tone[body] = np.clip(0.95 - 0.62 * step(0.02, 0.75, age) - 0.45 * step(-22, -34, z) * step(-0.4, 0.5, s.field(8, 2, 26)), 0.05, 1)[body]
    pits = step(0.36, 0.60, s.field(1.3, 2, 27)) * step(0.10, 0.62, age + 0.25 * s.crest)
    s.tone[body] = np.minimum(s.tone, 1 - 0.95 * pits)[body]
    s.dirt[body] = np.maximum(s.dirt, 0.42 * pits)[body]
    s.ripple(1.3, 0.10, 27, body & (pits > 0.3))
    # Oil that ran out of the cover, down the flank.
    drip = step(0.30, 0.62, s.field(2.6, 2, 28, (1, 9, 1))) * step(-3, -24, y) * step(-16, -8, z) * step(52, 40, z)
    s.dirt[body & flank] = np.maximum(s.dirt, 0.5 * drip)[body & flank]

    # Porcelain: crazed glaze, brown where it leaked, tracks of old arcs.
    craze = 1 - step(0.0, 0.05, np.abs(s.field(4.5, 2, 71)))
    s.dirt[china] = np.maximum(s.dirt, craze * 0.40 * step(-0.2, 0.4, s.field(16, 2, 72)))[china]
    s.tone[china] = np.clip(0.80 + 0.45 * s.field(11, 2, 73), 0.15, 1)[china]
    front = china & (z < -262)
    s.dirt[front] = np.maximum(s.dirt, 0.85 * step(0.15, 0.7, s.field(5, 3, 74, (1, 1, 4)) + 0.25))[front]

    # Walnut: growth rings sliced lengthwise, a smoky figure, open pores.
    along = np.where(s.part("walnut") & (z < -90), y, z)  # the foregrip stands upright
    q = np.where((z < -90)[:, None], np.stack([x, z + 119, y], 1), s.p)
    warp = 9 * s.field(70, 2, 31, (1, 1, 4)) + 2.0 * s.field(15, 2, 32, (1, 1, 7))
    deep = np.hypot(q[:, 0] * 0.9 + 22, q[:, 1] * 0.75 + 48) + warp + along * 0.05
    rings = spread(lambda p: fbm(p, 4.0, 3, seed=950), np.stack([deep, np.zeros_like(deep), along * 0.02], 1))
    smoky = s.field(30, 3, 33, (1, 1, 5))
    long = np.where(z < -90, s.field(0.7, 2, 34, (1, 30, 1)), s.field(0.7, 2, 34, (1, 1, 30)))
    s.tone[wood] = np.clip(0.54 + 0.40 * rings + 0.20 * smoky, 0.04, 1)[wood]
    s.dirt[wood] = np.maximum(s.dirt, 0.5 * step(0.25, 0.75, long))[wood]
    s.ripple(0.8, 0.10, 35, wood & (z > 0), (1, 1, 24))
    s.ripple(0.8, 0.10, 35, wood & (z < 0), (1, 24, 1))
    s.ripple(20, 0.02, 36, wood)
    for y0 in (-66, -88, -110):
        s.groove([(15.4 * math.cos(a), y0, -119 + 15.4 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 33)], 0.7, 0.35, reach=3, dirt=0.8)
    for side_, frame in ((-1, LEFT), (1, RIGHT)):
        s.stamp(letters("PAVILLON 9", "wide", 5.6, 1.12), (side_ * 17, -40, 262), frame, 0.5, 0.14, 7, fill=0.95)
        s.stamp(letters("950", "wide", 7.0, 1.12), (side_ * 17, -52, 270), frame, 0.5, 0.14, 7, fill=0.95)
    brand = s.part("walnut") & s.box(z=(225, 300), y=(-60, -34))
    s.tone[brand] = np.minimum(s.tone[brand], 1 - 0.9 * np.clip(s.dirt[brand], 0, 1))
    palm = np.clip(step(60, 20, np.abs(z - 160)) * (z > 0) + 0.7 * (z < 0), 0, 1)
    s.tone[wood] = np.clip(s.tone - palm * (0.16 + 0.10 * s.field(12, 3, 41)), 0.03, 1)[wood]

    # Bone: canals along the grip, tea stains, a sun scratched by its bearer.
    canals = step(0.42, 0.72, s.field(0.55, 2, 81, (1, 22, 1)))
    s.dirt[bone] = np.maximum(s.dirt, 0.62 * canals)[bone]
    s.tone[bone] = np.clip(0.62 + 0.42 * s.field(13, 2, 82, (1, 2.4, 1)) - 0.30 * step(-112, -132, y) - 0.25 * step(-44, -28, y), 0.03, 1)[bone]
    s.ripple(9, 0.03, 83, bone)
    for side_, frame in ((-1, LEFT), (1, RIGHT)):
        ray = lambda a, b: np.maximum(step(0.32, 0.12, np.abs(np.hypot(a, b) - 4.4)), step(0.30, 0.08, np.abs(np.sin(np.arctan2(b, a) * 6)) * np.hypot(a, b) / 6)
                                      * (np.hypot(a, b) > 5.6) * (np.hypot(a, b) < 8.2))
        s.stamp(drawing(ray, 18, 18), (side_ * 14.2, -78, 92.5), frame, 0.22, 0.08, reach=3, turn=side_ * 7, fill=0.9, lip=0.0)
        for y0, z0 in ((-44, 82.5), (-117, 103.5)):
            s.ring((side_ * 13.6, y0, z0), (side_, 0, 0), 2.6, 0.4, 0.3, 3, dome=0.05, dirt=1.0)

    # Brass browned by age, bright where hands pass, black in its corners.
    age = 0.62 + 0.50 * s.field(8, 2, 51) - 0.30 * step(0.9, 0.5, s.near)
    s.tone[brass] = np.clip(age, 0.05, 1)[brass]
    s.dirt[brass] = np.maximum(s.dirt, 0.24 * step(0.05, 0.6, s.field(4, 3, 53)))[brass]
    dish = s.of("mirror")
    s.tone[dish] = np.clip(0.80 + 0.5 * s.field(7, 2, 54) - 0.35 * step(29, 36.5, np.hypot(x, y)), 0.03, 1)[dish]
    s.near[dish] = np.maximum(s.near, 0.9)[dish]  # hollow, but wiped by its owner
    s.lines(np.array([1, 0.9, 0]), 0.5, 0.03, 55, dish, 20)

    # Glass: etched divisions, a greasy film, rings of dust at both necks.
    for i, z0 in enumerate(range(-84, -165, -8)):
        long_ = 7.5 if i % 5 == 0 else 4.2
        a = np.radians(np.linspace(128 - long_ * 2.3, 128 + long_ * 2.3, 9))
        s.groove([(24.8 * math.cos(t), 24.8 * math.sin(t), z0) for t in a], 0.45, 0.0, reach=1.6, dirt=0.75)
    skin = 0.22 * step(0.0, 0.7, s.field(14, 3, 91)) + 0.10 * step(0.1, 0.6, s.field(2.5, 3, 92, (1, 1, 2)))
    neck = 0.85 * np.maximum(step(-74, -62, z), step(-168, -181, z)) * s.part("ampoule")
    s.dirt[glass] = np.maximum(s.dirt, skin + neck * (0.75 + 0.5 * s.field(5, 2, 93)))[glass]
    for i in range(5):  # fingers have wiped it, badly
        rng = np.random.default_rng(300 + i)
        a, z0 = math.radians(rng.uniform(60, 190)), rng.uniform(-155, -85)
        d = s.p - np.array([24.8 * math.cos(a), 24.8 * math.sin(a), z0])
        s.dirt[glass] = np.maximum(s.dirt, 0.34 * step(8, 5, np.linalg.norm(d * (1, 1, 0.65), axis=1)) * step(0.0, 0.3, np.sin(np.linalg.norm(d + 3, axis=1) * 7)))[glass]

    # Paper drinks everything.
    tide = s.field(11, 2, 95) + 0.5 * step(-4, -14, y) - 0.1
    s.tone[paper] = np.clip(0.86 - 0.34 * step(0.02, 0.07, tide) - 0.16 * bell(tide - 0.06, 0.04) - 0.3 * step(-6, -13, y), 0.03, 1)[paper]
    s.dirt[paper] = np.maximum(s.dirt, 0.34 * step(0.1, 0.6, s.field(5, 2, 96)))[paper]
    s.ripple(2.2, 0.05, 97, paper)

    s.rub(1.15, (steel & ~body) | s.of("steel"))
    s.rub(1.45, body, crisp=0.12)
    s.rub(1.0, brass, crisp=0.24)
    s.rub(0.8, wood, chip=2.4)
    s.rub(0.5, bone | s.of("copper", "mirror", "wax", "paper"))
    s.polish(body & flank, Z, 0.24 + 0.26 * step(-14, -30, y), 1)  # carried by its belly
    s.polish(body & ~flank, Z, 0.42, 2)
    s.polish(brass, Z, 0.20, 3)
    bow = s.part("trim", "trigger_mesh") & (y < -26) & s.box(z=(-8, 66))  # guard, trigger
    s.polish(bow, Z, 0.45, 4)
    s.scratches(90, steel, Z, (8, 60), (0.04, 0.10), 0.03, seed=1, bare=0.7, spray=0.12)
    s.scratches(45, body, None, (4, 26), (0.05, 0.16), 0.05, seed=6, bare=0.9)
    s.scratches(80, wood, Z, (4, 40), (0.10, 0.30), 0.07, seed=2, bare=0.55, spray=0.5)
    s.scratches(70, brass, None, (2, 14), (0.05, 0.14), 0.03, seed=3, bare=0.7)
    s.scratches(24, glass, Z, (3, 22), (0.04, 0.09), 0.0, seed=4, bare=0.8, spray=0.8)
    s.scratches(30, bone, None, (3, 14), (0.05, 0.12), 0.04, seed=5, bare=0.3)
    s.dents(80, steel, (0.4, 1.5), 0.12, 1)
    s.dents(60, wood, (0.8, 3.0), 0.22, 2, 0.10)
    s.dents(50, brass, (0.4, 1.4), 0.12, 3)
    s.slope[bow] *= 0.5  # thin things show every bump
    # Blackened where the eye looks through: no glare from it, nor from under.
    ring = s.part("trim") & s.box(y=(54, 94), x=(-18.6, 18.6))
    inner = ring & (s.facing(Z, 0.5) | (np.hypot(x, y - 74) < 15.6))
    s.slope[ring] *= 0.4
    s.dirt[inner] = 0.97 - 0.5 * np.clip(s.crest * 1.2 * (0.7 + 0.8 * s.field(3, 2, 22)), 0, 1)[inner]
    s.tone[inner], s.wear[inner] = 0.0, (0.5 * s.wear)[inner]
    pointer = s.part("needle_mesh")
    s.dirt[pointer], s.tone[pointer], s.wear[pointer], s.slope[pointer] = 0.97, 0.0, 0.0, 0.0
    matt = body & (s.flat[:, 1] > 0.8) & (y > 20)
    s.dirt[matt] = np.maximum(s.dirt[matt], 0.34)
    s.wear[matt] *= 0.6
    s.soil(1.0, where=~(glass | enamel))  # behind its glass, the dial stays legible

    # Maker's plate: brass letters on black lacquer.
    plate = s.part("trim") & s.box(x=(-22, -20.4), y=(-25, -5), z=(-16, 44))
    ground = plate & s.facing(-X)
    s.dirt[ground], s.wear[ground] = 0.94, 0.0

    def raised(picture, at, **how):
        on, ink = s.stamp(picture, at, LEFT, -0.10, fill=0.0, lip=0.0, **how)
        ink = np.clip(1.25 * ink, 0, 1)
        s.dirt[on] *= 1 - ink
        s.tone[on] = np.maximum(s.tone[on], 0.9 * ink)
        s.wear[on] = np.maximum(s.wear[on], ink * (0.62 + 0.3 * s.field(3, 2, 21, where=on)))

    raised(letters("DIVISION DES PHÉNOMÈNES", "narrow", 2.5, 1.22), (-21.2, -9.6, 14))
    raised(letters("PROJET IX", "serif", 4.4, 1.25), (-21.2, -15.2, 14))
    raised(letters("APPAREIL N° 3  —  CONTENANCE INCONNUE", "narrow", 1.6, 1.16), (-21.2, -20.6, 14))
    raised(drawing(lambda a, b: step(0.42, 0.26, np.abs(np.maximum(np.abs(a) - 27.6, np.abs(b) - 7.7))), 58, 18), (-21.2, -15, 14))
    for y0 in (-22.2, -7.8):
        for z0 in (-13.2, 41.2):
            s.ring((-21.2, y0, z0), -X, 1.0, 0.25, 0.2, dome=0.16, dirt=0.9)

    # Nothing fine on what the player hardly ever sees: it would only weigh.
    faint = s.grain > 0.8
    for name in kit.PRESETS:
        on = faint & s.of(name)
        if on.any():
            s.tone[on] = np.median(s.tone[on])
    s.wear[faint] = np.where(s.wear[faint] > 0.45, 0.7, 0.0)
    # Nine tones are enough under the grain of the film, and weigh far less if
    # they are whole bytes: the sheet is dithered.
    s.tone = np.round(np.round(s.tone * 8) * 255 / 8) / 255
