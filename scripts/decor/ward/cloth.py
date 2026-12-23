# Cloth and bodies of the hospital kit. Simulations are deterministic, so their
# result is kept in .cache/decor-build/ward-sim, keyed by everything that goes
# into them: a rebuild only simulates what changed.
import bmesh, bpy, math, os, hashlib
import numpy as np
from mathutils import Vector, Matrix, Euler, geometry, interpolate
from mathutils.bvhtree import BVHTree
import forge as f
import parts as P

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../.."))
CACHE = os.path.join(ROOT, ".cache/decor-build/ward-sim")
AVATARS = os.path.join(ROOT, ".cache/horde-sources/rocketbox")

# tension, compression, shear, bending, mass per vertex, damping
FABRICS = {
    "sheet": (18, 18, 6, 0.35, 0.22, 6),
    "blanket": (25, 25, 12, 3.0, 0.4, 10),
    "canvas": (40, 40, 25, 6.0, 0.4, 12),
    "vinyl": (45, 45, 30, 9.0, 0.5, 14),
}


def coords(ob):
    a = np.empty(len(ob.data.vertices) * 3, np.float32)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3)


def put(ob, co):
    ob.data.vertices.foreach_set("co", np.asarray(co, np.float32).ravel())
    ob.data.update()
    return ob


def tree(objects):
    """One BVH over several objects."""
    verts, faces = [], []
    for ob in objects:
        n = len(verts)
        verts += [v.co.copy() for v in ob.data.vertices]
        faces += [[n + i for i in p.vertices] for p in ob.data.polygons]
    return BVHTree.FromPolygons(verts, faces) if faces else None


def simulate(ob, solids, frames=60, start=None, pins=None, fabric="sheet", gap=0.004, quality=7, friction=12,
             self_hit=True, pressure=0.0, shrink=0.0, gravity=1.0, rest_free=0.0, moves=None, seams=False, floor=True):
    """Let `ob` fall on the solids. Its shape is the rest shape of the cloth;
    `start` = other initial positions (crumpled, folded...). `pins`: {vertex
    index: weight}. `moves(frame, positions) -> positions` animates the pins."""
    rest = coords(ob)
    key = hashlib.sha1()
    for part in (rest, np.asarray(start if start is not None else rest, np.float32), *[coords(s) for s in solids]):
        key.update(np.round(part, 4).tobytes())
    key.update(repr((frames, sorted((pins or {}).items()), FABRICS[fabric], gap, quality, friction, self_hit, pressure,
                     shrink, gravity, rest_free, seams, floor, moves.__code__.co_code if moves else 0,
                     moves.__code__.co_consts if moves else 0)).encode())
    path = os.path.join(CACHE, key.hexdigest()[:20] + ".npy")
    if os.path.exists(path):
        return put(ob, np.load(path))
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 1, frames
    scene.use_gravity = True
    scene.gravity = (0, 0, -9.81 * gravity)
    colliders = list(solids)
    if floor:
        colliders.append(P.box("concrete", (8, 8, 0.4), (0, 0, -0.2), b=0))
    for s in colliders:
        s.modifiers.new("hit", "COLLISION")
        s.collision.thickness_outer = gap
        s.collision.cloth_friction = friction
        s.collision.damping = 0.6
    if start is not None or moves:
        ob.shape_key_add(name="rest")
        k = ob.shape_key_add(name="start")
        k.data.foreach_set("co", np.asarray(start if start is not None else rest, np.float32).ravel())
        k.value = 1.0
    if pins:
        g = ob.vertex_groups.new(name="pin")
        for i, w in pins.items():
            g.add([i], w, "REPLACE")
    if moves:
        base = np.asarray(start if start is not None else rest, np.float32).copy()
        for frame in range(1, frames + 1, 2):
            k.data.foreach_set("co", np.asarray(moves(frame, base.copy()), np.float32).ravel())
            for i in pins or ():
                k.data[i].keyframe_insert("co", frame=frame)
    m = ob.modifiers.new("cloth", "CLOTH")
    s, c = m.settings, m.collision_settings
    s.tension_stiffness, s.compression_stiffness, s.shear_stiffness, s.bending_stiffness, s.mass, damp = FABRICS[fabric]
    s.tension_damping = s.compression_damping = s.shear_damping = damp
    s.bending_damping = 0.5
    s.quality = quality
    s.air_damping = 1.0
    s.shrink_min = shrink
    if start is not None:
        s.rest_shape_key = ob.data.shape_keys.key_blocks["rest"]
    if pins:
        s.vertex_group_mass = "pin"
        s.pin_stiffness = 1.0
    if pressure:
        s.use_pressure = True
        s.uniform_pressure_force = pressure
    if seams:
        s.use_sewing_springs = True
    c.collision_quality = 3
    c.distance_min = gap
    c.use_self_collision = self_hit
    c.self_distance_min = gap
    c.self_friction = 6
    m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    out = np.empty(len(me.vertices) * 3, np.float32)
    me.vertices.foreach_get("co", out)
    ob.modifiers.clear()
    if ob.data.shape_keys:
        ob.shape_key_clear()
    ob.vertex_groups.clear()
    for s in solids:
        s.modifiers.clear()
    if floor:
        bpy.data.objects.remove(colliders[-1])
    scene.frame_set(1)
    os.makedirs(CACHE, exist_ok=True)
    np.save(path, out.reshape(-1, 3))
    return put(ob, out.reshape(-1, 3))


