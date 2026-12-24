# Pipes, boiler room, electricity, laundry.
import bmesh, math
from mathutils import Vector, noise
import forge as f
import parts as P
import cloth as C
from parts import Prop, rnd


def rivets(p, points, r=0.013, slot="iron", sides=5):
    """Heads of riveted or bolted seams, (position, normal), in a light mesh."""
    bm = bmesh.new()
    for q, n in points:
        q, n = Vector(q), Vector(n).normalized()
        u = n.cross(Vector((0.3, 0.2, 0.93))).normalized()
        v = n.cross(u)
        ring = [bm.verts.new(q + (u * math.cos(math.tau * i / sides) + v * math.sin(math.tau * i / sides)) * r) for i in range(sides)]
        top = bm.verts.new(q + n * r * 0.62)
        for i in range(sides):
            bm.faces.new((ring[i], ring[(i + 1) % sides], top))
    ob = P.grain_uv(f.from_bm(bm, "rivets", P.M(slot), 180))
    normals = {i: Vector(n) for i, (_, n) in enumerate(points)}
    if sum(g.normal.dot(normals[i // sides]) for i, g in enumerate(ob.data.polygons)) < 0:
        ob.data.flip_normals()
    return p.add(P.worn(ob, 0.55))


def flange(p, at, rot, r, slot="iron", bolts=6, t=0.016, light=False):
    """Pair of bolted discs across a pipe running along local z. `light`: for
    the small ones, nobody looks at from near."""
    with p.move(at, rot):
        ring = [(math.cos(math.tau * i / bolts) * r * 0.8, math.sin(math.tau * i / bolts) * r * 0.8) for i in range(bolts)]
        if light:
            p.turn(slot, [(0, -t), (r, -t), (r, -0.001), (r * 0.94, 0.0), (r, 0.001), (r, t), (0, t)], 12, smooth=30)
            rivets(p, [((x, y, s * t), (0, 0, s)) for x, y in ring for s in (-1, 1)], r * 0.14, slot)
            return
        for s in (-1, 1):
            p.rod(slot, r, t, (0, 0, -t - 0.001 if s < 0 else 0.001), sides=16, b=0.003)
        for x, y in ring:
            p.rod(slot, r * 0.09, t * 2 + 0.02, (x, y, -t - 0.01), sides=6, b=0)


def handwheel(p, at, rot, r, slot="painted.red", spokes=4, dish=0.25, around=20):
    """Valve wheel in the local xy plane, stem along z."""
    with p.move(at, rot):
        p.tube(slot, [(r * math.cos(t), r * math.sin(t), 0) for t in [math.tau * i / around for i in range(around)]], r * 0.085, 6 if around > 16 else 5, closed=True)
        for i in range(spokes):
            a = math.tau * i / spokes + 0.3
            c, s = math.cos(a), math.sin(a)
            p.tube(slot, [(c * r * 0.12, s * r * 0.12, -r * dish), (c * r * 0.55, s * r * 0.55, -r * dish * 0.75), (c * r * 0.98, s * r * 0.98, 0)], r * 0.06, 5)
        p.rod(slot, r * 0.17, r * 0.16, (0, 0, -r * dish - r * 0.09), sides=8)
        p.rod("steel", r * 0.07, r * 0.12, (0, 0, -r * dish + r * 0.06), sides=6, b=0)


def gate_valve(p, at, r, rot=(0, 0, 0), turn=0, wheel=0.1, slot="iron", paint="painted.red", light=False):
    """Flanged gate valve on a pipe along local z, bonnet toward local -y."""
    sides = 10 if light else 14
    with p.move(at, rot):
        b = r * 2.0
        p.turn(slot, [(r * 1.05, -b), (r * 1.25, -b * 0.8), (r * 1.55, -b * 0.3), (r * 1.55, b * 0.3), (r * 1.25, b * 0.8), (r * 1.05, b)], sides)
        for s in (-1, 1):
            flange(p, (0, 0, s * b), (0, 0, turn), r * 1.9, slot, 6, r * 0.28, light)
        with p.move((0, 0, 0), (90, 0, 0)):
            h = r * 1.2
            p.turn(slot, [(r * 1.15, 0), (r * 1.15, h), (r * 1.6, h), (r * 1.6, h + r * 0.45), (r * 1.0, h + r * 0.6), (r * 0.5, h + r * 1.7), (r * 0.5, h + r * 2.2), (0, h + r * 2.2)], sides)
            ring = [(math.cos(math.tau * i / 6) * r * 1.38, math.sin(math.tau * i / 6) * r * 1.38) for i in range(6)]
            if light:
                rivets(p, [((x, y, h + r * 0.45), (0, 0, 1)) for x, y in ring], r * 0.22, slot)
            else:
                for x, y in ring:
                    p.rod(slot, r * 0.13, r * 0.6, (x, y, h - r * 0.05), sides=6, b=0)
            p.rod("steel", r * 0.17, r * 1.9, (0, 0, h + r * 2.1), sides=8, b=0)
            handwheel(p, (0, 0, h + r * 3.7), (0, 0, rnd(0, 90)), wheel, paint, around=14 if light else 20)


def gauge(p, at, rot=(0, 0, 0), r=0.055, angle=-40, slot="brass", sides=18, ticks=9):
    """Pressure gauge facing local -y."""
    with p.move(at, rot):
        p.turn(slot, [(0, 0), (r * 0.8, 0), (r, r * 0.12), (r, r * 0.55), (r * 1.06, r * 0.6), (r * 1.02, r * 0.68), (r * 0.9, r * 0.66), (r * 0.9, r * 0.55), (0, r * 0.55)], sides, (0, r * 0.5, 0), (90, 0, 0))
        y = -r * 0.055
        p.turn("paper", [(r * 0.895, 0.0), (0, 0.0)], sides, (0, y - 0.0006, 0), (90, 0, 0))
        for i in range(ticks):
            a = math.radians(225 - 270 * i / (ticks - 1))
            p.box("plastic.black", (r * 0.03, 0.0008, r * (0.2 if i % 2 == 0 else 0.12)), (math.cos(a) * r * 0.74, y - 0.0014, math.sin(a) * r * 0.74), (0, 90 - math.degrees(a), 0), b=0)
        with p.move((0, y - 0.003, 0), (0, angle, 0)):
            p.plate("plastic.black", [(-r * 0.04, -r * 0.18), (r * 0.04, -r * 0.18), (r * 0.008, r * 0.66), (-r * 0.008, r * 0.66)], 0.0008, b=0)
        p.turn("glass", [(r * 0.9, 0), (r * 0.5, 0.004), (0, 0.005)], sides, (0, y - 0.008, 0), (90, 0, 0), 60)


def jacket(p, surface, nu, nv, hole, closed=False, crust=900, wool=450, grime=lambda v: 0.0):
    """Insulation of a vessel: a crust of canvas and plaster over asbestos
    wool. surface(u, v, depth): a point under its outer face, u and v from 0
    to 1. hole(point) > 0: the crust fell there, the wool a little further in."""
    def sheet(slot, depth):
        rows = [[surface(i / nu, j / nv, depth) for i in range(nu if closed else nu + 1)] for j in range(nv + 1)]
        ob = P.loft(slot, rows, start=False, end=False, smooth=60, closed=closed)
        if ob.data.polygons[0].normal.dot(surface(0.5 / nu, 0.5 / nv, 0.0) - surface(0.5 / nu, 0.5 / nv, 0.03)) < 0:
            ob.data.flip_normals()
        return P.warp(ob, lambda v: v + noise.noise_vector(v * 2.6) * 0.016)
    inner, outer = sheet("linen", 0.027), sheet("plaster.lag", 0.0)

    def shard(c):
        """Plaster breaks along straight cracks: whole cells fall at once."""
        return hole(noise.voronoi(c * 10 + noise.noise_vector(c * 23) * 0.12)[1][0] / 10) > 0
    C.tear(outer, shard, rounds=1, crumbs=24)
    P.warp(outer, lambda v: v + noise.noise_vector(v * 15) * 0.003)
    P.warp(inner, lambda v: v + noise.noise_vector(v * 16) * 0.013 + noise.noise_vector(v * 47) * 0.006)
    C.tear(inner, lambda c: hole(c + noise.noise_vector(c * 9) * 0.045) > 0.11, rounds=2, crumbs=24)
    C.skin(outer, crust, 0.007, sides=(lambda c: True, lambda c: False))
    C.skin(inner, wool, 0.030, sides=(lambda c: hole(c) > -0.06, lambda c: False))
    p.add(P.sooty(P.grain_uv(outer), grime))
    p.add(P.sooty(P.grain_uv(inner), lambda v: 0.35 + grime(v)))


def lagging(p, x, z, y0, y1, r, bare, torn=(0, 0), seed=0, bands=0.5, slot="plaster.lag"):
    """Canvas and plaster insulation around a pipe along y; `torn`: length of
    the ragged end at y0 / y1 (0: clean, meets the next module)."""
    sides, n = 12, max(3, round((y1 - y0) / 0.22))
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("uv")
    off = Vector((seed * 4.7, seed, 0))
    rings = []
    for i in range(n + 1):
        t = i / n
        ring = []
        for j in range(sides + 1):
            a = math.tau * (j % sides) / sides
            y = y0 + (y1 - y0) * t
            if i == 0 and torn[0]:
                y += torn[0] * (0.5 + 0.9 * noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, seed + 0.5))))
            if i == n and torn[1]:
                y -= torn[1] * (0.5 + 0.9 * noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, seed + 7.5))))
            fade = min(1, min(abs(y + 1.5), abs(1.5 - y)) / 0.2)
            k = r * (1 + fade * 0.07 * noise.noise(Vector((math.cos(a), math.sin(a), y * 3)) * 1.6 + off))
            sag = -0.006 * fade * max(0, -math.sin(a))
            ring.append((bm.verts.new((x + math.cos(a) * k, y, z + math.sin(a) * k + sag)) if j < sides else ring[0][0], (math.tau * j / sides * r, y)))
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        for j in range(sides):
            face = bm.faces.new((A[j][0], B[j][0], B[j + 1][0], A[j + 1][0]))
            for loop, q in zip(face.loops, (A[j], B[j], B[j + 1], A[j + 1])):
                loop[layer].uv = q[1]
    for ring, cut in ((rings[0], torn[0]), (rings[-1], torn[1])):
        if not cut:
            bm.faces.new([v for v, _ in ring[:sides]])
    p.add(f.from_bm(bm, "lag", P.M(slot), 60))
    # Ragged ends show the jute and the wool under the canvas.
    for end, s in ((0, 1), (n, -1)):
        if torn[0 if end == 0 else 1]:
            ys = []
            for j in range(sides):
                a = math.tau * j / sides
                q = (0.5 + 0.9 * noise.noise(Vector((math.cos(a) * 2.2, math.sin(a) * 2.2, seed + (0.5 if end == 0 else 7.5)))))
                ys.append((y0 + torn[0] * q) if end == 0 else (y1 - torn[1] * q))
            bm = bmesh.new()
            loops = []
            for k, (rr, push) in enumerate(((r * 0.99, 0.0), (r * 0.86, -0.012), (r * 0.62, 0.05), (bare, 0.085))):
                loops.append([bm.verts.new((x + math.cos(math.tau * j / sides) * rr * (1 + 0.1 * noise.noise(Vector((j * 1.7, k * 3.1, seed)))),
                                            ys[j] - s * push * (1 + 0.6 * noise.noise(Vector((j * 2.3, k, seed)))), z + math.sin(math.tau * j / sides) * rr)) for j in range(sides)])
            for A, B in zip(loops, loops[1:]):
                for j in range(sides):
                    bm.faces.new((A[j], A[(j + 1) % sides], B[(j + 1) % sides], B[j]))
            p.add(f.from_bm(bm, "wool", P.M("burlap"), 60))
    if bands:
        k = math.ceil((y0 + 0.02) / bands) * bands
        while k <= y1 + 1e-6:
            lo, hi = (max(y0, k - 0.014), min(y1, k + 0.014))
            free = (not torn[0] or k > y0 + torn[0] * 1.6) and (not torn[1] or k < y1 - torn[1] * 1.6)
            if hi - lo > 0.005 and free:
                p.turn("steel", [(r * 1.0, lo), (r * 1.06, lo), (r * 1.06, hi), (r * 1.0, hi)], 12, (x, 0, z), (-90, 0, 0), 30)
            k += bands


