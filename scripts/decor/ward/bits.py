# Small objects shared by several props: glassware, instruments, paper.
import bmesh, math, random
from mathutils import Vector, noise
import forge as f
import parts as P
from parts import rnd


def bottle(p, at, r=0.03, h=0.12, slot="glass.amber", rot=(0, 0, 0), label=True, cork="rubber", sides=12, neck=0.36):
    """Pharmacy bottle, standing on its base before `rot`."""
    with p.move(at, rot):
        n = r * neck
        p.turn(slot, [(0, 0.002), (r * 0.8, 0), (r, r * 0.12), (r, h * 0.62), (r * 0.86, h * 0.71), (n, h * 0.79), (n, h * 0.93), (n * 1.35, h * 0.94), (n * 1.35, h), (n * 0.7, h)], sides, smooth=50)
        if label:
            p.turn("paper", [(r * 1.012, h * 0.16), (r * 1.012, h * 0.52)], 6, (0, 0, 0), (0, 0, rnd(0, 360)), arc=rnd(130, 190))
        if cork:
            p.rod(cork, n * 1.1, h * 0.09, (0, 0, h * 0.965), sides=8, b=0)


def jar(p, at, r=0.05, h=0.12, slot="glass", filled="linen", lid="steel", sides=14):
    """Cotton jar with a knobbed lid."""
    with p.move(at):
        p.turn(slot, [(0, 0.003), (r * 0.94, 0), (r, 0.006), (r, h)], sides, smooth=50)
        if filled:
            ob = p.turn(filled, [(0, 0.006), (r * 0.9, 0.006), (r * 0.92, h * 0.5), (r * 0.6, h * 0.62), (0, h * 0.58)], 9, smooth=80)
            f.rough(ob, 0.008, 30, rnd(0, 9))
        if lid:
            p.turn(lid, [(r * 1.05, h - 0.008), (r * 1.05, h + 0.004), (r * 0.7, h + 0.014), (r * 0.16, h + 0.018), (r * 0.12, h + 0.026), (r * 0.2, h + 0.034), (0, h + 0.040)], sides, smooth=40)


def bowl(p, at, r=0.12, h=0.06, slot="ceramic.white", rot=(0, 0, 0), sides=18):
    """Enamel basin with its rolled rim."""
    with p.move(at, rot):
        p.turn(slot, [(0, 0), (r * 0.55, 0), (r * 0.82, h * 0.35), (r * 0.95, h * 0.94), (r * 1.06, h * 0.95), (r * 1.06, h), (r * 0.93, h), (r * 0.79, h * 0.38), (r * 0.52, 0.006), (0, 0.004)], sides, smooth=50)


def kidney(p, at, rot=(0, 0, 0), size=0.24, slot="steel", h=0.042, n=20):
    """Kidney dish."""
    def ring(k, z):
        out = []
        for i in range(n):
            a = math.tau * i / n
            x, y = math.cos(a) * 0.5 * k, math.sin(a) * 0.27 * k
            y += 0.16 * (1 - (2 * x) ** 2) * (1.0 if y < 0 else 0.55) - 0.07
            out.append((x * size, y * size, z))
        return out
    bm = bmesh.new()
    loops = [[bm.verts.new(q) for q in ring(k, z)] for k, z in ((0.80, 0), (0.97, h * 0.92), (1.05, h * 0.92), (1.05, h), (0.96, h), (0.79, 0.003))]
    for A, B in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    with p.move(at, rot):
        return p.add(f.from_bm(bm, "kidney", P.M(slot), 50))


def ring_grip(p, at, r=0.0105, slot="steel"):
    p.tube(slot, [(at[0] + math.cos(a) * r, at[1] + math.sin(a) * r * 1.25, at[2]) for a in [math.tau * i / 9 for i in range(9)]], 0.0018, 3, closed=True)


