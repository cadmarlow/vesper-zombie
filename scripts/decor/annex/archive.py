# What the doctors kept: specimens in jars, and the files of those they came
# from, thrown on the floor with their photographs.
import bmesh, math, random
from mathutils import Vector, noise
import forge as f
import parts as P
import bits as B
import stock as S
import cloth as C
import heap as H
from office import drawer_front
from parts import Prop, rnd
from wreck import folder, scatter

NEEDS = ("office", "heap", "wreck")
P.PALETTE.update({
    # Formalin turned to tea: light dies in it.
    "plastic.brine": ((0.46, 0.28, 0.080), 0.22, 0.5),
    "plastic.spill": ((0.185, 0.125, 0.050), 0.05, 0.5),
    "plastic.pale": ((0.50, 0.425, 0.33), 0.34, 0.5),
    "plastic.liver": ((0.225, 0.105, 0.070), 0.34, 0.5),
    "plastic.iris": ((0.13, 0.20, 0.23), 0.15, 0.5),
    "paper.photo": ((0.115, 0.105, 0.095), 0.6, 0.4),
    "paper.coat": ((0.27, 0.25, 0.225), 0.6, 0.4),
    "paper.face": ((0.56, 0.51, 0.44), 0.6, 0.4),
})


def clear_view(p, ao):
    """`p.done`, with the glass set aside: the bake takes it for a wall, and
    what stands behind it would be black."""
    panes = [ob for ob in p.parts if ob.data.materials[0].name.split(".")[0] == "glass"]
    p.parts = [ob for ob in p.parts if ob not in panes]
    solid, glass = p.done(ao), P.join(panes, "glass")
    layer = glass.data.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    layer.data.foreach_set("color", (1.0, 0.0, 0.0, 0.0) * len(layer.data))
    glass.data.color_attributes.active_color = layer
    return f.join([solid, glass], p.name)


def arc(slot, profile, a0, a1, sides, inward=False):
    """Part of a turned shape, from one bearing to another (270: the room)."""
    ob = P.turn(slot, profile, sides, rot=(0, 0, a0), arc=a1 - a0, smooth=50)
    return P.outward(ob, (0, -1, 0)) if inward else ob


# ------------------------------------------------------------------- specimens
def upright_hand(side="L", triangles=360):
    """Hand cut at the wrist, fingers up, its lowest point at the origin."""
    up = Vector((0, 0, 1))
    ob = C.limb([f"Bip01 {side} Hand", f"Bip01 {side} Finger"], {f"Bip01 {side} {b}": up for b in ("UpperArm", "Forearm", "Hand")}, triangles=triangles)
    ob.data.materials[0] = P.M("plastic.skin")
    P.grain_uv(ob)
    co = [v.co for v in ob.data.vertices]
    low = min(q.z for q in co)
    wrist = [q for q in co if q.z < low + 0.03]
    c = sum(wrist, Vector()) / len(wrist)
    f.place(ob, (-c.x, -c.y, -low))
    P.bloody(ob, lambda v: 0.75 * max(0.0, 1 - v.z / 0.022))
    return ob


def flayed():
    """A face, without what was behind it, looking at the room. Its middle is
    at the origin."""
    names = [str(n) for n in C._rig("Sports_Male_04")["names"]]
    head = names[names.index("Bip01 Head"):names.index("Bip01 L Clavicle")]
    ob = C.limb([n for n in head if not n.endswith("Eye")], {"Bip01 Head": (0, 0, 0), "Bip01 MJaw": (5, 0, 0)}, triangles=0)
    P.grain_uv(ob)
    nose = max((v.co for v in ob.data.vertices), key=lambda q: q.z).copy()

    def kept(c):
        d = c - nose
        ragged = 0.010 * noise.noise(c * 45)
        return d.z > -0.070 + ragged and -0.085 + ragged < d.y < 0.088 + ragged
    C.tear(ob, lambda c: not kept(c), 6)
    ob.data.materials[0] = P.M("plastic.skin")
    f.place(ob, tuple(-nose))
    f.place(ob, (0, 0, 0), (90, 0, 0))
    C.thin(ob, 420)
    P.sooty(ob, lambda v: 0.35 * max(0.0, 0.3 + noise.noise(v * 30)))
    P.bloody(ob, lambda v: 0.6 * max(0.0, min(1.0, (abs(v.z) - 0.066) / 0.02)))
    return ob


