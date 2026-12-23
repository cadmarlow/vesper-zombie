# Stonework of the abbey: palette, lofts, arches, dressed masonry with real
# joints, breaks and the finishing of the vertex colours.
#
# Every architectural module keeps its origin on the floor at the centre of
# its bay, so arcade, clerestory and vaults of one bay share one transform.
# The side seen from the inside of the church looks toward -Y.
import math, os, random, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector, geometry

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import forge as f
import clay

TAU = math.pi * 2

# slot: tint (linear, multiplied with the texture), roughness, metres per tile
PALETTE = {
    "limestone": ((0.93, 0.9, 0.85), 0.93, 1.6),
    "limestone.soot": ((0.4, 0.38, 0.36), 0.95, 1.6),
    "limestone.moss": ((0.62, 0.7, 0.44), 0.96, 1.6),
    "limestone.pale": ((1.0, 0.99, 0.96), 0.9, 1.6),
    "limestone.dark": ((0.55, 0.55, 0.55), 0.92, 1.6),
    "masonry": ((0.9, 0.88, 0.84), 0.95, 2.4),
    "iron": ((0.5, 0.47, 0.44), 0.62, 0.5),
    "rust": ((0.8, 0.72, 0.66), 0.85, 0.6),
    "brass": ((0.75, 0.68, 0.55), 0.5, 0.4),
    "brass.bronze": ((0.36, 0.27, 0.17), 0.55, 0.4),
    "brass.green": ((0.24, 0.42, 0.34), 0.85, 0.4),
    # Organ metal: tin and lead, dull.
    "steel.pipe": ((0.42, 0.41, 0.38), 0.5, 1.0),
    "steel": ((0.6, 0.6, 0.6), 0.45, 1.0),
    "painted.yellow": ((0.62, 0.4, 0.06), 0.55, 0.6),
    "painted.grey": ((0.3, 0.32, 0.31), 0.6, 0.6),
    "oldwood": ((0.8, 0.76, 0.7), 0.92, 1.0),
    "oldwood.char": ((0.1, 0.095, 0.09), 0.95, 1.0),
    "wood": ((0.95, 0.78, 0.55), 0.85, 1.2),
    "varnish": ((0.8, 0.72, 0.62), 0.55, 1.0),
    "varnish.dark": ((0.5, 0.42, 0.36), 0.5, 1.0),
    "oldwood.oak": ((0.52, 0.4, 0.29), 0.85, 1.0),
    "linen": ((0.72, 0.68, 0.58), 0.95, 0.8),
    "burlap": ((0.62, 0.55, 0.44), 0.97, 0.5),
    "linen.rot": ((0.34, 0.27, 0.17), 0.97, 0.8),
    "burlap.rot": ((0.4, 0.345, 0.26), 0.97, 0.5),
    # Altar cloth, velvet of the confessional.
    "linen.altar": ((0.8, 0.75, 0.64), 0.95, 0.8),
    "linen.velvet": ((0.2, 0.035, 0.06), 0.98, 0.8),
    "burlap.rope": ((0.72, 0.6, 0.4), 0.95, 0.5),
    "leather": ((0.16, 0.09, 0.055), 0.7, 0.5),
    # Skin: the pale cracked hide of the library, tinted.
    "leather.skin": ((0.55, 0.45, 0.34), 0.62, 0.5),
    "leather.mummy": ((0.25, 0.145, 0.075), 0.7, 0.5),
    "leather.red": ((0.2, 0.045, 0.035), 0.75, 0.5),
    "leather.green": ((0.06, 0.09, 0.055), 0.75, 0.5),
    "leather.tan": ((0.3, 0.18, 0.09), 0.75, 0.5),
    "paper": ((0.72, 0.62, 0.45), 0.95, 0.4),
    "paper.burnt": ((0.12, 0.1, 0.085), 0.97, 0.4),
    "bone": ((0.86, 0.79, 0.66), 0.75, 0.3),
    "wax": ((0.98, 0.91, 0.74), 0.42, 0.3),
    "wax.tallow": ((0.72, 0.56, 0.34), 0.4, 0.3),
    "plaster.ash": ((0.42, 0.41, 0.4), 0.97, 2.0),
    "flesh": ((0.42, 0.33, 0.27), 0.6, 0.4),
    "bark": ((0.72, 0.68, 0.62), 0.95, 0.8),
    "mud": ((0.75, 0.7, 0.62), 0.9, 2.0),
    "rubber": ((0.3, 0.3, 0.3), 0.7, 0.5),
    "glass.red": ((0.35, 0.02, 0.02), 0.15, 1.0),
    "glass.blue": ((0.03, 0.08, 0.35), 0.15, 1.0),
    "glass.amber": ((0.5, 0.24, 0.03), 0.15, 1.0),
    "glass.green": ((0.05, 0.22, 0.1), 0.15, 1.0),
    "glass": ((0.35, 0.4, 0.36), 0.12, 1.0),
    "bulb": ((1.0, 0.62, 0.24), 0.4, 1.0),
    "bulb.electric": ((1.0, 0.8, 0.52), 0.3, 1.0),
}


def M(slot):
    tint, rough, tile = PALETTE[slot]
    base = slot.split(".")[0]
    return f.mat(slot, tint, rough, tile=tile, glow=8.0 if base == "bulb" else 0.0,
                 alpha=0.55 if base == "glass" else 1.0)


# --------------------------------------------------------------------- meshes
def face_floats(me, name):
    a = me.attributes.get(name)
    return a or me.attributes.new(name, "FLOAT", "FACE")


def build(verts, faces, material, uvs=None, smooth=None, tone=None, joint=None):
    """Mesh from raw data. `uvs`: one (u, v) per face corner. `tone`: how much
    darker each face is than its neighbours (0..1), so stones differ. `joint`:
    1 on mortar bands."""
    me = bpy.data.meshes.new("part")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(material)
    if uvs is not None:
        layer = me.uv_layers.new(name="uv")
        layer.data.foreach_set("uv", np.asarray(uvs, dtype=np.float32).ravel())
    if tone is not None:
        face_floats(me, "tone").data.foreach_set("value", np.asarray(tone, dtype=np.float32))
    if joint is not None:
        face_floats(me, "joint").data.foreach_set("value", np.asarray(joint, dtype=np.float32))
    me.update()
    ob = f.link(bpy.data.objects.new("part", me))
    if smooth is not None:
        f.shade(ob, smooth)
    return ob