def hanger(p, y, x0, x1, z, slot="iron", broken=False):
    """Trapeze: two threaded rods and a steel angle under the pipes."""
    path = [(x0, y, z), (x1, y, z)]
    if broken:
        path = [(x0, y, z), (x1, y + 0.05, z - 0.13)]
    p.sweep(slot, path, [(0, -0.018), (0, 0.018), (-0.003, 0.018), (-0.003, -0.015), (-0.034, -0.015), (-0.034, -0.018)], up=(0, 0, 1), smooth=30)
    for i, x in enumerate((x0 + 0.02, x1 - 0.02)):
        if broken and i == 1:
            p.tube(slot, P.spline([(x, y, 0), (x, y, -0.09), (x + 0.02, y - 0.01, -0.15), (x + 0.055, y - 0.02, -0.19)], 3), 0.0045, 5)
            continue
        p.tube(slot, [(x, y, 0), (x, y, z - 0.045)], 0.0045, 5)
        p.rod(slot, 0.010, 0.009, (x, y, z - 0.014), sides=6, b=0)
        p.rod(slot, 0.010, 0.009, (x, y, z + 0.002), sides=6, b=0)
        p.rod(slot, 0.022, 0.006, (x, y, -0.006), sides=6, b=0)


# Centres of the four pipes of a run: x, z, radius. They rest on z = -0.40.
RUN = {"a": (-0.165, -0.314, 0.086), "b": (0.030, -0.334, 0.066), "c": (0.150, -0.371, 0.029), "d": (0.222, -0.380, 0.020)}


