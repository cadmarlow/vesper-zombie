# Boiler room and electricity.
import math
from mathutils import Vector, noise
import forge as f
import parts as P
from parts import Prop, rnd
from technical import flange, gate_valve, gauge, handwheel, jacket, rivets

# Axis of the main switch in the cabinet: the game hangs `breaker-lever` here
# and turns it around x, from -0.75 rad (handle up) to +0.75 (handle down).
AXIS = Vector((0.28, -0.20, 1.25))


def fuse(p, at, r=0.022, h=0.115, slot="ceramic.white", blown=False):
    """Porcelain cartridge between its two brass clips, standing on a panel."""
    x, y, z = at
    for s in (-1, 1):
        p.box("brass", (r * 1.5, 0.034, 0.024), (x, y + 0.012, z + s * (h / 2 + 0.006)), b=0.002, segments=1)
    if blown:
        return
    p.turn(slot, [(0, -h / 2), (r, -h / 2), (r, h / 2), (0, h / 2)], 10, (x, y - 0.012, z), smooth=40)
    for s in (-1, 1):
        p.turn("brass", [(r * 1.04, -0.012), (r * 1.10, -0.010), (r * 1.10, 0.010), (r * 1.04, 0.012)], 10, (x, y - 0.012, z + s * (h / 2 - 0.012)), smooth=30)