def loft(material, rings, closed=True, cap=(False, False), smooth=40, tones=None, joints=(), flip=False, uv=(0, 0)):
    """Skin over rings of equally many points. Rings turn counter-clockwise
    seen from the end of the path. `tones` and `joints` are given per band."""
    n = len(rings[0])
    verts = [p for r in rings for p in r]
    P = np.array([tuple(p) for p in verts], dtype=float).reshape(len(rings), n, 3)
    around = np.linalg.norm(np.roll(P, -1, axis=1) - P, axis=2).mean(axis=0)
    u = np.concatenate([[0], np.cumsum(around)]) + uv[0]
    along = np.linalg.norm(P[1:] - P[:-1], axis=2).mean(axis=1)
    v = np.concatenate([[0], np.cumsum(along)]) + uv[1]
    faces, uvs, tone, joint = [], [], [], []
    m = n if closed else n - 1
    for i in range(len(rings) - 1):
        a, c = i * n, (i + 1) * n
        for j in range(m):
            k = (j + 1) % n
            quad = [(a + j, u[j], v[i]), (a + k, u[j + 1], v[i]), (c + k, u[j + 1], v[i + 1]), (c + j, u[j], v[i + 1])]
            if flip:
                quad.reverse()
            faces.append([q[0] for q in quad])
            uvs += [(q[1], q[2]) for q in quad]
            tone.append(tones[i] if tones else 0)
            joint.append(1 if i in joints else 0)
    for end, on in enumerate(cap):
        if on:
            a = (len(rings) - 1) * n * end
            loop = [a + j for j in range(n)]
            if (end == 0) != flip:
                loop.reverse()
            faces.append(loop)
            uvs += [(verts[q][0], verts[q][1]) for q in loop]
            tone.append(0)
            joint.append(0)
    ob = build(verts, faces, material, uvs, None, tone, joint)
    clean(ob)
    if smooth is not None:
        f.shade(ob, smooth)
    return ob


