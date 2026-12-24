# Oak of the church: benches, prie-dieu, refectory table, the burnt library
# shelves and the confessional.
import math, random
import bmesh
import numpy as np
from mathutils import Vector
import clay
import forge as f
from joinery import beam, snapped
from relief import drape, folds, spread, volume
from stone import Arch, M, chip, done, foils, gather, loft, noise_at, stain, tint_faces, tracery, uv_box, uv_grain

NEEDS = ("joinery", "relief")
TAU = math.pi * 2


# ------------------------------------------------------------------- pieces
def moved(parts, at=(0, 0, 0), rot=(0, 0, 0)):
    for o in parts:
        f.place(o, at, rot)
    return parts


def cheek(material, outline, thick, x, b=0.006):
    """Board standing across the bench. outline: (y, z)."""
    ob = uv_box(f.place(f.prism(material, outline, thick, b=b, segments=1), rot=(0, 0, 90)))
    return tint_faces(f.place(ob, (x, 0, 0)), random.random() * 0.2)


def poppyhead(material, triangles=230, lost=False):
    """Carved finial of a bench end, a tired fleur-de-lis; u across, z up."""
    g = clay.Grid((-0.105, -0.04, -0.02), (0.105, 0.04, 0.175), 0.0043)
    p = g.p
    s = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], axis=-1)
    d = clay.blob(p, (0, 0, 0.002), (0.046, 0.031, 0.017))
    d = clay.smin(d, clay.limb(p, (0, 0, 0), (0, 0, 0.045), 0.021, 0.017), 0.012)
    bud = clay.blob(p, (0, 0, 0.1), (0.031, 0.022, 0.062)) + 0.004 * np.cos(p[..., 0] * 330) * np.clip(p[..., 2] * 12, 0, 1)
    d = clay.smin(d, bud, 0.006)
    leaf = clay.limb(s, (0.008, 0, 0.034), (0.052, 0, 0.09), 0.013, 0.018)
    leaf = clay.smin(leaf, clay.limb(s, (0.052, 0, 0.09), (0.079, 0, 0.066), 0.018, 0.014), 0.01)
    leaf = clay.smax(leaf, -clay.limb(s, (0.056, -0.04, 0.064), (0.056, 0.04, 0.064), 0.0085), 0.004)
    leaf = leaf + 0.0022 * np.cos((s[..., 0] * 0.7 - p[..., 2]) * 420)
    d = clay.smin(d, leaf, 0.005) + 0.0022 * clay.fbm(p * 32, 2, random.random() * 9)
    if lost:
        d = clay.smax(d, p[..., 2] - 0.05 - 0.3 * p[..., 0] + 0.02 * clay.fbm(p * 26, 2, 4), 0.003)
    return uv_box(clay.reduce(g.mesh(d, material), triangles, angle=50))


END = [(-0.34, 0.0), (0.395, 0.0), (0.395, 0.055), (0.32, 0.075), (0.25, 0.125), (0.228, 0.24), (0.222, 0.6), (0.232, 0.74), (0.196, 0.793), (0.104, 0.793),
       (0.05, 0.758), (-0.02, 0.7), (-0.1, 0.662), (-0.19, 0.65), (-0.262, 0.662), (-0.305, 0.645), (-0.312, 0.6), (-0.285, 0.565), (-0.262, 0.5), (-0.258, 0.24),
       (-0.275, 0.125), (-0.335, 0.055)]


def bench_end(O, side, lost=False):
    """Carved end of a pew at x = 0, its outer face toward side * X."""
    parts = [cheek(O, END, 0.055, 0)]
    # Blind tracery, drawn at the size of a window and shrunk.
    plate, _ = tracery(O, Arch(0.85, 1.25, 2.0), 0.62, 0, depth=0.09, bar=0.105, chamfer=0.035, seat=0.02)
    bm = bmesh.new()
    bm.from_mesh(plate.data)
    bmesh.ops.delete(bm, geom=[q for q in bm.faces if q.normal.y > 0.3], context="FACES")
    bm.to_mesh(plate.data)
    bm.free()
    uv_box(f.place(f.decimate(plate, 460), (0, 0, 0.012), scale=0.186))
    f.place(plate, (0, -0.0275 - 0.007, 0))
    f.place(plate, rot=(0, 0, 90 * side))
    f.place(plate, (0, -0.018, 0))
    parts.append(plate)
    parts.append(f.place(poppyhead(O, 230, lost), (0, 0.15, 0.795), (0, 0, 90)))
    # Rounded moulding under the finial, pegs of the tenons.
    parts.append(uv_box(f.box(O, (0.068, 0.112, 0.016), (0, 0.15, 0.791), b=0.006, segments=1)))
    for y, z in ((-0.09, 0.432), (0.03, 0.432), (0.145, 0.7)):
        parts.append(uv_box(f.place(f.lathe(O, [(0.009, -0.002), (0.008, 0.004), (0, 0.0055)], 6), (side * 0.0275, y, z), (0, 90 * side, 0))))
    return parts