def pipe_line(p, slot, name, y0=-1.5, y1=1.5, r=None, sides=10, wander=0.0):
    x, z, radius = RUN[name]
    r = r or radius
    n = max(2, round((y1 - y0) / 0.5))
    p.tube(slot, [(x + wander * math.sin(math.pi * 2 * i / n), y0 + (y1 - y0) * i / n, z - 0.004 * math.sin(math.pi * 2 * i / n + 1) * (0 < i < n)) for i in range(n + 1)], r, sides)


def coupling(p, slot, name, y, r=None):
    x, z, radius = RUN[name]
    r = (r or radius) * 1.28
    p.turn(slot, [(r * 0.8, -r * 1.1), (r, -r), (r, r), (r * 0.8, r * 1.1)], 10, (x, y, z), (90, 0, 0), 30)


def pipe_run():
    p = Prop("pipe-run", "ceiling")
    for name, seed in (("a", 1), ("b", 2)):
        x, z, r = RUN[name]
        lagging(p, x, z, -1.5, 1.5, r, r * 0.5, seed=seed, bands=0.75)
    pipe_line(p, "iron", "c")
    pipe_line(p, "painted.red", "d", sides=8)
    coupling(p, "iron", "c", -0.35)
    coupling(p, "painted.red", "d", 0.62)
    for y in (-0.85, 0.80):
        hanger(p, y, -0.30, 0.285, -0.40)
        for name in "cd":
            x, z, r = RUN[name]
            p.tube("steel", [(x - r - 0.003, y, -0.415), (x - r - 0.003, y, z), (x, y, z + r + 0.003), (x + r + 0.003, y, z), (x + r + 0.003, y, -0.415)], 0.003, 3, bend=r, steps=2)
    # Later wiring, tied on without care.
    p.tube("rubber", [(0.10 + 0.012 * math.sin(i * 1.9), -1.5 + i * 0.3, -0.268 - 0.012 * (i % 2)) for i in range(11)], 0.0065, 4)
    return p.done(0.4)


