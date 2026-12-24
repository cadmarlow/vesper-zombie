# Lights of the building. Everything that glows is in the slot "bulb".
import math
from mathutils import Vector, noise
import forge as f
import parts as P
from parts import Prop, rnd


def cable(p, points, r=0.004, slot="rubber", steps=5, sides=5):
    return p.tube(slot, P.spline(points, steps), r, sides)


def batten(p, tubes=(1, 1)):
    """Twin fluorescent fixture hanging under z = 0, 1.6 m along y."""
    w, half = 0.25, 0.79
    out = [(-0.07, 0), (-0.07, -0.052), (-w, -0.108), (-w, -0.138)]
    ring = out[::-1] + [(-x, z) for x, z in out]
    inner = [(x * 0.985 if abs(x) > 0.1 else x * 0.96, z - 0.003 if abs(z) < 0.11 else z) for x, z in ring]
    section = ring + inner[::-1]
    # Profile axes of sweep(): up = z, second = up × y = -x.
    p.sweep("painted.white", [(0, -half, 0), (0, -0.3, 0), (0, 0.3, 0), (0, half, 0)], [(z, -x) for x, z in section], up=(0, 0, 1), smooth=30)
    for s in (-1, 1):
        p.plate("painted.white", [(-w, -0.139), (w, -0.139), (w, -0.107), (0.07, -0.050), (0.07, 0), (-0.07, 0), (-0.07, -0.050), (-w, -0.107)][::-1], 0.003, (0, s * half, 0), b=0)
    p.box("painted.white", (0.09, 1.36, 0.028), (0, 0, -0.068), b=0.004, segments=1)
    p.rod("plastic.grey", 0.011, 0.03, (0, 0.45, -0.108), sides=8)
    for x, there in zip((-0.105, 0.105), tubes):
        for s in (-1, 1):
            p.box("plastic.cream", (0.046, 0.026, 0.062), (x, s * 0.768, -0.098), b=0.005, segments=1)
        if there:
            p.tube("bulb", [(x, -0.722, -0.108), (x, 0.722, -0.108)], 0.019, 10)
            for s in (-1, 1):
                p.rod("steel", 0.0195, 0.034, (x, s * 0.755, -0.108), (90 * s, 0, 0), 10, b=0)


def lamp_tube():
    p = Prop("lamp-tube", "ceiling")
    batten(p)
    return p.done(0.3)


def lamp_tube_hanging():
    p = Prop("lamp-tube-hanging", "ceiling")
    drop = 33
    with p.move((0.0, 0.74, -0.035), (0, 4, 0)):
        with p.move((0, 0, 0), (drop, 0, 0)):
            with p.move((0, -0.74, 0.03)):
                batten(p, (1, 0))
                # Stump of the second tube, still in its holder.
                x = 0.105
                p.rod("steel", 0.0195, 0.034, (x, 0.755, -0.108), (90, 0, 0), 10, b=0)
                jag = [Vector((x, 0.72 - 0.0, -0.108)), Vector((x, 0.58, -0.108))]
                stump = p.tube("glass", jag, 0.019, 10)
                P.warp(stump, lambda v: v + Vector((0, 0.05 * noise.noise(Vector((v.x * 150, v.z * 150, 3))), 0)) if v.y < 0.6 else v)
    # What still holds it: a hook at one end, the wires at the other.
    p.tube("steel", [(0, 0.74, 0), (0, 0.74, -0.045), (0.02, 0.74, -0.06)], 0.004, 5, bend=0.01, steps=2)
    end = Vector((0.0, 0.74 - 1.53 * math.cos(math.radians(drop)), -0.035 - 1.53 * math.sin(math.radians(drop))))
    p.plate("painted.white", P.rrect(0.10, 0.16, 0.01, 1), 0.004, (0, -0.62, -0.003), (90, 0, 0), b=0)
    for i, (dx, sag) in enumerate(((-0.018, 0.10), (0.012, 0.03), (0.03, 0.16))):
        a, b = Vector((dx, -0.62 + dx, 0)), end + Vector((dx, 0.03, 0.03))
        cable(p, [a, a + Vector((0, 0, -0.10)), a.lerp(b, 0.5) + Vector((0.03 * i, -sag, -0.05)), b + Vector((0, -0.03, 0.05)), b], 0.0032, ("rubber", "rubber", "plastic.cream")[i])
    cable(p, [(0.03, -0.66, 0), (0.05, -0.68, -0.12), (0.02, -0.70, -0.26), (0.05, -0.69, -0.34)], 0.0032, "rubber")
    p.tube("brass", [(0.05, -0.69, -0.34), (0.056, -0.688, -0.362)], 0.0014, 4)
    return p.done(0.3)


