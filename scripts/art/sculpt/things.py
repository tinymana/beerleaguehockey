"""Everyone and everything that is not on skates: the crowd in three poses, and the ice machine.

    python3 scripts/art/sculpt/things.py <folder with the MakeHuman files>
"""
import sys
import numpy as np
import head as H
import kit
import people
from gear import I, rot, wires
from sdf import A, both, box, cone, cut, ell, frame, grow, mesh, noise, plane, torus_arc, tube, union, v

FAN = ['coat', 'jeans', 'skin', 'hat', 'shoe', 'cup']
MACHINE = ['paint', 'white', 'rubber', 'steel', 'black', 'glass', 'coat', 'skin', 'hat', 'lamp']


class Thing:
    kind, j, f = 'thing', None, None

    def __init__(self, kind):
        self.kind, self.parts = kind, []

    def add(self, mat, V, F, tint=None, target=None):
        V = np.asarray(V, np.float32)
        self.parts.append(dict(group='body', mat=mat, V=V, F=np.asarray(F), N=kit.normals(V, F), w={'root': np.ones(len(V))}, uv=V[:, :2], tint=np.ones((len(V), 3), np.float32) if tint is None else tint, target=target, face_mat=None))

    def carve(self, mat, f, lo, hi, step, target, smooth=2):
        self.add(mat, *kit.tidy(*mesh(f, lo, hi, step), smooth, target))