def lumps(slot, balls, voxel, triangles, vessels=()):
    """Organ: balls and vessels melted into one skin."""
    obs = [P.ball(slot, r, at, sides=14) for at, r in balls]
    obs += [P.tube(slot, P.spline([Vector(q) for q in path], 3), r, 8, ends=True) for path, r in vessels]
    ob = f.join(obs, "organ")
    f.remesh(ob, voxel, 4)
    f.shade(ob, 180)
    return C.thin(P.grain_uv(ob), triangles)


def heart():
    return lumps("plastic.liver", [((0.000, 0, 0.052), 0.035), ((0.013, -0.004, 0.040), 0.031), ((0.010, -0.006, 0.022), 0.020), ((0.013, -0.006, 0.010), 0.010), ((-0.021, 0.004, 0.076), 0.019), ((0.022, 0.006, 0.074), 0.018)],
                 0.0042, 330, [([(0.004, 0, 0.078), (0.004, 0.002, 0.104), (-0.016, 0.004, 0.112), (-0.026, 0.006, 0.098)], 0.0095), ([(-0.010, -0.010, 0.074), (0.012, -0.012, 0.096), (0.032, -0.004, 0.094)], 0.0085), ([(-0.026, 0.006, 0.080), (-0.028, 0.008, 0.108)], 0.0070)])


def brain():
    ob = P.ball("plastic.pale", 0.054, (0, 0, 0), sides=52)

    def gyri(v):
        n = v.normalized()
        q = n * 5.2 + noise.noise_vector(n * 3.1) * 0.9
        ridge = abs(noise.noise(q)) ** 0.6
        split = math.exp(-(n.x / 0.07) ** 2) * max(0.0, n.z + 0.35)
        k = 1 - 0.115 * (1 - min(1, ridge * 2.0)) - 0.20 * split
        return Vector((v.x * 0.94 * k, v.y * 1.20 * k, v.z * (0.84 if v.z > 0 else 0.66) * k))
    P.warp(ob, gyri)
    P.sooty(ob, lambda v: 0.7 * max(0.0, 1 - 12 * abs(noise.noise(v.normalized() * 5.2 + noise.noise_vector(v.normalized() * 3.1) * 0.9))))
    f.shade(ob, 180)
    return C.thin(ob, 460)


def eye(p, at, r=0.0150):
    x, y, z = at
    p.ball("ceramic.white", r, at, 12)
    for slot, k, lift in (("plastic.iris", 0.50, 0.873), ("plastic.black", 0.23, 0.945)):
        p.turn(slot, [(r * k, 0), (r * k * 0.7, r * 0.07), (0, r * 0.10)], 10, (x, y - r * lift, z), (90, 0, 0), 70)
    path = P.spline([Vector((x, y + r * 0.9, z)), Vector((x + 0.004, y + r * 1.5, z - 0.006)), Vector((x + 0.010, y + 0.012, z - 0.026)), Vector((x + 0.002, y + 0.006, z - 0.044))], 3)
    p.tube("plastic.liver", path, 0.0024, 5, ends=True)
    P.bloody(p.parts[-4], lambda v: 0.55 * max(0.0, (v.y - y) / r))