def breaker():
    """Main switchboard: slate and porcelain of 1935, wiring of 1970."""
    p = Prop("breaker", "wall")
    c, w, h, d = "plastic.grey", 0.80, 1.90, 0.32
    # Folded carcass, open at the front, on its plinth.
    p.box("painted.dark", (w - 0.03, d - 0.03, 0.10), (0, -d / 2 + 0.010, 0.05), b=0, long=0)
    for s in (-1, 1):
        side = p.box(c, (0.016, d - 0.002, h - 0.10), (s * (w / 2 - 0.008), -d / 2 + 0.001, h / 2 + 0.05), b=0.002, segments=1, cell=0.45, long=2)
        P.sooty(P.wide_uv(side), lambda v: 0.5 * max(0, 1 - (v.z - 0.1) / 0.5) * (0.7 + noise.noise(v * 5)))
        p.box(c, (0.034, 0.014, h - 0.10), (s * (w / 2 - 0.017), -d + 0.007, h / 2 + 0.05), b=0.002, segments=1, long=2)
    for z in (0.108, h - 0.008):
        p.box(c, (w, d - 0.002, 0.016), (0, -d / 2 + 0.001, z), b=0.002, segments=1, long=0)
        p.box(c, (w - 0.07, 0.014, 0.034), (0, -d + 0.007, z + (0.010 if z < 1 else -0.010)), b=0.002, segments=1, long=0)
    p.box("painted.dark", (w - 0.034, 0.010, h - 0.13), (0, -0.007, h / 2 + 0.05), b=0)
    # Marble panel on four studs, scorched where the fuse blew.
    front = -0.115
    slab = p.box("ceramic.white", (0.70, 0.030, 1.14), (0, front + 0.015, 1.265), b=0.004, segments=1, cell=0.16, long=2)
    P.sooty(slab, lambda v: 1.15 * max(0, 1 - Vector((v.x + 0.155, (v.z - 1.33) * 0.62)).length / 0.17) * (0.75 + 0.6 * noise.noise(v * 14)) + 0.16)
    p.screws("brass", [(sx * 0.322, front, z) for sx in (-1, 1) for z in (0.73, 1.80)], (0, -1, 0), 0.012)
    # Meters and pilot lamps, one per phase.
    for x, a in ((-0.235, -118), (-0.055, -96)):
        gauge(p, (x, front - 0.040, 1.695), (0, 0, 0), 0.074, a, "painted.dark", sides=16, ticks=7)
    for i in range(3):
        x = 0.090 + 0.095 * i
        p.turn("steel", [(0.030, 0), (0.030, 0.006), (0.022, 0.014), (0.019, 0.014)], 12, (x, front, 1.720), (90, 0, 0), 40)
        p.turn("bulb", [(0.0195, 0.010), (0.0185, 0.026), (0.011, 0.037), (0, 0.040)], 10, (x, front, 1.720), (90, 0, 0), 70)
        p.box("painted.dark", (0.052, 0.002, 0.015), (x, front - 0.001, 1.672), b=0)
        p.text("paper", "RST"[i], 0.015, (x, front - 0.0022, 1.672), res=1)
    # Copper bars on porcelain, drops to the three main fuses.
    for i in range(3):
        z = 1.555 - 0.034 * i
        p.box("brass", (0.62, 0.006, 0.020), (-0.02, front - 0.040, z), b=0.001, segments=1, long=0)
        x = -0.255 + 0.100 * i
        p.box("brass", (0.018, 0.005, z - 1.405), (x, front - 0.0345, (z + 1.405) / 2), b=0, long=2)
        fuse(p, (x, front - 0.030, 1.330), 0.027, 0.120, blown=i == 1)
        p.box("brass", (0.018, 0.005, 0.155), (x, front - 0.026, 1.185), b=0, long=2)
    for x in (-0.31, 0.27):
        p.turn("ceramic", [(0.015, 0), (0.020, 0.008), (0.013, 0.016), (0.020, 0.024), (0.013, 0.033)], 8, (x, front, 1.521), (90, 0, 0), 60)
    # The blown cartridge, split and black, hangs by one clip.
    with p.move((-0.140, front - 0.052, 1.238), (24, 28, 0)):
        p.turn("leather.char", [(0, -0.055), (0.027, -0.055), (0.027, 0.030), (0.020, 0.052), (0.008, 0.044)], 9, smooth=30)
        p.turn("brass", [(0.028, -0.057), (0.030, -0.055), (0.030, -0.034), (0.028, -0.032)], 9, smooth=30)
    # Main switch: iron box between the arms of the lever, its sector plate.
    y0, y1 = front, AXIS.y - 0.028
    p.box("iron", (0.165, y0 - y1, 0.30), (AXIS.x - 0.110, (y0 + y1) / 2, AXIS.z), b=0.012)
    p.box("iron", (0.125, 0.012, 0.215), (AXIS.x - 0.110, y1 - 0.005, AXIS.z), b=0.005, segments=1)
    p.screws("steel", [(AXIS.x - 0.110 + sx * 0.050, y1 - 0.011, AXIS.z + sz * 0.094) for sx in (-1, 1) for sz in (-1, 1)], (0, -1, 0), 0.008)
    p.plate("painted.yellow", P.rrect(0.080, 0.036, 0.005, 1), 0.002, (AXIS.x - 0.110, y1 - 0.0118, AXIS.z), b=0)
    p.text("painted.dark", "400 V", 0.022, (AXIS.x - 0.110, y1 - 0.0132, AXIS.z - 0.001), res=1)
    p.rod("steel", 0.013, 0.250, (AXIS.x - 0.235, AXIS.y, AXIS.z), (0, 90, 0), 10)
    for x in (AXIS.x + 0.031, AXIS.x - 0.251):
        p.box("iron", (0.012, abs(front - AXIS.y) + 0.022, 0.052), (x, (front + AXIS.y) / 2 - 0.011, AXIS.z), b=0.003, segments=1)
    for z, words, slot in ((AXIS.z + 0.066, "0  ARRÊT", "plastic.red"), (AXIS.z - 0.066, "I  MARCHE", "ceramic.green")):
        p.plate(slot, P.rrect(0.112, 0.032, 0.005, 1), 0.002, (AXIS.x - 0.110, y1 - 0.0118, z), b=0)
        p.text("ceramic.white", words, 0.0165, (AXIS.x - 0.110, y1 - 0.0132, z - 0.0005), res=1)
    # Screw fuses of the outgoing lines, two of them gone.
    for row in range(2):
        z = 0.925 - 0.115 * row
        p.box("plastic.black", (0.62, 0.022, 0.066), (-0.01, front - 0.011, z), b=0.004, segments=1, long=0)
        for i in range(7):
            x = -0.27 + 0.0866 * i
            gone = (row, i) in ((0, 4), (1, 2))
            p.turn("ceramic", [(0.029, 0), (0.029, 0.014), (0.025, 0.018), (0.020, 0.018)] if gone else [(0.029, 0), (0.029, 0.016), (0.024, 0.022), (0.022, 0.040), (0.015, 0.047), (0, 0.047)], 9, (x, front - 0.022, z), (90, 0, 0), 40)
            if gone:
                p.turn("leather.char", [(0.020, 0.018), (0.019, 0.004), (0, 0.004)], 8, (x, front - 0.022, z), (90, 0, 0), 40).data.flip_normals()
            if (i + row) % 3:
                p.box("paper", (0.050, 0.0012, 0.014), (x, front - 0.0006, z - 0.046), (0, rnd(-3, 3), 0), b=0)
    # Lines leaving the panel, gathered, then down through the floor plate.
    for i in range(9):
        x0, x1 = -0.27 + 0.0675 * i, -0.13 + 0.026 * i
        slot = ("rubber", "plastic.black", "linen.webbing", "rubber.red")[(i * 5) % 4]
        bow = 0.02 * math.sin(i * 2.1)
        p.tube(slot, P.spline([(x0, front - 0.006, 0.755), (x0, front - 0.034, 0.700), ((x0 * 2 + x1) / 3 + bow, front - 0.055 - 0.012 * (i % 3), 0.58), (x1, front - 0.03 - 0.020 * (i % 3), 0.42), (x1 + bow, front - 0.018 - 0.018 * (i % 3), 0.115)], 2), 0.0078, 5)
    p.strap("leather.black", [(-0.155, front - 0.010, 0.435), (-0.150, front - 0.092, 0.432), (0.0, front - 0.105, 0.430), (0.105, front - 0.088, 0.428), (0.110, front - 0.008, 0.430)], 0.022, 0.003, up=(-1, 0, 0), smooth=2)
    # One cut long ago, its strands bared, hanging out over the sill.
    end = Vector((0.250, -0.350, 0.290))
    p.tube("rubber", P.spline([(0.255, front - 0.006, 0.752), (0.258, front - 0.05, 0.66), (0.290, -0.215, 0.50), (0.265, -0.300, 0.36), end], 4), 0.010, 6)
    for i in range(6):
        a = math.tau * i / 6
        p.tube("brass", [end + Vector((0, 0, 0.008)), end + Vector((0.004 * math.cos(a), 0.004 * math.sin(a) - 0.004, -0.014)), end + Vector((rnd(0.010, 0.022) * math.cos(a), rnd(0.010, 0.022) * math.sin(a) - 0.012, -rnd(0.030, 0.052)))], 0.0012, 3)
    # Conduits through the roof, back into the wall under the ceiling line.
    for x, r in ((-0.27, 0.021), (-0.19, 0.021), (0.24, 0.028)):
        p.turn("steel", [(r * 1.6, h), (r * 1.6, h + 0.016), (r * 1.15, h + 0.022), (r * 1.15, h + 0.034)], 8, (x, -0.085, 0), smooth=30)
        p.tube("painted.grey", [(x, -0.085, h), (x, -0.085, 2.14), (x, 0.0, 2.14)], r, 9, bend=0.055, steps=3)
    # Door thrown back against the wall: its inside faces the room.
    with p.move((-w / 2 - 0.004, -d - 0.004, 0), (0, 0, -166)):
        lw, lh, lz = 0.775, 1.735, 1.00
        leaf = p.box(c, (lw, 0.014, lh), (lw / 2, 0.007, lz), b=0.003, segments=1, cell=0.42, long=2)
        P.wide_uv(leaf)
        P.dent(leaf, (0.50, 0, 1.42), 0.26, (0, -0.016, 0))
        P.dent(leaf, (0.22, 0, 0.52), 0.20, (0, -0.012, 0))
        for z in (lz - lh / 2 + 0.018, lz + lh / 2 - 0.018, 1.10):
            p.box(c, (lw - 0.02, 0.026, 0.030), (lw / 2, 0.026, z), b=0.002, segments=1, long=0)
        for x in (0.018, lw - 0.018):
            p.box(c, (0.030, 0.026, lh - 0.07), (x, 0.0258, lz), b=0.002, segments=1, long=2)
        # Wiring diagram behind its frame, tray for the papers.
        with p.move((0.40, 0.0150, 1.48), (0, 0, 180)):
            page = P.grid("paper", 0.38, 0.52, 3, 4, lambda x, y: (x, -0.003 - 0.020 * max(0, (x / 0.19 + y / 0.26) - 1.15) ** 2 - 0.0015 * noise.noise(Vector((x * 9, y * 9, 0))), y))
            if page.data.polygons[0].normal.y > 0:
                page.data.flip_normals()
            p.add(page)
            for i in range(5):
                p.box("painted.dark", (0.0022, 0.0006, 0.30 - 0.03 * (i % 3)), (-0.12 + 0.055 * i, -0.0052, 0.01 - 0.012 * (i % 2)), b=0)
                p.box("painted.dark", (0.026, 0.0006, 0.018), (-0.12 + 0.055 * i, -0.0052, 0.05 - 0.05 * (i % 3)), b=0)
            p.box("painted.dark", (0.26, 0.0006, 0.0022), (0, -0.0052, 0.165), b=0)
            p.box("painted.dark", (0.24, 0.0006, 0.0022), (0, -0.0052, -0.150), b=0)
        p.plate(c, [(-0.22, 0), (0.22, 0), (0.22, 0.13), (0.10, 0.13), (0.08, 0.10), (-0.08, 0.10), (-0.10, 0.13), (-0.22, 0.13)], 0.003, (0.39, 0.052, 0.76), (-7, 0, 0), b=0.0008)
        p.box(c, (0.44, 0.040, 0.003), (0.39, 0.034, 0.762), b=0)
        # Lock: rod, cam, handle on the far side.
        p.tube("steel", [(lw - 0.052, 0.046, 0.18), (lw - 0.052, 0.046, 1.82)], 0.006, 6)
        p.box("steel", (0.052, 0.018, 0.085), (lw - 0.052, 0.046, 1.00), b=0.003, segments=1)
        for z in (0.36, 1.62):
            p.box("steel", (0.030, 0.016, 0.022), (lw - 0.052, 0.046, z), b=0.002, segments=1)
        p.plate("painted.yellow", [(-0.10, 0), (0.10, 0), (0, 0.175)], 0.002, (lw / 2, -0.0012, 1.36), b=0)
        p.box("plastic.black", (0.030, 0.030, 0.115), (lw - 0.052, -0.018, 1.00), b=0.006, segments=1)
    for z in (0.32, 1.02, 1.72):
        p.rod("steel", 0.010, 0.085, (-w / 2 - 0.004, -d - 0.004, z - 0.0425), sides=8, b=0.002)
    return p.done(0.4)


