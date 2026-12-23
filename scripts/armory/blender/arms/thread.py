# Stitches: real thread laid along the level lines of a pattern field.
import math
import numpy as np
from .fields import F, unit


def trace(pts, quads, field, level, live):
    """Polylines where field == level on a quad mesh, as (points, edge ids)."""
    tris = np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])
    v = field - level
    s = v[tris]
    cut = (s.min(1) < 0) & (s.max(1) >= 0) & (live[tris].min(1) > 0.5) & (np.abs(s).max(1) < 6)
    tris, s = tris[cut], s[cut]
    links = {}
    where = {}
    for t, w in zip(tris.tolist(), s.tolist()):
        ends = []
        for i, j in ((0, 1), (1, 2), (2, 0)):
            if (w[i] < 0) != (w[j] < 0):
                a, b = (t[i], t[j]) if t[i] < t[j] else (t[j], t[i])
                key = (a, b)
                if key not in where:
                    k = v[a] / (v[a] - v[b])
                    where[key] = pts[a] + (pts[b] - pts[a]) * k
                ends.append(key)
        if len(ends) == 2:
            links.setdefault(ends[0], []).append(ends[1])
            links.setdefault(ends[1], []).append(ends[0])
    lines, seen = [], set()
    # Open lines first, then loops.
    for first in sorted(links, key=lambda k: len(links[k])):
        if first in seen:
            continue
        line, at = [first], first
        seen.add(first)
        while True:
            after = next((k for k in links[at] if k not in seen), None)
            if after is None:
                break
            seen.add(after)
            line.append(after)
            at = after
        if len(line) > 4:
            closed = line[0] in links[line[-1]]
            path = np.array([where[k] for k in line], F)
            if closed:
                path = np.vstack([path, path[:1]])
            lines.append(smooth(path, closed))
    return lines


def smooth(path, closed, rounds=6):
    for _ in range(rounds):
        inner = (path[:-2] + 2 * path[1:-1] + path[2:]) / 4
        path = np.vstack([path[:1], inner, path[-1:]])
        if closed:
            path[0] = path[-1] = (path[1] + path[-2] + 2 * path[0]) / 4
    return path


def spread(path, pitch, length, rng, samples=6):
    """Sample points of every stitch along a polyline: (count, samples, 3)."""
    seg = np.linalg.norm(np.diff(path, axis=0), axis=1)
    arc = np.concatenate([[0], np.cumsum(seg)])
    count = int(arc[-1] / pitch)
    if count < 2:
        return np.zeros((0, samples, 3), F)
    pitch = arc[-1] / count
    start = (np.arange(count) + 0.5) * pitch + rng.normal(0, 0.09, count) * pitch
    span = np.linspace(-0.5, 0.5, samples)
    size = length * (1 + rng.normal(0, 0.06, count))
    at = start[:, None] + span[None] * size[:, None]
    out = np.stack([np.interp(at.ravel(), arc, path[:, a]) for a in range(3)], 1)
    return out.reshape(count, samples, 3).astype(F)


def sew(points, normals, radius=0.36, sides=8, sink=0.42, rise=0.2, lean=0.0, rng=None):
    """Thread through sample points already lifted on the surface.

    points, normals: (count, samples, 3). The ends dive into the material."""
    count, samples, _ = points.shape
    t = np.linspace(-1, 1, samples)
    arch = rise - (sink + rise) * np.abs(t) ** 3.2
    along = np.gradient(points, axis=1)
    along = unit(along)
    side = unit(np.cross(normals, along))
    # Real stitches lie slightly askew.
    if lean:
        points = points + side * (t[None, :, None] * lean)
    up = np.cross(along, side)
    center = points + up * arch[None, :, None]
    girth = radius * (0.82 + 0.18 * (1 - t ** 4))
    a = np.arange(sides) * 2 * math.pi / sides
    # Two plies: the section is an oval that turns along the thread.
    turn = t[:, None] * 2.6
    r = girth[:, None] * (1 + 0.13 * np.cos(2 * (a[None] - turn)))
    ring = (side[:, :, None] * (np.cos(a)[None, :] * r)[None, :, :, None]
            + up[:, :, None] * (np.sin(a)[None, :] * r * 0.85)[None, :, :, None])
    verts = (center[:, :, None] + ring).reshape(-1, 3)
    base = np.arange(count)[:, None, None] * samples * sides
    i = np.arange(samples - 1)[None, :, None] * sides
    k = np.arange(sides)[None, None]
    k2 = (k + 1) % sides
    quads = np.stack(np.broadcast_arrays(base + i + k, base + i + k2, base + i + sides + k2, base + i + sides + k), -1)
    return verts.astype(F), quads.reshape(-1, 4).astype(np.int32)
