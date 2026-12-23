# Offices and archives: shelving, filing cabinet, desk, monitor.
import math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
import bits as B
import stock as S
from parts import Prop, rnd

RACK = "painted.grey"
LEVELS = (0.10, 0.50, 0.90, 1.30, 1.70)


# ------------------------------------------------------------------- shelving
def post(p, x, y, sx, sy, h, paint):
    """Slotted steel angle; (x, y) is its outer corner."""
    w, t = 0.040, 0.0028
    ell = [(0, 0), (-sx * w, 0), (-sx * w, sy * t), (-sx * t, sy * t), (-sx * t, sy * w), (0, sy * w)]
    p.sweep(paint, [(x, y, z) for z in (0.004, 0.5, 1.0, 1.5, h)], ell, up=(1, 0, 0), smooth=30)
    p.box("iron", (0.06, 0.06, 0.005), (x - sx * 0.022, y - sy * 0.022, 0.0025), b=0, long=0)
    slots = []
    for k in range(int((h - 0.06) / 0.05) if sy < 0 else 0):
        z = 0.05 + 0.05 * k
        slots.append(((x - sx * 0.022, y + sy * 0.0007, z), (0.0042, 0, 0), (0, 0, 0.013)))
        slots.append(((x + sx * 0.0007, y - sy * 0.022, z), (0, sx * 0.0042, 0), (0, 0, 0.013)))
    if slots:
        p.add(S.marks("plastic.black", slots))


def board(p, z, paint, w=0.992, d=0.378, sag=0.008, seed=0):
    """Shelf of folded sheet steel, tired by its load."""
    lip, t, n = 0.034, 0.002, 5
    ys = (-d / 2, -d / 2 + 0.09, d / 2)
    profile = [(0, y) for y in ys] + [(-lip, d / 2), (-lip, d / 2 - 0.012), (-lip + t, d / 2 - 0.012), (-t, d / 2 - t),
                                      (-t, -d / 2 + t), (-lip + t, -d / 2 + 0.012), (-lip, -d / 2 + 0.012), (-lip, -d / 2)]
    ob = p.sweep(paint, [(w * (i / n - 0.5), 0, 0) for i in range(n + 1)], profile, up=(0, 0, 1), smooth=30)
    P.warp(ob, lambda v: v + Vector((0, 0, z - sag * (1 - (2 * v.x / w) ** 2) - 0.004 * noise.noise(Vector((v.x * 3, v.y * 4, seed))))))
    P.wide_uv(ob, 0.8)
    return ob


def rack(p, levels, h=2.0, paint=RACK, sag=(0.004, 0.012), fallen=None):
    """Frame of a shelving unit, 1.0 × 0.39 m. `fallen`: (level, drop) of a
    board that came off its bolts on the right."""
    X, Y = 0.5, 0.195
    for sx in (-1, 1):
        for sy in (-1, 1):
            post(p, sx * X, sy * Y, sx, sy, h, paint)
    for i, z in enumerate(levels):
        first = len(p.parts)
        board(p, z, paint, sag=rnd(*sag), seed=i * 3.3)
        if fallen and fallen[0] == i:
            # Its left end stays on the bolts and is the hinge.
            for ob in p.parts[first:]:
                f.place(ob, (0.5, 0, -z))
                f.place(ob, (-0.5, 0, z - 0.004), (2, math.degrees(math.asin(fallen[1])), 0))
        for sx in (-1, 1):
            p.screws("iron", [(sx * (X - 0.022), -Y - 0.0004, z - 0.016)], (0, -1, 0), 0.0068)
            p.screws("iron", [(sx * (X + 0.0004), sy * (Y - 0.022), z - 0.016) for sy in (-1, 1)], (sx, 0, 0), 0.0068)
    # Cross braces behind and on the sides.
    lo, hi = levels[0], levels[-1]
    long, a = math.hypot(2 * X, hi - lo), math.degrees(math.atan2(hi - lo, 2 * X))
    for s in (-1, 1):
        p.box(paint, (long, 0.0016, 0.022), (0, Y - 0.004 + s * 0.0012, (lo + hi) / 2), (0, s * a, 0), b=0, long=0)
    long, a = math.hypot(2 * Y, 0.6), math.degrees(math.atan2(0.6, 2 * Y))
    for sx in (-1, 1):
        for s in (-1, 1):
            p.box(paint, (0.0016, long, 0.018), (sx * (X - 0.004 - s * 0.0012), 0, (lo + hi) / 2 + 0.1), (s * a, 0, 0), b=0, long=1)


def upright(p, x0, x1, z, lean=0.0, front=-0.17, tall=(0.255, 0.33), thick=(0.007, 0.036), deep=(0.235, 0.25), cards=S.CARDS, steps=1.0):
    """Files side by side from x0 to x1, leaning by `lean` degrees."""
    x = x0
    while x < x1 - thick[0]:
        t = min(rnd(*thick), x1 - x)
        a = lean + rnd(-1, 1) * steps
        with p.move((x, front + rnd(0, 0.028) - (0.05 if random.random() < 0.06 else 0), z + max(0, t * math.sin(math.radians(a)))), (0, a, 0)):
            S.dossier(p, t, rnd(*tall), rnd(*deep), random.choice(cards), random.random() < 0.55)
        x += t / math.cos(math.radians(a)) + 0.0006
    return x


def cases(p, x, z, count, lean=0.0, skin="paper.kraft", front=-0.17, out={}):
    """Archive cases side by side. `out`: {index: metres pulled out}, None = gone."""
    for i in range(count):
        t = 0.10 if i % 3 else 0.088
        pull = out.get(i, 0.0)
        if pull is not None:
            with p.move((x, front - pull + rnd(0, 0.012), z + max(0, t * math.sin(math.radians(lean)))), (rnd(1, 3) if pull else 0, lean + rnd(-0.6, 0.6), rnd(-1, 1))):
                S.archive(p, t, 0.258, 0.32, skin, rnd(0.002, 0.007))
        x += t / math.cos(math.radians(lean)) + 0.001
    return x


def hanging_page(p, x, z, turn=0, edge=0.03, y=-0.19, lines=17, drop=76, size=(0.21, 0.297), slot="paper"):
    """Loose sheet caught under the files, hanging over the front of a shelf."""
    S.page(p, (x, y, z), turn, size, lines=lines, slot=slot, nx=3, ny=7, shape=lambda a, b, g=S.spilling(size, 0.0, drop): g(a, b - edge) + Vector((0, 0, 0)))


def tube_of_plans(p, a, b, r=0.028):
    p.tube("paper", [a, b], r, 10)
    d = (Vector(b) - Vector(a)).normalized()
    for end, s in ((Vector(a), -1), (Vector(b), 1)):
        q = d * s
        p.turn("paper.slate", [(0, 0.001), (r * 0.72, 0.001)], 10, end, [math.degrees(v) for v in q.to_track_quat("Z", "Y").to_euler()])


