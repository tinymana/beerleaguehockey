"""Hard gear, each piece sculpted in its own bone's frame. A piece is (name, verts, faces, material)."""
import numpy as np
import kit
from sdf import (A, both, box, cone, cut, ell, frame, grow, mesh, noise, plane, shell, torus_arc, tube, union, v)

I = np.eye(3)


def rot(axis, a):
    c, s = np.cos(a), np.sin(a)
    return {'x': A([[1, 0, 0], [0, c, s], [0, -s, c]]), 'y': A([[c, 0, -s], [0, 1, 0], [s, 0, c]]), 'z': A([[c, s, 0], [-s, c, 0], [0, 0, 1]])}[axis]


def wires(paths, r, sides=6):
    """Round bars along polylines."""
    V, F = [], []
    for path in paths:
        path = A(path, np.float32)
        base = len(V)
        for i, p in enumerate(path):
            d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            R = frame(d, (0.31, 0.2, 0.93))
            for k in range(sides):
                a = 2 * np.pi * k / sides
                V.append(p + r * (np.cos(a) * R[0] + np.sin(a) * R[2]))
        for i in range(len(path) - 1):
            for k in range(sides):
                a, b = base + i * sides + k, base + i * sides + (k + 1) % sides
                F += [(a, a + sides, b), (b, a + sides, b + sides)]
    return A(V, np.float32), A(F, np.int32)


def helmet():
    outer = ell((0, -0.02, -0.14), (1.40, 1.50, 1.86))
    # The front half sits over the back half, as on a real two-piece shell.
    front = both(grow(outer, 0.075), plane((0, 0, 0.12), (0, 0.25, -1)))
    body = union(outer, front, k=0.05)
    # A raised centre rib and a dished crown.
    rib = both(ell((0, 0.02, -0.14), (0.62, 1.555, 1.92)), plane((0, 0.35, 0), (0, -1, 0)))
    body = union(body, rib, k=0.18)
    # The hollow, the face, and the line round the back of the neck.
    s = cut(body, ell((0, -0.10, -0.14), (1.27, 1.38, 1.72)))
    face = both(plane((0, 0.30, 0), (0, 1, -0.10)), plane((0, 0, 0.42), (0, 0, -1)))
    s = cut(s, face, k=0.08)
    s = cut(s, plane((0, -0.98, 0), (0, 1, -0.10)), k=0.05)
    # Ears: cut back behind the jaw.
    s = cut(s, both(plane((0, -0.62, 0), (0, 1, 0.9)), plane((0, 0, -0.35), (0, 0, -1))), k=0.06)
    for x in (0.52, 0.98):
        for sx in (1, -1):
            s = cut(s, cone((sx * x, 1.20 - x * 0.42, 1.0), (sx * x * 1.02, 1.50 - x * 0.50, 0.38), 0.12, 0.12), k=0.03)
            s = cut(s, cone((sx * x, 1.50 - x * 0.50, -0.62), (sx * x * 0.95, 1.02 - x * 0.40, -1.42), 0.12, 0.12), k=0.03)
    V, F = mesh(s, (-1.7, -1.3, -2.3), (1.7, 1.8, 2.0), 0.05)
    V, F = kit.tidy(V, F, 3, 2600)
    # Ear loops and strap, clips and screws.
    strap = [[(sx * 1.24, -0.55, 0.28), (sx * 1.12, -1.15, 0.62), (sx * 0.66, -1.78, 1.02), (sx * 0.2, -1.98, 1.16), (0, -2.0, 1.17)] for sx in (1, -1)]
    sv, sf = wires(strap, 0.055, 5)
    dots = union(*[ell((sx * x, y, z), (0.07, 0.09, 0.09)) for sx in (1, -1) for x, y, z in ((1.32, 0.42, 0.52), (1.41, -0.12, 0.10))])
    dv, df = mesh(dots, (-1.6, -0.6, 0), (1.6, 0.3, 0.8), 0.05)
    return [('helmet', V, F, 'shell'), ('strap', sv, sf, 'black'), ('screws', dv, df, 'steel')]