def breaker_lever():
    """Throw handle of the main switch. Origin on its axis (x); the arms point
    to the front, the grip passes before the iron box."""
    p = Prop("breaker-lever")
    reach, left = 0.262, -0.220
    for x in (0.0, left):
        p.plate("steel", [(-0.045, -0.016), (0.0, -0.024), (0.040, -0.019), (reach - 0.03, -0.012), (reach + 0.013, -0.013), (reach + 0.018, 0), (reach + 0.013, 0.013), (reach - 0.03, 0.012), (0.040, 0.019), (0.0, 0.024), (-0.045, 0.016)], 0.011, (x, 0, 0), (0, 0, -90), b=0.0025)
        s = 1 if x == 0 else -1
        p.turn("steel", [(0.0, 0.0), (0.021, 0.0), (0.021, 0.008), (0.015, 0.014), (0, 0.014)], 8, (x + s * 0.0055, 0, 0), (0, 90 * s, 0), 30)
    # Grip, red paint gone where every hand closed.
    grip = P.turn("plastic.red", [(0.0, -0.118), (0.013, -0.116), (0.019, -0.104), (0.0205, -0.070), (0.0225, 0.0), (0.0205, 0.070), (0.019, 0.104), (0.013, 0.116), (0.0, 0.118)], 14, (left / 2, -reach, 0), (0, 90, 0), 60)
    P.worn(grip, lambda v: 0.75 * math.exp(-((v.x - left / 2) / 0.045) ** 2))
    p.add(grip)
    for x in (0.0085, left - 0.0085):
        p.turn("steel", [(0.0165, -0.004), (0.0165, 0.004), (0.010, 0.008), (0, 0.008)], 8, (x, -reach, 0), (0, 90 if x > 0 else -90, 0), 30)
    return p.done(0.3, ground=False)


