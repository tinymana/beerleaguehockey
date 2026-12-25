"""Put the figures together, weight them to their bones, bake their shade, and write them out for the game.

    python3 scripts/art/sculpt/people.py <folder with the MakeHuman files> [skater goalie referee]

Needs bpy (Blender as a module), numpy, scipy and scikit-image. Writes public/assets/rink3d/<name>.json and <name>_lo.json.
"""
import base64
import json
import os
import pickle
import struct
import sys
import numpy as np
import body
import gear
import goalie as G
import head as H
import kit
import pose_bind
from sdf import frame, v

BONES = ['pelvis', 'torso', 'head', 'upperL', 'upperR', 'foreL', 'foreR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'stick', 'blade']
MATS = ['jerseyF', 'jerseyB', 'sleeve', 'pants', 'sock', 'shell', 'skin', 'eye', 'glove', 'boot', 'lace', 'plastic', 'steel', 'carbon', 'stickband', 'tape', 'blacktape', 'black', 'pad', 'pad2', 'mask', 'paint', 'trousers', 'visor', 'hair']
OUT = os.path.join(os.path.dirname(__file__), '../../../public/assets/rink3d')

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def frames(j):
    """Where every bone is in the bind stance: a rotation with x, y, z as rows, and an origin. The game builds the same ones."""
    f = {}
    up = j['up']
    f['torso'] = (frame(up, (0, 0, 1)), j['pelvis'])
    f['pelvis'] = f['torso']
    f['head'] = (np.eye(3), j['head'])
    for i, s in enumerate('LR'):
        S, E, Hd, Hp, K, F = (j[n][i] for n in ('shoulders', 'elbows', 'hands', 'hips', 'knees', 'feet'))
        f['upper' + s] = (frame(E - S, (0, 0, 1)), S)
        f['fore' + s] = (frame(Hd - E, (0, 0, 1)), E)
        f['thigh' + s] = (frame(K - Hp, (0, 0, 1)), Hp)
        f['shin' + s] = (frame(F - K, (0, 0, 1)), K)
        f['foot' + s] = (frame((0, 1, 0), ((0.12, -0.12)[i], 0, 1)), F)
        d = (Hd - E) / np.linalg.norm(Hd - E)
        # A hand: z on from the forearm, y up the shaft it holds.
        y = v(0, 1, 0) - d * d[1]
        f['hand' + s] = (frame(y, d), Hd)
    f['stick'] = (np.eye(3), v(0, 0, 0))
    f['blade'] = (np.eye(3), v(0, 0, 0))
    return f


class Figure:
    def __init__(self, kind):
        self.kind, self.j = kind, pose_bind.bind()
        self.f = frames(self.j)
        self.parts = []

    def add(self, group, mat, V, F, w=None, uv=None, tint=None, bone=None, target=None, face_mat=None):
        """Points already in the bind stance, or in `bone`'s own frame."""
        V = np.asarray(V, np.float32)
        if uv is None:
            uv = V[:, :2].copy()
        N = kit.normals(V, F)
        if bone:
            R, o = self.f[bone]
            V, N = V @ R + o, N @ R
            w = {bone: np.ones(len(V))}
        self.parts.append(dict(group=group, mat=mat, V=V, F=np.asarray(F), N=N, w=w, uv=np.asarray(uv, np.float32), tint=np.ones((len(V), 3), np.float32) if tint is None else tint, target=target, face_mat=face_mat))

    def pieces(self, group, bone, pieces):
        for name, V, F, mat in pieces:
            # A glove is painted by how far along the hand and how far round it; the catching glove by its pocket.
            uv = V[:, [2, 0]] if name == 'glove' else V[:, [1, 2]] if name in ('trapper', 'blocker') else None
            self.add(group, mat, V, F, bone=bone, uv=uv)
            if name == 'trapper':
                # The pocket is dark leather, polished by pucks.
                deep = smooth(1.62, 1.35, np.linalg.norm((V[:, 1:] - v(0.12, 1.3)) / v(1, 1.02), axis=1)) * smooth(0.25, -0.05, V[:, 0])
                self.parts[-1]['tint'] = np.repeat(1 - 0.80 * deep[:, None], 3, 1).astype(np.float32)


# Who plays beer league: six men, mixed from the MakeHuman targets (CC0). (young or old, how heavy, where his people are from)
YOUNG, OLD, HEAVY, THIN = 'male-young.target', 'male-old.target', 'universal-male-young-averagemuscle-maxweight.target', 'universal-male-young-averagemuscle-minweight.target'
MEN = [
    [('caucasian-' + YOUNG, 0.85), ('african-' + YOUNG, 0.15)],
    [('caucasian-' + OLD, 0.55), ('caucasian-' + YOUNG, 0.45), (THIN, 0.35)],
    [('african-' + YOUNG, 0.9), ('african-' + OLD, 0.1)],
    [('asian-' + YOUNG, 0.8), ('caucasian-' + YOUNG, 0.2)],
    [('caucasian-' + YOUNG, 0.6), ('caucasian-' + OLD, 0.4), (HEAVY, 0.8)],
    [('asian-' + YOUNG, 0.4), ('african-' + YOUNG, 0.45), ('caucasian-' + OLD, 0.15), (HEAVY, 0.35)],
]


def face(fig, folder, men):
    """The heads, each a group of its own ('face0' and so on) with a beard to go with it, and two heads of hair."""
    for i in men:
        one_face(fig, folder, i)
    hair(fig)


def one_face(fig, folder, who):
    V, F, E, eye = H.head(folder, MEN[who])
    R, o = fig.f['head']
    vv, ff, _ = kit.keep(V, F, V[F].mean(1)[:, 1] > -2.95)
    # The neck goes down inside the collar: draw it in below the jaw so none of the chest comes through the sweater.
    low = smooth(-1.75, -2.6, vv[:, 1])[:, None]
    axis = np.stack([np.zeros(len(vv)), vv[:, 1], np.full(len(vv), -0.42)], -1)
    r = np.linalg.norm(vv - axis, axis=1, keepdims=True)
    vv = axis + (vv - axis) * (1 - low * (1 - np.minimum(1, 0.80 / np.maximum(r, 1e-6))))
    x, y, z = vv.T
    front = z > 0.55
    ax = np.abs(x)
    tint = np.ones((len(vv), 3), np.float32)

    def dab(mask, colour, k=1.0):
        m = (np.clip(mask, 0, 1) * k)[:, None]
        tint[:] = tint * (1 - m) + tint * v(*colour) * m
    ey = eye[1]
    bump = lambda q, c, w: np.exp(-((q - c) / w) ** 2)
    dab(front * bump(y, ey + 0.30, 0.075) * smooth(0.10, 0.2, ax) * (1 - smooth(0.62, 0.78, ax)) * 1.3, (0.32, 0.24, 0.2))
    mouth = ey - 0.93
    dab(front * bump(y, mouth, 0.085) * (1 - smooth(0.26, 0.42, ax)) * (z > 1.05), (0.86, 0.55, 0.55))
    # Cold rink, warm work: red cheeks, nose and ears.
    dab(front * bump(y, ey - 0.45, 0.3) * smooth(0.2, 0.5, ax) * (1 - smooth(0.6, 1.0, ax)), (1.0, 0.76, 0.74), 0.75)
    dab(front * bump(y, ey - 0.42, 0.16) * (1 - smooth(0.12, 0.3, ax)), (1.0, 0.80, 0.78), 0.7)
    dab(bump(ax, 0.42, 0.22) * bump(y, ey, 0.16) * front, (0.72, 0.62, 0.62), 0.7)
    jaw = smooth(mouth + 0.42, mouth + 0.12, y) * smooth(-0.25, 0.25, z) * smooth(mouth - 1.05, mouth - 0.65, y)
    neck = smooth(-1.75, -2.9, y)
    w = {'head': 1 - neck, 'torso': neck}
    g = f'face{who}'
    # uv.x carries the stubble: how dark it is belongs to the player.
    fig.add(g, 'skin', vv @ R + o, ff, w=w, uv=np.stack([jaw, y], -1), tint=tint, target=2300)
    ev, ef, _ = kit.keep(V, E, np.ones(len(E), bool))
    t = np.full((len(ev), 3), 0.9, np.float32)
    for s in (1, -1):
        c = v(s * np.abs(ev[:, 0]).mean(), ey, ev[:, 2].max())
        d = np.linalg.norm((ev - c) * v(1, 1, 0.3), axis=1)
        t[d < 0.13] = (0.22, 0.17, 0.12)
        t[d < 0.055] = (0.02, 0.02, 0.02)
    fig.add(g, 'eye', ev, ef, bone='head', target=160)
    fig.parts[-1]['tint'] = t
    beard(fig, vv, ff, mouth, who)


def beard(fig, V, F, mouth, who):
    """A real one: grown out of the jaw, thickest at the chin, open at the lips, ragged at the ends."""
    from sdf import noise
    x, y, z = V.T
    ax = np.abs(x)
    lips = np.exp(-((y - mouth) / 0.11) ** 2) * (1 - smooth(0.24, 0.36, ax)) * (z > 0.9)
    # Up in front of the ears as sideburns, across under the nose, and down over the edge of the jaw.
    line = mouth + 0.20 + 0.75 * smooth(0.55, 1.05, ax)
    area = smooth(line + 0.10, line - 0.12, y) * smooth(-0.15, 0.20, z) * smooth(mouth - 1.30, mouth - 1.0, y) * (1 - lips)
    N = kit.normals(V, F)
    chin = np.exp(-(ax / 0.5) ** 2) * smooth(mouth - 0.1, mouth - 0.6, y)
    thick = area * (0.13 + 0.26 * chin + 0.05 * noise(V * 5.0) + 0.05 * noise(V * v(14, 4, 14)))
    P = V + N * thick[:, None] + v(0, -0.16, 0.05) * (area * chin)[:, None]
    m = (area > 0.16)[F].all(1)
    bv, bf, _ = kit.keep(P, F, m)
    if len(bf):
        fig.add(f'beard{who}', 'hair', bv, bf, bone='head', target=700, uv=np.stack([bv[:, 0] * 2.2, bv[:, 1]], -1))


def hair(fig):
    """What shows under a helmet: short at the back and sides, or the flow."""
    from sdf import both, cut, ell, mesh, noise, plane, union
    f = ell((0, -0.10, -0.16), (1.27, 1.42, 1.68))
    f = both(f, plane((0, 0, 0.12), (0, -0.55, 1)))
    f = cut(f, plane((0, -1.30, 0), (0, 1, 0)), k=0.1)
    f = cut(f, both(plane((0, -0.35, 0), (0, 1, 0.55)), plane((0, 0, -0.55), (0, 0, -1))), k=0.1)
    g = lambda p: f(p) + 0.05 * noise(p * v(4.5, 1.2, 4.5))
    hv, hf = mesh(g, (-1.6, -1.8, -2.1), (1.6, 1.6, 0.8), 0.08)
    hv, hf = kit.tidy(hv, hf, 1, 700)
    fig.add('hair', 'hair', hv, hf, bone='head', uv=np.stack([hv[:, 0] * 2.2, hv[:, 1]], -1))
    # Out from under the helmet, over the ears and the collar, curling up at the ends.
    locks = []
    rng = np.random.default_rng(7)
    for a in np.linspace(-2.05, 2.05, 23):
        s, c = np.sin(a), -np.cos(a)
        r0 = v(s * 1.22, 0, c * 1.55 - 0.14)
        d = v(s, 0, c)
        long = 2.35 - 0.85 * smooth(1.2, 2.0, abs(a)) + rng.uniform(-0.25, 0.25)
        flip = rng.uniform(0.25, 0.55)
        locks.append(tube_of([r0 + v(0, -0.35, 0), r0 + d * 0.10 + v(0, -1.0, 0), r0 * v(0.95, 1, 0.98) + d * 0.02 + v(rng.uniform(-0.1, 0.1), -long + 0.45, -0.05), r0 * v(0.95, 1, 1) + d * flip + v(0, -long + 0.12, 0)], [0.24, 0.25, 0.20, 0.06]))
    f2 = union(*locks, k=0.10)
    h = lambda p: f2(p) + 0.045 * noise(p * v(7.5, 1.6, 7.5))
    hv, hf = mesh(h, (-2.3, -3.0, -2.6), (2.3, 0.1, 1.5), 0.075)
    hv, hf = kit.tidy(hv, hf, 1, 1300)
    # The ends hang on the shoulders and swing with them a little.
    low = smooth(-1.3, -2.6, hv[:, 1]) * 0.45
    R, o = fig.f['head']
    fig.add('flow', 'hair', hv @ R + o, hf, w={'head': 1 - low, 'torso': low}, uv=np.stack([hv[:, 0] * 2.2, hv[:, 1]], -1))


def tube_of(points, radii):
    from sdf import tube
    return tube(points, radii)


def spread(w, F, n, times):
    """Even the weights out along the cloth."""
    from scipy.sparse import coo_matrix, diags
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    A = coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    A.data[:] = 1
    A = diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A
    names = list(w)
    W = np.stack([np.broadcast_to(w[k], n) for k in names], -1).astype(float)
    for _ in range(times):
        W = 0.4 * W + 0.6 * (A @ W)
    W /= W.sum(1, keepdims=True)
    return {k: W[:, i] for i, k in enumerate(names)}


def straighten(value, V, on, keep=0.12):
    """
    A print follows the cut of the cloth, not every small wrinkle: fit the garment coordinate over the points `on` as a
    smooth function of where the cloth hangs, and keep only a little of the ripple. The other points get it too, so a
    print runs cleanly over the seam.
    """
    from itertools import combinations_with_replacement as pick
    c = V[on].mean(0)
    q = (V - c) / np.abs(V[on] - c).max(0)
    A = np.stack([np.ones(len(q))] + [np.prod(q[:, i], axis=1) for d in range(1, 6) for i in pick(range(3), d)], -1)
    B = A[on]
    fit = A @ np.linalg.solve(B.T @ B + 1e-4 * np.eye(A.shape[1]), B.T @ value[on])
    return np.where(on, fit + (value - fit) * keep, fit)


def carry(uv, V, F, X, i):
    """What the print reads at points X, each near point i of the cloth: from the nearest point, and on along the slope there."""
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    d, du = V[e[:, 1]] - V[e[:, 0]], uv[e[:, 1]] - uv[e[:, 0]]
    M, R = np.zeros((len(V), 3, 3)), np.zeros((len(V), 3, 2))
    np.add.at(M, e[:, 0], d[:, :, None] * d[:, None, :])
    np.add.at(R, e[:, 0], d[:, :, None] * du[:, None, :])
    G = np.linalg.solve(M + 1e-3 * np.eye(3), R)
    return uv[i] + np.einsum('nk,nkj->nj', X - V[i], G[i])


def soft(fig, build, long=False, cache=None):
    j = fig.j
    P, up = j['pelvis'], j['up']
    if cache and os.path.exists(cache):
        V, F, r = pickle.load(open(cache, 'rb'))
    else:
        V, F, r, _ = body.jersey(j, build)
        if cache:
            pickle.dump((V, F, r), open(cache, 'wb'))
    arm, along, t, seam, side = r['arm'], r['along'], r['t'], r['seam'], r['side']
    w = {}
    pelvis = 1 - smooth(-0.6, 2.6, t)
    for i, (s, n) in enumerate(((1, 'L'), (-1, 'R'))):
        mine = side == s
        a = np.where(mine, smooth(-1.1, 1.5, seam), 0)
        # Below the armpit the body of the sweater stays with the body when he lifts his arms.
        a = np.where(arm == 0, a * smooth(3.4, 6.0, t), a)
        a = np.where((arm == s), np.maximum(a, smooth(0.0, 0.45, along)), a)
        fore = np.where(arm == s, smooth(0.72, 1.28, along), 0)
        w['upper' + n] = a * (1 - fore)
        w['fore' + n] = a * fore
        # The hem rides on the thighs a little.
        w['thigh' + n] = np.where(arm == 0, 0.2 * smooth(-0.6, -2.4, t) * smooth(-0.6, 1.2, r['x'] * s), 0)
    rest = 1 - sum(w.values())
    w['pelvis'], w['torso'] = rest * pelvis, rest * (1 - pelvis)
    # Cloth gives gradually: let every point's hold run into its neighbours', or the armpit tears when he lifts his arms.
    w = spread(w, F, len(V), 45)
    # Front, back and sleeves are printed differently: decided face by face.
    fa = arm[F]
    sleeve = (fa != 0).sum(1) >= 2
    back = r['z'][F].mean(1) < 0.0
    px, pt = (straighten(q, V, arm == 0) for q in (r['x'], t))
    pz, pa = (np.where(V[:, 0] > 0, straighten(q, V, arm == 1), straighten(q, V, arm == -1)) for q in (r['z'], along))
    fm = np.where(sleeve, MATS.index('sleeve'), np.where(back, MATS.index('jerseyB'), MATS.index('jerseyF')))
    fig.add('body', None, V, F, w=w, uv=np.stack([px, pt], -1), face_mat=fm, target=13000)
    # Which print a point takes goes by the piece of cloth it is drawn on, so nothing smears across the shoulder seam.
    fig.parts[-1]['uv2'] = np.stack([pz, pa], -1).astype(np.float32)

    # The collar: a ribbed ring sewn round the neck hole.
    from sdf import mesh, torus_arc
    Rn = frame(up * 0.8 + v(0, 0.35, 0.02), (0, 0, 1))
    ring = torus_arc(j['neck'] + up * 0.10 + v(0, 0.12, 0.02), Rn, 1.16, 0.26, -np.pi, np.pi, 1.5)
    cv, cf = mesh(ring, j['neck'] - 2.2, j['neck'] + 2.2, 0.10)
    cv, cf = kit.tidy(cv, cf, 1, 520)
    fig.add('body', 'jerseyF', cv, cf, w={'torso': np.ones(len(cv))}, uv=np.stack([np.zeros(len(cv)), np.full(len(cv), 9.0)], -1))

    pv, pf = body.pants(j, build, long)
    w = {}
    ts, sides = {}, smooth(-0.7, 0.7, pv[:, 0])
    for i, n in enumerate('LR'):
        Hp, K = j['hips'][i], j['knees'][i]
        d = K - Hp
        ts[n] = (pv - Hp) @ d / (d @ d)
        part = sides if i == 0 else 1 - sides
        w['thigh' + n] = part * smooth(-0.22, 0.42, ts[n])
        if long:
            Fo = j['feet'][i]
            e = Fo - K
            shin = smooth(-0.12, 0.12, (pv - K) @ e / (e @ e)) * smooth(0.8, 1.02, ts[n] + 0.0 * ts[n]) if False else smooth(-0.10, 0.10, (pv - K) @ e / (e @ e))
            shin = np.where(pv[:, 1] < K[1] + 1.2, shin, 0)
            w['shin' + n] = w['thigh' + n] * shin
            w['thigh' + n] = w['thigh' + n] * (1 - shin)
    w['pelvis'] = 1 - sum(w.values())
    out = np.where(pv[:, 0] > 0, pv[:, 0] - j['hips'][0][0], -(pv[:, 0] - j['hips'][1][0]))
    fig.add('body', 'trousers' if long else 'pants', pv, pf, w=w, uv=np.stack([out, np.where(pv[:, 0] > 0, ts['L'], ts['R'])], -1), target=3600)

    if not long:
        sv, sf = body.socks(j, build)
        w, uv = {}, np.zeros((len(sv), 2), np.float32)
        for i, n in enumerate('LR'):
            K, Fo = j['knees'][i], j['feet'][i]
            d = (Fo - K) / np.linalg.norm(Fo - K)
            mine = (sv[:, 0] > 0) == (i == 0)
            t = (sv - K) @ d
            foot = smooth(4.3, 5.6, t)
            shin = smooth(-0.9, 0.35, t)
            w['thigh' + n] = np.where(mine, 1 - shin, 0)
            w['foot' + n] = np.where(mine, foot, 0)
            w['shin' + n] = np.where(mine, shin * (1 - foot), 0)
            uv[mine] = np.stack([sv[mine][:, 0] - K[0], t[mine]], -1)
        fig.add('body', 'sock', sv, sf, w=w, uv=uv, target=2200)


def skater(folder):
    fig = Figure('skater')
    soft(fig, body.Build(), cache='/tmp/sculpt/jersey_skater.pkl')
    face(fig, folder, range(6))
    for i, n in enumerate('LR'):
        fig.pieces('body', 'hand' + n, gear.glove((1, -1)[i]))
        fig.pieces('body', 'foot' + n, gear.skate())
    fig.pieces('body', 'stick', gear.stick())
    fig.pieces('body', 'blade', gear.blade())
    fig.pieces('helmet', 'head', gear.helmet())
    fig.pieces('cage', 'head', gear.cage())
    fig.pieces('visor', 'head', gear.visor())
    return fig


def referee(folder):
    fig = Figure('referee')
    soft(fig, body.Build(bulk=0.96, belly=0.15, pads=0.62), long=True, cache='/tmp/sculpt/jersey_ref.pkl')
    face(fig, folder, [1])
    for i, n in enumerate('LR'):
        fig.pieces('body', 'hand' + n, gear.fist((1, -1)[i]))
        fig.pieces('body', 'foot' + n, gear.skate())
    fig.pieces('helmet', 'head', gear.helmet())
    fig.pieces('visor', 'head', gear.visor())
    return fig


def goalie(folder):
    fig = Figure('goalie')
    soft(fig, body.Build(bulk=1.13, pads=1.22, goalie=True), cache='/tmp/sculpt/jersey_goalie.pkl')
    face(fig, folder, [0, 2, 4])
    # He catches with his left.
    fig.pieces('body', 'handL', G.trapper())
    fig.pieces('body', 'handR', G.mirror(G.blocker()) + gear.glove(-1))
    for i, n in enumerate('LR'):
        fig.pieces('body', 'foot' + n, gear.skate())
        # The shin bone's y runs down the leg: stand the pad up in it.
        turn = np.diag([-1.0, -1.0, 1.0]).astype(np.float32)
        for name, V, F, mat in G.leg_pad((1, -1)[i]):
            k = len(fig.parts)
            fig.add('body', mat, V @ turn, F, bone='shin' + n, uv=np.stack([V[:, 0] * (1, -1)[i], V[:, 1]], -1), target=2600 if mat == 'pad' else None)
    fig.pieces('body', 'stick', G.stick())
    fig.pieces('body', 'blade', gear.blade(True))
    fig.pieces('helmet', 'head', G.mask())
    return fig


def thin(p, ratio):
    """Fewer triangles, with everything a point carries fetched from the nearest point of the full mesh."""
    V, F = p['V'], p['F']
    want = p['target'] or len(F)
    want = int(want * ratio) if len(F) > 150 else len(F)
    if want < len(F) * 0.97:
        nv, nf = kit.tidy(V, F, 0, want)
        _, i = kit.near(nv, V)
    else:
        nv, nf, i = V, F, np.arange(len(V))
    fm = None
    if p['face_mat'] is not None:
        c = nv[nf].mean(1)
        _, k = kit.near(c, V[F].mean(1))
        fm = p['face_mat'][k]
    return nv, nf, i, fm


def export(fig, path, ratio=1.0, rays=48, MATS=MATS, BONES=BONES):
    # What throws shade on the rest. Of the heads, only the first one listed: they all sit in the same place.
    heads = [g for g in dict.fromkeys(p['group'] for p in fig.parts) if g.startswith('face')][1:]
    blocks = [p for p in fig.parts if p['group'] not in ('visor', 'cage', 'flow', *heads) and not p['group'].startswith('beard') and p['mat'] not in ('blacktape', 'carbon', 'tape', 'stickband', 'paint')]
    n, faces = 0, []
    for p in blocks:
        faces.append(p['F'] + n)
        n += len(p['V'])
    solid = (np.concatenate([p['V'] for p in blocks]), np.concatenate(faces))
    groups = {}
    # Points are whole numbers of 1/unit, and must fit in sixteen bits.
    unit = min(1024, int(32000 / max(np.abs(p['V']).max() for p in fig.parts)))
    for p in fig.parts:
        V, F, i, fm = thin(p, ratio)
        N = p['N'][i]
        W = np.zeros((len(V), len(BONES)), np.float32)
        for b, x in p['w'].items():
            W[:, BONES.index(b)] = np.asarray(x)[i]
        order = np.argsort(-W, 1)[:, :4]
        ww = np.take_along_axis(W, order, 1)
        ww = np.maximum(ww, 0)
        ww /= ww.sum(1, keepdims=True)
        loose = p['mat'] in ('carbon', 'tape', 'stickband', 'blacktape', 'paint')
        ao = np.ones(len(V)) if loose else kit.shade(V, N, solid, rays)
        # Take the speckle out of it.
        for _ in range(2):
            s, c = ao.copy(), np.ones(len(V))
            for a, b in ((0, 1), (1, 2), (2, 0)):
                np.add.at(s, F[:, a], ao[F[:, b]])
                np.add.at(c, F[:, a], 1)
            ao = s / c
        if fm is None:
            fm = np.full(len(F), MATS.index(p['mat']))
        # A point shared by two materials becomes two points.
        key = F.ravel().astype(np.int64) * 64 + np.repeat(fm, 3)
        u, inv = np.unique(key, return_inverse=True)
        src, mat = u // 64, u % 64
        g = groups.setdefault(p['group'], dict(rows=[], index=[], n=0))
        rows = np.zeros(len(u), dtype=[('p', '<i2', 4), ('n', 'i1', 4), ('uv', '<i2', 2), ('c', 'u1', 4), ('b', 'u1', 4), ('w', 'u1', 4)])
        rows['p'][:, :3] = np.round(V[src] * unit)
        rows['p'][:, 3] = mat
        rows['n'][:, :3] = np.round(N[src] * 127)
        read = (lambda q: carry(q, p['V'], p['F'], V, i)) if p['uv'].shape[1] == 2 and p['mat'] != 'skin' and len(V) < len(p['V']) else (lambda q: q[i])
        uv = read(p['uv'])[src]
        if 'uv2' in p:
            uv = np.where((mat == MATS.index('sleeve'))[:, None], read(p['uv2'])[src], uv)
        rows['uv'] = np.round(np.clip(uv, -31, 31) * 1024)
        rows['c'][:, :3] = np.round(np.clip(p['tint'][i][src], 0, 1) * 255)
        rows['c'][:, 3] = np.round(np.clip(ao[src], 0, 1) * 255)
        rows['b'] = order[src]
        q = np.round(ww[src] * 255).astype(int)
        q[:, 0] += 255 - q.sum(1)
        rows['w'] = q
        g['rows'].append(rows)
        g['index'].append(inv.reshape(-1, 3) + g['n'])
        g['n'] += len(u)
    head = dict(unit=unit, mats=MATS, bones=BONES, groups=[], joints={k: (np.asarray(x).round(5).tolist()) for k, x in (fig.j or {}).items()})
    blob = b''
    for name, g in groups.items():
        rows, index = np.concatenate(g['rows']), np.concatenate(g['index'])
        wide = len(rows) > 65535
        head['groups'].append(dict(name=name, verts=len(rows), at=len(blob), tris=len(index), wide=wide))
        blob += rows.tobytes()
        blob += index.astype('<u4' if wide else '<u2').tobytes()
        blob += b'\0' * (-len(blob) % 4)
        print(fig.kind, name, len(rows), 'points', len(index), 'triangles')
    h = json.dumps(head, separators=(',', ':')).encode()
    h += b' ' * (-len(h) % 4)
    os.makedirs(OUT, exist_ok=True)
    data = base64.b64encode(struct.pack('<4sI', b'BLH1', len(h)) + h + blob).decode()
    with open(os.path.join(OUT, path), 'w') as f:
        json.dump({'format': 'BLH1 figure, base64; see src/match/view3d/model.ts', 'data': data}, f)


if __name__ == '__main__':
    folder = sys.argv[1]
    for kind in sys.argv[2:] or ['skater', 'goalie', 'referee']:
        kit.reset()
        fig = dict(skater=skater, goalie=goalie, referee=referee)[kind](folder)
        export(fig, f'{kind}.json')
        export(fig, f'{kind}_lo.json', 0.34, 24)