def on_face(lon, lat, r=(1.36, 1.72, 1.98), c=(0, -0.42, -0.06)):
    return (c[0] + r[0] * np.sin(lon) * np.cos(lat), c[1] + r[1] * np.sin(lat), c[2] + r[2] * np.cos(lon) * np.cos(lat))


def cage():
    paths = []
    top, low = 0.42, -1.02
    for lat in np.linspace(low + 0.2, top, 6):
        wide = 1.32 if lat > -0.55 else 1.32 * np.cos((lat + 0.55) * 1.5)
        paths.append([on_face(x, lat) for x in np.linspace(-wide, wide, 15)])
    for lon in np.linspace(-1.12, 1.12, 9):
        bottom = low + 0.12 + 0.34 * abs(lon) ** 2
        paths.append([on_face(lon, y) for y in np.linspace(bottom, top, 9)])
    bars, faces = wires(paths, 0.034, 5)
    # The frame round it is heavier.
    rim = [on_face(x, top) for x in np.linspace(-1.34, 1.34, 15)] + [on_face(1.34 * np.cos(t), low + (top - low) * (1 - np.sin(t)) + 0.02) for t in np.linspace(0, np.pi, 19)]
    rv, rf = wires([rim], 0.06, 6)
    return [('cage', np.r_[bars, rv], np.r_[faces, rf + len(bars)], 'steel')]


def visor():
    V, F = [], []
    lons, lats = np.linspace(-1.22, 1.22, 25), np.linspace(-0.40, 0.40, 9)
    for i, lat in enumerate(lats):
        for lon in lons:
            low = lat if i else lat + 0.10 * abs(np.sin(lon * 2.4)) - 0.04
            V.append(on_face(lon, low, r=(1.42, 1.72, 2.02)))
    n = len(lons)
    for i in range(len(lats) - 1):
        for k in range(n - 1):
            a = i * n + k
            F += [(a, a + 1, a + n), (a + 1, a + n + 1, a + n)]
    return [('visor', A(V, np.float32), A(F, np.int32), 'visor')]


def glove(side):
    """The hand holds the shaft: y runs up the shaft to the butt, z on from the forearm, x out from the back of the hand."""
    fingers = [torus_arc((0, y, 0.02), I, 0.50, 0.285, np.radians(-125), np.radians(80), 0.86) for y in (0.70, 0.235, -0.235, -0.70)]
    f = union(*fingers, k=0.035)
    # Segments: every roll is split at the knuckles.
    for a in (62, 8, -48):
        r = np.radians(a)
        n = v(np.cos(r), 0, -np.sin(r))
        c = v(np.sin(r), 0, np.cos(r)) * 0.82
        f = cut(f, box(c, (0.035, 1.1, 0.13), 0.02, np.stack([n, v(0, 1, 0), np.cross(n, v(0, 1, 0))])), k=0.06)
    # Four fat rolls across the back of the hand, with a real gap between them.
    plates = [box((0.70 - 0.05 * i, 0, z), (0.31, 0.96, 0.178), 0.165, rot('y', 0.12)) for i, z in enumerate((0.06, -0.34, -0.74, -1.14))]
    f = union(f, union(*plates, k=0.02), k=0.05)
    f = union(f, box((0.18, 0, -0.72), (0.42, 0.84, 0.66), 0.3), k=0.15)
    f = union(f, tube([(-0.12, 0.62, -0.92), (-0.50, 0.80, -0.45), (-0.60, 0.72, 0.16)], [0.34, 0.31, 0.27]), k=0.10)
    f = cut(f, box((-0.62, 0.8, -0.22), (0.5, 0.5, 0.03), 0.02), k=0.05)
    # The cuff: short, as they are worn now, so the sleeve meets it however the wrist is bent.
    cuff = lambda p: cone((0.16, 0, -1.25), (0.10, 0, -2.05), 0.86, 0.98)(p * v(1, 0.93, 1))
    c = cut(cuff, cone((0.12, 0, -1.2), (0.06, 0, -3.0), 0.62, 0.86))
    c = cut(both(c, plane((0, 0, -2.0), (0, 0, -1))), box((0, 0, -2.0), (0.09, 2, 0.6), 0.04, rot('z', 0.6)), k=0.06)
    c = cut(c, box((0, 0, -2.0), (0.09, 2, 0.6), 0.04, rot('z', -0.6)), k=0.06)
    f = union(f, c, k=0.05)
    # The rolled edge the cuff ends in.
    f = union(f, torus_arc((0.08, 0, -1.96), rot('x', np.pi / 2), 0.90, 0.13, -np.pi, np.pi), k=0.04)
    # Nothing where the shaft goes.
    f = cut(f, box((0, 0, 0), (0.16, 3, 0.22), 0.05))
    V, F = mesh(f, (-1.35, -1.4, -2.7), (1.45, 1.4, 1.1), 0.045)
    V, F = kit.tidy(V, F, 1, 3000)
    if side < 0:
        V, F = V * v(-1, 1, 1), F[:, ::-1]
    return [('glove', V, F, 'glove')]