def seat(O, length, cuts=6):
    ob = beam(O, (length, 0.365, 0.034), b=0.009, cuts=cuts, warp=0.004, segments=2)
    # Two centuries of sitting.
    for v in ob.data.vertices:
        if v.co.z > 0:
            v.co.z -= 0.005 * math.exp(-((v.co.y + 0.03) / 0.12) ** 2) * (0.6 + 0.6 * noise_at(v.co.x * 2.1, 3, 1))
    return ob


def back(O, length, boards=9, lost=(), brackets=(-0.88, 0.0, 0.88)):
    """Back of a pew and its book ledge; z from the seat, y = 0 at the front."""
    parts = []
    parts.append(beam(O, (length, 0.046, 0.075), (0, 0.006, 0.338), b=0.012, cuts=5, warp=0.004, segments=2))
    parts.append(beam(O, (length, 0.03, 0.07), (0, 0.004, 0.045), b=0.004, cuts=1))
    # The boards stop at the rails: a corner hidden in the wood would bake
    # black and darken the whole board.
    w = length / boards
    for i in range(boards):
        if i in lost:
            continue
        x = -length / 2 + w * (i + 0.5)
        o = beam(O, (w - 0.005, 0.014, 0.224), (x, 0.002 + random.uniform(-0.002, 0.002), 0.191), (0, random.uniform(-0.3, 0.3), 0), b=0.003, tone=0.32)
        parts.append(o)
    ledge = beam(O, (length - 0.02, 0.17, 0.02), (0, 0.112, 0.3), (-13, 0, 0), b=0.004, cuts=4, warp=0.004)
    lip = beam(O, (length - 0.02, 0.016, 0.036), (0, 0.196, 0.286), (-13, 0, 0), b=0.004, cuts=1)
    parts += [ledge, lip]
    for x in brackets:
        parts.append(cheek(O, [(0.012, 0.31), (0.174, 0.27), (0.155, 0.243), (0.09, 0.215), (0.05, 0.165), (0.03, 0.09), (0.012, 0.085)], 0.028, x, b=0.003))
    return parts


def kneeling(O, length, supports=(-0.95, 0.0, 0.95)):
    parts = [beam(O, (length, 0.165, 0.03), (0, 0.3, 0.152), (-6, 0, 0), b=0.007, cuts=4, warp=0.004, segments=2)]
    for x in supports:
        parts.append(beam(O, (0.045, 0.13, 0.14), (x, 0.3, 0.068), b=0.004))
    return parts


def pew(O, lost=(), finial=(False, False), brackets=(-0.88, 0.0, 0.88)):
    """Whole bench, the sitter looking toward -Y; the ledge and the kneeling
    board behind it serve the next row."""
    parts = []
    for i, side in enumerate((-1, 1)):
        parts += moved(bench_end(O, side, finial[i]), (side * 1.2725, 0, 0))
    parts.append(f.place(seat(O, 2.5), (0, -0.08, 0.432)))
    parts.append(beam(O, (2.5, 0.02, 0.1), (0, -0.235, 0.37), b=0.004, cuts=2))
    parts.append(cheek(O, [(-0.22, 0), (0.08, 0), (0.06, 0.09), (0.05, 0.415), (-0.19, 0.415), (-0.2, 0.09)], 0.034, 0.02, b=0.004))
    parts += moved(back(O, 2.5, lost=lost, brackets=brackets), (0, 0.112, 0.435), (-7, 0, 0))
    return parts + kneeling(O, 2.5)


def rot_at_foot(c):
    """Damp climbing from the floor into the wood."""
    return max(0.0, min(1.0, 1.15 - c.z / 0.16 + 0.8 * noise_at(c.x * 5, c.y * 5, c.z * 5))) * 0.8


def pew_a():
    ob = gather(pew(M("oldwood.oak"), brackets=(-0.88, 0.05, 0.88)))
    stain(ob, rot_at_foot)
    return done(ob, "pew-a", ao=0.35, least=0.12)


