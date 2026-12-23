# The skin of a weapon, texel by texel: rounded edges, engravings, machining
# marks, checkering, dents, scratches, wear and dirt.
#
# The game mesh keeps its edges sharp. Cycles rounds them for the normal map;
# everything finer is pressed in here as the slope of a height field, in the
# game's frame (x right, y up, z toward the shooter) and in millimetres. Each
# weapon module describes its own surface in `surface(s)`.
import math
import os
import bpy
import numpy as np
from arms.fields import F, bell, fbm, noise, spread, step, unit
from texels import raster, spill

FONTS = "/System/Library/Fonts/Supplemental/"
FACES = {
    "narrow": FONTS + "DIN Condensed Bold.ttf",
    "wide": FONTS + "DIN Alternate Bold.ttf",
    "arial": FONTS + "Arial Narrow Bold.ttf",
    "serif": FONTS + "Copperplate.ttc",
    "sign": "/System/Library/Fonts/Apple Symbols.ttf",
}
X, Y, Z = (np.array(a, F) for a in ((1, 0, 0), (0, 1, 0), (0, 0, 1)))
# Reading direction and up of a text on each side of a weapon.
LEFT, RIGHT, TOP, REAR, UNDER = (Z, Y), (-Z, Y), (X, -Z), (X, Y), (X, Z)


def blur(image, radius):
    """Three box blurs: close enough to a Gaussian of that deviation."""
    size = max(int(round(radius * 1.9)), 1) | 1
    if size < 3:
        return image
    kernel = np.ones(size, F) / size
    pad = size // 2
    for axis in (0, 1) * 3:
        work = np.moveaxis(np.pad(image, [(pad, pad) if a == axis else (0, 0) for a in (0, 1)]), axis, -1)
        total = np.cumsum(work, -1, dtype=np.float64)
        total = np.concatenate([np.zeros(total.shape[:-1] + (1,)), total], -1)
        image = np.moveaxis((total[..., size:] - total[..., :-size]) / size, -1, axis).astype(F)
    return image


def letters(text, face="narrow", high=2.0, gap=1.0, border=0.6, res=36):
    """Text as an image, 1 inside the strokes: (image, (width, height) mm).
    `high` is the height of a capital."""
    curve = bpy.data.curves.new("text", "FONT")
    path = FACES.get(face, "")
    if os.path.exists(path):
        curve.font = bpy.data.fonts.load(path, check_existing=True)
    curve.space_character = gap
    curve.fill_mode = "FRONT"
    ob = bpy.data.objects.new("text", curve)
    bpy.context.scene.collection.objects.link(ob)

    def outline(body):
        curve.body = body
        bpy.context.view_layer.update()
        me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        me.calc_loop_triangles()
        co = np.array([v.co[:2] for v in me.vertices], F).reshape(-1, 2)
        tris = np.array([t.vertices[:] for t in me.loop_triangles], int).reshape(-1, 3)
        return co, tris

    capital, _ = outline("H")
    scale = high / np.ptp(capital[:, 1])
    co, tris = outline(text)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(curve)
    co = co * scale
    lo, hi = co.min(0) - border, co.max(0) + border
    size = hi - lo
    side = int(math.ceil(size.max() * res))
    # The raster wants a square atlas with v upward.
    place = (co - lo) * res / side
    place[:, 1] += 1 - size[1] * res / side
    rows, columns, _ = raster(place, tris, np.ones((len(co), 1), F), side)
    image = np.zeros((int(math.ceil(size[1] * res)), int(math.ceil(size[0] * res))), F)
    keep = (rows < image.shape[0]) & (columns < image.shape[1])
    image[rows[keep], columns[keep]] = 1
    return image, tuple(float(x) for x in size)


def drawing(field, wide, high, res=36):
    """Image of a function of (x, y) in mm, centred, y upward."""
    x = (np.arange(int(wide * res)) + 0.5) / res - wide / 2
    y = high / 2 - (np.arange(int(high * res)) + 0.5) / res
    return np.clip(field(*np.meshgrid(x, y)), 0, 1).astype(F), (wide, high)


