# Sleeve of a soaked field jacket. A tube of cloth is dropped on the forearm,
# pushed together and twisted by Blender's cloth solver: that gives the folds.
# Hems, seams, button tab and stitches are then drawn on the unrolled sheet.
import math
import bpy
import numpy as np
from .anatomy import BIND, FOREARM, Hand
from .fields import F, bell, fbm, mix, noise, smax, smin, step, to_mesh, unit
from .glove import crumple, edge, ridges

AROUND, ALONG = 72, 108      # cells of the simulated sheet
CUFF_X, END_X = -66.0, -318.0  # where the sleeve starts and stops, in mm
LENGTH = 300.0               # length of the sheet: longer than the arm it covers
BAND = 27.0                  # depth of the cuff
SOLVER = 0.01                # solver units per millimetre: cloth likes metres


def girth(v):
    """Circumference of the sheet, v mm from its hem."""
    return np.interp(v, (0, BAND, BAND + 18, 200, LENGTH), (228, 232, 290, 376, 392)).astype(F)


def settle(v):
    """Where the pushed-up sheet ends on the arm: x for each v. The cloth
    piles up behind the cuff band and in the crook of the elbow."""
    grid = np.linspace(0, LENGTH, 400)
    pace = np.interp(grid, (0, BAND - 2, BAND + 8, BAND + 34, 100, 140, 200, 235, LENGTH),
                     (1, 1, 0.50, 0.54, 0.80, 0.94, 0.93, 0.82, 0.78))
    run = np.concatenate([[0], np.cumsum((pace[1:] + pace[:-1]) / 2 * np.diff(grid))])
    run *= (CUFF_X - END_X) / run[-1]
    return (CUFF_X - np.interp(v, grid, run)).astype(F)


def axis(x):
    """Centre line of the forearm (the elbow sits lower than the wrist)."""
    return np.stack([x, FOREARM[0] * x, 4.4 + FOREARM[1] * x], -1).astype(F)


class Forearm:
    """What the cloth falls on: forearm, elbow and a bit of the upper arm."""

    def __init__(self):
        self.hand = Hand(BIND, 0.0)

    def rings(self, count=40, sides=48):
        x = np.linspace(-20, -345, count).astype(F)
        a = np.arange(sides) * 2 * math.pi / sides
        t = np.clip(-x / 150, 0, 1)
        wide = 27.0 + 13.0 * t + 5 * step(120, 230, -x)
        deep = 18.6 + 14.0 * t + 8 * step(120, 230, -x)
        c = axis(x)
        pts = np.stack([np.broadcast_to(c[:, :1], (count, sides)),
                        c[:, 1:2] + wide[:, None] * np.cos(a), c[:, 2:3] + deep[:, None] * np.sin(a)], -1)
        return pts.reshape(-1, 3).astype(F), tube(count, sides)


def tube(rows, sides):
    """Quads of a tube made of rows of points, normals outward when the rows
    run toward -x and the points turn from +y to +z."""
    i = np.arange(rows - 1)[:, None] * sides
    k = np.arange(sides)[None]
    k2 = (k + 1) % sides
    q = np.stack([i + k, i + sides + k, i + sides + k2, i + k2], -1)
    return q.reshape(-1, 4).astype(np.int32)


def sheet():
    """Rest shape: (points, quads, arc, v). arc in mm from the ulnar seam."""
    v = np.linspace(0, LENGTH, ALONG + 1).astype(F)
    a = np.arange(AROUND) * 2 * math.pi / AROUND - math.pi
    r = girth(v) / (2 * math.pi)
    # Laid out at full length, sticking out past its final end.
    x = CUFF_X - v
    c = axis(x)
    y = c[:, 1:2] + r[:, None] * np.cos(a)
    z = c[:, 2:3] + r[:, None] * np.sin(a)
    pts = np.stack([np.broadcast_to(x[:, None], y.shape), y, z], -1).reshape(-1, 3).astype(F)
    arc = (a[None] / (2 * math.pi) * girth(v)[:, None]).astype(F)
    return pts, tube(ALONG + 1, AROUND), arc.reshape(-1), np.repeat(v, AROUND)


