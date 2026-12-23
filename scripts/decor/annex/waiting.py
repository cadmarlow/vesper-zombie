# Waiting room and corridors: seats, bench, clock, telephone, warnings.
import math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import stock as S
from office import cases, dial, handset, upright
from parts import Prop, rnd

NEEDS = ("office",)


# ---------------------------------------------------------------- office chair
def swivel_chair(p, seat="leather.brown", wounds=((0.07, 0.06, 0.042), None), tired=0.0):
    """Typist's chair: star foot on castors, burst pad, back on a steel arm.
    Returns how many parts belong to the foot."""
    for i in range(5):
        a = math.tau * i / 5 + 0.35
        c, s = math.cos(a), math.sin(a)
        p.sweep("iron", [(c * 0.022, s * 0.022, 0.118), (c * 0.13, s * 0.13, 0.108), (c * 0.275, s * 0.275, 0.074)], P.rrect(0.024, 0.034, 0.006, 1), smooth=50, scales=[1.25, 1.0, 0.7])
        p.castor((c * 0.268, s * 0.268, 0), 0.027, 0.074)
    p.turn("iron", [(0, 0.082), (0.030, 0.082), (0.036, 0.095), (0.034, 0.135), (0.024, 0.145), (0.0235, 0.24), (0.0, 0.24)], 14, smooth=40)
    p.turn("steel", [(0.0155, 0.23), (0.0155, 0.37), (0, 0.37)], 12, smooth=40)
    p.turn("plastic.black", [(0.027, 0.232), (0.030, 0.240), (0.030, 0.262), (0.022, 0.268)], 12, smooth=40)
    foot = len(p.parts)
    # Pan under the seat, its lever.
    with p.move((0, 0, 0.365), (tired, tired * 0.6, 0)):
        p.box("iron", (0.17, 0.20, 0.022), (0, 0, 0.012), b=0.005, segments=1, long=0)
        p.tube("steel", [(0.05, 0.02, 0.008), (0.17, 0.03, 0.006), (0.205, 0.032, 0.0)], 0.0045, 6)
        p.ball("plastic.black", 0.010, (0.208, 0.032, 0.0), 7)
        p.box("wood", (0.37, 0.37, 0.012), (0, 0, 0.030), b=0.003, segments=1, long=0)
        with p.move((0, 0, 0.034)):
            S.cushion(p, seat, 0.43, 0.42, 0.062, 3, corner=0.10, hollow=0.022, wound=wounds[0])
        # Spring arm and back rest.
        arm = [(0, 0.07, 0.012), (0, 0.205, 0.010), (0, 0.250, 0.045), (0, 0.262, 0.16), (0, 0.250, 0.34), (0.002, 0.248, 0.40)]
        p.sweep("steel", P.spline(arm, 4), [(-0.003, -0.020), (0.003, -0.020), (0.003, 0.020), (-0.003, 0.020)], up=(0, 0, 1), smooth=50)
        p.turn("plastic.black", [(0.020, 0), (0.018, 0.018), (0, 0.020)], 9, (0, 0.264, 0.115), (-90, 0, 0), 40)
        with p.move((0, 0.236, 0.375), (82, 0, 0)):
            first = len(p.parts)
            S.cushion(p, seat, 0.37, 0.20, 0.045, 7, corner=0.08, hollow=-0.003, crown=0.004, wound=wounds[1])
            p.box("iron", (0.10, 0.08, 0.004), (0, 0, -0.002), b=0, long=0)
            for ob in p.parts[first:]:
                P.warp(ob, lambda v: v + Vector((0, 0, 1.15 * v.x * v.x)))
    return foot


def chair_office():
    p = Prop("chair-office")
    swivel_chair(p, tired=2.5)
    return p.done(0.35)


def chair_office_b():
    """Same chair thrown on its side."""
    p = Prop("chair-office-b")
    foot = swivel_chair(p, "leather.black", (None, (0.08, 0.01, 0.036)))
    for i, ob in enumerate(p.parts):
        # Two arms of the star and one edge of the seat touch the floor.
        f.place(ob, rot=(0, 0, (36 - 20) if i < foot else 0))
        f.place(ob, rot=(0, 90, 0))
    low = [min(v.co.z for ob in group for v in ob.data.vertices) for group in (p.parts[:foot], p.parts[foot:])]
    lean = math.degrees(math.atan2(low[1] - low[0], 0.33))
    for ob in p.parts:
        f.place(ob, rot=(0, lean, 0))
    low = min(v.co.z for ob in p.parts for v in ob.data.vertices)
    for ob in p.parts:
        f.place(ob, (-0.38, 0, -low), (0, 0, -20))
    return p.done(0.35)


# --------------------------------------------------------------- waiting seats
def crack(seed, low, high, n=12):
    """Where a shell snapped: a slanting line with a few kinks, as heights at
    n + 1 stations across it."""
    pick = random.Random(seed)
    knots = [0, pick.randint(2, 3), pick.randint(5, 6), pick.randint(8, 9), n]
    level = [low + (high - low) * k for k in (pick.uniform(0, 0.2), pick.uniform(0.05, 0.3), pick.uniform(0.5, 0.75), pick.uniform(0.35, 0.6), pick.uniform(0.85, 1))]
    out = []
    for i in range(n + 1):
        k = max(j for j in range(4) if knots[j] <= i)
        t = (i - knots[k]) / (knots[k + 1] - knots[k])
        out.append(level[k] + (level[k + 1] - level[k]) * t + pick.uniform(-0.011, 0.011))
    return out


