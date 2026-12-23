# What the VESPER workshops put into every machine: riveted sheet, cast feet,
# racks behind filthy glass, trays, armoured cable, lamps and meters.
#
# Machines stand on z = 0 and look toward -y. Whatever moves in the game is a
# prop of its own, its pivot at the origin; the places of those pivots are
# repeated in src/content/machines.js.
import bmesh, math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import technical as T
import archive as A
import imaging as I
import stock as S
from parts import rnd

P.PALETTE.update({
    # All of this is seen from two metres under a lamp beside the eye, which
    # looks straight back from any flat front: the tints are dark, the sheets
    # rough. Large enamelled sheets take the rusted set of "metal".
    "metal.blood": ((0.36, 0.022, 0.016), 0.95, 1.2),
    "metal.nerve": ((0.46, 0.245, 0.026), 0.95, 1.2),
    "metal.minium": ((0.44, 0.098, 0.018), 0.95, 1.2),
    "metal.teal": ((0.036, 0.215, 0.215), 0.95, 1.2),
    "metal.olive": ((0.175, 0.185, 0.090), 0.95, 1.2),
    "metal.soot": ((0.16, 0.15, 0.14), 0.95, 1.2),
    "metal.lead": ((0.27, 0.265, 0.25), 0.95, 1.2),
    "painted.blood": ((0.20, 0.014, 0.010), 0.85, 0.6),
    "painted.nerve": ((0.30, 0.165, 0.018), 0.85, 0.6),
    "painted.minium": ((0.30, 0.075, 0.014), 0.85, 0.6),
    "painted.teal": ((0.018, 0.105, 0.108), 0.85, 0.6),
    "painted.olive": ((0.075, 0.080, 0.038), 0.9, 0.6),
    "painted.bone": ((0.24, 0.21, 0.15), 0.8, 0.6),
    "painted.black": ((0.022, 0.021, 0.020), 0.7, 0.6),
    "iron.soot": ((0.105, 0.090, 0.079), 0.95, 0.5),
    "iron.cast": ((0.205, 0.168, 0.140), 0.95, 0.5),
    "brass.old": ((0.27, 0.215, 0.150), 0.85, 0.4),
    "brass.copper": ((0.52, 0.27, 0.165), 0.65, 0.4),
    "steel.dull": ((0.25, 0.25, 0.245), 0.75, 1.0),
    "steel.lead": ((0.17, 0.175, 0.18), 0.85, 1.0),
    # Fluids stand opaque up to the wall of their glass: a second transparent
    # layer in front of them would only be a grey veil.
    "ceramic.clot": ((0.052, 0.0040, 0.0028), 0.30, 0.8),
    "ceramic.film": ((0.105, 0.017, 0.011), 0.5, 0.8),
    "ceramic.bottle": ((0.050, 0.029, 0.014), 0.3, 0.8),
    "ceramic.bakelite": ((0.050, 0.025, 0.017), 0.6, 0.8),
    "ceramic.black": ((0.014, 0.013, 0.013), 0.7, 0.8),
    "paper.old": ((0.21, 0.160, 0.098), 0.95, 0.4),
    "paper.dial": ((0.185, 0.152, 0.100), 0.95, 0.4),
    "rubber.hose": ((0.40, 0.120, 0.080), 0.8, 0.5),
    "rubber.black": ((0.13, 0.13, 0.13), 0.9, 0.5),
    "wax.red": ((0.20, 0.012, 0.011), 0.6, 0.3),
    "leather.belt": ((0.150, 0.078, 0.048), 0.8, 0.5),
    "leather.pad": ((0.065, 0.058, 0.054), 0.85, 0.5),
    "ceramic.shed": ((0.200, 0.150, 0.105), 0.55, 0.8),
    "ceramic.milk": ((0.40, 0.375, 0.32), 0.6, 0.8),
    "limestone.slate": ((0.050, 0.052, 0.058), 0.95, 1.4),
    "limestone.crumb": ((0.36, 0.33, 0.28), 0.95, 1.4),
    "mud.dust": ((0.60, 0.56, 0.50), 0.95, 1.0),
    # Glass nobody washed: the clear one of the game turns white under a lamp.
    "glass.filth": ((0.10, 0.078, 0.050), 0.3, 0.5),
    "wax.skin": ((0.300, 0.225, 0.185), 0.6, 0.3),
    "paper.print": ((0.018, 0.016, 0.014), 0.95, 0.4),
    "paper.alarm": ((0.150, 0.012, 0.008), 0.95, 0.4),
    "plaster.cast": ((0.46, 0.42, 0.35), 0.95, 2.0),
    "burlap.wire": ((0.20, 0.165, 0.115), 0.95, 0.5),
    "oldwood.tie": ((0.17, 0.135, 0.105), 0.95, 1.0),
})