def shelf():
    p = Prop("shelf")
    rack(p, LEVELS)
    # Bottom: cartons that drank the water of the floor.
    z = LEVELS[0]
    S.carton(p, (-0.255, 0.0, z), (0.43, 0.345, 0.285), 2, crush=0.022, seed=3, wet=0.12)
    S.label(p, (-0.30, -0.182, z + 0.15), 0.10, 0.065, lines=3)
    S.carton(p, (0.215, 0.005, z), (0.40, 0.34, 0.235), -3, crush=0.016, flaps=(100, 84, 236, 82), seed=8, wet=0.10)
    with p.move((0.215, 0.01, z + 0.125), (0, 0, 87)):
        upright(p, -0.15, 0.13, 0, lean=6, front=-0.15, tall=(0.13, 0.17), deep=(0.29, 0.30))
    # Archive cases: one is gone, the next was pulled out and put back badly.
    z = LEVELS[1] - 0.006
    x = cases(p, -0.462, z, 6, out={2: None, 3: 0.075})
    cases(p, x + 0.035, z, 2, lean=-9)
    hanging_page(p, 0.36, z + 0.001, 6, edge=0.02)
    # Tied bundles.
    z = LEVELS[2] - 0.005
    S.pile(p, (-0.325, -0.015, z), 0.275, (0.245, 0.325), 3, 3, tied="burlap")
    top = S.pile(p, (-0.045, -0.02, z), 0.165, (0.24, 0.32), -7, 7)
    with p.move((-0.04, -0.03, top + 0.001), (0, 0, 24)):
        B.book(p, (0, 0, 0), 0, (0.21, 0.29, 0.032), "leather.black")
    upright(p, 0.13, 0.20, z, lean=0)
    upright(p, 0.205, 0.37, z, lean=13, tall=(0.24, 0.30))
    hanging_page(p, -0.06, z + 0.002, -9, edge=0.05, drop=68)
    hanging_page(p, -0.30, z + 0.001, 4, edge=-0.02, slot="paper.rose", lines=12)
    # Binders, then a long row of files that lost its book-end.
    z = LEVELS[3] - 0.004
    x = -0.468
    for i in range(3):
        with p.move((x, -0.168 + rnd(0, 0.01), z), (0, rnd(-0.6, 0.6), 0)):
            S.binder(p, skin=("paper.slate", "leather.black", "paper.slate")[i])
        x += 0.0775
    x = upright(p, x + 0.002, x + 0.15, z)
    x = upright(p, x + 0.085, 0.36, z, lean=-15, tall=(0.27, 0.32))
    S.pile(p, (0.415, -0.02, z), 0.05, (0.12, 0.31), 1, 3)
    hanging_page(p, 0.13, z + 0.001, -5, edge=0.0, drop=80)
    # Top: a carton nobody opened again, ledgers, plans.
    z = LEVELS[4] - 0.004
    S.carton(p, (-0.24, 0.0, z), (0.44, 0.34, 0.26), -4, crush=0.012, flaps=(24, 160, 38, 12), seed=5)
    S.label(p, (-0.27, -0.179, z + 0.12), 0.11, 0.07, lines=3)
    B.book(p, (0.18, -0.01, z), 5, (0.26, 0.34, 0.055), "leather.green")
    B.book(p, (0.19, -0.02, z + 0.055), -6, (0.24, 0.33, 0.042), "leather.brown")
    B.book(p, (0.17, 0.0, z + 0.097), 19, (0.22, 0.30, 0.03), "leather.black")
    tube_of_plans(p, (0.36, -0.20, z + 0.028), (0.41, 0.19, z + 0.028))
    tube_of_plans(p, (0.425, -0.17, z + 0.024), (0.445, 0.18, z + 0.024), 0.022)
    tube_of_plans(p, (0.375, -0.165, z + 0.078), (0.42, 0.17, z + 0.074), 0.025)
    return p.done(0.4)


def folded(p, at, size, count, turn=0, slot="linen", lean=0.0, stain=None):
    """Stack of folded sheets, their folds toward the front."""
    x, y, z = at
    w, d = size
    with p.move((x, y, z), (0, 0, turn)):
        top = 0.0
        for k in range(count):
            t = rnd(0.026, 0.044)
            ww, dd = w * rnd(0.95, 1.02), d * rnd(0.95, 1.02)
            # Rounded where the cloth turns, front and back.
            nose = [(0.5 * t * math.sin(a), 0.5 * (dd - t) + 0.5 * t * math.cos(a)) for a in [math.radians(q) for q in (-90, -45, 0, 45, 90)]]
            ob = P.sweep(slot, [(ww * (q / 3 - 0.5), 0, 0) for q in range(4)], [*nose, *[(-u, -v) for u, v in nose]][::-1], up=(0, 0, 1), smooth=70)
            P.warp(ob, lambda v: v + Vector((0, 0, 0.009 * noise.noise(Vector((v.x * 6, v.y * 6, k * 3.1 + x * 9))))))
            push = rnd(-1, 1) * 0.007
            p.add(f.place(ob, (lean * top + rnd(-1, 1) * 0.006, push, top + t / 2), (0, 0, rnd(-2, 2))))
            # A line where the layers of one sheet meet.
            p.add(S.marks("paper.dark", [((lean * top, push - dd / 2 - 0.0008, top + t * rnd(0.4, 0.6)), (ww * 0.44, 0, 0), (0, 0, 0.0007))]))
            if stain:
                P.bloody(ob, lambda v: 0.6 * stain(v))
            top += t * 0.94
    return z + top


def dressing_drum(p, at, r=0.105, h=0.15, rot=(0, 0, 0), lid=True):
    """Sterilising drum: pierced band, hinged lid, clasp."""
    with p.move(at, rot):
        p.turn("steel", [(0, 0), (r * 0.97, 0), (r, 0.004), (r, h - 0.012), (r * 1.02, h - 0.006), (r * 1.02, h), (r * 0.97, h), (r * 0.96, 0.01), (0, 0.008)], 18, smooth=40)
        p.turn("steel.zinc", [(r * 1.006, h * 0.34), (r * 1.022, h * 0.36), (r * 1.022, h * 0.58), (r * 1.006, h * 0.60)], 18, smooth=40)
        p.add(S.marks("plastic.black", [((math.cos(a) * r * 1.025, math.sin(a) * r * 1.025, h * 0.47), (-math.sin(a) * 0.0055, math.cos(a) * 0.0055, 0), (0, 0, 0.0055)) for a in [math.tau * k / 14 for k in range(14)]]))
        if lid:
            p.turn("steel", [(r * 1.045, h - 0.014), (r * 1.045, h + 0.006), (r * 0.98, h + 0.013), (r * 0.5, h + 0.018), (0, h + 0.019)], 18, smooth=45)
            p.tube("steel", [(-0.030, 0, h + 0.018), (-0.024, 0, h + 0.036), (0.024, 0, h + 0.036), (0.030, 0, h + 0.018)], 0.0032, 5, bend=0.008, steps=2)
        p.box("steel", (0.016, 0.010, 0.040), (0, -r * 1.05, h - 0.012), b=0.002, segments=1)


