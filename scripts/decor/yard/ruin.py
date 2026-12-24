# What came down from the vaults: heaps of dressed stone, single blocks, burnt
# timbers and a whole truss of the roof.
import math, random
import numpy as np
from mathutils import Vector, noise
import clay
import forge as f
import stone
from burial import Heap, nail
from carving import bundle, frond
from craft import M, TAU, Skin, close, done, engrave, grimed, rand, settle, soak
from joinery import beam
from stone import build, gather, tint_faces, uv_box, uv_grain

NEEDS = ("burial", "fabric", "plants")
BORROWS = ("joinery", "carving", "bodies", "bones", "light")
stone.PALETTE.update({
    "limestone.fallen": ((0.2, 0.194, 0.178), 0.95, 1.6),
    "limestone.scorched": ((0.085, 0.079, 0.072), 0.95, 1.6),
    "limestone.tile": ((0.06, 0.064, 0.072), 0.8, 1.6),
    "plaster.dust": ((0.12, 0.113, 0.1), 1.0, 2.0),
    "limestone.gravel": ((0.12, 0.115, 0.105), 1.0, 1.0),
    "oldwood.char": ((0.013, 0.012, 0.0115), 1.0, 1.0),
    "oldwood.scorched": ((0.075, 0.066, 0.056), 0.95, 1.0),
})
STONE, SOOT = "limestone.fallen", "limestone.scorched"


# --------------------------------------------------------------------- stones
def poly2(x, z, points):
    """Signed distance to a closed outline, negative inside."""
    d, inside = np.full(x.shape, 9.0, dtype=np.float32), np.zeros(x.shape, dtype=bool)
    for (ax, az), (bx, bz) in zip(points, points[1:] + points[:1]):
        ex, ez = bx - ax, bz - az
        t = np.clip(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - ex * t, z - az - ez * t))
        if az != bz:
            inside ^= ((az > z) != (bz > z)) & (x < ex * (z - az) / (bz - az) + ax)
    return np.where(inside, -d, d)


def shattered(shape, half, seed, breaks=1, bites=4, triangles=110, voxel=0.0125, slot=STONE, wear=0.005, angle=27):
    """Fallen stone, centred. shape(p) -> field of the dressed piece; breaks:
    sides lost in the fall, each a rough and slightly hollow fracture."""
    rng = random.Random(seed)
    half = np.array(half, dtype=np.float32)
    g = clay.Grid(tuple(-half - 0.02), tuple(half + 0.02), voxel)
    p = g.p
    d = shape(p)
    for _ in range(breaks):
        n = np.array([rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.8)], dtype=np.float32)
        n[int(np.argmax(half))] *= 1.8
        n /= np.linalg.norm(n)
        reach = float(np.abs(n) @ half) * rng.uniform(0.42, 0.72)
        face = p @ n - reach
        d = np.maximum(d, face + 0.035 * clay.fbm(p * 7, 3, seed + 1) + 0.012 * np.abs(clay.fbm(p * 21, 2, seed + 2)))
    for _ in range(bites):
        c = np.array([rng.uniform(-1, 1) for _ in range(3)]) * half
        k = rng.randrange(3)
        for i in range(3):
            if i != k:
                c[i] = math.copysign(half[i], c[i])
        r = rng.uniform(0.02, 0.06)
        d = np.maximum(d, -(clay.blob(p, tuple(c), (r * 1.3, r, r * 0.8), (rng.uniform(0, 90), 0, rng.uniform(0, 90))) + r * 0.4 * clay.fbm(p * 15, 2, seed + r * 70)))
    d = close(d, p, 0.04, lambda q: wear * clay.fbm(q * 9, 3, seed + 5))
    ob = clay.reduce(clay.crumbs(g.mesh(d, M(slot)), 0.05), triangles, angle=angle)
    return uv_box(tint_faces(grimed(ob, g, d), rng.random() * 0.4))


def ashlar(size, seed, **more):
    half = [q / 2 for q in size]
    return shattered(lambda p: clay.slabbox(p, (0, 0, 0), half, 0.01), half, seed, **more)


# Profiles of the vault and of the cornice, (across, up).
RIB = [(-0.13, -0.17), (-0.13, 0.0), (-0.085, 0.045), (-0.075, 0.09), (-0.098, 0.13), (-0.08, 0.18), (-0.035, 0.205), (0.035, 0.205), (0.08, 0.18), (0.098, 0.13), (0.075, 0.09), (0.085, 0.045), (0.13, 0.0), (0.13, -0.17)]
CORNICE = [(-0.2, -0.17), (0.02, -0.17), (0.03, -0.12), (0.055, -0.105), (0.06, -0.06), (0.1, -0.02), (0.16, 0.0), (0.185, 0.04), (0.17, 0.075), (0.2, 0.09), (0.2, 0.17), (-0.2, 0.17)]


