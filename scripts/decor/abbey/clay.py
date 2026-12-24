# Sculpting for shapes no lathe or box can make: signed distance fields and
# noise on numpy grids, meshed by OpenVDB, then reduced. The reduced mesh
# keeps the normals of the dense one, so few triangles still shade like clay.
import math
import bpy, bmesh
import numpy as np
import openvdb
from mathutils import Euler
from mathutils.bvhtree import BVHTree
import forge as f

_rng = np.random.RandomState(11)
_PERM = np.tile(_rng.permutation(256), 3)
_GRAD = _rng.normal(size=(256, 3)).astype(np.float32)
_GRAD /= np.linalg.norm(_GRAD, axis=1)[:, None]


# ---------------------------------------------------------------------- noise
def noise3(p, seed=0):
    """Gradient noise in about -1..1 at points of shape (..., 3)."""
    p = np.asarray(p, dtype=np.float32) + np.float32(seed * 17.31 + 100)
    i = np.floor(p).astype(np.int32)
    r = p - i
    i &= 255
    w = r * r * r * (r * (r * 6 - 15) + 10)
    out = np.zeros(p.shape[:-1], dtype=np.float32)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = _PERM[_PERM[_PERM[i[..., 0] + dx] + i[..., 1] + dy] + i[..., 2] + dz]
                g = _GRAD[h & 255]
                d = g[..., 0] * (r[..., 0] - dx) + g[..., 1] * (r[..., 1] - dy) + g[..., 2] * (r[..., 2] - dz)
                d *= w[..., 0] if dx else 1 - w[..., 0]
                d *= w[..., 1] if dy else 1 - w[..., 1]
                d *= w[..., 2] if dz else 1 - w[..., 2]
                out += d
    return out * 1.7


def fbm(p, octaves=4, seed=0, gain=0.5):
    p = np.asarray(p, dtype=np.float32)
    out, a, total = 0, 1.0, 0
    for k in range(octaves):
        out = out + noise3(p * 2.03 ** k, seed + k * 3.7) * a
        total += a
        a *= gain
    return out / total


def cells(p, seed=0):
    """Distances to the nearest and second nearest random point (Worley)."""
    p = np.asarray(p, dtype=np.float32) + np.float32(seed * 13.7 + 50)
    i = np.floor(p).astype(np.int32)
    r = p - i
    i &= 255
    best = np.full(p.shape[:-1], 9, dtype=np.float32)
    second = best.copy()
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                h = _PERM[_PERM[_PERM[(i[..., 0] + dx) & 255] + ((i[..., 1] + dy) & 255)] + ((i[..., 2] + dz) & 255)] & 255
                g = _GRAD[h] * 0.45 + 0.5
                d = np.sqrt((g[..., 0] + dx - r[..., 0]) ** 2 + (g[..., 1] + dy - r[..., 1]) ** 2 + (g[..., 2] + dz - r[..., 2]) ** 2)
                second = np.minimum(second, np.maximum(best, d))
                best = np.minimum(best, d)
    return best, second


# --------------------------------------------------------------------- fields
class Grid:
    """Regular sampling of a box; `p` holds the positions, (nx, ny, nz, 3)."""

    def __init__(self, lo, hi, voxel):
        self.lo, self.voxel = np.array(lo, dtype=np.float32), voxel
        n = [int(math.ceil((hi[i] - lo[i]) / voxel)) + 1 for i in range(3)]
        axes = [self.lo[i] + voxel * np.arange(n[i], dtype=np.float32) for i in range(3)]
        self.p = np.stack(np.meshgrid(*axes, indexing="ij"), axis=-1)

    def mesh(self, field, material=None):
        """Surface of field = 0; the inside is negative."""
        grid = openvdb.FloatGrid(1.0)
        grid.copyFromArray(np.ascontiguousarray(field, dtype=np.float32))
        pts, quads = grid.convertToQuads(isovalue=0.0)
        ob = from_arrays(pts * self.voxel + self.lo, quads, material)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        if bm.calc_volume(signed=True) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(ob.data)
        bm.free()
        return ob


def from_arrays(points, faces, material=None):
    points, faces = np.asarray(points, dtype=np.float32), np.asarray(faces, dtype=np.int32)
    me = bpy.data.meshes.new("clay")
    n, k = faces.shape if len(faces) else (0, 4)
    me.vertices.add(len(points))
    me.vertices.foreach_set("co", points.ravel())
    me.loops.add(n * k)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(n)
    me.polygons.foreach_set("loop_start", np.arange(0, n * k, k, dtype=np.int32))
    me.update(calc_edges=True)
    me.validate()
    if material:
        me.materials.append(material)
    return f.link(bpy.data.objects.new("clay", me))