def fan(folder, pose):
    t = Thing(f'fan_{pose}')
    stand = pose == 'stand'
    hip = v(0, 11.4, 0) if stand else v(0, 6.3, 0)
    lean = {'sit': 0.12, 'lean': 0.72, 'stand': -0.03}[pose]
    up = v(0, np.cos(lean), np.sin(lean))
    neck = hip + up * 6.9
    R = frame(up, (0, 0, 1))
    if stand:
        knees = [v(s * 1.35, 6.4, 0.5) for s in (1, -1)]
        feet = [v(s * 1.5, 0.9, 0) for s in (1, -1)]
        hands = [v(3.6, 23.6, 1.6), v(-3.9, 22.6, 2.4)]
        elbows = [v(4.6, 19.8, 0.6), v(-4.8, 19.0, 1.0)]
    else:
        knees = [v(1.75, 6.5, 5.1), v(-1.6, 6.5, 5.1)]
        feet = [v(1.7, 1.0, 5.2), v(-1.9, 1.0, 4.4)]
        if pose == 'sit':
            hands, elbows = [v(0.9, 8.0, 4.4), v(-0.5, 7.7, 4.7)], [v(3.5, 9.4, 1.2), v(-3.5, 9.4, 1.2)]
        else:
            hands, elbows = [v(0.6, 8.6, 8.0), v(-0.6, 8.3, 8.1)], [v(2.6, 8.0, 5.0), v(-2.6, 8.0, 5.0)]
    sh = [neck - up * 0.9 + v(s * 2.55, 0, 0) for s in (1, -1)]
    on = lambda a, z=0.0: hip + up * a + R[2] * z
    torso = union(ell(on(0.3), (2.55, 1.9, 2.1), R), ell(on(2.4, 0.25), (2.6, 2.4, 2.15), R), ell(on(4.9), (2.75, 2.2, 1.95), R), ell(on(6.4), (1.9, 1.1, 1.5), R), k=1.4)
    arms = [union(cone(sh[i], elbows[i], 1.25, 1.05), cone(elbows[i], hands[i], 1.05, 0.72), k=0.4) for i in (0, 1)]
    # Collar turned up, hood down behind.
    collar = both(ell(neck + v(0, 0.35, 0.05), (1.45, 0.95, 1.4)), plane(neck + v(0, 0.75, 0), (0, 1, 0)))
    hood = ell(neck - R[2] * 1.15 - up * 0.1, (1.7, 0.95, 0.8), R)
    coat = union(torso, *arms, collar, hood, k=0.55)
    def quilt(p):
        a = (p - hip) @ up
        return coat(p) + 0.075 * np.abs(np.sin(a * 2.5)) + 0.13 * noise(p * 0.85 + 4) + 0.05 * noise(p * 2.0)
    lo, hi = np.minimum.reduce([hip - 3.2, *hands, *elbows]) - 1.6, np.maximum.reduce([neck, *hands, *elbows]) + 1.8
    t.carve('coat', quilt, lo, hi, 0.2, 1500, 2)
    legs = [union(cone(hip + v(s * 1.2, -0.1, 0), knees[i], 1.65, 1.2), cone(knees[i], feet[i], 1.15, 0.85), k=0.4) for i, s in enumerate((1, -1))]
    jeans = union(ell(hip, (2.3, 1.5, 1.8)), *legs, k=0.5)
    t.carve('jeans', lambda p: jeans(p) + 0.08 * noise(p * v(0.9, 1.8, 0.9)), (-4, 0.2, -2.6), (4, 13.5 if stand else 9, 7.4), 0.2, 900)
    boots = union(*[union(ell(f + v(0, -0.35, 0.9), (0.72, 0.6, 1.5)), cone(f + v(0, -0.2, 0), f + v(0, 0.8, 0), 0.85, 0.85), k=0.3) for f in feet])
    t.carve('shoe', cut(boots, plane((0, 0.05, 0), (0, 1, 0))), (-3.5, -0.2, -1.6), (3.5, 2.6, 8.2), 0.17, 260)
    fists = union(*[ell(h + v(0, 0.1, 0.1), (0.62, 0.68, 0.62)) for h in hands])
    t.carve('skin', fists, np.minimum(*hands) - 1.2, np.maximum(*hands) + 1.2, 0.17, 160)
    if pose == 'sit':
        cup = cone(hands[0] + v(-0.1, 0.0, 0.5), hands[0] + v(-0.1, 1.5, 0.6), 0.42, 0.55)
        t.carve('cup', both(cup, plane(hands[0] + v(0, 1.4, 0), (0, 1, 0))), hands[0] - 1, hands[0] + 2.4, 0.12, 90)
    # Head and hat.
    hv, hf, _, eye = H.head(folder, [('caucasian-male-young.target', 0.6), ('african-male-young.target', 0.2)])
    # No scalp under the hat, and no chest: only as much neck as goes into the collar, drawn in so it stays inside the coat.
    mid = hv[hf].mean(1)[:, 1]
    vv, ff, _ = kit.keep(hv, hf, (mid < 1.0) & (mid > -2.3))
    low = np.clip((-1.5 - vv[:, 1]) / 0.6, 0, 1)[:, None]
    axis = np.stack([np.zeros(len(vv)), vv[:, 1], np.full(len(vv), -0.42)], -1)
    r = np.linalg.norm(vv - axis, axis=1, keepdims=True)
    vv = axis + (vv - axis) * (1 - low * (1 - np.minimum(1, 0.72 / np.maximum(r, 1e-6))))
    at = neck + v(0, 2.45, 0.75)
    nod = rot('x', -0.10 if stand else 0.10)
    tint = np.ones((len(vv), 3), np.float32)
    ax = np.abs(vv[:, 0])
    dark = np.exp(-((ax - 0.42) / 0.2) ** 2 - ((vv[:, 1] - eye[1] - 0.12) / 0.2) ** 2) * (vv[:, 2] > 0.5)
    mouth = np.exp(-((vv[:, 1] - eye[1] + 0.93) / 0.12) ** 2) * (ax < 0.4) * (vv[:, 2] > 0.9)
    tint *= (1 - 0.6 * dark - 0.4 * mouth)[:, None]
    t.add('skin', vv @ nod + at, ff, tint=tint, target=620)
    cap = union(both(ell((0, 0.02, -0.10), (1.36, 1.50, 1.68)), plane((0, 0.28, 0), (0, -1, 0.16))), both(ell((0, 0.02, -0.10), (1.46, 1.55, 1.78)), both(plane((0, 0.28, 0), (0, -1, 0.16)), plane((0, 0.78, 0), (0, 1, -0.16)))), ell((0, 1.78, -0.1), (0.42, 0.42, 0.42)), k=0.08)
    V, F = kit.tidy(*mesh(lambda p: cap(p) + 0.03 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * 26), (-1.8, -0.5, -2.2), (1.8, 2.4, 1.8), 0.11), 1, 420)
    t.add('hat', V @ nod + at, F)
    return t


