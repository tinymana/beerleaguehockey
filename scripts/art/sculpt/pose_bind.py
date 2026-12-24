"""The stance everything is sculpted in: a hockey player's ready crouch. The game reads the same points back from the
exported file, so the mesh and the animation always agree about where every joint was."""
import numpy as np

V = lambda *p: np.array(p, dtype=np.float32)

BODY = dict(hipHalf=1.45, thigh=5.6, shin=5.5, ankle=1.9, torso=7.3, shoulderHalf=2.75, shoulderDrop=0.95, upperArm=4.0, foreArm=4.5)


def bend(a, b, l1, l2, pole):
    d = b - a
    n = min(np.linalg.norm(d), l1 + l2 - 1e-3)
    u = d / np.linalg.norm(d)
    along = (l1 * l1 - l2 * l2 + n * n) / (2 * n)
    out = np.sqrt(max(0, l1 * l1 - along * along))
    s = pole - u * (pole @ u)
    return a + u * along + s / np.linalg.norm(s) * out


def bind():
    B = BODY
    pelvis = V(0, 10.1, -1.7)
    lean = np.radians(30)
    up = V(0, np.cos(lean), np.sin(lean))
    neck = pelvis + up * B['torso']
    hips = [pelvis + V(s * B['hipHalf'], 0, 0) for s in (1, -1)]
    at = neck - up * B['shoulderDrop']
    shoulders = [at + V(s * B['shoulderHalf'], 0, 0) for s in (1, -1)]
    feet = [V(s * 2.9, B['ankle'], 0.2) for s in (1, -1)]
    hands = [V(s * 4.7, 9.6, 5.6) for s in (1, -1)]
    knees = [bend(hips[i], feet[i], B['thigh'], B['shin'], V((1, -1)[i] * 0.35, 0.2, 1)) for i in (0, 1)]
    elbows = [bend(shoulders[i], hands[i], B['upperArm'], B['foreArm'], V((1, -1)[i] * 1.0, -0.5, -0.9)) for i in (0, 1)]
    head = neck + V(0, 2.75, 1.05)
    return dict(pelvis=pelvis, neck=neck, up=up, hips=hips, shoulders=shoulders, elbows=elbows, hands=hands, knees=knees, feet=feet, head=head, gaze=V(0, 0, 1))


if __name__ == '__main__':
    for k, x in bind().items():
        print(k, np.round(x, 2))
