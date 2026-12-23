# Lockers, wall fittings, rubbish and rubble.
import math
from mathutils import Vector
import forge as f
import parts as P
from parts import Prop, rnd


def locker_leaf(p, bent=0.0, slot="painted.green", w=0.284, h=1.735):
    """Pressed door, hinge at x = 0, from z = 0 up; outside toward -y."""
    t = 0.018
    leaf = p.box(slot, (w, t, h), (w / 2, 0, h / 2), b=0.003, cell=0.20)
    first = len(p.parts) - 1
    for k in range(6):
        z = h - 0.12 - 0.032 * k if k < 3 else 0.13 + 0.032 * (k - 3)
        p.plate(slot, [(0, 0), (0.010, -0.004), (0, 0.016)], 0.17, (w / 2, -t / 2, z), (0, 0, -90), b=0)
        p.box("painted.dark", (0.168, 0.0012, 0.005), (w / 2, -t / 2 - 0.0002, z - 0.0055), b=0)
    # Card holder, handle, hasp.
    p.box("steel", (0.075, 0.003, 0.034), (w / 2, -t / 2 - 0.001, h - 0.30), b=0)
    p.box("paper", (0.064, 0.001, 0.024), (w / 2, -t / 2 - 0.003, h - 0.30), b=0)
    p.plate("steel", P.rrect(0.03, 0.12, 0.012, 2), 0.004, (w - 0.045, -t / 2 - 0.002, 0.93), b=0.001)
    p.tube("steel", [(w - 0.045, -t / 2, 0.965), (w - 0.045, -t / 2 - 0.028, 0.955), (w - 0.045, -t / 2 - 0.028, 0.905), (w - 0.045, -t / 2, 0.895)], 0.005, 5, bend=0.012, steps=2)
    p.box("steel", (0.028, 0.004, 0.018), (w - 0.014, -t / 2 - 0.003, 0.80), b=0)
    for z in (0.16, h - 0.16):
        p.rod("iron", 0.005, 0.06, (0.0, -t / 2, z), sides=6, b=0)
    if bent:
        # The upper corner was levered open.
        for ob in p.parts[first:]:
            P.warp(ob, lambda v: v + Vector((0, -bent * max(0, (v.z - 0.75) / (h - 0.75)) ** 2 * (0.25 + 0.75 * v.x / w) + 0.006 * math.sin(v.z * 5), 0)))
    return leaf


def lockers():
    p = Prop("lockers", "wall")
    slot, w, d, h = "painted.green", 0.90, 0.49, 1.9
    front, foot = -d, 0.09
    t = 0.012
    p.box(slot, (w, 0.004, h - foot), (0, -0.004, (h + foot) / 2), b=0, cell=0.35)
    for x in (-w / 2 + t / 2, w / 2 - t / 2):
        side = p.box(slot, (t, d, h - foot), (x, -d / 2, (h + foot) / 2), b=0.003, segments=1, cell=0.24)
        P.dent(side, (x, -0.28, rnd(0.5, 1.2)), 0.25, (-0.010 * math.copysign(1, x), 0, 0))
    for x in (-0.15, 0.15):
        p.box(slot, (t, d - 0.01, h - foot), (x, -d / 2, (h + foot) / 2), b=0, cell=0.3)
    top = p.box(slot, (w, d, t), (0, -d / 2, h - t / 2), b=0.003, segments=1, cell=0.2, long=0)
    P.dent(top, (0.1, -0.2, h), 0.3, (0, 0, -0.016))
    p.box(slot, (w, d, t), (0, -d / 2, foot + t / 2), b=0, long=0)
    p.box(slot, (w, 0.02, 0.05), (0, front + 0.012, h - 0.034), b=0.002, segments=1, long=0)
    p.box(slot, (w, 0.02, 0.05), (0, front + 0.012, foot + 0.026), b=0.002, segments=1, long=0)
    for x in (-0.43, 0.43, -0.15, 0.15):
        p.box(slot, (0.02, 0.02, h - foot), (x, front + 0.012, (h + foot) / 2), b=0.002, segments=1)
    for x in (-0.42, 0.42):
        for y in (-0.05, -d + 0.05):
            p.box("iron", (0.035, 0.035, foot), (x, y, foot / 2), b=0.003, segments=1)
    # Inside: shelf, rail and what was left behind.
    for i in range(3):
        cx = -0.30 + 0.30 * i
        p.box(slot, (0.286, d - 0.03, 0.008), (cx, -d / 2 + 0.005, 1.56), b=0, long=0)
    p.tube("steel", [(-0.44, -0.24, 1.50), (0.44, -0.24, 1.50)], 0.008, 6)
    z0 = 0.128
    with p.move((-0.442, front - 0.008, z0), (0, 0, -3.5)):
        locker_leaf(p)
    with p.move((-0.142, front - 0.008, z0), (0, 0.4, -98)):
        locker_leaf(p, bent=0.09)
    with p.move((0.158, front - 0.008, z0), (0, 0, 0)):
        leaf = locker_leaf(p)
        P.dent(leaf, (0.15, 0, 0.62), 0.24, (0, 0.022, 0))
        P.dent(leaf, (0.12, 0, 1.12), 0.14, (0, 0.012, 0))
    # A coat still on its hanger, shoes under it.
    coat(p, (0.0, -0.25, 1.46))
    for s, a in ((-1, 12), (1, -28)):
        with p.move((s * 0.05, -0.30, foot + t), (0, 0, a)):
            shoe(p)
    p.box("paper.card", (0.17, 0.24, 0.10), (0.01, -0.22, 1.616), (0, 0, 9), b=0.002, segments=1)
    return p.done(0.45)


