# Numeric toolbox of the arms sculpt: smooth set operations, tileable noise,
# iso-surface extraction and refinement. Everything works on arrays of points
# (n, 3) in millimetres.
from concurrent.futures import ThreadPoolExecutor
import bpy
import numpy as np
import openvdb as vdb

F = np.float32


def smin(a, b, k):
    """Polynomial smooth minimum: a union whose crease is k mm wide."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bell(x, width):
    """Gaussian bump of the given standard deviation."""
    return np.exp(-0.5 * np.square(x / width))


def mix(a, b, t):
    return a + (b - a) * t


def spread(work, *arrays, chunk=60000, threads=3):
    """Run a pointwise function over long arrays, a few chunks at a time."""
    count = len(arrays[0])
    parts = [slice(i, i + chunk) for i in range(0, count, chunk)]
    with ThreadPoolExecutor(threads) as pool:
        done = list(pool.map(lambda s: work(*(a[s] for a in arrays)), parts))
    if isinstance(done[0], tuple):
        return tuple(np.concatenate(column) for column in zip(*done))
    return np.concatenate(done)


def unit(v):
    v = np.asarray(v, F)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


_LATTICE = np.random.default_rng(1913).random((64, 64, 64), F)


def noise(p, scale=1.0, seed=0):
    """Smooth value noise in [-1, 1]; scale is the size of a cell in mm."""
    q = p / scale + np.array([seed * 7.31, seed * 3.77, seed * 11.13], F)
    i = np.floor(q)
    f = (q - i).astype(F)
    i = i.astype(np.int32) & 63
    j = (i + 1) & 63
    f = f * f * f * (f * (f * 6 - 15) + 10)
    x, y, z = f[:, 0], f[:, 1], f[:, 2]
    L = _LATTICE

    def line(iy, iz):
        a = L[i[:, 0], iy, iz]
        return a + (L[j[:, 0], iy, iz] - a) * x

    lo = line(i[:, 1], i[:, 2])
    lo = lo + (line(j[:, 1], i[:, 2]) - lo) * y
    hi = line(i[:, 1], j[:, 2])
    hi = hi + (line(j[:, 1], j[:, 2]) - hi) * y
    return (lo + (hi - lo) * z) * 2 - 1


def fbm(p, scale, octaves=4, gain=0.5, seed=0):
    total, amp, norm = 0, 1.0, 0
    for o in range(octaves):
        total = total + noise(p, scale / 2 ** o, seed + o * 5) * amp
        norm += amp
        amp *= gain
    return total / norm


# ------------------------------------------------------------- primitives


def segment(p, a, b):
    """Distance to segment ab and the parameter of the closest point."""
    a, b = np.asarray(a, F), np.asarray(b, F)
    d = b - a
    t = np.clip(((p - a) @ d) / (d @ d), 0, 1)
    v = p - a - t[:, None] * d
    return np.sqrt((v * v).sum(1)), t


def cone(p, a, b, ra, rb):
    """Capsule whose radius goes from ra to rb."""
    d, t = segment(p, a, b)
    return d - (ra + (rb - ra) * t)


def ellipsoid(p, c, r, axes=None):
    q = p - np.asarray(c, F)
    if axes is not None:
        q = q @ np.asarray(axes, F).T
    r = np.asarray(r, F)
    k0 = np.sqrt(np.square(q / r).sum(1))
    k1 = np.sqrt(np.square(q / (r * r)).sum(1))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def sheet(p, corners, half):
    """Rounded triangular slab."""
    a, b, c = (np.asarray(x, F) for x in corners)
    ab, ac, ap = b - a, c - a, p - a
    n = np.cross(ab, ac)
    n = n / np.linalg.norm(n)
    # Barycentric projection, clamped on the edges.
    d00, d01, d11 = ab @ ab, ab @ ac, ac @ ac
    d20, d21 = ap @ ab, ap @ ac
    den = d00 * d11 - d01 * d01
    v = (d11 * d20 - d01 * d21) / den
    w = (d00 * d21 - d01 * d20) / den
    inside = (v >= 0) & (w >= 0) & (v + w <= 1)
    edge = np.minimum(np.minimum(segment(p, a, b)[0], segment(p, b, c)[0]), segment(p, c, a)[0])
    return np.where(inside, np.abs(ap @ n), edge) - half


# ------------------------------------------------------------ iso-surface


def gradient(field, p, eps=0.05):
    """Gradient of a field at points, from four samples."""
    k = np.array([[1, -1, -1], [-1, -1, 1], [-1, 1, -1], [1, 1, 1]], F)
    g = np.zeros_like(p)
    for d in k:
        g += field(p + d * eps)[:, None] * d
    return g / (4 * eps)


def project(field, p, rounds=3, limit=0.8):
    """Pull points onto the zero level of the field."""
    for _ in range(rounds):
        d = field(p)
        g = gradient(field, p)
        move = (d / np.maximum((g * g).sum(1), 0.2))[:, None] * g
        size = np.linalg.norm(move, axis=1, keepdims=True)
        p = p - move * np.minimum(1, limit / np.maximum(size, 1e-9))
    return p


def sample_grid(field, lo, hi, cell, band=3.0, chunk=1 << 20):
    """Field on a dense grid. Far from the surface a coarse pass is enough."""
    lo, hi = np.asarray(lo, F), np.asarray(hi, F)
    n = np.ceil((hi - lo) / cell).astype(int) + 1
    ratio = 4
    m = (n + ratio - 1) // ratio + 1
    axes = [lo[a] + np.arange(m[a], dtype=F) * cell * ratio for a in range(3)]
    pts = np.stack(np.meshgrid(*axes, indexing="ij"), -1).reshape(-1, 3)
    coarse = np.concatenate([field(pts[i:i + chunk]) for i in range(0, len(pts), chunk)]).reshape(m)
    full = coarse
    for a in range(3):
        idx = np.arange(n[a]) / ratio
        i0 = np.minimum(idx.astype(int), m[a] - 2)
        t = (idx - i0).astype(F).reshape([-1 if k == a else 1 for k in range(3)])
        full = np.take(full, i0, a) * (1 - t) + np.take(full, i0 + 1, a) * t
    near = np.abs(full) < band + cell * ratio
    where = np.argwhere(near)
    values = np.concatenate([field(lo + where[i:i + chunk].astype(F) * cell)
                             for i in range(0, len(where), chunk)])
    full[near] = values
    return full.astype(F), lo


def surface(field, lo, hi, cell, polish=2):
    """Quad mesh of the zero level: (points, quads)."""
    values, origin = sample_grid(field, lo, hi, cell)
    grid = vdb.FloatGrid(background=float(values.max()))
    grid.copyFromArray(values)
    pts, quads = grid.convertToQuads(isovalue=0.0)
    pts = pts.astype(F) * cell + origin
    quads = quads.astype(np.int32)
    # Keep the main body only: stray droplets come from thin overlaps.
    pts, quads = largest(pts, quads)
    return project(field, pts, polish), quads


def largest(pts, quads):
    parent = np.arange(len(pts))
    a, b = quads[:, [0, 1, 2]].ravel(), quads[:, [1, 2, 3]].ravel()
    while True:
        low = np.minimum(parent[a], parent[b])
        before = parent.copy()
        np.minimum.at(parent, a, low)
        np.minimum.at(parent, b, low)
        parent = parent[parent]
        if (parent == before).all():
            break
    ids, counts = np.unique(parent, return_counts=True)
    keep = parent == ids[counts.argmax()]
    index = np.cumsum(keep) - 1
    return pts[keep], index[quads[keep[quads[:, 0]]]]


# --------------------------------------------------------------- meshes


def to_mesh(name, pts, faces, scale=0.001, smooth=True):
    """Blender object from arrays; faces is an (m, 3) or (m, 4) array."""
    me = bpy.data.meshes.new(name)
    n = faces.shape[1]
    me.vertices.add(len(pts))
    me.vertices.foreach_set("co", (np.asarray(pts, F) * scale).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, n, dtype=np.int32))
    me.update(calc_edges=True)
    if smooth:
        me.polygons.foreach_set("use_smooth", np.ones(len(faces), bool))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def points_of(ob, scale=1000.0):
    me = ob.data
    co = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get("co", co)
    return co.reshape(-1, 3) * scale


def set_points(ob, pts, scale=0.001):
    ob.data.vertices.foreach_set("co", (np.asarray(pts, F) * scale).ravel())
    ob.data.update()


def normals_of(ob):
    me = ob.data
    out = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get("normal", out)
    return out.reshape(-1, 3)


def refine(ob, levels):
    """Split every face without moving the surface."""
    m = ob.modifiers.new("refine", "SUBSURF")
    m.subdivision_type = "SIMPLE"
    m.levels = m.render_levels = levels
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    bpy.data.meshes.remove(old)
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    return ob


def paint(ob, name, values):
    """Per-vertex colour layer (linear floats) read by the bake shaders."""
    values = np.asarray(values, F)
    if values.ndim == 1:
        values = np.repeat(values[:, None], 3, 1)
    data = np.ones((len(values), 4), F)
    data[:, :values.shape[1]] = values
    layer = ob.data.color_attributes.new(name, "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", data.ravel())


def relax(ob, values, rounds):
    """Average a per-vertex value with its neighbours, a few times over."""
    me = ob.data
    e = np.empty(len(me.edges) * 2, np.int32)
    me.edges.foreach_get("vertices", e)
    a, b = e[::2], e[1::2]
    n = len(values)
    degree = np.bincount(a, minlength=n) + np.bincount(b, minlength=n)
    out = np.asarray(values, np.float64)
    for _ in range(rounds):
        total = np.bincount(a, out[b], n) + np.bincount(b, out[a], n)
        out = 0.5 * out + 0.5 * total / np.maximum(degree, 1)
    return out.astype(F)