def moulded(profile, length, seed, **more):
    """Length of moulding, its axis along X."""
    w, h = (max(abs(q[i]) for q in profile) for i in (0, 1))
    shape = lambda p: np.maximum(poly2(p[..., 1], p[..., 2], profile), np.abs(p[..., 0]) - length / 2)
    return shattered(shape, (length / 2, w, h), seed, **{"triangles": 260, "wear": 0.005, "angle": 36, **more})


def drum(r, h, seed, triangles=300):
    """Drum of a pier with its four shafts."""
    def shape(p):
        x, y = p[..., 0], p[..., 1]
        d = np.hypot(x, y) - r * 0.82
        for a in range(4):
            c = (r * 0.78 * math.cos(a * TAU / 4), r * 0.78 * math.sin(a * TAU / 4))
            d = np.minimum(d, np.hypot(x - c[0], y - c[1]) - r * 0.27)
        return np.maximum(d, np.abs(p[..., 2]) - h / 2)
    return shattered(shape, (r * 1.06, r * 1.06, h / 2), seed, triangles=triangles, angle=36)


def king(seed=3, triangles=820):
    """Head of a king of the portal: crown, beard, a nose long gone."""
    g = clay.Grid((-0.17, -0.2, -0.24), (0.17, 0.17, 0.24), 0.0072)
    p = g.p
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    d = clay.blob(p, (0, 0, 0.02), (0.108, 0.13, 0.155))
    d = clay.smin(d, clay.blob(p, (0, -0.075, -0.1), (0.075, 0.07, 0.095)), 0.03)
    # Hair in long locks, then the band of the crown and its stumps of leaves.
    hair = clay.blob(p, (0, 0.03, -0.02), (0.135, 0.125, 0.165)) + 0.007 * np.cos(np.arctan2(x, y) * 13 + 3 * np.sin(z * 22))
    d = clay.smin(d, np.maximum(hair, -y - 0.045 - 0.25 * np.abs(x)), 0.012)
    around = np.arctan2(x, -y)
    crown = np.maximum(np.abs(np.hypot(x / 0.94, y) - 0.125) - 0.016, np.abs(z - 0.13) - 0.03 - 0.032 * np.maximum(0, np.cos(around * 5)) * (z > 0.13))
    d = np.minimum(d, crown)
    for e in (-1, 1):
        d = clay.smax(d, -clay.blob(p, (e * 0.044, -0.125, 0.032), (0.03, 0.026, 0.021)), 0.014)
        d = clay.smin(d, clay.blob(p, (e * 0.043, -0.108, 0.029), (0.02, 0.018, 0.013)), 0.006)
        d = clay.smin(d, clay.limb(p, (e * 0.018, -0.128, 0.06), (e * 0.07, -0.108, 0.055), 0.012, 0.009), 0.012)
        d = clay.smin(d, clay.limb(p, (e * 0.008, -0.142, -0.055), (e * 0.052, -0.118, -0.088), 0.013, 0.01), 0.01)
    d = clay.smin(d, clay.limb(p, (0, -0.125, 0.05), (0, -0.142, -0.005), 0.012, 0.018), 0.014)
    d = clay.smax(d, -clay.limb(p, (-0.026, -0.152, -0.068), (0.026, -0.152, -0.068), 0.0065), 0.006)
    beard = clay.blob(p, (0, -0.088, -0.135), (0.07, 0.055, 0.085)) + 0.006 * np.cos(x * 130 + 5 * np.sin(z * 30))
    d = clay.smin(d, beard, 0.012)
    d = np.maximum(d, -clay.blob(p, (0.02, -0.168, 0.0), (0.05, 0.028, 0.04), (0, 25, 0)))
    d = np.maximum(d, -(z + 0.17) + 0.04 * clay.fbm(p * 12, 3, 2) - 0.3 * np.maximum(0, -y - 0.05))
    d = d + 0.004 * clay.fbm(p * 16, 3, seed)
    ob = clay.reduce(clay.crumbs(g.mesh(d, M(STONE)), 0.03), triangles, angle=70)
    return uv_box(grimed(ob, g, d, 0.015, 2.4))


