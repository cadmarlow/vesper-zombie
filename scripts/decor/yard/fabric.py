# Sheets: a cloth simulation reduced to few triangles that keep the shading of
# the full one. Linen and sackcloth are drawn from both sides by the game, so
# one layer is enough.
import math
import bpy
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
from craft import M, Skin
from stone import build, face_floats


def drape(slot, size, at, turn, solids, triangles=260, cell=0.032, frames=60, gather_=0.75, torn=0.12, holes=0.0, seed=1.0, floor=True, laid=False, hold=0.0):
    """Torn sheet dropped on something. size: (width, length); at: centre it
    falls from; turn: bearing in degrees. gather_: how far it was bunched up
    before it fell, which is where the folds come from. laid: it starts just
    above the ground everywhere, where it would slide down a slope. hold: share
    of its length, at the far end, that is caught in something."""
    under = Skin(*solids) if laid else None
    nx, ny = max(3, round(size[0] / cell)), max(3, round(size[1] / cell))
    c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
    rest, start, uv = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            x, y = (i / nx - 0.5) * size[0], (j / ny - 0.5) * size[1]
            rest.append((x, y, 0))
            uv.append((x + seed, y + seed * 0.7))
            wave = noise.noise(Vector((x * 9, y * 1.8, seed))) + 0.6 * noise.noise(Vector((x * 16 + y * 4, y * 5, seed + 4)))
            px, py = x * gather_, y * (0.5 + 0.5 * gather_)
            x, y = at[0] + px * c - py * s, at[1] + px * s + py * c
            hit = under.cast((x, y, 3), (0, 0, -1)) if laid else None
            start.append((x, y, (hit[0].z if hit else 0) + at[2] + (0.05 if laid else 0.1) * wave))
    faces = []
    for j in range(ny):
        for i in range(nx):
            u, v = (i + 0.5) / nx - 0.5, (j + 0.5) / ny - 0.5
            edge = max(abs(u), abs(v)) * 2
            if edge > 1 - torn * (0.6 + 1.5 * noise.noise(Vector((u * 7, v * 7, seed + 8)))):
                continue
            if noise.noise(Vector((u * 9, v * 9, seed + 20))) > 0.75 - holes:
                continue
            k = j * (nx + 1) + i
            faces.append([k, k + 1, k + nx + 2, k + nx + 1])
    used = sorted({i for q in faces for i in q})
    order = {i: k for k, i in enumerate(used)}
    faces = [[order[i] for i in q] for q in faces]
    ob = build([rest[i] for i in used], faces, M(slot), [uv[used[i]] for q in faces for i in q])
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, frames
    walls = list(solids) + ([f.box(None, (8, 8, 0.4), (0, 0, -0.2), b=0)] if floor else [])
    for w in walls:
        w.modifiers.new("hit", "COLLISION")
        w.collision.thickness_outer = 0.006
        w.collision.cloth_friction = 14
    ob.shape_key_add(name="rest")
    key = ob.shape_key_add(name="start")
    key.data.foreach_set("co", np.array([start[i] for i in used], dtype=np.float32).ravel())
    key.value = 1.0
    if hold:
        group = ob.vertex_groups.new(name="pin")
        group.add([k for k, i in enumerate(used) if i // (nx + 1) >= ny * (1 - hold)], 1.0, "REPLACE")
    m = ob.modifiers.new("cloth", "CLOTH")
    q, hit = m.settings, m.collision_settings
    q.quality, q.mass, q.air_damping = 6, 0.25, 1.0
    q.tension_stiffness = q.compression_stiffness = 16
    q.shear_stiffness, q.bending_stiffness, q.bending_damping = 5, 0.4, 0.5
    q.tension_damping = q.compression_damping = q.shear_damping = 6
    q.rest_shape_key = ob.data.shape_keys.key_blocks["rest"]
    if hold:
        q.vertex_group_mass = "pin"
    hit.collision_quality, hit.distance_min = 3, 0.006
    hit.use_self_collision, hit.self_distance_min, hit.self_friction = True, 0.006, 6
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    co = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get("co", co)
    ob.modifiers.clear()
    ob.shape_key_clear()
    ob.vertex_groups.clear()
    for w in solids:
        w.modifiers.clear()
    if floor:
        bpy.data.objects.remove(walls[-1])
    scene.frame_set(1)
    clay.move(ob, co.reshape(-1, 3))
    clay.smooth(ob, 1)
    # Ragged hem: the grid would tear in steps.
    free = np.zeros(len(ob.data.vertices), dtype=bool)
    users = {}
    for p in ob.data.polygons:
        for a, b in p.edge_keys:
            users[(a, b)] = users.get((a, b), 0) + 1
    for (a, b), n in users.items():
        if n == 1:
            free[[a, b]] = True
    co = clay.coords(ob)
    co[free] += np.random.RandomState(int(seed * 10)).uniform(-0.14, 0.14, (int(free.sum()), 3)) * cell * (1, 1, 0.2)
    clay.move(ob, co)
    return clay.reduce(ob, triangles, angle=180)


def creased(ob, reach=0.012, mud=lambda c: 0):
    """Mud held by the valleys between the folds, plus what mud(centre) adds.
    The lamp of the player shines along his eyes: a pleat that is not darker
    at the bottom disappears."""
    me = ob.data
    co, up = clay.coords(ob), clay.normals(ob).copy()
    up[up[:, 2] < 0] *= -1
    ends = np.empty(len(me.edges) * 2, dtype=np.int32)
    me.edges.foreach_get("vertices", ends)
    a, b = ends.reshape(-1, 2).T
    flat = co
    for _ in range(3):
        total, n = np.zeros_like(co), np.zeros(len(co))
        for i, j in ((a, b), (b, a)):
            np.add.at(total, i, flat[j])
            np.add.at(n, i, 1)
        flat = total / np.maximum(n, 1)[:, None]
    deep = ((flat - co) * up).sum(axis=1) / reach
    held = [min(1, max(0, float(np.mean(deep[list(p.vertices)])) + mud(p.center))) for p in me.polygons]
    face_floats(me, "joint").data.foreach_set("value", np.array(held, dtype=np.float32))
    return ob


def tuck(ob, along, reach, depth):
    """Bury one end of a sheet. along: direction, in plan, of that end."""
    d = Vector(along).normalized()
    far = max(v.co.x * d.x + v.co.y * d.y for v in ob.data.vertices)
    for v in ob.data.vertices:
        k = max(0, 1 - (far - v.co.x * d.x - v.co.y * d.y) / reach)
        v.co.z -= depth * k
    return ob
