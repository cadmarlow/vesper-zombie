# Woodwork and forged iron shared by the doors, the furniture and the coffins.
import math, random
import bmesh
import numpy as np
from mathutils import Vector
import forge as f
from stone import M, build, loft, masonry, noise_at, tint_faces, uv_box, uv_grain


def beam(material, size, at=(0, 0, 0), rot=(0, 0, 0), b=0.004, warp=0.0, sag=0.0, cuts=0, segments=1, tone=0.25):
    """Piece of timber, grain along its length, slightly bowed and twisted."""
    ob = f.box(material, size, b=b, segments=segments)
    axis = size.index(max(size))
    if cuts:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        for i in range(1, cuts + 1):
            no = [0, 0, 0]
            no[axis] = 1
            co = [0, 0, 0]
            co[axis] = size[axis] * (i / (cuts + 1) - 0.5)
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
        bm.to_mesh(ob.data)
        bm.free()
    uv_grain(ob, axis)
    if warp or sag:
        across = [i for i in range(3) if i != axis]
        seed = random.random() * 60
        for v in ob.data.vertices:
            k = v.co[axis] / size[axis]
            for j, i in enumerate(across):
                v.co[i] += warp * noise_at(k * 2.2 + seed, j * 5.0, 0)
            v.co.z -= sag * (1 - 4 * k * k) if axis != 2 else 0
    tint_faces(ob, random.random() * tone)
    return f.place(ob, at, rot)


def snapped(ob, end, splinters=0.09, axis=0):
    """Break one end of a beam into splinters. end: +1 or -1 along axis."""
    me = ob.data
    lim = max(v.co[axis] * end for v in me.vertices)
    bm = bmesh.new()
    bm.from_mesh(me)
    co, no = [0, 0, 0], [0, 0, 0]
    co[axis], no[axis] = end * (lim - splinters * 1.6), 1
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    tip = [q for q in bm.faces if q.normal[axis] * end > 0.7 and q.calc_center_median()[axis] * end > lim - 0.01]
    bmesh.ops.subdivide_edges(bm, edges=list({e for q in tip for e in q.edges}), cuts=3, use_grid_fill=True)
    for v in {v for v in bm.verts if v.co[axis] * end > lim - 0.012}:
        v.co[axis] += end * splinters * random.uniform(-1.4, 1.0)
    bm.to_mesh(me)
    bm.free()
    return f.shade(ob, 25)


def claws(centre, length, angle, fingers=4, spread=0.034, bend=0.12):
    """Rake of nails across a board: thin lenses, (x, z) outlines."""
    out = []
    a = math.radians(angle)
    d, s = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
    for k in range(fingers):
        off = (k - (fingers - 1) / 2) * spread * random.uniform(0.85, 1.15)
        l = length * random.uniform(0.6, 1.05) * (1 - 0.18 * abs(k - (fingers - 1) / 2))
        lag = random.uniform(-0.08, 0.08) * length
        w = random.uniform(0.0035, 0.0065)
        left, right = [], []
        for i in range(7):
            t = i / 6 - 0.5
            c = off + bend * length * (0.25 - t * t) + random.uniform(-0.0015, 0.0015)
            g = w * math.sqrt(max(0.02, 1 - (2 * t) ** 2)) * (1.15 - 0.5 * t)
            x, z = centre[0] + d[0] * (t * l + lag) + s[0] * c, centre[1] + d[1] * (t * l + lag) + s[1] * c
            left.append((x - s[0] * g, z - s[1] * g))
            right.append((x + s[0] * g, z + s[1] * g))
        out.append((left, right))
    return out


def boards(material, planks, y, back=False, outline=(), marks=(), fallen=(), raw="limestone", joint=0.0035, depth=0.012, relief=0.004, border=None, rim=0.03):
    """One face of a boarded leaf. planks: (x0, z0, x1, z1) with vertical
    grain. outline: polygons cut away around the leaf. marks: claws(); each
    groove is a real trough, pale where the wood is fresh."""
    grooves = [left + right[::-1] for left, right in marks]
    side = masonry(material, planks, y, back=back, holes=[*outline, *grooves], fallen=fallen, whole=0.0, joint=joint, depth=depth, relief=relief,
                   worn=0, missing=0, chips=0.0, tone=0.35, rim=rim, border=border)
    if not marks:
        return [side]
    verts, faces = [], []
    s = -1 if back else 1
    for left, right in marks:
        n = len(verts)
        for (lx, lz), (rx, rz) in zip(left, right):
            deep = 0.006 + 0.003 * random.random()
            # Torn lips on both sides: they reach down into the cut board.
            ox, oz = (lx - rx) * 0.18, (lz - rz) * 0.18
            verts += [(s * (lx + ox), y + s * 0.014, lz + oz), (s * lx, y - s * 0.0038, lz), (s * (lx + rx) / 2, y + s * deep, (lz + rz) / 2),
                      (s * rx, y - s * 0.0038, rz), (s * (rx - ox), y + s * 0.014, rz - oz)]
        for i in range(len(left) - 1):
            for j in range(4):
                q = n + i * 5 + j
                faces.append([q, q + 1, q + 6, q + 5])
    trough = build(verts, faces, M(raw))
    # Wound along the board, whichever way the claw went.
    trough.data.update()
    if sum(q.normal.y * q.area for q in trough.data.polygons) * s > 0:
        trough.data.flip_normals()
    f.shade(trough, 20)
    return [side, uv_box(trough)]


