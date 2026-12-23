# Doors moved by machines, and everything the player reaches for on a wall.
import bmesh, math, random
from contextlib import contextmanager
from mathutils import Vector, geometry, noise
import forge as f
import parts as P
import bits as B
from parts import Prop, rnd


def quads(p, slot, faces):
    """Flat painted shapes: lists of points, seen from their normal side."""
    bm = bmesh.new()
    for face in faces:
        bm.faces.new([bm.verts.new(q) for q in face])
    ob = f.from_bm(bm, "paint", P.M(slot))
    # Forge guesses the right side of loose faces: give them back their own.
    for g, face in zip(ob.data.polygons, faces):
        if g.normal.dot(geometry.normal(*(Vector(q) for q in face))) < 0:
            g.flip()
    ob.data.update()
    return p.add(P.grain_uv(ob))


def hazard(p, x0, x1, z0, z1, y, pitch=0.11, lean=0.09):
    """Yellow and black band on both faces (±y) of a bar."""
    n = math.ceil((x1 - x0 + lean) / pitch)
    for s in (-1, 1):
        bands = {"painted.yellow": [], "painted.dark": []}
        for i in range(-1, n + 1):
            a = x0 + i * pitch
            poly = [(a, z0), (a + pitch, z0), (a + pitch + lean, z1), (a + lean, z1)]
            clip = [(min(x1, max(x0, x)), z) for x, z in poly]
            if len({q for q in clip}) < 3 or clip[1][0] - clip[0][0] + clip[2][0] - clip[3][0] < 0.004:
                continue
            face = [(x, s * y, z) for x, z in dict.fromkeys(clip)]
            bands[("painted.yellow", "painted.dark")[i % 2]].append(face if s < 0 else face[::-1])
        for slot, faces in bands.items():
            quads(p, slot, faces)


def shutter():
    """Rolling curtain: a folded sheet for each face, both dented together."""
    p = Prop("shutter")
    w, h, bar, rows = 3.0, 2.45, 0.135, 21
    pitch = (h - bar) / rows
    fold = [(bar, 0.0)]
    for k in range(rows):
        z = bar + k * pitch
        fold += [(z + 0.017, 0.0165), (z + pitch * 0.5, 0.0215), (z + pitch - 0.014, 0.0150), (z + pitch, 0.0)]
    # Blows from both sides: x, z, half width, half height, depth toward +y.
    blows = [(0.52, 0.92, 0.62, 0.48, 0.060), (-0.62, 1.48, 0.42, 0.34, -0.038), (-1.12, 0.62, 0.36, 0.30, -0.034), (1.18, 1.72, 0.32, 0.4, 0.026)]

    def push(x, z):
        return sum(d * max(0, 1 - ((x - a) / rx) ** 2 - ((z - b) / rz) ** 2) ** 1.5 for a, b, rx, rz, d in blows)
    ny = len(fold) - 1
    for side in (0, 1):
        def shape(x, y):
            z, out = fold[round((y / h + 0.5) * ny)]
            slip = 0.004 * math.sin(int((z - bar) / pitch + 0.01) * 12.7) if abs(x) > 1.4 else 0
            return (x + slip, push(x, z) - out + (0.005 if side else 0), z)
        ob = P.grid("plastic.zinc", w - 0.02, h, 12, ny, shape, smooth=50)
        if side:
            ob.data.flip_normals()
        # The lowest slats stood in water and rusted through.
        ob.data.materials.append(P.M("metal"))
        for g in ob.data.polygons:
            k = int((g.center.z - bar) / pitch)
            g.material_index = int(k < 2 or k == 3)
        P.wide_uv(P.grain_uv(ob, 2), 0.7)
        streaks = lambda v: 0.75 * max(0, 0.55 * (1 - v.z / 1.1) + 0.5 * noise.noise(Vector((v.x * 2.6, 0, v.z * 0.35 + side * 9))))
        p.add(P.sooty(ob, streaks))
    # Bottom bar: hazard paint, rubber lip, handles, lock.
    p.box("painted.dark", (w - 0.01, 0.062, bar - 0.030), (0, 0, 0.030 + (bar - 0.030) / 2), b=0.006, segments=1, long=0, cell=0.6)
    hazard(p, -w / 2 + 0.012, w / 2 - 0.012, 0.038, bar - 0.008, 0.0325)
    p.box("rubber", (w - 0.02, 0.032, 0.034), (0, 0, 0.017), b=0.006, segments=1, long=0, cell=0.6)
    for s in (-1, 1):
        for x in (-0.72, 0.72):
            p.tube("steel", [(x - 0.075, s * 0.030, 0.088), (x - 0.075, s * 0.062, 0.092), (x + 0.075, s * 0.062, 0.092), (x + 0.075, s * 0.030, 0.088)], 0.0065, 6, bend=0.018, steps=2)
        p.box("steel", (0.15, 0.010, 0.082), (0, s * 0.0335, 0.086), b=0.002, segments=1)
        p.rod("brass", 0.014, 0.012, (0.03, s * 0.036, 0.086), (90 * -s, 0, 0), 10)
        for x in (-w / 2 + 0.05, w / 2 - 0.05):
            p.box("iron", (0.075, 0.008, bar - 0.045), (x, s * 0.0345, 0.032 + (bar - 0.03) / 2), b=0)
    return p.done(0.3)


def shutter_rail():
    """Guide of the curtain, one side: channel open toward +x."""
    p = Prop("shutter-rail")
    section = [(-0.050, -0.055), (0.035, -0.055), (0.035, -0.049), (-0.044, -0.049), (-0.044, 0.049), (0.035, 0.049), (0.035, 0.055), (-0.050, 0.055)]
    ob = p.sweep("painted.grey", [(0, 0, 2.45 * i / 6) for i in range(7)], [(y, x) for x, y in section][::-1], up=(0, 1, 0), smooth=30)
    P.dent(ob, (0.03, -0.055, 0.7), 0.22, (0, 0.014, 0))
    for z in (0.12, 0.85, 1.6, 2.32):
        for s in (-1, 1):
            p.box("iron", (0.055, 0.006, 0.07), (-0.018, s * 0.057, z), b=0.001, segments=1)
            p.screws("steel", [(-0.018, s * 0.060, z)], (0, s, 0), 0.010)
    return p.done(0.3)


