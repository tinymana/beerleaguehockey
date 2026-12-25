/**
 * Who these people are when they are not playing: a nickname, a job, an age, a build, a way of skating and one line that
 * sums a man up (creative director, Dec 25: "still doesnt scream beer league hockey to me"). Worked out from his name,
 * so the same man is always the same man, and nothing is saved. It is for the picture and the words only: nothing here
 * touches a rating or a result. Pure, tested. Temporary writing, for the creative director's approval.
 *
 * The kinds use the approved archetypes' names (REGISTRIES.md) wherever there is one that fits.
 */
import { Rng } from '../core/rng';

/** How he carries himself on skates, each 0 to 1. */
export interface Form {
  /** Stands straight up on them. */
  stiff: number;
  /** Bent over as if looking for something. */
  hunch: number;
  /** Feet a long way apart, to be safe. */
  wide: number;
  /** Ankles and knees falling in. */
  knock: number;
}

export interface Build { width: number; tall: number; belly: number }

export interface Kind {
  id: string;
  /** The approved archetype this is, or a plain description where there is none. */
  label: string;
  ages: readonly [number, number];
  /** Least and most of each. */
  width: readonly [number, number];
  tall: readonly [number, number];
  belly: readonly [number, number];
  form: Form;
  /** What the announcer says about him. */
  lines: readonly string[];
}

const form = (stiff = 0, hunch = 0, wide = 0, knock = 0): Form => ({ stiff, hunch, wide, knock });

export const SKATER_KINDS: readonly Kind[] = [
  { id: 'junior', label: 'Washed-Up Junior', ages: [27, 36], width: [1, 1.06], tall: [1, 1.05], belly: [0.2, 0.5], form: form(0, 0.1), lines: ['Played junior. Will tell you.', 'Peaked at 17. Has the jacket.', 'Scouted once. By a man in the wrong rink.'] },
  { id: 'rookie', label: 'Rookie', ages: [24, 41], width: [0.92, 1], tall: [0.95, 1.05], belly: [0, 0.3], form: form(1, 0, 0.8, 0.7), lines: ['Learned to stop on Saturday. Mostly.', 'Price tag still on the elbow pads.', 'Thought this was a learn-to-skate.'] },
  { id: 'parent', label: 'Hockey Parent', ages: [34, 48], width: [1.02, 1.1], tall: [0.97, 1.03], belly: [0.5, 0.8], form: form(0.2, 0.2), lines: ['Promised to be home by ten. It is eleven.', 'First night out since the third kid.', 'Has a car seat in the car. And a cooler.'] },
  { id: 'old', label: 'Old Timer', ages: [57, 71], width: [0.98, 1.06], tall: [0.93, 0.98], belly: [0.4, 0.8], form: form(0.5, 0.7, 0.3), lines: ['Both hips are new. The stick is not.', 'Has outlived two rinks and a league.', 'Slower every year, somehow always open.'] },
  { id: 'big', label: 'Beer Leaguer', ages: [31, 52], width: [1.16, 1.22], tall: [1, 1.07], belly: [0.95, 1.2], form: form(0.3, 0, 0.5), lines: ['One speed. Both directions.', 'Counts as two men on the sign-up sheet.', 'Here for the hockey. Mostly.'] },
  { id: 'hog', label: 'Puck Hog', ages: [22, 34], width: [0.94, 1], tall: [0.94, 1], belly: [0, 0.2], form: form(0, 0.35), lines: ['Has never passed. Has been asked.', 'Dangled four guys. Two were his.', 'Films his own warm-up.'] },
  { id: 'gear', label: 'Equipment Guy', ages: [30, 50], width: [0.98, 1.06], tall: [0.98, 1.03], belly: [0.2, 0.6], form: form(0.4), lines: ['Three-hundred-dollar stick. Four of them.', 'New everything. Same result.', 'Has a skate guy. Has a stick guy. No goals.'] },
  { id: 'roller', label: 'Roller Kid', ages: [23, 35], width: [0.93, 1], tall: [0.97, 1.05], belly: [0, 0.2], form: form(0, 0.2, 0.4), lines: ['Cannot stop. Uses the boards.', 'Learned in a parking lot. It shows.'] },
  { id: 'rat', label: 'Rink Rat', ages: [26, 44], width: [0.97, 1.03], tall: [0.96, 1.02], belly: [0.1, 0.4], form: form(0, 0.3), lines: ['Fourth game tonight. Second beer.', 'Knows which shower works. Will not say.', 'Has a key to the building. Nobody gave it to him.'] },
  { id: 'chirper', label: 'Chirper', ages: [28, 45], width: [0.98, 1.08], tall: [0.94, 0.99], belly: [0.3, 0.7], form: form(0.1, 0.2), lines: ['Has not stopped talking since warm-up.', 'Career leader in things said.', 'Two goals this year. Nine hundred opinions.'] },
  { id: 'late', label: 'No-Show', ages: [25, 40], width: [0.95, 1.04], tall: [0.98, 1.05], belly: [0.2, 0.6], form: form(0.3, 0.2, 0.2), lines: ['Dressed in the parking lot.', 'Said he was five minutes away. In September.', 'Forgot his pants. Those are not his pants.'] },
  { id: 'sub', label: 'Journeyman', ages: [24, 55], width: [0.96, 1.08], tall: [0.95, 1.05], belly: [0.2, 0.9], form: form(0.4, 0, 0.3, 0.3), lines: ["Somebody's cousin. Nobody has said whose.", 'Found by the vending machine.', 'Told them he was "decent". He was not.'] },
  { id: 'rough', label: 'Weekend Warrior', ages: [29, 47], width: [1, 1.1], tall: [0.98, 1.04], belly: [0.5, 0.9], form: form(0.2, 0.5), lines: ['Breathing through his mouth on purpose.', 'Had wings at nine. Regrets it now.', 'Desk job all week. Game seven tonight.'] },
];