def pew_b():
    """The seat gave way in the middle and pulled both ends inward."""
    O = M("oldwood.oak")
    parts = []

    def half(side, length, drop, lean, keep):
        turn = -side * drop
        group = [f.place(snapped(seat(O, length, 3), -side, 0.12), (0, -0.08, 0))]
        apron = snapped(beam(O, (length - 0.08, 0.02, 0.1), b=0.004), -side, 0.08)
        group.append(f.place(apron, (side * 0.04, -0.235, -0.062)))
        rail = []
        if keep:
            rail = back(O, length, 5, lost=() if side < 0 else (0, 1), brackets=(side * 0.25,))
            for k in (0, 1):
                snapped(rail[k], -side, 0.1)
        else:
            rail = [snapped(beam(O, (length * 0.55, 0.046, 0.075), b=0.012, cuts=2, segments=2), -side, 0.13)]
            f.place(rail[0], (side * length * 0.225, 0.006, 0.338))
            rail.append(beam(O, (0.27, 0.014, 0.224), (side * (length / 2 - 0.15), 0.002, 0.191), b=0.003))
            rail.append(snapped(beam(O, (length * 0.8, 0.03, 0.07), b=0.004), -side, 0.06))
            f.place(rail[-1], (side * length * 0.1, 0.004, 0.045))
        group += moved(rail, (0, 0.112, 0.003), (-7, 0, 0))
        moved(group, (-side * length / 2, 0, 0))
        moved(group, (0, 0, 0), (0, turn, 0))
        hinge = side * (1.26 - 0.43 * math.sin(math.radians(lean)))
        moved(group, (hinge, 0, 0.43))
        end = moved(bench_end(O, side, side > 0), (0, 0, 0), (0, -side * lean, 0))
        low = min(v.co.z for o in end for v in o.data.vertices)
        return group + moved(end, (side * 1.2725, 0, -low))
    parts += half(-1, 1.27, 13.2, 7.5, True)
    parts += half(1, 1.2, 13.6, 5.0, False)
    # What came off lies behind it.
    for l, w, at, rot in ((0.95, 0.165, (0.5, 0.37, 0.017), (0, 0, 4)), (0.5, 0.22, (0.78, 0.33, 0.049), (3, 3.5, 58)), (0.24, 0.27, (0.22, -0.36, 0.012), (0, 0, -21)),
                          (0.25, 0.27, (-0.2, 0.42, 0.012), (0, 0, 12))):
        board = snapped(beam(O, (l, w, 0.03 if w < 0.2 else 0.015), b=0.004, cuts=2, warp=0.006), random.choice((-1, 1)), 0.07)
        parts.append(f.place(board, at, rot))
    ob = gather(parts)
    stain(ob, rot_at_foot)
    return done(ob, "pew-b", ao=0.35, least=0.15)


def settle(ob, turn=0.0):
    """Lay a piece on the floor, footprint centred on the origin."""
    if turn:
        f.place(ob, rot=(0, 0, turn))
    c = clay.coords(ob)
    lo, hi = c.min(axis=0), c.max(axis=0)
    return f.place(ob, (-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -float(lo[2])))


def pew_c():
    """Thrown on its back; the feet show."""
    O = M("oldwood.oak")
    parts = pew(O, lost=(2, 6), finial=(False, True), brackets=(-0.88, 0.88))
    whole = settle(f.place(gather(parts), rot=(-90, 0, 0)))
    low = snapped(beam(O, (0.25, 0.27, 0.015), b=0.003), -1, 0.06)
    ob = gather([whole, f.place(low, (-0.5, -0.42, 0.012), (0, 0, 33))])
    stain(ob, rot_at_foot)
    return done(ob, "pew-c", ao=0.35, least=0.12)


