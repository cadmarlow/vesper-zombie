# Operating theatre and radiology.
import math
from mathutils import Vector
import forge as f
import parts as P
import cloth as C
import bits as B
from beds import pad
from parts import Prop, rnd


def upholstery(p, w, h, t, at, rot, seed, plate=True, blood=None, notch=0.0, slot="leather.black"):
    """Padded section on its steel plate; origin of the pad: middle of the
    edge at -y, so that rot x tilts it like the real joint."""
    ob = pad(w, h, t, seed, slot, 0.045)
    if notch:
        def carve(v):
            d = math.hypot(v.x / 0.09, (v.y + h / 2) / 0.15)
            if d < 1:
                v.y = -h / 2 + 0.15 * math.sqrt(max(0, 1 - (v.x / 0.09) ** 2)) * (0.8 + 0.2 * d)
            return v
        P.warp(ob, carve)
    f.place(ob, (0, h / 2, 0.012))
    if blood:
        P.bloody(ob, blood)
    f.place(ob, at, rot)
    p.add(C.thin(ob, 330 if w > 0.3 else 240))
    if plate:
        with p.move(at, rot):
            p.box("steel", (w - 0.05, h - 0.04, 0.010), (0, h / 2, 0.006), b=0.002, segments=1)
    return ob


def op_table():
    """Hydraulic operating table of the sixties, sections set at odd angles."""
    p = Prop("op-table")
    c = "painted.cream"
    # Cast foot, column covers, pedals.
    outline = [(-0.16, -0.46), (0.16, -0.46), (0.24, -0.38), (0.21, -0.1), (0.21, 0.16), (0.27, 0.40), (0.20, 0.48), (-0.20, 0.48), (-0.27, 0.40), (-0.21, 0.16), (-0.21, -0.1), (-0.24, -0.38)]
    ring = lambda k, z: [Vector((x * k, y * k, z)) for x, y in outline]
    p.loft(c, [ring(0.98, 0.03), ring(1.0, 0.045), ring(1.0, 0.085), ring(0.94, 0.112), ring(0.70, 0.128)], smooth=50)
    for x, y in ((-0.17, -0.39), (0.17, -0.39), (-0.19, 0.40), (0.19, 0.40)):
        p.rod("rubber", 0.034, 0.034, (x, y, 0), sides=12)
    p.box(c, (0.25, 0.30, 0.30), (0, 0.02, 0.26), b=0.022, cell=0.14)
    p.box("steel", (0.205, 0.255, 0.26), (0, 0.02, 0.50), b=0.012, cell=0.14)
    p.box("steel", (0.165, 0.215, 0.12), (0, 0.02, 0.665), b=0.010)
    for s, y in ((1, -0.09), (1, 0.06)):
        p.tube("steel", [(0.10, y, 0.15), (0.25, y, 0.15), (0.32, y, 0.10)], 0.010, 7, bend=0.03, steps=3)
        p.box("rubber", (0.075, 0.05, 0.014), (0.345, y, 0.092), (0, 24, 0), b=0.004)
    # Saddle, side rails, tilt gear.
    z = 0.745
    p.box("steel", (0.30, 0.36, 0.055), (0, 0.02, z - 0.01), b=0.008)
    for s in (-1, 1):
        p.box("steel", (0.009, 0.98, 0.028), (s * 0.262, 0.11, z + 0.040), b=0.002, segments=1)
        for y in (-0.33, 0.10, 0.52):
            p.box("steel", (0.045, 0.026, 0.020), (s * 0.238, y, z + 0.040), b=0.002, segments=1)
        for y in (-0.18, 0.36):
            p.box("steel", (0.032, 0.05, 0.060), (s * 0.272, y, z + 0.040), b=0.005, segments=1)
            p.tube("steel", [(s * 0.285, y, z + 0.030), (s * 0.335, y, z + 0.024)], 0.005, 6)
            p.ball("plastic.black", 0.013, (s * 0.342, y, z + 0.023), 8)
    p.tube("steel", [(-0.12, 0.10, z - 0.02), (-0.33, 0.10, z - 0.02)], 0.009, 7)
    p.tube(c, [(-0.33 + 0.0, 0.10 + 0.085 * math.cos(a), z - 0.02 + 0.085 * math.sin(a)) for a in [math.tau * i / 18 for i in range(18)]], 0.008, 6, closed=True)
    for i in range(3):
        a = math.tau * i / 3
        p.tube(c, [(-0.33, 0.10, z - 0.02), (-0.33, 0.10 + 0.08 * math.cos(a), z - 0.02 + 0.08 * math.sin(a))], 0.006, 5)
    p.rod("plastic.black", 0.009, 0.055, (-0.335, 0.10 + 0.085, z - 0.02), (0, -90, 0), 7)
    # Pads: seat, raised back, head rest, split legs (one has dropped).
    z = 0.782
    run = P.blot((0.04, 0.2, 0.09), 0.13, 4, 0.8, 7.0, (1, 1.6, 2))
    upholstery(p, 0.50, 0.40, 0.080, (0, -0.24, z), (0, 0, 0), 1, notch=1, blood=P.blot((-0.02, 0.10, 0.09), 0.12, 7, 0.8, 7.0, (1.2, 1, 2)))
    upholstery(p, 0.50, 0.55, 0.080, (0, 0.165, z), (13, 0, 0), 2, blood=run)
    head = Vector((0, 0.165 + 0.57 * math.cos(math.radians(13)), z + 0.57 * math.sin(math.radians(13))))
    p.tube("steel", [head + Vector((-0.09, -0.10, -0.005)), head + Vector((-0.09, 0.14, 0.0))], 0.008, 6)
    p.tube("steel", [head + Vector((0.09, -0.10, -0.005)), head + Vector((0.09, 0.14, 0.0))], 0.008, 6)
    upholstery(p, 0.27, 0.23, 0.065, tuple(head + Vector((0, 0.012, 0.0))), (-9, 0, 0), 3)
    for s, drop, seed in ((-1, 4, 4), (1, 63, 5)):
        with p.move((s * 0.129, -0.252, z + 0.01), (0, 0, 180 - s * 2)):
            upholstery(p, 0.238, 0.60, 0.070, (0, 0, -0.01), (-drop, 0, 0), seed)
            p.tube("steel", [(0.10, 0.0, -0.01), (0.10, 0.09, -0.012)], 0.007, 6)
        p.rod("steel", 0.010, 0.25, (s * 0.129 - 0.125, -0.246, z + 0.012), (0, 90, 0), 8)
    # Arm boards with their straps: one out, one hanging from its clamp.
    for s, rot, at in ((-1, (-2, 0, 96), (-0.27, 0.52, 0.86)), (1, (-68, 0, -78), (0.29, 0.46, 0.85))):
        upholstery(p, 0.135, 0.60, 0.045, at, rot, 8 + s)
        with p.move(at, rot):
            for y in (0.30, 0.50):
                belt = [(-0.082, y, 0.0), (-0.080, y, 0.04), (-0.055, y, 0.068), (0.0, y + 0.006, 0.072), (0.05, y + 0.004, 0.068), (0.078, y, 0.04), (0.090, y + 0.01, -0.02), (0.088, y + 0.018, -0.10)]
                p.strap("leather.brown", P.spline(belt, 2), 0.034, 0.004)
                p.buckle((0.02, y + 0.004, 0.077), (0, 0, 90), 0.045, 0.032)
    # Body belt lying open over the seat.
    belt = [(-0.272, -0.02, 0.79), (-0.268, -0.02, 0.85), (-0.235, -0.015, 0.878), (-0.12, 0.0, 0.875), (0.02, 0.015, 0.870), (0.13, 0.05, 0.874), (0.19, 0.09, 0.882), (0.17, 0.13, 0.892), (0.10, 0.12, 0.888)]
    p.strap("leather.brown", P.spline(belt, 3), 0.062, 0.005)
    p.buckle((0.13, 0.055, 0.880), (0, 0, 60), 0.078, 0.05)
    belt = [(0.272, -0.02, 0.79), (0.284, -0.02, 0.83), (0.300, -0.018, 0.78), (0.296, -0.010, 0.62), (0.290, 0.0, 0.50)]
    p.strap("leather.brown", P.spline(belt, 3), 0.062, 0.005)
    # Bowl hung under the notch.
    p.tube("steel", [(0, -0.15, 0.74), (0, -0.27, 0.70), (0, -0.27, 0.60)], 0.007, 6, bend=0.03, steps=2)
    B.bowl(p, (0, -0.33, 0.55), 0.13, 0.08, "steel", sides=16)
    return p.done(0.4)


