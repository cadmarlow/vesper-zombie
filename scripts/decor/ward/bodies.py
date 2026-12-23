# The dead left on the floor: zipped bags, tied shrouds.
import math
import numpy as np
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
from parts import Prop


def section(w, h, gap, n, power=2.7):
    """Tube seen along the body, from one lip of the opening on the floor,
    over the top, to the other lip. Points at a constant pitch."""
    dense = []
    for i in range(361):
        a = math.radians(-90 - i)
        c, s = math.cos(a), math.sin(a)
        k = (abs(c) ** power + abs(s) ** power) ** (-1 / power)
        x, z = c * k * w / 2, h / 2 + s * k * h / 2
        if z > h * 0.3 or abs(x) >= gap / 2:
            dense.append((x, z))
    dense = np.array(dense)
    run = np.r_[0, np.cumsum(np.hypot(*np.diff(dense, axis=0).T))]
    t = np.linspace(0, run[-1], n + 1)
    return np.c_[np.interp(t, run, dense[:, 0]), np.interp(t, run, dense[:, 1])], run[-1]


def sleeve(slot, w, h, length, nx, ny, gap, taper, slack=1.02):
    """Sheet rolled around a body lying along y and left open where it touches
    the floor. Flat rest shape, starting positions, pinned lips and end seams.
    `taper`: (length, width) of the flattened head and foot ends."""
    _, girth = section(w, h, gap, nx)
    ob = P.grid(slot, girth * slack, length, nx, ny)
    start = np.empty((len(ob.data.vertices), 3), np.float32)
    for j in range(ny + 1):
        y = length * (j / ny - 0.5)
        run, wide = taper[0 if y > 0 else 1]
        k = min(1.0, max(0.0, length / 2 - abs(y) - 0.03) / run)
        k = math.sin(k * math.pi / 2)
        ring, _ = section(wide + (w - wide) * k, 0.012 + (h - 0.012) * k, gap * (0.6 + 0.4 * k), nx)
        row = slice(j * (nx + 1), (j + 1) * (nx + 1))
        start[row, 0], start[row, 1], start[row, 2] = ring[:, 0], y * 0.965, ring[:, 1] + 0.004
    pins = {j * (nx + 1) + i: 1.0 for j in range(ny + 1) for i in (range(nx + 1) if j in (0, ny) else (0, nx))}
    return ob, start, pins


def draw_in(ob, body, y, reach=0.045, gap=0.007, strength=0.9):
    """A belt or a cord pulls the cloth against the body around `y`."""
    bvh = C.tree([body])
    for v in ob.data.vertices:
        k = strength * math.exp(-((v.co.y - y) / reach) ** 2)
        if k < 0.03 or v.co.z < 0.012:
            continue
        at, _, _, d = bvh.find_nearest(v.co)
        if at and d > gap:
            v.co = v.co.lerp(at + (v.co - at).normalized() * gap, k)
    ob.data.update()


def girdle(bvh, x, y, lift=0.004, n=17, z=0.07, slope=0.0):
    """Belt drawn tight around the bundle at `y`, floor to floor: it spans the
    hollows of the cloth instead of following them."""
    hull = []
    for i in range(49):
        a = math.radians(186 - 4 * i)
        d = Vector((math.cos(a), 0, math.sin(a)))
        c = Vector((x, y + slope * math.cos(a), z))
        hit = bvh.ray_cast(c + d * 0.7, -d)
        if not hit[0]:
            continue
        q = Vector((hit[0].x, max(0.004, hit[0].z)))
        while len(hull) > 1 and (hull[-1] - hull[-2]).cross(q - hull[-1]) > 0:
            hull.pop()
        hull.append(q)
    run = [0.0]
    for a, b in zip(hull, hull[1:]):
        run.append(run[-1] + (b - a).length)
    out = []
    for i in range(n + 1):
        d = run[-1] * i / n
        q = Vector((np.interp(d, run, [v.x for v in hull]), np.interp(d, run, [v.y for v in hull])))
        e = (q - Vector((x, z))).normalized() * lift
        out.append(Vector((q.x + e.x, y + slope * (q.x - x) / 0.3, max(0.004, q.y + e.y))))
    return out