def scrap(objects):
    """Forget stand-ins that only served as obstacles."""
    for ob in objects:
        bpy.data.objects.remove(ob)


def relax(ob, rounds=2, factor=0.5):
    """Remove the jitter of a simulation."""
    m = ob.modifiers.new("s", "SMOOTH")
    m.iterations, m.factor = rounds, factor
    return f.apply(ob)


def tear(ob, eaten, rounds=4, crumbs=40):
    """Drop the faces where eaten(centre) is true, then the scraps left on
    their own, and smooth the new border: a grid tears along its squares."""
    me = ob.data
    P.keep_faces(ob, [g.index for g in me.polygons if not eaten(g.center)])
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    seen, drop = set(), []
    for face in bm.faces:
        if face in seen:
            continue
        island, queue = [], [face]
        seen.add(face)
        while queue:
            g = queue.pop()
            island.append(g)
            for e in g.edges:
                for o in e.link_faces:
                    if o not in seen:
                        seen.add(o)
                        queue.append(o)
        if len(island) < crumbs:
            drop += island
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    for _ in range(rounds):
        moved = []
        for v in bm.verts:
            rim = [e.other_vert(v).co for e in v.link_edges if e.is_boundary]
            if len(rim) == 2:
                moved.append((v, v.co * 0.4 + (rim[0] + rim[1]) * 0.3))
        for v, at in moved:
            v.co = at
    bm.normal_update()
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return ob