def machine():
    """An ice resurfacer of no particular make. x across, z forward, wheels on y = 0."""
    t = Thing('machine')
    r = 0.7
    warp = lambda f: f
    # Chassis and tanks.
    low = box((0, 8.6, 1), (11.2, 4.6, 24), 1.4)
    for z in (-12.5, 14.5):
        for s in (1, -1):
            low = cut(low, cone((s * 7, 4.6, z), (s * 14, 4.6, z), 5.6, 5.6), k=0.4)
    hood = box((0, 17.6, 13.2), (9.8, 6.8, 12.2), 1.5)
    hood = both(hood, plane((0, 23.6, 13), (0, 1, 0.20)))
    hood = both(hood, plane((0, 18, 24.6), (0, 0.30, 1)))
    side = box((0, 14.2, -9.5), (10.9, 2.4, 13.4), 1.0)
    f = union(low, hood, side, k=0.5)
    # Panel lines, a grille and a step.
    for z in (1.6, 12):
        f = cut(f, box((0, 16, z), (13, 9, 0.10), 0.05), k=0.14)
    for y in np.arange(14.5, 19.4, 0.95):
        f = cut(f, box((0, y, 25.4), (5.4, 0.22, 1.2), 0.1), k=0.08)
    f = cut(f, box((11.2, 8.6, -1.5), (1.4, 2.2, 3.0), 0.3), k=0.2)
    t.carve('paint', f, (-13, 2.5, -27), (13, 26, 28), 0.42, 7000, 2)
    stripe = union(*[box((s * 11.18, 11.9, 0.5), (0.16, 0.55, 23.2), 0.12) for s in (1, -1)], *[box((s * 9.85, 20.4, 13), (0.14, 0.5, 10.6), 0.1) for s in (1, -1)])
    t.carve('white', stripe, (-12, 10.5, -24), (12, 22, 26), 0.17, 1200, 1)
    tyres = union(*[cut(cut(union(*[cone((s * 8.1, 4.4, z), (s * 11.3, 4.4, z), 4.4, 4.4)]), plane((s * 11.5, 0, 0), (-s, 0, 0))), plane((s * 7.9, 0, 0), (s, 0, 0))) for s in (1, -1) for z in (-12.5, 14.5)])
    def tread(p):
        a = np.arctan2(p[:, 1] - 4.4, p[:, 2] - np.where(p[:, 2] > 1, 14.5, -12.5))
        return tyres(p) + 0.09 * (np.sin(a * 34) > 0.3)
    t.carve('rubber', tread, (-12.4, -0.4, -18), (12.4, 9.3, 20), 0.3, 3200, 1)
    hubs = union(*[ell((s * 11.0, 4.4, z), (0.7, 2.3, 2.3)) for s in (1, -1) for z in (-12.5, 14.5)])
    t.carve('steel', hubs, (-12.2, 1.5, -15.5), (12.2, 7.2, 17.5), 0.3, 700)
    # The conditioner it drags: blade housing, towel, lift arms.
    sled = union(box((0, 3.4, -29.5), (13.2, 2.5, 4.4), 0.8), box((0, 6.3, -29), (12.4, 0.9, 3.0), 0.4), k=0.3)
    t.carve('steel', sled, (-14.5, 0.4, -35), (14.5, 8, -24), 0.33, 1700)
    t.carve('black', union(box((0, 0.9, -34.2), (12.8, 0.9, 1.3), 0.3), *[box((s * 7.5, 7.4, -25.5), (0.9, 1.0, 4.0), 0.3) for s in (1, -1)]), (-14, -0.2, -36), (14, 9, -21), 0.3, 900)
    # Where he sits.
    seat = union(box((0, 17.6, -14.5), (3.0, 0.9, 3.0), 0.7), box((0, 21.6, -17.9), (3.0, 4.0, 0.8), 0.7), box((0, 16.8, -10), (8.6, 0.35, 8.0), 0.2), box((0, 18.8, -4.4), (5.5, 2.8, 0.9), 0.5), k=0.3)
    t.carve('black', seat, (-9.5, 15.8, -19.5), (9.5, 26.5, -2), 0.27, 1800)
    wheel = [[(3.0 * np.cos(a), 23.2 + 3.0 * np.sin(a) * 0.45, -7.2 + 3.0 * np.sin(a) * 0.85) for a in np.linspace(0, 2 * np.pi, 23)], [(0, 23.2, -7.2), (0, 20.8, -5.0)], [(-3, 23.2, -7.2), (3, 23.2, -7.2)]]
    t.add('black', *wires(wheel, 0.32, 7))
    rails = [[(s * 8.6, 17, -17), (s * 8.6, 22.5, -17), (s * 8.6, 22.5, -5), (s * 8.6, 17, -3.5)] for s in (1, -1)]
    t.add('steel', *wires(rails, 0.38, 8))
    pole = [[(s * 7.6, 23.0, 2.6), (s * 7.6, 26.6, 2.6)] for s in (1, -1)]
    t.add('steel', *wires(pole, 0.35, 8))
    t.carve('lamp', union(*[ell((s * 7.6, 27.4, 2.6), (1.1, 1.2, 1.1)) for s in (1, -1)], *[ell((s * 7.0, 13.4, 25.6), (1.3, 1.3, 0.8)) for s in (1, -1)]), (-9.5, 11.6, 0.8), (9.5, 29.2, 27.2), 0.24, 700)
    # The driver, unhurried.
    P = v(0, 19.2, -14.3)
    neck = P + v(0, 6.8, 0.5)
    body = union(ell(P + v(0, 1.2, 0), (2.5, 2.2, 2.0)), ell(P + v(0, 4.3, 0.2), (2.7, 2.6, 1.95)), *[union(cone(neck + v(s * 2.4, -1, 0), v(s * 3.7, 22.6, -11.6), 1.2, 1.0), cone(v(s * 3.7, 22.6, -11.6), v(s * 2.6, 23.6, -7.8), 1.0, 0.7), k=0.4) for s in (1, -1)], k=1.0)
    t.carve('coat', lambda p: body(p) + 0.12 * noise(p * 0.9), (-5.6, 16.6, -18), (5.6, 27.6, -6.4), 0.2, 1500)
    legs = union(*[union(cone(P + v(s * 1.2, -0.4, 0.5), v(s * 1.9, 19.3, -8.6), 1.5, 1.15), cone(v(s * 1.9, 19.3, -8.6), v(s * 2.0, 17.4, -6.2), 1.1, 0.8), k=0.4) for s in (1, -1)])
    t.carve('black', legs, (-4, 16.2, -17), (4, 21.4, -5), 0.2, 500)
    t.carve('skin', union(ell(neck + v(0, 2.2, 0.8), (1.2, 1.6, 1.4)), *[ell(v(s * 2.6, 23.6, -7.6), (0.7, 0.6, 0.7)) for s in (1, -1)]), (-3.6, 22.6, -16.5), (3.6, 30.5, -6), 0.16, 500)
    t.carve('hat', union(both(ell(neck + v(0, 2.7, 0.7), (1.4, 1.5, 1.6)), plane(neck + v(0, 2.9, 0), (0, -1, 0))), box(neck + v(0, 3.05, 2.5), (1.1, 0.12, 0.9), 0.1), k=0.1), neck + v(-2, 2.3, -1.6), neck + v(2, 5, 3.9), 0.12, 400)
    return t


if __name__ == '__main__':
    folder = sys.argv[1]
    for pose in ('sit', 'lean', 'stand'):
        kit.reset()
        people.export(fan(folder, pose), f'fan_{pose}.json', 0.3, 40, FAN, ['root'])
    kit.reset()
    people.export(machine(), 'machine.json', 1.0, 40, MACHINE, ['root'])