def shell_seat(p, slot, line=None, piece=False, seed=0):
    """Moulded plastic shell, its fixing at z = 0.395. Front toward -y.
    `line`: where the back snapped (0..1 along the shell); `piece`: the part
    above that line instead of the one that is still bolted."""
    side = P.spline([(-0.235, 0.372), (-0.215, 0.413), (-0.13, 0.422), (-0.02, 0.408), (0.10, 0.402), (0.175, 0.430), (0.215, 0.51), (0.245, 0.64), (0.272, 0.775), (0.290, 0.815)], 3)
    n, nx = len(side) - 1, 12
    off = Vector((seed * 3.7, 0, seed))

    long = sum((b - a).length for a, b in zip(side, side[1:]))
    corner = 0.075

    def shape(x, y):
        # Rows are closer to each other towards both ends, for round corners.
        k = 0.5 - 0.5 * math.cos(math.pi * (y + 0.5))
        if line:
            c = line[round((x + 0.5) * nx)]
            k = c + (1 - c) * k if piece else c * k
        t = k * n
        i = min(n - 1, int(t))
        q = side[i].lerp(side[i + 1], t - i)
        a = side[i + 1] - side[i]
        nrm = Vector((-a.y, a.x)).normalized()
        u = x * 2
        end = min(k, 1 - k) * long
        half = 0.232 - 0.026 * max(0, k - 0.62) / 0.38
        if end < corner:
            half -= corner - math.sqrt(max(0.0, corner ** 2 - (corner - end) ** 2))
        # Raised edges stiffen the shell; they die out at its two ends.
        lift = (0.030 * abs(u) ** 2.6 + 0.010 * u * u) * min(1, 0.25 + end / 0.12) - 0.012 * math.exp(-((k - 0.33) / 0.16) ** 2) * (1 - u * u)
        q = q + nrm * lift
        w = 0.0025 * noise.noise(Vector((u * 2, k * 4, 0)) + off)
        return Vector((u * half, q.x, q.y + w))
    ob = P.grid(slot, 1, 1, nx, 16 if not line else 6 if piece else 12, shape)
    for v, d in zip([l.vertex_index for l in ob.data.loops], ob.data.uv_layers[0].data):
        co = ob.data.vertices[v].co
        d.uv = (co.x + seed * 0.37, (co.y + co.z) + seed * 0.21)
    m = ob.modifiers.new("s", "SOLIDIFY")
    m.thickness, m.offset = 0.0055, -1
    f.apply(ob)
    f.shade(ob, 50)
    P.sooty(ob, lambda v: 0.75 * math.exp(-((v.y - 0.12) / 0.10) ** 2 - ((v.z - 0.41) / 0.05) ** 2) + 0.5 * max(0, noise.noise(v * 9 + off)))
    p.add(ob)
    return ob


def seat_row(name, slot, broken, gone=()):
    """Four seats on a beam. `slot`: one colour each; `broken`: {seat: crack};
    `gone`: seats of which only the plate and its bolts are left."""
    p = Prop(name)
    pitch, n = 0.545, 4
    x0 = -pitch * (n - 1) / 2
    # Beam, brackets, two feet.
    p.tube("painted.dark", [(-1.06, 0.045, 0.345), (0, 0.045, 0.342 - 0.004), (1.06, 0.045, 0.345)], 0.0235, 8)
    for s in (-1, 1):
        x = s * 0.80
        p.sweep("painted.dark", [(x, -0.235, 0.022), (x, 0.045, 0.036), (x, 0.30, 0.022)], P.rrect(0.026, 0.050, 0.007, 1), up=(0, 0, 1), smooth=40)
        p.tube("painted.dark", [(x, 0.045, 0.036), (x, 0.045, 0.33)], 0.021, 9)
        for y in (-0.225, 0.29):
            p.rod("rubber", 0.022, 0.014, (x, y, 0), sides=8, b=0.003)
        p.rod("steel", 0.026, 0.012, (s * 1.055, 0.045, 0.345), (0, 90 * s, 0), 8)
    for i in range(n):
        x = x0 + pitch * i
        with p.move((x, 0, 0), (0, 0, rnd(-1.5, 1.5))):
            for q in (-1, 1):
                p.plate("iron", [(-0.055, 0.0), (0.055, 0.0), (0.022, -0.075), (-0.022, -0.075)], 0.004, (q * 0.055, 0.035, 0.380), (0, 0, 90), b=0)
            p.box("iron", (0.15, 0.16, 0.006), (0, 0.02, 0.381), (0, 0, 0), b=0.001, segments=1, long=0)
            left = i in gone
            for a in (-1, 1):
                for b in (-1, 1):
                    p.rod("steel", 0.0085, 0.006, (a * 0.055, 0.02 + b * 0.055, 0.3835 if left else 0.3955), sides=6, b=0.0015)
                    if left:
                        p.rod("steel", 0.0035, 0.024, (a * 0.055, 0.02 + b * 0.055, 0.384), sides=5, b=0)
            if not left:
                shell_seat(p, slot[i], broken.get(i), seed=i + len(name))
    return p


def chair_row():
    line = crack(4, 0.56, 0.74)
    p = seat_row("chair-row", ("plastic.burnt",) * 4, {2: line})
    # The piece that snapped off lies under the seats.
    ob = shell_seat(p, "plastic.burnt", line, True, 16)
    f.place(ob, (0, -0.25, -0.70))
    f.place(ob, rot=(-96, 0, 0))
    f.place(ob, rot=(0, 0, 31))
    f.place(ob, (0.40, -0.13, 0.0025 - min((v.co.z for v in ob.data.vertices))))
    return p.done(0.4)


def chair_row_b():
    return seat_row("chair-row-b", ("plastic.burnt", "plastic.burnt", "plastic.putty", "plastic.burnt"), {0: crack(11, 0.60, 0.86)}, (3,)).done(0.4)


# ----------------------------------------------------------------------- bench
def bench():
    """Changing-room bench: worn slats on a bent tube frame."""
    p = Prop("bench")
    w, d, h = 1.50, 0.36, 0.45
    for s in (-1, 1):
        x = s * 0.60
        p.tube("painted.green", [(x, -0.155, 0.012), (x, -0.135, h - 0.040), (x, 0.135, h - 0.040), (x, 0.155, 0.012)], 0.0135, 8, bend=0.05, steps=4)
        p.tube("painted.green", [(x, -0.146, 0.13), (x, 0.146, 0.13)], 0.0095, 7)
        for y in (-0.155, 0.155):
            p.rod("rubber", 0.018, 0.022, (x, y, 0), sides=8)
    p.tube("painted.green", [(-0.60, 0, 0.13), (0.60, 0, 0.13)], 0.0095, 7)
    for i in range(4):
        y = -0.135 + 0.09 * i
        ob = P.box("varnish", (w * (1 - 0.01 * (i % 2)), 0.076, 0.026), (rnd(-0.008, 0.008), 0, 0), b=0.005, segments=2, cell=0.19)
        warp = rnd(0.003, 0.010) * random.choice((-1, 1))
        P.warp(ob, lambda v, k=warp, i=i: Vector((v.x, v.y + 0.003 * math.sin(v.x * 3 + i), v.z + k * (v.x / 0.75) ** 2 * (1 if i != 3 else 2.2))))
        f.rough(ob, 0.0016, 11, i)
        p.add(f.place(ob, (0, y, h - 0.014), (rnd(-1.4, 1.4), 0, rnd(-0.3, 0.3))))
        p.screws("steel", [(s * 0.60, y, h - 0.0005) for s in (-1, 1)], (0, 0, 1), 0.0065)
    # One slat split along the grain and lost a long splinter.
    with p.move((0.40, -0.172, h - 0.012), (0, 0, 1.5)):
        p.plate("wood", [(-0.17, -0.010), (0.30, -0.012), (0.24, 0.0), (0.02, 0.006), (-0.12, 0.004)], 0.010, (0, 0, 0), (0, 0, 0), b=0.001)
    return p.done(0.35)