# ---------------------------------------------------------------------- writing
# One hand wrote all of it: strokes in a box 1 high, then the room they take.
STROKES = {
    "A": (((0, 0), (0.28, 1), (0.58, 0)), ((0.12, 0.36), (0.48, 0.40))),
    "B": (((0, 0), (0.02, 1), (0.42, 0.90), (0.40, 0.66), (0.04, 0.54), (0.52, 0.38), (0.46, 0.08), (0, 0)),),
    "C": (((0.54, 0.86), (0.30, 1), (0.05, 0.72), (0.04, 0.26), (0.28, 0), (0.56, 0.14)),),
    "D": (((0, 0), (0.02, 1), (0.40, 0.86), (0.54, 0.46), (0.36, 0.08), (0, 0)),),
    "E": (((0.50, 0.98), (0, 1), (0.02, 0), (0.54, 0.03)), ((0.02, 0.52), (0.42, 0.55))),
    "F": (((0.52, 0.97), (0, 1), (0.02, 0)), ((0.02, 0.52), (0.42, 0.55))),
    "G": (((0.54, 0.86), (0.30, 1), (0.05, 0.72), (0.04, 0.26), (0.28, 0), (0.54, 0.12), (0.54, 0.44), (0.30, 0.44)),),
    "H": (((0, 0), (0.02, 1)), ((0.52, 0), (0.54, 1)), ((0.02, 0.48), (0.52, 0.54))),
    "I": (((0.04, 0), (0.06, 1)),),
    "J": (((0.40, 1), (0.42, 0.22), (0.22, 0), (0, 0.16)),),
    "L": (((0.02, 1), (0, 0), (0.48, 0.02)),),
    "M": (((0, 0), (0.08, 1), (0.34, 0.34), (0.62, 1), (0.70, 0)),),
    "N": (((0, 0), (0.02, 1), (0.50, 0), (0.54, 1)),),
    "O": (((0.28, 1), (0.03, 0.70), (0.05, 0.24), (0.30, 0), (0.56, 0.30), (0.53, 0.76), (0.26, 0.98)),),
    "P": (((0, 0), (0.02, 1), (0.46, 0.90), (0.46, 0.60), (0.02, 0.46)),),
    "Q": (((0.28, 1), (0.03, 0.70), (0.05, 0.24), (0.30, 0), (0.56, 0.30), (0.53, 0.76), (0.26, 0.98)), ((0.34, 0.28), (0.60, -0.08))),
    "R": (((0, 0), (0.02, 1), (0.46, 0.90), (0.46, 0.60), (0.02, 0.46), (0.54, 0)),),
    "S": (((0.50, 0.88), (0.26, 1), (0.04, 0.78), (0.28, 0.54), (0.50, 0.28), (0.26, 0), (0, 0.12)),),
    "T": (((0, 0.98), (0.58, 1)), ((0.29, 1), (0.30, 0))),
    "U": (((0, 1), (0.03, 0.22), (0.27, 0), (0.50, 0.22), (0.54, 1)),),
    "V": (((0, 1), (0.27, 0), (0.56, 1)),),
    "X": (((0, 0), (0.52, 1)), ((0.02, 1), (0.54, 0))),
    "Z": (((0, 1), (0.52, 0.98), (0, 0), (0.54, 0.02)),),
    "'": (((0.08, 1.05), (0.02, 0.78)),),
    # Days, five by five.
    "#": (((0, 0), (0.03, 1)), ((0.17, 0.02), (0.19, 0.97)), ((0.33, 0), (0.36, 1)), ((0.50, 0.03), (0.52, 0.98)), ((-0.08, 0.16), (0.62, 0.80))),
}


