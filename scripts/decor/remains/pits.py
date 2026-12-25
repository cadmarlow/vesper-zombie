# The open graves: real holes, as deep as somebody is tall and as dark as the
# lamp allows. The floor of the level has the same hole in it (see pit() in
# src/site/plan.js); the earth modelled here hides its edges.
import math, random
import bmesh
import numpy as np
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree
import clay
import forge as f
from bones import a_skull, lying, rib_bone
from burial import Heap, clods_round, dead_hand, nail, pebbles, rope_over
from craft import M, done, drop_faces, rand, tones
from graves import box2, step
from joinery import beam, snapped
from plants import Tubes
from stone import PALETTE, gather, stain, tint_faces, uv_box

NEEDS = ("graves", "plants", "fabric", "burial")
BORROWS = ("joinery", "bodies", "bones", "light")

PALETTE.update({
    # Under the black earth of the churchyard: loam, then grey clay.
    "mud.loam": ((0.6, 0.47, 0.35), 0.95, 2.0),
    "mud.clay": ((0.43, 0.405, 0.36), 0.7, 2.0),
})
# The hole in the floor: src/content/graves.js.
WIDE, LONG, DEEP = 0.5, 1.05, 1.95


class Hole:
    """A grave dug with a spade: every cut left its own facet in the walls."""

    def __init__(self, heap, voxel, seed):
        half = heap.half
        self.g = clay.Grid((-half[0], -half[1], -DEEP - 0.12), (half[0], half[1], 0.5), voxel)
        self.seed, self.heap = seed, heap

    def cavity(self, p, s_top):
        """Negative inside the hole. s_top: the ragged outline at the brink."""
        x, y, z = p[..., 0], p[..., 1], p[..., 2]
        down = np.clip(-z, 0, None)
        fade = step(down, 0.55)
        # It narrows under the brink, opens where the earth was soft, and
        # narrows again at the bottom.
        half = -0.05 + 0.05 * step(down, 0.4) - 0.045 * step(down - 0.9, 1.0)
        c = box2(x, y, 0, 0, WIDE, LONG, 0.07) - half
        c += (1 - fade) * s_top + fade * 0.045 * clay.fbm(p * 1.5, 3, self.seed)
        # Cuts of the spade: a hand's breadth and a half wide, each a little
        # deeper at its foot.
        side = np.abs(x) / WIDE > np.abs(y) / LONG
        u = np.where(side, y, x) + 7
        row = np.floor((z + 9) / 0.27 + 0.5 * np.sin(u * 3.1))
        col = np.floor(u / 0.165 + 0.5 * np.mod(row, 2) + 0.23 * np.sin(row * 5.3))
        luck = np.modf(np.abs(np.sin(row * 12.9898 + col * 78.233 + side * 3.7) * 43758.5453))[0]
        foot = np.modf((z + 9) / 0.27 + 0.5 * np.sin(u * 3.1))[0]
        c += fade * (0.034 * (luck - 0.5) + 0.03 * (foot - 0.5))
        c += 0.014 * clay.fbm(p * 11, 3, self.seed + 5) * (0.3 + 0.7 * fade)
        # The bottom, trampled.
        floor = -DEEP + 0.055 * clay.fbm(p * np.array((3.2, 3.2, 0), dtype=np.float32), 3, self.seed + 9) + 0.03
        return np.maximum(c, (floor - z) * 0.8)

    def mesh(self, h, s_top, slot, triangles, clods, slope=0.62):
        g, heap = self.g, self.heap
        p = g.p
        z = p[..., 2]
        earth = (z - h[:, :, None]) * slope
        near = np.abs(earth) < 0.085
        live = np.repeat((h > 0.015)[:, :, None], z.shape[2], axis=2)
        m = near & live
        q = p[m]
        big, _ = clay.cells(q * 7.5, self.seed)
        small, _ = clay.cells(q * 17, self.seed + 3)
        earth[m] -= clods * (0.075 * np.clip(0.52 - big, 0, 1) + 0.026 * np.clip(0.55 - small, 0, 1) + 0.012 * clay.fbm(q * 9, 3, self.seed) - 0.008)
        inside = (np.abs(p[..., 0]) < WIDE + 0.2) & (np.abs(p[..., 1]) < LONG + 0.2)
        hole = np.full(z.shape, 0.5, dtype=np.float32)
        top = np.repeat(s_top[:, :, None], z.shape[2], axis=2)
        hole[inside] = self.cavity(p[inside], top[inside])
        d = np.maximum(earth, -hole)
        # Only what somebody can see: no block of earth round it.
        ob = g.mesh(d, M(slot))
        half = np.array(heap.half)
        keep = lambda c: np.abs(c[:, 0]) < WIDE + 0.17
        keep2 = lambda c: np.abs(c[:, 1]) < LONG + 0.17
        wall = lambda c: np.max(np.abs(c[:, :2]) / half, axis=1) > 1 - 2 * g.voxel / min(half)
        drop_faces(ob, lambda c, n: ((c[:, 2] < -0.022) & ~(keep(c) & keep2(c))) | wall(c) | (c[:, 2] < -DEEP - 0.09) | ((c[:, 2] < 0.004) & (c[:, 2] > -0.03) & (n[:, 2] > 0.95) & (heap.over(c) < 0.006)))
        clay.crumbs(ob, 0.09)
        clay.reduce(ob, triangles, angle=48, spare=lambda c: c[:, 2] > -0.3)
        return uv_box(ob)