def pipe_run_broken():
    p = Prop("pipe-run-broken", "ceiling")
    x, z, r = RUN["a"]
    pipe_line(p, "rust", "a", r=0.045, sides=12)
    lagging(p, x, z, -1.5, -0.42, r, 0.045, (0, 0.24), seed=3, bands=0.75)
    lagging(p, x, z, 0.52, 1.5, r, 0.045, (0.2, 0), seed=4, bands=0.75)
    x, z, r = RUN["b"]
    pipe_line(p, "rust", "b", r=0.032, sides=10)
    lagging(p, x, z, -1.5, 0.30, r, 0.032, (0, 0.28), seed=5)
    lagging(p, x, z, 1.02, 1.5, r, 0.032, (0.16, 0), seed=6)
    # One bare pipe has come loose and hangs down to head height.
    x, z, r = RUN["c"]
    p.tube("iron", P.spline([(x, -1.5, z), (x, -1.0, z), (x + 0.01, -0.6, z - 0.01), (x + 0.03, -0.25, z - 0.10), (x + 0.05, 0.25, z - 0.42), (x + 0.06, 0.72, z - 0.78)], 4), r, 10)
    end, d = Vector((x + 0.06, 0.72, z - 0.78)), Vector((0.02, 0.8, -0.62)).normalized()
    p.tube("rust", [end - d * 0.02, end + d * 0.05], r * 0.86, 10)
    pipe_line(p, "iron", "c", 0.95, 1.5)
    p.tube("rust", [(x, 0.90, z), (x, 0.955, z)], r * 0.86, 10)
    coupling(p, "iron", "c", 1.2)
    pipe_line(p, "painted.red", "d", sides=8)
    coupling(p, "painted.red", "d", 0.1)
    hanger(p, -0.85, -0.30, 0.285, -0.40)
    hanger(p, 0.80, -0.30, 0.285, -0.40, broken=True)
    # Canvas hanging in strips.
    for i, (sx, sy, sz, length, w) in enumerate(((-0.20, -0.50, -0.39, 0.52, 0.07), (-0.12, -0.36, -0.39, 0.30, 0.05), (0.01, 0.20, -0.39, 0.62, 0.06), (-0.23, 0.70, -0.38, 0.36, 0.055), (0.05, 1.12, -0.39, 0.22, 0.05))):
        a = Vector((sx, sy, sz))
        curl = rnd(-0.06, 0.06)
        path = [a + Vector((0, 0, 0.035)), a, a + Vector((0.01, curl * 0.4, -length * 0.4)), a + Vector((-0.015, curl, -length * 0.8)), a + Vector((0.02, curl * 1.5, -length))]
        strip = p.strap("plaster.lag" if i % 2 else "burlap", path, w, 0.004, up=(0, 1, 0) if i % 2 else (1, 0, 0), smooth=3)
        P.warp(strip, lambda v: v + noise.noise_vector(v * 9) * 0.012 * min(1, max(0, (sz - v.z) * 6)))
    p.tube("rubber", P.spline([(0.10, -1.5, -0.27), (0.11, -0.9, -0.29), (0.13, -0.3, -0.42), (0.10, 0.2, -0.60), (0.09, 0.7, -0.44), (0.11, 1.1, -0.28), (0.10, 1.5, -0.27)], 4), 0.0065, 5)
    return p.done(0.4)