def op_lamp():
    """Ceiling lamp: double articulated arm, dish with seven reflectors."""
    p = Prop("op-lamp", "ceiling")
    c = "painted.cream"
    p.turn(c, [(0, 0), (0.17, 0), (0.17, -0.012), (0.155, -0.03), (0.07, -0.055), (0.042, -0.075), (0.040, -0.30), (0.055, -0.305), (0.055, -0.40), (0.045, -0.415), (0, -0.415)], 20)
    p.screws("steel", [(0.135 * math.cos(a), 0.135 * math.sin(a), -0.038) for a in [math.tau * i / 6 for i in range(6)]], (0, 0, -1), 0.008)
    # First arm goes out, second comes back down over the table.
    elbow = Vector((0.46, 0.10, -0.355))
    p.tube(c, [(-0.17, -0.036, -0.355), (0, 0, -0.355), elbow], 0.026, 10, ends=True)
    p.rod("iron", 0.05, 0.10, (-0.16, -0.034, -0.355), (0, -90, 12), 14, b=0.008)
    p.turn(c, [(0, -0.05), (0.036, -0.05), (0.042, -0.042), (0.042, 0.042), (0.036, 0.05), (0, 0.05)], 14, elbow)
    wrist = Vector((0.035, 0.0, -0.80))
    a, b = elbow + Vector((0, 0, -0.045)), wrist + Vector((0.02, 0, 0.02))
    d = (b - a).normalized()
    side = Vector((0, 1, 0))
    p.ball(c, 0.038, a, 12)
    for s in (-1, 1):
        p.tube(c, [a + side * s * 0.026, b + side * s * 0.026], 0.012, 8)
    p.tube("steel", [a + d * 0.06 + Vector((0, 0, 0.018)), a + d * 0.42 + Vector((0, 0, 0.018))], 0.017, 9, ends=True)
    p.ball(c, 0.036, b, 12)
    p.tube("rubber", P.spline([elbow + Vector((-0.10, -0.02, -0.02)), elbow + Vector((0.05, 0.01, -0.13)), a + d * 0.2 + Vector((0.05, 0, 0.0)), a + d * 0.45 + Vector((0.03, 0, -0.02)), b + Vector((0.03, 0, 0.02))], 4), 0.006, 5)
    # Fork around the dish.
    tilt, centre = 17, Vector((0.0, 0.0, -1.10))
    p.tube(c, [wrist + Vector((0.02, 0, 0.0)), Vector((0.012, 0, -0.872))], 0.017, 9)
    with p.move(centre, (0, 0, 24)):
        arch = [(-0.50, 0, 0.012), (-0.505, 0, 0.10), (-0.36, 0, 0.215), (0, 0, 0.25), (0.36, 0, 0.215), (0.505, 0, 0.10), (0.50, 0, 0.012)]
        p.sweep(c, P.spline(arch, 4), P.rrect(0.016, 0.036, 0.005, 1), up=(0, 0, 1), smooth=50)
        for s in (-1, 1):
            p.turn("plastic.black", [(0.012, 0), (0.030, 0), (0.034, 0.012), (0.030, 0.026), (0, 0.030)], 10, (s * 0.505, 0, 0.012), (0, 90 * s, 0), 40)
        with p.move((0, 0, 0.012), (tilt, 0, 0)):
            dish(p)
    return p.done(0.4)