def scrawl(slot, lines, size, at, rot=(0, 0, 0), stroke=0.10, seed=1, shaky=0.05):
    """Words written by hand on a front that looks to -y, from their top left
    corner. `stroke`: thickness of the chalk, in letters."""
    polys = []
    for k, line in enumerate(lines):
        x, base = 0.0, -1.0 - 1.32 * k
        for n, letter in enumerate(line):
            if letter == " ":
                x += 0.42
                continue
            sway, lift = 0.05 * math.sin(seed + n * 1.9 + k), 0.06 * math.sin(seed * 2 + n * 2.7 + k * 4)
            wide = 0.0
            for m, path in enumerate(STROKES[letter]):
                pts = [Vector((x + a + b * sway + shaky * noise.noise(Vector((seed + n * 7.1, i * 3.3 + m * 9.7, k))), 0, base + b + lift + shaky * noise.noise(Vector((i * 4.1, seed * 5 + n * 3.7, m + k * 11.0))))) for i, (a, b) in enumerate(path)]
                wide = max(wide, *(a for a, _ in path))
                for i, (a, b) in enumerate(zip(pts, pts[1:])):
                    # Pressed down where it starts, lifted where it ends.
                    along = (b - a).normalized()
                    side = Vector((-along.z, 0, along.x)) * stroke / 2
                    u, v = 1.0 - 0.35 * i / len(path), 1.0 - 0.35 * (i + 1) / len(path)
                    a, b = a - along * stroke * 0.3, b + along * stroke * 0.3
                    polys.append([tuple(q * size) for q in (a - side * u, b - side * v, b + side * v, a + side * u)])
            x += wide + 0.24
    return P.worn(f.place(flat(slot, polys), at, rot), 0)


# ------------------------------------------------------------------ sheet metal
def skin(slot, x0, x1, z0, z1, holes=(), cell=0.13):
    """Sheet seen from one side only, facing -y: a grid with enough vertices to
    hold its occlusion and its dents. `holes`: rectangles (x0, x1, z0, z1)."""
    def stops(a, b, edges):
        marks, out = sorted({a, b, *(e for e in edges if a < e < b)}), [a]
        for u, v in zip(marks, marks[1:]):
            n = max(1, round((v - u) / cell))
            out += [u + (v - u) * i / n for i in range(1, n + 1)]
        return out
    xs = stops(x0, x1, [h[i] for h in holes for i in (0, 1)])
    zs = stops(z0, z1, [h[i] for h in holes for i in (2, 3)])
    bm = bmesh.new()
    vs = {}
    for j, (c, d) in enumerate(zip(zs, zs[1:])):
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            u, v = (a + b) / 2, (c + d) / 2
            if any(h[0] < u < h[1] and h[2] < v < h[3] for h in holes):
                continue
            ids = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            for k in ids:
                if k not in vs:
                    vs[k] = bm.verts.new((xs[k[0]], 0, zs[k[1]]))
            bm.faces.new([vs[k] for k in ids])
    return S.raw(slot, bm)


def flat(slot, polys, toward=(0, -1, 0)):
    """Printed or painted shapes without thickness, seen from one side."""
    bm, d = bmesh.new(), Vector(toward)
    for poly in polys:
        q = [Vector(v) for v in poly]
        if (q[1] - q[0]).cross(q[2] - q[0]).dot(d) < 0:
            q.reverse()
        bm.faces.new([bm.verts.new(v) for v in q])
    return S.raw(slot, bm)


def buckled(ob, amount=0.004, scale=2.2, seed=0):
    """Sheet that has been hot and dropped: slow waves, no two alike."""
    off = Vector((seed * 5.1, seed * 2.3, seed * 9.7))
    return P.warp(ob, lambda v: v + Vector((0, amount * noise.noise(v * scale + off), 0)))