# ------------------------------------------------------- prie-dieu and table
def kneeler():
    """Prie-dieu; the one who prays looks toward -Y."""
    O = M("oldwood.oak")
    parts = []
    side = [(-0.25, 0), (0.27, 0), (0.27, 0.05), (0.24, 0.13), (0.02, 0.17), (-0.02, 0.24), (-0.04, 0.5), (-0.02, 0.68), (0.06, 0.8), (0.05, 0.845),
            (-0.22, 0.905), (-0.245, 0.88), (-0.235, 0.78), (-0.2, 0.62), (-0.2, 0.2), (-0.245, 0.06)]
    for s in (-1, 1):
        parts.append(cheek(O, side, 0.03, s * 0.265, b=0.005))
    # Desk, shelf below it, boarded front with a cross cut through.
    parts.append(beam(O, (0.62, 0.32, 0.024), (0, -0.095, 0.894), (-12, 0, 0), b=0.006, cuts=2, segments=2, warp=0.004))
    parts.append(beam(O, (0.6, 0.02, 0.035), (0, 0.062, 0.87), (-12, 0, 0), b=0.005))
    parts.append(beam(O, (0.5, 0.15, 0.018), (0, -0.115, 0.68), b=0.003))
    cross = [(-0.014, 0.42), (0.014, 0.42), (0.014, 0.52), (0.065, 0.52), (0.065, 0.548), (0.014, 0.548), (0.014, 0.6), (-0.014, 0.6), (-0.014, 0.548), (-0.065, 0.548), (-0.065, 0.52), (-0.014, 0.52)]
    parts.append(uv_box(f.prism(O, [(-0.25, 0.2), (0.25, 0.2), (0.25, 0.86), (-0.25, 0.86)], 0.016, (0, -0.185, 0), b=0.003, segments=1, holes=[cross])))
    parts.append(beam(O, (0.52, 0.27, 0.03), (0, 0.13, 0.155), b=0.006, cuts=1))
    # Cushion of worn velvet, burst along the seam.
    g = clay.Grid((-0.27, -0.01, 0.155), (0.27, 0.28, 0.255), 0.0065)
    p = g.p
    d = clay.slabbox(p, (0, 0.135, 0.196), (0.245, 0.122, 0.03), 0.026)
    d = d + 0.012 * np.exp(-((p[..., 0] - 0.1) ** 2 + (p[..., 1] - 0.13) ** 2) / 0.006) * (p[..., 2] > 0.19) + 0.012 * np.exp(-((p[..., 0] + 0.1) ** 2 + (p[..., 1] - 0.13) ** 2) / 0.006) * (p[..., 2] > 0.19)
    d = d - 0.004 * clay.fbm(p * np.array((16, 34, 20), dtype=np.float32), 2, 3)
    parts.append(uv_box(clay.reduce(g.mesh(d, M("linen.velvet")), 300, angle=70)))
    # The prayer book, left lying on the slope.
    book = moved(moved(volume(0.17, 0.115, 0.035, "leather", whole=True), (-0.085, -0.0575, 0), (0, 90, 0)), rot=(0, 0, 194))
    parts += moved(book, (0.1, -0.09, 0.922), (-12, 0, 0))
    ob = gather(parts)
    stain(ob, lambda c: rot_at_foot(c) if c.z < 0.16 else 0)
    return done(ob, "kneeler", ao=0.25, least=0.12)


def table_long():
    """Refectory table: three thick boards on carved trestles."""
    random.seed("table")
    O = M("oldwood.oak")
    parts = []
    y = -0.4
    for w in (0.27, 0.285, 0.241):
        o = beam(O, (2.6 + random.uniform(-0.03, 0.03), w - 0.004, 0.056), b=0.008, cuts=9, segments=2, warp=0.004, tone=0.3)
        for v in o.data.vertices:
            if v.co.z > 0:
                # Hollows left by the plates and the knives.
                v.co.z -= 0.006 * max(0, noise_at(v.co.x * 2.4, (v.co.y + y) * 6, 7))
            elif abs(v.co.y) > w * 0.4:
                v.co.y *= 1 - 0.03 * abs(noise_at(v.co.x * 5, y * 9, 3))
        parts.append(f.place(chip(o, 0.06, 0.012), (random.uniform(-0.01, 0.01), y + w / 2, 0.772)))
        y += w
    foot = [(-0.38, 0), (-0.16, 0), (-0.12, 0.025), (0.12, 0.025), (0.16, 0), (0.38, 0), (0.385, 0.05), (0.33, 0.085), (0.2, 0.1), (0.12, 0.14), (0.085, 0.24), (0.11, 0.34),
            (0.115, 0.42), (0.085, 0.5), (0.11, 0.58), (0.2, 0.645), (0.34, 0.68), (0.34, 0.742), (-0.34, 0.742), (-0.34, 0.68), (-0.2, 0.645), (-0.11, 0.58), (-0.085, 0.5), (-0.115, 0.42),
            (-0.11, 0.34), (-0.085, 0.24), (-0.12, 0.14), (-0.2, 0.1), (-0.33, 0.085), (-0.385, 0.05)]
    for s in (-1, 1):
        hole = foils(0, 0.41, 0.06, 4, math.pi / 4, n=4)
        end = f.prism(O, foot, 0.09, b=0.011, segments=1, holes=[hole])
        parts.append(tint_faces(f.place(uv_box(f.place(end, rot=(0, 0, 90))), (s * 0.95, 0, 0)), random.random() * 0.2))
        # Key wedged through the stretcher.
        parts.append(beam(O, (0.022, 0.07, 0.17), (s * 1.035, 0, 0.255), (0, s * 4, 0), b=0.004))
    parts.append(beam(O, (2.3, 0.045, 0.12), (0, 0, 0.245), b=0.008, cuts=3, warp=0.006, segments=2))
    for s in (-1, 1):
        parts.append(beam(O, (0.07, 0.7, 0.05), (s * 0.42, 0, 0.722), b=0.006))
    ob = gather(parts)
    stain(ob, lambda c: max(rot_at_foot(c), 0.9 * max(0, noise_at(c.x * 1.6 + 5, c.y * 2.6, 2) * 2.4 - 0.25) if c.z > 0.7 else 0))
    return done(ob, "table-long", ao=0.35, least=0.1)