def broken_capital(seed=1, triangles=1000):
    """Crocket capital split down the middle, half of its abacus gone."""
    rng = random.Random(seed)
    g = clay.Grid((-0.34, -0.34, -0.03), (0.34, 0.34, 0.47), 0.0105)
    p = g.p
    z = p[..., 2]
    t = np.clip(z / 0.34, 0, 1)
    d = bundle(p, [(0, 0, 0.15)], np.interp(t, [0, 0.06, 0.09, 0.55, 0.85, 1], [0.035, 0.035, 0.004, 0.012, 0.035, 0.085]))
    for k in range(16):
        tall = k % 2 == 0
        d = frond(p, d, (0, 0), 22.5 * k, 0.15, 0.03, 0.33 if tall else 0.22, 0.075 if tall else 0.085, 0.1 if tall else 0.04, curl=tall and rng.random() > 0.25, seed=rng.random() * 6)
    d = np.maximum(d, np.maximum(-z, z - 0.34))
    slab_ = np.maximum(clay.slabbox(p, (0, 0, 0.39), (0.27, 0.27, 0.05), 0.012), (np.abs(p[..., 0]) + np.abs(p[..., 1]) - 0.44) * 0.7)
    d = np.minimum(d, slab_)
    face = p[..., 1] * 0.95 + p[..., 0] * 0.12 + (z - 0.2) * 0.3 - 0.05
    d = np.maximum(d, face + 0.05 * clay.fbm(p * 6, 3, 5) + 0.014 * np.abs(clay.fbm(p * 20, 2, 9)))
    d = np.maximum(d, -(clay.blob(p, (-0.27, -0.2, 0.41), (0.12, 0.11, 0.09)) + 0.03 * clay.fbm(p * 13, 2, 3)))
    d = close(d, p, 0.03, lambda q: 0.004 * clay.fbm(q * 14, 3, 2))
    ob = clay.reduce(clay.crumbs(g.mesh(d, M(STONE)), 0.05), triangles, angle=58)
    return f.place(uv_box(grimed(ob, g, d, 0.022, 2.0)), (0, 0.05, -0.2))


# ---------------------------------------------------------------------- heaps
def tumbled(name, half, high, loose, seed, still=(), last=(), dust=620, small=16, grit=60, wet=0.4):
    """Heap: the stones really fall, on a bed of mortar and splinters, in a
    well that keeps them together until they rest. still: pieces that lay
    there first. last: pieces too long for the well, already lifted above the
    heap, which come down on it at the end."""
    heap = Heap((half[0] + 0.12, half[1] + 0.12), 0.02, high + 0.3)
    q = np.stack([heap.x, heap.y, 0 * heap.x], axis=-1)
    r = np.hypot(heap.x / half[0], heap.y / half[1]) * 1.16 + 0.35 * clay.fbm(q * 1.6, 2, seed)
    h = high * np.clip(1 - np.abs(r) ** 1.6, 0, 1) + 0.03 * clay.fbm(q * 6, 2, seed + 2) * (r < 0.95)
    bed = heap.mesh(np.clip(h, 0, None) * (r < 1.02), "limestone.gravel", dust, seed, 1.9)
    rng = random.Random(seed)
    loose = [*loose, *(ashlar([rng.uniform(0.1, 0.2), rng.uniform(0.08, 0.15), rng.uniform(0.07, 0.13)], seed + 200 + k, breaks=2, bites=0, triangles=34, voxel=0.0095, slot=SOOT if k % 3 == 0 else STONE) for k in range(small))]
    for k, o in enumerate(loose):
        a, reach = 2.4 * k + seed, 0.62 * math.sqrt(rng.random())
        o.location = (half[0] * reach * math.cos(a), half[1] * reach * math.sin(a), high + 0.3 + 0.17 * k)
        o.rotation_euler = [rng.uniform(-0.5, 0.5), rng.uniform(-0.5, 0.5), rng.uniform(0, TAU)]
    well = f.lathe(M(STONE), [(1, -0.2), (1, 9)], 22, smooth=None)
    f.place(well, scale=(half[0] * 0.9, half[1] * 0.9, 1))
    loose = settle(loose, [bed, well, *still], frames=80 + 5 * len(loose), reach=(half[0] * 1.1, half[1] * 1.1))
    stone.bpy.data.objects.remove(well)
    if last:
        loose += settle(list(last), [bed, *still, *loose], frames=150, reach=(1.6, 1.4))
    chips = []
    for o in splinters(grit, (0.5, 1.15), seed, reach=half):
        c = sum((v.co for v in o.data.vertices), Vector()) / len(o.data.vertices)
        chips.append(f.place(o, (0, 0, heap.at(c.x, c.y))))
    ob = gather([bed, *loose, *still, *chips])
    soak(ob, lambda c: wet * max(0, noise.noise(c * 1.7) + 0.35 - 0.5 * c.z))
    return done(ob, name, ao=0.4, samples=40, wear=0.35, dirt=1.8)


