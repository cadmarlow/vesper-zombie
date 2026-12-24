# Carved ornament: leaf capitals, vault bosses. Sculpted as distance fields,
# then reduced, so the leaves really grow out of the bell.
import math, random
import bmesh
import numpy as np
import clay
import forge as f
from stone import uv_box


def bundle(p, members, grow):
    """Distance to a bundle of shafts swollen by `grow` (array along z)."""
    d = None
    for x, y, r, *_ in members:
        k = np.hypot(p[..., 0] - x, p[..., 1] - y) - r
        d = k if d is None else np.minimum(d, k)
    return d - grow


def frond(p, field, origin, bearing, r, z0, z1, width, out, curl=True, seed=0.0):
    """Adds one leaf to a field: a broad stem hugging the bell, lobed on its
    sides, ending in a rolled bud (crocket) or in a bent tip."""
    a = math.radians(bearing)
    d = np.array((math.cos(a), math.sin(a), 0), dtype=np.float32)
    s = np.array((-math.sin(a), math.cos(a), 0), dtype=np.float32)
    o = np.array((origin[0], origin[1], 0), dtype=np.float32)
    q = p - o
    # Local frame: across the leaf, away from the bell, up.
    x, y, z = q @ s, q @ d - r, q[..., 2] - z0
    near = (np.abs(x) < width * 1.6) & (y > -0.06) & (y < out + width * 1.3) & (z > -0.02) & (z < z1 - z0 + width)
    if not near.any():
        return field
    x, y, z = x[near], y[near], z[near]
    h = z1 - z0
    t = np.clip(z / h, 0, 1)
    lean = out * t ** 2.4
    w = width * (0.42 + 0.35 * np.sin(np.clip(t * 1.25, 0, 1) * math.pi) + 0.1 * np.cos(t * 17 + seed))
    if not curl:
        w = width * (0.55 + 0.4 * np.sin(t * math.pi * 0.62 + 0.7) + 0.13 * np.cos(t * 19 + seed)) * np.clip((1.02 - t) * 3.2, 0, 1) ** 0.6
    # Blade: hollow on both sides of a raised midrib.
    k = np.abs(x) / np.maximum(w, 1e-3)
    ridge = 0.010 * np.exp(-(k / 0.16) ** 2) - 0.006 * np.exp(-((k - 0.42) / 0.2) ** 2) + 0.004 * np.exp(-((k - 0.8) / 0.2) ** 2)
    ridge += 0.003 * np.cos(t * 34 + k * 5)
    blade = np.maximum(np.abs(y - lean + 0.004) - 0.012 - ridge * width / 0.07, (k - 1) * np.maximum(w, 0.01) * 0.8)
    blade = np.maximum(blade, np.maximum(-z, z - h))
    if curl:
        c = (0.0, out + width * 0.12, h - width * 0.3)
        def lobe(cx, cy, cz, rr):
            return np.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) - rr
        head = lobe(*c, width * 0.5)
        for side in (-1, 1):
            head = clay.smin(head, lobe(side * width * 0.5, c[1] - width * 0.12, c[2] - width * 0.05, width * 0.36), 0.008)
            head = clay.smin(head, lobe(side * width * 0.27, c[1] + width * 0.3, c[2] - width * 0.33, width * 0.27), 0.006)
        # The roll of the leaf reads as a groove running round the bud.
        roll = np.sqrt((y - c[1]) ** 2 + (z - c[2]) ** 2)
        head += 0.0055 * np.cos(roll / width * 21) + 0.004 * np.cos(x / width * 16)
        blade = clay.smin(blade, head, 0.02)
    grown = field.copy()
    grown[near] = clay.smin(field[near], blade, 0.007)
    return grown


def capital(material, members, z0, z1, leaves, bell, voxel=0.0115, triangles=1500, at=(0, 0), wear=0.004, cut=None, back=False):
    """members: bundle of shafts (see stone.cluster). bell: (height 0..1,
    swelling) points. leaves: dicts for frond(). cut: planes (co, no) whose
    positive side is thrown away."""
    reach = max(math.hypot(m[0], m[1]) + m[2] for m in members) + max(g for _, g in bell) + 0.11
    g = clay.Grid((-reach, -reach, z0 - 0.03), (reach, reach, z1 + 0.02), voxel)
    p = g.p
    t = np.clip((p[..., 2] - z0) / (z1 - z0), 0, 1)
    grow = np.interp(t, [b[0] for b in bell], [b[1] for b in bell])
    field = bundle(p, members, grow)
    for leaf in leaves:
        field = frond(p, field, (0, 0), seed=random.random() * 6, **leaf)
    field = np.maximum(field, np.maximum(z0 - p[..., 2], p[..., 2] - z1))
    n = clay.fbm(p * 9, 3, random.random() * 40)
    field = field + wear * (n + 0.6 * np.abs(clay.fbm(p * 26, 2, 5)))
    ob = g.mesh(field, material)
    if cut:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        for co, no in cut:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no, clear_outer=True)
        bm.to_mesh(ob.data)
        bm.free()
    # Nobody sees the flat top: it lies under the abacus.
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    ends = [q for q in bm.faces if q.normal.z > 0.9 and q.calc_center_median().z > z1 - 0.006]
    bmesh.ops.delete(bm, geom=ends, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    clay.reduce(ob, triangles, angle=50)
    uv_box(ob)
    return f.place(ob, (at[0], at[1], 0))


def boss(material, r, z, triangles=420, petals=8):
    """Keystone hanging where the ribs cross: a rosette of curled leaves."""
    g = clay.Grid((-r - 0.05, -r - 0.05, -0.2), (r + 0.05, r + 0.05, 0.16), 0.014)
    p = g.p
    rad, a = np.hypot(p[..., 0], p[..., 1]), np.arctan2(p[..., 1], p[..., 0])
    disc = np.maximum(rad - r * (0.9 + 0.1 * np.cos(petals * a)), np.abs(p[..., 2] - 0.05) - 0.1)
    fold = 0.03 * np.cos(petals * a) * np.clip(rad / r, 0, 1) - 0.05 * np.cos(np.clip(rad / r, 0, 1) * 7.5)
    bowl = np.maximum(rad - r * (0.86 + 0.12 * np.cos(petals * a)), -(p[..., 2] + 0.07 - fold * 0.8 + 0.25 * (rad / r) ** 2 * -0.12))
    field = np.minimum(np.maximum(bowl, p[..., 2] - 0.1), disc)
    field = np.minimum(field, clay.ball(p, (0, 0, -0.07), r * 0.26))
    field += 0.006 * clay.fbm(p * 11, 3, random.random() * 30)
    ob = g.mesh(field, material)
    clay.reduce(ob, triangles, angle=50)
    uv_box(ob)
    return f.place(ob, (0, 0, z))