# ------------------------------------------------------------ burnt library
def char(ob, fn):
    """Fire: darkens the finished vertex colours smoothly. fn(p) -> 0..1."""
    me = ob.data
    layer = me.color_attributes["Col"]
    burnt = [max(0.0, min(1.0, fn(v.co))) for v in me.vertices]
    for li, loop in enumerate(me.loops):
        k = burnt[loop.vertex_index]
        if k:
            r, g, b, a = layer.data[li].color
            layer.data[li].color = (r * (1 - 0.88 * k), g * (1 - k), max(b, 0.55 * k), a)
    return ob


def row(x0, x1, z, room, y=-0.17, fill=0.9, burnt=0.0):
    """Books on a shelf, some leaning into the gaps, some lying flat."""
    parts, x = [], x0
    while x < x1 - 0.03:
        if random.random() > fill:
            x += random.uniform(0.04, 0.16)
            continue
        run = random.randint(4, 9)
        tall = random.uniform(0.6, 0.92) * room
        lean = random.uniform(8, 24) if random.random() < 0.35 else 0
        for k in range(run):
            t = random.uniform(0.022, 0.06)
            h = min(room - 0.012, tall * random.uniform(0.86, 1.06))
            d = min(0.27, h * random.uniform(0.62, 0.78))
            last = lean and k == run - 1
            wide = t if not last else t + h * math.sin(math.radians(lean))
            if x + wide > x1:
                return parts
            fire = burnt * random.uniform(0.3, 1.2)
            cover = "oldwood.char" if random.random() < fire * 1.4 else None
            book = moved(volume(h, d, t, cover, whole=bool(last), burnt=min(0.75, max(0, fire - 0.25))), (0, random.uniform(0, 0.025), 0))
            if last:
                # Leaning on its neighbour: pivots on its lower far corner.
                moved(book, (-t / 2, 0, 0))
                moved(book, rot=(0, -lean, 0))
                parts += moved(book, (x + t * math.cos(math.radians(lean)) + h * math.sin(math.radians(lean)), y, z + 0.001))
            else:
                parts += moved(book, (x + t / 2, y, z + 0.001))
            x += wide + random.uniform(0.0005, 0.002)
        if random.random() < 0.5:
            x += random.uniform(0.03, 0.12)
    return parts