def skin(ob, triangles, thick=0.004, solids=(), floor=True, sides=None):
    """Turn a simulated sheet into a light solid: decimated, shaded with the
    normals of the full simulation, with a back side and a hem, and without
    the faces that nothing can see (against the mattress, on the floor).
    A slot of `P.THIN` gets a single layer, which shows on both sides.
    `sides`: (front, back), functions of a face centre that say what shows,
    for layers so close together that rays creep between them."""
    hi = ob.data.copy()
    hi_co = [v.co.copy() for v in hi.vertices]
    hi_no = [v.normal.copy() for v in hi.vertices]
    hi_faces = [tuple(p.vertices) for p in hi.polygons]
    hi_tree = BVHTree.FromPolygons(hi_co, hi_faces)
    f.decimate(ob, triangles)
    me = ob.data
    me.calc_loop_triangles()
    uv = me.uv_layers[0].data
    mask = me.attributes.get("mask")
    co = [v.co.copy() for v in me.vertices]
    masks = [d.value for d in mask.data] if mask else None
    tris = [(tuple(t.vertices), [uv[li].uv.copy() for li in t.loops]) for t in me.loop_triangles]
    normals = []
    for v in me.vertices:
        at, _, index, _ = hi_tree.find_nearest(v.co)
        face = hi_faces[index]
        w = interpolate.poly_3d_calc([hi_co[i] for i in face], at)
        n = sum((hi_no[i] * k for i, k in zip(face, w)), Vector())
        normals.append(n.normalized() if n.length > 1e-6 else v.normal.copy())
    edges = {}
    for i, (t, _) in enumerate(tris):
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            edges.setdefault((min(a, b), max(a, b)), []).append((i, a, b))
    rim = {v for users in edges.values() if len(users) == 1 for v in users[0][1:]}
    # What is left of each side once it lies on something.
    own = BVHTree.FromPolygons(co, [t for t, _ in tris])
    bvhs = [own] + [b for b in [tree(solids)] if b]
    seen = [[], []]
    for k, sign in enumerate((1, -1)):
        for (a, b, c), _ in tris:
            if sides:
                seen[k].append(sides[k]((co[a] + co[b] + co[c]) / 3) or (k == 0 and not rim.isdisjoint((a, b, c))))
                continue
            n = geometry.normal(co[a], co[b], co[c])
            if n.dot(normals[a] + normals[b] + normals[c]) < 0:
                n = -n
            seen[k].append(P.in_sight((co[a] + co[b] + co[c]) / 3 + n * sign * (thick / 2 + 0.0008), n * sign, bvhs, floor))
        near = set()
        for (t, _), s in zip(tris, seen[k]):
            if s:
                near.update(t)
        seen[k] = [any(i in near for i in t) for t, _ in tris]
    if P.thin(me.materials[0]):
        seen = [[a or b for a, b in zip(*seen)], [False] * len(tris)]
    n = len(co)
    verts = [c + m * thick / 2 for c, m in zip(co, normals)] + [c - m * thick / 2 for c, m in zip(co, normals)]
    faces, loops, uvs = [], [], []
    for i, (t, u) in enumerate(tris):
        if seen[0][i]:
            faces.append(t)
            loops += [normals[v] for v in t]
            uvs += u
        if seen[1][i]:
            faces.append((t[2] + n, t[1] + n, t[0] + n))
            loops += [-normals[v] for v in t[::-1]]
            uvs += u[::-1]
    for users in edges.values():
        if len(users) == 1:
            i, a, b = users[0]
            if seen[0][i] or seen[1][i]:
                t, u = tris[i]
                out = (co[b] - co[a]).cross(normals[a] + normals[b])
                out = out.normalized() if out.length > 1e-9 else normals[a]
                faces.append((b, a, a + n, b + n))
                loops += [out] * 4
                ua, ub = u[t.index(a)], u[t.index(b)]
                uvs += [ub, ua, ua, ub]
    used = sorted({i for t in faces for i in t})
    order = {i: k for k, i in enumerate(used)}
    faces = [[order[i] for i in t] for t in faces]
    slot = me.materials[0]
    out = bpy.data.meshes.new("cloth")
    out.from_pydata([verts[i] for i in used], [], faces)
    out.materials.append(slot)
    layer = out.uv_layers.new(name="uv")
    for d, u in zip(layer.data, uvs):
        d.uv = u
    if masks:
        a = out.attributes.new("mask", "FLOAT", "POINT")
        a.data.foreach_set("value", [masks[i % n] for i in used])
    for p in out.polygons:
        p.use_smooth = True
    out.normals_split_custom_set(loops)
    old = ob.data
    ob.data = out
    bpy.data.meshes.remove(old)
    return ob


def thin(ob, triangles):
    """Decimate a closed soft shape and keep the shading of the full one."""
    hi = ob.data.copy()
    co, no = [v.co.copy() for v in hi.vertices], [v.normal.copy() for v in hi.vertices]
    faces = [tuple(p.vertices) for p in hi.polygons]
    bvh = BVHTree.FromPolygons(co, faces)
    f.decimate(ob, triangles)
    me = ob.data
    normals = []
    for v in me.vertices:
        at, _, index, _ = bvh.find_nearest(v.co)
        w = interpolate.poly_3d_calc([co[i] for i in faces[index]], at)
        n = sum((no[i] * k for i, k in zip(faces[index], w)), Vector())
        normals.append(n.normalized() if n.length > 1e-6 else v.normal.copy())
    for p in me.polygons:
        p.use_smooth = True
    me.normals_split_custom_set([normals[l.vertex_index] for l in me.loops])
    bpy.data.meshes.remove(hi)
    return ob