def rest(ob, rot, at, z):
    """Piece of the heap set by hand, its lowest point at height z."""
    f.place(ob, rot=rot)
    return f.place(ob, (*at, z - min(v.co.z for v in ob.data.vertices)))


def rubble_a():
    """Rubble of a bay: ribs, ashlar, a capital in front."""
    random.seed("rubble-a")
    # On its broken side, leaves up, the abacus toward whoever comes.
    head = rest(broken_capital(8), (-74, 9, 238), (-0.42, -0.62), 0.03)
    loose = [ashlar((0.66, 0.4, 0.32), 1), ashlar((0.52, 0.36, 0.3), 2, slot=SOOT), ashlar((0.58, 0.34, 0.34), 4, breaks=2), ashlar((0.6, 0.38, 0.3), 14),
             moulded(RIB, 0.56, 3), ashlar((0.46, 0.38, 0.28), 5, slot=SOOT), ashlar((0.4, 0.3, 0.3), 7, breaks=2), moulded(RIB, 0.44, 6, triangles=220),
             ashlar((0.5, 0.32, 0.26), 9, slot=SOOT), ashlar((0.36, 0.3, 0.24), 10, breaks=2, triangles=70), ashlar((0.42, 0.28, 0.22), 11, breaks=1, triangles=70)]
    return tumbled("rubble-a", (1.25, 0.95), 0.17, loose, 4.0, [head])


def rubble_b():
    """Rubble of a facade: cornice, ashlar, a rib."""
    random.seed("rubble-b")
    loose = [ashlar((0.6, 0.38, 0.3), 22), moulded(CORNICE, 0.66, 21), ashlar((0.5, 0.4, 0.3), 23, breaks=2), ashlar((0.48, 0.3, 0.28), 24, slot=SOOT),
             ashlar((0.42, 0.34, 0.26), 25, breaks=2), moulded(RIB, 0.4, 26, triangles=200), ashlar((0.34, 0.3, 0.22), 27, triangles=70)]
    return tumbled("rubble-b", (1.02, 0.82), 0.15, loose, 9.0, dust=520, small=13, grit=48)


def rubble_c():
    """Choked aisle: a drum of a pier, ribs, a rafter burnt through, the head
    of a king."""
    random.seed("rubble-c")
    # On the back of his neck at the foot of the heap, staring up.
    head = rest(king(), (-47, 17, 14), (0.38, -0.86), 0.02)
    loose = [drum(0.34, 0.46, 41), ashlar((0.74, 0.42, 0.36), 42), ashlar((0.62, 0.4, 0.34), 43, slot=SOOT), ashlar((0.58, 0.44, 0.32), 45, breaks=2), ashlar((0.6, 0.4, 0.36), 54),
             moulded(RIB, 0.7, 44), moulded(CORNICE, 0.5, 46, breaks=2, triangles=230), ashlar((0.54, 0.36, 0.34), 47, slot=SOOT), ashlar((0.5, 0.4, 0.28), 49, breaks=2),
             moulded(RIB, 0.52, 48, triangles=220), ashlar((0.46, 0.34, 0.3), 50, slot=SOOT), ashlar((0.4, 0.32, 0.26), 51, breaks=2), ashlar((0.36, 0.3, 0.24), 52, triangles=70)]
    rafter = charred(1.7, 0.15, 0.16, 7, lambda u: 0.35 + 0.65 * u, 0.15)
    rafter.location, rafter.rotation_euler = (0.2, -0.2, 1.75), (0.2, 0.5, 0.45)
    return tumbled("rubble-c", (1.38, 0.98), 0.3, loose, 14.0, [head], [rafter], dust=640, small=18, grit=64)


# --------------------------------------------------------------- single blocks
def lying(name, ob, rot, extra=(), wet=0.45):
    """One stone at rest on a side, a little dust and splinters round it."""
    f.place(ob, rot=rot)
    f.place(ob, (0, 0, -min(v.co.z for v in ob.data.vertices) - 0.012))
    ob = gather([ob, *extra])
    soak(ob, lambda c: wet * max(0, 1 - c.z / 0.16 + 0.8 * noise.noise(c * 6)))
    return done(ob, name, ao=0.3, samples=40, wear=0.6, dirt=1.4)


