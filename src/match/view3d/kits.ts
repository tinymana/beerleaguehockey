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
  /** His other sock, when it is from another pair. */
  sock2?: number;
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

/**
 * What people dig out of the garage (creative director, Dec 25: it has to look like beer league from the cheap seats): every
 * helmet he has had since high school, his brother's pants, gloves from three teams ago.
 */
const GARAGE = {
  helmet: [0x121417, 0xe4e6e6, 0xe4e6e6, 0xb3191f, 0x1c4aa8, 0xe0b81c, 0x1d6b3a, 0x7fb4dc, 0xd9641c, 0x4b2a6b],
  gloves: [0x121417, 0x8a5a2c, 0xa51d22, 0xd8a51e, 0x1d5c36, 0x1c3f8c, 0xd8dadb, 0x5c2f7a],
  pants: [0x121417, 0x121417, 0x8c1a20, 0x1b4f30, 0x1b2f63, 0x5a3b20, 0x4a4e55, 0x4f2a63],
  socks: [0x121417, 0xdfe1e2, 0xc8341e, 0xd9a520, 0x1f6a3d, 0x2458b0, 0xd67a1c, 0x6d737a],
} as const;

/** One player's version of the kit. The sweater is always the team's, so you can tell the sides apart; `odd` is the chance each other piece is his own. */
export function mismatched(kit: Kit, odd: number, dice: () => number): Kit {
  const own = (what: keyof typeof GARAGE): number => (dice() < odd ? (GARAGE[what][Math.floor(dice() * GARAGE[what].length)] as number) : kit[what]);
  const mine = { ...kit, helmet: own('helmet'), gloves: own('gloves'), pants: own('pants'), socks: own('socks') };
  // And now and then the dryer has eaten one.
  if (dice() < odd * 0.45) mine.sock2 = GARAGE.socks[Math.floor(dice() * GARAGE.socks.length)] as number;
  // A shirt that has been washed two hundred times is not the blue it was.
  const faded = 1 + dice() * 0.16 * odd;
  return { ...mine, jersey: luma(kit.jersey) > 0.7 ? kit.jersey : shade(kit.jersey, faded) };
}

/** Pick-Up has no teams to take colours from: navy blue against white and red. */
export const PICKUP_COLOURS: readonly [number, number] = [0x15357f, 0xa81c28];