# ---------------------------------------------------------------- on the walls
def hanging_cable(p, points, r=0.004, slot="rubber", sides=5, steps=5):
    return p.tube(slot, P.spline(points, steps), r, sides)


def clock():
    """Ward clock stopped at 3:17, its glass starred by a stone."""
    p = Prop("clock", "wall")
    r = 0.165
    with p.move((0, -0.002, 0.172), (0, 4.5, 0)):
        p.turn("painted.cream", [(0, 0), (r * 0.94, 0), (r, 0.010), (r, 0.040), (r * 1.03, 0.046), (r * 1.03, 0.056), (r * 0.985, 0.062), (r * 0.945, 0.058), (r * 0.94, 0.030), (0, 0.030)], 32, rot=(90, 0, 0), smooth=45)
        face = p.turn("paper", [(0, 0.0315), (r * 0.5, 0.0315), (r * 0.935, 0.0315)], 32, rot=(90, 0, 0))
        P.sooty(face, lambda v: 0.55 * max(0, noise.noise(v * 14)) + 0.7 * max(0, (math.hypot(v.x, v.z) - r * 0.72) / (r * 0.25)) ** 2)
        y = -0.0325
        for i in range(12):
            a = math.tau * i / 12
            c, s = math.sin(a), math.cos(a)
            p.text("plastic.black", str(i or 12), 0.034, (c * r * 0.70, y, s * r * 0.70), res=1)
        ticks = []
        for i in range(60):
            a = math.tau * i / 60
            c, s = math.sin(a), math.cos(a)
            wide, long = (0.0018, 0.0065) if i % 5 == 0 else (0.0007, 0.0035)
            ticks.append(((c * r * 0.87, y, s * r * 0.87), (s * wide, 0, -c * wide), (c * long, 0, s * long)))
        p.add(S.marks("plastic.black", ticks))
        for hour, long, wide, d in ((3 + 17 / 60, 0.080, 0.0046, 0.005), (17 / 5, 0.122, 0.0032, 0.008)):
            with p.move((0, y - d, 0), (0, math.degrees(math.tau * hour / 12), 0)):
                p.plate("plastic.black", [(-wide, -0.026), (wide, -0.026), (wide * 0.8, long * 0.8), (0, long), (-wide * 0.8, long * 0.8)], 0.0012, b=0)
        p.rod("brass", 0.006, 0.012, (0, y + 0.001, 0), (90, 0, 0), 10)
        p.shatter("glass", P.disc(r * 0.945, 28), (0.045, 0.055), 11, thick=0.0022, gone=(2, 4, 5, 13), tilt=0.7)
        for ob in p.parts[-18:]:
            f.place(ob, (0, -0.055, 0))
    hanging_cable(p, [(0.02, -0.006, 0.02), (0.03, -0.012, -0.02), (0.045, -0.008, -0.05)], 0.003)
    return p.done(0.25)


def speaker():
    """Reflex horn of the public address, one lip beaten in."""
    p = Prop("speaker", "wall")
    p.box("painted.grey", (0.10, 0.006, 0.14), (0, -0.003, 0.13), b=0.001, segments=1)
    p.screws("iron", [(a * 0.036, -0.006, 0.13 + b * 0.054) for a in (-1, 1) for b in (-1, 1)], r=0.0068)
    p.tube("painted.grey", [(0, -0.004, 0.13), (0, -0.09, 0.13), (0, -0.13, 0.155)], 0.012, 8, bend=0.03)
    with p.move((0.0, -0.175, 0.165), (17, 0, -9)):
        # Mouth toward -y; the driver sits behind.
        first = len(p.parts)
        horn = [(0.150, 0.135), (0.157, 0.138), (0.159, 0.146), (0.153, 0.150), (0.1455, 0.146), (0.118, 0.088), (0.088, 0.030), (0.064, -0.030), (0.052, -0.070), (0, -0.070)]
        out = [(0.156, 0.142), (0.128, 0.090), (0.096, 0.030), (0.071, -0.030), (0.058, -0.074), (0.050, -0.080), (0, -0.080)]
        p.turn("painted.grey", horn[2:], 28, rot=(90, 0, 0), smooth=50)
        p.turn("painted.grey", [horn[2], *out][::-1], 28, rot=(90, 0, 0), smooth=50)
        p.turn("painted.grey", [(0, 0.094), (0.020, 0.092), (0.046, 0.080), (0.053, 0.064), (0.047, 0.030), (0.036, -0.03)], 18, rot=(90, 0, 0), smooth=50)
        for ob in p.parts[first:]:
            P.dent(ob, (0.13, -0.15, -0.08), 0.10, (-0.030, 0.022, 0.018))
        p.turn("painted.dark", [(0, -0.150), (0.036, -0.150), (0.043, -0.143), (0.043, -0.092), (0.038, -0.080), (0, -0.080)], 16, rot=(90, 0, 0), smooth=40)
        # Fork that holds the horn by its waist.
        p.sweep("steel.zinc", [(-0.088, 0.0, 0), (-0.088, 0.045, -0.02), (0, 0.065, -0.050), (0.088, 0.045, -0.02), (0.088, 0.0, 0)], P.rrect(0.026, 0.004, 0.001, 1), up=(0, 0, 1))
        for s in (-1, 1):
            p.rod("iron", 0.011, 0.012, (s * 0.080, 0, 0), (0, 90 * s, 0), 8)
    hanging_cable(p, [(0.012, -0.045, 0.185), (0.03, -0.035, 0.13), (0.052, -0.012, 0.03), (0.050, -0.008, -0.10), (0.056, -0.010, -0.18), (0.075, -0.030, -0.225)], 0.0042)
    hanging_cable(p, [(-0.03, -0.006, 0.20), (-0.035, -0.008, 0.34), (-0.03, -0.007, 0.72)], 0.0042)
    return p.done(0.3)


