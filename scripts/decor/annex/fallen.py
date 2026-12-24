# Beds and chairs that were overturned or thrown against a door. The frames are
# the ward's own; what is stacked really fell, what is soft was really dropped.
import bmesh, bpy, math, sys
import numpy as np
from mathutils import Euler, Matrix, Vector, noise
import forge as f
import parts as P
import stock as S
import cloth as C
import heap as H
import beds, care
from parts import Prop, rnd
from washing import cloth, dropped, hung, settle, soak

NEEDS = ("heap", "washing")
C.FABRICS["mattress"] = (60, 60, 45, 38.0, 1.6, 20)
C.FABRICS["wool"] = (22, 14, 9, 2.0, 0.40, 8)
P.PALETTE.update({
    # Army blankets: a coarse weave ("cloth" is denim).
    "burlap.grey": ((0.36, 0.355, 0.34), 0.95, 0.35),
    "burlap.brown": ((0.40, 0.275, 0.185), 0.95, 0.35),
})


def pose(at, along, up, rot=(0, 0, 0)):
    """Where the middle of a thing starts from: directions of its own y and z,
    then a turn in degrees."""
    y, z = Vector(along).normalized(), Vector(up).normalized()
    m = Matrix((y.cross(z), y, z)).transposed()
    return Matrix.Translation(at) @ (Euler([math.radians(a) for a in rot]).to_matrix() @ m).to_4x4()


def tumble(bodies, walls, frames=150, friction=0.75):
    """Rigid fall of frames that things can reach into. Each body is (parts,
    stand-ins, start of its middle, mass): the stand-ins are convex and collide
    as one.
    Returns the stand-ins, moved with their body."""
    scene, layer = bpy.context.scene, bpy.context.view_layer
    scene.frame_start, scene.frame_end = 1, frames
    scene.frame_set(1)
    scene.use_gravity, scene.gravity = True, (0, 0, -9.81)
    bpy.ops.rigidbody.world_add()
    world = scene.rigidbody_world
    world.substeps_per_frame, world.solver_iterations = 12, 30
    world.point_cache.frame_start, world.point_cache.frame_end = 1, frames

    def body(ob, kind, shape):
        layer.objects.active = ob
        bpy.ops.rigidbody.object_add(type=kind)
        r = ob.rigid_body
        r.collision_shape, r.friction, r.restitution = shape, friction, 0.02
        r.use_margin, r.collision_margin = True, 0.001
        return r
    fixed = [P.box("concrete", (8, 8, 1), (0, 0, -0.5), b=0), *walls]
    for ob in fixed:
        body(ob, "PASSIVE", "CONVEX_HULL")
    for ob in walls:
        ob.rigid_body.friction = 0.2
    cores = []
    for _, stand, start, mass in bodies:
        # Bullet turns a compound about the origin of the parent.
        low = [min(v.co[i] for s in stand for v in s.data.vertices) for i in range(3)]
        high = [max(v.co[i] for s in stand for v in s.data.vertices) for i in range(3)]
        c = (Vector(low) + Vector(high)) / 2
        core = P.box("iron", (0.03, 0.03, 0.03), b=0)
        core.matrix_world = start
        layer.update()
        for s in stand:
            s.data.transform(Matrix.Translation(-c))
            s.parent = core
            body(s, "ACTIVE", "CONVEX_HULL")
        r = body(core, "ACTIVE", "COMPOUND")
        r.mass, r.linear_damping, r.angular_damping = mass, 0.15, 0.35
        cores.append((core, c))
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    ends = [core.evaluated_get(dg).matrix_world.copy() for core, _ in cores]
    bpy.ops.rigidbody.world_remove()
    out = []
    for (parts, stand, _, _), (core, c), m in zip(bodies, cores, ends):
        for ob in parts:
            ob.data.transform(m @ Matrix.Translation(-c))
            ob.data.update()
        for s in stand:
            s.parent = None
            s.matrix_world = Matrix()
            s.data.transform(m)
            s.data.update()
        out += stand
        bpy.data.objects.remove(core)
    for ob in fixed:
        bpy.data.objects.remove(ob)
    scene.frame_set(1)
    return out