def cage(p, r, h, bars=6, slot="steel", wire=0.0026, rings=2):
    """Guard of a jar lamp: dome hanging under z = 0."""
    for i in range(bars):
        a = math.pi * i / bars
        c, s = math.cos(a), math.sin(a)
        path = [(c * r, s * r, 0), (c * r, s * r, -h * 0.62), (c * r * 0.72, s * r * 0.72, -h * 0.9), (0, 0, -h), (-c * r * 0.72, -s * r * 0.72, -h * 0.9),
                (-c * r, -s * r, -h * 0.62), (-c * r, -s * r, 0)]
        bump = rnd(-0.004, 0.004)
        p.tube(slot, [Vector(q) + Vector((bump, bump, 0)) for q in path], wire, 4)
    for k in range(rings):
        z = -h * (0.12 + 0.5 * k / max(1, rings - 1))
        p.tube(slot, [(r * math.cos(t), r * math.sin(t), z) for t in [math.tau * i / 16 for i in range(16)]], wire * 1.15, 4, closed=True)


def lamp_cage():
    p = Prop("lamp-cage", "ceiling")
    p.turn("iron", [(0, 0), (0.055, 0), (0.055, -0.012), (0.03, -0.024), (0.014, -0.03), (0, -0.03)], 14)
    p.tube("iron", [(0, 0, -0.02), (0.001, 0, -0.12), (0, 0, -0.205)], 0.010, 8)
    p.turn("iron", [(0.012, -0.195), (0.035, -0.205), (0.060, -0.222), (0.062, -0.245), (0.052, -0.250), (0, -0.25)], 16)
    with p.move((0, 0, -0.245), (0, 0, 20)):
        cage(p, 0.056, 0.155, 4)
        p.turn("glass", [(0.044, 0), (0.044, -0.085), (0.034, -0.118), (0.012, -0.134), (0, -0.136)], 14, smooth=60)
        p.turn("bulb", [(0.012, -0.006), (0.013, -0.03), (0.026, -0.058), (0.027, -0.075), (0.018, -0.092), (0, -0.098)], 12, smooth=70)
    return p.done(0.25)


def lamp_emergency():
    """Oval bulkhead lamp, caged, above a door."""
    p = Prop("lamp-emergency", "wall")
    z = 2.35

    def oval(k, y):
        return [Vector((0.145 * k * math.cos(t), y, z + 0.085 * k * math.sin(t))) for t in [math.tau * i / 20 for i in range(20)]]
    # Cast housing and domed glass, as stacked ovals.
    import bmesh
    for slot, rings in (("painted.grey", [(1.0, 0), (1.0, -0.028), (0.95, -0.038), (0.80, -0.040), (0.78, -0.030)]),
                        ("bulb", [(0.79, -0.030), (0.76, -0.052), (0.62, -0.074), (0.36, -0.088), (0.0, -0.092)])):
        bm = bmesh.new()
        loops = [[bm.verts.new(v) for v in oval(k, y)] if k else [bm.verts.new((0, y, z))] for k, y in rings]
        for A, C in zip(loops, loops[1:]):
            n = len(A)
            for i in range(n):
                bm.faces.new([A[i], A[(i + 1) % n], C[(i + 1) % n], C[i]] if len(C) > 1 else [A[i], A[(i + 1) % n], C[0]])
        p.add(f.from_bm(bm, "oval", P.M(slot), 45))
    for x in (-0.055, 0.0, 0.055):
        h = 0.085 * math.sqrt(1 - (x / 0.145) ** 2) * 0.9
        p.tube("steel", [(x, -0.036, z - h), (x, -0.07, z - h * 0.85), (x, -0.100, z), (x, -0.07, z + h * 0.85), (x, -0.036, z + h)], 0.003, 5, bend=0.03, steps=2)
    p.tube("steel", [(-0.128, -0.036, z), (-0.10, -0.07, z), (0, -0.102, z), (0.10, -0.07, z), (0.128, -0.036, z)], 0.003, 5, bend=0.03, steps=2)
    p.tube("steel", [v + Vector((0, 0, 0)) for v in oval(0.62, -0.083)], 0.0026, 4, closed=True)
    p.screws("steel", [(s * 0.13, -0.036, z + t * 0.035) for s in (-1, 1) for t in (-1, 1)], (0, -1, 0), 0.006)
    # Conduit coming down from the ceiling.
    p.tube("iron", [(0.02, -0.012, z + 0.08), (0.02, -0.012, 3.34)], 0.009, 7)
    p.rod("iron", 0.013, 0.03, (0.02, -0.012, z + 0.075), sides=8)
    for h in (2.72, 3.1):
        p.box("iron", (0.05, 0.004, 0.014), (0.02, -0.022, h), b=0)
    return p.done(0.25)


PROPS = {"lamp-tube": lamp_tube, "lamp-tube-hanging": lamp_tube_hanging, "lamp-emergency": lamp_emergency, "lamp-cage": lamp_cage}