def shelf_b():
    """The same rack in the linen store: drums, basins, sheets, bottles."""
    p = Prop("shelf-b")
    rack(p, LEVELS)
    z = LEVELS[0]
    S.carton(p, (0.235, 0.0, z), (0.42, 0.345, 0.30), 3, crush=0.026, flaps=(12, 28, 118, 6), seed=22, wet=0.14)
    # Crate of demijohns, one with its neck gone.
    with p.move((-0.245, 0.0, z)):
        for dz in (0.03, 0.105, 0.18):
            for s in (-1, 1):
                p.box("oldwood", (0.43, 0.010, 0.050), (0, s * 0.160, dz), (0, rnd(-1, 1), 0), b=0.001, segments=1, long=0)
                p.box("oldwood", (0.010, 0.31, 0.050), (s * 0.210, 0, dz), b=0.001, segments=1, long=1)
        for s in (-1, 1):
            for t in (-1, 1):
                p.box("oldwood", (0.022, 0.022, 0.21), (s * 0.194, t * 0.144, 0.108), b=0, long=2)
        p.box("oldwood", (0.41, 0.30, 0.010), (0, 0, 0.006), b=0, long=0)
        for k, (x, y) in enumerate(((-0.112, -0.07), (0.0, 0.065), (0.112, -0.06))):
            if k == 1:
                p.turn("glass.amber", [(0, 0.012), (0.070, 0.012), (0.078, 0.022), (0.078, 0.17), (0.066, 0.205), (0.050, 0.216)], 14, (x, y, 0), smooth=50)
            else:
                B.bottle(p, (x, y, 0.011), 0.078, 0.29, ("glass.amber", "", "glass.film")[k], sides=14, neck=0.27)
    z = LEVELS[1] - 0.006
    dressing_drum(p, (-0.375, 0.0, z), 0.105, 0.15, (0, 0, 15))
    dressing_drum(p, (-0.372, 0.006, z + 0.170), 0.095, 0.115, (0, 0, -24))
    dressing_drum(p, (-0.080, -0.125, z + 0.099), 0.095, 0.17, (-90, 0, 14), lid=False)
    p.add(P.bloody(S.crumple("linen", 0.062, (-0.070, -0.10, z + 0.066), 4, 90, (1, 1.3, 0.7), 60), P.blot((-0.07, -0.13, z + 0.07), 0.05, 3, 0.7, 14.0)))
    for k in range(4):
        B.bowl(p, (0.235 + 0.004 * k, -0.005, z + 0.018 * k), 0.150, 0.062, "ceramic.white", (rnd(-1.5, 1.5), rnd(-1.5, 1.5), 0), 15)
    B.kidney(p, (0.232, -0.012, z + 0.079), (0, 0, 28), 0.22)
    # Sheets nobody will use: the last stack slid towards the edge.
    z = LEVELS[2] - 0.005
    folded(p, (-0.325, -0.005, z), (0.27, 0.33), 7, 1)
    folded(p, (-0.030, 0.0, z), (0.27, 0.32), 5, -3, "linen.green")
    leak = P.blot((0.30, -0.16, z + 0.05), 0.15, 6, 0.6, 7.0)
    folded(p, (0.300, -0.030, z), (0.28, 0.33), 4, 7, "linen", lean=0.25, stain=leak)
    ob = P.grid("linen", 0.27, 0.42, 6, 14)
    hang = S.spilling((0.27, 0.42), 0.0, 82, 0.024)
    P.warp(ob, lambda v: hang(v.x, v.y - 0.02) + Vector((0, 0, 0.006 * noise.noise(Vector((v.x * 16, v.y * 5, 0))))))
    f.place(ob, (0.315, -0.186, z + 0.137), (0, 0, 7))
    drip = P.blot((0.33, -0.21, z - 0.02), 0.10, 8, 0.6, 9.0, (1, 1, 1.8))
    P.bloody(ob, lambda v: 0.6 * drip(v))
    p.add(P.outward(ob, (0, -1, 0.5)))
    # Pharmacy.
    z = LEVELS[3] - 0.004
    x = -0.455
    for k, (r, h, slot) in enumerate(((0.036, 0.170, "glass.amber"), (0.036, 0.165, "glass.amber"), (0.028, 0.125, "glass"), (0.040, 0.205, "glass.amber"), (0.030, 0.140, "glass.film"), (0.036, 0.168, "glass.amber"), (0.026, 0.110, "glass.amber"), (0.034, 0.150, "glass"))):
        x += r
        if k not in (2,):
            B.bottle(p, (x, -0.085 + rnd(-0.02, 0.02), z), r, h, slot, cork=("rubber.red", "rubber", "plastic.black")[k % 3], sides=8)
        x += r + 0.004
    for x, y, r, h in ((-0.40, 0.055, 0.042, 0.215), (-0.28, 0.065, 0.038, 0.19), (-0.17, 0.06, 0.044, 0.225), (-0.05, 0.07, 0.036, 0.18)):
        B.bottle(p, (x, y, z), r, h, "glass.amber", sides=7, label=False)
    B.bottle(p, (0.128, -0.135, z + 0.031), 0.031, 0.150, "glass.amber", (0, 90, -64), sides=9)
    B.jar(p, (0.245, -0.03, z), 0.055, 0.135)
    B.jar(p, (0.375, -0.055, z), 0.062, 0.160, filled="burlap", lid=None)
    # Above: cartons, a bed pan, rolls of bandage.
    z = LEVELS[4] - 0.004
    S.carton(p, (-0.265, 0.005, z), (0.38, 0.32, 0.22), 5, crush=0.010, seed=31)
    S.label(p, (-0.280, -0.170, z + 0.115), 0.12, 0.06, lines=3)
    B.bowl(p, (0.115, -0.015, z), 0.135, 0.105, "ceramic.ice", sides=18)
    for k, (x, y, rz) in enumerate(((0.300, -0.10, 0), (0.362, -0.095, 40), (0.424, -0.105, 90), (0.330, -0.098, 10), (0.392, -0.10, 70), (0.360, 0.030, 0))):
        up = 0.030 + (0.052 if k in (3, 4) else 0)
        p.turn("linen", [(0, -0.040), (0.029, -0.040), (0.031, -0.036), (0.031, 0.036), (0.029, 0.040), (0, 0.040)], 11, (x, y, z + up), (90, rz, 0), 40)
    return p.done(0.4)