# ------------------------------------------------------------------------ beds
def end_panel(p, y, top, paint, bars=6, gone=(), bent=()):
    """Head or foot of an iron bed, for a heap: same drawing as the ward's
    with fewer sides."""
    r, x = 0.0165, 0.4435
    p.tube(paint, [(-x, y, 0.135), (-x, y, top - r), (x, y, top - r), (x, y, 0.135)], r, 8, bend=0.12, steps=3)
    low, high = 0.47, top - 0.13
    for z in (low, high):
        p.tube(paint, [(-x, y, z), (x, y, z)], 0.0115, 6)
    for i in range(bars):
        if i in gone:
            continue
        bx = -x + 2 * x * (i + 1) / (bars + 1)
        path = [(bx, y, low), (bx, y, high)]
        if i in bent:
            s = rnd(0.04, 0.09) * (1 if i % 2 else -1)
            path = P.spline([(bx, y, low), (bx + s * 0.6, y - 0.03, low + (high - low) * 0.4), (bx + s, y - 0.06, low + (high - low) * 0.7), (bx, y, high)], 2)
        p.tube(paint, path, 0.0075, 5)
    for s in (-1, 1):
        for z in (low, high):
            p.ball(paint, 0.0215, (s * x, y, z), 6, 1.1)


def bed(paint, head=True, foot=True, folded=False, wheels=(1, 1, 1, 1), strips=(), **ends):
    """Loose bed and its stand-ins, standing at the origin, head at +y."""
    p = Prop("bed")
    # The whole frame before its ends, so that they can be laid flat on it.
    rails = []
    for s in (-1, 1):
        p.sweep(paint, [(s * 0.452, -0.98, 0.425), (s * 0.452, 0, 0.425 - 0.006), (s * 0.452, 0.98, 0.425)], [(-b, s * a) for a, b in beds.ANGLE])
        rails.append(P.box("iron", (0.04, 1.98, 0.045), (s * 0.440, 0, 0.407), b=0))
        for y in (-1, 1):
            p.box(paint, (0.034, 0.05, 0.085), (s * 0.4435, y * 0.978, 0.405), b=0.005, segments=1)
    for i in range(9):
        if i in strips:
            continue
        y = -0.88 + i * 0.22
        sag = 0.012 + 0.010 * noise.noise(Vector((i * 3.7, 1, 0)))
        p.sweep("iron", [(-0.445, y, 0.414), (-0.15, y, 0.414 - sag), (0.17, y, 0.414 - sag), (0.445, y, 0.414)], [(-0.0013, -0.012), (0.0013, -0.012), (0.0013, 0.012), (-0.0013, 0.012)], smooth=60)
    for x in (-0.28, 0.0, 0.28):
        p.tube("iron", [(x, -0.99, 0.402), (x, 0, 0.392), (x, 0.99, 0.402)], 0.0045, 4)
    stand = [*rails, P.box("iron", (0.86, 1.94, 0.012), (0, 0, 0.405), b=0)]
    for y, top, there, k in ((1.0, 1.05, head, "head"), (-1.0, 0.82, foot, "foot")):
        if not there:
            continue
        first = len(p.parts)
        end_panel(p, y, top, paint, gone=ends.get(k + "_gone", ()), bent=ends.get(k + "_bent", ()))
        own = [P.box("iron", (0.92, 0.034, top - 0.45), (0, y, (top + 0.45) / 2), b=0)]
        for s, ok in zip((-1, 1), wheels[:2] if y < 0 else wheels[2:]):
            leg = 0.135
            if ok:
                p.castor((s * 0.4435, y, 0), 0.05, 0.14)
                p.rod("iron", 0.019, 0.016, (s * 0.4435, y, 0.126), sides=7)
                leg = 0.0
            own.append(P.box("iron", (0.045, 0.045, 0.45 - leg), (s * 0.4435, y, (0.45 + leg) / 2), b=0))
        if folded:
            # Hinged at the frame: field beds are stacked like this.
            m = Matrix.Translation((0, y * 0.975, 0.43)) @ Matrix.Rotation(math.radians(82 if y > 0 else -86), 4, "X") @ Matrix.Translation((0, -y, -0.43))
            for ob in [*p.parts[first:], *own]:
                ob.data.transform(m)
                ob.data.update()
        stand += own
    return p.parts, stand