def cctv():
    """Tube camera of the 1970s on a wall arm."""
    p = Prop("cctv", "wall")
    p.turn("painted.cream", [(0, 0), (0.052, 0), (0.055, 0.004), (0.050, 0.012), (0.024, 0.018), (0.020, 0.030), (0, 0.030)], 16, (0, 0, 0.06), (90, 0, 0), 40)
    p.screws("iron", [(math.cos(a) * 0.040, -0.0145, 0.06 + math.sin(a) * 0.040) for a in (0.8, 2.4, 3.9, 5.5)], r=0.0055)
    p.tube("painted.cream", [(0, -0.02, 0.06), (0, -0.14, 0.06), (0, -0.165, 0.092)], 0.0115, 8, bend=0.03)
    p.ball("steel", 0.019, (0, -0.165, 0.100), 10)
    with p.move((0, -0.185, 0.155), (24, 0, 17)):
        def ring(w, h, y, r=0.008):
            return [(x, y, z) for x, z in P.rrect(w, h, r, 2)]
        p.loft("plastic.cream", [ring(0.074, 0.066, 0.155), ring(0.082, 0.074, 0.148), ring(0.082, 0.074, -0.118), ring(0.074, 0.066, -0.124)][::-1], smooth=40)
        # Weather hood, bent by a blow, open below.
        hood = p.sweep("painted.cream", [(0, 0.150, 0.045), (0, 0.0, 0.045), (0, -0.09, 0.045), (0, -0.125, 0.045), (0, -0.155, 0.045), (0, -0.185, 0.045)], [(-0.050, -0.048), (0.0, -0.048), (0.005, -0.043), (0.005, 0.043), (0.0, 0.048), (-0.050, 0.048), (-0.050, 0.0465), (0.0, 0.0465), (0.0035, 0.043), (0.0035, -0.043), (0.0, -0.0465), (-0.050, -0.0465)], up=(0, 0, 1), smooth=40)
        P.dent(hood, (0.045, -0.17, 0.04), 0.11, (-0.010, 0.0, -0.007))
        p.turn("plastic.black", [(0, 0.120), (0.030, 0.120), (0.030, 0.132), (0.026, 0.134), (0.026, 0.158), (0.029, 0.160), (0.029, 0.176), (0.0255, 0.178), (0.0235, 0.170), (0.0235, 0.160)], 18, rot=(90, 0, 0), smooth=40)
        p.turn("ceramic.tube", [(0.0238, 0.163), (0.015, 0.1665), (0, 0.168)], 16, rot=(90, 0, 0), smooth=80)
        p.box("steel", (0.032, 0.026, 0.012), (0, 0.05, -0.042), b=0.002, segments=1)
        p.rod("plastic.red", 0.0035, 0.003, (0.030, -0.124, 0.026), (90, 0, 0), 6, b=0)
        p.add(S.marks("plastic.black", [((s * 0.0416, 0.06 + 0.012 * k, 0.0), (0, s * 0.0025, 0), (0, 0, 0.018)) for s in (-1, 1) for k in range(5)]))
        S.label(p, (0, 0.1555, 0.0), 0.05, 0.03, lines=2, face=(0, 1, 0))
    hanging_cable(p, [(0.035, -0.045, 0.215), (0.02, -0.03, 0.16), (0.04, -0.10, 0.02), (0.05, -0.10, -0.075), (0.045, -0.03, -0.06), (0.04, -0.008, 0.0), (0.045, -0.006, 0.12), (0.04, -0.006, 0.60)], 0.0042)
    return p.done(0.25)


def phone_wall():
    """Wall telephone of the corridor; the receiver swings at the end of its
    cord, somebody had blood on the hand that let it go."""
    p = Prop("phone-wall", "wall")
    skin = "plastic.putty"
    board = p.box("varnish", (0.40, 0.018, 0.62), (0, -0.009, 1.46), b=0.004, cell=0.16)
    f.rough(board, 0.0012, 5, 3)
    p.screws("steel", [(a * 0.175, -0.018, 1.46 + b * 0.285) for a in (-1, 1) for b in (-1, 1)], r=0.0055)

    def ring(w, h, y, z=1.455, r=0.02):
        return [(x - 0.03, y, z + q) for x, q in P.rrect(w, h, r, 2)]
    p.loft(skin, [ring(0.200, 0.275, -0.018, r=0.016), ring(0.204, 0.279, -0.050, r=0.018), ring(0.192, 0.262, -0.076, r=0.022), ring(0.150, 0.215, -0.092, 1.448, 0.026)], start=False, smooth=40)
    dial(p, (-0.030, -0.0905, 1.415), (90, 0, 0), 0.041)
    # Hook, pressed down by nothing.
    p.tube("steel", [(-0.110, -0.040, 1.540), (-0.150, -0.050, 1.540), (-0.156, -0.075, 1.552), (-0.156, -0.090, 1.575)], 0.0045, 6, bend=0.012, steps=2)
    p.tube("steel", [(-0.110, -0.040, 1.540), (-0.150, -0.050, 1.540), (-0.156, -0.025, 1.552), (-0.156, -0.020, 1.575)], 0.0045, 6, bend=0.012, steps=2)
    p.add(S.marks("plastic.black", [((-0.03 + 0.011 * k, -0.0922, 1.515 + 0.0), (0.0022, 0, 0), (0, 0, 0.020)) for k in range(-4, 5)]))
    # Internal numbers, a pencil on its string.
    S.label(p, (0.128, -0.0182, 1.55), 0.105, 0.20, lines=9)
    S.label(p, (0.118, -0.0182, 1.36), 0.075, 0.075, slot="paper.rose", lines=3)
    p.tube("paper", [(0.170, -0.026, 1.690), (0.172, -0.030, 1.45), (0.166, -0.024, 1.29)], 0.0012, 3)
    p.tube("wood", [(0.166, -0.024, 1.292), (0.158, -0.026, 1.205)], 0.0035, 6)
    # Cord and receiver.
    end = Vector((0.115, -0.115, 0.655))
    first = Vector((-0.095, -0.060, 1.318))
    bow = [first, Vector((-0.10, -0.085, 1.22)), Vector((-0.02, -0.11, 1.03)), Vector((0.075, -0.118, 0.84)), end]
    path = P.spline(bow, 10)
    turns, per, r = 44, 5, 0.0085
    total = turns * per
    cord = []
    for i in range(total + 1):
        t = i / total * (len(path) - 1)
        k = min(len(path) - 2, int(t))
        c = path[k].lerp(path[k + 1], t - k)
        axis = (path[k + 1] - path[k]).normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        g = math.tau * i / per
        cord.append(c + (u * math.cos(g) + v * math.sin(g)) * r * min(1, i / 9, (total - i) / 9))
    p.tube("plastic.black", cord, 0.0019, 3)
    n = len(p.parts)
    handset(p, (0.125, -0.112, 0.555), (0, 96, 24), "plastic.black")
    smear = P.blot((0.13, -0.12, 0.57), 0.075, 3, 0.5, 14.0)
    for ob in p.parts[n:]:
        P.bloody(ob, smear)
    stain = P.blot((-0.13, -0.018, 1.36), 0.07, 5, 0.6, 12.0, (0.7, 1, 1.6))
    P.bloody(board, lambda v: 0.8 * stain(v))
    hanging_cable(p, [(-0.04, -0.012, 1.765), (-0.045, -0.012, 2.2), (-0.03, -0.010, 2.75)], 0.0045)
    for z in (1.95, 2.35, 2.68):
        p.box("steel", (0.022, 0.006, 0.010), (-0.040, -0.008, z), b=0)
    return p.done(0.3)