def forceps(p, at, rot=(0, 0, 0), length=0.16, spread=7, jaw=0.32, slot="steel"):
    """Artery forceps or scissors lying flat, tips toward +y."""
    with p.move(at, rot):
        for s in (-1, 1):
            with p.move((0, 0, 0.0022 + 0.0018 * s), (0, 0, s * spread)):
                p.box(slot, (0.0045, length * (1 - jaw), 0.003), (0, -length * (1 - jaw) / 2, 0), b=0)
                p.plate(slot, [(-0.004, 0), (0.004, 0), (0.0035, length * jaw * 0.7), (0.0006, length * jaw)], 0.0028, (0, 0, 0), (-90, 0, 0), b=0)
                ring_grip(p, (s * 0.007, -length * (1 - jaw) - 0.010, 0))
        p.rod(slot, 0.0035, 0.007, (0, 0, -0.001), sides=6, b=0)


def scalpel(p, at, rot=(0, 0, 0), slot="steel"):
    with p.move(at, rot):
        p.box(slot, (0.008, 0.115, 0.003), (0, -0.0575, 0.002), b=0.001, segments=1)
        p.plate(slot, [(-0.003, 0), (0.004, 0), (0.0045, 0.018), (-0.0025, 0.036)], 0.0008, (0, 0, 0.002), (-90, 0, 0), b=0)


def syringe(p, at, rot=(0, 0, 0), size=1.0):
    """Glass and metal syringe lying along y."""
    with p.move(at, rot, size):
        z = 0.012
        p.turn("glass", [(0, 0), (0.0095, 0), (0.0095, 0.085), (0, 0.085)], 8, (0, -0.03, z), (-90, 0, 0))
        p.turn("steel", [(0, -0.004), (0.011, -0.004), (0.011, 0.004), (0, 0.004)], 8, (0, -0.032, z), (-90, 0, 0), 30)
        p.turn("steel", [(0.0105, 0), (0.0105, 0.008), (0.004, 0.012), (0.0035, 0.022), (0, 0.022)], 8, (0, 0.053, z), (-90, 0, 0), 30)
        p.tube("steel", [(0, 0.07, z), (0.001, 0.115, z)], 0.0008, 3)
        p.tube("steel", [(0, 0.0, z), (0, -0.075, z)], 0.003, 5)
        p.rod("steel", 0.0095, 0.003, (0, -0.075, z), (90, 0, 0), 8, b=0)


def sheet_of_paper(p, at, turn, size=(0.21, 0.297), curl=0.02, seed=0, slot="paper", nx=2, ny=3):
    """A page that has been wet and dried: curled corners, two-sided."""
    off = Vector((seed * 1.7, seed * 3.3, 5))
    lift = rnd(0.3, 1.0) * curl
    corner = random.choice(((1, 1), (-1, 1), (1, -1), (-1, -1)))

    def shape(x, y):
        k = max(0.0, (x / size[0] * corner[0] + y / size[1] * corner[1]))
        return (x * (1 - 0.1 * k), y * (1 - 0.1 * k), 0.0015 + lift * k * k * 1.6 + 0.35 * curl * abs(noise.noise(Vector((x * 6, y * 6, 0)) + off)))
    with p.move(at, (0, 0, turn)):
        top = p.grid(slot, *size, nx, ny, shape)
        below = P.grid(slot, *size, nx, ny, lambda x, y: tuple(Vector(shape(x, y)) - Vector((0, 0, 0.0008))))
        below.data.flip_normals()
        p.add(below)
    return top


def book(p, at, turn, size=(0.17, 0.24, 0.035), slot="leather.green", rot=(0, 0)):
    """Register: cloth covers around a block of pages."""
    w, d, t = size
    with p.move(at, (rot[0], rot[1], turn)):
        p.box("paper", (w - 0.008, d - 0.008, t - 0.006), (0.003, 0, t / 2), b=0)
        for z in (0.0015, t - 0.0015):
            p.box(slot, (w, d, 0.003), (0, 0, z), b=0)
        p.box(slot, (0.004, d, t), (-w / 2, 0, t / 2), b=0.0015, segments=1)