def night_table():
    """Bedside cabinet, light version: door torn off, drawer sliding out."""
    p = Prop("table")
    c, w, d, z0, z1, t = "ceramic.white", 0.40, 0.37, 0.115, 0.745, 0.014
    for s in (-1, 1):
        P.dent(p.box(c, (t, d, z1 - z0), (s * (w - t) / 2, 0, (z0 + z1) / 2), b=0.004, segments=1, cell=0.2), (s * w / 2, -0.05, 0.42), 0.16, (-s * 0.012, 0, 0))
        for y in (-0.155, 0.155):
            p.tube("painted.white", [(s * 0.182, y, z0 + 0.02), (s * 0.186, y * 1.03, 0.0)], 0.012, 6, ends=True)
    p.box(c, (w - 2 * t, 0.008, z1 - z0), (0, d / 2 - 0.005, (z0 + z1) / 2), b=0)
    for z in (z0 + 0.006, 0.410, 0.575):
        p.box(c, (w - 2 * t + 0.002, d - 0.012, 0.012), (0, 0.002, z), b=0.002, segments=1, long=0)
    p.box(c, (0.42, 0.40, 0.020), (0, 0, z1 + 0.010), b=0.006, segments=1, long=0)
    p.tube("painted.white", [(-0.202, -0.12, z1 + 0.018), (-0.202, -0.08, z1 + 0.050), (-0.202, 0.19, z1 + 0.050), (0.202, 0.19, z1 + 0.050), (0.202, -0.08, z1 + 0.050), (0.202, -0.12, z1 + 0.018)], 0.006, 5, bend=0.03, steps=2)
    with p.move((0.004, -0.180, 0.657), (3.0, 0, 2.4)):
        dw, dh, dd = w - 2 * t - 0.012, 0.118, 0.32
        p.box(c, (dw + 0.006, 0.016, dh + 0.014), (0, -d / 2 + 0.002, 0), b=0.004, segments=1)
        for s in (-1, 1):
            p.box(c, (0.005, dd, dh - 0.02), (s * (dw / 2 - 0.004), -d / 2 + dd / 2, -0.004), b=0)
        p.box(c, (dw - 0.01, 0.005, dh - 0.02), (0, -d / 2 + dd, -0.004), b=0)
        p.box("painted.dark", (dw - 0.01, dd, 0.004), (0, -d / 2 + dd / 2, -dh / 2 + 0.010), b=0)
        p.tube("steel", [(-0.045, -d / 2 - 0.006, 0), (-0.045, -d / 2 - 0.028, -0.004), (0.045, -d / 2 - 0.028, -0.004), (0.045, -d / 2 - 0.006, 0)], 0.0045, 5, bend=0.010, steps=1)
    stand = [P.box("iron", (0.42, 0.40, 0.64), (0, 0, 0.445), b=0), P.box("iron", (0.36, 0.18, 0.12), (0, -0.28, 0.657), b=0), P.box("iron", (0.39, 0.34, 0.12), (0, 0, 0.06), b=0)]
    return p.parts, stand