def clean(ob, dist=1e-5):
    """Drop the degenerate faces left where rings pinch together."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=dist)
    bmesh.ops.dissolve_degenerate(bm, dist=dist, edges=bm.edges)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def uv_box(ob, shift=True):
    """Box projection, each part on its own patch of the texture."""
    f.metre_uv(ob)
    if shift:
        layer = ob.data.uv_layers[0]
        uv = np.empty(len(layer.data) * 2, dtype=np.float32)
        layer.data.foreach_get("uv", uv)
        uv = uv.reshape(-1, 2) + (random.random() * 3, random.random() * 3)
        layer.data.foreach_set("uv", uv.astype(np.float32).ravel())
    return ob


def uv_grain(ob, axis=None):
    """Wood: the long axis of the part runs along v, where the grain lies.
    Call it before the part is rotated into place."""
    me = ob.data
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    layer = me.uv_layers.new(name="uv")
    co = [v.co for v in me.vertices]
    if axis is None:
        size = [max(c[i] for c in co) - min(c[i] for c in co) for i in range(3)]
        axis = size.index(max(size))
    du, dv = random.random() * 3, random.random() * 3
    for p in me.polygons:
        n = p.normal
        side = max((i for i in range(3) if i != axis), key=lambda i: abs(n[i]))
        across = 3 - axis - side
        end = abs(n[axis]) > 0.8
        for li in p.loop_indices:
            c = co[me.loops[li].vertex_index]
            # End grain: squeezed so that no long fibre shows on a cut.
            layer.data[li].uv = (c[across] + du, c[side] * 0.15 + dv) if end else (c[across] + du, c[axis] + dv)
    return ob


def tint_faces(ob, amount):
    """Give a whole part its own darkness (see build)."""
    a = face_floats(ob.data, "tone")
    a.data.foreach_set("value", np.full(len(a.data), amount, dtype=np.float32))
    return ob


def gather(parts, name="part"):
    parts = [p for p in parts if p]
    for p in parts:
        if not p.data.uv_layers:
            uv_box(p)
        p.data.uv_layers[0].name = "uv"
    return f.join(parts, name)


# ------------------------------------------------------------------- outlines
def arc(cx, cy, r, a0, a1, n):
    """n + 1 points on a circle, angles in degrees."""
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)),
             cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]


class Arch:
    """Two-centred pointed arch of half span `a` and rise `h` above `z`."""

    def __init__(self, a, h, z):
        self.a, self.h, self.z = a, h, z
        self.c = (h * h - a * a) / (2 * a)
        self.r = a + self.c

    def at(self, t, u=0.0):
        """t: -1 left springing, 0 apex, 1 right springing. u: offset outward."""
        r = self.r + u
        top = math.acos(max(-1, min(1, self.c / r)))
        a = (1 - abs(t)) * top
        x = r * math.cos(a) - self.c
        return (math.copysign(x, t) if t else 0.0, self.z + r * math.sin(a))

    def length(self, u=0.0):
        r = self.r + u
        return r * math.acos(max(-1, min(1, self.c / r)))

    def outline(self, u, base, n=9):
        """Closed (x, z) polygon of the opening swollen by u, down to `base`."""
        left = [(-self.a - u, base)] + [self.at(-1 + i / n, u) for i in range(n + 1)]
        return left + [(-x, z) for x, z in reversed(left[:-1])]


def cluster(members, grow=0.0, ends=None):
    """Outline of a bundle of shafts swollen by `grow`: this is how mouldings
    follow a compound pier. members: (x, y, radius, segments, bearing) in
    turning order, bearings in degrees. `ends`: angles where an open bundle
    starts and stops; closed when None."""
    n = len(members)

    def meet(i, k):
        ax, ay, ar, _, ab = members[i]
        bx, by, br, _, bb = members[k]
        ar, br = ar + grow, br + grow
        d = math.hypot(bx - ax, by - ay)
        if d < 1e-9 or d >= ar + br or d <= abs(ar - br):
            return None
        m = (d * d + ar * ar - br * br) / (2 * d)
        h = math.sqrt(max(0, ar * ar - m * m))
        ux, uy = (bx - ax) / d, (by - ay) / d
        mid = math.radians(ab + ((bb - ab + 180) % 360 - 180) / 2)
        c = [(ax + ux * m + s * uy * h, ay + uy * m - s * ux * h) for s in (1, -1)]
        return max(c, key=lambda p: p[0] * math.cos(mid) + p[1] * math.sin(mid))

    def bearing(p):
        return math.degrees(math.atan2(p[1], p[0]))

    def creases(i):
        before = meet((i - 1) % n, i) if ends is None or i else None
        after = meet(i, (i + 1) % n) if ends is None or i < n - 1 else None
        return before, after

    out = []
    for i, (x, y, r, seg, b) in enumerate(members):
        s, e = creases(i)
        if s and e and abs(x) + abs(y) < 1e-6 and (bearing(e) - bearing(s) + 180) % 360 - 180 <= 0:
            # The core vanished between two swollen shafts: pinch it.
            p = meet((i - 1) % n, (i + 1) % n) or s
            out += [p] * (seg + 1)
            continue
        if not s or not e or ends is None:
            pass
        lo = math.degrees(math.atan2(s[1] - y, s[0] - x)) if s else ends[0]
        hi = math.degrees(math.atan2(e[1] - y, e[0] - x)) if e else ends[1]
        # A pinched neighbour shares its crease with the shaft after it.
        for side in (0, 1):
            k = (i + (1 if side else -1)) % n
            if ends is None and abs(members[k][0]) + abs(members[k][1]) < 1e-6 and abs(x) + abs(y) > 1e-6:
                q, w = creases(k)
                if q and w and (bearing(w) - bearing(q) + 180) % 360 - 180 <= 0:
                    p = meet((k - 1) % n, (k + 1) % n)
                    if p:
                        g = math.degrees(math.atan2(p[1] - y, p[0] - x))
                        lo, hi = (lo, g) if side else (g, hi)
        while hi < lo:
            hi += 360
        while hi - lo > 360:
            hi -= 360
        out += arc(x, y, r + grow, lo, hi, seg)
    return out


# -------------------------------------------------------------------- arches
def arch_loft(material, arch, profile, base=None, stones=7, gap=0.012, limit=None, jitter=0.004, smooth=35,
              tone=0.22, jamb=0.42, span=(-1, 1)):
    """Moulded arch built of voussoirs. profile: (u, y) points from the inner
    face to the outer one; u grows outward from the soffit. `base`: height
    where the jambs start, when the mouldings run down to the ground or to a
    sill. `limit`: half width of the module, never crossed. `span`: part of
    the arch still standing (see Arch.at); its broken ends are closed."""
    stations, tones, joints = [], [], []

    def station(point, shift):
        ring = []
        for u, y in profile:
            x, z = point(u + shift[0])
            if limit:
                x = max(-limit, min(limit, x))
            ring.append(Vector((x, y + shift[1], z)))
        stations.append(ring)

    def stone(p0, p1):
        s = (random.uniform(-jitter, jitter), random.uniform(-jitter, jitter))
        if stations:
            joints.append(len(tones))
            tones.append(0)
        station(p0, s)
        station(p1, s)
        tones.append(random.random() * tone)

    ups = []
    if base is not None and arch.z - base > 0.05:
        n = max(1, round((arch.z - base) / jamb))
        ups = [(base + (arch.z - base) * i / n, base + (arch.z - base) * (i + 1) / n) for i in range(n)]
    for lo, hi in ups:
        stone(lambda u, z=lo + gap / 2: (-arch.a - u, z), lambda u, z=hi - gap / 2: (-arch.a - u, z))
    e = gap / 2 / arch.length()
    for i in range(-stones, stones):
        t0, t1 = i / stones, (i + 1) / stones
        if (t0 + t1) / 2 < span[0] or (t0 + t1) / 2 > span[1]:
            continue
        stone(lambda u, t=t0 + e: arch.at(t, u), lambda u, t=t1 - e: arch.at(t, u))
    for lo, hi in reversed(ups if span[1] >= 1 else []):
        stone(lambda u, z=hi - gap / 2: (arch.a + u, z), lambda u, z=lo + gap / 2: (arch.a + u, z))
    return loft(material, stations, closed=False, cap=(span[0] > -1, span[1] < 1), smooth=smooth, tones=tones,
                joints=set(joints), uv=(random.random() * 2, random.random() * 2))


# ------------------------------------------------------------------- masonry
def bond(x0, x1, z0, z1, course=(0.28, 0.42), length=(0.42, 0.95), first=None):
    """Courses of blocks with broken vertical joints: [(x0, z0, x1, z1)]."""
    out = []
    z, previous = z0, []
    while z < z1 - 1e-6:
        h = first if first and z == z0 else random.uniform(*course)
        if z1 - (z + h) < course[0] * 0.75:
            h = z1 - z
        xs = [x0]
        x = x0 + random.uniform(0.3, 1.0) * length[1]
        while x < x1 - length[0] * 0.6:
            for p in previous:
                if abs(p - x) < 0.1:
                    x += 0.13
            xs.append(x)
            x += random.uniform(*length)
        if len(xs) > 1 and x1 - xs[-1] < length[0] * 0.45:
            xs.pop()
        xs.append(x1)
        out += [(a, z, b, z + h) for a, b in zip(xs, xs[1:])]
        previous = xs[1:-1]
        z += h
    return out


def masonry(material, blocks, y=0.0, back=False, holes=(), fallen=(), whole=0.45, joint=0.008, depth=0.014, relief=0.005,
            worn=0.1, missing=0.012, chips=0.12, tone=0.3, rim=0.22, border=None):
    """Face of dressed stones in the XZ plane, looking toward -Y (or +Y when
    `back`). Every stone is a raised panel between sunken joints, slightly
    tilted, some eaten away, a few gone. holes: (x, z) outlines of openings.
    fallen: ragged outlines where the wall came down; the stones on the edge
    are snapped, or left whole (chance `whole`), and show `rim` of thickness.
    border: (x0, z0, x1, z1) of the module, whose edges are never a break."""
    pts, polys = [], []
    for x0, z0, x1, z1 in blocks:
        polys.append(list(range(len(pts), len(pts) + 4)))
        pts += [Vector(p) for p in ((x0, z0), (x1, z0), (x1, z1), (x0, z1))]
    count = len(polys)
    for hole in [*holes, *fallen]:
        # The triangulation takes the left of the edges for the inside.
        turn = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(hole, hole[1:] + hole[:1]))
        polys.append(list(range(len(pts), len(pts) + len(hole))))
        pts += [Vector(p) for p in (hole if turn > 0 else reversed(hole))]
    ruin = count + len(holes)
    gone, entire = set(), set()
    for i, (x0, z0, x1, z1) in enumerate(blocks if fallen else ()):
        spots = [(x0 + (x1 - x0) * u, z0 + (z1 - z0) * v) for u in (0.05, 0.35, 0.65, 0.95) for v in (0.15, 0.85)]
        lost = sum(any(inside(hole, *p) for hole in fallen) for p in spots) / len(spots)
        if lost > 0.72:
            gone.add(i)
        elif random.random() < whole * (1.6 - lost * 2):
            entire.add(i)
    co, _, faces, _, _, origin = geometry.delaunay_2d_cdt(pts, [], polys, 3, 1e-5)
    bm = bmesh.new()
    tag = bm.faces.layers.int.new("stone")
    vs = [bm.verts.new((c.x, 0, c.y)) for c in co]
    for face, src in zip(faces, origin):
        if not src or min(src) >= count or min(src) in gone:
            continue
        s, last = min(src), max(src)
        if count <= last < ruin or any(count <= q < ruin for q in src) or (last >= ruin and s not in entire):
            continue
        bm.faces.new([vs[i] for i in face])[tag] = s
    inner = [e for e in bm.edges if len(e.link_faces) == 2 and e.link_faces[0][tag] == e.link_faces[1][tag]]
    if inner:
        bmesh.ops.dissolve_edges(bm, edges=inner)
    # Slivers cut by an opening would be crumbs of stone: melt them away.
    for fc in [q for q in bm.faces if q.calc_area() < 0.006]:
        bm.faces.remove(fc)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bm.normal_update()
    for fc in bm.faces:
        if fc.normal.y > 0:
            fc.normal_flip()

    def at_border(e):
        x0, z0, x1, z1 = border
        return any(all(abs(v.co[i] - lim) < 1e-3 for v in e.verts) for i, lim in ((0, x0), (0, x1), (2, z0), (2, z1)))

    broken = bm.edges.layers.int.new("broken")
    if fallen:
        for e in bm.edges:
            if len(e.link_faces) == 1 and not (border and at_border(e)):
                m = (e.verts[0].co + e.verts[1].co) / 2
                e[broken] = not any(near_outline(hole, m.x, m.z) for hole in holes)
    # Stones share no vertex: the joints of the neighbours would only cost
    # triangles on the long edges of every block.
    bmesh.ops.split_edges(bm, edges=[e for e in bm.edges if len(e.link_faces) == 2])
    straight = [v for v in bm.verts if len(v.link_edges) == 2 and v.link_edges[0][broken] == v.link_edges[1][broken]
                and v.calc_edge_angle(9) < 0.01]
    bmesh.ops.dissolve_verts(bm, verts=straight)
    # A stone on the break shows its whole body, also from behind.
    bodies = [fc for fc in bm.faces if any(e[broken] for e in fc.edges)]
    stones = list(bm.faces)
    bmesh.ops.inset_individual(bm, faces=stones, thickness=joint, depth=depth, use_even_offset=True)
    shade = {}
    for fc in stones:
        c = fc.calc_center_median()
        big = fc.calc_area() > 0.03
        push = random.uniform(-relief, relief)
        k = random.random()
        if big and k < missing:
            push = -random.uniform(0.12, 0.22)
        elif big and k < missing + worn:
            push = -random.uniform(0.012, 0.045)
        # Tilt, bounded so that the ends of a long piece hardly move.
        reach = max((v.co - c).length for v in fc.verts)
        tx, tz = (random.gauss(0, min(0.012, relief / reach)) for _ in range(2))
        for v in fc.verts:
            v.co.y -= push + (v.co.x - c.x) * tx + (v.co.z - c.z) * tz
            if big and random.random() < chips * 0.5:
                # A corner knocked off.
                d = (c - v.co).normalized() * random.uniform(0.015, 0.07)
                v.co += Vector((d.x, random.uniform(0.008, 0.03), d.z))
        shade[fc[tag]] = random.random() ** 1.6 * tone
    for front in bodies:
        # The body starts at the outer border of the joint around the front.
        collar = {q for e in front.edges for q in e.link_faces}
        body = [e for q in collar for e in q.edges if len(e.link_faces) == 1]
        ex = bmesh.ops.extrude_edge_only(bm, edges=body)["geom"]
        far = rim * random.uniform(0.75, 1.15)
        for v in ex:
            if isinstance(v, bmesh.types.BMVert):
                v.co += Vector((random.uniform(-0.02, 0.02), far + random.uniform(-0.03, 0.03), random.uniform(-0.02, 0.02)))
        heel = bmesh.ops.contextual_create(bm, geom=[e for e in ex if isinstance(e, bmesh.types.BMEdge)])["faces"]
        for fc in heel:
            fc[tag] = front[tag]
        # Stone by stone: asked for the outside of the whole wall at once,
        # Blender would also turn the open panels around.
        around = {q for e in body for q in e.link_faces}
        bmesh.ops.recalc_face_normals(bm, faces=[*{*collar, *around, *heel}])
    bm.normal_update()
    uv = bm.loops.layers.uv.new("uv")
    place = {}
    tones = []
    for fc in bm.faces:
        s = fc[tag]
        du, dv = place.setdefault(s, (random.random() * 1.6, random.random() * 1.6))
        side = max(range(3), key=lambda i: abs(fc.normal[i]))
        for lp in fc.loops:
            c = lp.vert.co
            p = (c.y, c.z) if side == 0 else (c.x, c.z) if side == 1 else (c.x, c.y)
            lp[uv].uv = (p[0] + du, p[1] + dv)
        tones.append(shade.get(s, 0))
        fc.smooth = True
    me = bpy.data.meshes.new("masonry")
    bm.to_mesh(me)
    bm.free()
    for name in ("stone", "broken"):
        me.attributes.remove(me.attributes[name])
    me.materials.append(material)
    face_floats(me, "tone").data.foreach_set("value", np.asarray(tones, dtype=np.float32))
    face_floats(me, "joint").data.foreach_set("value", np.zeros(len(tones), dtype=np.float32))
    ob = f.link(bpy.data.objects.new("masonry", me))
    # The stones lie in the nominal plane, the joints behind it.
    f.place(ob, (0, y - depth if back else y + depth, 0), (0, 0, 180 if back else 0))
    ob.data.set_sharp_from_angle(angle=math.radians(30))
    return ob


def near_outline(poly, x, z, reach=0.004):
    """True on the edge of an outline, where a moulding closes the wall."""
    for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]):
        dx, dz = x1 - x0, z1 - z0
        k = max(0, min(1, ((x - x0) * dx + (z - z0) * dz) / max(1e-12, dx * dx + dz * dz)))
        if math.hypot(x0 + dx * k - x, z0 + dz * k - z) < reach:
            return True
    return False


def ragged(points, bite=0.12, step=0.16, closed=True):
    """Break line: subdivides an outline and tears it, never twice the same."""
    out = []
    seed = random.random() * 90
    pairs = list(zip(points, points[1:] + points[:1] if closed else points[1:]))
    for (x0, z0), (x1, z1) in pairs:
        n = max(1, round(math.hypot(x1 - x0, z1 - z0) / step))
        for i in range(n):
            k = i / n
            x, z = x0 + (x1 - x0) * k, z0 + (z1 - z0) * k
            out.append((x + bite * (1.2 * noise_at(x * 2.3 + seed, z * 2.3, 1) + random.uniform(-0.4, 0.4)),
                        z + bite * (1.2 * noise_at(x * 2.3 + seed, z * 2.3, 9) + random.uniform(-0.4, 0.4))))
    return out if closed else out + [points[-1]]


def pile(material, w, d, z0, z1, course=(0.3, 0.42), length=(0.45, 0.85), at=(0, 0), b=0.014, chips=0.14, tone=0.3, gone=None, joint=0.007):
    """Solid of whole dressed blocks in alternate bond: the corners show real
    quoins. gone(x, y, z): blocks lost from a ruin."""
    parts, z, k = [], z0, random.randrange(2)
    size = (w, d)
    while z < z1 - 1e-6:
        h = random.uniform(*course)
        if z1 - (z + h) < course[0] * 0.7:
            h = z1 - z
        # One course is cut along the long side, the next one is shifted.
        axis = 0 if w >= d else 1
        n = max(1, round(size[axis] / random.uniform(*length)))
        cuts = [0] + sorted((i + (0.28 if k % 2 else -0.28) * (n > 1) + random.uniform(-0.08, 0.08)) / n for i in range(1, n)) + [1]
        if n == 1 and size[axis] > length[0] * 1.3 and k % 2:
            cuts = [0, random.uniform(0.35, 0.65), 1]
        for p, q in zip(cuts, cuts[1:]):
            c = [0, 0, z + h / 2]
            c[axis] = ((p + q) / 2 - 0.5) * size[axis]
            if gone and gone(c[0], c[1], c[2]):
                continue
            s = [w, d, h - joint]
            s[axis] = (q - p) * size[axis] - joint
            o = chip(f.box(material, s, b=b, segments=1), chips, 0.04, angle=20)
            uv_box(o)
            tint_faces(o, random.random() ** 1.6 * tone)
            c = [c[0] + at[0] + random.uniform(-0.003, 0.003), c[1] + at[1] + random.uniform(-0.003, 0.003), c[2]]
            parts.append(f.place(o, c, (0, 0, random.uniform(-0.25, 0.25))))
        z += h
        k += 1
    if not gone:
        # A dark heart, or daylight shows through the open joints.
        parts.append(tint_faces(uv_box(f.box(material, (w - 0.05, d - 0.05, z1 - z0 - 0.05), (at[0], at[1], (z0 + z1) / 2), b=0)), 0.6))
    return parts


def moulding(material, profile, x0, x1, stone=0.8, gap=0.01, tone=0.2, jitter=0.003, smooth=35):
    """Straight horizontal moulding along X, in lengths of stone.
    profile: (y, z) points from bottom to top of the side facing -Y."""
    n = max(1, round((x1 - x0) / stone))
    rings, tones, joints = [], [], []
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        a, b = a + (gap / 2 if i else 0), b - (gap / 2 if i < n - 1 else 0)
        dy, dz = random.uniform(-jitter, jitter), random.uniform(-jitter, jitter)
        if rings:
            joints.append(len(tones))
            tones.append(0)
        rings += [[Vector((x, y + dy, z + dz)) for y, z in profile] for x in (a, b)]
        tones.append(random.random() * tone)
    return loft(material, rings, closed=False, smooth=smooth, tones=tones, joints=set(joints), flip=True,
                uv=(random.random(), random.random()))


def slab(material, levels, cut=0.16, at=(0, 0), chips=0.25):
    """Moulded slab with cut corners: abacus, plinth. levels: (z, half size)."""
    rings = []
    for z, h in levels:
        c = cut * h / levels[0][1]
        pts = [(h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h), (h - c, -h)]
        rings.append([Vector((x + at[0], y + at[1], z)) for x, y in pts])
    return chip(loft(material, rings, cap=(True, True), smooth=30), chips, 0.03)


def chip(ob, chance=0.05, depth=0.02, below=99.0, angle=35):
    """Knock small bites out of the convex edges."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    for v in bm.verts:
        if v.co.z > below or random.random() > chance:
            continue
        sharp = max((e.calc_face_angle_signed(0) for e in v.link_edges if len(e.link_faces) == 2), default=0)
        if sharp > math.radians(angle):
            v.co -= v.normal * depth * random.uniform(0.3, 1)
    bm.to_mesh(me)
    bm.free()
    return ob