def hoop(r, y, z, n, start=0.0, end=360.0):
    """Points and normals around a horizontal drum along y."""
    return [((r * math.cos(a), y, z + r * math.sin(a)), (math.cos(a), 0, math.sin(a))) for a in [math.radians(start + (end - start) * (i + 0.5) / n) for i in range(n)]]


def fire_door(p, at, w, h, angle=0.0, hinge=-1):
    """Cast door with its air rose, latch and long strap hinges. `at`: centre
    of the closed door, facing -y."""
    with p.move((at[0] + hinge * w / 2, at[1], at[2]), (0, 0, hinge * angle)):
        s = -hinge
        leaf = p.plate("iron", P.rrect(w, h, 0.045, 3, (s * w / 2, 0)), 0.030, b=0.007)
        P.worn(leaf, 0.05)
        p.plate("iron", P.rrect(w - 0.09, h - 0.09, 0.03, 2, (s * w / 2, 0)), 0.014, (0, -0.021, 0), b=0.004)
        for z in (-h * 0.30, h * 0.30):
            p.plate("iron", [(0, -0.022), (s * w * 0.86, -0.011), (s * w * 0.90, 0), (s * w * 0.86, 0.011), (0, 0.022)][::s], 0.013, (0, -0.033, z), b=0.002)
            p.rod("iron", 0.017, 0.075, (0, -0.026, z - 0.0375), sides=8)
            rivets(p, [((s * w * k, -0.040, z), (0, -1, 0)) for k in (0.25, 0.62)], 0.0115)
        p.turn("iron", [(0.066, 0), (0.066, 0.010), (0.054, 0.016), (0, 0.016)], 14, (s * w * 0.50, -0.028, 0), (90, 0, 0), 40)
        for i in range(5):
            a = math.tau * i / 5 + 0.3
            p.box("painted.dark", (0.013, 0.0015, 0.030), (s * w * 0.50 + 0.038 * math.cos(a), -0.0446, 0.038 * math.sin(a)), (0, 90 - math.degrees(a), 0), b=0)
        x = s * (w - 0.045)
        p.tube("steel", [(x, -0.030, 0), (x, -0.066, 0), (x + s * 0.012, -0.076, -0.055), (x + s * 0.018, -0.074, -0.135)], 0.0115, 7, bend=0.02, steps=2)
        p.box("iron", (0.10, 0.018, 0.030), (x + s * 0.030, -0.024, 0), b=0.003, segments=1)