# ------------------------------------------------------------------ mattresses
def bent(p, plane, w, h, t, seed, triangles=850, stains=(), wet=None, sag=0.03):
    """Give a mattress the shape of a simulated sheet, its middle surface.
    `stains` and `wet` are read on the flat mattress, from its foot at -y."""
    nx = round(w / 0.062)
    ny = len(plane.data.vertices) // (nx + 1) - 1
    co = C.coords(plane).astype(np.float64).reshape(ny + 1, nx + 1, 3)
    gu, gv = np.gradient(co, axis=1), np.gradient(co, axis=0)
    n = np.cross(gu, gv)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    # A mattress cannot crease: its two faces follow a smoothed direction.
    for _ in range(5):
        q = np.pad(n, ((1, 1), (1, 1), (0, 0)), "edge")
        n = q[1:-1, 1:-1] * 2 + q[:-2, 1:-1] + q[2:, 1:-1] + q[1:-1, :-2] + q[1:-1, 2:]
        n /= np.linalg.norm(n, axis=2, keepdims=True)

    def at(v):
        a, b = (v.x / w + 0.5) * nx, (v.y / h + 0.5) * ny
        i, j = min(nx - 1, max(0, int(a))), min(ny - 1, max(0, int(b)))
        s, r = a - i, b - j
        s2, r2 = min(1.0, max(0.0, s)), min(1.0, max(0.0, r))
        q = (co[j, i] * (1 - s) + co[j, i + 1] * s) * (1 - r) + (co[j + 1, i] * (1 - s) + co[j + 1, i + 1] * s) * r
        m = (n[j, i] * (1 - s2) + n[j, i + 1] * s2) * (1 - r2) + (n[j + 1, i] * (1 - s2) + n[j + 1, i + 1] * s2) * r2
        return Vector(q) + Vector(m).normalized() * (v.z - t / 2)
    ob = beds.mattress(w, h, t, sag, seed=seed)
    if stains:
        P.bloody(ob, lambda v: max(s(v) for s in stains))
    if wet:
        P.sooty(ob, wet)
    seam = beds.piping("ticking", w - 0.008, h - 0.008, t * 0.84)
    for part in (ob, seam):
        P.warp(part, at)
    C.thin(ob, triangles)
    p.add([ob, seam])
    return ob


def middle(w, h, start, solids, frames, t, seed=0, **more):
    """Middle surface of a mattress that comes to rest on the solids."""
    plane = P.grid("ticking", w, h, round(w / 0.062), round(h / 0.062))
    flat = C.coords(plane).copy()
    pts = np.array([start(Vector(map(float, v))) for v in flat], np.float32)
    C.simulate(plane, solids, frames, start=pts, fabric="mattress", gap=t * 0.46, self_hit=False, friction=60, quality=9, **more)
    return C.relax(plane, 2, 0.4)


URINE = lambda seed, at=(0.02, -0.02, 0.12), r=0.27: P.blot(at, r, seed, 0.30, 4.0, (1, 1.25, 2.5))


X, Y, UP = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def bed_pile():
    """Three beds, a mattress and a night table thrown against a door."""
    p = Prop("bed-pile")
    cream, white = "painted.cream", "painted.white"
    low, low_box = bed(cream, wheels=(1, 1, 0, 1), foot_bent=(2,), head_gone=(4,), strips=(3,))
    top, top_box = bed(white, head=False, wheels=(1, 0, 0, 0), foot_gone=(1,), strips=(6,))
    flat, flat_box = bed(cream, folded=True, wheels=(0, 0, 0, 0), head_bent=(1, 3))
    table, table_box = night_table()
    p.add([*low, *top, *flat, *table])
    # The door behind, the corridor on both sides.
    walls = [P.box("concrete", (6, 0.4, 7), (0, s * 0.80, 3.5), b=0) for s in (-1, 1)]
    walls += [P.box("concrete", (0.4, 3, 7), (s * 1.45, 0, 3.5), b=0) for s in (-1, 1)]
    stand = tumble([(low, low_box, pose((0.12, 0.02, 0.50), X, Y, (4, 0, 0)), 30), (top, top_box, pose((-0.12, 0.0, 1.75), X, -UP, (0, 8, 5)), 22),
                    (table, table_box, pose((-0.85, -0.05, 2.85), Y, UP, (20, 60, 10)), 14), (flat, flat_box, pose((0.05, -0.05, 3.70), X, -Y, (0, -14, 0)), 26)], walls, 190)

    def over(v):
        """Lying across the top, its foot already over the front edge."""
        c, s_ = math.cos(math.radians(-13)), math.sin(math.radians(-13))
        x, y = v.x * c - v.y * s_, v.x * s_ + v.y * c
        out = max(0.0, -0.30 - (y - 0.52))
        return Vector((-0.42 + x, y - 0.52 + 0.55 * out, 1.86 - 0.80 * out))
    w, h, t = 0.84, 1.88, 0.11
    plane = middle(w, h, over, stand, 60, t)
    body = bent(p, plane, w, h, t, 7, stains=[soak((0.05, 0.30, t), 0.20, 5, 0.85, (1, 1.3, 2)), soak((-0.20, -0.62, t), 0.13, 8, 0.6, (1, 1.6, 2))], wet=lambda v: 0.75 * URINE(3)(v))
    sheet = cloth((1.15, 1.70))
    settle(sheet, hung(sheet, [(0.62, 0.40, 1.80), (0.60, 0.05, 1.84), (0.58, -0.40, 1.74), (0.60, -0.70, 1.40), (0.62, -0.74, 0.95), (0.63, -0.76, 0.40)], 0.62, 5, 4), [*stand, body], 60, seed=6)
    P.bloody(sheet, soak((0.62, -0.62, 0.85), 0.26, 11, 0.9, (1, 2, 1.5)))
    p.add(C.skin(sheet, 950, 0.004, floor=True))
    C.scrap([plane, *stand])
    return p.done(0.45)