def shutter_box():
    """Housing of the roller, seen from below and from both sides."""
    p = Prop("shutter-box")
    c, w = "plastic.zinc", 3.18
    ring = [(-0.13, 0.0), (0.13, 0.0), (0.192, 0.07), (0.192, 0.35), (0.13, 0.42), (-0.13, 0.42), (-0.192, 0.35), (-0.192, 0.07)]
    shell = p.sweep(c, [(-w / 2 + w * i / 8, 0, 0) for i in range(9)], [(z, y) for y, z in ring], up=(0, 0, 1), smooth=25)
    P.wide_uv(shell, 0.6)
    P.dent(shell, (0.55, -0.19, 0.12), 0.42, (0, 0.030, 0.012))
    P.dent(shell, (-0.9, 0.19, 0.24), 0.36, (0, -0.022, 0))
    for x in (-w / 4 - 0.02, 0.0, w / 4 + 0.02):
        loop = [Vector((x, y, z)) for y, z in ring]
        p.sweep("painted.grey", loop, [(-0.022, 0.0), (0.022, 0.0), (0.022, -0.0035), (-0.022, -0.0035)], closed=True, up=(1, 0, 0), smooth=20)
        for s in (-1, 1):
            p.screws("steel", [(x, s * 0.196, z) for z in (0.12, 0.30)], (0, s, 0), 0.007)
    for s in (-1, 1):
        p.plate("painted.dark", [(y * 1.035, 0.21 + (z - 0.21) * 1.0) for y, z in ring], 0.014, (s * (w / 2 + 0.003), 0, 0), (0, 0, 90), b=0.002)
        p.rod("iron", 0.045, 0.012, (s * (w / 2 + 0.008), 0, 0.22), (0, 90 * s, 0), 12)
        p.screws("steel", [(s * (w / 2 + 0.010), a * 0.14, 0.21 + b * 0.14) for a in (-1, 1) for b in (-1, 1)], (s, 0, 0), 0.010)
        # Throat of the curtain: brushes on both lips.
        p.box("rubber", (3.02, 0.010, 0.030), (0, s * 0.052, -0.006), b=0, long=0)
    p.box("painted.dark", (3.02, 0.094, 0.004), (0, 0, 0.0005), b=0, long=0, cell=0.8)
    # Switch box with its conduit, warning plate, status lamps on both faces.
    p.box("painted.dark", (0.16, 0.055, 0.12), (-1.24, -0.215, 0.20), b=0.006)
    p.screws("steel", [(-1.24 + a * 0.062, -0.243, 0.20 + b * 0.042) for a in (-1, 1) for b in (-1, 1)], (0, -1, 0), 0.0055)
    p.tube("iron", [(-1.24, -0.215, 0.25), (-1.24, -0.215, 0.46)], 0.010, 7)
    p.tube("rubber", P.spline([(-1.17, -0.215, 0.17), (-1.02, -0.215, 0.115), (-0.6, -0.206, 0.135), (0.2, -0.206, 0.115), (0.9, -0.206, 0.14), (1.24, -0.210, 0.18)], 3), 0.005, 5)
    for s in (-1, 1):
        x = 1.30 * -s
        p.turn("painted.dark", [(0.050, 0), (0.050, 0.014), (0.040, 0.022), (0.037, 0.022)], 14, (x, s * 0.192, 0.21), (-90 * s, 0, 0), 40)
        p.turn("bulb", [(0.038, 0.012), (0.037, 0.034), (0.028, 0.050), (0.012, 0.058), (0, 0.059)], 12, (x, s * 0.192, 0.21), (-90 * s, 0, 0), 70)
        for a in (0, 90):
            with p.move((x, s * 0.192, 0.21), (0, a, 0)):
                p.tube("steel", [(-0.046, s * 0.014, 0), (-0.042, s * 0.052, 0), (0, s * 0.070, 0), (0.042, s * 0.052, 0), (0.046, s * 0.014, 0)], 0.0026, 4)
        p.plate("painted.red", P.rrect(0.36, 0.085, 0.012, 1), 0.003, (0, s * 0.1955 + s * 0.004, 0.22), b=0)
        p.text("paper", "DANGER", 0.062, (0, s * 0.2015, 0.218), (90, 0, 0 if s < 0 else 180), res=1)
    return p.done(0.35)


def rime(p, x0, x1, z0, z1, y, s, edge, seed, depth=0.012, reach=0.34, cell=0.034):
    """Ice grown on the skin of the door. `edge(x, z)`: distance to the line
    it spreads from. Where it thins out the sheet dives under the skin: its
    outline is a contour of the noise, not the border of a cell."""
    nx, nz = max(3, round((x1 - x0) / cell)), max(3, round((z1 - z0) / cell))
    off = Vector((seed * 3.1, seed * 1.7, seed))
    ob = P.grid("ceramic.ice", x1 - x0, z1 - z0, nx, nz)
    above = {}
    for v in ob.data.vertices:
        x, z = v.co.x + (x0 + x1) / 2, v.co.y + (z0 + z1) / 2
        q = Vector((x, z, 0))
        k = 1 - edge(x, z) / reach + 0.9 * noise.fractal(q * 6 + off, 1.0, 2.0, 3)
        up = depth * min(1.0, k) * (0.75 + 0.6 * abs(noise.noise(q * 30 + off))) if k > 0 else depth * max(-1.0, k)
        above[v.index] = up > 0
        v.co = Vector((x, s * (y + up), z))
    if s > 0:
        ob.data.flip_normals()
    keep = [g.index for g in ob.data.polygons if any(above[i] for i in g.vertices)]
    P.worn(ob, 0.02)
    return p.add(P.keep_faces(ob, keep))