# -------------------------------------------------------------------- bodies
_rigs = {}


def _rig(name):
    """Avatar as plain arrays: vertices, triangles, weights, bones."""
    if name in _rigs:
        return _rigs[name]
    path = os.path.join(CACHE, f"rig-{name}.npz")
    if not os.path.exists(path):
        source = next(os.path.join(d, x) for d, _, xs in os.walk(AVATARS) for x in xs if x == name + ".fbx")
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=source, automatic_bone_orientation=False)
        new = [o for o in bpy.data.objects if o not in before]
        arm = next(o for o in new if o.type == "ARMATURE")
        mesh = next(o for o in new if o.type == "MESH")
        bones = list(arm.data.bones)
        order = {b.name: i for i, b in enumerate(bones)}
        me = mesh.data
        me.calc_loop_triangles()
        world = mesh.matrix_world
        weights = np.zeros((len(me.vertices), len(bones)), np.float32)
        names = {g.index: g.name for g in mesh.vertex_groups}
        for v in me.vertices:
            for g in v.groups:
                if names[g.group] in order:
                    weights[v.index, order[names[g.group]]] += g.weight
        weights /= np.maximum(weights.sum(1, keepdims=True), 1e-6)
        os.makedirs(CACHE, exist_ok=True)
        np.savez(path, verts=np.array([world @ v.co for v in me.vertices], np.float32),
                 tris=np.array([t.vertices[:] for t in me.loop_triangles], np.int32), weights=weights,
                 names=np.array([b.name for b in bones]),
                 heads=np.array([arm.matrix_world @ b.head_local for b in bones], np.float32),
                 parents=np.array([order[b.parent.name] if b.parent else -1 for b in bones], np.int32))
        for o in new:
            bpy.data.objects.remove(o)
    _rigs[name] = dict(np.load(path))
    return _rigs[name]


SUPINE = {
    # Rotations in degrees around the axes of the standing avatar (x: its
    # left, y: its back, z: up), applied child first.
    "Bip01 L UpperArm": (0, 34, 0), "Bip01 R UpperArm": (0, -34, 0),
    "Bip01 L Forearm": (24, 4, 0), "Bip01 R Forearm": (22, -6, 0),
    "Bip01 L Thigh": (0, 1, 24), "Bip01 R Thigh": (0, -2, -31),
    "Bip01 L Foot": (34, 0, 0), "Bip01 R Foot": (38, 0, 0),
    "Bip01 Head": (-8, 0, 12),
}


NEXT = {"UpperArm": "Forearm", "Forearm": "Hand", "Hand": "Finger2", "Thigh": "Calf", "Calf": "Foot", "Foot": "Toe0"}


def _round_joints(weights, world, verts):
    """Dual quaternion skinning. The average of two matrices crushes a joint
    bent past a right angle; the average of two rotations keeps it round."""
    def times(a, b):
        aw, bw, av, bv = a[:, :1], b[:, :1], a[:, 1:], b[:, 1:]
        return np.c_[aw * bw - (av * bv).sum(1, keepdims=True), aw * bv + bw * av + np.cross(av, bv)]
    real = np.array([tuple(m.to_quaternion()) for m in world])
    dual = 0.5 * times(np.c_[np.zeros(len(world)), np.array([tuple(m.to_translation()) for m in world])], real)
    side = np.where(real[weights.argmax(1)] @ real.T < 0, -1.0, 1.0)
    r, d = (weights * side) @ real, (weights * side) @ dual
    size = np.linalg.norm(r, axis=1, keepdims=True)
    r, d = r / size, d / size
    spin, axis = r[:, :1], r[:, 1:]
    return verts + 2 * np.cross(axis, np.cross(axis, verts) + spin * verts) + 2 * times(d, r * [1, -1, -1, -1])[:, 1:]


def _hinge(u, v):
    """Frame of a joint: along the upper bone, then the side it folds to."""
    u, v = u.normalized(), v.normalized()
    side = (v - u * v.dot(u)).normalized()
    return Matrix((u, side, u.cross(side))).transposed()