def fall(parts, start, extra=(), frames=130):
    """Overturn a whole object: it comes to rest on its convex hull."""
    bm = bmesh.new()
    for ob in parts:
        for v in ob.data.vertices:
            bm.verts.new(v.co)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    hull = S.raw("iron", bm, uv=False)
    group = [hull, *parts, *extra]
    for ob in group:
        ob.data.transform(start)
    low = min(v.co.z for v in hull.data.vertices)
    for ob in group:
        ob.data.transform(Matrix.Translation((0, 0, 0.02 - low)))
        ob.data.update()
    H.drop([group], frames=frames)
    C.scrap([hull])


def bed_fallen():
    """Tipped over in a hurry: what was on it is half on the floor."""
    p = Prop("bed-fallen")
    beds.bed_frame(p, "painted.cream", castors=(0, 0, 0, 0), head_bent=(2,), foot_broken=(4,), foot_bent=(1,))
    beds.base_straps(p)
    for i, (x, y) in enumerate(((-1, -1), (1, -1), (-1, 1), (1, 1))):
        # Their wheels hang toward what is now the floor.
        p.castor((x * 0.4435, y, 0), 0.05, 0.14, yaw=-90 + (14, -9, -20, 7)[i])
        p.rod("iron", 0.019, 0.016, (x * 0.4435, y, 0.126), sides=8)
    stand = [P.box("iron", (0.90, 1.98, 0.03), (0, 0, 0.410), b=0), P.box("iron", (0.92, 0.04, 0.60), (0, 1.0, 0.75), b=0), P.box("iron", (0.92, 0.04, 0.37), (0, -1.0, 0.635), b=0)]
    fall(p.parts, pose((0, 0.72, 0.55), X, -Y), stand)
    w, h, t = 0.84, 1.88, 0.115

    # One edge leans on the base, the rest lies on the floor; the foot went
    # further than the head. Too stiff for the solver: its section is computed.
    plane = P.grid("ticking", w, h, round(w / 0.062), round(h / 0.062))

    def slid(v):
        go, n = 0.5 - v.y / h, 30
        stands = 0.47 - 0.30 * go
        y, z = 0.0, t / 2
        curve = [(y, z)]
        for i in range(n):
            s_ = w * (1 - (i + 0.5) / n)
            k = max(0.0, min(1.0, (stands + 0.13 - s_) / 0.26))
            a = math.radians(74) * k * k * (3 - 2 * k)
            y, z = y + math.cos(a) * w / n, z + math.sin(a) * w / n
            curve.append((y, z))
        at = (0.5 - v.x / w) * n
        i = min(n - 1, int(at))
        (y0, z0), (y1, z1) = curve[i], curve[i + 1]
        wave = 0.012 * noise.noise(Vector((v.x * 2.2, v.y * 1.6, 4)))
        return Vector((v.y * 0.965, 0.243 - y + y0 + (y1 - y0) * (at - i), z0 + (z1 - z0) * (at - i) + max(0.0, wave)))
    C.put(plane, np.array([slid(v.co) for v in plane.data.vertices], np.float32))
    body = bent(p, plane, w, h, t, 5, stains=[soak((0.10, 0.28, t), 0.19, 15, 0.8, (1, 1.3, 2))], wet=lambda v: 0.7 * URINE(8, (0.0, -0.1, t))(v))
    sheet = cloth((1.35, 1.75))
    settle(sheet, hung(sheet, [(0.30, 0.42, 1.00), (0.30, 0.24, 1.03), (0.29, 0.10, 0.78), (0.26, -0.20, 0.42), (0.20, -0.62, 0.26), (0.12, -1.02, 0.14)], 0.66, 5, 9), [*stand, body], 60, seed=3)
    P.bloody(sheet, soak((0.20, -0.50, 0.2), 0.27, 7, 0.95, (1.1, 1, 1.4)))
    p.add(C.skin(sheet, 1150, 0.004, [body], floor=True))
    ground = P.box("concrete", (4, 4, 0.2), (0, 0, -0.1), b=0)
    p.add(beds.pillow((-0.62, -0.84, 0.14), (3, 2, 64), solids=[body, ground]))
    C.scrap([plane, ground, *stand])
    lo, hi = (pick(v.co.y for ob in p.parts for v in ob.data.vertices) for pick in (min, max))
    for ob in p.parts:
        ob.data.transform(Matrix.Translation((0, -(lo + hi) / 2, 0)))
    return p.done(0.45)