def bag(p, slot, body, belts, opening=None, zip_x=0.0, slack=1.02):
    """Zipped bag fallen on `body`."""
    nx, ny = 62, 80
    s, start, pins = sleeve(slot, 0.60, 0.37, 2.11, nx, ny, 0.30, ((0.26, 0.40), (0.24, 0.40)), slack)
    C.simulate(s, [body], 60, start=start, pins=pins, fabric="canvas", friction=14, gravity=2.2)
    C.relax(s, 1)
    for y in belts:
        draw_in(s, body, y)
    co, line = s.data.vertices, nx // 2 + round(zip_x / 0.026)
    seam = [co[j * (nx + 1) + line].co.copy() for j in range(2, ny - 1)]
    ups = [co[j * (nx + 1) + line].normal.copy() for j in range(2, ny - 1)]
    ups = [u if u.z > 0 else -u for u in ups]
    ups = [(a + b * 2 + c).normalized() for a, b, c in zip([ups[0], *ups], ups, [*ups[1:], ups[-1]])]
    seam = [(a + b * 2 + c) / 4 for a, b, c in zip([seam[0], *seam], seam, [*seam[1:], seam[-1]])]
    if opening:
        middle, half, wide = opening

        def across(q):
            """Distance to the zip, 1 on the lips of the opening."""
            at = min(seam, key=lambda v: abs(v.y - q.y)).x
            room = wide * math.sqrt(max(1e-4, 1 - min(1, abs(q.y - middle) / half) ** 2))
            return (q.x - at) / room if abs(q.y - middle) < half else 9.0
        C.tear(s, lambda c: abs(across(c)) < 1 and c.z > 0.08)
        for v in s.data.vertices:
            k = abs(across(v.co))
            if k < 2.2 and v.co.z > 0.08:
                v.co += Vector((math.copysign(0.010, across(v.co)), 0, 0.020)) * (1 - max(0, k - 1) / 1.2) ** 2
        s.data.update()
    C.skin(s, 1500, 0.004, [body])
    bvh = C.tree([s])
    # Lips of the opening, taken on the final cloth: the tape lies on them.
    lips = []
    if opening:
        for side in (-1, 1):
            lip = []
            for i in range(15):
                t = math.cos(math.pi * i / 14)
                y = middle + half * 1.03 * t
                x = min(seam, key=lambda v: abs(v.y - y)).x + side * (wide * math.sqrt(1 - t * t) + 0.012)
                hits = [h for h in (bvh.ray_cast(Vector((x + d, y, 1)), Vector((0, 0, -1)))[0] for d in (-0.015, 0.0, 0.015)) if h and h.z > 0.14]
                if hits:
                    d = hits[-1] - hits[0]
                    slope = Vector((-d.z, 0, d.x)).normalized() if d.x > 0.01 else Vector((0, 0, 1))
                    lip.append((Vector((x, y, max(h.z for h in hits))), slope))
            # The cloth is made of facets: even out what they give.
            for _ in range(2):
                lip = [((a[0] + b[0] * 2 + c[0]) / 4, (a[1] + b[1] * 2 + c[1]).normalized()) for a, b, c in zip([lip[0], *lip], lip, [*lip[1:], lip[-1]])]
            lips.append(lip)
    p.add(P.sooty(s, lambda q: 0.55 * max(0, 0.5 - q.z / 0.12) + 0.35 * max(0, noise.noise(q * 4))))
    # Tape, teeth, slider. The tape follows both lips of an opening.
    runs = [(seam, ups)]
    if opening:
        a = [i for i, q in enumerate(seam) if q.y < middle - half + 0.03]
        b = [i for i, q in enumerate(seam) if q.y > middle + half - 0.03]
        runs = [([seam[i] for i in ids], [ups[i] for i in ids]) for ids in (a, b)] + [(list(t) for t in zip(*lip)) for lip in lips]
    for points, normals in runs:
        points, normals = list(points), list(normals)
        if len(points) > 15:
            points, normals = points[::3] + points[-1:], normals[::3] + normals[-1:]
        lift = [q + n * 0.0055 for q, n in zip(points, normals)]
        p.add(P.ribbon("plastic.black", lift, normals, 0.034, 0.0022))
        p.add(P.worn(P.ribbon("steel.zinc", [q + n * 0.0026 for q, n in zip(lift, normals)], normals, 0.009, 0.0016), 0.35))
    points, normals = seam, ups
    if opening:
        points, normals = [seam[i] for i in a], [ups[i] for i in a]
    at, n = points[-1] if opening else points[-6], normals[-1] if opening else normals[-6]
    d = (points[-1] - points[-3]).normalized()
    tilt = [math.degrees(a) for a in n.to_track_quat("Z", "Y").to_euler()]
    with p.move(tuple(at + n * 0.007), tilt):
        p.box("steel", (0.016, 0.026, 0.008), b=0.002, segments=1)
        p.tube("steel", [(-0.005, -0.012, 0.004), (0.005, -0.012, 0.004), (0.006, -0.046, 0.004), (-0.006, -0.046, 0.004)], 0.0016, 3, closed=True)
    return bvh