def bookcase():
    """Library shelves the fire went through from the upper right corner."""
    random.seed("bookcase")
    O = M("oldwood.oak")
    w, parts = 1.6, []
    half = w / 2 - 0.03
    side = [(-0.21, 0), (0.21, 0), (0.21, 2.36), (0.1, 2.44), (0.02, 2.58), (-0.06, 2.44), (-0.21, 2.36)]
    for s in (-1, 1):
        parts.append(cheek(O, side, 0.05, s * (half + 0.004), b=0.007))
        plate = f.prism(O, [(-0.15, 0.2), (0.15, 0.2), (0.15, 2.2), (-0.15, 2.2)], 0.014, b=0.004, segments=1,
                        holes=[Arch(0.11, 0.16, 0.98).outline(0, 0.26, 4), Arch(0.11, 0.16, 1.93).outline(0, 1.24, 4)])
        parts.append(f.place(uv_box(f.place(plate, rot=(0, 0, 90))), (s * (half + 0.036), 0, 0)))
    # Back boards, one gone, two burnt through.
    n = 7
    for i in range(n):
        if i == 2:
            continue
        x = -half + 2 * half * (i + 0.5) / n
        top = 2.3 - (0.75 * random.uniform(0.6, 1.2) if i > 4 else 0)
        o = beam(O, (2 * half / n - 0.004, 0.014, top - 0.1), (x, 0.195, 0.1 + (top - 0.1) / 2), (0, random.uniform(-0.25, 0.25), 0), b=0.003, cuts=3, tone=0.4)
        if i > 4:
            snapped(o, 1, 0.12, axis=2)
        parts.append(o)
    heights = [0.1, 0.52, 0.93, 1.33, 1.7, 2.05]
    shelves = []
    for i, z in enumerate(heights):
        if i == 4:
            # Burnt off its cleat on the right, fell on the books below.
            o = snapped(beam(O, (1.2, 0.37, 0.028), b=0.005, cuts=4, warp=0.008), 1, 0.1)
            parts.append(f.place(o, (-half + 0.59, 0, z - 0.135), (0, 13.0, 0)))
            continue
        parts.append(beam(O, (2 * half - 0.004, 0.375, 0.028), (0, 0, z - 0.014), b=0.005, cuts=4, sag=0.012 if i else 0, warp=0.003))
        shelves.append(z)
    # Plinth and cornice.
    parts.append(beam(O, (w + 0.02, 0.03, 0.1), (0, -0.2, 0.05), b=0.008, cuts=2))
    crown = [(-0.205, 2.18), (-0.225, 2.19), (-0.235, 2.23), (-0.262, 2.265), (-0.272, 2.3), (-0.272, 2.33), (-0.2, 2.345)]
    left, right = -w / 2 - 0.03, 0.42
    # The fire ate the end of the cornice.
    end = lambda x, bite: [Vector((x - bite * random.random(), y, z)) for y, z in crown]
    parts.append(uv_grain(loft(O, [end(left, 0), end(-0.4, 0), end(0.0, 0), end(right - 0.16, 0.02), end(right, 0.17)], closed=False, cap=(True, True), smooth=30, flip=True), 0))
    parts.append(f.place(snapped(beam(O, (right - left, 0.45, 0.022), b=0.004, cuts=2), 1, 0.1), ((left + right) / 2, -0.03, 2.345)))
    for i, z in enumerate(shelves):
        top = [0.4, 0.38, 0.3, 0.33, 0.24][i]
        fire = max(0.0, (z - 1.1) / 1.2)
        parts += row(-half + 0.03, half - 0.03 if i < 3 else 0.15, z + (0 if not i else -0.004), top, fill=(0.97, 0.95, 0.9, 0.75, 0.8)[i], burnt=fire)
    # What slid down with the shelf, and what lies on the floor.
    slope = math.tan(math.radians(13.0))
    for k in range(5):
        x = -0.52 + 0.17 * k
        book = moved(volume(random.uniform(0.2, 0.26), 0.17, random.uniform(0.03, 0.05), whole=True, burnt=0.2), rot=(0, 90, random.uniform(-25, 25)))
        parts += moved(moved(book, rot=(0, 13.0, 0)), (x, -0.1, 1.7 - 0.09 - (x + half - 0.03) * slope + 0.045))
    for x, y, t, turn, open_ in ((0.32, -0.42, 0.045, 28, 0), (-0.34, -0.47, 0.035, -40, 1), (0.05, -0.37, 0.03, 75, 0), (0.55, -0.33, 0.05, 8, 0)):
        if open_:
            parts += moved(spread(0.15, 0.21, 0.022, "paper", "leather"), (x, y, 0.005), (0, 0, turn))
        else:
            book = moved(volume(0.24, 0.17, t, whole=True, burnt=0.12), rot=(0, 90, 0))
            parts += moved(book, (x, y, t / 2 + 0.001), (0, 0, turn))
    for o in parts:
        if o.data.materials[0].name.startswith("oldwood"):
            stain(o, rot_at_foot)
    ob = done(gather(parts), "bookcase", ao=0.3, least=0.06)
    fire = lambda p: 1.25 * (p.z - 1.0) / 1.0 + 0.55 * p.x + 0.7 * noise_at(p.x * 3, p.y * 3, p.z * 2.2)
    return char(ob, fire)