def borrowed(builder):
    """Parts of a prop of the ward's kit, before they are joined."""
    class Loose(Prop):
        def done(self, *_, **__):
            return self.parts
    module = sys.modules[builder.__module__]
    kept, module.Prop = module.Prop, Loose
    try:
        return builder()
    finally:
        module.Prop = kept


def wheelchair_fallen():
    """The ward's wheelchair on its side, the blanket dragged out of it."""
    p = Prop("wheelchair-fallen")
    p.add(borrowed(care.wheelchair))
    disc = lambda s: P.rod("iron", 0.302, 0.05, (s * 0.27 - 0.025, 0.205, 0.302), (0, 90, 0), 16)
    stand = [disc(1), disc(-1), P.box("iron", (0.42, 0.42, 0.02), (0, 0.01, 0.45), b=0), P.box("iron", (0.42, 0.03, 0.42), (0, 0.29, 0.68), b=0), P.box("iron", (0.03, 0.44, 0.24), (0.21, 0.02, 0.58), b=0), P.box("iron", (0.03, 0.44, 0.24), (-0.21, 0.02, 0.58), b=0)]
    # On its right side, looking to the left of the player.
    fall(p.parts, pose((0, 0, 0), Vector((0.42, 0.90, 0)), Vector((0.90, -0.42, 0))), stand)
    quilt = cloth((1.05, 1.45), "burlap.grey", 0.034)
    seat = sum((v.co for v in stand[2].data.vertices), Vector()) / len(stand[2].data.vertices)
    start = dropped(quilt, (seat.x + 0.10, seat.y - 0.16, 0.10), 20, 5, lobes=5, grip=(0.05, 0.28))
    C.simulate(quilt, stand, 70, start=start, friction=40, gravity=1.4, quality=6, fabric="wool")
    C.relax(quilt, 2, 0.5)
    P.bloody(quilt, soak((seat.x + 0.05, seat.y - 0.45, 0.1), 0.20, 3, 0.62, (1.2, 1, 2)))
    p.add(C.skin(f.rough(quilt, 0.004, 14, 2), 950, 0.007, floor=True))
    C.scrap(stand)
    lo, hi = ([pick(v.co[i] for ob in p.parts for v in ob.data.vertices) for i in (0, 1)] for pick in (min, max))
    for ob in p.parts:
        ob.data.transform(Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, 0)))
    return p.done(0.45)