def grimy(ob, z0, z1, foot=0.75, top=0.0, seed=0):
    """Splashes at the foot of a panel, soot carried up to its top."""
    off = Vector((seed * 3.3, 0, seed))

    def value(v):
        t = (v.z - z0) / max(1e-3, z1 - z0)
        n = 0.5 + 0.5 * noise.fractal(Vector((v.x * 9, v.y * 9, v.z * 2.4)) + off, 1, 2, 3)
        return foot * max(0.0, 1 - t * 2.6) * (0.4 + n) + top * max(0.0, t * 2.2 - 1.2) * (0.4 + n)
    return P.sooty(ob, value)


def seam(a, b, normal, pitch=0.085, inset=0.03):
    """Rivets between two points, evenly spread, a few of them lost."""
    a, b = Vector(a), Vector(b)
    long = (b - a).length
    d = (b - a) / long
    n = max(1, round((long - 2 * inset) / pitch))
    return [(a + d * (inset + (long - 2 * inset) * i / n), normal) for i in range(n + 1) if random.random() > 0.06]


def corner_post(p, x, y, z0, z1, sx, sy, w=0.036, t=0.004, slot="iron.cast", studs=True):
    """Angle iron folded over an outer corner; (sx, sy) points outward."""
    n = max(2, round((z1 - z0) / 0.24))
    ell = [(t, t), (-w, t), (-w, 0), (0, 0), (0, -w), (t, -w)]
    ob = p.sweep(slot, [(x, y, z0 + (z1 - z0) * i / n) for i in range(n + 1)], [(sx * a, -sy * b) for a, b in ell], up=(1, 0, 0), smooth=30)
    grimy(ob, z0, z1, 0.6)
    if studs:
        front, side = (x - sx * w * 0.5, y + sy * t), (x + sx * t, y - sy * w * 0.5)
        T.rivets(p, seam((*front, z0), (*front, z1), (0, sy, 0), 0.095) + seam((*side, z0), (*side, z1), (sx, 0, 0), 0.13), 0.0066, slot)


def band(p, x0, x1, y, z, w=0.028, slot="iron.cast", pitch=0.088):
    """Riveted flat bar across a front."""
    p.box(slot, (x1 - x0, 0.004, w), ((x0 + x1) / 2, y - 0.002, z), b=0.0008, segments=1)
    T.rivets(p, seam((x0, y - 0.004, z), (x1, y - 0.004, z), (0, -1, 0), pitch), 0.0062, slot)


def moulding(p, w, y0, y1, z, profile, slot="iron.cast"):
    """Cast moulding around a casing. `profile`: (outward, up) from its skin."""
    x = w / 2
    ob = p.sweep(slot, [(-x, y0, z), (x, y0, z), (x, y1, z), (-x, y1, z)], [(b, a) for a, b in profile], closed=True, up=(0, 0, 1), smooth=40)
    P.sooty(ob, lambda v: 0.25 + 0.5 * noise.noise(v * 7))
    return ob


CORNICE = [(-0.02, -0.050), (0.006, -0.050), (0.010, -0.036), (0.026, -0.020), (0.032, -0.006), (0.044, 0.000), (0.044, 0.016), (-0.02, 0.022)]
PLINTH = [(-0.02, 0.055), (0.004, 0.055), (0.010, 0.038), (0.024, 0.026), (0.026, -0.006), (-0.02, -0.006)]


def casing(p, slot, w, y0, y1, z0, z1, holes=(), trim="iron.cast", lid=True, seed=0, back=0.5):
    """Riveted cabinet: enamelled sheets on a frame of angle iron. `holes`:
    openings of the front, `back`: cells of the rear sheet, seen or not."""
    x = w / 2
    p.add(grimy(buckled(f.place(skin(slot, -x, x, z0, z1, holes), (0, y0, 0)), 0.0035, 2.4, seed), z0, z1, 0.8, 0.5, seed))
    for s, a, b in ((1, y0, y1), (-1, -y1, -y0)):
        p.add(grimy(f.place(skin(slot, a, b, z0, z1, cell=0.16), (s * x, 0, 0), (0, 0, 90 * s)), z0, z1, 0.8, 0.5, seed + s))
    p.add(f.place(skin(slot, -x, x, z0, z1, cell=back), (0, y1, 0), (0, 0, 180)))
    p.add(f.place(skin("iron.soot", -x, x, -y1, -y0, cell=0.4), (0, 0, z0), (90, 0, 0)))
    if lid:
        top = f.place(skin(slot, -x - 0.02, x + 0.02, y0 - 0.02, y1 + 0.02, cell=0.2), (0, 0, z1 + 0.018), (-90, 0, 0))
        p.add(P.sooty(top, lambda v: 0.5 + 0.5 * noise.noise(v * 6)))
        moulding(p, w, y0, y1, z1, CORNICE, trim)
        moulding(p, w, y0, y1, z0, PLINTH, trim)
    for sx in (-1, 1):
        for sy, y in ((-1, y0), (1, y1)):
            corner_post(p, sx * x, y, z0, z1, sx, sy, slot=trim, studs=sy < 0 or back < 0.3)