def cold_door():
    """One leaf of the sliding door of the morgue, the same on both faces."""
    p = Prop("cold-door")
    w, t, z0, z1 = 1.46, 0.10, 0.028, 2.50
    zc, hh = (z0 + z1) / 2, z1 - z0
    skin = P.box("plastic.zinc", (w - 0.016, t, hh), ((w + 0.016) / 2, 0, zc), b=0.007, cell=0.24)
    for x, z, r, d in ((0.85, 0.62, 0.34, 0.014), (0.5, 1.45, 0.26, 0.009), (1.15, 1.9, 0.30, 0.011), (0.95, 1.2, 0.2, 0.008)):
        for s in (-1, 1):
            if rnd(0, 1) < 0.75:
                P.dent(skin, (x + rnd(-0.1, 0.1), s * t / 2, z), r, (0, -s * d, 0))
    p.add(P.wide_uv(skin, 0.6))
    # Rubber: soft edge that meets the other leaf, sweeper along the floor.
    p.box("rubber", (0.022, 0.070, hh - 0.01), (0.0105, 0, zc), b=0.008, segments=2)
    p.box("rubber", (w - 0.03, 0.022, 0.034), (w / 2 + 0.01, 0, 0.018), b=0.004, segments=1, long=0)
    band = 0.085
    for s in (-1, 1):
        y = s * (t / 2 + 0.0012)
        strips = [((0.016 + w) / 2, z0 + band / 2, w - 0.024, band), ((0.016 + w) / 2, z1 - band / 2, w - 0.024, band),
                  (0.020 + band / 2, zc, band, hh - 2 * band - 0.002), (w - 0.006 - band / 2, zc, band, hh - 2 * band - 0.002)]
        for x, z, a, b in strips:
            p.box("steel.zinc", (a, 0.004, b), (x, y, z), b=0.0012, segments=1, long=0 if a > b else 2)
        for z in (0.86, 1.70):
            p.box("steel.zinc", (w - 2 * band - 0.034, 0.004, 0.065), ((0.016 + w) / 2, y, z), b=0.0012, segments=1, long=0)
        rivets = [(x, y + s * 0.0018, z) for z in (z0 + band / 2, z1 - band / 2) for x in [0.065 + (w - 0.115) * i / 8 for i in range(9)]]
        rivets += [(x, y + s * 0.0018, z) for x in (0.020 + band / 2, w - 0.006 - band / 2) for z in [z0 + band / 2 + (hh - band) * i / 14 for i in range(1, 14)]]
        rivets += [(x, y + s * 0.0018, z) for z in (0.86, 1.70) for x in [0.20 + (w - 0.36) * i / 5 for i in range(6)]]
        p.screws("steel", rivets, (0, s, 0), 0.0078)
        # Scuffed kick plate.
        kick = P.box("steel", (w - 2 * band - 0.06, 0.004, 0.36), ((0.016 + w) / 2, s * (t / 2 + 0.003), 0.36), b=0.001, segments=1, cell=0.3, long=0)
        P.dent(kick, (0.5, s * 0.05, 0.3), 0.22, (0, -s * 0.003, 0))
        p.add(kick)
        # Lever latch: boss, tapered bar, hook reaching for the other leaf.
        lx, lz = 0.215, 1.16
        p.plate("iron", [(-0.062, -0.17), (0.062, -0.17), (0.062, 0.12), (0.035, 0.17), (-0.035, 0.17), (-0.062, 0.12)], 0.016, (lx, s * (t / 2 + 0.010), lz), b=0.003)
        p.screws("steel", [(lx + a * 0.042, s * (t / 2 + 0.018), lz + b) for a in (-1, 1) for b in (-0.145, 0.10)], (0, s, 0), 0.010)
        p.rod("steel", 0.034, 0.030, (lx, s * (t / 2 + 0.016), lz), (-90 * s, 0, 0), 14, b=0.004)
        yy = s * (t / 2 + 0.036)
        with p.move((lx, yy, lz), (0, 24, 0)):
            p.sweep("iron", [(0, 0, -0.05), (0, 0, 0.02), (0, s * 0.012, 0.16), (0, s * 0.016, 0.31)], P.rrect(0.016, 0.040, 0.005, 1), up=(0, 1, 0), scales=[0.7, 1.15, 0.9, 0.7])
            p.tube("steel", [(0, s * 0.016, 0.30), (0, s * 0.018, 0.47)], 0.014, 9, ends=True)
        p.box("steel", (0.205, 0.014, 0.044), (0.108, s * (t / 2 + 0.012), lz - 0.055), b=0.003, segments=1)
        # Frost: along the floor and up the seal.
        rime(p, 0.03, w - 0.01, z0, z0 + 0.30, t / 2 + 0.0035, s, lambda x, z: z - z0, 2 + s, 0.011, 0.10)
        rime(p, 0.022, 0.26, 1.40, z1, t / 2 + 0.0035, s, lambda x, z: x - 0.02, 5 + s, 0.010, 0.075)
    # Hooks of the rail it hangs from.
    for x in (0.30, 1.16):
        p.box("iron", (0.13, 0.05, 0.012), (x, 0, z1 + 0.004), b=0.002, segments=1)
    return p.done(0.4)


# ------------------------------------------------------------ on the walls
def open_box(p, slot, w, h, d, z, t=0.012, inside=None):
    """Cupboard without its door: back against y = 0, open toward -y."""
    p.box(inside or slot, (w - t, 0.006, h - t), (0, -0.0035, z), b=0, cell=0.18)
    for s in (-1, 1):
        p.box(slot, (t, d, h), (s * (w - t) / 2, -d / 2, z), b=0.0025, segments=1, cell=0.3, long=2)
        p.box(slot, (w - 2 * t, d - 0.002, t), (0, -d / 2, z + s * (h - t) / 2), b=0.002, segments=1, long=0)