def pipe_valve():
    """Heating manifold on a wall: risers, header, valves and a gauge."""
    p = Prop("pipe-valve", "wall")
    y = -0.13
    # Two risers, one still lagged above the valve.
    p.tube("iron", [(-0.34, y, 0), (-0.34, y, 0.95)], 0.045, 12)
    gate_valve(p, (-0.34, y, 1.06), 0.045, wheel=0.115)
    p.tube("iron", [(-0.34, y, 1.16), (-0.34, y, 3.34)], 0.045, 12)
    p.tube("iron", [(0.34, y, 0), (0.34, y, 3.34)], 0.034, 10)
    gate_valve(p, (0.34, y, 1.42), 0.034, rot=(0, 0, 14), wheel=0.085)
    # Header with its three outlets.
    p.tube("iron", [(-0.34, y, 1.72), (0.34, y, 1.72)], 0.038, 10)
    p.tube("painted.red", [(0.0, y, 1.72), (0.0, y, 0.62), (0.0, -0.02, 0.62)], 0.022, 8, bend=0.05, steps=3)
    gate_valve(p, (0.0, y, 1.20), 0.022, rot=(0, 0, -20), wheel=0.062)
    p.tube("iron", [(0.17, y, 1.72), (0.17, y, 1.30), (0.17, -0.02, 1.30)], 0.014, 8, bend=0.04, steps=3)
    for x, z, r in ((-0.34, 1.72, 0.060), (0.34, 1.72, 0.052), (0.0, 1.72, 0.050)):
        p.ball("iron", r, (x, y, z), 12, 0.95)
    p.tube("brass", [(-0.17, y, 1.74), (-0.17, y, 1.83)], 0.008, 6)
    gauge(p, (-0.17, y - 0.02, 1.885), (8, 0, 0), 0.06, -70)
    for x in (-0.34, 0.34):
        for z in (0.34, 2.35, 3.0):
            r = 0.047 if x < 0 else 0.036
            p.turn("iron", [(r, -0.014), (r + 0.004, -0.014), (r + 0.004, 0.014), (r, 0.014)], 12, (x, y, z), (0, 0, 0), 30)
            p.box("iron", (0.024, 0.13 - r, 0.012), (x, y / 2 + r / 2, z), b=0)
            p.box("iron", (0.07, 0.006, 0.05), (x, -0.003, z), b=0)
    p.box("painted.cream", (0.09, 0.002, 0.055), (-0.17, y - 0.052, 1.55), (0, 6, 0), b=0)
    p.tube("steel", [(-0.17, y - 0.045, 1.68), (-0.172, y - 0.05, 1.575)], 0.0012, 3)
    return p.done(0.35)


PROPS = {"pipe-run": pipe_run, "pipe-run-broken": pipe_run_broken, "pipe-valve": pipe_valve}