def splinters(count, ring, seed, slot=STONE, reach=(1, 1)):
    """Flakes scattered between two radii, on an ellipse of half axes reach."""
    rng = random.Random(seed)
    out = []
    for _ in range(count):
        a, r = rng.uniform(0, TAU), rng.uniform(*ring)
        s = rng.uniform(0.018, 0.05) * (1.8 if rng.random() < 0.15 else 1)
        o = f.box(M(slot), (s * rng.uniform(0.9, 1.9), s * rng.uniform(0.7, 1.2), s * rng.uniform(0.4, 0.8)), b=0)
        for v in o.data.vertices:
            v.co *= rng.uniform(0.55, 1.15)
        f.shade(o, 20)
        f.place(uv_box(tint_faces(o, rng.random() * 0.4)), rot=(rng.uniform(-25, 25), rng.uniform(-25, 25), rng.uniform(0, 360)))
        out.append(f.place(o, (r * reach[0] * math.cos(a), r * reach[1] * math.sin(a), s * 0.12)))
    return out


def block_a():
    """Voussoir of a rib, on its side."""
    random.seed("block-a")
    return lying("block-a", moulded(RIB, 0.62, 61, breaks=1, bites=6, triangles=480, voxel=0.0105), (68, 4, 24), splinters(9, (0.22, 0.46), 1))


def block_b():
    """Quoin with the hole of the lewis that lifted it, and a mason's mark."""
    random.seed("block-b")
    half = (0.4, 0.24, 0.2)
    shape = lambda p: np.maximum(clay.slabbox(p, (0, 0, 0), half, 0.012), -clay.slabbox(p, (0.03, 0, 0.2), (0.055, 0.018, 0.075), 0.004))
    ob = shattered(shape, half, 65, breaks=1, bites=7, triangles=440, voxel=0.0115)
    mark = [([(-0.14, -0.06), (-0.09, 0.05), (-0.04, -0.06)], 0.0055), ([(-0.09, 0.05), (-0.09, -0.1)], 0.0055), ([(-0.125, -0.02), (-0.055, -0.02)], 0.0055)]
    ob = gather([ob, engrave(Skin(ob), [], M(STONE), rakes=mark)])
    piece = ashlar((0.22, 0.17, 0.13), 66, breaks=2, triangles=70)
    f.place(piece, (0.5, -0.17, 0.055), (12, 20, 40))
    return lying("block-b", ob, (3, -5, 12), [piece, *splinters(10, (0.35, 0.6), 2)])


def block_c():
    """Two stones of a cornice that fell together, still held by the mortar."""
    random.seed("block-c")
    a = moulded(CORNICE, 0.4, 71, breaks=0, bites=5, triangles=300, voxel=0.0115)
    b = moulded(CORNICE, 0.34, 72, breaks=1, bites=5, triangles=280, voxel=0.0115)
    f.place(b, (0.375, 0.006, 0.004), (1.5, 0.8, 1.2))
    lime = uv_box(f.rough(f.box(M("plaster.dust"), (0.014, 0.34, 0.3), (0.203, -0.03, 0), b=0), 0.006, 20))
    return lying("block-c", f.place(gather([a, b, lime]), (-0.17, 0, 0)), (-52, 3, -14), splinters(8, (0.26, 0.5), 3))