@contextmanager
def leaf(p, slot, w, h, hinge, angle, y, z, t=0.014, dents=1):
    """Door of a cupboard, hinged on the left (-1) or on the right (+1), open
    by `angle`. Yields the direction that leads away from the hinge: parts are
    drawn for a closed door whose outside faces -y."""
    d = -hinge
    with p.move((hinge * w / 2, y, z), (0, 0, hinge * angle)):
        skin = P.box(slot, (w, t, h), (d * w / 2, 0, 0), b=0.004, cell=0.15)
        for _ in range(dents):
            P.dent(skin, (d * rnd(0.3, 0.8) * w, 0, rnd(-0.3, 0.3) * h), rnd(0.09, 0.15), (0, rnd(0.004, 0.008), 0))
        p.add(skin)
        for k in (-0.32, 0.32):
            p.rod("steel", 0.0055, 0.055, (0, -t / 2, k * h - 0.027), sides=6, b=0)
        yield d


def dome(p, at, rot, r, slot="painted.dark"):
    """Pilot lamp in its collar, pointing along local z."""
    with p.move(at, rot):
        p.turn(slot, [(r * 1.45, 0), (r * 1.45, r * 0.5), (r * 1.05, r * 0.7)], 12, smooth=30)
        p.turn("bulb", [(r * 1.05, r * 0.4), (r, r * 1.1), (r * 0.7, r * 1.75), (0, r * 2.0)], 10, smooth=80)


def conduit(p, x, y, z0, z1, r=0.0105, clamps=(), into=True):
    """Steel conduit going up a wall, ending in it."""
    path = [(x, y, z0), (x, y, z1)] + ([(x, 0.0, z1)] if into else [])
    p.tube("iron", path, r, 7, bend=0.035 if into else 0, steps=3)
    for z in clamps:
        p.box("steel", (r * 5.2, 0.003, 0.016), (x, y - r + 0.0005, z), b=0)
        p.box("steel", (r * 5.2, 0.004, 0.016), (x, -0.002, z), b=0)


def panel_exit():
    """Emergency control of a door: push button, card reader, status lamp."""
    p = Prop("panel-exit", "wall")
    z, c = 1.27, "painted.grey"
    p.box(c, (0.34, 0.095, 0.48), (0, -0.0475, z), b=0.009, cell=0.25)
    lid = P.box(c, (0.322, 0.014, 0.462), (0, -0.101, z), b=0.005, cell=0.12)
    P.dent(lid, (0.10, -0.108, z - 0.17), 0.12, (0, 0.007, 0))
    p.add(lid)
    for k in (-0.15, 0.15):
        p.rod("steel", 0.0075, 0.07, (-0.165, -0.102, z + k - 0.035), sides=8, b=0)
    p.rod("steel", 0.013, 0.006, (0.138, -0.108, z + 0.02), (90, 0, 0), 10, b=0.001)
    p.box("painted.dark", (0.017, 0.0015, 0.003), (0.138, -0.1148, z + 0.02), (0, 30, 0), b=0)
    # Mushroom button on its yellow plate, with the guard someone tore off.
    bz = z - 0.105
    p.turn("painted.yellow", [(0.062, 0), (0.062, 0.003), (0.030, 0.003)], 20, (0, -0.108, bz), (90, 0, 0), 30)
    p.turn("steel", [(0.030, 0.002), (0.030, 0.012), (0.024, 0.016), (0.018, 0.016)], 16, (0, -0.108, bz), (90, 0, 0), 30)
    p.turn("painted.red", [(0.018, 0.014), (0.018, 0.026), (0.036, 0.029), (0.039, 0.036), (0.036, 0.045), (0.020, 0.051), (0, 0.052)], 18, (0, -0.108, bz), (90, 0, 0), 50)
    for s in (-1, 1):
        p.box("steel", (0.010, 0.040, 0.030), (s * 0.072, -0.128, bz), b=0.002, segments=1)
    p.tube("steel", [(-0.072, -0.147, bz), (-0.066, -0.158, bz + 0.02), (-0.045, -0.166, bz + 0.052), (-0.012, -0.176, bz + 0.074)], 0.0035, 5)
    # Reader: slot at the bottom, its own little lamp, coiled lead.
    rz = z + 0.085
    p.box("plastic.black", (0.105, 0.038, 0.135), (0, -0.126, rz), b=0.007, segments=2)
    p.box("plastic.grey", (0.082, 0.004, 0.052), (0, -0.1455, rz + 0.030), b=0.002, segments=1)
    p.box("plastic.grey", (0.105, 0.022, 0.016), (0, -0.150, rz - 0.045), b=0.003, segments=1)
    p.box("painted.dark", (0.070, 0.024, 0.0035), (0, -0.151, rz - 0.036), b=0)
    for i in range(3):
        p.box("plastic.black", (0.060, 0.0012, 0.003), (0, -0.1478, rz + 0.016 + i * 0.013), b=0)
    p.ball("bulb", 0.0055, (0.036, -0.147, rz - 0.012), 8)
    # Enamel plate.
    p.plate("ceramic.green", P.rrect(0.28, 0.050, 0.006, 1), 0.003, (0, -0.109, z + 0.196), b=0)
    p.text("ceramic.white", "ISSUE DE SECOURS", 0.0265, (0, -0.1112, z + 0.1955), res=1)
    p.screws("steel", [(s * 0.127, -0.1105, z + 0.196) for s in (-1, 1)], (0, -1, 0), 0.004)
    # Status lamp on top, guarded.
    top = z + 0.24
    p.turn("painted.dark", [(0.046, 0), (0.046, 0.010), (0.037, 0.022), (0.030, 0.024)], 16, (0.055, -0.050, top), smooth=30)
    p.turn("bulb", [(0.031, 0.018), (0.031, 0.060), (0.026, 0.076), (0.012, 0.085), (0, 0.087)], 14, (0.055, -0.050, top), smooth=60)
    for k in range(2):
        with p.move((0.055, -0.050, top), (0, 0, 45 + 90 * k)):
            p.tube("steel", [(-0.041, 0, 0.012), (-0.041, 0, 0.075), (-0.020, 0, 0.098), (0.020, 0, 0.098), (0.041, 0, 0.075), (0.041, 0, 0.012)], 0.0024, 4)
    p.tube("steel", [(0.055 + 0.041 * math.cos(a), -0.050 + 0.041 * math.sin(a), top + 0.050) for a in [math.tau * i / 14 for i in range(14)]], 0.0024, 4, closed=True)
    p.turn("steel", [(0.019, 0), (0.019, 0.022), (0.012, 0.026)], 8, (-0.085, -0.040, top), smooth=30)
    conduit(p, -0.085, -0.040, top + 0.01, 2.40, 0.0115, (1.78, 2.24))
    p.tube("rubber", P.spline([(0.13, -0.05, z - 0.235), (0.135, -0.05, z - 0.30), (0.12, -0.03, z - 0.36), (0.125, -0.008, z - 0.43), (0.12, 0.0, z - 0.44)], 3), 0.0065, 6)
    return p.done(0.3)


