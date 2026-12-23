# Heaps. What is loose in a ruin only looks right when it was really dropped:
# solid pieces fall under Bullet, sheets settle on whatever lies there already.
import bpy, math
import numpy as np
from mathutils import Euler, Matrix, Vector
import parts as P
import stock as S
from parts import rnd


def drop(pieces, solids=(), frames=150, friction=0.8, fence=None, damping=0.3):
    """Let pieces fall on the solids and on the floor until they rest. A piece
    is a mesh, or a list of meshes that move with the first one. The convex
    hull of that first mesh is what collides. `fence`: (rx, ry) of an unseen
    wall that keeps the heap together."""
    groups = [list(g) if isinstance(g, (list, tuple)) else [g] for g in pieces]
    scene = bpy.context.scene
    layer = bpy.context.view_layer
    scene.frame_start, scene.frame_end = 1, frames
    scene.frame_set(1)
    scene.use_gravity, scene.gravity = True, (0, 0, -9.81)
    bpy.ops.rigidbody.world_add()
    world = scene.rigidbody_world
    world.substeps_per_frame, world.solver_iterations = 10, 25
    world.point_cache.frame_start, world.point_cache.frame_end = 1, frames
    floor = P.box("concrete", (8, 8, 1), (0, 0, -0.5), b=0)

    def body(ob, kind, shape):
        layer.objects.active = ob
        bpy.ops.rigidbody.object_add(type=kind)
        r = ob.rigid_body
        r.collision_shape, r.friction, r.restitution = shape, friction, 0.03
        r.use_margin, r.collision_margin = True, 0.0008
        return r
    # Bullet centres a "BOX" on the origin of the object, not on its mesh.
    body(floor, "PASSIVE", "CONVEX_HULL")
    walls = []
    for k in range(20 if fence else 0):
        a = math.tau * k / 20
        x, y = fence[0] * math.cos(a), fence[1] * math.sin(a)
        # Leaning outward, so that nothing is stacked against it.
        wall = P.box("concrete", (0.1, 0.42 * max(fence), 6), (x + 0.05 * math.cos(a), y + 0.05 * math.sin(a), 2.95), (0, 0, math.degrees(math.atan2(y * fence[0], x * fence[1]))), b=0)
        P.warp(wall, lambda v: v + Vector((math.cos(a), math.sin(a), 0)) * max(0.0, 0.5 - v.z) * -0.12)
        body(wall, "PASSIVE", "CONVEX_HULL").friction = 0.1
        walls.append(wall)
    for ob in solids:
        body(ob, "PASSIVE", "MESH")
    centres = []
    for group in groups:
        ob = group[0]
        co = [v.co for v in ob.data.vertices]
        lo, hi = (Vector([pick(v[i] for v in co) for i in range(3)]) for pick in (min, max))
        c = (lo + hi) / 2
        centres.append(c)
        for part in group:
            part.data.transform(Matrix.Translation(-c))
        ob.location = c
        size = hi - lo
        r = body(ob, "ACTIVE", "CONVEX_HULL")
        r.mass = max(0.05, 900 * size.x * size.y * size.z)
        r.linear_damping, r.angular_damping = 0.12, damping
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    at = [group[0].evaluated_get(dg).matrix_world.copy() for group in groups]
    bpy.ops.rigidbody.world_remove()
    for group, m in zip(groups, at):
        for part in group:
            part.matrix_world = Matrix()
            part.data.transform(m)
            part.data.update()
    for ob in (floor, *walls):
        bpy.data.objects.remove(ob)
    scene.frame_set(1)
    return pieces


