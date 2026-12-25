/**
 * What they shout at each other (creative director, Dec 25: "doesnt scream beer league hockey"; Decision 37: "really over
 * the top"). Every line is a man reacting to something that has just happened to him. Pure: this decides who says what
 * and when; broadcast.ts draws it over his head. It hears the game and never touches it. Temporary writing, for the
 * creative director's approval. Nothing real is named, and nobody is run down for who he is.
 */
import { Rng } from '../core/rng';
import type { SimEvent, SkatingSim } from '../match/sim/skatingSim';

/** Places 0 to 9 are the skaters, 10 and 11 the goalies, 12 the referee. */
export const REFEREE = 12;

export const LINES = {
  // The man himself.
  goal: ['TELL MY WIFE!', "THAT'S GOING ON THE FRIDGE!", 'DID ANYBODY FILM THAT?', "I'M QUITTING MY JOB!", 'STILL GOT IT!', 'I CALLED IT IN THE CAR!', 'I MEANT THAT! I MEANT ALL OF THAT!', "BEERS ARE ON... SOMEBODY!", 'MY KNEE FEELS AMAZING!', 'CALL MY DAD!', 'THAT ONE GOES IN THE CHRISTMAS LETTER!'],
  helped: ['I PASSED THAT!', 'WHO PASSED IT? WHO?', 'WRITE MY NAME DOWN!', 'THAT WAS A SHOT, ACTUALLY!'],
  beaten: ['SCREENED!', "THAT'S ON THE D.", 'I GOT A PIECE OF IT.', 'I WAS ORDERING WINGS.', 'SUN WAS IN MY EYES.', 'I PLAY FOR FREE, GUYS.', 'YOU GET WHAT YOU PAY FOR.', 'IT HIT A RUT.', 'IS THE BAR STILL OPEN?'],
  blame: ['WHO HAD HIM?', 'NOT MY GUY.', 'I WAS CHANGING!', 'I WAS TYING MY SKATE!', 'WE HAVE A SYSTEM. THAT WAS NOT IT.', 'I THOUGHT HE WAS WITH US.', "THAT'S FINE. EVERYTHING IS FINE.", 'CAN WE GET A REAL GOALIE?'],
  save: ["I'M A WALL!", "DIDN'T EVEN SEE IT.", 'MY MOM SHOOTS HARDER!', 'NOT IN MY HOUSE! I RENT!', 'OW. GOOD. OW.', 'NEXT ROUND IS ON YOU!', 'HAVE YOU TRIED THE OTHER CORNER?', "THAT'S GOING TO BRUISE."],
  robbed: ['COME ON!', 'HE WAS ASLEEP!', "THAT'S IN ON ANY OTHER NIGHT!", 'I HAD THE WHOLE NET!', 'NEW STICK. I NEED A NEW STICK.'],
  fall: ['WHO WAXED THE ICE?', 'I MEANT THAT.', "I'M OK! NOBODY ASKED!", 'MY GOOD KNEE!', 'TELL MY KIDS I BACKCHECKED.', 'LEAVE ME HERE.', 'JUST RESTING!', 'WHO PUT THAT LINE THERE?', "THERE'S A RUT! THERE IS!", 'FIVE-SECOND RULE!'],
  laugh: ['SMOOTH!', 'SNIPER IN THE STANDS!', 'YOU GOOD, GRANDPA?', 'TIMBER!', '10 OUT OF 10!', 'TRY THE FLAT PART!'],
  fan: ['IT WAS ROLLING!', 'WRONG STICK!', 'WARM-UP SWING.', 'NOBODY SAW THAT, RIGHT?', "IT'S A BLADE THING.", 'I WAS PASSING. TO NOBODY.', 'SUN. IN MY EYES. INDOORS.'],
  post: ['OFF THE IRON! DRINK!', 'WHO MOVED THE NET?', 'SO CLOSE TO BEING GOOD!', 'THAT COUNTS AS HALF, RIGHT?', 'THE NET HATES ME!', 'I WAS AIMING FOR THAT!'],
  over: ['LOOK OUT, SNACK BAR!', 'STILL RISING!', "THAT ONE'S IN THE PARKING LOT!", 'SORRY, GLASS.'],
  block: ['MY GOOD SHIN!', 'OW OW OW OW!', 'WHY DID I DO THAT?', 'THAT WAS NOT ON PURPOSE!', "I'M WEARING SOCCER PADS!", 'WORTH IT. NOT WORTH IT.'],
  hit: ['I WORK IN THE MORNING!', "IT'S A NO-CONTACT LEAGUE!", "IT'S TUESDAY, MAN!", 'I HAVE KIDS! SOMEWHERE!', 'READ THE WAIVER!', 'I JUST GOT THAT BACK FIXED!'],
  hitter: ["YOU'RE WELCOME!", 'WHOOPS. NOT SORRY.', 'PUT IT ON MY TAB!', 'KEEP YOUR HEAD UP, KEVIN!', 'THAT FELT GREAT AND TERRIBLE!'],
  called: ['FOR WHAT?', 'I WAS FALLING!', 'HE TRIPPED ON HIMSELF!', 'I BARELY TOUCHED HIM! TWICE!', 'CHECK THE TAPE! THERE IS NO TAPE!', 'FINE. I NEEDED A REST.'],
  ref: ['TWO MINUTES. BRING A SNACK.', 'I SAW THAT ONE.', "I GET PAID EITHER WAY.", "DON'T START WITH ME, FELLAS.", 'I HAVE ANOTHER GAME AFTER THIS.'],
  offside: ['I WAS ONSIDE!', "WHAT'S OFFSIDE?", 'THE LINE MOVED!', 'I WAS THERE FIRST! OH. RIGHT.', 'WHO WATCHES THE BLUE LINE?'],
  icing: ["I'M NOT GETTING THAT.", 'LET IT GO! LET IT GO!', "THAT'S CALLED A CHANGE.", 'YOU GET IT.'],
  freeze: ['OK. BREATHE.', "HE'S GOT IT. HE'S GOT IT.", "I'LL HOLD IT TILL SUMMER.", 'TIME OUT. MY LUNGS LEFT.'],
  // Two centres over a dot, with nothing to do but talk.
  draw: ['LOSER BUYS.', 'YOU STILL OWE ME FORTY BUCKS.', 'YOUR WIFE SAYS HI.', 'NICE CAGE. COME WITH A BIRD?', 'IS THAT A RENTAL?', 'YOU SMELL LIKE A BASEMENT.', 'NO HARD STUFF, I HAVE A MEETING.', 'WHAT TIME DOES THE BAR CLOSE?', 'I KNOW WHERE YOU PARK.', 'DID YOU WASH THAT? EVER?', 'IS THAT YOUR DAUGHTER\'S HELMET?', 'MY KID SKATES AT SIX. LET\'S GO.', "WHO'S YOUR GOALIE? OH NO."],
  first: ['WHO HAS THE BEER?', 'IS THIS EVERYBODY?', 'WHOSE PANTS ARE THESE?', "I ONLY HAVE ONE SKATE SHARPENED.", 'WHAT ARE WE CALLED AGAIN?'],
  // While it is going on.
  shoot: ['SHOOT!', 'SHOOOOT!', 'JUST SHOOT IT!', 'SHOOT IT, DAVE!', 'PUT IT ON NET!'],
  open: ["I'M OPEN!", 'HERE! HERE! HERE!', 'I HAVE BEEN OPEN SINCE OCTOBER!', 'BACKDOOR! BACKDOOR!', 'TAP TAP TAP!', "YOOHOO!"],
  man: ['MAN ON!', 'BEHIND YOU!', 'HE\'S COMING!', 'GET RID OF IT!', 'HEADS UP, BUD!'],
  gassed: ['CHANGE! CHANGE!', 'I CANNOT FEEL MY LEGS.', 'WHOSE IDEA WAS THIS?', 'WHERE IS MY BENCH?', 'I SEE A LIGHT.', 'OXYGEN. OR FRIES.', 'IS IT OVER? IT FEELS OVER.', 'I HAD WINGS AT NINE.', 'GO ON WITHOUT ME.'],
  poke: ["I'LL TAKE THAT!", 'YOINK!', 'THANK YOU, SIR!', 'PICKPOCKET!', 'MINE NOW!', 'FINDERS KEEPERS!', 'WERE YOU USING THAT?'],
  // After the horn.
  won: ['FIRST ROUND IS ON THEM!', 'WE ARE UNSTOPPABLE! 4 AND 11!', "WHO'S DRIVING?", 'PUT IT IN THE GROUP CHAT!', "BANNER! WE'RE GETTING A BANNER!"],
  lost: ['GOOD GAME, GOOD GAME, GOOD GAME.', 'WE GO AGAIN THURSDAY.', 'THEIR GOALIE IS A RINGER.', 'AT LEAST THERE IS BEER.'],
} as const;

