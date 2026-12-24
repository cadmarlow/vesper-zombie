# Goods found in every room of the annex: paper, cardboard, sheet metal, broken
# plates and heaps. The palette extends the one of the ward kit.
import bmesh, bpy, math, random
from mathutils import Vector, noise
import forge as f
import parts as P
from parts import rnd

P.PALETTE.update({
    "paper.kraft": ((0.50, 0.35, 0.22), 0.95, 0.4),
    "paper.buff": ((0.72, 0.52, 0.29), 0.95, 0.4),
    "paper.sage": ((0.31, 0.38, 0.30), 0.95, 0.4),
    "paper.blue": ((0.25, 0.33, 0.42), 0.95, 0.4),
    "paper.rose": ((0.55, 0.29, 0.23), 0.95, 0.4),
    "paper.slate": ((0.20, 0.21, 0.215), 0.95, 0.4),
    # Typed lines: letters and the paper between them, seen from a step away.
    "paper.ink": ((0.24, 0.215, 0.21), 0.95, 0.4),
    "paper.dark": ((0.10, 0.085, 0.07), 0.95, 0.4),
    "paper.leaf": ((0.34, 0.27, 0.13), 0.95, 0.4),
    "paper.red": ((0.52, 0.06, 0.04), 0.95, 0.4),
    "bulb.green": ((0.16, 0.85, 0.36), 0.4, 1.0),
    "plastic.olive": ((0.27, 0.30, 0.22), 0.55, 0.5),
    "plastic.burnt": ((0.50, 0.155, 0.050), 0.6, 0.5),
    "plastic.putty": ((0.44, 0.40, 0.31), 0.6, 0.5),
    # Large enamelled sheets: the chips of "painted" would spot them all over.
    "ceramic.sea": ((0.25, 0.385, 0.315), 0.55, 0.8),
    "ceramic.sand": ((0.66, 0.58, 0.42), 0.55, 0.8),
    # Dead picture tube: only the gloss of the glaze is left.
    "ceramic.tube": ((0.045, 0.055, 0.050), 0.1, 0.8),
    "concrete.brick": ((1.0, 0.44, 0.30), 0.95, 2.0),
    "concrete.mortar": ((1.0, 1.0, 1.0), 0.95, 2.0),
    # Dry earth of a flower pot, without loading the churchyard's own set.
    "concrete.soil": ((0.17, 0.115, 0.075), 0.95, 1.0),
    "concrete.dust": ((0.92, 0.95, 0.98), 0.95, 2.0),
    "plaster.panel": ((0.98, 0.95, 0.86), 0.95, 2.0),
    # Foam gone hard and brown with age.
    "linen.foam": ((0.50, 0.32, 0.12), 0.95, 0.8),
    "linen.wool": ((0.92, 0.74, 0.40), 0.95, 0.8),
})
CARDS = ("paper.buff", "paper.sage", "paper.blue", "paper.rose", "paper.kraft", "paper.buff", "paper.slate")


# --------------------------------------------------------------------- meshes
def raw(slot, bm, smooth=None, uv=True):
    """Mesh of faces that are already turned the right way."""
    me = bpy.data.meshes.new("raw")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(P.M(slot))
    ob = f.link(bpy.data.objects.new("raw", me))
    if smooth is not None:
        f.shade(ob, smooth)
    return P.grain_uv(ob) if uv else ob


def marks(slot, quads):
    """Printed or punched marks: (centre, half width, half height), facing
    width × height. They float a hair above their support."""
    bm = bmesh.new()
    for c, u, v in quads:
        c, u, v = Vector(c), Vector(u), Vector(v)
        bm.faces.new([bm.verts.new(q) for q in (c - u - v, c + u - v, c + u + v, c - u + v)])
    return raw(slot, bm)


def area(outline):
    return 0.5 * sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, [*outline[1:], outline[0]]))