def bar(material, points, widths, y, thick=0.007, side=-1):
    """Flat forged strap lying on a leaf, along (x, z) points."""
    rings = []
    P = [Vector((p[0], 0, p[1])) for p in points]
    for i, p in enumerate(P):
        d = (P[min(len(P) - 1, i + 1)] - P[max(0, i - 1)]).normalized()
        n = Vector((-d.z, 0, d.x))
        w = widths[i] / 2
        t = thick * side
        rings.append([Vector((0, y, 0)) + p - n * w, Vector((0, y + t * 0.75, 0)) + p - n * w, Vector((0, y + t, 0)) + p - n * w * 0.72,
                      Vector((0, y + t, 0)) + p + n * w * 0.72, Vector((0, y + t * 0.75, 0)) + p + n * w, Vector((0, y, 0)) + p + n * w])
    return loft(material, rings, closed=False, cap=(True, True), smooth=30, flip=side < 0)


def scroll(centre, r, start, sweep, n=9, tighten=0.55):
    """(x, z) points of a curl that closes on itself, angles in degrees."""
    out = []
    for i in range(n + 1):
        t = i / n
        a = math.radians(start + sweep * t)
        q = r * (1 - tighten * t)
        out.append((centre[0] + q * math.cos(a), centre[1] + q * math.sin(a)))
    return out


def strap(material, x0, x1, z, y, side=-1, width=0.05, curls=2, lost=0.0):
    """Strap hinge of a church door: long tapering band with curled branches."""
    length = x1 - x0
    if lost:
        x1 -= length * lost
    n = 5
    pts = [(x0 + (x1 - x0) * i / n, z + random.uniform(-0.004, 0.004)) for i in range(n + 1)]
    parts = [bar(material, pts, [width * (1 - 0.45 * i / n) for i in range(n + 1)], y, side=side)]
    for k in range(curls):
        x = x0 + length * (0.42 + 0.3 * k)
        if x > x1 - 0.04:
            continue
        r = 0.085 * (1 - 0.2 * k)
        for up in (1, -1):
            if random.random() < 0.12:
                continue
            c = scroll((x, z + up * r * 1.05), r, -90 * up, 265 * up, 8)
            parts.append(bar(material, c, [width * 0.42 * (1 - 0.35 * i / 8) for i in range(9)], y, 0.006, side))
    if not lost:
        for up in (1, -1):
            c = scroll((x1 - 0.005, z + up * 0.045), 0.045, -90 * up, 250 * up, 6)
            parts.append(bar(material, c, [width * 0.4 * (1 - 0.3 * i / 6) for i in range(7)], y, 0.006, side))
    count = int((x1 - x0) / 0.11)
    for i in range(count):
        parts.append(stud(material, x0 + 0.04 + i * 0.11, y + side * 0.006, z, 0.011, side))
    return parts


def stud(material, x, y, z, r=0.013, side=-1, turn=45):
    """Hand-forged nail head: a low four-sided pyramid."""
    a0 = math.radians(turn + random.uniform(-12, 12))
    ring = [(x + r * math.cos(a0 + math.pi / 2 * k), y, z + r * math.sin(a0 + math.pi / 2 * k)) for k in range(4)]
    tip = (x, y + side * r * 0.7, z)
    faces = [[k, (k + 1) % 4, 4] for k in range(4)]
    if side > 0:
        faces = [q[::-1] for q in faces]
    ob = build(ring + [tip], faces, material)
    return uv_box(f.shade(ob, 20))


def ring_pull(material, x, y, z, side=-1, r=0.07):
    parts = [f.place(f.lathe(material, [(0, 0), (0.05, 0), (0.05, 0.006), (0.02, 0.014), (0, 0.016)], 10), (x, y, z), (90 * -side, 0, 0))]
    pts = [(x + r * math.sin(a), y + side * (0.016 + 0.012 * math.sin(a / 2)), z - r + r * math.cos(a)) for a in np.linspace(0, math.tau, 12, endpoint=False)]
    parts.append(f.tube(material, pts, 0.0075, 6, closed=True))
    return parts