# ------------------------------------------------------------- confessional
def confessional():
    """Three bays: the priest behind a half door, a penitent on either side.
    Its back stands against the wall."""
    random.seed("confessional")
    V, O, I = M("varnish.dark"), M("oldwood.oak"), M("iron")
    front, rear, parts = -0.47, 0.53, []
    bays = [(-0.8, Arch(0.31, 0.44, 1.42)), (0.0, Arch(0.35, 0.44, 1.42)), (0.8, Arch(0.31, 0.44, 1.42))]
    shift = lambda o, x: [(q + x, z) for q, z in o]
    # Carved front, one board with its three openings.
    holes = [shift(a.outline(0, 0.17, 7), x) for x, a in bays]
    for x in (-0.4, 0.4):
        holes.append(foils(x, 1.82, 0.075, 4, math.pi / 4, n=4))
    parts.append(tint_faces(uv_box(f.prism(V, [(-1.17, 0.1), (1.17, 0.1), (1.17, 2.12), (-1.17, 2.12)], 0.05, (0, front, 0), b=0.01, segments=1, holes=holes)), 0.05))
    for x, a in bays:
        line = [(x + q, front - 0.027, z) for q, z in a.outline(0.035, 0.12, 7)]
        parts.append(uv_box(f.tube(V, line, 0.0155, 6)))
    # Posts with their little buttresses and pinnacles.
    for x in (-1.15, -0.4, 0.4, 1.15):
        for z0, z1, s in ((0.1, 0.62, 0.1), (0.62, 1.32, 0.082), (1.32, 2.1, 0.066)):
            parts.append(beam(V, (s, s * 0.8, z1 - z0), (x, front - 0.03, (z0 + z1) / 2), b=0.007))
        spike = [[Vector((x + sx * r, front - 0.03 + sy * r, z)) for sx, sy in ((1, -1), (1, 1), (-1, 1), (-1, -1))] for z, r in ((2.262, 0.036), (2.38, 0.036), (2.385, 0.045), (2.4, 0.04), (2.53, 0.004))]
        if x != 0.4:
            parts.append(uv_box(loft(V, spike, cap=(True, True), smooth=30)))
    parts.append(beam(V, (2.42, 1.1, 0.12), (0, 0, 0.06), b=0.012, cuts=5))
    # Sides: board and carved frame.
    for s in (-1, 1):
        parts.append(beam(V, (0.03, rear - front, 2.0), (s * 1.145, (front + rear) / 2, 1.12), b=0.003, cuts=3))
        frame = f.prism(V, [(-0.46, 0.12), (0.5, 0.12), (0.5, 2.1), (-0.46, 2.1)], 0.024, b=0.007, segments=1,
                        holes=[shift(Arch(0.17, 0.2, z1).outline(0, z0, 4), c) for c in (-0.2, 0.24) for z0, z1 in ((0.24, 0.72), (1.12, 1.72))])
        parts.append(uv_box(f.place(f.place(frame, rot=(0, 0, 90)), (s * 1.17, 0, 0))))
    # Crown moulding on three sides, gable with its cross.
    crown = [(0.0, 2.08), (0.012, 2.1), (0.02, 2.15), (0.055, 2.2), (0.07, 2.215), (0.07, 2.255), (0.0, 2.275)]
    parts.append(uv_grain(loft(V, [[Vector((x, front - 0.04 - d, z)) for d, z in crown] for x in (-1.24, -0.4, 0.4, 1.24)], closed=False, cap=(True, True), smooth=30, flip=True), 0))
    for s in (-1, 1):
        run = [[Vector((s * (1.17 + d), y, z)) for d, z in crown] for y in (front - 0.05, rear)]
        parts.append(uv_grain(loft(V, run, closed=False, cap=(True, True), smooth=30, flip=s > 0), 1))
    parts.append(beam(V, (2.36, 1.02, 0.03), (0, 0.03, 2.25), b=0.003, cuts=2))
    gable = [(-0.5, 2.24), (0.5, 2.24), (0.42, 2.3), (0.05, 2.56), (-0.05, 2.56), (-0.42, 2.3)]
    parts.append(uv_box(f.prism(V, gable, 0.05, (0, front - 0.03, 0), b=0.009, segments=1, holes=[foils(0, 2.38, 0.09, 3, math.pi / 2, n=5)])))
    # Boards of the back, one pushed out; partitions with their grilles.
    for i in range(8):
        parts.append(beam(O, (0.283, 0.018, 2.0), (-1.01 + 0.289 * i, rear - 0.01, 1.12), b=0.003, cuts=3, tone=0.4))
    for s in (-1, 1):
        wall = f.prism(O, [(-0.45, 0.12), (0.5, 0.12), (0.5, 2.1), (-0.45, 2.1)], 0.026, b=0.004, segments=1, holes=[[(-0.12, 1.02), (0.22, 1.02), (0.22, 1.42), (-0.12, 1.42)]])
        parts.append(uv_box(f.place(f.place(wall, rot=(0, 0, 90)), (s * 0.4, 0, 0))))
        for k in range(-3, 9):
            for lean in (-1, 1):
                a = Vector((s * 0.4 + lean * 0.004, -0.12 + 0.068 * k, 1.02 if lean > 0 else 1.42))
                b = a + Vector((0, 0.4, 0.4 * lean))
                t0, t1 = max(0.0, (-0.12 - a.y) / 0.4), min(1.0, (0.22 - a.y) / 0.4)
                if t1 - t0 > 0.08 and random.random() < 0.88:
                    parts.append(uv_box(f.tube(O, [a.lerp(b, t0), a.lerp(b, t1)], 0.0065, 4)))
        parts.append(beam(O, (0.6, 0.24, 0.028), (s * 0.78, 0.12, 0.27), b=0.005, cuts=1))
        parts.append(beam(O, (0.58, 0.03, 0.15), (s * 0.78, 0.0, 0.19), b=0.004))
        parts.append(beam(O, (0.14, 0.34, 0.025), (s * 0.481, 0.05, 0.96), b=0.005))
    parts.append(beam(O, (0.76, 0.4, 0.03), (0, 0.31, 0.5), b=0.006, cuts=1))
    parts.append(beam(O, (0.74, 0.02, 0.36), (0, 0.13, 0.31), b=0.004))
    # Half door, ajar.
    leaf = [beam(V, (0.69, 0.022, 0.9), (0.345, 0, 0.45), b=0.004, cuts=1)]
    frame = f.prism(V, [(0, 0), (0.69, 0), (0.69, 0.9), (0, 0.9)], 0.018, (0, -0.018, 0), b=0.006, segments=1,
                    holes=[shift(Arch(0.125, 0.15, 0.6).outline(0, 0.1, 5), x) for x in (0.185, 0.505)])
    leaf += [uv_box(frame), beam(V, (0.72, 0.07, 0.03), (0.345, -0.005, 0.91), b=0.008, segments=2)]
    leaf += [f.place(f.lathe(I, [(0.012, 0), (0.01, 0.012), (0.018, 0.022), (0.018, 0.032), (0, 0.038)], 8), (0.64, -0.027, 0.52), (90, 0, 0))]
    # Someone held on to it.
    for o in leaf:
        f.dense(o, 0.09)
        stain(o, lambda c: max(1.5 * max(0, 1 - math.hypot((c.x - x) / 0.09, (c.z - z) / 0.1)) for x, z in ((0.5, 0.8), (0.27, 0.72))) + (
            max(0, 1.1 - abs(c.x - 0.42 - 0.05 * math.sin(c.z * 7)) / 0.2) * max(0, min(1, (0.85 - c.z) / 0.3)) * (0.35 + 1.5 * noise_at(c.x * 26, 1, c.z * 1.6))))
    parts += moved(leaf, (-0.345, front, 0.175), (0, 0, -38))
    # Velvet: what still hangs in the middle, and one side half torn down.
    rail = lambda x0, x1, y, z: uv_box(f.tube(I, [(x0, y, z), (x1, y, z)], 0.008, 6))
    parts += [rail(-0.395, 0.395, front + 0.05, 1.74), rail(-1.13, -0.42, front + 0.05, 1.74)]

    def middle(u, t):
        gather_ = 0.62 + 0.2 * t
        x = 0.37 - 0.72 * gather_ * u
        return (x, front + 0.055 + (0.012 + 0.026 * t) * folds(u, 2.0, 15), 1.735 - (0.98 + 0.16 * noise_at(u * 4, 5, 5)) * t)

    def side(u, t):
        # Held by the last rings on the left; the rest fell across the opening.
        x = -1.11 + 0.62 * u * (1 - 0.35 * t)
        slip = 0.62 * max(0, u - 0.24) ** 1.3
        return (x, front + 0.055 - 0.03 * u * t + (0.012 + 0.03 * t) * folds(u, 6.0, 13), 1.735 - slip - (1.18 - 0.3 * u + 0.12 * noise_at(u * 5, 2, 8)) * t)
    parts += [drape(middle, 14, 26, "linen.velvet", 3.0, 0.24), drape(side, 14, 24, "linen.velvet", 8.0, 0.2)]
    for x in (-1.1, -1.02, -0.95, 0.35, 0.26, 0.15, 0.05, -0.07):
        parts.append(f.place(f.tube(I, [(0, 0.0135 * math.cos(a), 0.0135 * math.sin(a)) for a in (TAU * k / 8 for k in range(8))], 0.002, 3, closed=True), (x, front + 0.05, 1.737)))
    return done(gather(parts), "confessional", ao=0.4, least=0.05)


PROPS = {
    "confessional": confessional,
    "kneeler": kneeler,
    "table-long": table_long,
    "bookcase": bookcase,
    "pew-a": pew_a,
    "pew-b": pew_b,
    "pew-c": pew_c,
}