class Ground:
    """Height of what lies on the floor, on a raster of `cell` metres."""

    def __init__(self, half=1.3, cell=0.012):
        self.half, self.cell = half, cell
        n = int(2 * half / cell) + 1
        self.z = np.zeros((n, n), np.float32)

    def _index(self, x, y):
        n = len(self.z) - 1
        return (min(n, max(0, int(round((x + self.half) / self.cell)))), min(n, max(0, int(round((y + self.half) / self.cell)))))

    def at(self, x, y, reach=0.0):
        """Highest point within `reach`."""
        i, j = self._index(x, y)
        k = int(math.ceil(reach / self.cell))
        return float(self.z[max(0, i - k):i + k + 1, max(0, j - k):j + k + 1].max())

    def slope(self, x, y, reach=0.04):
        """Normal of the surface around a point."""
        dx = self.at(x + reach, y) - self.at(x - reach, y)
        dy = self.at(x, y + reach) - self.at(x, y - reach)
        return Vector((-dx, -dy, 2 * reach)).normalized()

    def press(self, *objects):
        """Add objects to the surface."""
        for ob in objects:
            me = ob.data
            me.calc_loop_triangles()
            co = [v.co for v in me.vertices]
            for t in me.loop_triangles:
                a, b, c = (co[i] for i in t.vertices)
                n = 1 + int(max((b - a).length, (c - a).length, (c - b).length) / self.cell)
                for i in range(n + 1):
                    for j in range(n + 1 - i):
                        q = a + (b - a) * (i / n) + (c - a) * (j / n)
                        k = self._index(q.x, q.y)
                        if q.z > self.z[k]:
                            self.z[k] = q.z
        return self


def sprinkle(p, ground, n, make, spread, near=0.0, sink=0.3):
    """Crumbs on the ground: thick near the heap, rare further away.
    `make(size)` -> mesh about its own centre; `spread`: (rx, ry)."""
    for _ in range(n):
        a, t = rnd(0, math.tau), near + (1 - near) * rnd(0, 1) ** 0.8
        x, y = math.cos(a) * spread[0] * t, math.sin(a) * spread[1] * t
        size = (0.006 + 0.030 * rnd(0, 1) ** 2.2) * (1.35 - 0.7 * t)
        ob = make(size)
        q = ground.slope(x, y).rotation_difference(Vector((0, 0, 1))).inverted()
        low = min(v.co.z for v in ob.data.vertices)
        ob.data.transform(Matrix.Translation((x, y, ground.at(x, y) - low * (1 - sink))) @ q.to_matrix().to_4x4())
        p.add(ob)


def rest(p, ground, group, x, y, turn=0, tilt=4, over=0.0):
    """Put a flat piece down without a simulation: it takes the slope of the
    ground and lies on the highest thing it touches. `over`: chance to show
    its back."""
    flip = 180 if rnd(0, 1) < over else 0
    lean = Euler([math.radians(q) for q in (rnd(-tilt, tilt) + flip, rnd(-tilt, tilt), turn)]).to_matrix()
    reach = max(max(abs(v.co.x), abs(v.co.y)) for v in group[0].data.vertices)
    slope = Vector((0, 0, 1)).rotation_difference(ground.slope(x, y, max(0.03, reach * 0.6))).to_matrix()
    m = (slope @ lean).to_4x4()
    pts = [m @ v.co for v in group[0].data.vertices]
    z = max(ground.at(x + q.x, y + q.y) - q.z for q in pts) - 0.0015
    for ob in group:
        ob.data.transform(Matrix.Translation((x, y, z)) @ m)
        ob.data.update()
        p.add(ob)
    ground.press(*group)


def lay(p, ground, x, y, turn=0, size=(0.21, 0.297), curl=0.02, lines=0, slot="paper", nx=3, ny=4, stiff=0.036):
    """Sheet that settles on the ground, then belongs to it."""
    base = S.curled(size, curl)
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))

    def shape(u, v):
        q = base(u, v)
        q.z += ground.at(x + q.x * c - q.y * s, y + q.x * s + q.y * c, stiff)
        return q
    sheet = S.page(p, (x, y, 0), turn, size, lines=lines, slot=slot, nx=nx, ny=ny, shape=shape)
    ground.press(sheet)
    return sheet


def flatten(objects, a=0.035):
    """Weight of a heap of paper: what lies high sinks most, and every sheet
    stays above the one it covers."""
    for ob in objects:
        P.warp(ob, lambda v: Vector((v.x, v.y, a * math.log1p(max(0.0, v.z) / a))))