def jaw(p, at):
    """Lower jaw with what is left of its teeth."""
    x, y, z = at
    bow = lambda t: Vector((0.030 * math.sin(t), -0.034 * math.cos(t) + 0.012 * abs(t), 0))
    span = [math.radians(-105 + 210 * i / 14) for i in range(15)]
    p.add(P.worn(P.tube("plastic.pale", [Vector(at) + bow(t) + Vector((0, 0, 0.004 * abs(t) ** 2)) for t in span], 0.0085, 6, ends=True), 0.0))
    for i, t in enumerate(span[1:-1]):
        if i in (3, 9):
            continue
        q = Vector(at) + bow(t)
        front = abs(t) < 0.8
        p.box("bone", (0.0062 if front else 0.0090, 0.0052 if front else 0.0085, 0.0125 if front else 0.0095), (q.x, q.y, q.z + 0.0115 + 0.004 * t * t + rnd(-1, 1) * 0.001), (rnd(-6, 6), rnd(-6, 6), math.degrees(t)), b=0)


def gut(r, h):
    """Intestine packed in a jar."""
    path = []
    for i in range(34):
        a = i * 1.04 + 0.5 * math.sin(i * 0.7)
        k = r * (0.42 + 0.48 * abs(math.sin(i * 0.41 + 0.6)))
        path.append(Vector((k * math.cos(a), k * math.sin(a), 0.016 + (h - 0.032) * i / 33 + 0.008 * math.sin(i * 1.9))))
    return P.bloody(P.tube("plastic.pale", path, 0.0125, 5, scales=[1 + 0.16 * math.sin(i * 2.3) for i in range(34)], ends=True), lambda v: 0.45 * max(0.0, noise.noise(v * 26)))


def jar(p, at, r, h, level=0.80, lid="plastic.black", tag=1, turn=0, inside=None):
    """Specimen jar. The liquid is a murky wall across the middle, and what
    floats comes out of it: only the glass veils it. `inside(p)` stands at the
    bottom of the jar."""
    n = 12 if r > 0.05 else 9
    with p.move(at, (0, 0, turn)):
        p.add(arc("glass", [(r * 0.93, 0.002), (r, 0.010), (r, h * 0.80), (r * 0.90, h * 0.885), (r * 0.80, h * 0.925), (r * 0.80, h * 0.985)], 160, 380, n))
        z = h * level
        back = arc("plastic.brine", [(r * 0.90, 0.004), (r * 0.955, 0.014), (r * 0.955, z)], -6, 186, n - 2, inward=True)
        P.warp(back, lambda v: Vector((v.x, v.y * (0.3 if v.y > 0 else 1.0), v.z)))
        P.sooty(back, lambda v: 0.8 * max(0.0, 1 - v.z / (h * 0.25)) + 0.35 * max(0.0, noise.noise(v * 22)))
        p.add(back)
        p.add(P.outward(P.turn("plastic.brine", [(r * 0.955, z + 0.0022), (r * 0.84, z), (0, z)], n), (0, 0, 1)))
        # Scum that settled over the years.
        p.add(P.sooty(P.outward(P.turn("plastic.brine", [(r * 0.94, 0.010), (r * 0.5, 0.017), (0, 0.015)], 8), (0, 0, 1)), lambda v: 0.9))
        if lid == "linen":
            # Bladder skin tied over the neck.
            ob = p.turn("linen", [(r * 0.98, h * 0.915), (r * 0.86, h * 0.945), (r * 0.85, h), (r * 0.62, h + 0.007), (0, h + 0.004)], n, smooth=70)
            P.warp(ob, lambda v: Vector((v.x * (1 + 0.05 * math.sin(9 * math.atan2(v.y, v.x))), v.y * (1 + 0.05 * math.sin(9 * math.atan2(v.y, v.x))), v.z)) if v.z < h * 0.93 else v)
            p.tube("burlap", [(r * 0.875 * math.cos(q), r * 0.875 * math.sin(q), h * 0.955) for q in [math.tau * i / n for i in range(n)]], 0.0022, 4, closed=True)
        elif lid:
            p.turn(lid, [(r * 0.90, h * 0.955), (r * 0.92, h * 0.965), (r * 0.92, h + 0.014), (r * 0.86, h + 0.020), (0, h + 0.021)], n, smooth=40)
        if inside:
            inside(p)
    if tag:
        # Gummed label, curved with the glass.
        w, z0, z1 = min(0.42, 0.030 / r), h * 0.30 - 0.021, h * 0.30 + 0.021
        band = lambda slot, a0, a1, lo, hi, lift, m: P.outward(P.turn(slot, [(r + lift, lo), (r + lift, hi)], m, at, (0, 0, 270 + math.degrees(a0)), arc=math.degrees(a1 - a0)), (0, -1, 0))
        p.add(band("paper", -w, w, z0, z1, 0.0008, 3))
        for k in range(2 + tag % 2):
            p.add(band("paper.ink", -w * 0.8, w * rnd(0.2, 0.75), z1 - 0.011 - 0.0095 * k, z1 - 0.0088 - 0.0095 * k, 0.0014, 2))