def fist(side, sleeve=False):
    """A bare hand, half closed: the referee's."""
    fingers = [torus_arc((0, y, 0), I, 0.30, 0.135, np.radians(-150), np.radians(85), 1.0) for y in (0.42, 0.15, -0.12, -0.38)]
    f = union(union(*fingers, k=0.03), box((0.24, 0, -0.45), (0.17, 0.50, 0.55), 0.15), k=0.12)
    f = union(f, tube([(0.05, 0.35, -0.75), (-0.22, 0.62, -0.35), (-0.30, 0.66, 0.05)], [0.2, 0.17, 0.13]), k=0.08)
    f = union(f, cone((0.14, 0, -0.9), (0.08, 0, -2.2), 0.33, 0.38), k=0.2)
    V, F = mesh(f, (-0.8, -1, -2.4), (0.9, 1, 0.7), 0.045)
    V, F = kit.tidy(V, F, 2, 1100)
    if side < 0:
        V, F = V * v(-1, 1, 1), F[:, ::-1]
    return [('hand', V, F, 'skin')]


def skate():
    """In the foot's frame: the ankle joint at the origin, the ice 1.9 below it."""
    side = lambda p: p * v(1, 1, 1)
    boot = union(
        ell((0, -0.60, 1.92), (0.66, 0.50, 0.92)),
        cone((0, -0.50, 1.35), (0, -0.30, 0.35), 0.62, 0.70),
        ell((0, -0.42, -0.52), (0.60, 0.72, 0.74)),
        cone((0, -0.25, -0.12), (0, 1.12, -0.26), 0.68, 0.80),
        k=0.42)
    boot = cut(boot, plane((0, -0.98, 0), (0, 1, 0)), k=0.08)
    boot = cut(boot, plane((0, 1.25, 0), (0, -1, 0.22)), k=0.06)
    guard = both(ell((0, 1.35, -0.92), (0.58, 0.98, 0.34)), plane((0, 0.4, 0), (0, -1, 0)))
    boot = union(boot, guard, k=0.18)
    # Side panels and the sole's edge.
    boot = cut(boot, lambda p: np.abs((p - v(0, -0.72, 0)) @ (v(0, 1, 0.06) / 1.0018)) - 0.018, k=0.05)
    boot = cut(boot, lambda p: np.maximum(np.abs((p - v(0, 0, 1.18)) @ (v(0, 0.55, 1) / np.sqrt(1.3025))) - 0.02, p[:, 1] - 0.4), k=0.05)
    V, F = mesh(boot, (-1.05, -1.15, -1.5), (1.05, 2.5, 3.0), 0.055)
    V, F = kit.tidy(V, F, 3, 1700)
    out = [('boot', V, F, 'boot')]
    tongue = both(ell((0, 1.05, 0.46), (0.52, 1.20, 0.34), rot('x', -0.35)), plane((0, 0.15, 0), (0, -1, 0)))
    V, F = mesh(tongue, (-0.8, -0.2, -0.4), (0.8, 2.5, 1.6), 0.07)
    out.append(('tongue', *kit.tidy(V, F, 2, 260), 'lace'))
    laces = []
    for i in range(6):
        t = i / 5
        y, z, w = -0.02 + 1.05 * t, 1.36 - 0.86 * t, 0.30 + 0.04 * t
        laces.append([(-w, y - 0.03, z - 0.10), (0, y + 0.08, z + 0.07), (w, y - 0.03, z - 0.10)])
    out.append(('laces', *wires(laces, 0.06, 5), 'lace'))
    holder = box((0, -1.20, 0.62), (0.20, 0.33, 1.98), 0.08)
    holder = union(holder, box((0, -0.99, 1.62), (0.42, 0.10, 0.85), 0.06), box((0, -0.99, -0.42), (0.40, 0.10, 0.62), 0.06), k=0.12)
    for z, w in ((0.62, 0.62), (1.95, 0.26), (-0.60, 0.22)):
        holder = cut(holder, ell((0, -1.24, z), (1, 0.19, w)), k=0.05)
    V, F = mesh(holder, (-0.6, -1.6, -1.6), (0.6, -0.8, 2.9), 0.06)
    out.append(('holder', *kit.tidy(V, F, 1, 520), 'plastic'))
    steel = both(box((0, -1.62, 0.62), (0.05, 0.28, 2.06), 0.02), lambda p: length2(p[:, 1:] - v(1.45, 0.62)) - 3.36)
    V, F = mesh(steel, (-0.1, -2.0, -1.6), (0.1, -1.2, 2.9), 0.05)
    out.append(('steel', *kit.tidy(V, F, 0, 160), 'steel'))
    return out


