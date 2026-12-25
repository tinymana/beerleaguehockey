/**
 * How many people come to a game (Decision 115, the creative director: a public skating rink, "max 10 people unless
 * playoffs"). An ordinary night draws a handful; a playoff game fills the place, the final most of all. Pure.
 */
import { Rng } from '../core/rng';
import type { GameStage } from '../dynasty/season';
import { TURNOUT } from '../match/view3d/arena3d';

/** `stage` is null for Pick-Up. The same game always draws the same people. */
export function turnoutFor(stage: GameStage | null, seed: number): number {
  const rng = new Rng(seed).fork('people');
  if (stage === null) return 1 + rng.int(6);
  if (stage === 'regular') return 4 + rng.int(TURNOUT - 3);
  return { quarterfinal: 90, semifinal: 115, final: 150 }[stage];
}