def belt(p, bvh, y, slot="linen.webbing", width=0.045, slope=0.0, buckle=True):
    """Webbing around the bag, its buckle on top."""
    path = girdle(bvh, 0.0, y, 0.0045, slope=slope)
    p.strap(slot, path, width, 0.0035, up=(-1, 0, 0))
    if buckle:
        i = len(path) // 2 - 3
        n = (path[i + 1] - path[i - 1]).cross(Vector((0, 1, 0))).normalized()
        n = n if n.z > 0 else -n
        d = (path[i + 1] - path[i - 1]).normalized()
        yaw = [math.degrees(a) for a in n.to_track_quat("Z", "Y").to_euler()]
        with p.move(tuple(path[i] + n * 0.005), yaw):
            p.buckle((0, 0, 0), (0, 0, 90), width + 0.014, 0.036)
        # Free end hanging from the buckle.
        q = path[i] + n * 0.006
        p.strap(slot, P.spline([q, q + d * 0.05 + n * 0.012 + Vector((0, 0.008, 0)), q + d * 0.11 + n * 0.006 + Vector((0, 0.020, 0)), q + d * 0.16 + n * 0.004 + Vector((0, 0.034, 0))], 2), width * 0.9, 0.003, up=tuple(n))


def handle(p, bvh, s, y, slot="linen.webbing"):
    """Carrying loop sewn on the flank, hanging to the floor."""
    def flank(yy, z):
        hit = bvh.ray_cast(Vector((s * 0.8, yy, z)), Vector((-s, 0, 0)))
        return Vector((hit[0].x + s * 0.004, yy, z)) if hit[0] else Vector((s * 0.29, yy, z))
    a, b = flank(y - 0.10, 0.125), flank(y + 0.10, 0.125)
    low = max(abs(flank(y + d, 0.03).x) for d in (-0.09, 0, 0.09)) * s
    path = [a, a + Vector((s * 0.006, 0.0, -0.045)), Vector((low + s * 0.018, y - 0.075, 0.022)), Vector((low + s * 0.030, y + 0.01, 0.019)), Vector((low + s * 0.014, y + 0.085, 0.026)), b + Vector((s * 0.006, 0.0, -0.045)), b]
    p.strap(slot, P.spline(path, 2), 0.036, 0.0035, up=(s, 0, 0))


def bodybag_a():
    p = Prop("bodybag-a")
    body = f.place(C.corpse({"Bip01 L Foot": (18, 0, 0), "Bip01 R Foot": (24, 0, 0)}), (0, 0.01, 0.006))
    belts = (0.36, -0.33)
    bvh = bag(p, "plastic.black", body, belts)
    belt(p, bvh, belts[0])
    belt(p, bvh, belts[1], slope=0.012)
    for s, y in ((-1, 0.20), (1, 0.22), (-1, -0.52), (1, -0.50)):
        handle(p, bvh, s, y)
    C.scrap([body])
    # Card in its window, on the chest.
    top = bvh.ray_cast(Vector((-0.10, 0.14, 1)), Vector((0, 0, -1)))
    tilt = [math.degrees(a) for a in top[1].to_track_quat("Z", "Y").to_euler()]
    with p.move(tuple(top[0] + top[1] * 0.004), tilt):
        p.box("paper", (0.105, 0.070, 0.0014), (0, 0, 0.001), (0, 0, 12), b=0)
        for k in range(3):
            p.box("painted.dark", (0.066 - 0.012 * k, 0.0022, 0.0004), (-0.004, 0.016 - 0.015 * k, 0.0020), (0, 0, 12), b=0)
    return p.done(0.4)