def slab(slot, outline, thick, chamfer=0.0015, bottom=False, smooth=30, sag=None):
    """Broken plate lying on z = 0: an (x, y) outline with a chamfered rim.
    `sag(x, y)`: height added to it, for boards that warped."""
    pts = [Vector((q[0], q[1])) for q in outline]
    if area(pts) < 0:
        pts.reverse()
    n = len(pts)
    middle = sum(pts, Vector((0, 0))) / n
    inner = []
    for i, q in enumerate(pts):
        a, b = (q - pts[i - 1]).normalized(), (pts[(i + 1) % n] - q).normalized()
        inward = Vector((-(a.y + b.y), a.x + b.x))
        inward = inward.normalized() if inward.length > 0.2 else (middle - q).normalized()
        inner.append(q + inward * min(chamfer, (middle - q).length * 0.4))
    bm = bmesh.new()
    rings = []
    for ring, z in ((pts, 0.0), (pts, thick - chamfer), (inner, thick)):
        rings.append([bm.verts.new((q.x, q.y, z + (sag(q.x, q.y) if sag else 0))) for q in ring])
    for A, B in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    bm.faces.new(rings[-1])
    if bottom:
        bm.faces.new(rings[0][::-1])
    bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4])
    return raw(slot, bm, smooth)


def ragged(outline, step=0.05, amount=0.006, skip=()):
    """Broken edges: the sides are cut up and shaken. `skip`: sides left true."""
    out = []
    for i, a in enumerate(outline):
        a, b = Vector(a), Vector(outline[(i + 1) % len(outline)])
        out.append(a)
        if i in skip:
            continue
        d = b - a
        n = max(1, int(d.length / step))
        side = Vector((-d.y, d.x)).normalized() if d.length > 1e-6 else Vector((0, 0))
        for k in range(1, n):
            out.append(a + d * ((k + rnd(-0.3, 0.3)) / n) + side * rnd(-1, 1) * amount)
    return out


def _clip(poly, at, normal):
    out = []
    for a, b in zip(poly, [*poly[1:], poly[0]]):
        da, db = (a - at).dot(normal), (b - at).dot(normal)
        if da <= 0:
            out.append(a)
        if (da < 0 < db) or (db < 0 < da):
            out.append(a.lerp(b, da / (da - db)))
    return out


def fracture(outline, sites, gap=0.0):
    """Voronoi cells of the sites inside a convex outline."""
    sites = [Vector(s) for s in sites]
    cells = []
    for i, s in enumerate(sites):
        poly = [Vector(q) for q in outline]
        for j, o in enumerate(sites):
            if i != j and poly:
                d = o - s
                poly = _clip(poly, (s + o) / 2 - d.normalized() * gap / 2, d)
        if len(poly) > 2:
            cells.append(poly)
    return cells


def chunk(slot, size, at=(0, 0, 0), points=9, flat=(1, 1, 0.75), smooth=20):
    """Lump of rubble: the hull of a few random points."""
    bm = bmesh.new()
    for _ in range(points):
        d = Vector([rnd(-1, 1) for _ in range(3)]).normalized() * rnd(0.75, 1.0)
        bm.verts.new([d[i] * flat[i] * size for i in range(3)])
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return f.place(raw(slot, bm, smooth), at, (rnd(0, 360), 0, rnd(0, 360)))