def layers(ob, slots, depths, seed):
    """Topsoil, loam, clay: a slot for each, their borders never straight."""
    me = ob.data
    for slot in slots[1:]:
        me.materials.append(M(slot))
    for q in me.polygons:
        c = q.center
        wander = 0.07 * noise.noise(Vector((c.x * 1.7, c.y * 1.7, seed))) + 0.03 * noise.noise(Vector((c.x * 6, c.y * 6, c.z * 6)))
        q.material_index = sum(c.z + wander < -d for d in depths)
    return ob


def wall_at(tree, y, z, side):
    """Where the wall of the hole is, on the right (1) or the left (-1)."""
    hit = tree.ray_cast(Vector((0, y, z)), Vector((side, 0, 0)))
    return hit[0] if hit[0] else Vector((side * 0.47, y, z))


def grave_open():
    """Open grave: thrown-up earth round a hole somebody dug in a hurry."""
    random.seed("grave-open")
    voxel = 0.0155
    heap = Heap((1.16, 1.72), voxel, 0.5)
    X, Y = heap.x, heap.y
    q = np.stack([X, Y, 0 * X], axis=-1)
    ragged = 0.06 * clay.fbm(q * 2.7, 2, 3) + 0.022 * clay.noise3(q * 9, 5)
    s = box2(X, Y, 0, 0, 0.5, 1.05, 0.07) + ragged
    a = np.arctan2(Y / 1.05, X / 0.5)
    around = clay.noise3(np.stack([np.cos(a) * 1.4, np.sin(a) * 1.4, 0 * a], axis=-1), 2)
    H = 0.235 + 0.07 * around + 0.07 * np.clip(-X / 0.5, 0, 1)
    # The front end was trodden down by what came out of it.
    H *= 1 - 0.5 * step(-Y - 0.86, 0.4) * step(0.45 - np.abs(X + 0.05), 0.3)
    wide = 0.4 + 0.1 * around
    out = np.clip((s - 0.09) / wide, 0, 1)
    h = np.where(s > 0.07, H * (1 - out * out * (3 - 2 * out)), H * np.clip((s + 0.05) / 0.12, 0, 1) ** 0.55)
    heap.h = h
    hole = Hole(heap, voxel, 4.0)
    # Under the brink the ground is there again: only the hole is missing.
    earth = hole.mesh(np.where(s < 0.07, np.maximum(h, 0.02), h), ragged, "mud.dark", 6400, 1.0)
    layers(earth, ("mud.dark", "mud.loam", "mud.clay"), (0.46, 1.18), 4.0)
    bm = bmesh.new()
    bm.from_mesh(earth.data)
    tree = BVHTree.FromBMesh(bm)
    floor = lambda x, y: (tree.ray_cast(Vector((x, y, -0.4)), Vector((0, 0, -1)))[0] or Vector((x, y, -DEEP + 0.03))).z
    # What little light there is does not go down there.
    tones(earth, lambda c: 0.8 * max(0, min(1, (0.1 - c.z) / 1.7)) ** 0.8 if max(abs(c.x) - 0.56, abs(c.y) - 1.11) < 0 else 0.0)
    # The clay sweats, and the bottom never dries.
    stain(earth, lambda c: 0.5 * max(0, 0.35 + noise.noise(c * 2.6)) if c.z > -0.3 else max(0, 0.42 + 0.75 * noise.noise(Vector((c.x * 5, c.y * 5, c.z * 0.9))) + 1.6 * max(0, -1.45 - c.z)))
    parts = [earth]
    # Roots cut by the spade hang out of the first two feet of earth.
    t = Tubes("bark.dead")
    for k in range(44):
        side = random.choice((-1, 1))
        z = rand(-0.62, 0.02) if k > 9 else rand(0.02, 0.14)
        if k % 5:
            y = rand(-0.95, 0.95)
            root = wall_at(tree, y, min(z, -0.02), side) if z < 0 else Vector((side * 0.52, y, z))
            d = Vector((-side, rand(-0.6, 0.6), 0.1))
        else:
            end = random.choice((-1, 1))
            hit = tree.ray_cast(Vector((rand(-0.35, 0.35), 0, min(z, -0.02))), Vector((0, end, 0)))[0]
            root = hit or Vector((rand(-0.35, 0.35), end * 1.03, z))
            d = Vector((rand(-0.6, 0.6), -end, 0.1))
        root = root - d.normalized() * 0.02
        thick = random.random() < 0.18
        pts, r, p = [], rand(0.011, 0.019) if thick else rand(0.0025, 0.008), root
        n = 6 if thick else 5
        for i in range(n):
            pts.append(p.copy())
            d = (d + Vector((rand(-0.35, 0.35), rand(-0.35, 0.35), -0.2 if thick else -0.42))).normalized()
            p = p + d * (rand(0.035, 0.07) if thick else rand(0.05, 0.12))
            p.x = max(-0.42, min(0.42, p.x)) if abs(root.x) > 0.4 else p.x
        t.add(pts, [r * (1 - 0.16 * i) for i in range(n)], 4 if thick else 3, tip=True, tone=0.3)
    parts.append(t.done())
    parts += pebbles(heap, 26, (1.0, 1.5))
    # Stones the spade went round.
    for k in range(17):
        z, side = -rand(0.25, 1.7), random.choice((-1, 1))
        at = wall_at(tree, rand(-0.95, 0.95), z, side)
        r = rand(0.018, 0.05)
        o = f.lathe(M("limestone.old"), [(0, -0.6), (0.8, -0.35), (1, 0.05), (0.62, 0.5), (0, 0.62)], 7, smooth=50)
        f.rough(o, 0.35, 1.3, rand(0, 90))
        f.place(o, scale=(r * rand(0.8, 1.3), r * rand(0.8, 1.5), r * rand(0.6, 1.0)))
        parts.append(uv_box(tint_faces(f.place(o, tuple(at), (rand(-60, 60), rand(-60, 60), rand(0, 360))), 0.35 + 0.3 * min(1, -z / 1.6))))
    # The churchyard was full long ago. The spade went through the others.
    skull = f.place(a_skull(0, 420), rot=(-12, 24, 0))
    f.place(skull, rot=(0, 0, -64))
    at = wall_at(tree, -0.34, -0.96, -1)
    parts.append(tint_faces(f.place(skull, (at.x - 0.03, at.y, at.z)), 0.42))
    for kind, y, z, side, yaw, pitch in (("femur", 0.42, -0.88, 1, 14, -9), ("tibia", 0.5, -0.99, 1, -22, 6), ("humerus", -0.62, -1.1, -1, 20, 14), ("radius", -0.12, -1.06, -1, -12, -20)):
        at = wall_at(tree, y, z, side)
        o = lying(kind, 0, 0, 0, yaw, rand(0, 360), pitch, 110)
        parts.append(tint_faces(f.place(o, (at.x + side * 0.1, at.y, at.z)), 0.45))
    # At the bottom, what is left of a box, and of who was in it.
    for (x, y, yaw, long_, wide_), end in (((-0.19, 0.42, 82, 1.05, 0.2), 1), ((0.2, -0.5, 97, 0.8, 0.17), -1), ((0.27, 0.62, 71, 0.55, 0.14), 1)):
        o = beam(M("oldwood.rot"), (long_, wide_, 0.024), b=0.003, warp=0.012, cuts=3, tone=0.45)
        snapped(o, end, 0.07)
        parts.append(f.place(o, (x, y, floor(x, y) + 0.018), (rand(-5, 5), rand(-3, 3), yaw)))
    parts.append(tint_faces(f.place(rib_bone(1.0), (0.08, 0.2, floor(0.08, 0.2) + 0.045), (8, 12, 40)), 0.3))
    parts.append(tint_faces(f.place(rib_bone(0.95), (0.03, 0.29, floor(0.03, 0.29) + 0.04), (-6, 8, 58)), 0.3))
    # Somebody else reached for the edge, and the earth closed on them.
    for y, z, side, rot, hand in ((0.52, -1.36, -1, (12, 74, 8), 1), (-0.7, -1.52, 1, (-14, -70, -12), -1)):
        at = wall_at(tree, y, z, side)
        o = dead_hand((0, 0, 0), rot, hand, 0.55, 0.26)
        parts.append(f.place(o, (at.x + side * 0.02, at.y, at.z)))
    fallen = clods_round([(-0.42, -0.95), (0.42, -0.95), (0.42, 0.95), (-0.42, 0.95)], 16, -0.16, size=(0.03, 0.085))
    for o in fallen:
        c = clay.coords(o).mean(axis=0)
        parts.append(tint_faces(f.place(o, (0, 0, floor(float(np.clip(c[0], -0.4, 0.4)), float(np.clip(c[1], -0.95, 0.95))))), 0.5))
    # One of the bearers' ropes still runs down into it.
    outside = rope_over(heap, [(1.1, 0.52), (0.86, 0.4), (0.66, 0.44), (0.5, 0.41)])
    parts.append(outside)
    brink = Vector((0.5, 0.41, heap.at(0.52, 0.41) + 0.015))
    pts = [brink, Vector((0.44, 0.41, brink.z - 0.06))]
    for k in range(9):
        z = -0.05 - 0.15 * k
        wall = wall_at(tree, 0.41 + 0.02 * math.sin(k), z, 1)
        pts.append(Vector((wall.x - 0.022, 0.41 + 0.02 * math.sin(k * 1.7), z)))
    parts.append(f.tube(M("burlap.rope"), pts, 0.011, 5))
    # Their board broke under the last of them: half of it is still there,
    # the other half went down with him.
    half = beam(M("oldwood.dark"), (0.86, 0.2, 0.034), b=0.005, warp=0.016, cuts=2)
    snapped(half, 1, 0.09)
    parts.append(f.place(half, (-0.66, 0.79, 0.3), (3, 1.5, 7)))
    down = beam(M("oldwood.dark"), (0.9, 0.2, 0.034), b=0.005, warp=0.016, cuts=2)
    snapped(down, -1, 0.09)
    f.place(down, rot=(0, -64, 0))
    parts.append(f.place(down, (0.2, 0.83, -DEEP + 0.46), (0, 0, 9)))
    parts.append(nail((-0.98, 0.79, 0.345)))
    bm.free()
    # `done` takes whatever lies this deep for a piece that got away. Nothing
    # closes the hole from below: no ground.
    ob = f.place(gather(parts), (0, 0, DEEP))
    return f.place(done(ob, "grave-open", ao=0.3, samples=32, ground=False), (0, 0, -DEEP))


PROPS = {"grave-open": grave_open}