def drape(frames=56, seed=4):
    """Run the solver and return the draped points, same order as sheet()."""
    scene = bpy.context.scene
    pts, quads, arc, v = sheet()
    # Start already pushed together and twisted; the solver finds the folds.
    x = settle(v)
    was, now = axis(pts[:, 0]), axis(x)
    y, z = pts[:, 1] - was[:, 1], pts[:, 2] - was[:, 2]
    turn = math.radians(38) * step(30, LENGTH, v)
    oval = 0.09 * step(90, 30, v)
    y, z = (y * np.cos(turn) - z * np.sin(turn)) * (1 + oval), (y * np.sin(turn) + z * np.cos(turn)) * (1 - oval)
    sag = 4.0 * step(80, 0, v)
    loose = step(BAND, BAND + 18, v) * step(LENGTH, LENGTH - 30, v)
    # Slack that is only squeezed would crinkle at the size of a cell: give it
    # broad folds to flow into, slanted by the twist and broken up around.
    ring = np.stack([v, 40 * np.cos(arc / girth(v) * 2 * math.pi), 40 * np.sin(arc / girth(v) * 2 * math.pi)], 1)
    rows = np.linspace(0, LENGTH, ALONG + 1)
    pace = -np.gradient(settle(rows), LENGTH / ALONG)
    slack = np.repeat(np.sqrt(np.clip(1 / np.square(pace) - 1, 0, None)), AROUND)
    theta = arc / girth(v) * 2 * math.pi
    # Folds are tighter behind the cuff.
    size = np.interp(rows, (BAND, 95), (21.0, 32.0))
    wave = np.repeat(size, AROUND)
    phase = (np.repeat(-2 * math.pi * np.cumsum(pace / size) * LENGTH / ALONG, AROUND) + 2.3 * np.sin(theta + 0.6) + 1.1 * np.sin(2 * theta + 2.1)
             + 3.0 * noise(ring, 52.0, seed))
    deep = slack * wave / math.pi / 1.3 * np.clip(0.8 + 0.9 * noise(ring, 34.0, seed + 3), 0.1, 1.5) * loose
    puff = 1 + deep * (0.35 + np.cos(phase)) / (girth(v) / (2 * math.pi))
    start = np.stack([x + 0.25 * deep * np.sin(phase), now[:, 1] + y * puff - sag, now[:, 2] + z * puff], 1)
    ob = to_mesh("cloth", start, quads, SOLVER)
    body_pts, body_quads = Forearm().rings()
    body = to_mesh("body", body_pts, body_quads, SOLVER)
    hit = body.modifiers.new("hit", "COLLISION").id_data.collision
    hit.thickness_outer = 1.2 * SOLVER
    hit.thickness_inner = 6 * SOLVER
    hit.cloth_friction = 8
    hit.damping = 0.6

    held = np.maximum(step(LENGTH - 9, LENGTH, v), 0.8 * step(12, 4, np.abs(v - 0.55 * BAND)))
    group = ob.vertex_groups.new(name="pin")
    for w in np.unique(np.round(held, 2)):
        if w > 0:
            group.add(np.nonzero(np.round(held, 2) == w)[0].tolist(), float(w), "REPLACE")
    ob.shape_key_add(name="start")
    rest = ob.shape_key_add(name="rest")
    rest.data.foreach_set("co", (pts * SOLVER).ravel())
    rest.value = 0.0

    mod = ob.modifiers.new("cloth", "CLOTH")
    s = mod.settings
    s.rest_shape_key = rest
    s.quality = 6
    s.mass = 0.4
    s.tension_stiffness = s.compression_stiffness = 24
    s.shear_stiffness = 12
    s.bending_stiffness = 22.0
    s.tension_damping = s.compression_damping = 10
    s.bending_damping = 2.0
    s.air_damping = 2.0
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 1.5
    m = mod.collision_settings
    m.collision_quality = 2
    m.distance_min = 1.2 * SOLVER
    m.use_self_collision = True
    m.self_distance_min = 1.4 * SOLVER
    m.self_friction = 6
    mod.point_cache.frame_start = 1
    mod.point_cache.frame_end = frames
    scene.frame_start, scene.frame_end = 1, frames
    # The arm is held level, thumb up: down is the little finger side.
    scene.gravity = (0.0, -8.0, 3.0)
    for frame in range(1, frames + 1):
        scene.frame_set(frame)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    out = np.empty(len(me.vertices) * 3, F)
    me.vertices.foreach_get("co", out)
    out = out.reshape(-1, 3) / SOLVER
    for o in (ob, body):
        bpy.data.objects.remove(o)
    return out, quads, arc, v