def shoe(p, slot="leather.black"):
    """Worn low shoe, 27 cm, toe toward -y."""
    ob = P.box(slot, (0.09, 0.27, 0.09), (0, 0, 0.045), b=0, cell=0.035)

    def shape(v):
        t = (v.y + 0.135) / 0.27
        width = 0.78 + 0.35 * math.sin(math.pi * min(1, 1.25 * (1 - t))) - 0.25 * max(0, 0.18 - t) / 0.18
        high = 0.45 + 0.55 * max(0, min(1, (t - 0.35) / 0.35)) - 0.10 * max(0, 0.15 - t) / 0.15
        up = v.z / 0.09
        pinch = 1 - 0.30 * up ** 2
        return Vector((v.x * width * pinch + 0.006 * math.sin(t * 5), v.y, v.z * high))
    P.warp(ob, shape)
    p.add(f.shade(f.decimate(ob, 90), 60))


def coat(p, at):
    """Nurse's coat hanging from a wire hanger."""
    x, y, z = at
    p.tube("steel", [(x, y, z + 0.04), (x + 0.012, y, z + 0.055), (x, y, z + 0.068), (x - 0.012, y, z + 0.05)], 0.0018, 4)
    p.tube("steel", [(x, y, z + 0.04), (x, y, z), (x - 0.115, y, z - 0.06), (x + 0.115, y, z - 0.06), (x, y, z)], 0.0018, 4)

    def shape(u, v):
        t = 0.5 - v / 0.95
        a = u / 0.56 * math.tau
        wide = 0.115 + 0.012 * t - 0.05 * max(0, 0.08 - t) / 0.08
        fold = 1 + (0.10 + 0.22 * t) * math.sin(a * 5 + 2.2 * t) + 0.12 * t * math.sin(a * 9 + 1)
        return (x + math.cos(a) * wide * (0.94 + 0.06 * fold), y + math.sin(a) * (0.030 + 0.025 * t) * fold, z - 0.052 * abs(math.cos(a)) * (1 - min(1, t * 9)) - 0.012 - t * 0.95 + 0.012 * math.sin(a * 3))
    p.grid("linen", 0.56, 0.95, 26, 8, shape)
    for s in (-1, 1):
        p.add(P.sweep("linen", P.spline([(x + s * 0.10, y, z - 0.075), (x + s * 0.122, y - 0.01, z - 0.22), (x + s * 0.118, y - 0.03, z - 0.42), (x + s * 0.112, y - 0.035, z - 0.60)], 3),
                      [(0.032, 0), (0.016, 0.028), (-0.02, 0.026), (-0.03, 0), (-0.018, -0.024), (0.018, -0.03)], up=(1, 0, 0), smooth=80,
                      scales=[0.9, 1.05, 1, 0.92, 1.08, 1, 0.95, 1.05, 1.1, 1.12]))


def locker_door():
    p = Prop("locker-door")
    locker_leaf(p, bent=0.05)
    return p.done(0.3, ground=False)


PROPS = {"lockers": lockers, "locker-door": locker_door}
