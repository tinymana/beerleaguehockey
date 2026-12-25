/**
 * The rules a Pick-Up game is played under, as the Options screen sets them.
 * Pure data and small functions (tested); only load and save touch the browser.
 * The choices offered are for trying things out: none of them is approved balance.
 */
import { MATCH } from '../match/sim/match';
import { LEVELS, SKILL_LEVELS } from '../match/sim/skill';

export interface GameRules {
  periodSeconds: number;
  icing: boolean;
  offside: boolean;
  penalties: boolean;
  /** 0 is no overtime: a tie goes straight to the shootout. */
  overtimeSeconds: number;
  overtimeSkaters: number;
  /** Bronze, silver or gold (an index into SKILL_LEVELS): how well everyone in a Pick-Up game skates, and how rough it gets. */
  level: number;
  /** The 2.5D rink, or the overhead one from the supplied art. For every game, not only Pick-Up. */
  view3d: boolean;
  /** How much of the 2.5D picture to draw. Auto starts with the best this machine should manage and eases off if it struggles. */
  picture: number;
  sound: boolean;
  /** What the players shout at each other, over their heads. */
  chirps: boolean;
  /** Touch controls: the stick under the left thumb, or the right. */
  lefty: boolean;
}

export type RuleKey = keyof GameRules;

/** What a new player gets: the creative director's rulings (Decisions 86, 95). */
export const DEFAULT_RULES: Readonly<GameRules> = { periodSeconds: 180, icing: true, offside: true, penalties: true, overtimeSeconds: 120, overtimeSkaters: 3, level: 1, view3d: true, picture: 0, sound: true, chirps: true, lefty: false };

const clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const onOff = (v: number | boolean): string => (v ? 'On' : 'Off');

export interface RuleRow {
  key: RuleKey;
  label: string;
  /** The values offered, in order. */
  choices: readonly (number | boolean)[];
  show: (value: number | boolean) => string;
  /** The rules of a Pick-Up game, or how the game runs on this machine. */
  group: 'rules' | 'machine';
  /** Only means something on a touch screen. */
  touch?: boolean;
}

export const RULE_ROWS: readonly RuleRow[] = [
  { key: 'level', label: 'Skill level', choices: [0, 1, 2], show: (v) => LEVELS[SKILL_LEVELS[Number(v)] ?? 'silver'].label, group: 'rules' },
  { key: 'periodSeconds', label: 'Period length', choices: [60, 120, 180, 300], show: (v) => clock(Number(v)), group: 'rules' },
  { key: 'icing', label: 'Icing', choices: [true, false], show: onOff, group: 'rules' },
  { key: 'offside', label: 'Offside', choices: [true, false], show: onOff, group: 'rules' },
  { key: 'penalties', label: 'Penalties', choices: [true, false], show: onOff, group: 'rules' },
  { key: 'overtimeSeconds', label: 'Overtime', choices: [0, 60, 120, 180], show: (v) => (v ? clock(Number(v)) : 'Off'), group: 'rules' },
  { key: 'overtimeSkaters', label: 'Overtime skaters', choices: [3, 4, 5], show: (v) => `${v} on ${v}`, group: 'rules' },
  { key: 'view3d', label: 'Rink view', choices: [true, false], show: (v) => (v ? 'Broadcast' : 'Classic'), group: 'machine' },
  { key: 'picture', label: 'Picture', choices: [0, 1, 2], show: (v) => ['Auto', 'Best', 'Fast'][Number(v)] ?? 'Auto', group: 'machine' },
  { key: 'sound', label: 'Sound', choices: [true, false], show: onOff, group: 'machine' },
  { key: 'chirps', label: 'Chirping', choices: [true, false], show: onOff, group: 'machine' },
  { key: 'lefty', label: 'Stick', choices: [false, true], show: (v) => (v ? 'Right thumb' : 'Left thumb'), group: 'machine', touch: true },
];

/** The rules put back to the rulings. How the game runs on this machine (picture, sound, thumbs) is left alone. */
export function standardRules(rules: GameRules): GameRules {
  const back = Object.fromEntries(RULE_ROWS.filter((r) => r.group === 'rules').map((r) => [r.key, DEFAULT_RULES[r.key]]));
  return { ...rules, ...back };
}

/** Read saved rules, keeping only values that are on the lists; anything else falls back to the default. Never throws. */
export function parseRules(text: string | null): GameRules {
  const out: GameRules = { ...DEFAULT_RULES };
  if (!text) return out;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return out;
  }
  if (typeof raw !== 'object' || raw === null) return out;
  for (const row of RULE_ROWS) {
    const v = (raw as Record<string, unknown>)[row.key];
    if ((typeof v === 'number' || typeof v === 'boolean') && row.choices.includes(v)) (out as unknown as Record<string, number | boolean>)[row.key] = v;
  }
  return out;
}

/** Are these the standard rules? */
export const isDefault = (rules: GameRules): boolean => RULE_ROWS.every((r) => r.group !== 'rules' || rules[r.key] === DEFAULT_RULES[r.key]);

/** Put the lengths into the game's match data, and return the on-off switches for the simulation. Call before a game is set up. */
export function applyRules(rules: GameRules): { icing: boolean; offside: boolean; penalties: boolean } {
  MATCH.periodSeconds = rules.periodSeconds;
  MATCH.overtimeSeconds = rules.overtimeSeconds;
  MATCH.overtimeSkaters = rules.overtimeSkaters;
  return { icing: rules.icing, offside: rules.offside, penalties: rules.penalties };
}

const STORAGE_KEY = 'blh.rules.v1';

export function loadRules(): GameRules {
  try {
    return parseRules(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_RULES };
  }
}

export function saveRules(rules: GameRules): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Storage is unavailable (private window): the rules still hold for this visit.
  }
}
