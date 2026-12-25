/**
 * Moving about a screen with arrow keys or a gamepad when nothing is laid out in a grid on purpose: from the box you are
 * on, the nearest one in the direction you pushed. Pure arithmetic, so it can be tested.
 */
export interface Box { left: number; top: number; right: number; bottom: number }
export type Way = 'up' | 'down' | 'left' | 'right';

/** Which of `boxes` to go to from number `from`, or -1 when there is nothing that way. */
export function pickNext(boxes: readonly Box[], from: number, way: Way): number {
  const at = boxes[from];
  if (!at) return boxes.length ? 0 : -1;
  const down = way === 'up' || way === 'down';
  const sign = way === 'down' || way === 'right' ? 1 : -1;
  let best = -1;
  let least = Infinity;
  boxes.forEach((b, i) => {
    if (i === from) return;
    // How far on it is, edge to edge, and how far out of line. Overlapping by a hair still counts as next.
    const [near, far] = down ? [sign > 0 ? b.top - at.bottom : at.top - b.bottom, (b.top + b.bottom - at.top - at.bottom) / 2] : [sign > 0 ? b.left - at.right : at.left - b.right, (b.left + b.right - at.left - at.right) / 2];
    if (far * sign <= 1 || near < -Math.abs(far)) return;
    const [lo, hi, from0, from1] = down ? [b.left, b.right, at.left, at.right] : [b.top, b.bottom, at.top, at.bottom];
    const off = Math.max(0, lo - from1, from0 - hi);
    const middle = Math.abs((lo + hi) / 2 - (from0 + from1) / 2);
    // Something that lines up beats something nearer that does not. Sideways is stricter: the next row is not "right".
    if (!down && off > 0) return;
    const cost = Math.max(0, near) + off * 4 + middle * 0.05;
    if (cost < least) [least, best] = [cost, i];
  });
  return best;
}