def dish(p):
    """Reflector housing 0.95 m across, light going down."""
    c = "painted.cream"
    p.turn(c, [(0, 0.152), (0.09, 0.150), (0.20, 0.137), (0.32, 0.104), (0.42, 0.052), (0.462, 0.004), (0.475, -0.012), (0.475, -0.030), (0.463, -0.038), (0.452, -0.030), (0.450, -0.018)], 32, smooth=50)
    for i in range(8):
        a = math.tau * i / 8
        p.box("painted.dark", (0.06, 0.010, 0.002), (0.27 * math.cos(a), 0.27 * math.sin(a), 0.1235), (0, math.degrees(math.atan2(0.033, 0.12)), math.degrees(a)), b=0)
    p.turn(c, [(0.075, 0.148), (0.070, 0.185), (0.040, 0.198), (0, 0.198)], 14)
    cups = [(0.0, 0.0)] + [(0.292 * math.cos(a), 0.292 * math.sin(a)) for a in [math.tau * i / 6 for i in range(6)]]
    face = P.plate("painted.white", P.disc(0.452, 32), 0.004, b=0, holes=[P.disc(0.128, 14, q) for q in cups])
    p.add(f.place(face, (0, 0, -0.022), (90, 0, 0)))
    for i, (x, y) in enumerate(cups):
        with p.move((x, y, 0), (0, 0, rnd(0, 90))):
            p.turn("steel", [(0.030, 0.085), (0.075, 0.066), (0.110, 0.026), (0.126, -0.018), (0.137, -0.027), (0.134, -0.034), (0.122, -0.032)], 14, smooth=60).data.flip_normals()
            p.turn("ceramic", [(0.018, 0.098), (0.018, 0.070), (0.012, 0.062)], 8)
            p.turn("bulb", [(0.012, 0.064), (0.026, 0.040), (0.029, 0.022), (0.020, 0.005), (0, -0.002)], 9, smooth=80)
            if i == 3:
                p.shatter("glass", [(q[0], q[1]) for q in P.disc(0.121, 14)], (0.03, -0.02), 6, 0.003, gone=(1, 4, 5, 7, 8), tilt=0.5)
                for ob in p.parts[-7:]:
                    f.place(ob, (0, 0, -0.028), (90, 0, 0))
            else:
                p.turn("glass", [(0.123, -0.029), (0.06, -0.036), (0, -0.038)], 14, smooth=80)
    for s in (-1, 1):
        p.tube("steel", [(s * 0.13, -0.462, -0.02), (s * 0.12, -0.53, -0.024), (0, -0.55, -0.024)], 0.009, 7, bend=0.03, steps=3)


PROPS = {"op-table": op_table, "op-lamp": op_lamp}