def paw(p, at, sx, sy, h=0.20, slot="iron.cast", plain=False):
    """Cast cabriole foot under a corner; `plain`: a post, for those behind."""
    if plain:
        p.turn(slot, [(0.032, h), (0.022, h * 0.6), (0.020, 0.03), (0.042, 0.0)], 6, at)
        return
    lean = Vector((sx, sy, 0)).normalized()
    path = [(0.0, 1.0), (0.028, 0.70), (0.018, 0.40), (0.016, 0.20), (0.034, 0.08), (0.046, 0.0)]
    with p.move(at):
        p.sweep(slot, [lean * a + Vector((0, 0, h * b)) for a, b in path], P.rrect(0.074, 0.060, 0.018, 1), up=tuple(lean), smooth=60,
                scales=[1.38, 1.10, 0.74, 0.60, 0.74, 1.05])
        p.turn(slot, [(0.054, 0), (0.054, 0.010), (0.034, 0.024)], 8, tuple(lean * 0.046), smooth=45)


# ------------------------------------------------------------------------ glass
def tonic(p, at, h=0.17, r=0.030, fill="ceramic.bottle", seal="wax.red", rot=(0, 0, 0), sides=7, label=True):
    """Bottle of tonic seen through a filthy pane: dark glass and its contents
    are one solid. The one held in the hand is another model."""
    with p.move(at, rot):
        n = r * 0.40
        p.turn(fill, [(r * 0.96, 0), (r, h * 0.52), (r * 0.80, h * 0.64), (n, h * 0.74), (n, h * 0.88)], sides, smooth=60)
        p.turn(seal, [(n * 1.5, h * 0.865), (n * 1.42, h * 0.98), (0, h)], 6, smooth=40)
        if label:
            p.turn("paper.old", [(r * 1.03, h * 0.10), (r * 1.03, h * 0.46)], 4, rot=(0, 0, 200 + rnd(-25, 25)), arc=140)


def niche(p, slot, w, h, deep):
    """Inside of a box seen through its mouth, which is centred on the origin."""
    x, z = w / 2, h / 2
    for wall, at, rot in ((skin(slot, -x, x, -z, z, cell=0.1), (0, deep, 0), (0, 0, 0)),
                          (skin(slot, -x, x, 0, deep, cell=0.1), (0, 0, -z), (-90, 0, 0)), (skin(slot, -x, x, -deep, 0, cell=0.2), (0, 0, z), (90, 0, 0)),
                          (skin(slot, 0, deep, -z, z, cell=0.1), (-x, 0, 0), (0, 0, 90)), (skin(slot, -deep, 0, -z, z, cell=0.1), (x, 0, 0), (0, 0, -90))):
        p.add(f.place(wall, at, rot))


def mouth(x, z, w, h):
    """The rectangle to leave open in a front for `glazed`."""
    return (x - w / 2, x + w / 2, z - h / 2, z + h / 2)