def sign_exit():
    """Way out: a lit glass in its tin box, dark letters across the light."""
    p = Prop("sign-exit", "wall")
    w, h, d = 0.62, 0.21, 0.095
    with p.move((0, 0, h / 2), (0, -2.2, 0)):
        outline = [(x, z) for x, z in P.rrect(w, h, 0.008, 2)]
        inner = [(x, z) for x, z in P.rrect(w - 0.030, h - 0.030, 0.006, 2)]
        case = [[(x, y, z) for x, z in ring] for y, ring in ((-0.004, outline), (-d, outline), (-d - 0.004, [(x * 0.99, z * 0.985) for x, z in outline]), (-d - 0.004, inner), (-d + 0.006, inner))]
        p.loft("painted.white", case, start=False, end=False, smooth=30)
        p.box("bulb.green", (w - 0.028, 0.004, h - 0.028), (0, -d + 0.008, 0), b=0)
        p.text("plastic.black", "SORTIE", 0.150, (0.0, -d + 0.0035, -0.006), depth=0.0022, res=2)
        # The pane cracked across a corner.
        crack_ = [(-0.297, 0.03), (-0.262, 0.012), (-0.243, -0.022), (-0.212, -0.040), (-0.196, -0.092)]
        bits = []
        for a, b in zip(crack_, crack_[1:]):
            A, B = Vector((a[0], -d + 0.0045, a[1])), Vector((b[0], -d + 0.0045, b[1]))
            q = B - A
            bits.append(((A + B) / 2, q / 2, q.cross(Vector((0, 1, 0))).normalized() * 0.0011))
        p.add(S.marks("plastic.black", bits))
        p.screws("iron", [(s * (w / 2 - 0.0085), -d - 0.0042, 0) for s in (-1, 1)], r=0.0055)
        p.box("painted.white", (0.12, 0.020, 0.012), (0, -d / 2, h / 2 + 0.005), b=0.002, segments=1)
    hanging_cable(p, [(0.24, -0.04, h - 0.01), (0.25, -0.03, h + 0.06), (0.24, -0.010, h + 0.18), (0.245, -0.009, 0.86)], 0.0055)
    return p.done(0.3)


# ------------------------------------------------------------------- pedal bin
def bin_():
    """Enamel pedal bin choking on dressings."""
    p = Prop("bin")
    r, h = 0.150, 0.43
    body = p.turn("ceramic.white", [(0, 0.012), (r * 0.93, 0.012), (r * 0.95, 0.022), (r * 0.965, 0.12), (r, h - 0.10), (r * 1.01, h - 0.012), (r * 1.035, h - 0.006), (r * 1.03, h), (r * 0.985, h - 0.002), (r * 0.955, h - 0.06), (r * 0.93, h * 0.5)], 24, smooth=45)
    P.dent(body, (-0.10, -0.11, 0.20), 0.13, (0.018, 0.020, 0))
    P.sooty(body, S.damp(0.10, 3))
    p.turn("painted.dark", [(0, 0), (r * 0.98, 0), (r * 1.0, 0.006), (r * 0.98, 0.026), (r * 0.94, 0.030)], 24, smooth=40)
    # Pedal, its rod behind, hinge and lid.
    p.sweep("painted.dark", [(0, -r * 0.8, 0.018), (0, -r * 1.12, 0.020), (0, -r * 1.42, 0.034)], P.rrect(0.006, 0.055, 0.002, 1), up=(0, 0, 1), scales=[0.7, 0.8, 1])
    p.box("rubber", (0.062, 0.040, 0.006), (0, -r * 1.36, 0.037), (-16, 0, 0), b=0.002, segments=1)
    p.box("steel", (0.07, 0.020, 0.030), (0, r * 1.05, h - 0.014), b=0.003, segments=1)
    p.tube("steel", [(0.02, r * 1.05, 0.03), (0.02, r * 1.06, h - 0.02)], 0.0035, 5)
    with p.move((0, r * 1.06, h + 0.004), (-57, 0, 0)):
        lid = p.turn("ceramic.white", [(r * 1.045, -0.006), (r * 1.05, 0.004), (r * 0.98, 0.022), (r * 0.62, 0.040), (r * 0.25, 0.048), (0, 0.049)], 24, (0, -r * 1.04, 0), smooth=50)
        p.turn("ceramic.white", [(0, 0.044), (r * 0.6, 0.036), (r * 0.96, 0.018), (r * 1.02, 0.002), (r * 1.045, -0.006)], 24, (0, -r * 1.04, 0), smooth=50)
        P.dent(lid, (0.03, -0.18, 0.03), 0.10, (0, 0, -0.012))
        p.rod("plastic.black", 0.012, 0.014, (0, -r * 1.04, 0.047), sides=9)
    # Dressings.
    p.turn("steel.zinc", [(0, h * 0.62), (r * 0.94, h * 0.62)], 16)
    soaked = P.blot((0.0, -0.02, h + 0.02), 0.13, 9, 0.6, 16.0)
    for k in range(9):
        a, q = rnd(0, 6.28), r * 0.58 * math.sqrt(rnd(0, 1))
        ob = S.crumple(random.choice(("linen", "linen", "linen", "paper")), rnd(0.045, 0.072), (math.cos(a) * q, math.sin(a) * q, h - 0.055 + rnd(0, 0.055)), k, 80, smooth=50)
        P.bloody(ob, soaked)
        p.add(ob)
    # A bandage trails over the rim down to the floor.
    path = P.spline([(0.02, -0.04, h + 0.035), (0.05, -0.115, h + 0.030), (0.062, -0.158, h + 0.004), (0.068, -0.168, h - 0.09), (0.060, -0.172, 0.22), (0.075, -0.180, 0.09), (0.090, -0.215, 0.010), (0.120, -0.275, 0.006), (0.090, -0.330, 0.005), (0.035, -0.335, 0.006)], 4)
    band = p.sweep("linen", path, [(-0.0009, -0.026), (0.0009, -0.026), (0.0014, 0.0), (0.0009, 0.026), (-0.0009, 0.026), (-0.0004, 0.0)], up=(0, -1, 0.2), smooth=70)
    f.rough(band, 0.007, 18, 4, along_normal=False)
    for v in band.data.vertices:
        v.co.z = max(v.co.z, 0.002)
    drops = P.blot((0.065, -0.17, 0.30), 0.09, 2, 0.6, 16.0, (1, 1, 1.5))
    P.bloody(band, lambda v: max(drops(v), soaked(v)))
    return p.done(0.3)