def key(p, at, turn, tag="paper.card"):
    """Key and its tag, hanging in the xz plane from a hook."""
    with p.move(at, (0, turn, 0)):
        bow = P.disc(0.0115, 8, (0, -0.0125))
        blade = [(-0.0022, -0.023), (-0.0022, -0.052), (0.0075, -0.052), (0.0075, -0.046), (0.0045, -0.046), (0.0045, -0.041), (0.0022, -0.041), (0.0022, -0.023)]
        p.plate("brass" if tag == "painted.red" else "steel", bow, 0.0022, holes=[P.disc(0.0055, 6, (0, -0.0095))], b=0)
        p.plate("brass" if tag == "painted.red" else "steel", blade, 0.0022, b=0)
        with p.move((0.002, -0.0035, -0.006), (0, rnd(-24, 24), 0)):
            p.plate(tag, [(-0.012, -0.050), (0.012, -0.050), (0.012, -0.012), (0.005, -0.004), (-0.005, -0.004), (-0.012, -0.012)], 0.0012, b=0)


def key_cabinet():
    """Key cupboard of the head nurse. The longer hook in the middle of the
    top row (0, -0.052, 1.660) is left free for the badge."""
    p = Prop("key-cabinet", "wall")
    c, w, h, d, z = "ceramic.cream", 0.44, 0.60, 0.075, 1.45
    open_box(p, c, w, h, d, z, inside="ceramic.green")
    for row in range(3):
        rz = z + 0.215 - row * 0.185
        p.box("paper", (0.385, 0.0012, 0.017), (0, -0.0075, rz + 0.024), b=0, long=0)
        for i in range(7):
            x = -0.165 + i * 0.055
            if row == 0 and i == 3:
                p.tube("brass", [(0, -0.006, rz), (0, -0.050, rz - 0.004), (0, -0.058, rz + 0.010)], 0.0028, 5)
                continue
            p.tube("brass", [(x, -0.006, rz), (x, -0.024, rz - 0.003), (x, -0.028, rz + 0.007)], 0.0016, 3)
            if random.random() < (0.36, 0.5, 0.42)[row] and not (row < 2 and 2 <= i <= 4):
                key(p, (x, -0.020, rz + 0.001), rnd(-7, 7), random.choice(("paper.card", "paper.card", "painted.red", "plastic.cream")))
    # Two keys on the floor of the box.
    for x, a in ((-0.08, 70), (0.10, -40)):
        with p.move((x, -0.045, z - h / 2 + 0.0145), (90, 0, a)):
            key(p, (0, 0, 0), 0)
    with leaf(p, c, w - 0.004, h - 0.004, 1, 142, -d - 0.008, z) as s:
        p.plate("ceramic.green", P.rrect(0.20, 0.052, 0.008, 1), 0.003, (s * w / 2, -0.0085, 0.19), b=0)
        p.text("paper", "CLÉS", 0.040, (s * w / 2, -0.0108, 0.187), res=1)
        p.rod("steel", 0.011, 0.010, (s * (w - 0.035), -0.006, 0), (90, 0, 0), 10)
        # Register pinned inside the door.
        page = B.sheet_of_paper
        with p.move((s * w * 0.5, 0.0078, 0.02), (-90, 0, 0)):
            page(p, (0, 0, 0), 3, (0.21, 0.297), 0.012, 4)
        for i in range(7):
            p.box("painted.dark", (rnd(0.09, 0.15), 0.0006, 0.0022), (s * w * 0.5 + rnd(-0.01, 0.01), 0.0128, 0.115 - i * 0.028), (0, 3, 0), b=0)
    dome(p, (0, -d / 2, z + h / 2), (0, 0, 0), 0.016)
    conduit(p, 0.10, -0.014, z + h / 2 - 0.005, 2.12, 0.008, (1.98,))
    return p.done(0.25)