def pane(outline, hub, cuts, gone=(), y=0.004):
    """Starred glass without thickness: shards from the blow at `hub` to the
    outline. `gone`: indices of those that fell. One layer, or it turns white."""
    n, hub, polys = len(outline), Vector(hub), []
    stars = sorted(random.sample(range(n), min(cuts, n)))
    for k, a in enumerate(stars):
        b = stars[(k + 1) % len(stars)]
        rim = [Vector(outline[(a + i) % n]) for i in range((b - a) % n + 1)]
        q = rnd(0.4, 0.75)
        inner = [hub.lerp(rim[-1], q), hub.lerp(rim[0], q)]
        for part, poly in ((2 * k, [hub, inner[1], inner[0]]), (2 * k + 1, [*rim, *inner])):
            if part in gone:
                continue
            c, lean = sum(poly, Vector((0, 0))) / len(poly), (rnd(-0.02, 0.02), rnd(-0.02, 0.02))
            polys.append([(v.x - (v.x - c.x) * 0.012, y + (v.x - c.x) * lean[0] + (v.y - c.y) * lean[1], v.y - (v.y - c.y) * 0.012) for v in poly])
    return flat("glass.filth", polys)


def glazed(p, x, z, w, h, y, deep=0.16, frame="iron.cast", hub=None, cuts=7, gone=(), inner="iron.soot", rim=0.020):
    """Opening of a front whose face is at `y`: a dark niche, a screwed frame,
    a starred pane."""
    with p.move((x, y, z)):
        niche(p, inner, w, h, deep)
        p.plate(frame, P.rrect(w + 2 * rim, h + 2 * rim, 0.03, 1), 0.009, (0, -0.0052, 0), b=0.0018, holes=[P.rrect(w - 0.004, h - 0.004, 0.012, 1)])
        ex, ez = w / 2 + rim * 0.45, h / 2 + rim * 0.45
        nx, nz = max(2, round(w / 0.13)), max(2, round(h / 0.11))
        spots = [(ex * (2 * i / nx - 1), s * ez) for i in range(nx + 1) for s in (-1, 1)] + [(s * ex, ez * (2 * j / nz - 1)) for s in (-1, 1) for j in range(1, nz)]
        p.screws("steel.dull", [(a, -0.0098, c) for a, c in spots if random.random() > 0.08], r=0.0046)
        p.add(pane(P.rrect(w - 0.002, h - 0.002, 0.012, 1), hub or (rnd(-0.25, 0.25) * w, rnd(-0.25, 0.25) * h), cuts, gone))


def tray(p, x, y, z, w=0.40, d=0.17, h=0.075, slot="metal.lead", lip="iron.cast"):
    """Dispensing trough bolted to the front at `y`, open above, a grating at
    the bottom where the bottle lands."""
    with p.move((x, y, z)):
        out = [(0, h * 1.25), (-0.012, h * 1.25), (-d * 0.62, 0.0), (-d, h * 0.42), (-d, h), (-d - 0.008, h + 0.003), (-d - 0.008, h * 0.40), (-d * 0.64, -0.008), (0, -0.008)]
        p.add(P.sooty(f.place(P.plate(slot, out, w, b=0), rot=(0, 0, 90)), lambda v: 0.55 + 0.4 * noise.noise(v * 18)))
        for s in (-1, 1):
            p.plate(lip, [(0.0, -0.02), (0.0, h * 1.5), (-0.02, h * 1.5), (-d - 0.012, h * 1.06), (-d - 0.012, h * 0.34), (-d * 0.62, -0.02)], 0.007, (s * w / 2, 0, 0), (0, 0, 90), b=0.0015)
        p.tube(lip, [(-w / 2, -d - 0.006, h + 0.004), (w / 2, -d - 0.006, h + 0.004)], 0.0062, 6)
        for i in range(5):
            p.tube(lip, [(-w / 2, -d * (0.16 + 0.13 * i), 0.020), (w / 2, -d * (0.16 + 0.13 * i), 0.020)], 0.0030, 3)


# ------------------------------------------------------------------ electricity
def armoured(p, path, r=0.017, slot="steel.lead", steps=5, sides=6):
    """Cable in spiral armour, sagging along `path`, a gland at both ends."""
    pts = I.even(P.spline(path, steps), r * 2.8)
    ob = p.tube(slot, pts, r, sides, scales=[1.0 if i % 2 else 0.84 for i in range(len(pts))])
    P.sooty(ob, lambda v: 0.35 + 0.5 * max(0.0, 1 - v.z / 0.25))
    for a, b in ((pts[0], pts[1]), (pts[-1], pts[-2])):
        rot = [math.degrees(q) for q in (b - a).to_track_quat("Z", "Y").to_euler()]
        p.turn("iron.cast", [(r * 1.9, -0.004), (r * 1.9, 0.011), (r * 1.35, 0.013), (r * 1.2, 0.030)], 7, tuple(a), rot, 30)
    return ob