def length2(q):
    return np.sqrt((q * q).sum(-1))


STICK = 16.5


def stick():
    """Shaft along +y from the butt (0) to the heel."""
    parts = []
    shaft = box((0, STICK / 2, 0), (0.145, STICK / 2, 0.205), 0.06)
    V, F = [], []
    ys = [0, 0.06, 0.4, 0.41, 2.2, 2.21, 6.5, 9.0, 10.8, 10.81, 12.6, 12.61, STICK - 0.3, STICK]
    ring = [(sx * 0.145 - sx * c * 0.05, sz * 0.205 - sz * (1 - c) * 0.05) for sx, sz, order in ((1, 1, (0, 1)), (-1, 1, (1, 0)), (-1, -1, (0, 1)), (1, -1, (1, 0))) for c in order]
    for i, y in enumerate(ys):
        k = 1.55 if 0.06 <= y <= 0.4 else 1.18 if y < 2.21 else 1.0
        k = 1.35 if y == 0 else k
        V += [(x * k, y, z * k) for x, z in ring]
    n = len(ring)
    for i in range(len(ys) - 1):
        for j in range(n):
            a, b = i * n + j, i * n + (j + 1) % n
            F += [(a, a + n, b), (b, a + n, b + n)]
    F += [(0, j, j + 1) for j in range(1, n - 1)]
    V, F = A(V, np.float32), A(F, np.int32)
    y = V[F].mean(1)[:, 1]
    out = []
    for name, lo, hi, mat in (('grip', -1, 2.205, 'tape'), ('shaft', 2.205, 10.805, 'carbon'), ('band', 10.805, 12.605, 'stickband'), ('neck', 12.605, 99, 'carbon')):
        a, b, _ = kit.keep(V, F, (y > lo) & (y <= hi))
        out.append((name, a, b, mat))
    return out


