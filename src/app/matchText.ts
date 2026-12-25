/**
 * The words on the goal card, the penalty card and the scoring summary. Pure: no Phaser here, so they can be tested.
 * Plain text until the broadcast graphics are re-issued (Decision 86).
 */
import { fullLine, shortLine } from '../dynasty/pickupRoster';
import type { RosterPlayer } from '../dynasty/pickupRoster';
import type { Regular } from '../dynasty/regulars';
import { clockText, periodText } from '../match/sim/match';
import type { GoalRecord, MatchState, Penalty } from '../match/sim/match';

/** What the two sides are called on the cards and panels: Pick-Up's working names, or a season's teams; and the short of it. */
export const SIDES: { names: [string, string]; short: [string, string] } = { names: ['Home', 'Away'], short: ['Home', 'Away'] };

const side = (team: 0 | 1): string => SIDES.names[team];
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);

/** Four lines: who scored, who helped, when, and the score. */
/** The tag under a skater on the ice: "19 Kowalski". Short, because it moves with him. */
export function nameTag(roster: readonly RosterPlayer[], index: number): string {
  const p = roster[index];
  return p ? `${p.number} ${p.last}` : '';
}

/** The tag under the teammate a pass would go to: his number only. */
export function numberTag(roster: readonly RosterPlayer[], index: number): string {
  const p = roster[index];
  return p ? `${p.number}` : '';
}

export function goalCardLines(m: MatchState, goal: GoalRecord, roster: readonly RosterPlayer[], score: readonly [number, number]): string[] {
  const who = roster[goal.scorer];
  // His goals tonight, counting this one.
  const tally = m.goals.filter((g) => g.scorer === goal.scorer && goal.scorer >= 0).length;
  const helpers = goal.assists.map((i) => roster[i]).filter((p): p is RosterPlayer => p !== undefined);
  return [
    `${side(goal.team)} goal${goal.powerPlay ? '  -  power play' : ''}`,
    who ? `${fullLine(who)} (${tally})` : 'Off a defender',
    helpers.length ? `Assists: ${helpers.map((p) => `#${p.number} ${p.last}`).join(', ')}` : who ? 'Unassisted' : '',
    `${periodText(goal.period)} ${clockText(goal.time)}     ${SIDES.names[0]} ${score[0]}  ${SIDES.names[1]} ${score[1]}`,
  ];
}

/** Four lines: who is going to the box, what for, and for how long. */
export function penaltyCardLines(m: MatchState, pen: Penalty, roster: readonly RosterPlayer[]): string[] {
  const who = roster[pen.skater];
  return [`${side(pen.team)} penalty`, who ? fullLine(who) : `${side(pen.team)} skater`, cap(pen.foul), `2 minutes     ${periodText(m.period)} ${clockText(m.clock)}`];
}

/** The line under the scorebug while penalties are being served: "#19 Kowalski tripping 0:14". */
export function penaltyClockLine(m: MatchState, roster: readonly RosterPlayer[]): string {
  return m.penalties
    .map((p) => {
      const who = roster[p.skater];
      return `${who ? `#${who.number} ${who.last}` : side(p.team)} ${p.foul} ${clockText(p.left)}`;
    })
    .join('   ');
}

/** One goal on the summary: "1st 2:49 Home #93 E. Sanddal (#17, #5) PP". */
export function scoringLine(goal: GoalRecord, roster: readonly RosterPlayer[]): string {
  const who = roster[goal.scorer];
  const helpers = goal.assists.map((i) => roster[i]).filter((p): p is RosterPlayer => p !== undefined);
  const assists = helpers.length ? ` (${helpers.map((p) => `#${p.number}`).join(', ')})` : '';
  return `${periodText(goal.period)} ${clockText(goal.time)} ${side(goal.team)} ${who ? shortLine(who) : 'off a defender'}${assists}${goal.powerPlay ? ' PP' : ''}`;
}

/** The goals for the summary panel, newest last, in at most `rows` lines: older goals fold into a count. */
export function scoringLines(m: MatchState, roster: readonly RosterPlayer[], rows: number): string[] {
  if (!m.goals.length) return ['No scoring'];
  if (m.goals.length <= rows) return m.goals.map((g) => scoringLine(g, roster));
  const shown = m.goals.slice(-(rows - 1));
  return [`${m.goals.length - shown.length} earlier goals`, ...shown.map((g) => scoringLine(g, roster))];
}

// ---- the public-access version of all that (creative director, Dec 25: it has to scream beer league)