# ------------------------------------------------------------ reception counter
def dead_plant(p, at):
    """What is left of the aspidistra of the entrance."""
    x, y, z = at
    with p.move(at):
        p.turn("concrete.brick", [(0, 0), (0.062, 0), (0.070, 0.02), (0.088, 0.120), (0.098, 0.122), (0.100, 0.150), (0.092, 0.152), (0.084, 0.125), (0, 0.122)], 16, smooth=40)
        p.add(f.rough(P.turn("concrete.soil", [(0, 0.134), (0.05, 0.132), (0.086, 0.126)], 12), 0.008, 30, 2))
        for k in range(11):
            a = math.tau * k / 11 + rnd(-0.25, 0.25)
            long, droop = rnd(0.24, 0.42), rnd(0.7, 1.5)
            d = Vector((math.cos(a), math.sin(a), 0))
            line = []
            for i in range(7):
                t = i / 6
                line.append(d * (0.03 + long * 0.55 * t ** 0.8) + Vector((0, 0, 0.125 + long * (0.95 * t - droop * t * t))))
            wide = rnd(0.026, 0.040)
            low = min(q.z for q in line)
            if low < 0.012:
                for q in line:
                    q.z = max(q.z, 0.012 + 0.004 * k)
            p.sweep("paper.leaf", line, [(0.0, -wide), (0.006, -wide * 0.4), (0.001, 0.0), (0.006, wide * 0.4), (0.0, wide), (0.0045, wide * 0.4), (-0.0005, 0.0), (0.0045, -wide * 0.4)], up=(0, 0, 1), smooth=70,
                    scales=[0.18, 0.45, 0.8, 1.0, 0.85, 0.5, 0.08])