def quad(material, corners, uv_scale=1.0):
    """Plain closing face, corners counter-clockwise seen from the front."""
    c = [Vector(p) for p in corners]
    ob = build(c, [list(range(len(c)))], material)
    return uv_box(ob)


def rock(material, size, cuts=2, b=0.012, seed_uv=True):
    """Fallen dressed block: a squared stone with one or more broken sides."""
    ob = f.box(material, size, b=min(b, min(size) * 0.12), segments=1)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    half = Vector(size) / 2
    for _ in range(cuts):
        n = Vector((random.gauss(0, 1), random.gauss(0, 1), random.gauss(0, 1))).normalized()
        reach = abs(n.x) * half.x + abs(n.y) * half.y + abs(n.z) * half.z
        p = n * reach * random.uniform(0.45, 0.8)
        r = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=p, plane_no=n, clear_outer=True)
        rim = [e for e in r["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if len(rim) < 3:
            continue
        new = bmesh.ops.contextual_create(bm, geom=rim)["faces"]
        if not new:
            continue
        # The broken side is never flat: poke it and push its heart around.
        poked = bmesh.ops.poke(bm, faces=new)
        for v in poked["verts"]:
            v.co += n * random.uniform(-0.12, 0.05) * min(size) + Vector([random.uniform(-0.15, 0.15) * s for s in size])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    f.shade(ob, 32)
    if seed_uv:
        uv_box(ob)
    return tint_faces(ob, random.random() * 0.35)


# -------------------------------------------------------------------- carving
def crocket(material, bearing, r, z0, z1, width, out, at=(0, 0), bud=True, stations=7, free=False):
    """Leaf of a gothic capital: hugs the bell, then leans out into a bud.
    free: nothing stands behind it, so it gets a back."""
    a = math.radians(bearing)
    d, side = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    origin = Vector((at[0], at[1], 0))
    lean = random.uniform(-0.15, 0.15)
    top = z1 - (0.03 if bud else 0)
    rings = []
    for i in range(stations):
        s = i / (stations - 1)
        w = width * (0.55 + 0.75 * s - 0.55 * s ** 3) * (1 + 0.16 * math.cos(s * 9.4))
        if not bud:
            w *= 1 - 0.75 * max(0, s - 0.55) / 0.45
        p = origin + d * (r + out * s ** 2.3) + side * lean * width * s + Vector((0, 0, z0 + (top - z0) * s))
        n = (d * (top - z0) - Vector((0, 0, 1)) * out * 2.3 * s ** 1.3).normalized()
        across = [(-1, -0.12), (-0.5, 0.17), (0, 0.06), (0.5, 0.17), (1, -0.12)] + ([(0.55, -0.3), (-0.55, -0.3)] if free else [])
        rings.append([p + side * w * t + n * (h * width) for t, h in across])
    leaf = loft(material, rings, closed=free, cap=(free, free), smooth=55)
    if not bud:
        return leaf
    knob = f.lathe(material, [(0, -1), (0.75, -0.72), (1, 0.05), (0.72, 0.75), (0, 0.95)], 7, smooth=70)
    for v in knob.data.vertices:
        b = math.atan2(v.co.y, v.co.x)
        v.co *= 1 + 0.14 * math.cos(3 * b) + random.uniform(-0.06, 0.06)
    f.place(knob, scale=(width * 0.62, width * 0.8, width * 0.62))
    f.place(knob, rot=(0, random.uniform(20, 45), bearing), at=origin + d * (r + out + width * 0.12) + side * lean * width + Vector((0, 0, top)))
    return gather([leaf, knob])


def foils(cx, cz, reach, count=4, turn=0.0, lobe=0.47, n=6):
    """Outline of a trefoil, quatrefoil... inscribed in a circle."""
    rho = reach * lobe
    d = reach - rho
    half = math.pi / count
    # Angle, seen from the centre of a lobe, where it meets its neighbour.
    m = d * math.cos(half) + math.sqrt(max(1e-9, rho * rho - (d * math.sin(half)) ** 2))
    a = math.atan2(m * math.sin(half), m * math.cos(half) - d)
    out = []
    for k in range(count):
        b = turn + TAU * k / count
        ox, oz = cx + d * math.cos(b), cz + d * math.sin(b)
        out += [(ox + rho * math.cos(b + a * (2 * i / n - 1)), oz + rho * math.sin(b + a * (2 * i / n - 1))) for i in range(n)]
    return out


def _between(p, q, c, r, n):
    """Short way round a circle from p to q."""
    a, b = math.atan2(p[1] - c[1], p[0] - c[0]), math.atan2(q[1] - c[1], q[0] - c[0])
    d = (b - a + math.pi) % TAU - math.pi
    return [(c[0] + r * math.cos(a + d * i / n), c[1] + r * math.sin(a + d * i / n)) for i in range(n)]


def _cross(c0, r0, c1, r1, near):
    d = math.dist(c0, c1)
    m = (d * d + r0 * r0 - r1 * r1) / (2 * d)
    h = math.sqrt(max(0, r0 * r0 - m * m))
    ux, uz = (c1[0] - c0[0]) / d, (c1[1] - c0[1]) / d
    return min(((c0[0] + ux * m + s * uz * h, c0[1] + uz * m - s * ux * h) for s in (1, -1)), key=lambda p: math.dist(p, near))


def tracery(material, arch, base, y, depth=0.15, bar=0.05, chamfer=0.03, seat=0.03):
    """Two lights and a quatrefoil under a pointed arch. Returns the carved
    plate and the outlines of the lights, for the glass."""
    a, m = arch.a, bar + 0.004
    b = (a - bar * 0.8 - m) / 2
    cx = m + b
    low = arch.z - 0.1
    light = Arch(b, b * 1.5, low)
    right = [(x + cx, z) for x, z in light.outline(0, base + 0.02, 7)]
    left = [(-x, z) for x, z in reversed(right)]
    # Largest circle that clears the main arch and both lights.
    cz = low + light.h + 0.27 * a / 0.85
    reach = min(arch.r - math.hypot(arch.c, cz - arch.z), math.hypot(cx + light.c, cz - low) - light.r) - 1.55 * bar
    holes = [left, right, foils(0, cz, reach, 4, math.pi / 4)]
    ring, main, sub = reach + bar * 1.2, ((-arch.c, arch.z), arch.r - bar), ((cx - light.c, low), light.r + bar)
    p0 = _cross((0, cz), ring, *main, (a * 0.7, cz + 0.1))
    p1 = _cross(*main, *sub, (a * 0.95, low + 0.2))
    p2 = _cross((0, cz), ring, *sub, (cx, low + light.h))
    if min(math.dist(p0, p1), math.dist(p1, p2), math.dist(p2, p0)) > 0.07:
        eye = _between(p0, p1, *main, 3) + _between(p1, p2, *sub, 3) + _between(p2, p0, (0, cz), ring, 3)
        g = (sum(q[0] for q in eye) / len(eye), sum(q[1] for q in eye) / len(eye))
        eye = [(g[0] + (q[0] - g[0]) * 0.82, g[1] + (q[1] - g[1]) * 0.82) for q in eye]
        holes += [eye, [(-x, z) for x, z in reversed(eye)]]
    plate = f.prism(material, arch.outline(seat, base - 0.05, 9), depth, (0, y, 0), b=chamfer, segments=1, holes=holes)
    uv_box(plate)
    return plate, [left, right, holes[2]]


def inside(poly, x, z):
    hit = False
    for (x0, z0), (x1, z1) in zip(poly, poly[1:] + poly[:1]):
        if (z0 > z) != (z1 > z) and x < (x1 - x0) * (z - z0) / (z1 - z0) + x0:
            hit = not hit
    return hit


def leaded(shapes, y, tints=("glass.blue", "glass.red"), left=0.35, pane=(0.17, 0.25), net=0.75, bars=0.55):
    """What remains of leaded lights: lozenges near the stone, a torn lead net
    and the iron bars that carried it."""
    out = []
    w, h = pane[0] / 2, pane[1] / 2
    lead, iron = M("iron"), M("rust")
    panes = {t: ([], []) for t in tints}
    for poly in shapes:
        xs, zs = [p[0] for p in poly], [p[1] for p in poly]
        x0, x1, z0, z1 = min(xs), max(xs), min(zs), max(zs)
        ox, oz = random.uniform(0, w), random.uniform(0, h)
        seed = random.random() * 90
        sag = lambda x, z: 0.02 * noise_at(x * 2.2 + seed, z * 2.2, seed)
        for i in range(-1, int((x1 - x0) / w) + 2):
            for k in range(-1, int((z1 - z0) / h) + 2):
                if (i + k) % 2:
                    continue
                cx, cz = x0 + ox + i * w, z0 + oz + k * h
                if not inside(poly, cx, cz):
                    continue
                edge = min(cx - x0, x1 - cx, cz - z0, z1 - cz) / 0.25
                if random.random() > left * (1.5 - min(1, edge)) + 0.5 * noise_at(cx * 1.7 + seed, cz * 1.7, 3):
                    continue
                v, fc = panes[random.choice(tints)]
                c = [(cx - w, cz), (cx, cz - h), (cx + w, cz), (cx, cz + h)]
                if random.random() < 0.3:
                    # A shard: the pane broke along a line.
                    c[random.randrange(4)] = (cx + random.uniform(-0.3, 0.3) * w, cz + random.uniform(-0.3, 0.3) * h)
                n = len(v)
                v += [(x, y + sag(x, z), z) for x, z in c]
                fc += [[n, n + 1, n + 2, n + 3], [n + 3, n + 2, n + 1, n]]
        # Lead cames: the lattice lines, cut by the outline and torn here and there.
        slope = h / w
        for s in (1, -1):
            for k in range(-int((x1 - x0) / w) - 2, int((z1 - z0) / h + (x1 - x0) / w) + 3):
                run = []
                steps = 9
                for q in range(steps + 1):
                    x = x0 + (x1 - x0) * q / steps
                    base = z0 + oz + (k + 0.0) * 2 * h
                    z = base + s * slope * (x - x0 - ox) + (0 if s > 0 else (x1 - x0) * slope)
                    ok = inside(poly, x, z) and noise_at(x * 1.9 + seed, z * 1.9, 7) < net - 0.45
                    if ok:
                        run.append((x, y + sag(x, z), z))
                    if (not ok or q == steps) and len(run) > 1:
                        out.append(f.tube(lead, [run[0], run[-1]] if len(run) < 4 else [run[0], run[len(run) // 2], run[-1]], 0.0055, 3))
                    if not ok:
                        run = []
        if bars:
            z = z0 + bars * random.uniform(0.5, 0.9)
            while z < z1 - 0.12:
                hit = [x for x in np.linspace(x0, x1, 25) if inside(poly, float(x), z)]
                if hit and random.random() < 0.85:
                    bend = random.uniform(-0.03, 0.03)
                    out.append(f.tube(iron, [(hit[0] - 0.05, y + 0.02, z), ((hit[0] + hit[-1]) / 2, y + 0.02 + bend, z + bend * 0.4),
                                             (hit[-1] + 0.05, y + 0.02, z)], 0.011, 4))
                z += bars
    for t, (v, fc) in panes.items():
        if v:
            out.append(uv_box(build(v, fc, M(t))))
    return out


def noise_at(x, y, z):
    from mathutils import noise
    return noise.noise(Vector((x, y, z)))


def sill(material, a, y0, z0, y1, z1, stones=2):
    """Sloped sill of a window, from the inner face (y0, z0) to the glass."""
    out = []
    for i in range(stones):
        x0, x1 = -a + 2 * a * i / stones, -a + 2 * a * (i + 1) / stones
        g = 0.005
        d = random.uniform(-0.004, 0.004)
        c = [(x0 + g, y0, z0 + d), (x1 - g, y0, z0 + d), (x1 - g, y1, z1 + d), (x0 + g, y1, z1 + d)]
        out.append(tint_faces(quad(material, c), random.random() * 0.25))
    return out


def core(material, solid, x0, x1, y0, y1, z0, z1, voxel=0.05, bite=0.07, triangles=600):
    """Rubble heart laid bare where the facing stones of a wall fell away.
    solid(x, z): True where the facing still stands."""
    pad = voxel * 4
    g = clay.Grid((x0 - pad, y0 - pad, z0 - pad), (x1 + pad, y1 + pad, z1 + pad), voxel)
    p = g.p
    flat = np.array([[1.0 if solid(min(x1 - 0.01, max(x0 + 0.01, float(x))), min(z1 - 0.01, max(z0 + 0.01, float(z)))) else 0.0
                      for z in p[0, 0, :, 2]] for x in p[:, 0, 0, 0]])
    soft = clay.blur2(flat, max(1, round(0.07 / voxel)))
    deep = clay.blur2(flat, max(1, round(0.16 / voxel)))
    seed = random.random() * 50
    near, _ = clay.cells(p * 5.5, seed)
    field = (0.5 - soft[:, None, :]) * 0.34 + bite * (clay.fbm(p * 3.2, 3, seed) * 1.1 + (near - 0.45) * 1.3)
    field = np.maximum(field, np.abs(p[..., 1] - (y0 + y1) / 2) - (y1 - y0) / 2 + 0.035)
    ob = g.mesh(field, material)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for co, no in (((x0, 0, 0), (-1, 0, 0)), ((x1, 0, 0), (1, 0, 0)), ((0, 0, z0), (0, 0, -1)), ((0, 0, z1), (0, 0, 1))):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
    hidden = []
    for fc in bm.faces:
        c = fc.calc_center_median()
        i, k = int(round((c.x - float(g.lo[0])) / voxel)), int(round((c.z - float(g.lo[2])) / voxel))
        if deep[min(i, deep.shape[0] - 1), min(k, deep.shape[1] - 1)] > 0.93:
            hidden.append(fc)
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    if not ob.data.polygons:
        bpy.data.objects.remove(ob)
        return None
    clay.reduce(ob, triangles, angle=45)
    return uv_box(ob)


# -------------------------------------------------------------------- finish
def stain(ob, fn):
    """Add to the free mask (wet dark stains on stone and wood, blood on cloth)."""
    me = ob.data
    a = me.attributes.get("mask") or me.attributes.new("mask", "FLOAT", "POINT")
    for v, d in zip(me.vertices, a.data):
        d.value = max(d.value, min(1.0, max(0.0, fn(v.co))))
    return ob


class Pieces:
    """Connected pieces of a mesh: the piece of every vertex and polygon,
    which ones are closed, and their signed volume."""

    def __init__(self, me):
        n = len(me.vertices)
        ends = np.empty(len(me.edges) * 2, dtype=np.int32)
        me.edges.foreach_get("vertices", ends)
        a, b = ends.reshape(-1, 2).T
        label = np.arange(n)
        while True:
            low = np.minimum(label[a], label[b])
            new = label.copy()
            np.minimum.at(new, a, low)
            np.minimum.at(new, b, low)
            new = new[new]
            if (new == label).all():
                break
            label = new
        self.vert = np.unique(label, return_inverse=True)[1]
        self.count = int(self.vert.max()) + 1 if n else 0
        start = np.empty(len(me.polygons), dtype=np.int32)
        me.polygons.foreach_get("loop_start", start)
        corner = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", corner)
        self.face = self.vert[corner[start]]
        side = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("edge_index", side)
        free = np.bincount(side, minlength=len(me.edges)) == 1
        self.closed = np.bincount(self.vert[a[free]], minlength=self.count) == 0
        co = clay_coords(me)
        middle = np.stack([np.bincount(self.vert, co[:, i], self.count) for i in range(3)], axis=1) / np.bincount(self.vert, minlength=self.count)[:, None]
        me.calc_loop_triangles()
        tri = np.empty(len(me.loop_triangles) * 3, dtype=np.int32)
        me.loop_triangles.foreach_get("vertices", tri)
        tri = tri.reshape(-1, 3)
        piece = self.vert[tri[:, 0]]
        p, q, r = (co[tri[:, i]] - middle[piece] for i in range(3))
        self.volume = np.bincount(piece, np.einsum("ij,ij->i", p, np.cross(q, r)) / 6, self.count)
        self.tris = np.bincount(piece, minlength=self.count)


def clay_coords(me):
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def turn_faces(me, faces, delete=False):
    """Reverse (or drop) the polygons selected by a boolean array."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    chosen = [bm.faces[i] for i in np.flatnonzero(faces)]
    if delete:
        bmesh.ops.delete(bm, geom=chosen, context="FACES")
    else:
        bmesh.ops.reverse_faces(bm, faces=chosen)
    bm.to_mesh(me)
    bm.free()


def outward(ob, name, ao, ground, samples):
    """forge.finish with every piece facing outward: a piece turned inside
    out sees only itself, and its occlusion would come out pure black."""
    me = ob.data
    mask = me.attributes.get("mask")
    mask = mask and np.array([d.value for d in mask.data], dtype=np.float32)
    p = Pieces(me)
    wrong = p.closed & (p.volume < 0)
    if wrong.any():
        turn_faces(me, wrong[p.face])

    def bake():
        me = ob.data
        if mask is not None:
            a = me.attributes.get("mask") or me.attributes.new("mask", "FLOAT", "POINT")
            a.data.foreach_set("value", mask)
        f.finish(ob, name, ao=ao, ground=ground, uv=False, samples=samples)
        p = Pieces(me)
        col = np.empty(len(me.loops) * 4, dtype=np.float32)
        me.color_attributes["Col"].data.foreach_get("color", col)
        corner = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", corner)
        light = np.zeros(p.count)
        np.maximum.at(light, p.vert[corner], col[0::4])
        return p, (light < 0.06) & (p.tris > 24)

    p, black = bake()
    if (black & ~p.closed).any():
        turn_faces(ob.data, (black & ~p.closed)[p.face])
        p, black = bake()
    buried = black & p.closed
    if buried.any():
        # Black although it faces outward: inside the stone, seen by nobody.
        turn_faces(ob.data, buried[p.face], delete=True)


def spans(me, owner, area, side, width):
    """Width of every face, coplanar neighbours counted together: openings cut
    a panel into slivers, and it is still one wide panel."""
    faces = len(me.polygons)
    edge = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("edge_index", edge)
    normal = np.empty(faces * 3, dtype=np.float32)
    me.polygons.foreach_get("normal", normal)
    normal = normal.reshape(-1, 3)
    order = np.argsort(edge, kind="stable")
    pair = np.flatnonzero(edge[order][1:] == edge[order][:-1])
    pair = pair[np.einsum("ij,ij->i", normal[owner[order[pair]]], normal[owner[order[pair + 1]]]) > 0.9998]
    a, b = owner[order[pair]], owner[order[pair + 1]]
    region = np.arange(faces)
    while True:
        low = np.minimum(region[a], region[b])
        new = region.copy()
        np.minimum.at(new, a, low)
        np.minimum.at(new, b, low)
        new = new[new]
        if (new == region).all():
            break
        region = new
    rim = side.copy()
    rim[order[pair]] = rim[order[pair + 1]] = 0
    whole = 4 * np.bincount(region, area, faces) / np.maximum(np.bincount(region[owner], rim, faces), 1e-6)
    return np.where(np.bincount(region, minlength=faces)[region] > 1, np.maximum(width, whole[region]), width)


def done(ob, name, ao=0.6, ground=True, samples=32, wear=1.0, dirt=1.0, least=0.0):
    """forge.finish, then the per-stone tones and the mortar bands. Edge wear
    is kept off wide faces: they only own corner vertices, so a worn corner
    would otherwise bleed over the whole stone. dirt: what the crevices hold.
    least: occlusion of the darkest corner, above 0 for cloth, whose hem would
    turn black where it touches the floor."""
    outward(ob, name, ao, ground, samples)
    me = ob.data
    layer = me.color_attributes["Col"]
    col = np.empty(len(layer.data) * 4, dtype=np.float32)
    layer.data.foreach_get("color", col)
    col = col.reshape(-1, 4)
    faces = len(me.polygons)
    total = np.empty(faces, dtype=np.int32)
    me.polygons.foreach_get("loop_total", total)
    area = np.empty(faces, dtype=np.float32)
    me.polygons.foreach_get("area", area)
    owner = np.repeat(np.arange(faces), total)
    vert = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", vert)
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    start = np.concatenate([[0], np.cumsum(total)[:-1]])
    after = np.arange(len(vert)) + 1
    ends = np.repeat(start + total, total)
    after = np.where(after == ends, np.repeat(start, total), after)
    side = np.linalg.norm(co[vert[after]] - co[vert], axis=1)
    longest = np.maximum.reduceat(side, start)
    width = spans(me, owner, area, side, 2 * area / np.maximum(longest, 1e-6))
    keep = np.clip(1 - (width - 0.03) / 0.09, 0.12, 1)[owner]
    col[:, 0] = least + (1 - least) * col[:, 0]
    col[:, 1] *= keep * wear
    col[:, 2] *= np.clip(1 - (width - 0.06) / 0.2, 0.3, 1)[owner] * dirt
    for key in ("tone", "joint"):
        a = me.attributes.get(key)
        if not a:
            continue
        value = np.empty(faces, dtype=np.float32)
        a.data.foreach_get("value", value)
        value = value[owner]
        if key == "tone":
            col[:, 0] *= 1 - value
        else:
            col[:, 0] *= 1 - 0.7 * value
            col[:, 1] *= 1 - value
            col[:, 2] = np.maximum(col[:, 2], value)
        me.attributes.remove(me.attributes[key])
    layer = me.color_attributes["Col"]
    layer.data.foreach_set("color", col.ravel())
    return ob