def boiler():
    """Riveted fire-tube boiler of the central heating, out of the steam age:
    two furnaces, one still glowing, lagging torn along the shell."""
    p = Prop("boiler")
    r, z, y0, y1 = 0.67, 1.10, -1.06, 0.98
    soot = lambda v: 0.95 * max(0, 1 - Vector((v.x * 0.8, (v.z - 0.95) * 0.7)).length / 0.75) * (0.6 + 0.7 * noise.noise(v * 4)) + 0.45 * max(0, 0.55 - v.z)
    # Masonry cradle, ash pit in front.
    for y in (-0.62, 0.55):
        cradle = P.plate("concrete.grey", [(-0.60, 0), (0.60, 0), (0.60, 0.72)] + [(q[0], q[1]) for q in P.arc(r + 0.004, -34, -146, 10, (0, z))] + [(-0.60, 0.72)], 0.34, (0, y, 0), b=0.010)
        p.add(P.sooty(cradle, lambda v: 0.10 + 0.45 * noise.noise(v * 5)))
    p.box("concrete.grey", (1.44, 2.46, 0.055), (0, 0.02, 0.0275), b=0.010, segments=1, cell=0.5)
    # Shell: three rings of plate that overlap, riveted.
    n = 26
    ring = lambda rr, y: [Vector((rr * math.cos(math.tau * i / n), y, z + rr * math.sin(math.tau * i / n))) for i in range(n)][::-1]
    cuts = [y0, -0.36, 0.30, y1]
    for k in range(3):
        rr = r + (0.009 if k % 2 == 0 else 0)
        drum = P.loft("iron", [ring(rr, cuts[k] - (0.03 if k % 2 == 0 and k else 0)), ring(rr, (cuts[k] + cuts[k + 1]) / 2), ring(rr, cuts[k + 1] + (0.03 if k % 2 == 0 else 0))], smooth=50)
        P.worn(P.sooty(drum, soot), 0.02)
        p.add(drum)
    # Where the lagging is gone: ragged at the front, fallen in patches.
    hole = lambda c: max(2.5 * (0.10 + 0.24 * noise.noise(Vector((c.x * 4, c.z * 4, 1))) - (c.y + 0.80)), noise.fractal(Vector((c.x * 1.9 + 4, c.y * 1.9, c.z * 1.9)), 1.0, 2.0, 3) - 0.30)
    seams = []
    for y in (y0 + 0.035, -0.36, 0.30):
        for d in (-0.017, 0.017):
            seams += [s for s in hoop(r + 0.009, y + d, z, 34, -30 if d < 0 else -25, 210 if d < 0 else 215) if hole(Vector(s[0])) > -0.05]
    # Dished front plate and its flange.
    face = [(0.0, -0.075), (0.28, -0.070), (0.52, -0.045), (0.625, -0.018), (0.668, 0.012), (0.676, 0.06)]
    head = P.turn("iron", face, 30, (0, y0 - 0.012, z), (-90, 0, 0), 50)
    P.worn(P.sooty(P.outward(head, (0, -1, 0)), soot), 0.03)
    p.add(head)
    seams += [((0.628 * math.cos(a), y0 - 0.033, z + 0.628 * math.sin(a)), (0, -1, 0)) for a in [math.tau * i / 40 for i in range(40)]]
    front = y0 - 0.085
    # Mouths of the two furnaces: cast frames, one door ajar over the embers.
    for s, angle in ((-1, 0), (1, 38)):
        x, zz = s * 0.285, 0.82
        frame = p.plate("iron", P.rrect(0.485, 0.475, 0.06, 3, (x, zz)), 0.075, (0, front - 0.004, 0), b=0.008, holes=[P.rrect(0.370, 0.360, 0.04, 3, (x, zz))] if angle else ())
        P.worn(P.sooty(frame, lambda v: 0.6), 0.05)
        seams += [((x + a * 0.212, front - 0.041, zz + b * 0.207), (0, -1, 0)) for a in (-1, 1) for b in (-1, 1)]
        fire_door(p, (x, front - 0.060, zz), 0.415, 0.405, angle, hinge=s)
        if angle:
            throat = [[Vector((x + (u - x) * k, y, zz + (v - zz) * k)) for u, v in P.rrect(0.370, 0.360, 0.04, 3, (x, zz))] for y, k in ((front - 0.02, 1.0), (front + 0.34, 0.99))]
            tunnel = P.loft("concrete.fire", throat, start=False, end=True, smooth=40)
            P.outward(tunnel, lambda c: Vector((x, front, zz)) - c)
            p.add(P.sooty(tunnel, lambda v: 0.95))
            bed = lambda u, v: (x + u, front + 0.16 + v, zz - 0.135 + 0.030 * noise.noise(Vector((u * 13, v * 13, 2))) + 0.05 * (v + 0.15))
            p.grid("bulb", 0.340, 0.330, 5, 5, bed)
            for i in range(17):
                u, v, rr = rnd(-0.145, 0.145), rnd(-0.145, 0.14), rnd(0.024, 0.042)
                lump = P.ball("leather.char", rr, (0, 0, 0), 5, rnd(0.6, 0.9), (rnd(0, 360), rnd(0, 60), rnd(0, 360)))
                P.warp(lump, lambda q: q * (1 + 0.5 * noise.noise(q * 30 + Vector((i, 0, 0)))))
                p.add(f.place(lump, (x + u, front + 0.16 + v, bed(u, v)[2] + rr * 0.15)))
        # Ash door under each.
        p.plate("iron", P.rrect(0.36, 0.150, 0.02, 2, (x, 0.455)), 0.040, (0, front + 0.030, 0), b=0.006)
        p.tube("steel", [(x - 0.05, front + 0.012, 0.470), (x - 0.05, front - 0.020, 0.470), (x + 0.05, front - 0.020, 0.470), (x + 0.05, front + 0.012, 0.470)], 0.007, 6, bend=0.015, steps=2)
    # Smoke-box door above, on a crossbar with its dog.
    p.turn("iron", [(0.0, 0.062), (0.10, 0.060), (0.195, 0.044), (0.232, 0.018), (0.240, 0.0)], 22, (0, front + 0.028, 1.335), (90, 0, 0), 50)
    p.plate("iron", [(-0.275, -0.020), (0.275, -0.020), (0.275, 0.020), (-0.275, 0.020)], 0.022, (0, front - 0.040, 1.335), b=0.004)
    for s in (-1, 1):
        p.box("iron", (0.045, 0.085, 0.060), (s * 0.268, front + 0.000, 1.335), b=0.005, segments=1)
    handwheel(p, (0, front - 0.085, 1.335), (90, 0, 0), 0.072, "iron", 4)
    # Water gauge glass, pressure gauge, try cocks.
    x = 0.435
    for zz in (1.205, 1.485):
        p.tube("brass", [(x, front + 0.055, zz), (x, front - 0.050, zz)], 0.012, 7)
        p.box("brass", (0.034, 0.034, 0.040), (x, front - 0.052, zz), b=0.004, segments=1)
        p.tube("brass", [(x + 0.012, front - 0.052, zz), (x + 0.060, front - 0.052, zz - 0.010)], 0.005, 5)
    p.tube("glass", [(x, front - 0.052, 1.222), (x, front - 0.052, 1.468)], 0.0085, 8)
    p.tube("ceramic.water", [(x, front - 0.052, 1.224), (x, front - 0.052, 1.292)], 0.0062, 6)
    gauge(p, (-0.02, front - 0.030, 1.735), (6, 0, 0), 0.098, 74, "brass", sides=20)
    p.tube("brass", [(-0.02, front - 0.005, 1.640), (-0.02, front - 0.005, 1.585), (-0.02, front + 0.07, 1.585)], 0.008, 6, bend=0.02, steps=2)
    for i in range(3):
        zz = 1.20 + 0.105 * i
        p.tube("brass", [(-0.43 - 0.014 * i, front + 0.055, zz), (-0.43 - 0.014 * i, front - 0.045, zz), (-0.43 - 0.014 * i, front - 0.055, zz - 0.035)], 0.010, 6)
        p.tube("brass", [(-0.455 - 0.014 * i, front - 0.022, zz + 0.022), (-0.395 - 0.014 * i, front - 0.022, zz + 0.022)], 0.0045, 5)
    # Lagging of the top and flanks.
    def coat(u, v, depth):
        a, rr = math.radians(-22 + 224 * u), r + 0.062 - depth
        return Vector((rr * math.cos(a), -0.80 + 1.74 * v, z + rr * math.sin(a)))
    jacket(p, coat, 78, 46, hole, crust=1200, wool=560, grime=lambda v: 0.65 * max(0, 1 - (v.y + 0.75) / 0.7) + 0.55 * max(0, noise.noise(Vector((v.x * 3, v.y * 3, v.z)))))
    for y in (-0.10, 0.62):
        p.sweep("steel", [((r + 0.086) * math.cos(a), y, z + (r + 0.086) * math.sin(a)) for a in [math.radians(-24 + 228 * i / 18) for i in range(19)]], [(-0.002, -0.020), (0.002, -0.020), (0.002, 0.020), (-0.002, 0.020)], up=(1, 0, 0), smooth=50)
    # On top: manhole, safety valve with its lever and weight, steam main.
    top = z + r
    p.turn("iron", [(0.150, 0.0), (0.150, 0.088), (0.196, 0.088), (0.196, 0.122), (0.185, 0.130), (0, 0.140)], 18, (0, 0.30, top), smooth=40)
    seams += [((0.172 * math.cos(a), 0.30 + 0.172 * math.sin(a), top + 0.130), (0, 0, 1)) for a in [math.tau * i / 10 for i in range(10)]]
    p.turn("iron", [(0.050, -0.05), (0.050, 0.10), (0.082, 0.105), (0.082, 0.130), (0.046, 0.140), (0.040, 0.21), (0.022, 0.225), (0, 0.225)], 12, (0.0, -0.34, top), smooth=40)
    p.box("iron", (0.020, 0.52, 0.030), (0.0, -0.16, top + 0.238), (2.5, 0, 0), b=0.003, segments=1)
    p.turn("iron", [(0, -0.085), (0.062, -0.085), (0.066, -0.078), (0.066, 0.050), (0.058, 0.060), (0, 0.060)], 12, (0.0, 0.055, top + 0.190), smooth=40)
    p.tube("iron", [(0.30, -0.10, top - 0.10), (0.30, -0.10, 2.16)], 0.052, 12)
    gate_valve(p, (0.30, -0.10, 2.06), 0.052, wheel=0.125, light=True)
    p.tube("iron", [(0.30, -0.10, 2.15), (0.30, -0.10, 2.32), (0.30, 1.29, 2.32)], 0.052, 12, bend=0.14, steps=4)
    # Flue elbow into the wall, feed pipe with its pump cock.
    p.turn("metal", [(0.190, 0), (0.190, 0.50)], 18, (-0.16, 0.86, 1.62))
    p.tube("metal", [(-0.16, 0.86, 1.55), (-0.16, 0.86, 2.02), (-0.16, 1.29, 2.02)], 0.172, 16, bend=0.18, steps=5)
    p.turn("iron", [(0.176, 0), (0.225, 0.004), (0.225, 0.018), (0.176, 0.030)], 18, (-0.16, 1.29, 2.02), (90, 0, 0), 40)
    p.tube("iron", [(0.60, 1.10, 0.16), (0.715, 0.60, 0.16), (0.715, 0.16, 0.16), (0.715, 0.16, 0.92), (0.60, 0.16, 0.92)], 0.030, 9, bend=0.07, steps=3)
    gate_valve(p, (0.715, 0.16, 0.54), 0.030, wheel=0.075, light=True)
    rivets(p, seams)
    # Ash raked out of the open furnace, with its clinker.
    heap = []
    for k, zz in ((1.0, 0.0), (0.88, 0.016), (0.70, 0.040), (0.46, 0.066), (0.20, 0.080)):
        heap.append([Vector((0.24 + 0.30 * k * math.cos(a) * (1 + 0.55 * noise.noise(Vector((math.cos(a) * 1.9, math.sin(a) * 1.9, 4)))),
                             front + 0.010 + 0.125 * k * math.sin(a) * (1 + 0.55 * noise.noise(Vector((math.cos(a) * 1.9, math.sin(a) * 1.9, 8)))),
                             0.0555 + zz * (1 + 0.9 * noise.noise(Vector((math.cos(a) * k * 2.6, math.sin(a) * k * 2.6, 2)))))) for a in [math.tau * i / 20 for i in range(20)]])
    ash = P.loft("plaster.ash", heap, start=False, end=True, smooth=50)
    p.add(P.sooty(P.outward(ash, (0, 0, 1)), lambda v: 0.25 + 0.7 * noise.noise(v * 16)))
    for i in range(9):
        a, k = rnd(0, math.tau), rnd(0.35, 1.15)
        lump = P.ball("leather.char", rnd(0.014, 0.030), (0, 0, 0), 5, rnd(0.6, 0.9), (rnd(0, 60), rnd(0, 60), rnd(0, 360)))
        p.add(f.place(lump, (0.24 + 0.30 * k * math.cos(a), front + 0.010 + 0.12 * k * math.sin(a), 0.062 + 0.075 * max(0, 1 - k))))
    return p.done(0.5)