def pose(turns, avatar="Sports_Male_04", rounded=False):
    """Posed avatar, standing: (vertices, triangles, rig). A turn is either
    three angles, relative to the parent bone, or a Vector: the direction the
    bone must point to, in the frame of the lying body. `rounded`: for joints
    that stay in sight and are bent past a right angle; the limb also rolls so
    that the elbow or the knee folds the way it does at rest."""
    rig = _rig(avatar)
    names = [str(n) for n in rig["names"]]
    head = lambda n: Vector(rig["heads"][names.index(n)])
    after = lambda n: n.rsplit(" ", 1)[0] + " " + NEXT[n.rsplit(" ", 1)[1]]
    stand = lambda q: Vector((q.x, -q.z, q.y))
    world = []
    for i, n in enumerate(names):
        h = Vector(rig["heads"][i])
        turn, parent = turns.get(n, (0, 0, 0)), rig["parents"][i]
        above = world[parent] if parent >= 0 else Matrix()
        if isinstance(turn, Vector):
            tip, aim = after(n), stand(turn)
            along, below = head(tip) - h, turns.get(tip)
            if rounded and n.endswith(("UpperArm", "Thigh")) and isinstance(below, Vector) and aim.angle(stand(below)) > 0.1:
                r = _hinge(aim, stand(below)) @ _hinge(along, head(after(tip)) - head(tip)).transposed()
            elif rounded and isinstance(turns.get(names[parent]), Vector):
                base = above.to_3x3()
                r = (base @ along).rotation_difference(aim).to_matrix() @ base
            else:
                r = along.rotation_difference(aim).to_matrix()
            world.append(Matrix.Translation(above @ h) @ r.to_4x4() @ Matrix.Translation(-h))
            continue
        r = Euler([math.radians(a) for a in turn]).to_matrix().to_4x4()
        world.append(above @ Matrix.Translation(h) @ r @ Matrix.Translation(-h))
    if rounded:
        return _round_joints(rig["weights"], world, rig["verts"]), rig["tris"], rig
    mats = np.array([[list(r) for r in m] for m in world])
    v = np.c_[rig["verts"], np.ones(len(rig["verts"]))]
    out = np.einsum("vb,bij,vj->vi", rig["weights"], mats, v)[:, :3]
    return out, rig["tris"], rig


def _lying(turns, avatar, rounded=False):
    """Vertices of the posed body on its back, the torso resting on z = 0."""
    v, tris, rig = pose({**SUPINE, **(turns or {})}, avatar, rounded)
    v = np.c_[v[:, 0], v[:, 2], -v[:, 1]]
    trunk = [i for i, n in enumerate(rig["names"]) if "Spine" in str(n) or "Pelvis" in str(n)]
    back = v[rig["weights"][:, trunk].sum(1) > 0.6, 2]
    return v - np.array([0, (v[:, 1].min() + v[:, 1].max()) / 2, np.percentile(back, 1.5)]), tris, rig


def corpse(turns=None, avatar="Sports_Male_04", voxel=0.014, rounded=False):
    """Body lying on its back at z = 0, head toward +Y, centred. A clean
    closed volume for the cloth to fall on."""
    v, tris, _ = _lying(turns, avatar, rounded)
    me = bpy.data.meshes.new("body")
    me.from_pydata(v.tolist(), [], tris.tolist())
    me.materials.append(P.M("plastic.skin"))
    ob = f.link(bpy.data.objects.new("body", me))
    if voxel:
        f.remesh(ob, voxel, 2)
    return ob