def tap(p, at, rot=(90, 0, 0), r=0.024, slot="ceramic.bakelite", stem="brass.old", long=0.040):
    """Knurled knob on its stem, along local z."""
    with p.move(at, rot):
        p.rod(stem, r * 0.42, long, sides=6, b=0)
        p.turn(slot, [(r * 0.7, long), (r, long + r * 0.18), (r, long + r * 0.52), (r * 0.72, long + r * 0.68), (0, long + r * 0.62)], 7, smooth=30)


def finished(p, ao=0.42, ground=True, wear=0.4):
    """`p.done`, with two corrections. Glass is set aside while the light is
    baked, it would pass for a wall. Edges are dulled: thin iron reads as worn
    all over, and shines white in a lamp."""
    if any(q.data.materials[0].name.startswith("glass") for q in p.parts):
        ob = A.clear_view(p, ao)
    else:
        ob = p.done(ao, ground)
    layer = ob.data.color_attributes["Col"].data
    values = [0.0] * (4 * len(layer))
    layer.foreach_get("color", values)
    values[1::4] = [v * wear for v in values[1::4]]
    layer.foreach_set("color", values)
    return ob


def litter(p, spots, seed=0):
    """What fell from the vaults: a drift of dust, crumbs of mortar. `spots`:
    (x, y, z, radius)."""
    for i, (x, y, z, r) in enumerate(spots):
        p.add(S.mound("mud.dust", r, r * rnd(0.5, 0.8), r * 0.16, seed + i, 3, 11, 0.4, 1.4, (x, y, z)))
        for _ in range(3):
            q = r * rnd(0.10, 0.26)
            p.add(S.chunk("limestone.crumb", q, (x + rnd(-0.6, 0.6) * r, y + rnd(-0.4, 0.4) * r, z + q * 0.2), 7))


def jar_lamp(p, at, rot=(0, 0, 0), r=0.026, h=0.085, broken=False, cage=True, collar="brass.old"):
    """Bulb screwed on a casing along local z, under its wire guard."""
    with p.move(at, rot):
        p.turn(collar, [(r * 1.7, 0), (r * 1.7, 0.008), (r * 1.05, 0.012), (r * 1.05, 0.030), (0, 0.030)], 7, smooth=35)
        if broken:
            # The stem and a crown of thin glass.
            p.rod("glass.filth", r * 0.22, h * 0.45, (0, 0, 0.026), sides=4, b=0)
            for i in range(5):
                a = math.radians(rnd(0, 360))
                p.plate("glass.filth", [(-r * 0.4, 0), (r * 0.4, 0), (rnd(-0.3, 0.3) * r, h * rnd(0.2, 0.42))], 0.0012, (math.cos(a) * r * 0.72, math.sin(a) * r * 0.72, 0.028), (0, 0, math.degrees(a) + 90), b=0)
        else:
            p.turn("bulb", [(r * 0.55, 0.028), (r * 0.68, h * 0.44), (r, h * 0.70), (r * 0.80, h * 0.92), (0, h * 1.02)], 7, smooth=80)
        if cage:
            top, out = h + 0.022, r * 1.5
            for i in range(3):
                c, s = math.cos(math.tau * i / 3 + 0.4) * out, math.sin(math.tau * i / 3 + 0.4) * out
                p.tube("iron.cast", [(c, s, 0.004), (c, s, h * 0.72), (c * 0.6, s * 0.6, top * 0.97), (0, 0, top)], 0.0022, 3)
            p.tube("iron.cast", [(math.cos(math.tau * i / 7) * out, math.sin(math.tau * i / 7) * out, h * 0.52) for i in range(7)], 0.0020, 3, closed=True)


def pilot():
    """Pilot lamp of a front, on its own so that it can burn alone."""
    p = P.Prop("machine-pilot")
    p.turn("brass.old", [(0.023, 0), (0.023, 0.006), (0.0165, 0.010), (0.0155, 0.016), (0.0135, 0.016)], 10, rot=(90, 0, 0), smooth=35)
    p.turn("bulb", [(0.0138, 0.012), (0.0125, 0.021), (0.0075, 0.027), (0, 0.029)], 8, rot=(90, 0, 0), smooth=80)
    return finished(p, 0.03, False)