def mound(slot, rx, ry, height, seed=0, rings=7, sides=22, rough=0.35, power=1.5, at=(0, 0, 0)):
    """Heap of dust and crumbs whose ragged border dies on the floor."""
    off = Vector((seed * 3.7, seed * 1.9, seed * 5.3))
    bm = bmesh.new()
    top = bm.verts.new((0, 0, height * (0.8 + 0.3 * noise.noise(off))))
    loops = []
    for i in range(1, rings + 1):
        t = i / rings
        loop = []
        for j in range(sides):
            a = math.tau * (j + 0.5 * (i % 2)) / sides
            c, s = math.cos(a), math.sin(a)
            edge = 1 + 0.50 * noise.noise(Vector((c * 1.7, s * 1.7, 0)) + off) + 0.24 * noise.fractal(Vector((c * 3.5, s * 3.5, 2)) + off, 0.8, 2.0, 3) * t
            x, y = c * rx * t * edge, s * ry * t * edge
            q = Vector((x, y, 0))
            z = height * (1 - t * t) ** power * (1 + rough * 1.6 * noise.fractal(q * 5 + off, 1.0, 2.0, 3))
            z += height * rough * 0.35 * max(0, noise.noise(q * 22 + off)) * (1 - t)
            loop.append(bm.verts.new((x, y, max(0.0, z) + (0.0015 if t < 1 else -0.001))))
        loops.append(loop)
    for j in range(sides):
        bm.faces.new((top, loops[0][j], loops[0][(j + 1) % sides]))
    for i, (A, B) in enumerate(zip(loops, loops[1:])):
        for j in range(sides):
            k = (j + 1) % sides
            if i % 2:
                bm.faces.new((A[j], B[j], B[k]))
                bm.faces.new((A[j], B[k], A[k]))
            else:
                bm.faces.new((A[j], B[j], A[k]))
                bm.faces.new((A[k], B[j], B[k]))
    return f.place(raw(slot, bm, 60), at)


# ---------------------------------------------------------------------- paper
def curled(size, curl=0.02):
    """Shape of a page that has been wet and dried."""
    w, h = size
    off = Vector((rnd(0, 60), rnd(0, 60), 5))
    corner = random.choice(((1, 1), (-1, 1), (1, -1), (-1, -1)))
    lift, roll, lean = rnd(0.3, 1.2) * curl, rnd(0.0, 1.0) ** 2 * curl, rnd(-0.6, 0.6)

    def shape(x, y):
        u, v = x / w * 2, y / h * 2
        k = max(0.0, (u * corner[0] + v * corner[1]) / 2 - 0.1)
        z = 0.0012 + lift * k * k * 2.4 + roll * (u + lean * v) ** 2 * 0.7
        z += 0.45 * curl * max(0.0, noise.noise(Vector((x * 7, y * 7, 0)) + off))
        return Vector((x * (1 - 0.10 * k), y * (1 - 0.07 * k), z))
    return shape


def ink(spots, size, lines, slot="paper.ink"):
    """Typed form that follows the sheet: heading, rules, lines of text."""
    w, h = size
    ny, nx = len(spots) - 1, len(spots[0]) - 1

    def on(x, y):
        a, b = (x / w + 0.5) * nx, (y / h + 0.5) * ny
        i, j = max(0, min(nx - 1, int(a))), max(0, min(ny - 1, int(b)))
        a, b = a - i, b - j
        A, B, C, D = spots[j][i], spots[j][i + 1], spots[j + 1][i + 1], spots[j + 1][i]
        n = (B - A).cross(D - A).normalized()
        return A.lerp(B, a).lerp(D.lerp(C, a), b) + n * 0.0008
    bm = bmesh.new()

    def bar(x0, x1, y, t):
        cuts = [x0, *[c for c in (w * (i / nx - 0.5) for i in range(1, nx)) if x0 < c < x1], x1]
        row = [(bm.verts.new(on(x, y - t / 2)), bm.verts.new(on(x, y + t / 2))) for x in cuts]
        for (a, d), (b, c) in zip(row, row[1:]):
            bm.faces.new((a, b, c, d))
    left, right = -w / 2 + 0.018, w / 2 - 0.018
    y = h / 2 - 0.024
    bar(left, left + rnd(0.03, 0.06), y, 0.0042)
    bar(right - rnd(0.03, 0.045), right, y + 0.002, 0.0018)
    y -= 0.018
    step = (h - 0.070) / max(1, lines)
    for k in range(lines):
        x, stop = left, left + (right - left) * (rnd(0.35, 0.8) if random.random() < 0.25 else rnd(0.86, 1.0))
        if random.random() < 0.12:
            x = stop
        while x < stop - 0.012:
            word = min(rnd(0.020, 0.075), stop - x)
            bar(x, x + word, y, 0.0015)
            x += word + 0.0055
        y -= step
    return raw(slot, bm)