def boiler_tank():
    """Hot water calorifier: riveted cylinder on three legs, jacket half gone."""
    p = Prop("boiler-tank")
    r, z0, z1 = 0.385, 0.34, 1.98
    wall = [(0, z0 - 0.115), (r * 0.55, z0 - 0.092), (r * 0.88, z0 - 0.040), (r, z0 + 0.02)] + [(r, z0 + 0.02 + (z1 - z0 - 0.04) * i / 6) for i in range(1, 7)] + [(r * 0.88, z1 + 0.045), (r * 0.55, z1 + 0.098), (0, z1 + 0.120)]
    body = P.turn("rust", wall, 22, smooth=50)
    P.worn(P.sooty(body, lambda v: 0.35 + 0.45 * noise.noise(Vector((v.x * 4, v.y * 4, v.z * 0.9)))), 0.04)
    p.add(body)
    hole = lambda c: (-c.y * 0.9 + c.x * 0.5) / r * 0.48 + 1.1 * noise.fractal(Vector((c.x * 2.2, c.y * 2.2, c.z * 1.7 + 3)), 1.0, 2.0, 3) - 0.62 * (c.z - 1.15) - 0.34
    rows = []
    for z in (z0 + 0.045, 1.16, z1 - 0.045):
        for a in range(26):
            t = math.tau * a / 26
            rows.append(((r * math.cos(t), r * math.sin(t), z), (math.cos(t), math.sin(t), 0)))
    for i in range(20):
        rows += [((r * math.sin(q), -r * math.cos(q), z0 + 0.10 + i * 0.075), (math.sin(q), -math.cos(q), 0)) for q in (0.62, 0.70)]
    rivets(p, [s for s in rows if s[0][2] < z0 + 0.12 or hole(Vector(s[0])) > -0.05], 0.0125)
    # Jacket: most of the front fell off.
    R = r + 0.055
    path = [Vector(q) for q in ((R, z0 + 0.10), (R, z1 - 0.02), (R * 0.97, z1 + 0.035), (R * 0.86, z1 + 0.085), (R * 0.60, z1 + 0.130), (0.055, z1 + 0.158))]
    steps = [(b - a).length for a, b in zip(path, path[1:])]

    def coat(u, v, depth):
        d, k = v * sum(steps), 0
        while k < len(steps) - 1 and d > steps[k]:
            d -= steps[k]
            k += 1
        q = path[k].lerp(path[k + 1], d / steps[k])
        way = (path[k + 1] - path[k]).normalized()
        rr, zz, a = q.x - way.y * depth, q.y + way.x * depth, math.tau * u
        return Vector((rr * math.cos(a), rr * math.sin(a), zz))
    jacket(p, coat, 68, 54, hole, True, crust=1000, wool=420, grime=lambda v: 0.5 * max(0, noise.noise(Vector((v.x * 3, v.y * 3, v.z * 0.8 + 2)))) + 0.35 * max(0, 0.8 - v.z))
    for z in (1.52, 1.86):
        p.turn("steel", [(R + 0.010, -0.018), (R + 0.015, -0.018), (R + 0.015, 0.018), (R + 0.010, 0.018)], 20, (0, 0, z), smooth=30)
    # Legs, each on its foot plate.
    for a in (30, 150, 270):
        c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
        with p.move((c * r * 0.86, s * r * 0.86, 0), (0, 0, a)):
            p.plate("iron", [(-0.07, 0.012), (0.045, 0.012), (0.030, 0.30), (0.055, 0.42), (-0.004, 0.42), (-0.035, 0.24)], 0.050, b=0.004)
            p.box("iron", (0.15, 0.11, 0.014), (-0.01, 0, 0.007), b=0.003, segments=1)
    # Hand hole on the front, thermometer, gauge.
    with p.move((0, -r + 0.004, 0.735)):
        p.turn("iron", [(0.118, -0.01), (0.118, 0.032), (0.108, 0.040), (0, 0.046)], 16, rot=(90, 0, 0))
        rivets(p, [((0.095 * math.cos(a), -0.040, 0.095 * math.sin(a)), (0, -1, 0)) for a in [math.tau * i / 8 for i in range(8)]], 0.0135)
        p.tube("iron", [(-0.075, -0.040, 0), (-0.075, -0.075, 0), (0.075, -0.075, 0), (0.075, -0.040, 0)], 0.008, 6, bend=0.02, steps=2)
    p.tube("brass", [(-0.17, -r * 0.88, 1.42), (-0.19, -r - 0.105, 1.42)], 0.009, 6)
    gauge(p, (-0.192, -r - 0.115, 1.42), (0, 0, -8), 0.062, 40, "brass", sides=14, ticks=7)
    # Pipes: hot outlet over the top, cold feed and drain below.
    p.tube("iron", [(0, 0, z1 + 0.09), (0, 0, 2.24), (0.0, 0.40, 2.24), (0.0, 0.40, 1.30), (0.0, 0.44, 1.18)], 0.034, 10, bend=0.09, steps=4)
    flange(p, (0, 0, z1 + 0.185), (0, 0, 0), 0.066, t=0.012, light=True)
    p.tube("iron", [(r * 0.9, 0.0, 0.52), (0.445, 0.0, 0.52), (0.445, 0.0, 0.0)], 0.026, 9, bend=0.05, steps=3)
    p.tube("iron", [(0.0, 0.0, 0.24), (0.0, 0.0, 0.12), (-0.02, -0.40, 0.12), (-0.02, -0.40, 0.085)], 0.020, 8, bend=0.04, steps=3)
    gate_valve(p, (-0.012, -0.24, 0.12), 0.020, rot=(-90, 0, 180), wheel=0.052, light=True)
    return p.done(0.4)