# --------------------------------------------------------------------- timbers
def charred(length, w, h, seed, burn, check=0.105, sag=0.02, tip=True, twist=2.0, raw="oldwood.dark", coarse=False):
    """Burnt timber along X. burn(u) -> 0..1 from one end to the other. Fire
    cuts wood into checks, small and deep where it burnt longest, and rounds
    the arrises; where it hardly passed the timber is still square."""
    rng = random.Random(seed)
    seen = Vector((seed * 1.7, seed * 0.6, seed))
    stations, x = [], -length / 2
    while x < length / 2 - 0.04:
        stations.append(x)
        b = burn((x + length / 2) / length)
        x += (check * (1.35 - 0.6 * b) if b > 0.02 else 0.5) * rng.uniform(0.6, 1.5)
    stations.append(length / 2)
    # Around the section: three checks on the tall sides, two on the others.
    ring = [(-1, -1), (-0.33, -1), (0.33, -1), (1, -1), (1, 0), (1, 1), (0.33, 1), (-0.33, 1), (-1, 1), (-1, 0)]
    square = {0, 3, 5, 8}
    if coarse:
        ring, square = [(-1, -1), (0, -1), (1, -1), (1, 1), (0, 1), (-1, 1)], {0, 2, 3, 5}
    m, top, low, fire = len(ring), [], [], []
    tongue = [rng.uniform(0.04, 0.3) for _ in ring]
    for i, x in enumerate(stations):
        u = (x + length / 2) / length
        b = burn(u)
        end = i in (0, len(stations) - 1)
        eaten = 1 - 0.34 * max(0, b - 0.3) ** 1.5 - (0.45 if tip and i == len(stations) - 1 else 0)
        a = math.radians(twist) * (u - 0.5)
        row, deep = [], []
        for j, (s, t) in enumerate(ring):
            # (s, t): along the height, across the width.
            z, y = s * h / 2, t * w / 2
            if j not in square:
                if t in (-1, 1) and s not in (-1, 1):
                    z += rng.uniform(-0.38, 0.38) * h / 3 * min(1, b * 3)
                else:
                    y += rng.uniform(-0.25, 0.25) * w / 2 * min(1, b * 3)
            else:
                k = 1 - 0.16 * min(1, max(0, b - 0.1) * 2.2)
                y, z = y * k, z * k
            k = eaten * (1 + 0.1 * b * noise.noise(Vector((x * 3, j * 0.9, 0)) + seen))
            y, z = y * k, z * k
            px = x + (0 if end and not tip else rng.uniform(-0.42, 0.42) * check * min(1, b * 3))
            bend = sag * (1 - (2 * u - 1) ** 2) + 0.03 * noise.noise(Vector((u * 2.2, 0, 0)) + seen)
            p = Vector((px, y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)))
            n = Vector((0, p.y / w, p.z / h)).normalized()
            p.z -= bend
            row.append(p)
            deep.append(p - n * (0.004 + 0.021 * min(1, b * 1.4)) * min(1, b * 6))
        top.append(row)
        low.append(deep)
        fire.append(b)
    verts, faces, tone, joint, kinds = [], [], [], [], []

    def add(points, t, j, k):
        i = len(verts)
        verts.extend(points)
        faces.append(list(range(i, i + len(points))))
        tone.append(t)
        joint.append(j)
        kinds.append(k)

    for i in range(len(stations) - 1):
        b = (fire[i] + fire[i + 1]) / 2
        for j in range(m):
            k = (j + 1) % m
            outer = [low[i][j], low[i][k], low[i + 1][k], low[i + 1][j]]
            if b < tongue[j]:
                add(outer, rng.random() * 0.25 + min(0.5, 4 * b), min(1, 6 * b), 2 if b > 0.25 * tongue[j] else 1)
                continue
            face = [top[i][j], top[i][k], top[i + 1][k], top[i + 1][j]]
            c = sum(face, Vector()) / 4
            lift = (c - Vector((c.x, 0, c.z * 0.0))).normalized() * rng.uniform(-0.007, 0.006)
            gap = 0.8 + 0.08 * (1 - b)
            inner = [c + (p - c) * gap * rng.uniform(0.93, 1.03) + lift for p in face]
            # Little light and no dust on char: its tone stays low.
            add(inner, rng.uniform(0.45, 0.85), 0, 0)
            for q in range(4):
                r = (q + 1) % 4
                add([outer[q], outer[r], inner[r], inner[q]], 0.95, 0.6, 0)
    for row, sign, b in ((low[0], 1, fire[0]), (low[-1], -1, fire[-1])):
        c = sum(row, Vector()) / m
        c.x += -sign * (rng.uniform(0.03, 0.09) if b > 0.4 else 0)
        for j in range(m):
            k = (j + 1) % m
            add([row[k], row[j], c] if sign > 0 else [row[j], row[k], c], 0.2 + 0.3 * rng.random(), 0, 0 if b > 0.12 else 1)
    ob = build(verts, faces, M("oldwood.char"), tone=tone, joint=joint)
    ob.data.materials.append(M(raw))
    ob.data.materials.append(M("oldwood.scorched"))
    for p, k in zip(ob.data.polygons, kinds):
        p.material_index = k
    stone.clean(ob)
    return uv_grain(f.shade(ob, 28), 0)