def meter(p, at, rot=(0, 0, 0), r=0.08, slot="brass.old", ticks=11, span=(225, -45), red=0.25, sides=16, face="paper.dial"):
    """Dial instrument facing local -y, without its needle. Its scale runs over
    `span` degrees, `red`: the share of it one should not reach."""
    with p.move(at, rot):
        p.turn(slot, [(r * 1.22, 0), (r * 1.22, r * 0.10), (r * 1.07, r * 0.14), (r * 1.05, r * 0.44), (r * 0.97, r * 0.50), (r * 0.90, r * 0.46), (r * 0.90, r * 0.30)], sides, rot=(90, 0, 0), smooth=35)
        y, marks = -r * 0.31, ([], [])
        p.turn(face, [(r * 0.905, 0), (0, 0)], sides, (0, y, 0), (90, 0, 0))
        for i in range(ticks):
            t = i / (ticks - 1)
            a, long, hot = math.radians(span[0] + (span[1] - span[0]) * t), 0.17 if i % 2 else 0.25, t > 1 - red
            u, v, half = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a))), r * (0.030 if hot else 0.018)
            marks[hot].append([u * r * k + v * half * s + Vector((0, y - 0.0012, 0)) for k, s in ((0.80, -1), (0.80, 1), (0.80 - long, 1), (0.80 - long, -1))])
        for ink, polys in zip(("paper.print", "paper.alarm"), marks):
            if polys:
                p.add(flat(ink, polys))
        p.screws("steel.dull", [(math.cos(q) * r * 1.15, -r * 0.13, math.sin(q) * r * 1.15) for q in (0.78, 2.36, 3.93, 5.5)], r=0.0042)


def backlight(name, w, h, seed=1):
    """Opal pane behind a rack, a lamp of its own: once lit, the bottles stand
    out against it. Ragged stains keep it from being a clean rectangle."""
    p = P.Prop(name)
    p.add(skin("bulb", -w / 2, w / 2, -h / 2, h / 2, cell=0.2))
    rim = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    stains = []
    for k in range(4):
        (x0, z0), (x1, z1) = rim[k], rim[(k + 1) % 4]
        n = max(3, round(math.hypot(x1 - x0, z1 - z0) / 0.05))
        deep = [h * (0.10 + 0.22 * abs(noise.noise(Vector((k * 5.3 + seed, i * 0.9, seed))))) for i in range(n + 1)]
        at = lambda i, d: (x0 + (x1 - x0) * i / n - (z1 - z0) / math.hypot(x1 - x0, z1 - z0) * d, -0.003 - 0.0012 * k, z0 + (z1 - z0) * i / n + (x1 - x0) / math.hypot(x1 - x0, z1 - z0) * d)
        stains += [[at(i, 0), at(i + 1, 0), at(i + 1, deep[i + 1]), at(i, deep[i])] for i in range(n)]
    for _ in range(5):
        x, z, r = rnd(-0.4, 0.4) * w, rnd(-0.35, 0.35) * h, h * rnd(0.05, 0.14)
        stains.append([(x + math.cos(a) * r * rnd(0.6, 1.2), -0.009, z + math.sin(a) * r * rnd(0.6, 1.2)) for a in [math.tau * i / 7 for i in range(7)]])
    p.add(flat("paper.print", stains))
    return finished(p, 0.02, False, 0)


def needle(name, r=0.08, slot="paper.print"):
    """Hand of a meter: points up, turns about y."""
    p = P.Prop(name)
    p.plate(slot, [(-r * 0.045, -r * 0.20), (r * 0.045, -r * 0.20), (r * 0.010, r * 0.70), (-r * 0.010, r * 0.70)], 0.0012, b=0)
    p.rod(slot, r * 0.085, 0.004, (0, 0.001, 0), (90, 0, 0), 7, b=0)
    return finished(p, 0.02, False, 0)


PROPS = {"machine-pilot": pilot}