export type Cue = keyof typeof LINES;

export const TALK = {
  /** Seconds a line stays up: a start, and more for each letter, and the most. */
  least: 1.15,
  letter: 0.042,
  most: 2.7,
  /** Seconds of quiet after a line while play is on, and between the things they shout for no reason but the play. */
  quiet: 2.8,
  idle: [5.5, 11] as const,
  /** At most this many at once: one while it is going on, two when it has stopped. */
  playing: 1,
  stopped: 2,
  /** Chance that somebody has something to say about each kind of thing, when nothing bigger is up. */
  chance: { goal: 1, helped: 0.5, beaten: 0.9, blame: 0.9, save: 0.4, robbed: 0.3, fall: 0.6, laugh: 0.35, fan: 0.8, post: 0.8, over: 0.6, block: 0.55, hit: 0.7, hitter: 0.35, called: 1, ref: 0.6, offside: 0.8, icing: 0.7, freeze: 0.4, draw: 0.75, first: 1, poke: 0.16 } as Partial<Record<Cue, number>>,
  /** Things worth saying only if nobody has just said something. */
  small: ['save', 'robbed', 'laugh', 'block', 'poke', 'over', 'hitter'] as readonly Cue[],
  /** How out of breath a man has to be before he says so. */
  gassed: 0.72,
} as const;