def desk_reception():
    """Counter of the entrance hall, 1935: varnished oak with rounded ends and
    brass bands, a worn lino top laid in 1970. The public stands at -y."""
    p = Prop("desk-reception")
    w, d, h = 3.40, 0.80, 1.10
    x, y0, y1, r = w / 2 - 0.045, -d / 2 + 0.045, d / 2 - 0.02, 0.26

    def plan(grow=0.0, back=0.0, bend=5):
        """Outline seen from above, from the back left corner to the right."""
        q = r + grow
        left = [(-x + r - q * math.cos(math.radians(a)), y0 + r - q * math.sin(math.radians(a))) for a in [90 * i / bend for i in range(bend + 1)]]
        right = [(-a, b) for a, b in left[::-1]]
        straight = [(-0.72, y0 - grow), (-0.25, y0 - grow), (0.25, y0 - grow), (0.72, y0 - grow)]
        return [(-x - grow, y1 + back), *left, *straight, *right, (x + grow, y1 + back)]

    def band(slot, z0, z1, out, thick=0.012, chamfer=0.003):
        section = [(z0, 0.004), (z0, -out + chamfer), (z0 + chamfer, -out), (z1 - chamfer, -out), (z1, -out + chamfer), (z1, 0.004)]
        return p.sweep(slot, [(a, b, 0) for a, b in plan()], [(z, s) for z, s in section], up=(0, 0, 1), smooth=35)
    def bay(a, b, z, thick):
        """Board between two partitions; it follows the rounded ends."""
        front = [q for q in plan(-0.026)[1:-1] if a < q[0] < b]
        left, right = max(a, -x + 0.026), min(b, x - 0.026)
        ends = [] if a < -x + r else [(left, y0 + 0.026)], [] if b > x - r else [(right, y0 + 0.026)]
        p.add(S.prism_z("varnish", [(left, y1 - 0.03), *ends[0], *front, *ends[1], (right, y1 - 0.03)], z, z + thick, bottom=True))
    # Body: plywood skin in tall veneers, plinth set back. One panel of it was
    # kicked in, down to the boards behind.
    outer = plan()
    cutaway = (-1.18, -0.59)
    wall = [(0.10, 0.0), (0.36, 0.0), (0.62, 0.0), (0.84, 0.0), (1.055, 0.0), (1.055, 0.024), (0.10, 0.024)]
    skins = []
    for run in ([*[q for q in outer if q[0] < cutaway[0]], (cutaway[0], y0)], [(cutaway[1], y0), *[q for q in outer if q[0] > cutaway[1] + 0.01]]):
        skins.append(p.sweep("varnish", [(a, b, 0) for a, b in run], wall, up=(0, 0, 1), smooth=35))
    middle = Vector((-0.90, 0.37))

    def torn(wide, high, teeth, n):
        """Hole torn along the grain: long teeth above and below."""
        out = []
        for side in (-1, 1):
            for i in range(n):
                t = -1 + 2 * (i + 0.5) / n
                z = side * high * (1 - t * t) ** 0.5 + rnd(-0.02, 0.02)
                out.append((middle.x - side * t * wide * -1, middle.y + z * (1 if i % 2 else 1 - rnd(0.15, teeth))))
        return out
    hole = torn(0.165, 0.185, 0.62, 11)
    panel = [(cutaway[0], 0.10), (cutaway[1], 0.10), (cutaway[1], 1.055), (cutaway[0], 1.055)]
    skins.append(p.plate("varnish", panel, 0.024, (0, y0 + 0.012, 0), b=0, holes=(hole,)))
    for ob in skins:
        for v, q in zip([l.vertex_index for l in ob.data.loops], ob.data.uv_layers[0].data):
            # Grain upright, along v.
            co = ob.data.vertices[v].co
            q.uv = (co.x + math.copysign(co.y - y0, co.x), co.z)
    # Splinters still held by one end, driven inward.
    for _ in range(10):
        q = random.choice(hole)
        up = -1 if q[1] > middle.y else 1
        wide, long = rnd(0.005, 0.014), rnd(0.05, 0.15)
        with p.move((q[0], y0 + rnd(0.008, 0.018), q[1] - up * 0.012), (-up * rnd(12, 48), rnd(-6, 6), 0)):
            p.plate("varnish" if rnd(0, 1) < 0.5 else "oldwood", [(-wide, 0), (wide, 0), (wide * 0.7, up * long * 0.55), (rnd(-0.004, 0.004), up * long), (-wide * 0.8, up * long * 0.4)], 0.0035, b=0)
    kick = p.sweep("painted.dark", [(a * 0.992, b + 0.018 if b < y0 + r else b, 0) for a, b in outer], [(0.0, 0.0), (0.055, 0.0), (0.112, 0.0), (0.112, 0.006), (0.0, 0.006)], up=(0, 0, 1), smooth=35)
    f.rough(kick, 0.002, 4, 3)
    band("varnish", 0.115, 0.165, 0.018)
    for z in (0.755, 0.795, 0.835):
        band("brass", z, z + 0.014, 0.009, chamfer=0.004)
    band("varnish", 1.005, 1.052, 0.020)
    # Upright mouldings between the veneers.
    for a in (-1.18, -0.59, 0.0, 0.59, 1.18):
        p.box("varnish", (0.045, 0.016, 0.575), (a, y0 - 0.006, 0.456), b=0.004, segments=2)
    # Top, its lino held by a brass edge worn by sleeves.
    slab_ = [(a, b) for a, b in plan(0.045, 0.02)]
    p.add(S.prism_z("varnish", slab_, 1.052, 1.090, bottom=True))
    top = p.add(S.prism_z("plastic.olive", [(a * 0.996, b + (0.008 if b < 0 else -0.008)) for a, b in slab_], 1.088, 1.0955))
    f.dense(top, 0.22)
    f.rough(top, 0.0014, 3, 1)
    p.sweep("brass", [(a, b, 1.076) for a, b in slab_], [(-0.017, 0.002), (-0.017, -0.004), (0.012, -0.007), (0.0195, -0.004), (0.0215, 0.006), (0.0195, 0.010)], up=(0, 0, 1), smooth=50)
    drag = P.blot((1.18, -0.28, 1.09), 0.16, 8, 0.45, 9.0, (2.4, 0.7, 1))
    P.bloody(top, lambda v: 0.9 * drag(v) * (0.6 + 0.4 * math.sin(v.y * 90)))
    wipe = P.blot((1.12, y0, 0.98), 0.13, 5, 0.6, 9.0, (0.5, 1, 1.6))
    P.bloody(skins[1], wipe)
    # Name of the place; a letter is gone, another hangs by its pin.
    for k, letter in enumerate("ACCUEIL"):
        if k == 2:
            continue
        with p.move((-0.50 + 0.155 * k + (0.02 if k > 5 else 0), y0 - 0.012, 0.915 - (0.045 if k == 5 else 0)), (0, 38 if k == 5 else rnd(-1.5, 1.5), 0)):
            p.text("brass", letter, 0.155, depth=0.012, res=1)
    # Staff side: boards, posts, shelves, drawers.
    flat = x - r
    for a, b in ((-flat, -1.09), (-0.72, flat)):
        p.box("wood", (b - a, 0.016, 0.955), ((a + b) / 2, y0 + 0.034, 0.575), b=0, cell=0.6, long=2)
    for k in range(3):
        # The boards behind the hole, snapped.
        a, b = -1.088 + 0.123 * k, -1.088 + 0.123 * (k + 1) - 0.003
        for low, high in ((0.10, rnd(0.18, 0.26)), (rnd(0.44, 0.56), 1.05)):
            broken = [(a + (b - a) * i / 4, rnd(-0.045, 0.045)) for i in range(5)]
            edge = [(u, high + v) for u, v in broken][::-1] if low < 0.2 else [(u, low + v) for u, v in broken]
            other = [(a, low), (b, low)] if low < 0.2 else [(b, high), (a, high)]
            p.plate("wood", [*other, *edge] if low < 0.2 else [*edge, *other], 0.016, (0, y0 + 0.034 + 0.004 * (k == 1), 0), b=0, long=2)
    for a in (-0.86, 0.0, 0.86):
        depth = y1 - y0 - 0.055
        p.box("varnish", (0.024, depth, 0.955), (a, y1 - 0.012 - depth / 2, 0.575), b=0.002, segments=1, cell=0.35, long=2)
    for s in (-1, 1):
        depth = y1 - y0 - r
        p.box("varnish", (0.022, depth, 0.94), (s * (x - 0.034), y1 - 0.012 - depth / 2, 0.575), b=0.002, segments=1, cell=0.35, long=2)
    bay(-9, 9, 0.101, 0.022)
    p.box("varnish", (w - 0.10, 0.024, 0.075), (0, y1 - 0.012, 1.012), b=0.003, segments=1, cell=0.45, long=0)
    for a, b in ((-9, -0.872), (-0.848, -0.012), (0.872, 9)):
        bay(a, b, 0.551, 0.018)
    # Drawers in the third bay, one on the floor of the bay.
    for k, out in enumerate((0.0, 0.16)):
        z = 0.90 - 0.165 * k
        p.box("varnish", (0.815, 0.020, 0.150), (0.43, y1 - 0.004 + out, z), (0, 0, 0), b=0.004, segments=1, cell=0.3, long=0)
        for s in (-1, 1):
            p.turn("brass", [(0.007, 0), (0.007, 0.010), (0.014, 0.018), (0.012, 0.024), (0, 0.026)], 9, (0.43 + s * 0.20, y1 + 0.006 + out, z), (-90, 0, 0), 50)
        if out:
            for s in (-1, 1):
                p.box("wood", (0.010, 0.40, 0.105), (0.43 + s * 0.385, y1 + out - 0.20, z - 0.010), b=0, long=1)
            p.box("wood", (0.77, 0.40, 0.006), (0.43, y1 + out - 0.20, z - 0.060), b=0, long=0)
            S.pile(p, (0.26, y1 + out - 0.17, z - 0.056), 0.07, (0.24, 0.30), 4, 5)
            S.page(p, (0.62, y1 + out - 0.15, z - 0.056), 30, lines=16)
    # Kept there and forgotten.
    with p.move((-0.43, 0, 0.57), (0, 0, 180)):
        upright(p, -0.38, 0.02, 0, lean=0, front=-0.30)
        upright(p, 0.04, 0.24, 0, lean=-16, front=-0.30)
    with p.move((-1.24, 0, 0.57), (0, 0, 180)):
        cases(p, -0.38, 0, 4, front=-0.32, out={1: 0.05})
    S.pile(p, (-1.55, 0.16, 0.57), 0.16, (0.17, 0.30), 4, 7)
    S.carton(p, (-1.22, 0.12, 0.124), (0.44, 0.36, 0.27), 6, crush=0.02, seed=2, wet=0.12)
    S.carton(p, (-0.30, 0.14, 0.124), (0.36, 0.30, 0.22), -9, crush=0.02, flaps=(120, 96, 210, 60), seed=6, wet=0.12)
    S.pile(p, (1.38, 0.16, 0.57), 0.22, (0.24, 0.32), 175, 6, tied="burlap")
    S.pile(p, (1.08, 0.18, 0.57), 0.09, (0.24, 0.32), 186, 8)
    S.carton(p, (1.25, 0.10, 0.124), (0.48, 0.34, 0.30), 176, crush=0.03, seed=12, wet=0.14)
    # On the counter: register, bell, trays, microphone, dead plant.
    z = 1.0962
    with p.move((0.12, 0.05, z), (0, 0, 176)):
        for s in (-1, 1):
            p.box("leather.green", (0.225, 0.335, 0.004), (s * 0.114, 0, 0.002), b=0, long=1)
            page_ = P.grid("paper", 0.215, 0.32, 5, 3, lambda a, b, s=s: (s * 0.110 + a, b, 0.006 + 0.026 * math.exp(-((s * a + 0.1075) / 0.075 - 0.45) ** 2 * 1.4)))
            p.add(page_)
            p.add(S.marks("paper.ink", [((s * 0.115, b, 0.0365 - 0.0255 * (s * 0.0 + 0.55)), (0.075, 0, -s * 0.0075), (0, 0.0007, 0)) for b in [-0.13 + 0.013 * k for k in range(21)]]))
            p.box("paper", (0.214, 0.318, 0.006), (s * 0.110, 0, 0.0065), b=0, long=1)
    p.tube("wood", [(0.19, -0.05, z + 0.034), (0.31, -0.115, z + 0.006)], 0.0038, 6)
    with p.move((-0.33, -0.20, z)):
        p.turn("wood", [(0, 0), (0.044, 0), (0.044, 0.008), (0, 0.010)], 16, smooth=40)
        p.turn("brass", [(0.040, 0.012), (0.040, 0.016), (0.034, 0.032), (0.018, 0.043), (0, 0.046)], 18, smooth=60)
        p.rod("brass", 0.0045, 0.012, (0, 0, 0.044), sides=8)
    for k in range(2):
        with p.move((-0.98, 0.06, z + 0.075 * k), (0, 0, 7 - 9 * k)):
            p.box("painted.dark", (0.26, 0.34, 0.002), (0, 0, 0.012), b=0, long=1)
            for q, size, at in ((0, (0.002, 0.34, 0.05), (-0.13, 0, 0.036)), (1, (0.002, 0.34, 0.05), (0.13, 0, 0.036)), (2, (0.26, 0.002, 0.05), (0, 0.17, 0.036))):
                p.box("painted.dark", size, at, b=0)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    p.tube("painted.dark", [(sx * 0.125, sy * 0.160, 0), (sx * 0.125, sy * 0.160, 0.078)], 0.0035, 5)
            S.pile(p, (0, 0, 0.0135), 0.032 if k else 0.045, (0.215, 0.30), 0, 4)
            if k:
                S.page(p, (0.02, -0.05, 0.047), -16, lines=17, curl=0.035)
    with p.move((-0.62, 0.16, z), (0, 0, 172)):
        p.box("plastic.grey", (0.13, 0.17, 0.034), (0, 0, 0.017), b=0.007)
        p.add(S.marks("plastic.black", [((-0.035 + 0.035 * i, -0.02 + 0.035 * j, 0.0348), (0.011, 0, 0), (0, 0.011, 0)) for i in range(3) for j in range(2)]))
        p.tube("steel", P.spline([(0, 0.06, 0.03), (0, 0.062, 0.15), (0.004, 0.035, 0.26), (0.01, -0.045, 0.315)], 5), 0.0052, 6)
        p.turn("plastic.black", [(0, -0.002), (0.008, 0), (0.013, 0.012), (0.014, 0.036), (0.010, 0.046), (0, 0.048)], 10, (0.01, -0.043, 0.3145), (72, 0, 0), 60)
    dead_plant(p, (-1.43, -0.03, z))
    for at, turn, n in (((-0.12, -0.17, z), 24, 17), ((0.52, -0.21, z), -14, 18), ((0.60, -0.14, z + 0.002), 21, 16), ((0.88, 0.12, z), 74, 17), ((1.42, 0.10, z), -38, 17)):
        S.page(p, at, turn, lines=n, curl=0.014)
    S.pile(p, (1.44, 0.20, z), 0.06, (0.24, 0.31), 160, 8)
    return p.done(0.5)


PROPS = {"chair-office": chair_office, "chair-office-b": chair_office_b, "chair-row": chair_row, "chair-row-b": chair_row_b, "bench": bench, "desk-reception": desk_reception, "clock": clock, "speaker": speaker,
         "cctv": cctv, "phone-wall": phone_wall, "sign-exit": sign_exit, "bin": bin_}