# ------------------------------------------------------------ fine surface


def basis(t, count, loop):
    """Uniform cubic B-spline weights: rows of len(t), columns of count."""
    i = np.floor(t).astype(int)
    f = (t - i).astype(F)
    w = np.stack([(1 - f) ** 3, 3 * f ** 3 - 6 * f ** 2 + 4, -3 * f ** 3 + 3 * f ** 2 + 3 * f + 1, f ** 3], 1) / 6
    m = np.zeros((len(t), count), F)
    rows = np.arange(len(t))
    for k in range(4):
        j = i + k - 1
        j = j % count if loop else np.clip(j, 0, count - 1)
        np.add.at(m, (rows, j), w[:, k])
    return m


class Sleeve:
    """The draped sheet as a smooth surface over (angle, v)."""

    def __init__(self, points):
        self.grid = points.reshape(ALONG + 1, AROUND, 3)

    def at(self, turns, v):
        """Points on a lattice: turns in [0, 1) from the ulnar side, v in mm."""
        a = basis(np.asarray(turns, F) * AROUND, AROUND, True)
        b = basis(np.clip(np.asarray(v, F), 0, LENGTH) / LENGTH * ALONG, ALONG + 1, False)
        return np.einsum("vi,ijc,uj->vuc", b, self.grid, a, optimize=True).astype(F)

    def lattice(self, sides, rows):
        """(points, quads, angle, v) of a regular mesh of the surface."""
        turns = np.arange(sides) / sides
        v = np.asarray(rows, F)
        pts = self.at(turns, v).reshape(-1, 3)
        angle = np.tile((turns * 2 * math.pi - math.pi).astype(F), len(v))
        return pts, tube(len(v), sides), angle, np.repeat(v, sides)


BUTTON = (-24.0, 14.6)       # arc and v of the button on the cuff tab
TAB = (-66.0, -13.0, 9.6)    # arc from, arc to, half width


def across(angle, v, at=0.0):
    """Distance along the hem from the direction at (radians)."""
    d = (angle - at + math.pi) % (2 * math.pi) - math.pi
    return (d * girth(v) / (2 * math.pi)).astype(F)


def unroll(angle, v):
    """The sheet as a cylinder: noise on it follows the cloth, not the folds,
    and closes at the back seam."""
    r = girth(v) / (2 * math.pi)
    return np.stack([v, r * np.cos(angle), r * np.sin(angle)], 1).astype(F)