def shelf_c():
    """A board came off its bolts and emptied itself on the floor."""
    p = Prop("shelf-c")
    drop = 0.31
    rack(p, LEVELS, fallen=(3, drop))
    tilt = math.degrees(math.asin(drop))
    z = LEVELS[0]
    S.pile(p, (-0.30, 0.0, z), 0.14, (0.245, 0.325), 4, 5, tied="burlap")
    S.pile(p, (-0.03, 0.01, z), 0.22, (0.245, 0.325), -5, 9)
    S.carton(p, (0.285, 0.015, z), (0.33, 0.32, 0.25), 4, crush=0.03, flaps=(150, 97, 224, 110), seed=41, wet=0.14)
    z = LEVELS[1] - 0.006
    cases(p, -0.455, z, 3, lean=0, out={1: 0.05})
    cases(p, 0.02, z, 1, lean=-24)
    upright(p, 0.18, 0.44, z, lean=4)
    z = LEVELS[2] - 0.005
    upright(p, -0.462, -0.18, z, lean=0)
    upright(p, -0.17, -0.02, z, lean=17, tall=(0.24, 0.29))
    S.pile(p, (0.27, -0.005, z), 0.045, (0.24, 0.32), 80, 6)
    # On the slope everything slid to the low end.
    with p.move((-0.5, 0, LEVELS[3] - 0.004), (0, tilt, 0)):
        upright(p, 0.60, 0.95, 0, lean=-tilt - 14, tall=(0.24, 0.29))
        with p.move((0.30, -0.03, 0.0), (0, 0, 28)):
            S.pile(p, (0, 0, 0), 0.03, (0.24, 0.32), 0, 7)
    hanging_page(p, 0.30, LEVELS[3] - 0.236, 5, edge=0.05, drop=70)
    z = LEVELS[4] - 0.004
    for i in range(4):
        with p.move((-0.47 + 0.0775 * i, -0.165 + rnd(0, 0.012), z), (0, rnd(-0.6, 0.6) + (9 if i == 3 else 0), 0)):
            S.binder(p, skin=("leather.black", "paper.slate", "leather.black", "paper.slate")[i])
    S.carton(p, (0.255, 0.0, z), (0.40, 0.33, 0.21), -6, crush=0.012, flaps=(30, 8, 92, 14), seed=47)
    # What fell: a slide of files at the foot of the rack.
    for x, y, turn, height, lean in ((0.24, -0.335, 12, 0.070, (0.5, -0.4)), (-0.06, -0.345, -31, 0.052, (-0.4, 0.3)), (0.44, -0.300, 58, 0.030, (0, 0)), (-0.36, -0.340, 21, 0.022, (0, 0))):
        S.pile(p, (x, y, 0), height, (0.24, 0.31), turn, 16, lean=lean)
    for x, y, zz, turn, tx, ty in ((0.13, -0.365, 0.078, 40, 8, 5), (0.30, -0.42, 0.030, -18, -5, 9), (-0.22, -0.40, 0.024, 74, 3, -6), (-0.12, -0.32, 0.060, 10, -6, -4), (0.02, -0.44, 0.004, -52, 0, 0), (-0.44, -0.42, 0.003, 33, 0, 0)):
        S.page(p, (x, y, zz), turn, lines=16, curl=0.028, tilt=(tx, ty))
    with p.move((-0.02, -0.30, 0.105), (24, 74, 30)):
        S.archive(p, 0.10, 0.255, 0.32, bulge=0.010)
    return p.done(0.4)


# ------------------------------------------------------------- filing cabinet
def drawer_front(p, w, h, paint, at=(0, 0, 0), tag=True, sheet="ceramic.sea"):
    """Pressed front, its face at y = 0: label holder, pull and thumb latch."""
    x, y, z = at
    ob = p.box(sheet, (w, 0.020, h), (x, y + 0.010, z), b=0.004, segments=1, cell=0.20, long=0)
    # Pressed rim: a shallow frame that catches the lamp.
    p.sweep(paint, [(x + a, y - 0.0005, z + b) for a, b in P.rrect(w - 0.05, h - 0.05, 0.012, 2)], [(0, -0.0035), (0.0025, 0), (0, 0.0035)], closed=True, up=(0, -1, 0), smooth=60)
    if tag:
        p.box("steel", (0.078, 0.004, 0.046), (x, y - 0.0015, z + h * 0.20), b=0.001, segments=1)
        p.add(S.marks("paper", [((x, y - 0.0042, z + h * 0.20), (0.034, 0, 0), (0, 0, 0.017))]))
        p.add(S.marks("paper.ink", [((x - 0.006, y - 0.0048, z + h * 0.20 + d), (0.022, 0, 0), (0, 0, 0.0012)) for d in (0.006, -0.004)]))
    # Cast pull: a curved lip under which the fingers go.
    p.sweep("steel", [(x - 0.058, y - 0.002, z - h * 0.10), (x - 0.048, y - 0.012, z - h * 0.10), (x + 0.048, y - 0.012, z - h * 0.10), (x + 0.058, y - 0.002, z - h * 0.10)],
            [(0.010, 0.0), (0.006, 0.010), (-0.010, 0.013), (-0.012, 0.009), (0.002, 0.004), (0.006, -0.004)], up=(0, 0, 1), smooth=50)
    p.box("steel", (0.016, 0.012, 0.010), (x + 0.085, y - 0.004, z - h * 0.10), b=0.002, segments=1)
    return ob


def cabinet(p, paint, dents=(), sheet="ceramic.sea"):
    """Body for four drawers, 0.47 × 1.33 × 0.60 m. Returns their heights
    from the top down, and the height of a front."""
    w, d, h, foot = 0.47, 0.60, 1.33, 0.06
    y0, y1 = -d / 2, d / 2
    for s in (-1, 1):
        side = p.box(sheet, (0.016, d, h - foot), (s * (w / 2 - 0.008), 0, (h + foot) / 2), b=0.003, segments=1, cell=0.2)
        P.sooty(side, S.damp(0.22, s))
        for at, r, push in dents:
            if at[0] * s > 0:
                P.dent(side, at, r, push)
    p.box(paint, (w - 0.03, 0.004, h - foot), (0, y1 - 0.003, (h + foot) / 2), b=0, cell=0.4)
    top = p.box(sheet, (w + 0.004, d + 0.006, 0.022), (0, 0, h - 0.011), b=0.004, segments=1, cell=0.20, long=0)
    P.dent(top, (0.1, -0.1, h), 0.2, (0, 0, -0.006))
    p.box("painted.dark", (w - 0.02, d - 0.03, foot), (0, 0.010, foot / 2), b=0.002, segments=1, long=0)
    pitch = (h - foot - 0.03) / 4
    centres = [h - 0.024 - pitch * (i + 0.5) for i in range(4)]
    for i in range(5):
        p.box(paint, (w - 0.03, 0.03, 0.012), (0, y0 + 0.020, h - 0.024 - pitch * i), b=0.002, segments=1, long=0)
    for s in (-1, 1):
        for z in centres:
            p.box("steel.zinc", (0.004, d - 0.06, 0.022), (s * (w / 2 - 0.020), 0.0, z - 0.06), b=0, long=1)
    return centres, pitch - 0.012