def page(p, at, turn=0, size=(0.21, 0.297), curl=0.02, lines=0, slot="paper", nx=3, ny=4, shape=None, tilt=(0, 0)):
    """One sheet of paper, single-sided: the game draws paper from both sides."""
    w, h = size
    shape = shape or curled(size, curl)
    spots = [[Vector(shape(w * (i / nx - 0.5), h * (j / ny - 0.5))) for i in range(nx + 1)] for j in range(ny + 1)]
    with p.move(at, (*tilt, turn)):
        sheet = p.grid(slot, w, h, nx, ny, lambda x, y: spots[round((y / h + 0.5) * ny)][round((x / w + 0.5) * nx)])
        if lines:
            p.add(ink(spots, size, lines))
    return sheet


def spilling(size, edge, drop=78, radius=0.022):
    """Shape of a page that lies on a board and hangs over its edge. `edge`:
    how far down the sheet the bend starts, from its middle."""
    w, h = size
    off = Vector((rnd(0, 60), rnd(0, 60), 1))
    skew = rnd(-0.25, 0.25)

    def shape(x, y):
        s = -(y - edge) + skew * x
        a = math.radians(drop + 9 * noise.noise(Vector((x * 6, 0, 0)) + off))
        wave = 0.006 * noise.noise(Vector((x * 9, y * 5, 0)) + off)
        if s <= 0:
            return Vector((x, y, 0.0015 + max(0.0, wave) * 0.5))
        bend = min(s, radius * a)
        q = Vector((x, edge + skew * x - radius * math.sin(bend / radius), 0.0015 - radius * (1 - math.cos(bend / radius))))
        rest = max(0.0, s - bend)
        out = 0.10 * rest * rest / max(h, 0.1)
        return q + Vector((0, -rest * math.cos(a) - wave - out, -rest * math.sin(a)))
    return shape


def dossier(p, t=0.02, h=0.31, d=0.24, card="paper.buff", spine=True, base=0.0):
    """File standing upright, x from 0 to t, seen from -y: a folded card cover
    around its pages. `spine`: the fold is in front, else the pages are."""
    c = 0.0014
    u = [(0, 0), (t, 0), (t, d), (t - c, d), (t - c, c), (c, c), (c, d), (0, d)]
    if not spine:
        u = [(x, d - y) for x, y in u][::-1]
    p.add(prism_z(card, u, base, base + h))
    low = rnd(0.004, 0.022)
    p.box("paper", (t - 2.4 * c, d - 0.010, h - low), (t / 2, d / 2 + (0.002 if spine else -0.002), base + (h - low) / 2), b=0, long=2)
    if not spine and t > 0.012:
        # Gaps between the bundles of pages.
        p.add(marks("paper.dark", [((rnd(0.2, 0.8) * t, 0.0025, base + (h - low) * rnd(0.4, 0.6)), (0.0004, 0, 0), (0, 0, h * rnd(0.3, 0.42)))
                                   for _ in range(2 if t < 0.02 else 3)]))


def prism_z(slot, outline, z0, z1, bottom=False):
    """Upright prism with a true closed top, two triangles a side."""
    pts = [Vector(q) for q in outline]
    if area(pts) < 0:
        pts.reverse()
    bm = bmesh.new()
    A, B = ([bm.verts.new((q.x, q.y, z)) for q in pts] for z in (z0, z1))
    n = len(pts)
    for i in range(n):
        bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    bm.faces.new(B)
    if bottom:
        bm.faces.new(A[::-1])
    bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4])
    return raw(slot, bm)