export const GOALIE_KINDS: readonly Kind[] = [
  { id: 'emergency', label: 'Emergency Goalie', ages: [22, 60], width: [1, 1.05], tall: [0.96, 1.04], belly: [0.2, 0.9], form: form(), lines: ['Answered the text. That was the tryout.', 'Owns the gear. That is the whole story.', 'Not really a goalie. Do not tell them.'] },
  { id: 'free', label: 'Emergency Goalie', ages: [25, 50], width: [1, 1.06], tall: [0.97, 1.04], belly: [0.3, 0.7], form: form(), lines: ['Plays free. Worth every penny.', 'Will play for wings. Is playing for wings.'] },
  { id: 'odd', label: 'Emergency Goalie', ages: [28, 58], width: [0.98, 1.04], tall: [0.96, 1.05], belly: [0.1, 0.6], form: form(), lines: ['Talks to the posts. They answer.', 'Nobody has seen him without the mask.', 'Three games tonight. Not sure which this is.'] },
];

const JOBS = [
  'Roofer', 'Dentist', 'Substitute teacher', 'Night-shift nurse', 'Plumber', 'Claims adjuster', 'Forklift operator', 'Between jobs', 'Vice principal', 'Wedding DJ', 'Mortician', 'School bus driver', 'Tax guy', 'Drywaller', 'Mattress salesman',
  'Divorce lawyer', 'Cable guy', 'Butcher', 'Youth pastor', 'Pool cleaner in winter', 'Regional manager', 'Tow truck driver', 'Weatherman', 'Septic services', 'Cat groomer', 'Locksmith', 'Real estate agent', 'Assistant to the mayor', 'Chiropractor',
  'Parking enforcement', 'Taxidermist', 'Church organist', 'Drone pilot', 'Farmer', 'Optometrist', 'Stay-at-home dad', 'Rents bouncy castles', 'IT department',
] as const;

/** What they shout at him. The rest get theirs out of their surname, the way hockey does it. */
const NICKS = [
  'Turtle', 'Two Beers', 'Pickles', 'Gravy', 'Speed Bump', 'Fridge', 'Coupon', 'Duct Tape', 'Meatball', 'Chowder', 'Wheels', 'Tax Return', 'Half Price', 'Snacks', 'Big Perch', 'Refund', 'Mudflap', 'Crouton', 'Lawnmower', 'Biscuit',
  'Tarp', 'Low Tide', 'Nachos', 'Dial-Up', 'Sasquatch', 'Hot Dish', 'Minivan', 'Bingo', 'Sprinkler', 'The Accountant', 'Leftovers', 'Kneecap', 'Moose', 'Spare Parts', 'Curfew', 'Ditch', 'Tupperware', 'Bus Pass',
] as const;

/** "Kowalski" is Kowsy, "Rodovich" is Roddy, "Holm" is Holmer. */
export function hockeyNick(last: string, roll: number): string {
  const name = last.replace(/[^A-Za-z]/g, '');
  const cut = /^([^aeiouy]*[aeiouy]+[^aeiouy]{1,2})/i.exec(name)?.[1] ?? name;
  // Two consonants at the end only where a tongue can get round them.
  const said = /(?:[lr]m|rn|[lnr][dkst]|ck|ss|ll|nn|tt|rr)$/i.test(cut) || !/[^aeiouy]{2}$/i.test(cut) ? cut : cut.slice(0, -1);
  const stem = /[^c]c$/i.test(said) ? `${said}k` : said;
  const end = /s$/i.test(stem) ? (['er', 'y'] as const)[Math.floor(roll * 2) % 2] : (['er', 'sy', 'y'] as const)[Math.floor(roll * 3) % 3];
  // A short sound doubles its last letter: Rod is Roddy, Vik is Vikky.
  const snap = end !== 'sy' && /(?:^|[^aeiouy])[aeiouy][bdfgklmnprst]$/i.test(stem) ? stem.slice(-1) : '';
  const out = `${stem}${snap}${end ?? 'er'}`;
  return out.charAt(0).toUpperCase() + out.slice(1).toLowerCase();
}

export interface Regular {
  nick: string;
  job: string;
  age: number;
  kind: Kind;
  line: string;
  build: Build;
  form: Form;
  /** His number is hockey tape. There was no time to get one sewn on. */
  taped: boolean;
}