def radiator():
    """Cast iron, ten sections, paint flaking off the joints."""
    p = Prop("radiator", "wall")
    c, n, pitch, h, d = "painted.cream", 10, 0.083, 0.72, 0.135
    x0, y = -pitch * (n - 1) / 2, -0.100
    for i in range(n):
        x = x0 + pitch * i
        # One section: a flattened ring of iron with its middle column.
        loop = [Vector((x, y + a, 0.095 + (h - 0.095) / 2 + b)) for a, b in P.rrect(d - 0.036, h - 0.095 - 0.036, 0.040, 2)]
        p.tube(c, loop, 0.0185, 7, closed=True)
        p.tube(c, [(x, y, 0.105), (x, y, h - 0.010)], 0.0155, 6)
        if i < n - 1:
            for z in (0.128, h - 0.034):
                p.turn(c, [(0.027, -0.024), (0.030, 0.0), (0.027, 0.024)], 8, (x + pitch / 2, y, z), (0, 90, 0), 50)
        if i in (0, n - 1):
            for s in (-1, 1):
                p.sweep(c, P.spline([(x, y + s * 0.050, 0.120), (x, y + s * 0.056, 0.060), (x, y + s * 0.066, 0.010)], 3), P.rrect(0.026, 0.028, 0.006, 1), up=(0, 1, 0), smooth=50, scales=[1.0, 0.92, 0.86, 0.84, 0.90, 1.0, 1.15])
    # End plugs, bleed cock, valve on the flow and its two pipes.
    a, b = x0 - 0.018, -x0 + 0.018
    for x, s in ((a, -1), (b, 1)):
        for z in (0.128, h - 0.034):
            p.turn("iron", [(0.030, 0), (0.030, 0.010), (0.017, 0.012), (0.017, 0.022), (0, 0.022)], 8, (x, y, z), (0, 90 * s, 0), 30)
    p.tube("brass", [(a - 0.018, y, h - 0.034), (a - 0.040, y, h - 0.034)], 0.006, 6)
    p.tube("iron", [(b + 0.015, y, 0.128), (b + 0.052, y, 0.128), (b + 0.052, y, 0.0)], 0.0135, 8, bend=0.02, steps=3)
    p.tube("iron", [(a - 0.015, y, 0.128), (a - 0.052, y, 0.128), (a - 0.052, y, 0.0)], 0.0135, 8, bend=0.02, steps=3)
    with p.move((b + 0.052, y, 0.150)):
        p.turn("brass", [(0.019, -0.030), (0.021, -0.012), (0.021, 0.012), (0.012, 0.020), (0.010, 0.044), (0, 0.044)], 9, smooth=40)
        p.turn("plastic.black", [(0.010, 0.036), (0.027, 0.038), (0.030, 0.048), (0.027, 0.060), (0, 0.064)], 9, smooth=50)
    for x in (a - 0.052, b + 0.052):
        p.turn("iron", [(0.032, 0), (0.030, 0.006), (0.016, 0.009)], 10, (x, y, 0), smooth=40)
    # Two wall stays.
    for x in (x0 + pitch * 1.5, x0 + pitch * 7.5):
        p.tube("iron", [(x, 0, h - 0.10), (x, y + 0.035, h - 0.10)], 0.006, 5)
        p.box("iron", (0.045, 0.004, 0.045), (x, -0.002, h - 0.10), b=0)
    return p.done(0.25)