def murk(slot="plastic.pale", size=0.03, seed=0, flat=(1, 1, 1.2)):
    """Something that nobody can name any more."""
    def put(p):
        ob = P.ball(slot, size, (0, 0, 0), sides=16)
        P.warp(ob, lambda v: Vector((v.x * flat[0], v.y * flat[1], v.z * flat[2])) * (1 + 0.34 * noise.noise(v * 34 + Vector((seed * 5, 0, 0))) + 0.12 * noise.noise(v * 90)) + Vector((0, -size * 0.25, size * flat[2] * 1.1 + 0.012)))
        f.shade(ob, 180)
        p.add(C.thin(ob, 96))
    return put


def inside(ob, at, rot=(0, 0, 0), scale=1.0):
    return lambda p: p.add(f.place(ob, at, rot, scale))


def fitted(ob, r):
    """Moved to the axis and, if it must, made smaller to stay in the glass."""
    for _ in range(40):
        far = max(ob.data.vertices, key=lambda v: v.co.x ** 2 + v.co.y ** 2).co
        P.warp(ob, lambda v, d=Vector((far.x, far.y, 0)) * 0.06: v - d)
    wide = max(math.hypot(v.co.x, v.co.y) for v in ob.data.vertices)
    return f.place(ob, scale=(min(1.0, r / wide),) * 3)


def puddle(p, x, y, rx, ry, seed, slot="plastic.spill"):
    """Film of liquid that ran along the joints of the floor."""
    pts = []
    for i in range(40):
        a = math.tau * i / 40
        k = 1 + 0.45 * noise.noise(Vector((math.cos(a) * 1.5, math.sin(a) * 1.5, seed))) + 0.13 * noise.noise(Vector((math.cos(a) * 3.2, math.sin(a) * 3.2, seed + 7)))
        pts.append(Vector((x + math.cos(a) * rx * k, y + math.sin(a) * ry * k)))
    # Surface tension rounds every corner.
    for _ in range(2):
        pts = [q * 0.5 + (pts[i - 1] + pts[(i + 1) % 40]) * 0.25 for i, q in enumerate(pts)]
    c = Vector((x, y, 0))
    ob = P.loft(slot, [[Vector((*q, 0.0008)) for q in pts], [c + (Vector((*q, 0)) - c) * 0.965 + Vector((0, 0, 0.0026)) for q in pts], [c + (Vector((*q, 0)) - c) * 0.45 + Vector((0, 0, 0.0030)) for q in pts]], start=False, smooth=60)
    return p.add(P.outward(ob, (0, 0, 1)))