export interface Person {
  first: string;
  last: string;
  /** What he is really like, where the game knows: a created player, or a man with a birthday in the season's books. */
  age?: number;
  kind?: string;
  build?: Partial<Build>;
}

const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
const pick = <T>(list: readonly T[], rng: Rng, taken?: Set<T>): T => {
  const at = rng.int(list.length);
  for (let i = 0; i < list.length; i++) {
    const one = list[(at + i) % list.length] as T;
    if (!taken?.has(one)) return one;
  }
  return list[at] as T;
};

/** Everybody at the rink tonight. In one game no two share a nickname, a job or a line; `goalie` says who is in pads. */
export function regulars(people: readonly Person[], goalie: (index: number) => boolean): Regular[] {
  const [nicks, jobs, lines, kinds] = [new Set<string>(), new Set<string>(), new Set<string>(), [new Set<Kind>(), new Set<Kind>()]];
  return people.map((p, index) => {
    const rng = new Rng(hash(`${p.first} ${p.last}`)).fork('regular');
    const pads = goalie(index);
    const list = pads ? GOALIE_KINDS : SKATER_KINDS;
    // One of each kind a side at most: five different men, not five of the same joke.
    const side = kinds[pads ? index % 2 : index < 5 ? 0 : 1] as Set<Kind>;
    const kind = list.find((k) => k.id === p.kind) ?? pick(list.filter((k) => p.age === undefined || (p.age >= k.ages[0] - 3 && p.age <= k.ages[1] + 3)).concat(p.age === undefined ? [] : list.filter((k) => k.id === 'sub' || k.id === 'emergency')), rng, side);
    side.add(kind);
    const roll = rng.next();
    let nick = rng.next() < 0.5 ? pick(NICKS, rng, nicks as Set<(typeof NICKS)[number]>) : hockeyNick(p.last, roll);
    if (nicks.has(nick)) nick = pick(NICKS, rng, nicks as Set<(typeof NICKS)[number]>);
    nicks.add(nick);
    const job = pick(JOBS, rng, jobs as Set<(typeof JOBS)[number]>);
    jobs.add(job);
    const line = pick(kind.lines, rng, lines);
    lines.add(line);
    const span = ([lo, hi]: readonly [number, number]): number => lo + (hi - lo) * rng.next();
    const build = { width: span(kind.width), tall: span(kind.tall), belly: span(kind.belly), ...p.build };
    return { nick, job, age: p.age ?? Math.round(span(kind.ages)), kind, line, build, form: kind.form, taped: !pads && (kind.id === 'sub' || kind.id === 'late') };
  });
}

/** What a created player's height and weight make him look like. 71 inches and 185 pounds is an ordinary man. */
export function buildOf(heightIn: number, weightLb: number): Build {
  // Pounds for his height, against the ordinary man's.
  const heavy = weightLb / (185 * (heightIn / 71) ** 2) - 1;
  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  return { tall: clamp(heightIn / 71, 0.9, 1.1), width: clamp(1 + heavy * 0.32, 0.92, 1.22), belly: clamp(0.25 + heavy * 1.9, 0, 1.2) };
}

/** The creator's starting archetypes, as kinds. */
export const KIND_OF_ARCHETYPE: Readonly<Record<string, string>> = { AR01: 'rookie', AR02: 'hog', AR03: 'junior', AR04: 'rat', AR05: 'roller', AR06: 'gear', AR07: 'emergency' };

/** What a side is called: in full, and the short of it for a sweater or a small screen. */
export interface TeamName { name: string; short: string }

/**
 * Working names for Pick-Up's two sides, drawn from the creative director's own list of the kind of thing he wants
 * (GAME_DESIGN.md, Franchise identity). Not final teams, crests or colours: those are his. One name on that list is left
 * out because half of it is somebody's trademark.
 */
export const PICKUP_TEAMS: readonly TeamName[] = [
  { name: 'Sofa Kings', short: 'Kings' }, { name: 'Moose Knucklers', short: 'Knucklers' }, { name: 'Morning Wood', short: 'Wood' }, { name: 'Sloppy Seconds', short: 'Seconds' }, { name: 'Bald Eagles', short: 'Eagles' }, { name: 'Ice Holes', short: 'Holes' },
  { name: 'Mid-Ice Crisis', short: 'Crisis' }, { name: 'Dirty Danglers', short: 'Danglers' }, { name: 'Groin Pullers', short: 'Pullers' }, { name: 'Mother Puckers', short: 'Puckers' }, { name: 'Whiskey Dekes', short: 'Dekes' }, { name: 'Fighting Squirrels', short: 'Squirrels' },
];

/** Who has the ice tonight. */
export function pickupTeams(seed: number): [TeamName, TeamName] {
  const rng = new Rng(seed).fork('pickup-teams');
  const a = rng.int(PICKUP_TEAMS.length);
  const b = (a + 1 + rng.int(PICKUP_TEAMS.length - 1)) % PICKUP_TEAMS.length;
  return [PICKUP_TEAMS[a] as TeamName, PICKUP_TEAMS[b] as TeamName];
}
