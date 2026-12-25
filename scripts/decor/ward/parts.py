# Common ground of the hospital kit, on top of forge.py: palette, drawing
# helpers, fittings (castors, straps, screws...) and the finishing pass.
#
# A prop is drawn through a `Prop`: every call adds one part, `move()` places a
# whole group (a door on its hinge, a drawer pulled out), `done()` joins and
# finishes. UVs are laid out in the local frame of each part, before it is
# placed: the grain follows a plank wherever it ends up.
import bpy, bmesh, math, os, sys, random
from contextlib import contextmanager
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import forge as f

TAU = math.tau
rnd = random.uniform

# ------------------------------------------------------------------- palette
# slot: linear tint, roughness, metres covered by one texture repeat. The
# chipped "painted" set suits tubes and frames; large enamelled panels use the
# glaze of "ceramic", sheet metal the scratches of "plastic".
PALETTE = {
    "painted.cream": ((0.74, 0.67, 0.49), 0.5, 0.6),
    "painted.green": ((0.30, 0.45, 0.37), 0.5, 0.6),
    "painted.white": ((0.80, 0.79, 0.71), 0.45, 0.6),
    "painted.grey": ((0.34, 0.37, 0.36), 0.55, 0.6),
    "painted.dark": ((0.085, 0.09, 0.09), 0.5, 0.6),
    "painted.red": ((0.48, 0.045, 0.03), 0.5, 0.6),
    "painted.yellow": ((0.66, 0.38, 0.06), 0.55, 0.6),
    "painted.blue": ((0.10, 0.19, 0.30), 0.55, 0.6),
    "steel": ((0.86, 0.87, 0.86), 0.38, 1.0),
    "steel.zinc": ((0.52, 0.56, 0.58), 0.5, 1.0),
    "metal": ((0.62, 0.66, 0.68), 0.6, 1.2),
    "iron": ((1, 1, 1), 0.65, 0.5),
    "rust": ((1, 1, 1), 0.9, 0.6),
    "brass": ((1, 1, 1), 0.4, 0.4),
    "linen": ((1, 1, 1), 0.95, 0.8),
    "linen.body": ((0.88, 0.86, 0.80), 0.95, 0.8),
    "linen.green": ((0.34, 0.47, 0.40), 0.95, 0.8),
    "ticking": ((1, 1, 1), 0.95, 0.6),
    "leather.black": ((0.105, 0.10, 0.097), 0.5, 0.5),
    "leather.brown": ((0.27, 0.135, 0.085), 0.55, 0.5),
    "leather.green": ((0.17, 0.25, 0.20), 0.5, 0.5),
    "linen.blue": ((0.12, 0.19, 0.34), 0.95, 0.8),
    # Webbing of belts and handles, darkened by hands.
    "linen.webbing": ((0.30, 0.265, 0.19), 0.95, 0.8),
    "linen.char": ((0.07, 0.06, 0.055), 0.95, 0.8),
    # Burnt skin: the cracks of the leather set, ash where it is rubbed.
    "leather.char": ((0.085, 0.072, 0.066), 0.9, 0.5),
    "burlap": ((1, 1, 1), 0.95, 0.5),
    "burlap.canvas": ((1.0, 0.98, 0.92), 0.95, 0.5),
    "ceramic": ((1, 1, 1), 0.2, 0.8),
    "ceramic.white": ((0.92, 0.92, 0.87), 0.35, 0.8),
    "ceramic.cream": ((0.98, 0.87, 0.64), 0.35, 0.8),
    "ceramic.green": ((0.38, 0.56, 0.46), 0.35, 0.8),
    "ceramic.ice": ((0.62, 0.69, 0.72), 0.4, 0.8),
    # Still black water: only the gloss of the glaze is left.
    "ceramic.water": ((0.030, 0.034, 0.024), 0.1, 0.8),
    "plaster": ((1, 1, 1), 0.95, 2.0),
    "plaster.lag": ((0.90, 0.90, 0.94), 0.95, 2.0),
    "plaster.ash": ((0.44, 0.46, 0.58), 0.95, 2.0),
    "concrete": ((1, 1, 1), 0.95, 2.0),
    # The concrete set is brown: this tint takes it back to grey.
    "concrete.grey": ((0.56, 0.72, 1.0), 0.95, 2.0),
    "concrete.fire": ((0.66, 0.60, 0.54), 0.95, 2.0),
    # Dead skin: the soft mottling of the plastic set, with a livid tint.
    "plastic.skin": ((0.64, 0.585, 0.60), 0.5, 0.5),
    "bone": ((1, 1, 1), 0.7, 0.3),
    "wood": ((0.85, 0.72, 0.56), 0.8, 1.2),
    "oldwood": ((1, 1, 1), 0.9, 1.0),
    "varnish": ((1, 1, 1), 0.45, 1.0),
    "rubber": ((0.55, 0.55, 0.55), 0.8, 0.5),
    "rubber.red": ((1.0, 0.36, 0.22), 0.7, 0.5),
    "plastic.black": ((0.05, 0.05, 0.05), 0.5, 0.5),
    "plastic.cream": ((0.88, 0.77, 0.56), 0.5, 0.5),
    "plastic.grey": ((0.36, 0.38, 0.40), 0.55, 0.5),
    "plastic.red": ((0.62, 0.050, 0.035), 0.45, 0.5),
    "plastic.zinc": ((0.50, 0.535, 0.55), 0.45, 0.5),
    "plastic.orange": ((0.95, 0.30, 0.06), 0.5, 0.5),
    "plastic.green": ((0.16, 0.33, 0.28), 0.5, 0.5),
    "paper": ((1, 1, 1), 0.95, 0.4),
    "paper.card": ((0.72, 0.52, 0.32), 0.95, 0.4),
    "glass": ((0.75, 0.82, 0.78), 0.12, 0.5),
    "glass.amber": ((0.42, 0.17, 0.03), 0.15, 0.5),
    "glass.film": ((0.05, 0.065, 0.075), 0.2, 0.5),
    "bulb": ((1.0, 0.95, 0.86), 0.4, 1.0),
}