export interface Bubble { who: number; text: string; left: number; cue: Cue }

export class Talk {
  readonly up: Bubble[] = [];
  private readonly rng: Rng;
  private readonly bags = new Map<Cue, string[]>();
  private quiet = 1.2;
  private idle: number = TALK.idle[0];
  private readonly later: { cue: Cue; who: number; wait: number }[] = [];
  private drawn = -1;

  /** `seen`: is he somewhere in the picture? Nobody wants to read what a man off the screen thinks. */
  constructor(seed: number, private readonly seen: (who: number) => boolean) {
    this.rng = new Rng(seed).fork('talk');
  }

  /** The next line for this, out of a shuffled bag: nothing is said twice until everything has been said once. */
  private line(cue: Cue): string {
    let bag = this.bags.get(cue);
    if (!bag?.length) {
      bag = [...LINES[cue]];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = this.rng.int(i + 1);
        [bag[i], bag[j]] = [bag[j] as string, bag[i] as string];
      }
      this.bags.set(cue, bag);
    }
    return bag.pop() as string;
  }

  private say(cue: Cue, who: number, room: number, force = false): boolean {
    if (who < 0 || !this.seen(who)) return false;
    if (this.quiet > 0 && TALK.small.includes(cue)) return false;
    if (!force && this.rng.next() > (TALK.chance[cue] ?? 1)) return false;
    // He has one mouth, and something that has just happened beats whatever was being said.
    const same = this.up.findIndex((b) => b.who === who);
    if (same >= 0) this.up.splice(same, 1);
    while (this.up.length >= room) this.up.shift();
    const text = this.line(cue);
    this.up.push({ who, text, cue, left: Math.min(TALK.most, TALK.least + text.length * TALK.letter) });
    this.quiet = TALK.quiet;
    return true;
  }

  private near(sim: SkatingSim, x: number, y: number, ok: (i: number) => boolean): number {
    let best = -1;
    let least = Infinity;
    for (const s of sim.skaters) {
      if (s.out || s.down > 0 || !ok(s.index)) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < least) [best, least] = [s.index, d];
    }
    return best;
  }

  /** Something has happened. */
  hear(events: readonly SimEvent[], sim: SkatingSim): void {
    const m = sim.match;
    const live = m?.phase === 'play' || m?.phase === 'shootout';
    const room = live ? TALK.playing : TALK.stopped;
    for (const e of events) {
      const goalie = 'end' in e ? (e.end === 'bottom' ? 10 : 11) : -1;
      if (e.type === 'goal') {
        this.up.length = this.later.length = 0;
        const g = m?.goals[m.goals.length - 1];
        const who = g ? g.scorer : -1;
        // He goes first; then the man who passed it, and the man it went past.
        this.later.push({ cue: 'goal', who, wait: 0.35 });
        this.later.push(this.rng.next() < 0.4 && g?.assists[0] !== undefined ? { cue: 'helped', who: g.assists[0], wait: 2.1 } : { cue: 'beaten', who: goalie, wait: 2.1 });
      } else if (e.type === 'save') {
        if (!this.say('save', goalie, room)) this.say('robbed', this.near(sim, sim.puck.x, sim.puck.y, (i) => (i < 5 ? 10 : 11) !== goalie), room);
      } else if (e.type === 'fall') {
        if (!this.say('fall', e.skater, room)) this.later.push({ cue: 'laugh', who: this.near(sim, sim.skaters[e.skater]?.x ?? 0, sim.skaters[e.skater]?.y ?? 0, (i) => i < 5 !== e.skater < 5), wait: 0.4 });
      } else if (e.type === 'shot' && e.fanned) {
        this.say('fan', this.near(sim, sim.puck.x, sim.puck.y, () => true), room);
      } else if (e.type === 'post' || e.type === 'crossbar') {
        this.say('post', this.near(sim, sim.puck.x, sim.puck.y, () => true), room);
      } else if (e.type === 'over') {
        this.say('over', this.near(sim, sim.puck.x, sim.puck.y, () => true), room);
      } else if (e.type === 'block' && e.speed > 300) {
        this.say('block', e.skater, room);
      } else if (e.type === 'hit') {
        if (!this.say('hit', e.target, room)) this.say('hitter', this.near(sim, sim.skaters[e.target]?.x ?? 0, sim.skaters[e.target]?.y ?? 0, (i) => i < 5 !== e.target < 5), room);
      } else if (e.type === 'poke') {
        this.say('poke', this.near(sim, sim.puck.x, sim.puck.y, (i) => (i < 5 ? 0 : 1) === e.team), room);
      } else if (e.type === 'penalty') {
        const p = m?.penalties[m.penalties.length - 1];
        this.up.length = 0;
        this.later.push({ cue: 'called', who: p?.skater ?? -1, wait: 0.3 }, { cue: 'ref', who: REFEREE, wait: 1.9 });
      } else if (e.type === 'whistle' && (e.reason === 'offside' || e.reason === 'icing' || e.reason === 'freeze')) {
        this.later.push({ cue: e.reason, who: e.reason === 'freeze' && sim.caughtBy >= 0 && this.rng.next() < 0.5 ? (sim.goalies[sim.caughtBy]?.end === 'bottom' ? 10 : 11) : this.near(sim, sim.puck.x, sim.puck.y, () => true), wait: 0.35 });
      } else if (e.type === 'final') {
        this.up.length = this.later.length = 0;
      }
    }
  }

  /** Time goes by. `puff` is how out of breath each skater is, 0 to 1. */
  step(dt: number, sim: SkatingSim, puff: (who: number) => number): void {
    const m = sim.match;
    for (const b of this.up) b.left -= dt;
    for (let i = this.up.length - 1; i >= 0; i--) if ((this.up[i] as Bubble).left <= 0 || !this.seen((this.up[i] as Bubble).who)) this.up.splice(i, 1);
    this.quiet -= dt;
    if (!m || m.phase === 'intermission' || m.phase === 'final') {
      this.up.length = this.later.length = 0;
      return;
    }
    const live = m.phase === 'play';
    if (live && this.up.length > TALK.playing) this.up.shift();
    for (let i = this.later.length - 1; i >= 0; i--) {
      const l = this.later[i] as Talk['later'][number];
      l.wait -= dt;
      if (l.wait > 0) continue;
      this.later.splice(i, 1);
      const said = this.say(l.cue, l.who, live ? TALK.playing : TALK.stopped);
      // The goalie is out of the picture, or has no comment: one of the men in front of him has an explanation.
      const g = m.goals[m.goals.length - 1];
      if (!said && (l.cue === 'beaten' || l.cue === 'helped') && g) {
        const near = sim.skaters.filter((s) => s.team !== g.team && !s.out && this.seen(s.index));
        this.say('blame', near[this.rng.int(Math.max(1, near.length))]?.index ?? -1, TALK.stopped);
      }
    }
    // Over the dot, waiting: once a faceoff.
    if (m.phase === 'faceoff') {
      const dot = m.dot.x * 1000 + m.dot.y + m.clock;
      if (this.drawn !== dot && this.quiet <= TALK.quiet - 0.6) {
        this.drawn = dot;
        if (m.reason === 'start') this.say('first', this.rng.int(10), TALK.stopped);
        else this.say('draw', m.taker[this.rng.int(2)] ?? -1, TALK.stopped);
      }
      return;
    }
    if (!live) return;
    this.idle -= dt;
    if (this.idle > 0 || this.quiet > 0 || this.up.length) return;
    this.idle = TALK.idle[0] + this.rng.next() * (TALK.idle[1] - TALK.idle[0]);
    this.chatter(sim, puff);
  }

  /** Somebody always has something to say. What, depends on who has the puck and who can still breathe. */
  private chatter(sim: SkatingSim, puff: (who: number) => number): void {
    const dead = sim.skaters.filter((s) => !s.out && s.down <= 0 && puff(s.index) > TALK.gassed && this.seen(s.index));
    const c = sim.carrier();
    if (dead.length && this.rng.next() < (c ? 0.4 : 0.8)) {
      this.say('gassed', (dead[this.rng.int(dead.length)] as { index: number }).index, TALK.playing, true);
      return;
    }
    if (!c) return;
    const mates = sim.skaters.filter((s) => s.team === c.team && s !== c && !s.out && s.down <= 0 && this.seen(s.index));
    const mate = mates[this.rng.int(Math.max(1, mates.length))];
    if (!mate) return;
    const pressed = sim.skaters.some((s) => s.team !== c.team && !s.out && Math.hypot(s.x - c.x, s.y - c.y) < 26);
    const line = c.team === 0 ? sim.rink.top : sim.rink.bottom;
    const close = Math.abs(c.y - line) < 210;
    this.say(pressed && this.rng.next() < 0.6 ? 'man' : close && this.rng.next() < 0.6 ? 'shoot' : 'open', mate.index, TALK.playing, true);
  }

  /** The horn has gone: what one of them had to say about it. */
  quote(won: boolean): string {
    return this.line(won ? 'won' : 'lost');
  }
}