def ironwork(timber, x):
    """Strap round a timber as the fire left it, held by square bolts."""
    skin, t, wide = Skin(timber), 0.007, 0.055
    mid = sum((skin.cast((x, 0, s), (0, 0, -s))[0] for s in (-1, 1)), Vector()) / 2
    side = [abs((skin.cast((x, s, mid.z), (0, -s, 0))[0] - mid).y) for s in (-1, 1)]
    half, tall = max(side) + 0.004, abs((skin.cast((x, 0, 1), (0, 0, -1))[0] - mid).z) + 0.005
    out = []
    for s in (-1, 1):
        out.append(f.box(M("rust.sheet"), (wide, t, 2 * tall + 2 * t), (x, s * (half + t / 2), mid.z), b=0))
        out.append(f.box(M("rust.sheet"), (wide, 2 * half, t), (x, 0, mid.z + s * (tall + t / 2)), b=0))
        for k in (-1, 1):
            out.append(f.box(M("rust.sheet"), (0.03, 0.016, 0.03), (x, s * (half + 0.012), mid.z + k * tall * 0.54), (0, rand(0, 45), 0), b=0.003, segments=1))
    return [uv_box(tint_faces(o, rand(0, 0.3))) for o in out]


def beam_a():
    """Tie of the roof: one end still sound with its tenon, the other eaten to
    a point."""
    random.seed("beam-a")
    ob = charred(5.2, 0.24, 0.3, 3, lambda u: max(0, min(1, (u - 0.17) * 1.35)), sag=0.05)
    tenon = beam(M("oldwood.dark"), (0.26, 0.07, 0.2), (-2.72, 0, 0.0), b=0.008)
    parts = [ob, tenon, *ironwork(ob, -1.95)]
    for x in (-1.5, -0.7, 0.2):
        parts.append(nail((x, rand(-0.06, 0.06), 0.15), (rand(-0.3, 0.3), rand(-0.2, 0.2), 1), 0.011))
    ob = gather(parts)
    return done(ob, "beam-a", ao=0.12, ground=False, samples=32, wear=0.12)


def beam_b():
    """Rafter burnt through the middle, snapped where it was thinnest."""
    random.seed("beam-b")
    ob = charred(4.3, 0.19, 0.23, 8, lambda u: max(0.0, min(1, 1.15 - abs(u - 0.72) * 2.1)), sag=-0.04, twist=-5)
    parts = [ob]
    for k, x in enumerate((-1.9, -1.45, -1.02, -0.6)):
        # Laths of the covering, nailed across.
        lath = beam(M("oldwood.scorched"), (0.042, rand(0.35, 0.8), 0.018), (x, rand(-0.12, 0.12), 0.128 + 0.02 * (k - 1.5) * 0.4), (rand(-3, 3), rand(-3, 3), rand(-9, 9)), b=0, warp=0.01, cuts=1)
        parts += [lath, nail((x, rand(-0.03, 0.03), 0.142), (0, 0, 1), 0.007)]
    ob = gather(parts)
    return done(ob, "beam-b", ao=0.12, ground=False, samples=32, wear=0.12)