def badge():
    """Staff card on its lanyard; the origin is where the hook goes."""
    p = Prop("badge")
    # One ribbon over the hook: across it at the top, flat to the eye below.
    side = [((-0.002, -0.0008, -0.232), (0, -1, 0)), ((-0.012, -0.002, -0.17), (0, -1, 0)), ((-0.017, 0, -0.10), (-0.35, -0.94, 0)), ((-0.013, 0, -0.045), (-0.8, -0.6, 0)), ((-0.0055, 0, -0.010), (-0.97, 0, 0.25)), ((-0.0034, 0, -0.0026), (-0.75, 0, 0.66))]
    loop = side + [((0, 0, 0), (0, 0, 1))] + [((-x, y, z), (-u, v, w)) for (x, y, z), (u, v, w) in side[::-1]]
    path, ups = P.spline([q for q, _ in loop], 3), [u.normalized() for u in P.spline([u for _, u in loop], 3)]
    p.add(P.ribbon("linen.blue", path, ups, 0.011, 0.0006))
    p.box("steel", (0.016, 0.006, 0.020), (0, 0, -0.238), b=0.0015, segments=1)
    p.tube("steel", [(0.0, 0, -0.246), (0.006, 0, -0.256), (0.0, 0, -0.266), (-0.006, 0, -0.256)], 0.0013, 4, closed=True)
    with p.move((0, 0, -0.262), (0, 5, 9)):
        w, h = 0.060, 0.092
        p.plate("plastic.cream", P.rrect(w, h, 0.005, 2, (0, -h / 2)), 0.0022, holes=[P.rrect(0.014, 0.004, 0.0015, 1, (0, -0.006))], b=0)
        for s in (-1, 1):
            y = s * 0.0014
            p.box("painted.red", (w - 0.001, 0.0006, 0.014), (0, y, -0.021), b=0)
        p.box("plastic.grey", (0.024, 0.0006, 0.030), (-0.014, -0.0014, -0.048), b=0)
        # Portrait: shoulders and a head are enough at this size.
        p.plate("paper", P.disc(0.0062, 9, (-0.014, -0.0440)), 0.0006, (0, -0.0018, 0), b=0)
        p.plate("painted.white", [(-0.0245, -0.0625), (-0.0035, -0.0625), (-0.0065, -0.0535), (-0.014, -0.0505), (-0.0215, -0.0535)], 0.0006, (0, -0.0018, 0), b=0)
        p.text("paper", "PAVILLON 13", 0.0068, (0, -0.0020, -0.0212), res=0)
        for i, length in enumerate((0.022, 0.017, 0.020)):
            p.box("painted.dark", (length, 0.0005, 0.0018), (0.004 + length / 2, -0.0014, -0.037 - i * 0.0075), b=0)
        for i in range(9):
            p.box("painted.dark", ((0.0011, 0.0022, 0.0016)[i % 3], 0.0005, 0.011), (-0.024 + i * 0.0060, -0.0014, -0.078), b=0)
    return p.done(0.12, ground=False)


def cross(p, at, size, rot=(0, 0, 0), slot="painted.red"):
    a, b = size / 2, size / 6
    p.plate(slot, [(-b, -a), (b, -a), (b, -b), (a, -b), (a, b), (b, b), (b, a), (-b, a), (-b, b), (-a, b), (-a, -b), (-b, -b)], 0.0024, at, rot, b=0)


def bandage(p, at, r=0.03, h=0.06, rot=(0, 0, 0), slot="linen"):
    """Rolled bandage: the spiral shows as rings at the end."""
    with p.move(at, rot):
        p.turn(slot, [(0, 0), (r * 0.9, 0), (r, h * 0.06), (r * 1.01, h * 0.5), (r, h * 0.94), (r * 0.9, h), (r * 0.72, h * 0.97), (r * 0.62, h), (r * 0.40, h * 0.965), (r * 0.30, h), (0, h * 0.95)], 11, smooth=50)


def aid_box():
    """First-aid cupboard, half emptied in a hurry."""
    p = Prop("aid-box", "wall")
    c, w, h, d, z = "ceramic.white", 0.44, 0.52, 0.145, 1.42
    open_box(p, c, w, h, d, z)
    shelves = (z - h / 2 + 0.012, z - 0.075, z + 0.105)
    for q in shelves[1:]:
        p.box(c, (w - 0.026, d - 0.020, 0.008), (0, -d / 2 + 0.006, q - 0.004), b=0.0015, segments=1, long=0)
    lo, mid, hi = shelves
    # Top: vials. Middle: dressings. Bottom: tin, scissors, a fallen bottle.
    for i in range(5):
        r, hh = rnd(0.014, 0.021), rnd(0.055, 0.105)
        B.bottle(p, (-0.175 + i * 0.047, rnd(-0.095, -0.05), hi), r, hh, ("glass.amber", "glass")[i % 2], sides=8, cork=("rubber", None)[i == 2])
    B.bottle(p, (0.10, -0.085, hi + 0.016), 0.016, 0.075, rot=(90, 0, 58), sides=8)
    for i, (x, y, r, hh) in enumerate(((-0.165, -0.060, 0.032, 0.068), (-0.098, -0.075, 0.029, 0.060), (-0.128, -0.068, 0.028, 0.055))):
        bandage(p, (x, y, mid if i < 2 else mid + 0.064), r, hh)
    bandage(p, (0.015, -0.050, mid + 0.027), 0.027, 0.075, (90, 0, 64))
    # Its end trails over the shelf.
    p.strap("linen", P.spline([(0.045, -0.055, mid + 0.050), (0.050, -0.085, mid + 0.030), (0.046, -0.112, mid + 0.006), (0.044, -0.137, mid - 0.002), (0.043, -0.152, mid - 0.05), (0.052, -0.150, mid - 0.13), (0.045, -0.160, mid - 0.20)], 3), 0.052, 0.0016, up=(1, 0, 0))
    for i in range(3):
        p.box("paper", (0.098, 0.075, 0.026), (0.135 + rnd(-0.006, 0.006), -0.068, mid + 0.0135 + i * 0.027), (0, 0, rnd(-8, 8)), b=0.001, segments=1)
    cross(p, (0.135, -0.1085, mid + 0.041), 0.020)
    # Ampoules in their card tray, two broken off.
    with p.move((-0.115, -0.080, lo), (0, 0, 7)):
        p.box("paper.card", (0.13, 0.060, 0.016), (0, 0, 0.008), b=0)
        for i in range(8):
            r = 0.0052
            shape = [(0, 0), (r, 0.001), (r, 0.030), (r * 0.45, 0.035)] + ([(r * 0.7, 0.041), (r * 0.35, 0.052), (0, 0.053)] if i not in (2, 5) else [(0, 0.035)])
            p.turn("glass.amber", shape, 6, (-0.056 + i * 0.016, 0.0, 0.010), smooth=60)
    p.box(c, (0.13, 0.085, 0.052), (0.080, -0.068, lo + 0.026), (0, 0, -11), b=0.006, segments=2)
    cross(p, (0.080, -0.068, lo + 0.0532), 0.036, (90, 0, -11))
    B.forceps(p, (0.012, -0.108, lo + 0.002), (0, 0, 78), 0.13, 12)
    B.syringe(p, (0.165, -0.11, lo), (0, 0, 80), 0.8)
    with leaf(p, c, w - 0.004, h - 0.004, -1, 126, -d - 0.008, z, dents=2) as s:
        cross(p, (s * w / 2, -0.0082, 0.03), 0.21)
        p.box("steel", (0.018, 0.016, 0.060), (s * (w - 0.032), -0.014, 0.0), b=0.003, segments=1)
        # Pocket with leaflets on the inside.
        p.box("steel", (0.24, 0.002, 0.10), (s * w / 2, 0.026, -0.14), b=0)
        for k in (-1, 1):
            p.box("steel", (0.002, 0.020, 0.10), (s * w / 2 + k * 0.119, 0.017, -0.14), b=0)
        for i in range(3):
            p.box("paper", (0.13, 0.0012, 0.17), (s * w / 2 + (i - 1) * 0.035, 0.011 + i * 0.005, -0.10), (0, rnd(-7, 7), 0), b=0)
    # The cross stays readable whatever the angle of the door.
    p.plate(c, P.rrect(0.17, 0.17, 0.018, 2), 0.005, (0, -0.0028, z + h / 2 + 0.125), b=0.001)
    cross(p, (0, -0.0062, z + h / 2 + 0.125), 0.115)
    p.screws("steel", [(s * 0.069, -0.0052, z + h / 2 + 0.125 + k * 0.069) for s in (-1, 1) for k in (-1, 1)], (0, -1, 0), 0.0042)
    return p.done(0.25)