class Surface:
    def __init__(self, corners, triangles, finishes, pieces, bakes, size, seed):
        """corners: arrays per mesh corner (uv, position, normal, tangent,
        sign, finish, piece, grain). bakes: images (round, wide, ao, near)."""
        self.size, self.seed = size, seed
        k = np.concatenate([corners["position"], corners["normal"], corners["tangent"], corners["sign"],
                            corners["finish"], corners["piece"], corners["grain"]], 1).astype(F)
        self.rows, self.columns, v = raster(corners["uv"], triangles, k, size)
        self.p = v[:, 0:3]
        self.flat = unit(v[:, 3:6])
        t = v[:, 6:9]
        self.t = unit(t - self.flat * (t * self.flat).sum(1, keepdims=True))
        self.b = np.cross(self.flat, self.t) * np.where(v[:, 9:10] < 0, -1, 1)
        self.finish = np.round(v[:, 10]).astype(int)
        self.piece = np.round(v[:, 11]).astype(int)
        self.grain = v[:, 12]  # millimetres per texel
        self.finishes, self.pieces = finishes, pieces
        read = lambda name: bakes[name][self.rows, self.columns]
        bent = lambda name: unit(self.game(read(name) * 2 - 1))
        n = bent("round")
        # A ray that starts inside another piece returns nonsense.
        lost = (n * self.flat).sum(1) < 0.15
        n[lost] = self.flat[lost]
        self.n = n
        self.ao = np.clip(read("ao")[:, 0], 0, 1)
        self.near = np.clip(read("near")[:, 0], 0, 1)
        turn = 1 - np.clip((bent("wide") * self.flat).sum(1), 0, 1)
        # Edges that stick out: hollow ones are dark at close range.
        self.crest = np.clip(turn / 0.29, 0, 1) * step(0.35, 0.8, self.near)
        self.slope = np.zeros_like(self.p)
        self.wear = np.zeros(len(self.p), F)
        self.dirt = np.zeros(len(self.p), F)
        self.tone = np.ones(len(self.p), F)
        self.sort()

    def sort(self, cell=3.0):
        """Texels sorted by cube of space: marks only visit their own."""
        self.cell, self.low = cell, self.p.min(0)
        q = ((self.p - self.low) / cell).astype(np.int64)
        self.cubes = q.max(0) + 1
        key = (q[:, 0] * self.cubes[1] + q[:, 1]) * self.cubes[2] + q[:, 2]
        self.order = np.argsort(key, kind="stable")
        self.starts = np.searchsorted(key[self.order], np.arange(self.cubes.prod() + 1))

    def around(self, lo, hi):
        """Texels inside a box of space."""
        a = np.maximum(np.floor((np.asarray(lo) - self.low) / self.cell).astype(int), 0)
        b = np.minimum(np.floor((np.asarray(hi) - self.low) / self.cell).astype(int), self.cubes - 1)
        if (b < a).any():
            return np.zeros(0, np.int64)
        runs = []
        for i in range(a[0], b[0] + 1):
            for j in range(a[1], b[1] + 1):
                k = (i * self.cubes[1] + j) * self.cubes[2]
                runs.append(self.order[self.starts[k + a[2]]:self.starts[k + b[2] + 1]])
        on = np.concatenate(runs)
        p = self.p[on]
        return on[((p > lo) & (p < hi)).all(1)]

    @staticmethod
    def game(v):
        """Blender axes to game axes."""
        return np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1).astype(F)

    # -------------------------------------------------------------- where

    def of(self, *names):
        """Texels of the given finishes."""
        ids = [i for i, n in enumerate(self.finishes) if n in names]
        return np.isin(self.finish, ids)

    def part(self, *names):
        """Texels of the given objects of the model."""
        ids = [i for i, n in enumerate(self.pieces) if n in names]
        return np.isin(self.piece, ids)

    def box(self, x=None, y=None, z=None):
        on = np.ones(len(self.p), bool)
        for axis, limits in enumerate((x, y, z)):
            if limits:
                on &= (self.p[:, axis] > limits[0]) & (self.p[:, axis] < limits[1])
        return on

    def facing(self, axis, least=0.8):
        return self.flat @ np.asarray(axis, F) > least

    def edge(self, outline, across, up, where=None):
        """Distance to a closed outline seen along an axis, negative inside,
        and the direction in which it grows: `across` and `up` are the two
        axes (0 to 2) the outline is drawn in."""
        p = self.p if where is None else self.p[where]
        x, y = p[:, across], p[:, up]
        points = [(a[0], a[1]) for a in outline]
        far, odd = np.full(len(x), 1e9, F), np.zeros(len(x), bool)
        away = np.zeros((len(x), 2), F)
        for (ax, ay), (bx, by) in zip(points, points[1:] + points[:1]):
            dx, dy = bx - ax, by - ay
            t = np.clip(((x - ax) * dx + (y - ay) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
            off = np.stack([x - ax - t * dx, y - ay - t * dy], 1)
            r = np.linalg.norm(off, axis=1)
            closer = r < far
            far[closer], away[closer] = r[closer], off[closer]
            if dy:
                odd ^= ((ay > y) != (by > y)) & (x < (y - ay) / dy * dx + ax)
        sign = np.where(odd, -1, 1).astype(F)
        way = np.zeros((len(x), 3), F)
        way[:, (across, up)] = away * (sign / np.maximum(far, 1e-6))[:, None]
        return far * sign, way

    def inside(self, outline, across, up):
        return self.edge(outline, across, up)[0]

    def field(self, scale, octaves=3, seed=0, stretch=(1, 1, 1), where=None):
        """Noise in [-1, 1] over the surface; `scale` in mm, longer along an
        axis whose stretch is above 1."""
        s = np.asarray(stretch, F)
        points = self.p if where is None else self.p[where]
        if not len(points):  # a weapon without this finish
            return np.zeros(0, F)
        return spread(lambda q: fbm(q / s, scale, octaves, seed=self.seed * 97 + seed), points)

    # ------------------------------------------------------------- relief

    def tilt(self, on, along, amount):
        """Add a slope of `amount` (mm per mm) going up along a direction."""
        self.slope[on] += np.asarray(along, F) * amount[:, None]

    def ripple(self, scale, slope, seed=0, where=None, stretch=(1, 1, 1), octaves=2):
        """Uneven surface: hand polish, casting grain, orange peel."""
        on = np.nonzero(np.ones(len(self.p), bool) if where is None else where)[0]
        fade = np.clip(scale * min(stretch) / 2 ** (octaves - 1) / (2 * self.grain[on]), 0, 1)
        for k, axis in enumerate((self.t, self.b)):
            self.slope[on] += axis[on] * (self.field(scale, octaves, seed + k * 31, stretch, on) * slope * fade)[:, None]

    def lines(self, axis, pitch, slope, seed=0, where=None, length=40.0):
        """Fine parallel marks left by a cutter or a belt along an axis."""
        on = np.nonzero(np.ones(len(self.p), bool) if where is None else where)[0]
        axis = unit(axis)
        across = unit(np.cross(self.flat[on], axis))
        stretch = 1 + np.abs(axis) * (length / pitch)
        self.slope[on] += across * (self.field(pitch, 2, seed, stretch, on) * slope)[:, None]

    def stamp(self, picture, at, frame, depth=0.1, soft=0.05, reach=1.5, turn=0.0, scale=1.0, fill=0.6, bare=0.0,
              lip=0.45):
        """Engrave a picture (image, size) centred on a point: `depth` is in
        mm, negative for raised letters. Small slopes vanish at arm's length,
        so a mark also needs its colour: `fill` is the dirt in the strokes,
        `bare` the finish they lost, `lip` the shine of their rim. Returns
        the texels and the ink."""
        image, (wide, high) = picture
        wide, high = wide * scale, high * scale
        u, v = (np.asarray(a, F) for a in frame)
        if turn:
            c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            u, v = u * c + v * s, v * c - u * s
        n = np.cross(u, v)
        at = np.asarray(at, F)
        half = np.abs(u) * wide / 2 + np.abs(v) * high / 2 + np.abs(n) * reach
        on = self.around(at - half, at + half)
        d = self.p[on] - at
        a, b = d @ u, d @ v
        keep = (np.abs(a) < wide / 2) & (np.abs(b) < high / 2) & (np.abs(d @ n) < reach) & (self.flat[on] @ n > 0.5)
        on, a, b = on[keep], a[keep], b[keep]
        if not len(on):
            print(f"[relief] a stamp at {tuple(np.round(at, 1))} touches nothing")
            return on, np.zeros(0, F)
        res = image.shape[1] / wide
        # No detail smaller than a texel: it would only shimmer.
        soft = max(soft, 0.6 * float(np.median(self.grain[on])))
        ink = blur(image, soft * res)
        down, right = np.gradient(ink)
        x = (a + wide / 2) * res - 0.5
        y = (high / 2 - b) * res - 0.5
        near = lambda m: bilinear(m, x, y)
        self.slope[on] -= (near(right)[:, None] * u - near(down)[:, None] * v) * (depth * res)
        value = near(ink)
        rim = np.clip(np.hypot(near(right), near(down)) * soft * res * 2.5, 0, 1)
        patchy = 0.8 + 0.6 * self.field(2.4, 2, 41, where=on)
        self.dirt[on] = np.maximum(self.dirt[on], value * fill)
        self.wear[on] = np.maximum(self.wear[on], (value * bare + rim * lip) * patchy)
        return on, value

    def emboss(self, where, outline, across, up, depth=0.6, soft=0.7, dirt=0.35):
        """Panel pressed into sheet metal or moulded in, seen along an axis:
        `depth` in mm, negative for a raised one. Returns the distance to its
        outline, negative inside, for the texels of `where`."""
        on = np.nonzero(where)[0]
        far, way = self.edge(outline, across, up, on)
        w = np.maximum(soft, self.grain[on] * 0.8)
        t = np.clip((w - far) / (2 * w), 0, 1)
        self.slope[on] += way * (depth * 6 * t * (1 - t) / (2 * w))[:, None]
        low = far + 0.8 * w if depth > 0 else 0.8 * w - far
        self.dirt[on] = np.maximum(self.dirt[on], bell(low, w * 1.3) * dirt)
        return far

    def flutes(self, where, at, axis, count, depth=0.2, duty=0.5, dirt=0.5, shift=0.0):
        """Grooves around an axis: knurled knobs, coin-edged dials."""
        on = np.nonzero(where)[0]
        axis = unit(axis)
        u = unit(np.cross(axis, Y if abs(axis[1]) < 0.9 else X))
        v = np.cross(axis, u)
        d = self.p[on] - np.asarray(at, F)
        a, b = d @ u, d @ v
        r = np.maximum(np.hypot(a, b), 1e-3)
        t = np.arctan2(b, a) / (2 * math.pi) * count + shift
        t = t - np.floor(t) - 0.5
        pitch = 2 * math.pi * r / count
        half = duty / 2
        w = np.maximum(0.10, self.grain[on] / pitch)
        fall = bell(np.abs(t) - half, w) * step(0.7, 0.35, self.grain[on] * 2 / pitch)
        round_ = (b[:, None] * -u + a[:, None] * v) / r[:, None]
        self.slope[on] += round_ * (np.sign(t) * fall * depth / (w * pitch * 2.5))[:, None]
        self.dirt[on] = np.maximum(self.dirt[on], step(half + w, half - w, np.abs(t)) * dirt)

    def groove(self, points, width=0.35, depth=0.18, reach=1.2, facing=None, dirt=0.5):
        """Parting line or scribed line through a list of points."""
        for a, b in zip(points[:-1], points[1:]):
            a, b = np.asarray(a, F), np.asarray(b, F)
            lo, hi = np.minimum(a, b) - reach - width, np.maximum(a, b) + reach + width
            on = self.around(lo, hi)
            if facing is not None:
                on = on[self.flat[on] @ np.asarray(facing, F) > 0.5]
            if not len(on):
                continue
            along = unit(b - a)
            d = self.p[on] - a
            t = np.clip(d @ along, 0, float(np.linalg.norm(b - a)))
            off = d - t[:, None] * along
            off = off - self.flat[on] * (off * self.flat[on]).sum(1, keepdims=True)
            r = np.linalg.norm(off, axis=1)
            w = np.maximum(width / 2.5, self.grain[on] * 0.6)
            cut = bell(r, w)
            self.slope[on] += off * (depth * cut / (w * w))[:, None]
            self.dirt[on] = np.maximum(self.dirt[on], cut * dirt)

    def ring(self, at, axis, radius, width=0.2, depth=0.12, reach=2.0, dome=0.0, dirt=0.5):
        """Round line around a pin or a screw head; `dome` swells the inside."""
        axis, at = unit(axis), np.asarray(at, F)
        on = self.around(at - radius - 4 * width - reach, at + radius + 4 * width + reach)
        d = self.p[on] - at
        far = d @ axis
        off = d - far[:, None] * axis
        r = np.linalg.norm(off, axis=1)
        keep = (np.abs(far) < reach) & (r < radius + 4 * width) & (self.flat[on] @ axis > 0.6)
        on, off, r = on[keep], off[keep], r[keep]
        if not len(on):
            print(f"[relief] a pin at {tuple(np.round(at, 1))} touches nothing")
            return
        out = off / np.maximum(r, 1e-6)[:, None]
        w = np.maximum(width / 2, self.grain[on] * 0.6)
        e = r - radius
        cut = bell(e, w)
        self.slope[on] += out * (depth * cut * e / (w * w))[:, None]
        if dome:
            inside = step(0, -w, e)
            self.slope[on] -= out * (2 * dome * r / radius ** 2 * inside)[:, None]
        self.dirt[on] = np.maximum(self.dirt[on], cut * dirt)

    def socket(self, at, axis, radius, sides=6, depth=0.5):
        """Hexagonal or star recess of a screw."""
        axis = unit(axis)
        u = unit(np.cross(axis, Y if abs(axis[1]) < 0.9 else X))
        v = np.cross(axis, u)
        at = np.asarray(at, F)
        on = self.around(at - radius * 1.8, at + radius * 1.8)
        on = on[self.flat[on] @ axis > 0.6]
        d = self.p[on] - at
        a, b = d @ u, d @ v
        angle = np.arctan2(b, a)
        r = np.hypot(a, b)
        if sides == 6:
            part = (angle % (math.pi / 3)) - math.pi / 6
            edge = r * np.cos(part) - radius * 0.87
        else:
            edge = r - radius * (0.86 + 0.14 * np.cos(sides * angle))
        w = np.maximum(0.07, self.grain[on] * 0.6)
        out = (a[:, None] * u + b[:, None] * v) / np.maximum(r, 1e-6)[:, None]
        self.slope[on] += out * (depth * 0.4 * bell(edge, w) / w)[:, None]
        self.dirt[on] = np.maximum(self.dirt[on], step(0.1, -0.1, edge))

    def checker(self, where, u, v, pitch=1.2, depth=0.35, angle=30.0, flat=0.12):
        """Diamond checkering: rows of small pyramids with worn tips."""
        on = np.nonzero(where)[0]
        u, v = unit(u), unit(v)
        c, s = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        fade = step(0.9, 0.3, self.grain[on] * 2 / pitch)
        low = np.zeros(len(on), F)
        for way in (u * c + v * s, u * c - v * s):
            t = (self.p[on] @ way) / pitch
            t = t - np.floor(t)
            # Up one side of the groove, down the other, flat on top.
            side = np.where(t < 0.5, 1.0, -1.0) * step(0, 0.06, np.abs(t - 0.5)) * step(0, flat, np.minimum(t, 1 - t))
            self.slope[on] += way * (side * 2 * depth / pitch * fade)[:, None]
            low = np.maximum(low, bell(np.minimum(np.abs(t - 0.0), np.abs(1 - t)), 0.13))
        self.dirt[on] = np.maximum(self.dirt[on], low * 0.5 * fade)
        return on, low

    def ribs(self, where, axis, pitch=1.5, depth=0.3, duty=0.5, shift=0.0, dirt=0.5):
        """Parallel grooves cut across an axis."""
        on = np.nonzero(where)[0]
        axis = unit(axis)
        t = (self.p[on] @ axis + shift) / pitch
        t = t - np.floor(t) - 0.5
        half = duty / 2
        w = np.maximum(0.10, self.grain[on] / pitch)
        fall = bell(np.abs(t) - half, w)
        self.slope[on] += axis * (np.sign(t) * fall * depth / (w * pitch * 2.5))[:, None]
        self.dirt[on] = np.maximum(self.dirt[on], step(half + w, half - w, np.abs(t)) * dirt)

    # ------------------------------------------------------------ history

    def dents(self, count, where=None, radius=(0.4, 1.4), depth=0.12, seed=0, bare=0.7):
        """Knocks, most of them on edges."""
        rng = np.random.default_rng(self.seed * 31 + seed)
        chance = 0.06 + self.crest
        if where is not None:
            chance = chance * where
        if not chance.any():
            return
        for i in rng.choice(len(self.p), count, p=chance / chance.sum()):
            r = rng.uniform(*radius)
            squash = rng.uniform(0.5, 1.0)
            on = self.around(self.p[i] - r * 2.2, self.p[i] + r * 2.2)
            d = self.p[on] - self.p[i]
            way = unit(rng.normal(size=3))
            off = d - self.flat[on] * (d * self.flat[on]).sum(1, keepdims=True)
            off = off + way * ((off @ way) * (1 / squash - 1))[:, None]
            e = np.linalg.norm(off, axis=1) / r
            push = depth * r / radius[1]
            self.slope[on] += off * (push * bell(e, 0.45) / (r * r) * 5)[:, None]
            self.wear[on] = np.maximum(self.wear[on], step(1.0, 0.45, e) * bare * rng.uniform(0.3, 1))

    def scratches(self, count, where=None, along=None, length=(4, 30), width=(0.05, 0.14), depth=0.03, seed=0,
                  bare=0.8, spray=0.35):
        """Thin lines, mostly along one direction of the weapon."""
        rng = np.random.default_rng(self.seed * 53 + seed)
        places = np.arange(len(self.p)) if where is None else np.nonzero(where)[0]
        if not len(places):
            return
        for i in rng.choice(places, count):
            normal = self.flat[i]
            way = np.asarray(along if along is not None else rng.normal(size=3), F) + rng.normal(size=3) * spray
            way = way - normal * (way @ normal)
            if np.linalg.norm(way) < 0.05:
                continue
            way = unit(way)
            half = rng.uniform(*length) / 2
            reach = np.abs(way) * half + 0.8
            on = self.around(self.p[i] - reach, self.p[i] + reach)
            on = on[self.flat[on] @ normal > 0.8]
            d = self.p[on] - self.p[i]
            side = np.cross(normal, way)
            t = d @ way / half
            e = d @ side - rng.normal() * 0.05 * half * t * t
            thin = rng.uniform(*width)
            w = np.maximum(thin, self.grain[on] * 0.45)
            fade = step(1.0, 0.55, np.abs(t)) * thin / w
            line = bell(e, w)
            self.slope[on] += side * (depth * line * e / (w * w) * fade)[:, None]
            self.wear[on] = np.maximum(self.wear[on], line * fade * bare * rng.uniform(0.35, 1.0))

    def rub(self, amount=1.0, where=None, chip=1.6, seed=0, reach=0.0, crisp=0.16):
        """Finish lost along the edges, eaten away in small chips; `reach`
        lets the bare metal spread over the faces (a map or a number)."""
        wide = self.field(9.0, 3, seed + 1)
        fine = self.field(chip, 3, seed + 2)
        bare = self.crest * (0.78 + 0.5 * wide) * amount + reach + fine * 0.26 - 0.2
        bare = step(0.42 - crisp, 0.42 + crisp, bare)
        if where is not None:
            bare = bare * where
        self.wear = np.maximum(self.wear, bare.astype(F))

    def polish(self, where, along, amount, seed=0, fine=0.9):
        """Finish worn thin by a holster, a sling or a palm, in streaks along
        an axis; `amount` (0 to 1) is a number or one value per texel."""
        on = np.nonzero(where)[0]
        if not len(on):
            return
        level = amount[on] if isinstance(amount, np.ndarray) else amount
        axis = np.abs(unit(along))
        fine = max(fine, 2.4 * float(np.median(self.grain[on])))
        streak = self.field(fine, 2, seed + 61, 1 + axis * 60, on)
        patch = self.field(16, 2, seed + 62, 1 + axis * 2.4, on)
        bare = level * np.clip(0.8 + 1.1 * patch, 0.1, 1.5) * np.clip(0.85 + 0.75 * streak, 0.2, 1.4)
        self.wear[on] = np.maximum(self.wear[on], np.clip(bare, 0, 0.9))

    def soil(self, amount=1.0, seed=0, where=None):
        """Dust and oil that collect where no finger goes."""
        damp = self.field(7.0, 3, seed + 5)
        fine = self.field(1.1, 2, seed + 6)
        low = np.clip((1 - self.near) * 1.25 + (1 - self.ao) * 0.35, 0, 1)
        deep = step(0.16, 0.75, low * (0.85 + 0.55 * damp) + 0.12 * fine) * amount
        if where is not None:
            deep = deep * where
        self.dirt = np.maximum(self.dirt, deep.astype(F))

    # ------------------------------------------------------------- output

    def maps(self):
        """(normal, wear) as 8-bit images. Normal: tangent space. Wear:
        occlusion, bare metal, dirt, tone."""
        slope = self.slope - self.n * (self.slope * self.n).sum(1, keepdims=True)
        size = np.linalg.norm(slope, axis=1, keepdims=True)
        slope = slope * (np.minimum(size, 1.6) / np.maximum(size, 1e-6))
        n = unit(self.n - slope)
        local = np.stack([(n * self.t).sum(1), (n * self.b).sum(1), np.maximum((n * self.flat).sum(1), 0.08)], 1)
        local = unit(local)
        wear = self.wear * (1 - 0.75 * np.clip(self.dirt, 0, 1))
        sheet = np.stack([self.ao, np.clip(wear, 0, 1), np.clip(self.dirt, 0, 1), np.clip(self.tone, 0, 1)], 1)
        known = np.zeros((self.size, self.size), bool)
        known[self.rows, self.columns] = True
        blank = lambda values, k: np.zeros((self.size, self.size, k), F)
        a, b = blank(local, 3), blank(sheet, 4)
        a[...] = (0, 0, 1)
        b[...] = (1, 0, 0, 1)
        a[self.rows, self.columns] = local
        b[self.rows, self.columns] = sheet
        a, b = spill(a, known), spill(b, known)
        shade = np.random.default_rng(3).random(a.shape[:2] + (1,), F) - 0.5
        code = lambda m: np.clip(m * 255 + 0.5 + shade * 0.8, 0, 255).astype(np.uint8)
        return code(a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-6) * 0.5 + 0.5), code(b)


def bilinear(m, x, y):
    h, w = m.shape
    x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    f, g = (x - i).astype(F), (y - j).astype(F)
    top = m[j, i] + (m[j, i + 1] - m[j, i]) * f
    low = m[j + 1, i] + (m[j + 1, i + 1] - m[j + 1, i]) * f
    return top + (low - top) * g