def smin(a, b, k):
    """Union with a fillet of about k."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def ball(p, c, r):
    return np.linalg.norm(p - np.asarray(c, dtype=np.float32), axis=-1) - r


def blob(p, c, radii, rot=None):
    """Ellipsoid (approximate distance). rot: Euler angles in degrees."""
    q = p - np.asarray(c, dtype=np.float32)
    if rot:
        q = q @ np.array(_euler(rot), dtype=np.float32)
    r = np.asarray(radii, dtype=np.float32)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def _euler(rot):
    return Euler([math.radians(a) for a in rot]).to_matrix()


def limb(p, a, b, ra, rb=None):
    """Capsule with two radii."""
    rb = ra if rb is None else rb
    a, b = np.asarray(a, dtype=np.float32), np.asarray(b, dtype=np.float32)
    d = b - a
    t = np.clip(((p - a) @ d) / max(float(d @ d), 1e-12), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * d, axis=-1) - (ra + (rb - ra) * t)


def slabbox(p, c, half, r=0.0, rot=None):
    q = p - np.asarray(c, dtype=np.float32)
    if rot:
        q = q @ np.array(_euler(rot), dtype=np.float32)
    q = np.abs(q) - (np.asarray(half, dtype=np.float32) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(axis=-1), 0) - r


# ------------------------------------------------------------------- reducing
def coords(ob):
    co = np.empty(len(ob.data.vertices) * 3, dtype=np.float32)
    ob.data.vertices.foreach_get("co", co)
    return co.reshape(-1, 3)


def normals(ob):
    no = np.empty(len(ob.data.vertices) * 3, dtype=np.float32)
    ob.data.vertices.foreach_get("normal", no)
    return no.reshape(-1, 3)


def move(ob, co):
    ob.data.vertices.foreach_set("co", np.asarray(co, dtype=np.float32).ravel())
    ob.data.update()
    return ob


def push(ob, fn):
    """Displace along the normals by fn(positions, normals) in metres."""
    co, no = coords(ob), normals(ob)
    return move(ob, co + no * np.asarray(fn(co, no), dtype=np.float32)[:, None])


def smooth(ob, times=2, factor=0.5):
    m = ob.modifiers.new("s", "SMOOTH")
    m.iterations, m.factor = times, factor
    return f.apply(ob)


def crumbs(ob, size=0.05):
    """Drop the loose bits smaller than `size` that noise and cuts leave
    hanging in the air, and the larger scraps of a few faces that the
    reduction tears off. Small pieces have smaller crumbs."""
    size = min(size, 0.3 * max(ob.dimensions))
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    seen, small = set(), []
    for start in bm.verts:
        if start in seen:
            continue
        seen.add(start)
        part, stack = [start], [start]
        while stack:
            for e in stack.pop().link_edges:
                for v in e.verts:
                    if v not in seen:
                        seen.add(v)
                        part.append(v)
                        stack.append(v)
        reach = max(max(v.co[i] for v in part) - min(v.co[i] for v in part) for i in range(3))
        if reach < size or len(part) < 14 and reach < 3 * size:
            small += part
    if small:
        bmesh.ops.delete(bm, geom=small, context="VERTS")
        bm.to_mesh(ob.data)
    bm.free()
    return ob


def unfold(ob, dense):
    """The reduction lays some triangles back over their neighbours: from the
    front, a black notch in the surface. Collapse those that face against the
    sculpt and share a sharp crease with one that does not."""
    bm = bmesh.new()
    bm.from_mesh(dense.data)
    tree = BVHTree.FromBMesh(bm)
    bm.clear()
    bm.from_mesh(ob.data)

    def against(q):
        n = tree.find_nearest(q.calc_center_median())[1]
        return n is not None and q.normal.dot(n) < -0.1
    for _ in range(6):
        bm.normal_update()
        wrong = {q for q in bm.faces if against(q)}
        edges, busy = [], set()
        for q in wrong:
            if any(o.normal.dot(q.normal) < -0.3 for e in q.edges for o in e.link_faces if o not in wrong):
                e = min(q.edges, key=lambda e: e.calc_length())
                if not busy & set(e.verts):
                    edges.append(e)
                    busy |= set(e.verts)
        if not edges:
            break
        bmesh.ops.collapse(bm, edges=edges)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4])
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def reduce(ob, triangles, keep_normals=True, angle=60, spare=None):
    """Decimate to a budget and borrow the shading of the dense mesh.
    spare(positions) -> bool: the part that deserves more triangles."""
    dense = ob.copy()
    dense.data = ob.data.copy()
    f.link(dense)
    for p in dense.data.polygons:
        p.use_smooth = True
    m = ob.modifiers.new("d", "DECIMATE")
    m.ratio = min(1, triangles / max(1, f.count(ob)))
    if spare:
        # Weight 0 would freeze a vertex for good: the spared ones get a little.
        group, dear = ob.vertex_groups.new(name="plain"), spare(coords(ob))
        for which, weight in ((dear, 0.3), (~dear, 1.0)):
            group.add([int(i) for i in np.flatnonzero(which)], weight, "REPLACE")
        m.vertex_group, m.vertex_group_factor = "plain", 1.0
    f.apply(ob)
    ob.vertex_groups.clear()
    crumbs(unfold(ob, dense))
    f.shade(ob, angle)
    if keep_normals:
        t = ob.modifiers.new("n", "DATA_TRANSFER")
        t.object = dense
        t.use_loop_data = True
        t.data_types_loops = {"CUSTOM_NORMAL"}
        t.loop_mapping = "POLYINTERP_NEAREST"
        f.apply(ob)
    bpy.data.objects.remove(dense)
    return ob


def blur2(a, cells_):
    """Three box passes: close enough to a Gaussian."""
    a = a.astype(np.float32)
    n = max(1, int(cells_))
    k = np.ones(2 * n + 1, dtype=np.float32) / (2 * n + 1)
    for _ in range(3):
        for axis in (0, 1):
            pad = [(n, n) if i == axis else (0, 0) for i in range(2)]
            b = np.pad(a, pad, mode="edge")
            a = np.apply_along_axis(lambda r: np.convolve(r, k, mode="valid"), axis, b)
    return a