def shell(p, at, rot=(0, 0, 0), slot="painted.red"):
    """Twelve-gauge shell standing on its brass."""
    with p.move(at, rot):
        p.turn("brass", [(0, 0), (0.0111, 0), (0.0111, 0.0018), (0.0102, 0.0022), (0.0102, 0.016)], 8, smooth=40)
        p.turn(slot, [(0.0100, 0.0155), (0.0100, 0.057), (0.0086, 0.0585), (0.0070, 0.0560), (0, 0.0565)], 8, smooth=40)


def ammo_box():
    """Security locker forced open: shells above, cartridges below."""
    p = Prop("ammo-box", "wall")
    c, w, h, d, z = "plastic.grey", 0.62, 0.74, 0.235, 1.30
    open_box(p, c, w, h, d, z, t=0.014)
    lo, hi = z - h / 2 + 0.014, z + 0.015
    p.box(c, (w - 0.030, d - 0.030, 0.010), (0, -d / 2 + 0.008, hi - 0.005), b=0.002, segments=1, long=0)
    p.box(c, (w - 0.030, 0.006, 0.030), (0, -d + 0.028, hi + 0.004), b=0, long=0)

    def carton(at, turn, slot, size=(0.105, 0.105, 0.066), label="paper", words=None):
        with p.move(at, (0, 0, turn)):
            a, b, k = size
            p.box(slot, size, (0, 0, k / 2), b=0.0012, segments=1)
            p.box(label, (a * 0.72, 0.0008, k * 0.62), (0, -b / 2 - 0.0002, k * 0.5), b=0)
            if words:
                p.text("painted.dark", words, k * 0.36, (0, -b / 2 - 0.0012, k * 0.49), res=0)
    # Upper shelf: shells, one carton open on its brass.
    carton((-0.225, -0.115, hi), 4, "painted.red", words="CAL.12")
    carton((-0.222, -0.112, hi + 0.066), -5, "painted.red", words="CAL.12")
    carton((-0.105, -0.108, hi), -3, "painted.red", words="CAL.12")
    with p.move((0.035, -0.120, hi), (0, 0, 9)):
        for s in (-1, 1):
            p.box("painted.red", (0.0016, 0.107, 0.052), (s * 0.0535, 0, 0.026), b=0)
            p.box("painted.red", (0.107, 0.0016, 0.052), (0, s * 0.0535, 0.026), b=0)
        p.plate("painted.red", [(-0.053, 0), (0.053, 0), (0.049, 0.055), (-0.049, 0.055)], 0.0016, (0, 0.058, 0.050), (-38, 0, 0), b=0)
        for i in range(4):
            for j in range(4):
                if (i, j) not in ((3, 0), (3, 1), (2, 0)):
                    p.turn("brass", [(0, 0.0004), (0.0035, 0.0), (0.0040, 0.0006), (0.0108, 0.0006), (0.0108, -0.010)], 8, (-0.037 + i * 0.0245, -0.037 + j * 0.0245, 0.046), smooth=30)
        p.box("painted.dark", (0.104, 0.104, 0.002), (0, 0, 0.030), b=0)
    for x, y in ((0.150, -0.090), (0.176, -0.105), (0.158, -0.120)):
        shell(p, (x, y, hi))
    shell(p, (0.205, -0.155, hi + 0.0112), (90, 0, 28))
    shell(p, (0.245, -0.120, hi + 0.0112), (90, 0, -64))
    # Lower half: pistol cartons, magazines, a bandolier box.
    small = (0.128, 0.066, 0.040)
    for i, (x, y, k, a) in enumerate(((-0.215, -0.115, 0, 3), (-0.212, -0.118, 1, -4), (-0.216, -0.112, 2, 2), (-0.214, -0.114, 3, 6), (-0.075, -0.120, 0, -6), (-0.078, -0.116, 1, 3))):
        carton((x, y, lo + 0.0405 * k), a, "paper.card", small, words="9 mm" if k == 1 or i == 3 else None)
    p.box("painted.green", (0.20, 0.10, 0.165), (0.165, -0.115, lo + 0.083), (0, 0, -7), b=0.005, segments=1)
    p.tube("painted.green", [(0.105, -0.125, lo + 0.166), (0.105, -0.125, lo + 0.186), (0.225, -0.110, lo + 0.186), (0.225, -0.110, lo + 0.166)], 0.004, 5, bend=0.012, steps=2)
    p.box("paper", (0.13, 0.0008, 0.05), (0.159, -0.1662, lo + 0.09), (0, 0, -7), b=0)
    for x, a, k in ((0.02, 8, 0), (0.035, -14, 1)):
        with p.move((x, -0.195, lo + 0.0105 + 0.021 * k), (0, 90, a + 84)):
            p.box("painted.dark", (0.020, 0.030, 0.118), (0, 0, 0), b=0.003, segments=1)
            p.box("painted.dark", (0.024, 0.036, 0.008), (0, 0, -0.062), b=0.001, segments=1)
    with leaf(p, c, w - 0.004, h - 0.004, 1, 138, -d - 0.009, z, t=0.018, dents=2) as s:
        p.text("paper", "MUNITIONS", 0.062, (s * w / 2, -0.0108, 0.16), res=1)
        p.box("steel", (0.10, 0.006, 0.034), (s * (w - 0.040), -0.0125, 0), b=0.0015, segments=1)
        for k in (-0.25, 0.25):
            p.box(c, (w - 0.10, 0.012, 0.030), (s * w / 2, 0.014, k), b=0.002, segments=1, long=0)
    # Staple with the padlock still through it, shackle cut.
    x = -w / 2 + 0.016
    p.tube("steel", [(x, -d, z + 0.016), (x, -d - 0.030, z + 0.016), (x, -d - 0.030, z - 0.016), (x, -d, z - 0.016)], 0.0042, 5, bend=0.012, steps=2)
    with p.move((x, -d - 0.022, z - 0.018), (0, 0, 24)):
        p.tube("steel", [(-0.013, 0, -0.020), (-0.013, 0, 0.006), (0, 0, 0.020), (0.013, 0, 0.006), (0.013, 0, -0.002)], 0.0036, 6)
        p.box("brass", (0.044, 0.018, 0.040), (0, 0, -0.038), b=0.003)
    return p.done(0.3)