def blade(goalie=False):
    """Heel at the origin, toe along +z, y up; `x` is the face the puck sits against."""
    long, tall, thick = (4.9, 1.16, 0.16) if goalie else (4.1, 1.02, 0.11)
    V, F = [], []
    steps, rows = 15, 5
    for s in (1, -1):
        for i in range(steps):
            t = i / (steps - 1)
            h = tall * (0.72 + 0.28 * np.sin(min(1, t * 1.6) * np.pi / 2)) * (1 if t < 0.86 else np.sqrt(max(0.02, 1 - ((t - 0.86) / 0.145) ** 2)) * 0.55 + 0.45)
            bend = 0.62 * t ** 2.2
            for j in range(rows):
                u = j / (rows - 1)
                V.append((bend + s * thick / 2 * (1 - 0.35 * t), -0.42 + u * h + (0.10 * max(0, t - 0.8) * 5) ** 2 * 0.4, t * long - 0.25))
    n = steps * rows
    for i in range(steps - 1):
        for j in range(rows - 1):
            a = i * rows + j
            F += [(a, a + rows, a + 1), (a + 1, a + rows, a + rows + 1)]
            F += [(n + a, n + a + 1, n + a + rows), (n + a + 1, n + a + rows + 1, n + a + rows)]
        for j in (0, rows - 1):
            a, b = i * rows + j, (i + 1) * rows + j
            q = [(a, n + a, b), (b, n + a, n + b)]
            F += q if j == 0 else [t[::-1] for t in q]
    for i in (0, steps - 1):
        for j in range(rows - 1):
            a = i * rows + j
            q = [(a, a + 1, n + a), (a + 1, n + a + 1, n + a)]
            F += q if i == 0 else [t[::-1] for t in q]
    V, F = A(V, np.float32), A(F, np.int32)[:, ::-1]
    z = V[F].mean(1)[:, 2]
    a = kit.keep(V, F, z < long * 0.24)
    b = kit.keep(V, F, z >= long * 0.24)
    # The hosel that joins it to the shaft.
    return [('hosel', a[0], a[1], 'carbon'), ('tape', b[0], b[1], 'blacktape')]


COLOURS = dict(shell=(.03, .09, .35), black=(.02, .02, .02), steel=(.7, .72, .75), visor=(.7, .8, .85), glove=(.05, .08, .25), skin=(.72, .47, .35), boot=(.025, .025, .028), lace=(.75, .75, .72), plastic=(.85, .86, .86), tape=(.8, .8, .78), blacktape=(.02, .02, .02), carbon=(.03, .03, .035), stickband=(.6, .05, .05))
FINISH = dict(shell=(.25, 0), steel=(.25, 1), visor=(.05, 0), plastic=(.35, 0), carbon=(.25, 0), boot=(.35, 0))


def show(parts, offset=(0, 0, 0)):
    return [(V + v(*offset), F, COLOURS[m], *FINISH.get(m, (.75, 0))) for _, V, F, m in parts]


if __name__ == '__main__':
    import head as H
    kit.reset()
    hv, hf, he, _ = H.head('/tmp/mh', [('caucasian-male-young.target', 1.0)])
    a, b, _ = kit.keep(hv, hf, np.ones(len(hf), bool))
    ea, eb, _ = kit.keep(hv, he, np.ones(len(he), bool))
    things = show(helmet() + cage(), (-4, 12, 0)) + [(a + v(-4, 12, 0), b, COLOURS['skin'], .5, 0)]
    things += show(helmet() + visor(), (0.6, 12, 0)) + [(a + v(0.6, 12, 0), b, COLOURS['skin'], .5, 0), (ea + v(0.6, 12, 0), eb, (.8, .8, .8), .2, 0)]
    g = glove(1)
    things += show(g, (4.6, 12, 0))
    sk = skate()
    things += show(sk, (-3, 6.5, 0))
    R = rot('y', -1.2)
    things += [(V @ R + v(1.6, 6.5, 0), F, c, r, m) for V, F, c, r, m in show(sk)]
    bl = blade()
    things += [(V @ R + v(4.5, 6, 0), F, c, r, m) for V, F, c, r, m in show(bl)]
    for n, V, F, m in helmet() + cage() + visor() + g + sk + bl + stick():
        print(n, len(F))
    kit.preview('/tmp/sculpt/gear.png', things, size=(1200, 900), eye=(6, 13, 26), at=(0.5, 9.2, 0), fov=27, samples=24)