/** #79 "Two Beers" Rodovich */
export function calledLine(p: RosterPlayer, who: Regular | undefined): string {
  return who ? `#${p.number} "${who.nick}" ${p.last}` : fullLine(p);
}

/** "Mortician, 50" */
export function lifeLine(who: Regular | undefined): string {
  return who ? `${who.job}, ${who.age}` : '';
}

/** What time it is. Beer league gets the ice when nobody else wants it. */
export const NIGHT = { hour: 22, minute: 45, day: 'Tue', /** Minutes on the wall that a period takes, with the break after it. */ period: 24 } as const;

export function nightClock(m: Pick<MatchState, 'period' | 'clock' | 'phase'>, periodSeconds: number): string {
  const gone = m.period - 1 + (m.phase === 'intermission' || m.phase === 'final' ? 1 : Math.max(0, Math.min(1, 1 - m.clock / Math.max(1, periodSeconds))) * 0.8);
  const at = NIGHT.hour * 60 + NIGHT.minute + Math.floor(gone * NIGHT.period);
  const hour = Math.floor(at / 60) % 24;
  // Past midnight it is tomorrow, and somebody has work.
  const day = at >= 24 * 60 ? 'Wed' : NIGHT.day;
  return `${day} ${hour % 12 || 12}:${String(at % 60).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

const GOAL_QUIPS = ['First one since the new hip.', 'He will be insufferable at work.', 'His group chat already knows.', 'Doctor said no shooting. Doctor was right.', 'Pointed at the stands. Nobody is in the stands.', 'Wants the puck. It is the only puck.', 'Asked the camera if it got that. It did not.', 'That is his whole month.', 'Closed his eyes. It is his system.', 'Has already told it wrong twice.'];
const AGAIN_QUIPS = ['Somebody check his ID.', 'He is going to want a contract.', 'Two in one night. Call his mother.', 'Sandbagger. Everyone is saying it.', 'There goes the fee waiver.'];
const FOUL_QUIPS: Readonly<Record<string, readonly string[]>> = {
  tripping: ['Says the ice did it.', 'He was falling anyway.', 'Took a man down with him. Company.'],
  hooking: ['Needed something to hang on to.', 'It is how he gets around.', 'Calls it a tow.'],
  slashing: ['Says it was a wave.', 'Chopping wood. Wrong place.', 'New stick. Wanted to see.'],
  roughing: ['They car-pooled here.', 'About a parking spot, apparently.', 'They will be sharing nachos by midnight.'],
  boarding: ['No brakes. Never had them.', 'He was aiming for the door.', 'The boards are fine. Thanks for asking.'],
};

/** One line under a goal or a call. The same goal always gets the same one. */
export function goalQuip(goal: GoalRecord, tally: number, seed: number): string {
  const list = tally > 1 ? AGAIN_QUIPS : GOAL_QUIPS;
  return list[Math.abs(seed + Math.round(goal.time) * 7 + goal.period * 31) % list.length] ?? '';
}
export function foulQuip(pen: Penalty, seed: number): string {
  const list = FOUL_QUIPS[pen.foul] ?? ['He knows what he did.'];
  return list[Math.abs(seed + pen.skater * 5) % list.length] ?? '';
}

/** What is on the community bulletin board while nothing is happening. */
export const NOTICES: readonly string[] = [
  'Lost and found: one upper denture', 'Whoever parked on the ice machine ramp: please', 'Snack bar closed at nine. Machine takes quarters', 'Gary: league fees', 'Loser buys. House rule', 'Do not feed the goalie', 'Public skate is Friday. Bring somebody you like',
  'Tonight’s camera is Doug', 'Shower three is out again', 'Reminder: this is a no-contact league', 'Found: child’s mitten. Also a child’s beer mug', 'Channel 9 is looking for a second camera. And a tripod', 'If your truck is a blue one, it is moving',
];
export function notice(seed: number, count: number): string {
  return NOTICES[Math.abs(seed * 3 + count * 5) % NOTICES.length] ?? '';
}

/** What a star of the game wins. */
export const PRIZES = ['Wins a pitcher', 'Wins wings, mild', 'Wins a ride home'] as const;

/**
 * The bar tab: a round for every goal you let in, one for every trip to the box, and one for every four times your side
 * fell over. Whoever owes more has a long night.
 */
export function barTab(m: MatchState, score: readonly [number, number], falls: readonly [number, number]): [number, number] {
  const tab = (t: 0 | 1): number => score[t === 0 ? 1 : 0] + Math.round(m.stats[t].pim / 2) + Math.floor(falls[t] / 4);
  return [tab(0), tab(1)];
}