def extinguisher():
    """Water and gas extinguisher of the sixties, base on the floor. Its hanger
    plate is part of the body, so that it can also be hooked to a wall."""
    p = Prop("extinguisher")
    r = 0.083
    body = P.turn("painted.red", [(0, 0.012), (r * 0.86, 0.010), (r * 0.93, 0.0), (r * 1.02, 0.002), (r * 1.02, 0.020), (r, 0.026), (r, 0.20), (r, 0.40), (r * 0.985, 0.430), (r * 0.86, 0.470), (r * 0.56, 0.500), (r * 0.34, 0.508), (r * 0.34, 0.530)], 18, smooth=50)
    P.dent(body, (0.060, -0.06, 0.20), 0.09, (-0.012, 0.012, 0))
    p.add(body)
    # Enamel label, gauge neck, lever head and its pin.
    p.turn("ceramic.cream", [(r * 1.006, 0.215), (r * 1.006, 0.375)], 8, rot=(0, 0, -150), arc=120)
    p.turn("plastic.red", [(r * 1.010, 0.335), (r * 1.010, 0.362)], 8, rot=(0, 0, -146), arc=112)
    for i in range(4):
        p.box("painted.dark", (0.082 - 0.016 * (i % 2), 0.0008, 0.0035), (0, -r * 1.011, 0.312 - 0.020 * i), b=0)
    p.turn("brass", [(0.036, 0.522), (0.038, 0.528), (0.038, 0.548), (0.022, 0.556), (0.020, 0.590), (0, 0.590)], 12, smooth=40)
    p.plate("steel", [(-0.024, 0.572), (0.055, 0.578), (0.120, 0.560), (0.122, 0.567), (0.056, 0.588), (-0.024, 0.590)], 0.022, (0, 0, 0), (0, 0, 200), b=0.002)
    p.plate("plastic.red", [(-0.024, 0.600), (0.050, 0.626), (0.124, 0.622), (0.124, 0.629), (0.048, 0.636), (-0.026, 0.612)], 0.022, (0, 0, 0), (0, 0, 200), b=0.002)
    p.tube("steel", [(0.026 * math.cos(a) + 0.030, -0.018, 0.600 + 0.013 * math.sin(a)) for a in [math.tau * i / 8 for i in range(8)]], 0.0016, 3, closed=True)
    # Hose clipped along the flank, horn at its end.
    p.tube("rubber", P.spline([(0.020, 0.0, 0.565), (0.072, -0.010, 0.568), (0.112, -0.020, 0.510), (0.112, -0.024, 0.38), (0.108, -0.022, 0.25)], 4), 0.0095, 7)
    p.turn("plastic.black", [(0.012, 0.0), (0.014, -0.030), (0.017, -0.034), (0.026, -0.120), (0.029, -0.122), (0.024, -0.122), (0.012, -0.040)], 10, (0.108, -0.022, 0.255), smooth=40)
    p.box("steel", (0.045, 0.018, 0.003), (0.090, -0.022, 0.285), b=0)
    p.box("steel", (0.050, 0.004, 0.060), (0, r + 0.004, 0.42), b=0.001, segments=1)
    return p.done(0.25)


PROPS = {"breaker": breaker, "breaker-lever": breaker_lever, "boiler": boiler, "boiler-tank": boiler_tank, "radiator": radiator, "extinguisher": extinguisher}