def M(slot):
    tint, rough, tile = PALETTE[slot]
    base = slot.split(".")[0]
    return f.mat(slot, tint, rough, tile=tile, glow=3.0 if base in ("bulb", "opal") else 0.0,
                 alpha=0.34 if base == "glass" else 1.0)


# ----------------------------------------------------------------- UV layouts
def _uv_layer(me):
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    return me.uv_layers.new(name="uv").data


def grain_uv(ob, long=None):
    """Box projection in metres with v along the longest axis of the part."""
    me = ob.data
    co = [v.co for v in me.vertices]
    if long is None:
        size = [max(c[i] for c in co) - min(c[i] for c in co) for i in range(3)]
        long = max(range(3), key=lambda i: size[i])
    uv = _uv_layer(me)
    du, dv = random.random(), random.random()
    for p in me.polygons:
        ax = max(range(3), key=lambda i: abs(p.normal[i]))
        a, b = [i for i in range(3) if i != ax]
        if a == long:
            a, b = b, a
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            uv[li].uv = (c[a] + du, c[b] + dv)
    return ob


def wide_uv(ob, k=0.55):
    """Stretch the texture of a large sheet, whose stains would repeat."""
    for d in ob.data.uv_layers[0].data:
        d.uv = d.uv * k
    return ob


def wrap_uv(ob):
    """Cylindrical layout around Z; flat ends are projected from above."""
    me = ob.data
    co = [v.co for v in me.vertices]
    radius = sum(math.hypot(c.x, c.y) for c in co) / max(1, len(co))
    uv = _uv_layer(me)
    du, dv = random.random(), random.random()
    for p in me.polygons:
        flat = abs(p.normal.z) > 0.8
        base = math.atan2(p.center.y, p.center.x)
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            if flat:
                uv[li].uv = (c.x + du, c.y + dv)
                continue
            a = math.atan2(c.y, c.x) if math.hypot(c.x, c.y) > 1e-5 else base
            a = base + (a - base + math.pi) % TAU - math.pi
            uv[li].uv = (a * radius + du, c.z + dv)
    return ob