def label(p, at, w=0.05, h=0.07, slot="paper", lines=3, face=(0, -1, 0)):
    """Gummed label with a few words, on a face turned toward `face`."""
    out = Vector(face)
    up = Vector((0, 0, 1)) if abs(out.z) < 0.9 else Vector((0, 1, 0))
    side = up.cross(out)
    at, tip = Vector(at), rnd(-0.05, 0.05)
    u, v = (side + up * tip).normalized(), (up - side * tip).normalized()
    p.add(marks(slot, [(at + out * 0.0008, u * w / 2, v * h / 2)]))
    rows = []
    for k in range(lines):
        z = h * (0.32 - 0.62 * k / max(1, lines - 1)) if lines > 1 else 0
        wide = rnd(0.45, 0.85) * w / 2
        rows.append((at + out * 0.0014 + v * z - u * (w * 0.42 - wide), u * wide, v * (0.0021 if k == 0 else 0.0008)))
    p.add(marks("paper.ink", rows))


def binder(p, t=0.075, h=0.318, d=0.285, skin="paper.slate"):
    """Lever-arch binder standing upright, x from 0 to t, spine toward -y."""
    p.box(skin, (t, d, h), (t / 2, d / 2, h / 2), b=0.002, segments=1, long=2)
    label(p, (t / 2, 0, h * 0.64), t * 0.72, h * 0.42, lines=4)
    p.turn("steel", [(0.0085, 0.0005), (0.0095, 0.003), (0.0135, 0.0022), (0.0140, 0)], 8, (t / 2, 0, h * 0.24), (90, 0, 0), 60)
    p.turn("plastic.black", [(0, 0.0008), (0.0088, 0.0008)], 8, (t / 2, 0, h * 0.24), (90, 0, 0))


def archive(p, t=0.10, h=0.26, d=0.335, skin="paper.kraft", bulge=0.004, named=True):
    """Cardboard archive case standing on edge, x from 0 to t."""
    ob = P.box(skin, (t, d, h), (t / 2, d / 2, h / 2), b=0.0015, segments=1, long=2, cell=0.24)
    P.warp(ob, lambda v: v + Vector((math.copysign(bulge, v.x - t / 2) * math.sin(math.pi * min(1, max(0, v.z / h))) * (1 if v.y > 0.01 else 0.4), 0, 0)))
    p.add(ob)
    if named:
        label(p, (t / 2, -0.0002, h * 0.62), t * 0.72, h * 0.34, lines=random.choice((3, 4)))
    p.turn("plastic.black", [(0, 0.0008), (0.0125, 0.0008)], 9, (t / 2, 0, h * 0.20), (90, 0, 0))