def alarm_light():
    """Rotating beacon on its bracket; the origin is the fixing point."""
    p = Prop("alarm-light", "wall")
    p.plate("painted.dark", P.rrect(0.10, 0.17, 0.012, 2), 0.007, (0, -0.0035, 0), b=0.0015)
    p.screws("steel", [(s * 0.034, -0.007, k * 0.068) for s in (-1, 1) for k in (-1, 1)], (0, -1, 0), 0.007)
    p.box("painted.dark", (0.096, 0.17, 0.007), (0, -0.088, -0.040), b=0.0015, segments=1)
    for s in (-1, 1):
        p.plate("painted.dark", [(0, 0), (0.10, 0), (0, -0.055)], 0.005, (s * 0.036, -0.005, -0.043), (0, 0, -90), b=0)
    at = (0, -0.112, -0.036)
    p.turn("iron", [(0, 0), (0.070, 0), (0.070, 0.030), (0.062, 0.042), (0.055, 0.044)], 18, at, smooth=35)
    ribs = [(0.0555, 0.040)]
    for k in range(6):
        ribs += [(0.0575, 0.046 + k * 0.0145), (0.0545, 0.0565 + k * 0.0145)]
    p.turn("bulb", ribs + [(0.050, 0.138), (0.034, 0.151), (0.012, 0.157), (0, 0.158)], 16, at, smooth=50)
    for i in range(4):
        a = math.tau * (i + 0.5) / 4
        c, s = math.cos(a), math.sin(a)
        p.tube("steel", P.spline([(c * r, at[1] + s * r, at[2] + z) for r, z in ((0.071, 0.02), (0.071, 0.10), (0.064, 0.143), (0.038, 0.168), (0, 0.176))], 2), 0.0026, 4)
    p.tube("steel", [(0.071 * math.cos(a), at[1] + 0.071 * math.sin(a), at[2] + 0.088) for a in [math.tau * i / 16 for i in range(16)]], 0.0026, 4, closed=True)
    p.tube("rubber", P.spline([(0.052, -0.100, -0.020), (0.070, -0.070, -0.022), (0.066, -0.030, -0.006), (0.052, 0.0, 0.006)], 3), 0.0055, 6)
    return p.done(0.2, ground=False)


def overhead_sign():
    """Direction board on two rods. The faces stay flat and bare at y = ±0.030:
    the game prints the lettering just in front of them."""
    p = Prop("overhead-sign", "ceiling")
    w, h, z = 2.4, 0.42, -0.76
    c = "ceramic.cream"
    p.box(c, (w - 0.02, 0.060, h - 0.02), (0, 0, z), b=0, long=0, cell=0.45)
    path = [(-w / 2 + 0.010, 0, z - h / 2 + 0.010), (w / 2 - 0.010, 0, z - h / 2 + 0.010), (w / 2 - 0.010, 0, z + h / 2 - 0.010), (-w / 2 + 0.010, 0, z + h / 2 - 0.010)]
    p.sweep("painted.dark", path, [(-0.0303, -0.010), (-0.0312, -0.006), (-0.0312, 0.006), (-0.025, 0.010), (0.025, 0.010), (0.0312, 0.006), (0.0312, -0.006), (0.0303, -0.010)], closed=True, up=(0, 1, 0), smooth=40)
    for x in (-0.90, 0.90):
        p.tube("steel", [(x, 0, 0), (x + 0.003, 0, -0.30), (x, 0, -0.545)], 0.0065, 7)
        p.turn("iron", [(0, 0), (0.048, 0), (0.048, -0.006), (0.020, -0.018), (0.009, -0.026)], 14, (x, 0, 0), smooth=40)
        p.turn("steel", [(0.010, -0.034), (0.013, -0.024), (0.013, 0.024), (0.010, 0.034)], 6, (x, 0, -0.42), smooth=20)
        p.box("iron", (0.09, 0.058, 0.012), (x, 0, -0.547), b=0.002, segments=1)
        p.rod("steel", 0.011, 0.010, (x, 0, -0.541), sides=6, b=0)
    return p.done(0.3)


PROPS = {"shutter": shutter, "shutter-box": shutter_box, "shutter-rail": shutter_rail, "cold-door": cold_door, "panel-exit": panel_exit, "key-cabinet": key_cabinet,
         "badge": badge, "aid-box": aid_box, "ammo-box": ammo_box, "alarm-light": alarm_light, "overhead-sign": overhead_sign}