def tray_of_files(p, w, long, h, paint, files=15, slump=8):
    """Open drawer seen from above: sides, bottom, hanging files with tabs.
    Front face at y = 0, body toward +y."""
    for s in (-1, 1):
        p.box(paint, (0.003, long, h * 0.62), (s * (w / 2 - 0.022), long / 2 + 0.02, -h * 0.13), b=0, long=1)
        p.box("steel.zinc", (0.010, long, 0.010), (s * (w / 2 - 0.014), long / 2 + 0.02, -0.03), b=0, long=1)
    p.box(paint, (w - 0.05, long, 0.003), (0, long / 2 + 0.02, -h * 0.44), b=0, long=1)
    p.box(paint, (w - 0.05, 0.003, h * 0.62), (0, long + 0.018, -h * 0.13), b=0, long=0)
    y = 0.045
    fw = w - 0.075
    for k in range(files):
        t = rnd(0.006, 0.028)
        if y + t > long:
            break
        lean = slump + rnd(-4, 9)
        tall = rnd(0.215, 0.245)
        with p.move((rnd(-0.006, 0.006), y, -h * 0.43), (-lean, 0, rnd(-1.5, 1.5))):
            card = random.choice(S.CARDS)
            for q in (0, t):
                p.box(card, (fw, 0.0014, tall), (0, q, tall / 2), b=0, long=0)
            if t > 0.009:
                p.box("paper", (fw - 0.02, t - 0.003, tall - rnd(0.004, 0.03)), (rnd(-0.006, 0.006), t / 2, tall / 2 - rnd(0.004, 0.012)), b=0, long=0)
            tab = -fw / 2 + 0.05 + (k % 5) * (fw - 0.10) / 4
            p.box("paper", (0.055, 0.0018, 0.022), (tab, t, tall + 0.006), b=0, long=0)
        y += t + rnd(0.002, 0.010)
    return y


def filing():
    p = Prop("filing")
    paint = "painted.green"
    centres, face = cabinet(p, paint, [((-0.235, -0.1, 0.55), 0.24, (0.012, 0, 0)), ((0.235, 0.05, 0.9), 0.2, (-0.008, 0, 0))])
    w, front = 0.47, -0.30
    for i, out in enumerate((0.0, 0.315, 0.022, 0.0)):
        z = centres[i]
        with p.move((0, front - out, z), ((3.6, 0, 0.8) if out > 0.1 else (0, 0, -1.2 if out else 0))):
            leaf = drawer_front(p, w - 0.022, face, paint)
            if i == 2:
                P.dent(leaf, (0.10, 0, -0.03), 0.17, (0, 0.016, 0))
            if out > 0.1:
                tray_of_files(p, w - 0.022, 0.50, face, paint)
                # A handful pulled up and left there.
                with p.move((0.03, 0.16, 0.02), (-14, 5, 0)):
                    S.page(p, (0, 0, 0), 0, (0.21, 0.297), lines=17, tilt=(90, 0), shape=lambda x, y: Vector((x, y, 0.018 * math.cos(x * 9) + 0.03 * max(0, y) ** 1.5)))
                S.page(p, (-0.07, 0.10, 0.118), 12, lines=16, shape=S.spilling((0.21, 0.297), 0.02, 72))
    # Lock, and what lies on top.
    p.turn("steel", [(0.009, 0), (0.009, 0.004), (0.0065, 0.006), (0, 0.006)], 8, (0.185, front - 0.004, 1.312), (90, 0, 0), 40)
    top = S.pile(p, (-0.03, 0.02, 1.33), 0.085, (0.24, 0.32), 14, 6)
    S.page(p, (-0.01, -0.01, top), -18, lines=18, curl=0.035)
    with p.move((0.165, -0.18, 1.33), (0, 0, -24)):
        mug = p.turn("ceramic.white", [(0, 0), (0.034, 0), (0.040, 0.008), (0.042, 0.075), (0.045, 0.078), (0.040, 0.078), (0.037, 0.010), (0, 0.006)], 14, smooth=50)
        P.sooty(mug, lambda v: 0.35 + 0.5 * max(0.0, noise.noise(v * 40)))
        p.turn("leather.brown", [(0, 0.024), (0.0375, 0.024)], 12)
    return p.done(0.4)


def filing_b():
    """Sand-coloured twin: a drawer was carried away, another was forced."""
    p = Prop("filing-b")
    paint, sheet = "painted.cream", "ceramic.sand"
    centres, face = cabinet(p, paint, [((0.235, -0.12, 1.05), 0.22, (-0.014, 0, 0)), ((-0.235, 0.1, 0.35), 0.2, (0.010, 0, 0))], sheet)
    w, front = 0.47, -0.30
    for i, out in enumerate((0.0, None, 0.006, 0.055)):
        if out is None:
            continue
        with p.move((0, front - out, centres[i]), (1.5 if out > 0.05 else 0, 0, 1.6 if i == 2 else 0)):
            leaf = drawer_front(p, w - 0.022, face, paint, sheet=sheet, tag=i != 2)
            if i == 2:
                # Levered open at the lock with something flat.
                P.dent(leaf, (0.13, 0, face / 2), 0.11, (0, -0.020, -0.010))
                p.add(S.marks("steel", [((0.09 + 0.022 * k, -0.0012, face / 2 - 0.030 - 0.006 * k), (0.0012, 0, 0.0006), (0.002, 0, 0.016)) for k in range(4)]))
            if out > 0.05:
                p.box(paint, (w - 0.05, 0.05, 0.003), (0, 0.045, -face * 0.30), b=0)
    # The empty bay: a file fell flat on the drawer below.
    z = centres[1] - face / 2 + 0.004
    p.box(paint, (w - 0.036, 0.56, 0.002), (0, 0.01, z), b=0, long=1)
    S.pile(p, (0.03, -0.10, z + 0.002), 0.040, (0.24, 0.31), 24, 12)
    S.page(p, (-0.06, -0.185, z + 0.003), -8, lines=16, shape=S.spilling((0.21, 0.297), 0.03, 74))
    p.turn("steel", [(0.009, 0), (0.009, 0.004), (0.0065, 0.006), (0, 0.006)], 8, (0.185, front - 0.004, 1.312), (90, 0, 0), 40)
    S.page(p, (0.06, 0.03, 1.3305), 31, lines=15, curl=0.03)
    return p.done(0.4)


