/**
 * What the two teams wear in the 3D view: plain colours worked out from one team colour. Placeholders, not uniforms:
 * team identities are with the creative director. Pure, so the "can you tell them apart" rule can be tested.
 */
export interface Kit {
  jersey: number;
  trim: number;
  /** A second stripe colour, and the numbers on the back. */
  accent: number;
  number: number;
  pants: number;
  helmet: number;
  socks: number;
  gloves: number;
}

const WHITE = 0xe6e8ea;
const INK = 0x141a2e;

const parts = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
export const luma = (c: number): number => {
  const [r, g, b] = parts(c);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};
export const shade = (c: number, k: number): number => {
  const [r, g, b] = parts(c).map((v) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))))) as [number, number, number];
  return (r << 16) | (g << 8) | b;
};
/** How far apart two colours look, 0 to about 1.7. */
export const apart = (a: number, b: number): number => {
  const [x, y] = [parts(a), parts(b)];
  return Math.hypot(...x.map((v, i) => (v - (y[i] ?? 0)) / 255));
};

/** Team colour all over, light trim. */
export function darkKit(colour: number): Kit {
  const light = luma(colour) > 0.62;
  const trim = light ? INK : WHITE;
  return { jersey: colour, trim, accent: light ? shade(colour, 0.6) : shade(colour, 0.55), number: trim, pants: light ? INK : shade(colour, 0.38), helmet: light ? INK : shade(colour, 0.62), socks: colour, gloves: light ? INK : shade(colour, 0.5) };
}

/** White, trimmed in the team colour. */
export function whiteKit(colour: number): Kit {
  const c = luma(colour) > 0.8 ? 0x5c6b86 : colour;
  // A pale colour makes a number nobody can read on white.
  return { jersey: WHITE, trim: c, accent: shade(c, 0.6), number: luma(c) > 0.5 ? shade(c, 0.55) : c, pants: shade(c, 0.5), helmet: WHITE, socks: WHITE, gloves: shade(c, 0.75) };
}

/** The home side in its colour and the visitors in white, unless the home side is the white one. */
export function kitsFor(home: number, away: number): [Kit, Kit] {
  return apart(home, WHITE) < 0.45 ? [whiteKit(home), darkKit(apart(away, WHITE) < 0.45 ? 0x3a4a6b : away)] : [darkKit(home), whiteKit(away)];
}

/** What people dig out of the garage. */
const OLD_GEAR = [0x121417, 0x121417, 0x1a1c20, 0xdcdedf, 0x18233c, 0x5a1a22, 0x22392c, 0x6d737a, 0x4a3526] as const;

/** One player's version of the kit. The sweater is always the team's, so you can tell the sides apart; `odd` is the chance each other piece is his own. */
export function mismatched(kit: Kit, odd: number, dice: () => number): Kit {
  const own = (team: number): number => (dice() < odd ? (OLD_GEAR[Math.floor(dice() * OLD_GEAR.length)] as number) : team);
  return { ...kit, helmet: own(kit.helmet), gloves: own(kit.gloves), pants: own(kit.pants), socks: own(kit.socks) };
}

/** Pick-Up has no teams to take colours from: navy blue against white and red. */
export const PICKUP_COLOURS: readonly [number, number] = [0x15357f, 0xa81c28];