def smashed(p, x, y, r, h, seed, turn=0, lying=False):
    """Bottom of a broken jar with its teeth, and shards around."""
    pick = random.Random(seed)
    n = 13
    bm = bmesh.new()
    low = [bm.verts.new((r * math.cos(math.tau * i / n), r * math.sin(math.tau * i / n), 0.006)) for i in range(n)]
    top = [bm.verts.new((r * 1.01 * math.cos(math.tau * i / n), r * 1.01 * math.sin(math.tau * i / n), h * pick.uniform(0.15, 1.0))) for i in range(n)]
    foot = [bm.verts.new((r * 0.9 * math.cos(math.tau * i / n), r * 0.9 * math.sin(math.tau * i / n), 0.001)) for i in range(n)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((low[i], low[j], top[j], top[i]))
        bm.faces.new((foot[i], foot[j], low[j], low[i]))
    bm.faces.new(foot)
    cup = S.raw("glass", bm, 40)
    f.place(cup, (x, y, r if lying else 0.001), (90, 0, turn) if lying else (0, 0, turn))
    p.add(cup)
    for _ in range(9):
        a, d = pick.uniform(0, math.tau), pick.uniform(1.15, 2.7) * r
        size = pick.uniform(0.014, 0.042)
        out = [(size * pick.uniform(0.5, 1) * math.cos(b), size * pick.uniform(0.4, 0.8) * math.sin(b)) for b in sorted(pick.uniform(0, math.tau) for _ in range(4))]
        if abs(S.area(out)) < 0.00012:
            continue
        ob = P.plate("glass", out if S.area(out) > 0 else out[::-1], 0.003, b=0)
        p.add(f.place(ob, (x + d * math.cos(a), y + d * math.sin(a), 0.0065 + 0.004 * pick.random()), (90 + pick.uniform(-9, 9), pick.uniform(-9, 9), pick.uniform(0, 360))))


def jars_shelf():
    """Collection of the pathology room, on its own shelf of varnished wood."""
    p = Prop("jars-shelf", "wall")
    w, d, h = 1.0, 0.34, 1.88
    for s in (-1, 1):
        side = p.box("varnish", (0.024, d, h - 0.03), (s * (w / 2 - 0.012), -d / 2, (h - 0.03) / 2), b=0.003, segments=1, long=2, cell=0.3)
        P.sooty(side, S.damp(0.24, s + 3))
    p.box("painted.cream", (w - 0.048, 0.008, h - 0.12), (0, -0.005, h / 2 + 0.03), b=0, long=2, cell=0.24)
    p.box("varnish", (w + 0.05, d + 0.030, 0.026), (0, -d / 2 - 0.012, h - 0.013), b=0.007, long=0)
    p.sweep("varnish", [(-w / 2 - 0.002, -0.004, h - 0.026), (-w / 2 - 0.002, -d - 0.002, h - 0.026), (w / 2 + 0.002, -d - 0.002, h - 0.026), (w / 2 + 0.002, -0.004, h - 0.026)], [(0, 0), (-0.034, 0), (-0.026, -0.006), (-0.010, -0.016), (0, -0.020)], up=(0, 0, 1), smooth=40)
    p.box("varnish", (w - 0.048, 0.020, 0.072), (0, -d + 0.022, 0.040), b=0.003, segments=1, long=0)
    levels = (0.090, 0.470, 0.860, 1.220, 1.560)
    for k, z in enumerate(levels):
        # The second board has left its peg on the right.
        with p.move((-w / 2 + 0.024, 0, z), (0, 2.6 if k == 1 else 0, 0)):
            p.box("varnish", (w - 0.050, d - 0.016, 0.022), ((w - 0.048) / 2, -d / 2 - 0.002, -0.011), b=0.003, segments=1, long=0)
            p.box("varnish", (w - 0.050, 0.010, 0.026), ((w - 0.048) / 2, -d + 0.004, 0.006), b=0.002, segments=1, long=0)
    on = lambda k, x, y=-0.17: (x, y, levels[k] + 0.0006 - (0.0454 * (x + w / 2 - 0.024) if k == 1 else 0))
    # At the height of the eyes: what people come to look at.
    jar(p, on(4, -0.365), 0.050, 0.165, 0.78, "linen", 1, 12, murk("plastic.liver", 0.028, 2))
    jar(p, on(4, -0.235, -0.150), 0.037, 0.135, 0.74, "plastic.black", 1, -8, lambda q: eye(q, (0.001, -0.014, 0.052)))
    jar(p, on(4, -0.105, -0.200), 0.044, 0.185, 0.82, "linen", 0, 30, murk("plastic.pale", 0.024, 7, (0.9, 0.9, 2.0)))
    x = 0.0
    for t, card in ((0.030, "paper.slate"), (0.022, "paper.kraft"), (0.026, "paper.buff")):
        with p.move(on(4, x, -0.285)):
            S.dossier(p, t, rnd(0.20, 0.25), 0.18, card)
        x += t + 0.001
    jar(p, on(4, 0.170, -0.160), 0.055, 0.200, 0.80, "steel", 1, -20, murk("plastic.liver", 0.034, 4, (1, 0.9, 1.5)))
    B.bottle(p, on(4, 0.290, -0.150), 0.024, 0.115, "glass.amber", sides=8)
    B.bottle(p, on(4, 0.352, -0.205), 0.020, 0.090, "glass.amber", sides=7)
    B.bottle(p, on(4, 0.400, -0.120), 0.028, 0.140, "glass.amber", sides=8)
    # The hand: its fingers touch the glass.
    jar(p, on(3, -0.355), 0.072, 0.205, 0.84, "linen", 1, 10, inside(brain(), (0, -0.006, 0.070), (12, 0, 24), 0.98))
    jar(p, on(3, -0.135, -0.185), 0.066, 0.288, 0.86, "plastic.black", 1, 0, inside(fitted(upright_hand(), 0.060), (0, 0, 0.016), (0, 0, 205)))
    jar(p, on(3, 0.050, -0.165), 0.052, 0.150, 0.72, "steel", 1, 25, lambda q: jaw(q, (0, 0.004, 0.044)))
    jar(p, on(3, 0.205, -0.180), 0.060, 0.215, 0.80, "linen", 1, -14, inside(heart(), (0, -0.006, 0.040), (0, 0, 25), 1.05))
    jar(p, on(3, 0.365, -0.170), 0.058, 0.190, 0.83, "plastic.black", 0, 8, murk("plastic.pale", 0.035, 9, (1, 0.9, 1.35)))
    # The face, one shelf lower: one has to bend to meet it.
    jar(p, on(2, -0.285, -0.180), 0.098, 0.312, 0.88, "steel", 1, 0, inside(flayed(), (0.002, -0.071, 0.142), (4, 3, 6), 0.96))
    jar(p, on(2, -0.040, -0.165), 0.078, 0.270, 0.82, "linen", 1, 15, lambda q: q.add(gut(0.064, 0.205)))
    jar(p, on(2, 0.165, -0.185), 0.070, 0.235, 0.70, "plastic.black", 1, -10, murk("plastic.liver", 0.044, 12, (1, 0.9, 1.25)))
    jar(p, on(2, 0.350, -0.160), 0.075, 0.255, 0.85, "linen", 0, 0, murk("plastic.pale", 0.046, 15, (0.9, 0.8, 1.6)))
    # Below, the large ones, that slid with their board.
    jar(p, on(1, -0.330, -0.175), 0.092, 0.280, 0.55, "linen", 1, 0, murk("plastic.liver", 0.050, 18, (1.1, 0.9, 0.9)))
    jar(p, on(1, 0.255, -0.180), 0.088, 0.265, 0.80, "steel", 1, 12, murk("plastic.pale", 0.054, 21, (1, 0.8, 1.3)))
    jar(p, on(1, 0.405, -0.130), 0.056, 0.200, 0.76, "plastic.black", 0, 0, murk("plastic.liver", 0.034, 23))
    S.carton(p, (-0.260, -0.165, levels[0] + 0.001), (0.34, 0.27, 0.22), 4, crush=0.03, seed=5)
    jar(p, on(0, 0.070, -0.160), 0.085, 0.290, 0.62, "steel", 1, 0, murk("plastic.liver", 0.052, 27, (1, 0.9, 1.1)))
    jar(p, on(0, 0.300, -0.190), 0.094, 0.300, 0.84, "linen", 1, -16, murk("plastic.pale", 0.060, 29, (1, 0.8, 1.5)))
    # Two of them came down with the board.
    puddle(p, 0.215, -0.600, 0.25, 0.17, 3)
    puddle(p, -0.215, -0.500, 0.15, 0.11, 8)
    smashed(p, 0.330, -0.560, 0.070, 0.075, 4, 20)
    smashed(p, -0.250, -0.505, 0.058, 0.090, 9, 70, lying=True)
    lost = upright_hand("R")
    f.place(lost, (0, 0, 0), (-93, 0, 0))
    f.place(lost, (0, 0, 0), (0, 0, 152))
    low = min(v.co.z for v in lost.data.vertices)
    p.add(f.place(lost, (0.085, -0.555, 0.002 - low)))
    liver = lumps("plastic.liver", [((0, 0, 0.018), 0.030), ((0.034, 0.008, 0.015), 0.025), ((0.060, 0.004, 0.011), 0.016), ((-0.018, -0.016, 0.013), 0.019)], 0.005, 190)
    p.add(P.bloody(f.place(liver, (-0.170, -0.560, -0.002), (0, 0, 40)), lambda v: 0.5))
    return clear_view(p, 0.35)


# ----------------------------------------------------------------------- files
def photograph(p, ground, x, y, turn, pick, blind=False):
    """Print of a patient: a white border, a dark wall, somebody who looks at
    the lens. `blind`: the eyes were scratched out."""
    w, h = 0.105, 0.145
    card = S.marks("paper", [((0, 0, 0), (w / 2, 0, 0), (0, h / 2, 0))])
    group = [card, S.marks("paper.photo", [((0, 0.003, 0.0004), (w / 2 - 0.006, 0, 0), (0, h / 2 - 0.009, 0))])]

    def shape(slot, pts, z):
        bm = bmesh.new()
        bm.faces.new([bm.verts.new((a, b, z)) for a, b in pts])
        ob = S.raw(slot, bm)
        group.append(P.outward(ob, (0, 0, 1)))
    lean, wide = pick.uniform(-0.004, 0.004), pick.uniform(0.0135, 0.0165)
    floor = -h / 2 + 0.012
    shape("paper.coat", [(-0.043, floor), (0.043, floor), (0.041, -0.036), (0.030, -0.022), (0.010, -0.014), (-0.010, -0.014), (-0.030, -0.022), (-0.041, -0.036)], 0.0007)
    oval = [(lean + wide * math.cos(a), 0.012 + 0.0225 * math.sin(a) * (1.0 if math.sin(a) > 0 else 1.15)) for a in [math.tau * i / 12 for i in range(12)]]
    shape("paper.face", oval, 0.0010)
    shape("paper.photo", [(lean - wide * 1.08, 0.016), (lean - wide * 0.7, 0.024), (lean + wide * 0.5, 0.0265), (lean + wide * 1.08, 0.016), (lean + wide * 1.02, 0.031), (lean, 0.0385), (lean - wide * 1.02, 0.031)], 0.0012)
    marks = [((lean + s * wide * 0.42, 0.0135, 0.0013), (0.0032, 0, 0), (0, 0.0015, 0)) for s in (-1, 1)]
    marks.append(((lean, -0.0025, 0.0013), (0.0048, 0.0002, 0), (0, 0.0009, 0)))
    group.append(S.marks("paper.dark", marks))
    if blind:
        cuts = []
        for k in range(7):
            a = math.radians(pick.uniform(-24, 24))
            c = Vector((lean + pick.uniform(-0.004, 0.004), 0.0135 + pick.uniform(-0.0035, 0.0035), 0.0016 + 0.0001 * k))
            cuts.append((c, Vector((math.cos(a), math.sin(a), 0)) * pick.uniform(0.012, 0.021), Vector((-math.sin(a), math.cos(a), 0)) * 0.0006))
        group.append(S.marks("paper", cuts))
    H.rest(p, ground, group, x, y, turn, 3)


def bundle(p, ground, x, y, turn, t, card, tilt=6):
    """Closed file, thick with pages, that slid off the heap."""
    q = Prop("file")
    S.dossier(q, t, 0.315, 0.235, card, spine=False)
    for ob in q.parts:
        f.place(ob, (0, 0, 0), (0, 90, 0))
        f.place(ob, (-0.157, -0.118, t / 2))
    H.rest(p, ground, q.parts, x, y, turn, tilt)


def files_spilled():
    """A drawer of patients, emptied on the floor by someone who was looking
    for a name."""
    p = Prop("files-spilled")
    pick = random.Random(77)
    ground = H.Ground()
    # The drawer on its side, against the heap.
    first = len(p.parts)
    dw, dd, dh, t = 0.385, 0.54, 0.245, 0.0022
    drawer_front(p, 0.405, 0.280, "painted.cream", (0, -dd / 2 - 0.018, 0.015), sheet="ceramic.sand")
    for s in (-1, 1):
        p.box("painted.cream", (t, dd, dh), (s * dw / 2, 0, 0), b=0, long=1, cell=0.2)
        p.box("steel", (0.010, dd, 0.026), (s * (dw / 2 + 0.006), 0, 0.02), b=0.002, segments=1, long=1)
    p.box("painted.cream", (dw, dd, t), (0, 0, -dh / 2), b=0, long=1, cell=0.2)
    p.box("painted.cream", (dw, t, dh * 0.8), (0, dd / 2, -dh * 0.1), b=0)
    drawer = p.parts[first:]
    for ob in drawer:
        f.place(ob, (0, 0, 0), (0, -88, 0))
        f.place(ob, (0, 0, 0), (0, 0, -52))
    low = min(v.co.z for ob in drawer for v in ob.data.vertices)
    for ob in drawer:
        f.place(ob, (0.10, 0.44, -low))
    ground.press(*drawer)
    paper = len(p.parts)
    pool = P.blot((-0.30, -0.26, 0), 0.17, 6, 0.35, 9.0)
    scatter(p, ground, pick, 9, 0.62, (2, 5), pool)
    cards = ("paper.buff", "paper.kraft", "paper.sage", "paper.buff", "paper.rose", "paper.blue", "paper.buff")
    # The avalanche: thick near the drawer, single files further out.
    for k, (x, y, turn) in enumerate(((0.02, 0.10, 34), (-0.14, 0.20, 72), (0.20, 0.04, 8), (-0.02, -0.02, 118), (0.12, 0.16, 58), (-0.24, 0.04, 20), (0.05, 0.07, 88))):
        bundle(p, ground, x + pick.uniform(-0.02, 0.02), y, turn, pick.uniform(0.010, 0.026), cards[k])
    folder(p, ground, -0.26, -0.22, 24)
    folder(p, ground, 0.34, -0.20, -38, "paper.sage", 4)
    scatter(p, ground, pick, 9, 0.52, (0, 3, 7), pool, ("paper", "paper", "paper.rose"))
    H.flatten(p.parts[paper:], 0.10)
    ground = H.Ground().press(*p.parts)
    for k, (x, y, turn) in enumerate(((-0.05, -0.30, 14), (0.11, -0.21, -22), (-0.40, -0.06, 41), (0.02, -0.08, -8), (0.40, 0.02, 63), (0.24, -0.42, 171), (-0.18, -0.46, -35), (-0.31, 0.24, 100), (0.52, -0.26, 12))):
        photograph(p, ground, x, y, turn, pick, k in (0, 1, 3, 6))
    return p.done(0.14)


PROPS = {"jars-shelf": jars_shelf, "files-spilled": files_spilled}