# ----------------------------------------------------------------------- desk
def handset(p, at, rot=(0, 0, 0), slot="plastic.black"):
    """Telephone receiver along x, 0.21 m, its caps toward -z."""
    with p.move(at, rot):
        path = P.spline([(-0.088, 0, -0.012), (-0.066, 0, 0.006), (-0.03, 0, 0.0155), (0.03, 0, 0.0155), (0.066, 0, 0.006), (0.088, 0, -0.012)], 3)
        n = len(path) - 1
        p.sweep(slot, path, P.rrect(0.019, 0.027, 0.008, 2), up=(0, 0, 1), smooth=60, scales=[1.12 - 0.25 * math.sin(math.pi * i / n) for i in range(n + 1)])
        for s in (-1, 1):
            p.turn(slot, [(0, 0.020), (0.012, 0.019), (0.021, 0.010), (0.0245, 0.0), (0.0245, -0.012), (0.021, -0.019), (0.013, -0.0165), (0, -0.0155)], 14, (s * 0.088, 0, -0.010), (0, s * 16, 0), 50)


def dial(p, at, rot, r=0.040):
    """Rotary dial facing +z before `rot`."""
    with p.move(at, rot):
        p.turn("plastic.black", [(r * 1.16, -0.004), (r * 1.16, 0.004), (r * 1.06, 0.007), (0, 0.007)], 20, smooth=40)
        p.turn("steel", [(r, 0.0065), (r, 0.0098), (r * 0.93, 0.0112), (r * 0.44, 0.0112), (r * 0.40, 0.0125), (0, 0.0135)], 20, smooth=40)
        for k in range(10):
            a = math.radians(-38 + 30 * k)
            p.turn("plastic.black", [(0, 0.0007), (r * 0.150, 0.0007)], 7, (math.cos(a) * r * 0.70, math.sin(a) * r * 0.70, 0.0112))
        p.turn("paper", [(0, 0.0007), (r * 0.32, 0.0004)], 10, (0, 0, 0.0132))
        p.tube("steel", [(r * 0.98, -r * 0.62, 0.006), (r * 0.80, -r * 0.52, 0.0145), (r * 0.62, -r * 0.42, 0.0145)], 0.0017, 4)