def bodybag_b():
    """The zip has given way: an arm came out."""
    p = Prop("bodybag-b")
    turns = {"Bip01 L UpperArm": Vector((0.42, -0.42, 0.80)), "Bip01 L Forearm": Vector((0.46, -0.34, -0.82)), "Bip01 L Hand": Vector((0.24, -0.30, -0.92))}
    lying = {"Bip01 L Thigh": Vector((0.30, -0.90, 0.30)), "Bip01 L Calf": Vector((-0.24, -0.92, -0.30)), "Bip01 L UpperArm": (0, 40, 0), "Bip01 Head": (-4, 0, 26)}
    body = f.place(C.corpse(lying), (-0.01, 0.01, 0.006))
    belts = (-0.52,)
    bvh = bag(p, "linen.green", body, belts, opening=(0.34, 0.25, 0.062), zip_x=0.08, slack=1.04)
    belt(p, bvh, belts[0], slope=-0.015)
    arm = f.place(C.limb(["Bip01 L UpperArm", "Bip01 L Forearm", "Bip01 L Hand", "Bip01 L Finger"], turns, triangles=760, voxel=0.0045), (-0.115, -0.105, 0))
    f.place(arm, (0, 0, 0.004 - min(v.co.z for v in arm.data.vertices)))
    p.add(P.keep_faces(arm, [g.index for g in arm.data.polygons if g.center.z > 0.14 or g.center.x > 0.12]))
    for s, y in ((-1, 0.24), (-1, -0.34), (1, -0.32)):
        handle(p, bvh, s, y)
    # His dark clothes fill the opening.
    C.thin(body, 1300)
    body.data.materials[0] = P.M("linen.char")
    P.grain_uv(body)
    p.add(P.keep_faces(body, [g.index for g in body.data.polygons if 0.06 < g.center.y < 0.62 and g.center.z > 0.12 and abs(g.center.x - 0.07) < 0.12]))
    return p.done(0.4)


def shroud_floor():
    """Bed sheet tied with cord, soaked through."""
    p = Prop("shroud-floor")
    fold = {"Bip01 L UpperArm": Vector((0.36, -0.90, 0.16)), "Bip01 R UpperArm": Vector((-0.34, -0.92, 0.12)), "Bip01 L Forearm": Vector((-0.55, -0.62, 0.34)), "Bip01 R Forearm": Vector((0.60, -0.50, 0.42)),
            "Bip01 L Thigh": Vector((-0.10, -1.0, 0.03)), "Bip01 R Thigh": Vector((0.07, -1.0, 0.0)), "Bip01 L Calf": Vector((-0.05, -1.0, -0.02)), "Bip01 R Calf": Vector((0.05, -1.0, 0.0)), "Bip01 L Foot": (26, 0, 0), "Bip01 R Foot": (20, 0, 0), "Bip01 Head": (-6, 0, 17)}
    body = f.place(C.corpse(fold), (0, 0, 0.005))
    nx, ny = 58, 84
    s, start, pins = sleeve("linen", 0.53, 0.30, 2.06, nx, ny, 0.22, ((0.20, 0.24), (0.20, 0.24)), 0.98)
    C.simulate(s, [body], 60, start=start, pins=pins, fabric="sheet", friction=30, gravity=1.8, shrink=0.05)
    C.relax(s, 1)
    ties = (0.615, 0.16, -0.36, -0.77)
    for y in ties:
        draw_in(s, body, y, 0.040, 0.004)
    f.rough(s, 0.004, 22, 3)
    face, chest, belly, low = P.blot((0.03, 0.76, 0.2), 0.075, 6, 1.0, 9.0, (1, 1.2, 3)), P.blot((0.10, 0.30, 0.2), 0.15, 2, 0.9, 6.0, (1, 1.4, 3)), P.blot((-0.12, 0.02, 0.1), 0.12, 5, 1.0, 6.0, (1.2, 1, 3)), P.blot((0.20, 0.26, 0.02), 0.20, 9, 0.7, 5.0, (1, 1.8, 0.6))
    P.bloody(s, lambda q: max(face(q), chest(q), 0.7 * belly(q), low(q)))
    p.add(C.skin(s, 1600, 0.004, [body]))
    bvh = C.tree([s])
    for k, y in enumerate(ties):
        for turn in range(2):
            p.tube("burlap", girdle(bvh, 0.0, y + 0.013 * turn, 0.0035, slope=0.012 * (1 if (k + turn) % 2 else -1), n=14), 0.0048, 4)
        path = girdle(bvh, 0.0, y, 0.006)
        q = path[len(path) // 2 - 1]
        p.ball("burlap", 0.012, tuple(q + Vector((0, 0.006, 0))), 6, 0.8)
        for s2 in (-1, 1):
            p.tube("burlap", P.spline([q, q + Vector((s2 * 0.022, 0.018, 0.010)), q + Vector((s2 * 0.052, 0.036 + 0.01 * k, -0.004)), q + Vector((s2 * 0.080, 0.030 - 0.014 * k, -0.022))], 2), 0.0036, 3)
    C.scrap([body])
    return p.done(0.4)


PROPS = {"bodybag-a": bodybag_a, "bodybag-b": bodybag_b, "shroud-floor": shroud_floor}