def pile(p, at, height, size=(0.24, 0.32), turn=0, jitter=5, tied=None, cards=CARDS, lean=(0, 0)):
    """Files lying on each other up to about `height`, seen by their edges.
    `tied`: strap slot when the bundle is held together. Returns its top."""
    x, y, z = at
    top = 0.0
    with p.move((x, y, z), (0, 0, turn)):
        k = 0
        while top < height - 0.006:
            t = min(rnd(0.007, 0.034), height - top)
            w, d = size[0] * rnd(0.92, 1.03), size[1] * rnd(0.92, 1.03)
            with p.move((lean[0] * top + rnd(-1, 1) * 0.008, lean[1] * top + rnd(-1, 1) * 0.010, top), (0, 0, rnd(-jitter, jitter))):
                if t > 0.010:
                    card = random.choice(cards)
                    c = 0.0014
                    p.box("paper", (w - 0.012, d - 0.014, t - 2 * c), (0, 0, t / 2), b=0, long=0)
                    for q in (c / 2, t - c / 2):
                        p.box(card, (w, d, c), (rnd(-0.004, 0.004), rnd(-0.003, 0.003), q), b=0)
                    if t > 0.014:
                        rows = []
                        for _ in range(2):
                            z2 = rnd(0.25, 0.75) * t
                            rows.append(((rnd(-0.1, 0.1) * w, -d / 2 + 0.0062, z2), (w * rnd(0.25, 0.42), 0, 0), (0, 0, 0.0004)))
                            rows += [((s * (w / 2 - 0.0052), rnd(-0.1, 0.1) * d, z2), (0, s * d * rnd(0.25, 0.42), 0), (0, 0, 0.0004)) for s in (-1, 1)]
                        p.add(marks("paper.dark", rows))
                else:
                    p.box("paper", (w - 0.02, d - 0.02, t), (0, 0, t / 2), b=0, long=0)
            top += t
            k += 1
        if tied:
            w, d = size[0] * 0.525, size[1] * 0.525
            for ring in (((-w, 0.02), (w, 0.02)), ((0.0, -d), (0.0, d))):
                (ax, ay), (bx, by) = ring
                path = [(ax, ay, -0.0005), (ax, ay, top + 0.0015), (bx, by, top + 0.0015), (bx, by, -0.0005)]
                p.strap(tied, path, 0.013, 0.0018, up=(0, 0, 1))
            p.add(f.rough(P.ball(tied, 0.012, (0.0, 0.02, top + 0.006), 6, 0.6), 0.004, 60, rnd(0, 9)))
            for s in (-1, 1):
                p.tube(tied, P.spline([(0, 0.02, top + 0.007), (s * 0.03, 0.02 + rnd(-0.02, 0.02), top + 0.014), (s * 0.055, 0.02 + rnd(-0.03, 0.03), top + 0.003)], 2), 0.0022, 3)
    return z + top


def damp(reach, seed=0, strength=1.0):
    """Rising damp for sooty(): dark at the foot, ragged above."""
    off = Vector((seed * 2.3, seed * 4.1, 3))
    return lambda v: strength * max(0.0, min(1.0, 1.25 - v.z / reach + 0.9 * noise.fractal(v * 9 + off, 1.0, 2.0, 3)))


def carton(p, at, size=(0.38, 0.30, 0.28), turn=0, crush=0.0, flaps=None, slot="paper.kraft", tape=True, filled=0.0, seed=0, wet=0.0):
    """Cardboard box standing on its bottom. `crush`: how far the load above
    or damp made it buckle, in metres. `wet`: height the damp rose to. `flaps`: opening angles of the four flaps
    (left, right, front, back) or None when it is shut."""
    w, d, h = size
    t = 0.004
    n = 4

    def ring(hw, hd, z):
        return [(x, y, z) for x, y in
                ([(-hw + 2 * hw * i / n, -hd) for i in range(n)] + [(hw, -hd + 2 * hd * i / n) for i in range(n)]
                 + [(hw - 2 * hw * i / n, hd) for i in range(n)] + [(-hw, hd - 2 * hd * i / n) for i in range(n)])]
    off = Vector((seed * 5.1, seed * 2.7, 0))

    def buckle(v):
        k = v.z / h
        out = Vector((v.x / w * 2, v.y / d * 2, 0))
        belly = crush * math.sin(math.pi * min(1, k * 1.15)) * (0.7 + noise.noise(v * 6 + off))
        return Vector((v.x + out.x * belly * 0.7 + 0.35 * crush * noise.noise(v * 4 + off), v.y + out.y * belly * 0.7,
                       v.z - crush * 1.2 * k * (0.6 + 0.8 * noise.noise(Vector((v.x * 5, v.y * 5, 1)) + off))))
    with p.move(at, (0, 0, turn)):
        first = len(p.parts)
        hw, hd = w / 2, d / 2
        shell = [ring(hw, hd, 0), ring(hw, hd, h * 0.35), ring(hw, hd, h * 0.7), ring(hw, hd, h)]
        if flaps:
            shell += [ring(hw - t, hd - t, h), ring(hw - t, hd - t, h * 0.5)]
            p.loft(slot, shell, start=True, end=False, smooth=40)
            if filled < 1:
                p.box("paper.slate", (w - 2 * t, d - 2 * t, 0.004), (0, 0, h * 0.5), b=0, long=0)
            for (cx, cy, wide, deep, spin), a in zip(((-hw, 0, d, hw * 0.92, -90), (hw, 0, d, hw * 0.92, 90), (0, -hd, w, hd * 0.92, 0), (0, hd, w, hd * 0.92, 180)), flaps):
                if a is None:
                    continue
                with p.move((cx, cy, h), (0, 0, spin)):
                    flap = P.box(slot, (wide - 0.006, deep, t * 0.8), (0, deep / 2, 0), b=0, long=0, cell=0.12)
                    P.warp(flap, lambda v: v + Vector((0, 0, -0.25 * v.y * v.y / max(deep, 0.05) * rnd(0.9, 1.1))))
                    p.add(f.place(flap, rot=(a, 0, 0)))
        else:
            p.loft(slot, shell, start=True, end=True, smooth=40)
            p.add(marks("plastic.black", [((0, 0, h + 0.0006), (hw - 0.004, 0, 0), (0, 0.0012, 0))]))
        if tape:
            for s in (-1, 1):
                p.add(marks("paper.buff", [((0, s * (hd + 0.0012), h * 0.80), (-s * 0.026, 0, 0), (0, 0, h * 0.19))]))
        for ob in p.parts[first:]:
            P.warp(ob, buckle)
            if wet:
                P.sooty(ob, damp(wet, seed))