def spanning(a, b, w, h, seed, burn, check=0.2, **more):
    """Timber from a to b in the plane of the truss (XZ)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = charred(d.length, w, h, seed, burn, check, **{"sag": 0.012, "tip": False, "coarse": True, **more})
    return f.place(ob, (a + b) / 2, (0, -math.degrees(math.atan2(d.z, d.x)), 0))


def truss():
    """King-post truss that came down whole and leans on what fell before it."""
    random.seed("truss")
    hot = lambda c, w=1.6, k=1.0: lambda u: max(0.0, min(1, k - abs(u - c) * w))
    parts = []
    # Tie, snapped to the right of the post.
    parts.append(spanning((-2.72, 0, 0.14), (0.95, 0, 0.1), 0.22, 0.27, 11, hot(1.0, 1.25), tip=True))
    parts.append(f.place(spanning((-0.8, 0, 0), (0.8, 0, 0), 0.22, 0.27, 12, hot(0.0, 1.3)), (1.92, 0.1, 0.13), (0, 3, -9)))
    parts.append(spanning((-2.5, 0, 0.27), (-0.07, 0, 1.98), 0.17, 0.21, 13, hot(0.85, 1.35)))
    # The right rafter broke: one half hangs from the post, the other slid.
    parts.append(spanning((0.07, 0, 1.98), (1.18, 0, 1.12), 0.17, 0.21, 14, hot(1.0, 0.95), tip=True))
    parts.append(f.place(spanning((-0.75, 0, 0), (0.75, 0, 0), 0.17, 0.21, 15, hot(0.0, 1.2)), (1.95, -0.3, 0.42), (6, 19, 13)))
    parts.append(spanning((0, 0, 0.2), (0, 0, 2.2), 0.19, 0.19, 16, hot(1.0, 1.1)))
    for s, seed in ((-1, 17), (1, 18)):
        parts.append(spanning((s * 0.08, 0, 0.5), (s * (1.18 if s < 0 else 0.92), 0, 1.13 if s < 0 else 1.22), 0.12, 0.13, seed, hot(0.4, 0.9, 0.8)))
    # Turned pendant under the post.
    parts.append(uv_box(f.lathe(M("oldwood.dark"), [(0, -0.1), (0.05, -0.08), (0.085, -0.02), (0.06, 0.03), (0.095, 0.07), (0.095, 0.12)], 8, (0, 0, 0.12), smooth=30)))
    parts += ironwork(parts[0], -2.05)
    # Purlin and laths still nailed on the left slope, a few slates on them.
    u = Vector((2.43, 0, 1.71)).normalized()
    n = Vector((-u.z, 0, u.x))
    lean = math.degrees(math.atan2(u.z, u.x))
    foot = Vector((-2.5, 0, 0.27))
    for t, half in ((0.95, 0.42), (2.1, 0.5)):
        o = charred(2 * half, 0.13, 0.13, 20 + t, lambda q: 0.25 + 0.75 * q, 0.17, sag=0, tip=True, coarse=True)
        f.place(o, rot=(0, 0, 90))
        parts.append(f.place(f.place(o, rot=(0, -lean, 0)), foot + u * t + n * 0.17 + Vector((0, rand(-0.12, 0.12), 0))))
    for k in range(9):
        t = 0.35 + 0.27 * k
        l = rand(0.5, 0.95)
        o = beam(M("oldwood.scorched" if k % 3 else "oldwood.char"), (0.04, l, 0.017), rot=(0, 0, rand(-6, 6)), b=0, warp=0.012, cuts=1)
        parts.append(f.place(f.place(o, rot=(0, -lean, 0)), foot + u * t + n * 0.247 + Vector((0, rand(-0.12, 0.12), 0))))
        if k in (1, 2, 5):
            for y in ((-0.22, 0.05) if k != 5 else (0.1,)):
                s = slate(k + y)
                parts.append(f.place(f.place(s, rot=(0, -lean + 4, 0)), foot + u * (t - 0.05) + n * 0.262 + Vector((0, y, 0))))
    frame = gather(parts)
    # It leans back on its foot, twisted by the fall.
    f.place(frame, (0, 0, -0.02))
    f.place(frame, rot=(-37, 0, 0))
    f.place(frame, (0, -0.62, 0.05))
    # What holds it up, and what slid off it.
    props_ = []
    for size, at, rot, seed in (((0.6, 0.42, 0.36), (-1.35, 0.42, 0.17), (4, -3, 20), 81), ((0.5, 0.38, 0.3), (-0.78, 0.62, 0.14), (-5, 4, 75), 82), ((0.46, 0.36, 0.32), (-1.1, 0.5, 0.48), (8, 10, 48), 83),
                                ((0.42, 0.32, 0.26), (1.35, 0.35, 0.12), (6, 3, 140), 84), ((0.34, 0.28, 0.22), (0.4, -0.72, 0.1), (3, 9, 30), 85)):
        props_.append(f.place(ashlar(size, seed, triangles=84), at, rot))
    for k in range(9):
        o = slate(k * 3.1)
        props_.append(f.place(o, (rand(-2.3, 2.3), rand(-0.95, 0.9), 0.008 + 0.004 * k), (rand(-7, 7), rand(-7, 7), rand(0, 360))))
    ob = gather([frame, *props_, *splinters(16, (0.3, 0.95), 5), *splinters(14, (0.4, 1.0), 6, "oldwood.char")])
    return done(ob, "truss", ao=0.3, samples=32, wear=0.12)


def slate(seed):
    """Roofing slate with a snapped corner."""
    rng = random.Random(seed)
    w, l = rng.uniform(0.17, 0.21), rng.uniform(0.24, 0.31)
    shape = [(-w / 2, -l / 2), (w / 2, -l / 2 + rng.uniform(0, 0.03)), (w / 2, l / 2 - rng.uniform(0.02, 0.12)), (w / 2 - rng.uniform(0.04, 0.12), l / 2), (-w / 2, l / 2)]
    o = f.place(f.prism(M("limestone.tile"), [(z, x) for x, z in shape], 0.009, b=0), rot=(90, 0, 0))
    return uv_box(tint_faces(o, rng.random() * 0.4))


PROPS = {
    "rubble-a": rubble_a,
    "rubble-b": rubble_b,
    "rubble-c": rubble_c,
    "block-a": block_a,
    "block-b": block_b,
    "block-c": block_c,
    "beam-a": beam_a,
    "beam-b": beam_b,
    "truss": truss,
}