# ------------------------------------------------------------------ outlines
def arc(r, a0, a1, n, at=(0, 0)):
    return [(at[0] + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             at[1] + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


def disc(r, n=12, at=(0, 0)):
    return arc(r, 0, 360 - 360 / n, n - 1, at)


def rrect(w, h, r=0.01, n=3, at=(0, 0)):
    """Rounded rectangle, counter-clockwise."""
    x, y = w / 2 - r, h / 2 - r
    out = []
    for cx, cy, a in ((x, y, 0), (-x, y, 90), (-x, -y, 180), (x, -y, 270)):
        out += arc(r, a, a + 90, n, (at[0] + cx, at[1] + cy)) if r > 0 else [(at[0] + cx, at[1] + cy)]
    return out


def spline(points, steps=6, closed=False):
    """Catmull-Rom curve through the points."""
    p = [Vector(q) for q in points]
    n = len(p)
    out = []
    for i in range(n if closed else n - 1):
        a = p[(i - 1) % n] if closed or i else p[0] * 2 - p[1]
        b, c = p[i], p[(i + 1) % n]
        d = p[(i + 2) % n] if closed or i < n - 2 else p[-1] * 2 - p[-2]
        for k in range(steps):
            t = k / steps
            out.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                              + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed:
        out.append(p[-1])
    return out


def sagging(a, b, drop, n=8):
    """A cable hanging between two points."""
    a, b = Vector(a), Vector(b)
    return [a.lerp(b, i / n) - Vector((0, 0, drop * 4 * (i / n) * (1 - i / n))) for i in range(n + 1)]


# -------------------------------------------------------------------- shapes
def box(slot, size, at=(0, 0, 0), rot=(0, 0, 0), b=0.003, segments=2, long=None, cell=0):
    ob = f.box(M(slot), size, b=b, segments=segments)
    if cell:
        f.dense(ob, cell)
    return f.place(grain_uv(ob, long), at, rot)


def plate(slot, outline, depth, at=(0, 0, 0), rot=(0, 0, 0), b=0.002, segments=1, holes=(), long=None):
    """An (x, z) outline cut out of a sheet of the given thickness along y."""
    ob = f.prism(M(slot), outline, depth, b=b, segments=segments, holes=holes)
    return f.place(grain_uv(ob, long), at, rot)


def turn(slot, profile, sides=16, at=(0, 0, 0), rot=(0, 0, 0), smooth=40, arc=360):
    return f.place(wrap_uv(f.lathe(M(slot), profile, sides, smooth=smooth, arc=arc)), at, rot)


def rod(slot, r, h, at=(0, 0, 0), rot=(0, 0, 0), sides=12, b=0.002, r2=None):
    """Cylinder standing on its base."""
    r2 = r if r2 is None else r2
    b = min(b, r * 0.4, h * 0.4)
    outline = [(0, 0), (r - b, 0), (r, b), (r2, h - b), (r2 - b, h), (0, h)]
    if b <= 0:
        outline = [(0, 0), (r, 0), (r2, h), (0, h)]
    return turn(slot, outline, sides, at, rot, 35)


def sweep(slot, path, profile, closed=False, up=None, caps=True, smooth=40, scales=None):
    """Extrude a closed 2D profile along a path with true mitred corners.
    Profile axes: first = `up` (projected), second = up × direction."""
    pts = [Vector(p) for p in path]
    keep = [pts[0]]
    for p in pts[1:]:
        if (p - keep[-1]).length > 1e-6:
            keep.append(p)
    pts = keep
    n = len(pts)
    count = n if closed else n - 1
    dirs = [(pts[(i + 1) % n] - pts[i]).normalized() for i in range(count)]
    ref = Vector(up) if up else Vector((0, 0, 1))
    if abs(ref.normalized().dot(dirs[0])) > 0.98:
        ref = Vector((0, 1, 0)) if abs(dirs[0].y) < 0.9 else Vector((1, 0, 0))
    normal = (ref - dirs[0] * ref.dot(dirs[0])).normalized()
    frames = [normal]
    for a, b in zip(dirs, dirs[1:]):
        normal = a.rotation_difference(b) @ normal
        frames.append(normal)
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("uv")
    rings, run = [], [0.0]
    for i, p in enumerate(pts):
        into = dirs[i - 1] if i or closed else dirs[0]
        out = dirs[i] if i < count else dirs[-1]
        k = (i - 1) % count if i or closed else 0
        nrm, d = frames[k], into
        side = nrm.cross(d)
        mitre = into + out
        mitre = mitre.normalized() if mitre.length > 0.05 else d
        s = scales[i] if scales else 1.0
        ring = []
        for x, y in profile:
            q = nrm * (x * s) + side * (y * s)
            q -= d * (q.dot(mitre) / max(0.25, d.dot(mitre)))
            ring.append(bm.verts.new(p + q))
        rings.append(ring)
        if i:
            run.append(run[-1] + (p - pts[i - 1]).length)
    if closed:
        run.append(run[-1] + (pts[0] - pts[-1]).length)
    m = len(profile)
    girth = [0.0]
    for j in range(m):
        a, b = profile[j], profile[(j + 1) % m]
        girth.append(girth[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    du, dv = random.random(), random.random()
    for i in range(count):
        A, C = rings[i], rings[(i + 1) % n]
        for j in range(m):
            k = (j + 1) % m
            face = bm.faces.new((A[j], A[k], C[k], C[j]))
            for loop, uv in zip(face.loops, ((girth[j], run[i]), (girth[j + 1], run[i]),
                                             (girth[j + 1], run[i + 1]), (girth[j], run[i + 1]))):
                loop[layer].uv = (uv[0] + du, uv[1] + dv)
    if caps and not closed:
        for ring in (rings[0][::-1], rings[-1]):
            face = bm.faces.new(ring)
            for loop, (x, y) in zip(face.loops, profile):
                loop[layer].uv = (x + du, y + dv)
    return f.from_bm(bm, "sweep", M(slot), smooth)


def tube(slot, path, r=0.012, sides=8, closed=False, bend=0.0, scales=None, steps=4, ends=False):
    """Round pipe. `bend`: fillet radius of the corners. `ends`: chamfered."""
    pts = [Vector(p) for p in path]
    if bend:
        pts = f.rounded(pts, bend, closed, steps)
    if not closed and not scales:
        # Rings close to the ends keep the contact shadow of a joint local.
        first, last = pts[1] - pts[0], pts[-2] - pts[-1]
        if last.length > 5 * r:
            pts.insert(len(pts) - 1, pts[-1] + last.normalized() * 1.4 * r)
        if first.length > 5 * r:
            pts.insert(1, pts[0] + first.normalized() * 1.4 * r)
        if ends:
            d0, d1 = first.normalized() * r * 0.35, last.normalized() * r * 0.35
            pts = [pts[0], pts[0] + d0, *pts[1:-1], pts[-1] + d1, pts[-1]]
            scales = [0.68, *[1.0] * (len(pts) - 2), 0.68]
    return worn(sweep(slot, pts, disc(r, sides), closed, smooth=60 if sides > 5 else 100, scales=scales),
                max(0.05, min(0.45, 0.0035 / r)))


def loft(slot, rings, start=True, end=True, smooth=45, closed=True):
    """Skin over rings of points of equal length (basins, housings, limbs)."""
    bm = bmesh.new()
    loops = [[bm.verts.new(q) for q in ring] for ring in rings]
    n = len(loops[0])
    for A, B in zip(loops, loops[1:]):
        for i in range(n if closed else n - 1):
            bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    if start:
        bm.faces.new(loops[0][::-1])
    if end:
        bm.faces.new(loops[-1])
    return grain_uv(f.from_bm(bm, "loft", M(slot), smooth))


def ball(slot, r, at=(0, 0, 0), sides=10, squash=1.0, rot=(0, 0, 0)):
    n = max(4, sides // 2)
    return turn(slot, [(r * math.sin(math.pi * i / n), -r * squash * math.cos(math.pi * i / n))
                       for i in range(n + 1)], sides, at, rot, 60)


def grid(slot, w, h, nx, ny, fn=None, smooth=180):
    """Open sheet on the ground plane; fn(x, y) -> position. UVs keep the flat
    layout, so a cloth or a crumpled page carries its texture with it."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("uv")
    flat = [[(w * (i / nx - 0.5), h * (j / ny - 0.5)) for i in range(nx + 1)] for j in range(ny + 1)]
    vs = [[bm.verts.new(fn(x, y) if fn else (x, y, 0)) for x, y in row] for row in flat]
    du, dv = random.random(), random.random()
    for j in range(ny):
        for i in range(nx):
            ids = ((j, i), (j, i + 1), (j + 1, i + 1), (j + 1, i))
            face = bm.faces.new([vs[a][b] for a, b in ids])
            face.smooth = True
            for loop, (a, b) in zip(face.loops, ids):
                loop[layer].uv = (flat[a][b][0] + du, flat[a][b][1] + dv)
    me = bpy.data.meshes.new("grid")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M(slot))
    ob = f.link(bpy.data.objects.new("grid", me))
    if smooth < 180:
        f.shade(ob, smooth)
    return ob


def shatter(slot, outline, hub, cuts, thick=0.004, gone=(), rings=0.55, tilt=1.2):
    """A cracked pane: shards running from the blow at `hub` to the outline
    (x, z). `gone`: indices of the shards that fell out."""
    n, hub = len(outline), Vector(hub)
    marks = sorted(random.sample(range(n), min(cuts, n)))
    out = []
    for k, a in enumerate(marks):
        b = marks[(k + 1) % len(marks)]
        rim = [Vector(outline[(a + i) % n]) for i in range((b - a) % n + 1)]
        q = rnd(rings - 0.2, rings + 0.2)
        inner = [hub.lerp(rim[-1], q), hub.lerp(rim[0], q)]
        for part, poly in ((2 * k, [hub, inner[1], inner[0]]), (2 * k + 1, [*rim, *inner])):
            if part in gone:
                continue
            c = sum(poly, Vector((0, 0))) / len(poly)
            poly = [(c + (p - c) * (1 - 0.0012 / max(0.02, (p - c).length))) - c for p in poly]
            out.append(plate(slot, [tuple(p) for p in poly], thick, (c.x, 0, c.y), (rnd(-tilt, tilt), 0, rnd(-tilt, tilt)), b=0))
    return out


def warp(ob, fn):
    """Move every vertex: fn(position) -> position."""
    for v in ob.data.vertices:
        v.co = fn(v.co.copy())
    ob.data.update()
    return ob


def dent(ob, at, radius, push):
    """Blow: a smooth hollow along the vector `push`."""
    at, push = Vector(at), Vector(push)
    for v in ob.data.vertices:
        d = (v.co - at).length / radius
        if d < 1:
            v.co += push * (1 - d * d) ** 2
    ob.data.update()
    return ob


def worn(ob, amount):
    """Wear of a part (0..1, or fn(position)) instead of the one read from
    its edges."""
    a = ob.data.attributes.get("worn") or ob.data.attributes.new("worn", "FLOAT", "POINT")
    a.data.foreach_set("value", [amount(v.co) if callable(amount) else amount for v in ob.data.vertices])
    return ob


def bloody(ob, fn):
    """Mask of a part, kept through joins. The game reads it as blood on every
    surface of the hospital: never use it for soot or damp."""
    return f.set_mask(ob, fn)


def sooty(ob, fn):
    """Soot, grease or damp: goes to the dirt channel, never seen as blood."""
    a = ob.data.attributes.get("grime") or ob.data.attributes.new("grime", "FLOAT", "POINT")
    a.data.foreach_set("value", [max(0.0, min(1.0, fn(v.co))) for v in ob.data.vertices])
    return ob


def blot(centre, radius, seed=0, soft=0.35, scale=5.0, stretch=(1, 1, 1)):
    """Irregular puddle for bloody(): 1 inside, ragged border."""
    c, off = Vector(centre), Vector((seed * 3.7, seed * 1.3, seed * 7.1))

    def value(p):
        d = Vector([(p[i] - c[i]) / stretch[i] for i in range(3)]).length / radius
        d += 0.45 * noise.fractal(Vector(p) * scale + off, 1.0, 2.0, 3)
        return max(0.0, min(1.0, (1 + soft - d) / soft))
    return value


def text(slot, words, size, at=(0, 0, 0), rot=(90, 0, 0), depth=0.0, res=2):
    """Printed or embossed letters, centred, reading along +x, facing -y."""
    c = bpy.data.curves.new("text", "FONT")
    c.body, c.size, c.extrude, c.resolution_u = words, size, depth / 2, res
    c.align_x, c.align_y = "CENTER", "CENTER"
    tmp = f.link(bpy.data.objects.new("text", c))
    me = bpy.data.meshes.new_from_object(tmp)
    bpy.data.objects.remove(tmp)
    me.materials.clear()
    me.materials.append(M(slot))
    ob = f.link(bpy.data.objects.new("text", me))
    return f.place(grain_uv(f.shade(ob, 30)), at, rot)


# ---------------------------------------------------------------------- prop
class Prop:
    """Parts of one prop. `against`: "wall" (back at y = 0) or "ceiling"."""

    def __init__(self, name, against=None):
        self.name, self.against, self.parts = name, against, []

    def add(self, ob):
        self.parts += ob if isinstance(ob, (list, tuple)) else [ob]
        return ob

    @contextmanager
    def move(self, at=(0, 0, 0), rot=(0, 0, 0), scale=1):
        first = len(self.parts)
        yield
        for ob in self.parts[first:]:
            f.place(ob, at, rot, scale)

    def box(self, *a, **k):
        return self.add(box(*a, **k))

    def plate(self, *a, **k):
        return self.add(plate(*a, **k))

    def turn(self, *a, **k):
        return self.add(turn(*a, **k))

    def rod(self, *a, **k):
        return self.add(rod(*a, **k))

    def tube(self, *a, **k):
        return self.add(tube(*a, **k))

    def sweep(self, *a, **k):
        return self.add(sweep(*a, **k))

    def loft(self, *a, **k):
        return self.add(loft(*a, **k))

    def ball(self, *a, **k):
        return self.add(ball(*a, **k))

    def grid(self, *a, **k):
        return self.add(grid(*a, **k))

    def text(self, *a, **k):
        return self.add(text(*a, **k))

    def shatter(self, *a, **k):
        return self.add(shatter(*a, **k))

    def screws(self, slot, points, normal=(0, -1, 0), r=0.004):
        """Round heads; `normal`: direction they stick out to. Smooth shading
        makes a dome of a flat cone, real domes are for the big rivets."""
        q = Vector(normal).to_track_quat("Z", "Y").to_euler()
        rot = [math.degrees(a) for a in q]
        dome = [(r, 0), (0, r * 0.5)] if r < 0.007 else [(r, 0), (r * 0.72, r * 0.42), (0, r * 0.58)]
        for at in points:
            self.add(worn(turn(slot, dome, 6, at, rot, 80), 0.6))

    def castor(self, at, r=0.045, top=0.14, frame="painted.dark", yaw=None, tyre="rubber"):
        """Swivel castor: `at` on the floor under the stem, `top` = its height."""
        w = r * 0.5
        with self.move(at, (0, 0, rnd(-180, 180) if yaw is None else yaw)):
            y = r * 0.42
            # A wheel under 6 cm is never more than a few pixels wide.
            large = r > 0.03
            tread = [(r * 0.94, -w / 2), (r, 0), (r * 0.94, w / 2)] if large else [(r, -w * 0.4), (r, w * 0.4)]
            hub = [(r * 0.62, w * 0.3), (r * 0.2, w * 0.4), (r * 0.16, w * 0.9), (0, w * 0.92)] if large else [(r * 0.62, w * 0.3), (0, w * 0.6)]
            self.turn(tyre, [(r * 0.6, -w * 0.42), *tread, (r * 0.6, w * 0.42)], 12 if r > 0.04 else 10, (0, y, r), (0, 90, 0), 70)
            for s in (-90, 90):
                self.turn(frame, hub, 6, (0, y, r), (0, s, 0), 40)
            crown = r * 2.12
            for s in (-1, 1):
                self.plate(frame, [(-r * 0.2, -r * 0.18), (r * 0.2, -r * 0.18), (r * 0.52, r * 1.12), (-r * 0.36, r * 1.12)],
                           0.0028, (s * w * 0.72, y, r), (0, 0, -90), b=0)
            self.box(frame, (w * 1.62, r * 0.95, 0.004), (0, r * 0.2, crown), b=0)
            self.tube(frame, [(0, 0, crown), (0, 0, max(crown + 0.01, top))], r * 0.2, 6)

    def strap(self, slot, path, width=0.045, thick=0.003, up=(0, 0, 1), smooth=0):
        pts = spline(path, smooth) if smooth else path
        w, t = width / 2, thick / 2
        return self.add(sweep(slot, pts, [(-t, -w), (t, -w), (t, w), (-t, w)], up=up, smooth=50))

    def buckle(self, at, rot=(0, 0, 0), w=0.055, h=0.045, slot="steel"):
        """Roller buckle lying in the xy plane, strap running along y."""
        with self.move(at, rot):
            self.tube(slot, [(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)],
                      0.0022, 5, closed=True)
            self.tube(slot, [(0, -h / 2, 0.002), (0, h * 0.62, 0.004)], 0.0017, 4)

    def done(self, ao=0.5, ground=True):
        ob = join(self.parts, self.name)
        cull(ob, ground and self.against != "ceiling", self.against)
        return finish(ob, self.name, ao, ground and self.against != "ceiling", self.against)


# -------------------------------------------------------------------- finish
def fan(n):
    """Directions spread over the upper hemisphere."""
    out = []
    for i in range(n):
        z = (i + 0.5) / n
        r, a = math.sqrt(1 - z * z), i * 2.39996
        out.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    return out


FAN = fan(28)
# Slots that the game draws from both sides.
THIN = ("linen", "burlap", "cloth", "paper")


def thin(material):
    return material.name.split(".")[0] in THIN


def in_sight(at, normal, bvhs, ground=True, against=None):
    """Can anything three metres away see this point of a surface?"""
    q = normal.to_track_quat("Z", "Y")
    for d in FAN:
        d = q @ d
        if (ground and at.z + d.z * 3 < 0) or (against == "wall" and at.y + d.y * 3 > 0) or (against == "ceiling" and at.z + d.z * 3 > 0):
            continue
        if all(b.ray_cast(at, d, 3.0)[0] is None for b in bvhs):
            return True
    return False


def ribbon(slot, points, ups, width, thick):
    """Tape along `points`, each with the direction its face looks to. Face and
    edges only: it lies on something, or is of a cloth drawn from both sides."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("uv")
    rows, run = [], 0.0
    for i, (q, up) in enumerate(zip(points, ups)):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = up.cross(d).normalized() * width / 2
        run += (q - points[i - 1]).length if i else 0
        rows.append((run, [bm.verts.new(q + side * s + up * t) for s, t in ((-1, -thick), (-1, thick), (1, thick), (1, -thick))]))
    for (ra, A), (rb, B) in zip(rows, rows[1:]):
        for k, (u0, u1) in enumerate(((0, thick), (thick, width), (width, width + thick))):
            face = bm.faces.new((A[k], A[k + 1], B[k + 1], B[k]))
            for loop, uv in zip(face.loops, ((u0, ra), (u1, ra), (u1, rb), (u0, rb))):
                loop[layer].uv = uv
    ob = f.from_bm(bm, "ribbon", M(slot), 50)
    facing = 0.0
    for g in ob.data.polygons:
        i = min(range(len(points)), key=lambda k: (points[k] - g.center).length_squared)
        facing += g.normal.dot(ups[i]) * g.area
    if facing < 0:
        ob.data.flip_normals()
    return ob


def outward(ob, toward):
    """Show the right side of an open sheet: Blender can only guess it.
    `toward`: a direction, or a function of the face centre giving one."""
    fn = toward if callable(toward) else lambda _: Vector(toward)
    if sum(g.normal.dot(fn(g.center)) * g.area for g in ob.data.polygons) < 0:
        ob.data.flip_normals()
    return ob


def keep_faces(ob, keep):
    """Drop the other faces without disturbing the normals of these."""
    me = ob.data
    faces = [me.polygons[i] for i in keep]
    loops = [li for p in faces for li in p.loop_indices]
    used = sorted({i for p in faces for i in p.vertices})
    order = {i: k for k, i in enumerate(used)}
    out = bpy.data.meshes.new(me.name)
    out.from_pydata([me.vertices[i].co for i in used], [], [[order[i] for i in p.vertices] for p in faces])
    for m in me.materials:
        out.materials.append(m)
    out.polygons.foreach_set("material_index", [p.material_index for p in faces])
    out.polygons.foreach_set("use_smooth", [True] * len(faces))
    old, new = me.uv_layers[0].data, out.uv_layers.new(name="uv").data
    for li, d in zip(loops, new):
        d.uv = old[li].uv
    for name in ("mask", "worn", "grime"):
        a = me.attributes.get(name)
        if a:
            values = [a.data[i].value for i in used]
            out.attributes.new(name, "FLOAT", "POINT").data.foreach_set("value", values)
    out.normals_split_custom_set([me.corner_normals[li].vector for li in loops])
    ob.data = out
    bpy.data.meshes.remove(me)
    return ob


def cull(ob, ground=True, against=None, largest=0.02):
    """Remove the small faces nothing can ever see: inside other parts, under a
    sheet, against the floor. Large ones stay, they close the shadows."""
    me = ob.data
    clear = {i for i, m in enumerate(me.materials) if m.name.startswith("glass")}
    double = {i for i, m in enumerate(me.materials) if thin(m)}
    solid = [p for p in me.polygons if p.material_index not in clear]
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices[:] for p in solid])
    seen, corners = [], set()
    for p in me.polygons:
        ok = p.area > largest
        for n in (p.normal, -p.normal) if p.material_index in double else (p.normal,):
            ok = ok or in_sight(p.center + n * 0.0006, n, [bvh], ground, against)
            if not ok and p.area > 0.0006:
                ok = any(in_sight(p.center.lerp(me.vertices[i].co, 0.75) + n * 0.0006, n, [bvh], ground, against) for i in p.vertices)
        seen.append(ok)
        if ok:
            corners.update(p.vertices)
    return keep_faces(ob, [i for i, p in enumerate(me.polygons) if seen[i] or any(v in corners for v in p.vertices)])


def join(parts, name="part"):
    """Join with clean normals: flat faces stay flat next to their bevels."""
    for ob in parts:
        if not ob.data.uv_layers:
            grain_uv(ob)
        if not ob.data.has_custom_normals:
            m = ob.modifiers.new("w", "WEIGHTED_NORMAL")
            m.keep_sharp = True
            f.apply(ob)
    return f.join(parts, name)


def _occlusion(ob, reach, ground, against, samples):
    """Forge's bake, with the wall or the ceiling a prop is fixed to."""
    scene = f._gpu()
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.world = scene.world or bpy.data.worlds.new("w")
    scene.world.light_settings.distance = reach
    hidden = [o for o in scene.objects if o is not ob and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    closers = []
    for wanted, at, rot in ((ground, (0, 0, -0.002), (0, 0, 0)), (against == "wall", (0, 0.002, 0), (90, 0, 0)),
                            (against == "ceiling", (0, 0, 0.002), (0, 0, 0))):
        if wanted:
            bm = bmesh.new()
            bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
            closers.append(f.place(f.from_bm(bm, "closer", None), at, rot))
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    scene.render.bake.target = "VERTEX_COLORS"
    bpy.ops.object.bake(type="AO")
    for o in closers:
        bpy.data.objects.remove(o)
    for o in hidden:
        o.hide_render = False


def finish(ob, name, ao=0.5, ground=True, against=None, samples=48):
    """Same vertex colours as forge.finish(), with three differences. Wear and
    dirt follow the real radius of an edge (5 mm: fully worn), so that a round
    tube or a fold of cloth is not one big worn edge. They belong to the narrow
    faces of a bevel, not to the wide ones next to it, which share its corners.
    Corners buried inside another part borrow the light of their face instead
    of blackening it."""
    ob.name = ob.data.name = name
    me = ob.data
    me.uv_layers.active_index = 0
    for a in list(me.color_attributes):
        me.color_attributes.remove(a)
    layer = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    me.color_attributes.active_color = layer
    me.color_attributes.render_color_index = 0
    _occlusion(ob, ao, ground, against, samples)
    wear, dirt = [0.0] * len(me.vertices), [0.0] * len(me.vertices)
    bm = bmesh.new()
    bm.from_mesh(me)
    region = list(range(len(bm.faces)))

    def root(i):
        while region[i] != i:
            region[i] = i = region[region[i]]
        return i
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a = e.calc_face_angle_signed(0.0)
        if abs(a) < 0.05:
            region[root(e.link_faces[0].index)] = root(e.link_faces[1].index)
            continue
        length = max(1e-6, e.calc_length())
        width = min(2 * g.calc_area() / length / (len(g.verts) - 2) for g in e.link_faces)
        k = 1.0 if abs(a) > 0.95 else min(1.0, 0.005 * abs(a) / max(width, 1e-5))
        side = wear if a > 0 else dirt
        for v in e.verts:
            side[v.index] = max(side[v.index], k)
    # Mean width of every flat area, whatever its triangulation.
    area, rim = {}, {}
    for g in bm.faces:
        k = root(g.index)
        area[k] = area.get(k, 0.0) + g.calc_area()
        for e in g.edges:
            if len(e.link_faces) != 2 or root(e.link_faces[0].index) != root(e.link_faces[1].index):
                rim[k] = rim.get(k, 0.0) + e.calc_length()
    width = [2 * area[root(i)] / max(rim.get(root(i), 1.0), 1e-6) for i in range(len(bm.faces))]
    bm.free()
    mask, even = me.attributes.get("mask"), me.attributes.get("worn")
    masks = [d.value for d in mask.data] if mask else None
    evens = [d.value for d in even.data] if even else None
    soot = me.attributes.get("grime")
    soot = [d.value for d in soot.data] if soot else [0.0] * len(me.vertices)
    data = me.color_attributes["Col"].data
    light = [c.color[0] for c in data]
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices[:] for p in me.polygons])
    for p in me.polygons:
        seen = [light[li] for li in p.loop_indices if light[li] > 0.12]
        if len(seen) == len(p.loop_indices):
            continue
        if not seen and p.area > 0.0004:
            q = p.normal.to_track_quat("Z", "Y")
            at = p.center + p.normal * 0.0006
            seen = [sum(bvh.ray_cast(at, q @ d, ao)[0] is None for d in FAN) / len(FAN)]
        for li in p.loop_indices:
            if seen and light[li] < 0.05:
                light[li] = 0.6 * sum(seen) / len(seen)
    # Corners that share a vertex and a normal share their light: the bake is
    # noisy, and every difference would split the vertex in the exported file.
    shared = {}
    for li, loop in enumerate(me.loops):
        n = me.corner_normals[li].vector
        shared.setdefault((loop.vertex_index, round(n.x * 12), round(n.y * 12), round(n.z * 12)), []).append(li)
    for group in shared.values():
        mean = sum(light[li] for li in group) / len(group)
        for li in group:
            light[li] = mean
    for p in me.polygons:
        narrow = max(0.1, min(1.0, (0.022 - width[p.index]) / 0.014))
        narrow = 1.0 if narrow > 0.55 else 0.1 if narrow < 0.2 else narrow
        for li in p.loop_indices:
            v, o = me.loops[li].vertex_index, light[li]
            w = evens[v] if evens and evens[v] else wear[v] * narrow
            data[li].color = (o, w * (0.35 + 0.65 * o), max(dirt[v] * 0.8 * narrow, (1 - o) ** 1.5, soot[v]), masks[v] if masks else 0.0)
    for name in ("mask", "worn", "grime"):
        if me.attributes.get(name):
            me.attributes.remove(me.attributes[name])
    return ob