def cushion(p, slot, w, d, t, seed=0, corner=0.09, crown=0.012, hollow=0.012, wound=None, piping=True):
    """Stuffed pad lying on z = 0, its top toward +z. `wound`: (x, y, radius)
    where the cover burst and the foam comes out."""
    off = Vector((seed * 5.1, seed * 2.3, 1))

    def rim(inset):
        """Rounded plan with a few points along the sides."""
        pts = [Vector(q) for q in P.rrect(w - 2 * inset, d - 2 * inset, max(0.012, corner - inset), 3)]
        out = []
        for i, q in enumerate(pts):
            out.append(q)
            if i % 4 == 3:
                out += [q.lerp(pts[(i + 1) % len(pts)], k / 3) for k in (1, 2)]
        return out

    def top(x, y):
        k = max(0.0, 1 - (2 * x / w) ** 2) * max(0.0, 1 - (2 * y / d) ** 2)
        z = t * 0.84 + (t * 0.16 + crown) * k ** 0.45 - hollow * math.exp(-((x + 0.02) / (w * 0.25)) ** 2 - ((y - 0.02) / (d * 0.27)) ** 2)
        return z + 0.0045 * noise.fractal(Vector((x * 11, y * 11, 0)) + off, 1.0, 2.0, 3)
    bm = bmesh.new()
    loops = []
    for inset, z in ((0.014, 0.0), (0.003, t * 0.16), (0.0, t * 0.48), (0.003, t * 0.74)):
        loops.append([bm.verts.new((x * (1 + 0.012 * noise.noise(Vector((x * 14, y * 14, z * 30)) + off)), y, z)) for x, y in rim(inset)])
    edge = rim(0.013)
    for s in (1.0, 0.80, 0.56, 0.30):
        loops.append([bm.verts.new((x * s, y * s, top(x * s, y * s))) for x, y in edge])
    n = len(edge)
    for A, B in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    hub = bm.verts.new((0, 0, top(0, 0)))
    for i in range(n):
        bm.faces.new((loops[-1][i], loops[-1][(i + 1) % n], hub))
    bm.faces.new(loops[0][::-1])
    ob = p.add(raw(slot, bm, 80))
    if piping:
        for z in (t * 0.80, 0.006):
            P.worn(p.sweep(slot, [(x, y, z + 0.003) for x, y in rim(0.004)], P.disc(0.0042, 4), closed=True, smooth=80), 0.22)
    if wound:
        burst(p, slot, *wound, top, seed)
    return ob