def limb(bones, turns=None, avatar="Sports_Male_04", triangles=420, voxel=0.0):
    """Skin of a few bones of the posed body (a hand, a forearm), to stick out
    of a sheet. Same frame as corpse(). `voxel`: rebuild it as one volume of
    that fineness, for a joint so bent that the skin folds into itself."""
    v, tris, rig = _lying(turns, avatar, voxel > 0)
    names = [str(n) for n in rig["names"]]
    ids = [i for i, n in enumerate(names) if any(n.startswith(b) for b in bones)]
    w = rig["weights"][:, ids].sum(1)
    keep = tris[(w[tris] > 0.5).all(1)]
    used, inverse = np.unique(keep, return_inverse=True)
    me = bpy.data.meshes.new("limb")
    me.from_pydata(v[used].tolist(), [], inverse.reshape(-1, 3).tolist())
    me.materials.append(P.M("plastic.skin"))
    ob = f.link(bpy.data.objects.new("limb", me))
    m = ob.modifiers.new("w", "WELD")
    m.merge_threshold = 0.0006
    f.apply(ob)
    if voxel:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)
        bm.to_mesh(ob.data)
        bm.free()
        f.remesh(ob, voxel, 3)
        f.shade(ob, 180)
        return thin(P.grain_uv(ob), triangles) if triangles else ob
    f.shade(ob, 70)
    return f.decimate(ob, triangles) if triangles else ob


# Toes, big one first: (x, y, z, radius) at the root, the knuckle and the tip.
TOES = (((-0.034, -0.158, 0.026, 0.0165), (-0.036, -0.192, 0.022, 0.0140), (-0.036, -0.210, 0.018, 0.0152)),
        ((-0.0115, -0.162, 0.026, 0.0110), (-0.0118, -0.190, 0.026, 0.0092), (-0.0115, -0.207, 0.0125, 0.0097)),
        ((0.0070, -0.157, 0.024, 0.0105), (0.0080, -0.181, 0.025, 0.0086), (0.0085, -0.198, 0.0120, 0.0092)),
        ((0.0235, -0.147, 0.022, 0.0100), (0.0250, -0.170, 0.023, 0.0082), (0.0260, -0.186, 0.0115, 0.0088)),
        ((0.0380, -0.133, 0.019, 0.0095), (0.0405, -0.155, 0.019, 0.0077), (0.0415, -0.170, 0.0110, 0.0082)))


def foot(side=1, triangles=560):
    """Bare foot of a dead man, standing: heel at the origin, toes toward -Y,
    cut 20 cm above the floor. `side`: +1 for the big toe toward -X."""
    lumps = []

    def limb_between(a, b, n=6):
        for i in range(n + 1):
            q = [u + (v - u) * i / n for u, v in zip(a, b)]
            lumps.append(P.ball("plastic.skin", q[3], q[:3], sides=14))
    limb_between((0, 0.004, 0.036, 0.034), (0, 0.010, 0.060, 0.031), 2)
    limb_between((0, -0.006, 0.075, 0.034), (0, 0.004, 0.110, 0.032), 3)
    limb_between((0, 0.004, 0.110, 0.032), (0, 0.008, 0.215, 0.040), 6)
    limb_between((0, 0.032, 0.060, 0.012), (0, 0.030, 0.150, 0.014), 6)
    for ankle in ((-0.026, -0.004, 0.090, 0.014), (0.026, 0.008, 0.078, 0.014)):
        limb_between(ankle, ankle, 1)
    for a, b in (((-0.014, -0.040, 0.060, 0.027), (-0.031, -0.150, 0.030, 0.0245)), ((-0.006, -0.040, 0.066, 0.027), (-0.012, -0.155, 0.030, 0.0205)),
                 ((0.003, -0.040, 0.062, 0.027), (0.007, -0.150, 0.027, 0.0195)), ((0.012, -0.038, 0.054, 0.026), (0.023, -0.140, 0.025, 0.0185)),
                 ((0.018, -0.032, 0.042, 0.025), (0.036, -0.126, 0.021, 0.0175)), ((0.012, -0.010, 0.026, 0.024), (0.030, -0.120, 0.019, 0.0180))):
        limb_between(a, b, 8)
    for root, knuckle, tip in TOES:
        limb_between(root, knuckle, 4)
        limb_between(knuckle, tip, 3)
    ob = f.join(lumps, "foot")
    f.remesh(ob, 0.0022, 6)
    keep = [g.index for g in ob.data.polygons if g.center.z < 0.20]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.faces.ensure_lookup_table()
    wanted = set(keep)
    bmesh.ops.delete(bm, geom=[g for g in bm.faces if g.index not in wanted], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    thin(ob, triangles)
    P.grain_uv(ob)
    return f.place(ob, scale=(-1, 1, 1)) if side < 0 else ob