def mattress_floor():
    """Somebody slept here, tied."""
    p = Prop("mattress-floor")
    w, h, t = 0.82, 1.88, 0.115
    ob = beds.mattress(w, h, t, 0.034, seed=11)
    blood, tide = soak((0.12, 0.52, t), 0.22, 9, 0.95, (0.9, 1.2, 2)), URINE(4, (-0.02, -0.12, t), 0.31)
    side = soak((-0.36, 0.10, t * 0.6), 0.15, 2, 0.8, (1, 1.8, 1))
    P.bloody(ob, lambda v: max(blood(v), side(v)))
    P.sooty(ob, lambda v: 0.8 * tide(v) + 0.45 * max(0.0, 1 - v.z / 0.035))
    seam = beds.piping("ticking", w - 0.008, h - 0.008, t * 0.84)

    def lie(v):
        """A corner turned up, the rest follows the floor."""
        k = max(0.0, (v.x * 0.62 - v.y * 0.62) - 0.52)
        return Vector((v.x - 0.10 * k, v.y + 0.12 * k + 0.012 * math.sin(v.x * 3), v.z + 0.42 * k ** 1.5 + 0.004 * math.sin(v.y * 5)))
    for part in (ob, seam):
        P.warp(part, lie)
    C.thin(ob, 850)
    p.add([ob, seam])
    # The ticking has burst at a seam: horsehair comes out.
    for k, (x, y, r) in enumerate(((-0.415, 0.60, 0.050), (-0.445, 0.545, 0.038), (-0.430, 0.665, 0.032), (-0.505, 0.585, 0.024))):
        p.add(S.crumple("linen.wool", r, (x, y, max(r * 0.62, 0.075 - k * 0.022)), k + 3, 60, (1, 1.35, 0.75), 70))
    quilt = cloth((1.25, 1.55), "burlap.brown", 0.034)
    start = dropped(quilt, (0.26, -0.58, t + 0.05), 35, 12, lobes=6, grip=(0.12, -0.10))
    C.simulate(quilt, [ob], 70, start=start, friction=40, gravity=1.4, quality=6, fabric="wool")
    C.relax(quilt, 2, 0.5)
    P.sooty(quilt, lambda v: 0.5 * max(0.0, 0.25 + noise.fractal(v * 5, 1.0, 2.0, 3)))
    p.add(C.skin(f.rough(quilt, 0.004, 14, 5), 1000, 0.007, [ob], floor=True))
    # Belt across the chest, fastened under the mattress on one side only.
    bvh = C.tree([ob, quilt])
    top = lambda x, y: beds.on_top(bvh, x, y, 0.0045)
    path = [top(x, 0.24 + 0.035 * math.sin(x * 5)) for x in (0.425, 0.38, 0.28, 0.16, 0.04, -0.08, -0.20, -0.31, -0.39)]
    path = [Vector((0.432, path[0].y, 0.006)), Vector((0.438, path[0].y, 0.060)), *path, Vector((-0.440, 0.215, 0.085)), Vector((-0.462, 0.205, 0.030)), Vector((-0.520, 0.190, 0.006)), Vector((-0.640, 0.150, 0.005)), Vector((-0.735, 0.090, 0.005))]
    flat = [(-0.0025, -0.027), (0.0025, -0.027), (0.0025, 0.027), (-0.0025, 0.027)]
    p.sweep("leather.brown", path, flat, up=(1, 0, 0), smooth=50)
    p.buckle((-0.748, 0.080, 0.0075), (0, 0, 120), 0.068, 0.046)
    # Wrist cuff on the belt: open, its tongue in the air.
    c = top(0.20, 0.27) + Vector((0, 0, 0.004))
    ring = [c + Vector((0.040 * math.cos(a) - 0.004, 0.0, 0.034 + 0.034 * math.sin(a))) for a in [math.radians(q) for q in (-90, -50, -10, 30, 75, 120, 160, 200, 235)]]
    p.sweep("leather.brown", ring, [(-0.0025, -0.021), (0.0025, -0.021), (0.0025, 0.021), (-0.0025, 0.021)], up=(0, 0, 1), smooth=50)
    p.buckle(tuple(c + Vector((0.034, 0, 0.055))), (0, 62, 90), 0.052, 0.034)
    return p.done(0.4)


PROPS = {"bed-pile": bed_pile, "bed-fallen": bed_fallen, "wheelchair-fallen": wheelchair_fallen, "mattress-floor": mattress_floor}