def coil(a, b, turns, r=0.0085, sag=0.0, per=6):
    """Path of a spiral cord from a to b."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    n = turns * per
    out = []
    for i in range(n + 1):
        t = i / n
        c = a.lerp(b, t) - Vector((0, 0, sag * 4 * t * (1 - t)))
        k = min(1.0, t * 14, (1 - t) * 14)
        g = math.tau * i / per
        out.append(c + (u * math.cos(g) + v * math.sin(g)) * r * k)
    return out


def telephone(p, at, turn=0, slot="plastic.black"):
    """Black desk set of the 1960s, receiver crossed on its cradle."""
    with p.move(at, (0, 0, turn)):
        def ring(w, d, y, z, r=0.022):
            return [(x, y + q, z) for x, q in P.rrect(w, d, r, 2)]
        p.loft(slot, [ring(0.196, 0.186, 0.0, 0.004), ring(0.200, 0.190, 0.0, 0.016), ring(0.192, 0.176, 0.004, 0.034), ring(0.168, 0.118, 0.026, 0.066),
                      ring(0.142, 0.070, 0.044, 0.088), ring(0.130, 0.052, 0.046, 0.092)], smooth=50)
        dial(p, (0, -0.040, 0.0555), (39, 0, 0))
        for s in (-1, 1):
            p.box(slot, (0.022, 0.012, 0.030), (s * 0.056, 0.020, 0.098), b=0.004, segments=1)
            p.box(slot, (0.022, 0.012, 0.030), (s * 0.056, 0.070, 0.098), b=0.004, segments=1)
        for x in (-0.07, 0.07):
            for y in (-0.07, 0.07):
                p.rod("rubber", 0.009, 0.005, (x, y, 0), sides=6, b=0)


def desk_lamp(p, at, turn=0, paint="painted.green"):
    """Goose-neck lamp; the head hangs, its bulb is broken."""
    with p.move(at, (0, 0, turn)):
        p.turn(paint, [(0, 0), (0.082, 0), (0.086, 0.006), (0.082, 0.016), (0.050, 0.026), (0.022, 0.030), (0.014, 0.046), (0, 0.048)], 20, smooth=45)
        p.rod("plastic.black", 0.006, 0.010, (0.046, -0.03, 0.026), sides=8)
        neck = P.spline([(0, 0, 0.04), (-0.008, 0.004, 0.14), (-0.002, 0.012, 0.24), (0.030, 0.004, 0.315), (0.085, -0.022, 0.335), (0.128, -0.050, 0.300)], 5)
        p.tube("steel", neck, 0.0068, 7)
        with p.move((0.128, -0.050, 0.300), (28, 34, 20)):
            p.turn(paint, [(0.0, 0.012), (0.018, 0.012), (0.021, 0.004), (0.022, -0.030), (0.034, -0.046), (0.072, -0.098), (0.0755, -0.100), (0.0735, -0.1015), (0.069, -0.098), (0.031, -0.048), (0.019, -0.034), (0, -0.032)], 18, smooth=50)
            p.turn("steel", [(0.011, -0.030), (0.011, -0.046), (0, -0.046)], 8, smooth=40)
            p.turn("glass", [(0.009, -0.046), (0.013, -0.056), (0.021, -0.068), (0.022, -0.078)], 9, smooth=60, arc=250)


def desk():
    """Sheet-steel office desk of the 1950s: two pedestals, lino top."""
    p = Prop("desk")
    paint, w, d, h = "painted.green", 1.40, 0.70, 0.76
    y0 = -d / 2
    top = p.box("plastic.olive", (w - 0.03, d - 0.03, 0.006), (0, 0, h - 0.0035), b=0.002, segments=1, cell=0.24, long=0)
    p.box(paint, (w - 0.02, d - 0.02, 0.026), (0, 0, h - 0.021), b=0.003, segments=1, cell=0.24, long=0)
    p.sweep("steel", [(x, y, h - 0.016) for x, y in P.rrect(w - 0.012, d - 0.012, 0.028, 3)], [(0.0145, 0), (0.012, 0.007), (-0.012, 0.007), (-0.0145, 0), (-0.0145, -0.006), (0.0145, -0.006)], closed=True, up=(0, 0, 1), smooth=40)
    f.rough(top, 0.0012, 2.2, 4)
    # Pedestals: left with three drawers, right with a door left open.
    pw, pd, z0, z1 = 0.40, 0.62, 0.09, h - 0.034
    for s in (-1, 1):
        cx = s * (w / 2 - 0.035 - pw / 2)
        for q in (-1, 1):
            side = p.box("ceramic.sea", (0.016, pd, z1 - z0), (cx + q * (pw / 2 - 0.008), 0, (z0 + z1) / 2), b=0.003, segments=1, cell=0.22)
            if q == s:
                P.dent(side, (cx + q * pw / 2, rnd(-0.1, 0.1), rnd(0.25, 0.45)), 0.2, (-q * 0.010, 0, 0))
        p.box(paint, (pw - 0.03, 0.006, z1 - z0), (cx, pd / 2 - 0.004, (z0 + z1) / 2), b=0, cell=0.3)
        p.box(paint, (pw - 0.03, pd - 0.01, 0.010), (cx, 0, z0 + 0.005), b=0, long=0)
        for y in (-1, 1):
            p.tube("steel", [(cx, y * (pd / 2 - 0.05), 0.012), (cx, y * (pd / 2 - 0.05), z0)], 0.016, 8)
        p.sweep("steel", [(cx - s * 0.0, -pd / 2 + 0.01, 0.010), (cx, pd / 2 - 0.01, 0.010)], P.rrect(0.020, 0.036, 0.006, 1), up=(0, 0, 1))
    # Modesty panel at the back, dented by a boot.
    panel = p.box("ceramic.sea", (w - 2 * pw - 0.05, 0.010, 0.44), (0, pd / 2 - 0.03, 0.505), b=0.003, segments=1, cell=0.18, long=0)
    P.dent(panel, (-0.08, 0.3, 0.48), 0.2, (0, -0.030, 0))
    cx = -(w / 2 - 0.035 - pw / 2)
    face = (z1 - z0 - 0.012) / 3
    for i, out in enumerate((0.0, 0.20, 0.0)):
        z = z1 - 0.004 - face * (i + 0.5)
        with p.move((cx, -pd / 2 - 0.006 - out, z), ((4.5, 0, 2.5) if out else (0, 0, 0))):
            front = drawer_front(p, pw - 0.022, face - 0.006, paint, tag=False)
            if out:
                P.dent(front, (0.12, 0, 0.03), 0.12, (0, 0.010, 0))
                dw = pw - 0.022
                for s in (-1, 1):
                    p.box(paint, (0.003, 0.46, face * 0.66), (s * (dw / 2 - 0.018), 0.25, -0.012), b=0, long=1)
                p.box(paint, (dw - 0.04, 0.46, 0.003), (0, 0.25, -face * 0.36), b=0, long=1)
                S.pile(p, (0.0, 0.18, -face * 0.35), 0.075, (0.235, 0.30), 4, 8)
                S.page(p, (0.04, 0.11, -face * 0.35 + 0.078), 24, lines=16, curl=0.05)
    cx = -cx
    p.box("painted.dark", (pw - 0.034, 0.004, z1 - z0 - 0.01), (cx, 0.10, (z0 + z1) / 2), b=0)
    p.box(paint, (pw - 0.034, 0.36, 0.008), (cx, -0.10, 0.40), b=0, long=0)
    with p.move((cx - pw / 2 + 0.018, -pd / 2 + 0.25, 0.404), (0, 0, 0)):
        upright(p, 0.0, 0.16, 0, tall=(0.22, 0.27), front=-0.20, deep=(0.22, 0.23))
        upright(p, 0.165, 0.27, 0, lean=-14, tall=(0.22, 0.26), front=-0.20, deep=(0.22, 0.23))
    S.carton(p, (cx, -0.12, z0 + 0.010), (0.30, 0.30, 0.20), 6, crush=0.012, seed=4, wet=0.1)
    with p.move((cx + pw / 2 - 0.004, -pd / 2 - 0.002, (z0 + z1) / 2), (0, 0, 74)):
        leaf = p.box("ceramic.sea", (pw - 0.026, 0.018, z1 - z0 - 0.02), (-(pw - 0.026) / 2, 0, 0), b=0.003, segments=1, cell=0.20)
        P.dent(leaf, (-0.25, 0, -0.1), 0.18, (0, 0.012, 0))
        p.tube("steel", [(-0.325, -0.008, 0.12), (-0.325, -0.030, 0.115), (-0.325, -0.030, 0.045), (-0.325, -0.008, 0.04)], 0.005, 6, bend=0.012, steps=2)
    # On the top. The right half stays low: a monitor may stand there.
    telephone(p, (-0.50, 0.17, h), 24)
    handset(p, (-0.385, -0.005, h + 0.0245), (90, 0, 57))
    p.tube("plastic.black", coil((-0.60, 0.20, h + 0.012), (-0.52, 0.035, h + 0.012), 9, 0.0075, per=5), 0.0016, 3)
    p.tube("plastic.black", coil((-0.52, 0.035, h + 0.012), (-0.435, -0.075, h + 0.012), 9, 0.0075, per=5), 0.0016, 3)
    desk_lamp(p, (-0.18, 0.22, h), -160)
    p.box("leather.green", (0.52, 0.36, 0.006), (-0.05, -0.13, h + 0.003), (0, 0, 4), b=0.002, segments=1, long=0)
    B.book(p, (-0.02, -0.14, h + 0.006), 7, (0.21, 0.29, 0.024), "leather.black")
    for at, turn, n in (((-0.27, -0.21, h), 21, 17), ((-0.36, -0.20, h + 0.002), -14, 18), ((0.30, -0.18, h), -31, 18), ((0.33, 0.06, h), 8, 17), ((0.27, 0.13, h + 0.0015), -19, 16), ((0.53, -0.05, h), 38, 18)):
        S.page(p, at, turn, lines=n, curl=0.012)
    S.pile(p, (0.555, 0.19, h), 0.05, (0.23, 0.30), 10, 9)
    S.page(p, (-0.02, -0.17, h + 0.031), -6, lines=18, curl=0.02)
    p.tube("wood", [(0.09, -0.27, h + 0.0045), (0.22, -0.215, h + 0.0045)], 0.0038, 6)
    p.turn("glass", [(0, 0.004), (0.052, 0.002), (0.058, 0.010), (0.062, 0.026), (0.058, 0.026), (0.050, 0.010), (0, 0.008)], 14, (-0.60, -0.10, h), smooth=40)
    for k in range(5):
        a = rnd(0, 6.28)
        p.tube("paper", [(-0.60 + math.cos(a) * 0.012, -0.10 + math.sin(a) * 0.012, h + 0.013), (-0.60 + math.cos(a) * 0.040, -0.10 + math.sin(a) * 0.040, h + 0.016)], 0.0038, 5)
    with p.move((-0.62, -0.25, h + 0.041), (90, 0, 40)):
        p.turn("ceramic.white", [(0, -0.03), (0.034, -0.03), (0.040, -0.022), (0.041, 0.045), (0.038, 0.045), (0.036, -0.020), (0, -0.024)], 14, smooth=50)
        p.tube("ceramic.white", [(0.038, 0, 0.034), (0.062, 0, 0.028), (0.062, 0, -0.004), (0.038, 0, -0.012)], 0.0045, 5, bend=0.014, steps=2)
    # Cord of the telephone, down behind the desk.
    p.tube("rubber", P.spline([(-0.46, 0.255, h + 0.012), (-0.44, 0.31, h + 0.004), (-0.40, 0.352, h - 0.01), (-0.38, 0.356, 0.55), (-0.36, 0.352, 0.30), (-0.30, 0.356, 0.006)], 4), 0.0032, 5)
    return p.done(0.45)


# -------------------------------------------------------------------- monitor
def glass_pane(p, mouth, frame, surface, thick=0.007):
    """What is left of a tube around a hole: thick shards from the `mouth`
    outline to the `frame` outline, both seen from the front."""
    spokes = []
    for q in mouth:
        d = (q - sum(mouth, Vector((0, 0))) / len(mouth)).normalized()
        best = max(frame, key=lambda c: (c - q).normalized().dot(d))
        spokes.append(best)
    bm = P.bmesh.new()
    n = len(mouth)
    front = [bm.verts.new(surface(*q)) for q in mouth]
    middle = [bm.verts.new(surface(*q.lerp(c, 0.45))) for q, c in zip(mouth, spokes)]
    back = [bm.verts.new(surface(*q) + Vector((0, thick, 0))) for q in mouth]
    edge = [bm.verts.new(surface(*c)) for c in frame]
    for i in range(n):
        k = (i + 1) % n
        bm.faces.new((front[i], front[k], back[k], back[i]))
        bm.faces.new((front[k], front[i], middle[i], middle[k]))
        a, b = frame.index(spokes[i]), frame.index(spokes[k])
        run = [middle[i]]
        j = a
        while True:
            run.append(edge[j])
            if j == b:
                break
            j = (j + 1) % len(frame)
        run.append(middle[k])
        if len(run) > 2:
            bm.faces.new(run[::-1])
    P.bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4])
    return p.add(f.from_bm(bm, "pane", P.M("ceramic.tube"), 25))


def crt():
    """Video terminal: cream housing, dead tube, starred by a blow."""
    p = Prop("crt")
    skin = "plastic.cream"

    def ring(w, h, y, z, r=0.02, n=3):
        return [(x, y, z + q) for x, q in P.rrect(w, h, r, n)]
    # Foot, then the housing tilted back on it.
    p.loft("plastic.grey", [[(x, y, z) for x, y in P.rrect(w, d, 0.02, 2)] for w, d, z in ((0.25, 0.23, 0), (0.25, 0.23, 0.012), (0.17, 0.16, 0.030), (0.15, 0.14, 0.046))], smooth=40)
    with p.move((0, 0, 0.046), (-6, 0, 0)):
        w, h, z = 0.385, 0.315, 0.158
        shell = p.loft(skin, [ring(w - 0.082, h - 0.112, -0.172, z + 0.018, 0.022), ring(w - 0.030, h - 0.060, -0.188, z + 0.018, 0.022), ring(w - 0.008, h - 0.006, -0.190, z, 0.016), ring(w, h, -0.182, z, 0.018), ring(w, h, -0.075, z, 0.018),
                              ring(w - 0.02, h - 0.02, -0.070, z, 0.018), ring(w - 0.05, h - 0.045, 0.06, z, 0.03), ring(w - 0.15, h - 0.12, 0.15, z - 0.005, 0.03), ring(w - 0.17, h - 0.14, 0.186, z - 0.005, 0.03)], start=False, smooth=38)
        f.rough(shell, 0.0012, 6, 2)
        # Tube: a dome of thick glass, crazed around the blow.
        gw, gh = w - 0.080, h - 0.110

        def bulge(x, y):
            k = (x / gw * 2) ** 2 + (y / gh * 2) ** 2
            return Vector((x, -0.172 - 0.020 * (1 - 0.5 * k), z + 0.018 + y))
        # It imploded: a ragged mouth, the coated funnel and the gun behind it.
        hub, off = Vector((0.045, 0.022)), Vector((3.1, 7.7, 0))

        def gone(x, y):
            v = Vector((x, y)) - hub
            a = math.atan2(v.y, v.x)
            return v.length < 0.058 + 0.022 * noise.noise(Vector((math.cos(a) * 1.3, math.sin(a) * 1.3, 0)) + off)
        rim = []
        for k in range(16):
            a = math.tau * (k + rnd(-0.34, 0.34)) / 16
            r = 0.050
            while gone(hub.x + math.cos(a) * r, hub.y + math.sin(a) * r):
                r += 0.002
            rim.append(hub + Vector((math.cos(a), math.sin(a))) * (r + 0.004 - 0.040 * rnd(0, 1) ** 2))
        frame_ = [Vector(q) for q in P.rrect(gw, gh, 0.012, 2)]
        glass_pane(p, rim, frame_, bulge)
        p.loft("plastic.grey", [ring(gw * 0.96, gh * 0.96, -0.170, z + 0.018), ring(gw * 0.72, gh * 0.72, -0.08, z + 0.018), ring(0.07, 0.07, 0.06, z + 0.018, 0.034), ring(0.036, 0.036, 0.075, z + 0.018, 0.017)][::-1], end=False)
        p.turn("steel", [(0, 0), (0.012, 0), (0.012, 0.05), (0.009, 0.056), (0, 0.056)], 9, (0, 0.072, z + 0.018), (90, 0, 0), 40)
        # Knobs, badge, vents.
        for k in range(3):
            p.turn("plastic.black", [(0.011, 0), (0.0095, 0.012), (0, 0.012)], 10, (0.075 + 0.032 * k, -0.190, z - h / 2 + 0.024), (90, 0, 0), 40)
        p.box("steel", (0.055, 0.002, 0.010), (-0.13, -0.190, z - h / 2 + 0.024), b=0)
        p.box("plastic.black", (0.012, 0.008, 0.018), (0.02, -0.190, z - h / 2 + 0.024), b=0.001, segments=1)
        slats = [((-0.12 + 0.02 * k, 0.012, z + h / 2 - 0.016), (0.004, 0, 0), (0, 0.040, 0)) for k in range(13)]
        p.add(P.warp(S.marks("plastic.black", slats), lambda v: v + Vector((0, 0, -0.09 * (v.y + 0.07)))))
        for s in (-1, 1):
            p.add(S.marks("plastic.black", [((s * (w / 2 - 0.0155 - 0.115 * (y + 0.07)), y, z + 0.02), (0, s * 0.004, 0), (0, 0, 0.055)) for y in (-0.045, -0.025, -0.005, 0.015, 0.035)]))
        # Two labels stuck by whoever used it, and the lead.
        S.label(p, (-0.155, -0.1905, z + 0.10), 0.040, 0.024, lines=2)
        p.tube("rubber", P.spline([(0.04, 0.18, z - 0.06), (0.05, 0.215, z - 0.10), (0.08, 0.215, 0.02), (0.13, 0.20, -0.0200), (0.19, 0.17, -0.0230)], 4), 0.0045, 6)
    return p.done(0.35)


PROPS = {"shelf": shelf, "shelf-b": shelf_b, "shelf-c": shelf_c, "filing-b": filing_b, "filing": filing, "desk": desk, "crt": crt}