def burst(p, slot, x, y, r, top, seed=0):
    """Rip in a stretched cover: two lips that curl away from the old foam."""
    off = Vector((seed * 2.9, seed * 7.1, 4))
    lean = seed * 0.9

    def spot(a, k):
        c, s = math.cos(a), math.sin(a)
        wide = 0.62 * abs(s) ** 0.6 * (1 + 0.8 * noise.noise(Vector((c * 2.2, s, 0)) + off))
        u, v = c * r * 2.1 * k, math.copysign(wide, s) * r * k + 0.35 * r * math.sin(c * 2.4)
        u, v = x + u * math.cos(lean) - v * math.sin(lean), y + u * math.sin(lean) + v * math.cos(lean)
        lump = 0.55 + 0.9 * noise.noise(Vector((u * 60, v * 60, 0)) + off)
        return Vector((u, v, top(u, v) + r * 0.22 * max(0.0, 1 - k * k) ** 0.6 * lump + (0.0008 if k < 0.99 else -0.004)))
    sides = 16
    bm = bmesh.new()
    loops = [[bm.verts.new(spot(math.tau * (j + 0.5 * (i % 2)) / sides, k)) for j in range(sides)] for i, k in enumerate((1.0, 0.66, 0.3))]
    hub = bm.verts.new(spot(0, 0))
    for A, B in zip(loops, loops[1:]):
        for j in range(sides):
            bm.faces.new((A[j], A[(j + 1) % sides], B[(j + 1) % sides], B[j]))
    for j in range(sides):
        bm.faces.new((loops[-1][j], loops[-1][(j + 1) % sides], hub))
    foam = p.add(raw("linen.foam", bm, 50))
    P.sooty(foam, lambda v: 0.35 + 0.9 * noise.noise(v * 45 + off))
    # Lips with two faces, higher in the middle of the rip.
    bm = bmesh.new()
    for side in (0, math.pi):
        rows = []
        for i in range(8):
            a = side + math.pi * (0.04 + 0.92 * i / 7)
            q = spot(a, 1.0) + Vector((0, 0, 0.005))
            out = (spot(a, 1.12) - spot(a, 0.88)) * Vector((1, 1, 0))
            across = Vector((-math.sin(lean), math.cos(lean), 0)) * (1 if side == 0 else -1)
            out = (out.normalized() * 0.4 + across).normalized()
            h = r * math.sin(math.pi * (i + 0.5) / 8) * rnd(0.22, 0.5)
            rows.append((q, q + out * h * 0.55 + Vector((0, 0, h * 0.75)), q + out * h * 1.3 + Vector((0, 0, h * 0.55))))
        for shift, flip in ((0.0, False), (0.0014, True)):
            grid = [[bm.verts.new(q - Vector((0, 0, shift))) for q in row] for row in rows]
            for A, B in zip(grid, grid[1:]):
                for j in range(2):
                    face = (A[j], A[j + 1], B[j + 1], B[j])
                    bm.faces.new(face[::-1] if flip else face)
    p.add(raw(slot, bm, 80))


def crumple(slot, r, at=(0, 0, 0), seed=0, triangles=90, flat=(1, 1, 0.8), smooth=25):
    """Balled paper, gauze or rag."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    off = Vector((seed * 3.3, seed * 1.1, seed * 2.7))
    for v in bm.verts:
        k = 1 - 0.75 * abs(noise.noise(v.co * 1.9 + off)) - 0.35 * abs(noise.noise(v.co * 4.5 + off))
        v.co = Vector([v.co[i] * flat[i] for i in range(3)]) * r * k * 1.25
    ob = raw(slot, bm)
    f.decimate(ob, triangles)
    f.shade(ob, smooth)
    return f.place(P.grain_uv(ob), at, (rnd(0, 360), rnd(0, 40), rnd(0, 360)))