def sleeve_relief(p, angle, v):
    """Height over the draped cloth, masks and stitch rows."""
    arc = across(angle, v)
    dorsal = across(angle, v, -math.pi / 2)
    q = np.stack([arc, v, 0 * v], 1)
    # Pieces, as distances inside their edge.
    band = BAND - v
    a0, a1, half = TAB
    t = dorsal - (a0 + a1) / 2
    long = (a1 - a0) / 2
    # A tab with a blunt point at its free end.
    off = np.abs(v - BUTTON[1])
    tab = np.minimum(half - off, long - np.abs(t) - 0.45 * np.maximum(off - 4, 0) * (t > 0))
    seam = np.abs(across(angle, v, math.radians(-168)))
    patch = np.minimum(np.minimum(v - 168.0, 292.0 - v), 58 - np.abs(across(angle, v, math.radians(-125))))
    patch = np.minimum(patch, 74 - np.hypot(np.maximum(np.abs(v - 230) - 40, 0) * 1.4, across(angle, v, math.radians(-125))))

    h = 0.16 * fbm(p, 14, 2, seed=301)
    loose = step(-1, 8, -band)
    h = h + loose * 0.42 * crumple(q, (0.25, 1, 0), 7.0, 30.0, 303)
    h = h + loose * 0.22 * crumple(q, (0.6, 0.8, 0), 3.4, 13.0, 305)
    h = h + (1 - loose) * 0.22 * crumple(q, (1, 0.3, 0), 6.0, 13.0, 307)
    # Hems: rolled edge, double cloth of the band, puckers pulled by the thread.
    h = h + 0.95 * edge(band, 1.1) - 0.3 * bell(band + 0.8, 0.8)
    h = h + 0.45 * edge(6.6 - v, 0.9) * (1 + 0.3 * noise(q, 7, 309))
    pucker = ridges(arc + 0.25 * v, 5.2, q, 311)
    h = h + 0.55 * pucker * (step(0, 3, v) * step(13, 7, v) + bell(v - BAND - 1, 2.6) * 1.3)
    # Pleats where the wide sleeve is gathered into the band.
    pleat = ridges(arc + 0.12 * v, 11.5, q, 321)
    h = h + 1.15 * pleat * step(BAND, BAND + 3, v) * step(BAND + 30, BAND + 5, v)
    # Felled seam under the arm.
    h = h + 0.75 * edge(4.2 - seam, 0.9) - 0.22 * bell(seam - 4.9, 0.6)
    h = h + 0.3 * bell(seam, 5.0) * ridges(v, 6.1, q, 313) * loose
    h = h + 0.85 * edge(patch, 0.9) - 0.25 * bell(patch + 0.7, 0.7)
    h = h + step(1, 5, patch) * 0.3 * crumple(q, (0.5, 0.9, 0), 6.0, 15.0, 315)
    # Tab, buttonhole and button.
    h = mix(h, 0.45 * h + 0.5, step(0, 2, tab)) + 1.25 * edge(tab, 1.0) - 0.4 * bell(tab + 0.8, 0.9)
    r = np.hypot(dorsal - BUTTON[0], v - BUTTON[1])
    dish = 2.2 * edge(6.5 - r, 1.2) - 0.7 * step(4.9, 3.9, r)
    holes = np.hypot(np.abs(dorsal - BUTTON[0]) - 1.25, np.abs(v - BUTTON[1]) - 1.25)
    dish = dish - 1.3 * step(0.9, 0.5, holes)
    h = h - 0.5 * bell(r - 7.3, 0.9)
    h = np.where(r < 6.7, h * 0 + 1.6 + dish, h)
    # Worn hem: the weave opens and threads stand up.
    fray = step(2.4, 0.0, v + 1.6 * noise(q * np.array([1, 0.2, 1], F), 2.2, 317))
    h = h + 0.28 * fray * noise(q * np.array([1, 0.12, 1], F), 0.55, 319)

    clear = step(0.4, -0.6, tab)
    rows = [
        (v, 2.6, clear), (v, 5.4, clear), (band, 2.0, clear),
        (seam, 2.9, step(-1, -2, band) * step(-1, -2, patch)),
        (patch, 2.0, np.ones_like(clear)), (patch, 4.6, np.ones_like(clear)),
        (tab, 2.2, np.ones_like(clear)),
    ]
    for field, at, live in rows:
        h = h - 0.32 * bell(field - at, 0.5) * live
    masks = dict(button=step(6.6, 6.3, r), hole=step(0.9, 0.5, holes) * step(6.6, 6.3, r), fray=fray,
                 band=step(-0.1, 0.1, band), tab=step(-0.1, 0.1, tab), patch=step(-0.1, 0.1, patch),
                 seam=step(5, 2, seam))
    return h, masks, rows
