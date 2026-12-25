/**
 * The television graphics over the 2.5D rink: scorebug, name straps, goal and penalty cards, intermission and final
 * panels, and what the players shout, over their heads. The channel is the town's own: one camera, one man called Doug,
 * and a title machine from 1994 (GAME_DESIGN.md: "a public-access-style broadcast voice in text"; Dec 25). Page elements, sharp at any size, laid over the picture; sizes are in shares of the picture, bigger on a
 * phone (broadcast.css). The overhead (Classic) rink keeps the pixel-font screens. Temporary design,
 * for the creative director's approval (Decision 111).
 */
import type { BugState } from './hud';

export interface TvPlate { number: string; name: string; detail: string; /** 0 to 1: how ready the next burst is. */ burst: number; charge: number }
export interface TvCard { kind: 'goal' | 'penalty' | 'meet' | 'open'; team: 0 | 1; head: string; name: string; detail: string; /** The announcer cannot help himself. */ quip: string; /** Roster place, for the picture, or -1 for none. */ index: number }
export interface TvStar { title: string; name: string; line: string; prize: string; index: number; team: 0 | 1; up: boolean }
export interface TvPanel {
  title: string;
  names: readonly [string, string];
  score: readonly [number, number];
  rows: readonly (readonly [string, number, number])[];
  scoring: readonly string[];
  stars: readonly TvStar[] | null;
  /** Somebody had something to say on the way off, and who. */
  quote: string;
  foot: string;
  prompt: string;
}
/** Somewhere in the picture, as shares of its width and height. */
export interface TvSpot { x: number; y: number }
/** Something somebody is shouting, over his head. */
export interface TvSay extends TvSpot { text: string; who: number }

export interface TvState {
  bug: BugState | null;
  plate: TvPlate | null;
  note: string;
  banner: string;
  hint: string;
  you: (TvSpot & { name: string; tag: TvSpot; /** Out of the picture: which way, radians, else null. */ lost: number | null }) | null;
  mate: (TvSpot & { text: string }) | null;
  card: TvCard | null;
  panel: TvPanel | null;
  says: readonly TvSay[];
  /** The station's name in the corner. */
  mark: string;
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
/** Black or white, whichever reads on this colour. */
const inkOn = (c: number): string => (0.299 * ((c >> 16) & 255) + 0.587 * ((c >> 8) & 255) + 0.114 * (c & 255) > 150 ? '#14171c' : '#ffffff');

function el(parent: HTMLElement, name: string, text = ''): HTMLDivElement {
  const d = document.createElement('div');
  d.className = name;
  if (text) d.textContent = text;
  parent.appendChild(d);
  return d;
}

export class Broadcast {
  private readonly root: HTMLDivElement;
  private readonly parts: Record<'bug' | 'plate' | 'note' | 'banner' | 'hint' | 'mark' | 'you' | 'tag' | 'mate' | 'say0' | 'say1' | 'card' | 'panel', HTMLDivElement>;
  private readonly keys = new Map<string, string>();
  private readonly pictures = new Map<number, string>();

  /** `tap`: somebody pressed a card or a panel to get past it. */
  constructor(colours: readonly [number, number], private readonly picture: (index: number) => string, tap: () => void) {
    document.getElementById('tv')?.remove();
    this.root = document.createElement('div');
    this.root.id = 'tv';
    colours.forEach((c, i) => {
      this.root.style.setProperty(`--t${i}`, hex(c));
      this.root.style.setProperty(`--i${i}`, inkOn(c));
    });
    document.getElementById('rink3d')?.after(this.root);
    const names = ['bug', 'plate', 'note', 'banner', 'hint', 'mark', 'you', 'tag', 'mate', 'say0', 'say1', 'card', 'panel'] as const;
    this.parts = Object.fromEntries(names.map((n) => [n, el(this.root, n.startsWith('say') ? 'tv-say' : `tv-${n}`)])) as Broadcast['parts'];
    for (const n of ['card', 'panel'] as const) this.parts[n].addEventListener('click', tap);
  }

  /** Rebuild one piece only when what it says has changed. */
  private piece<T>(name: keyof Broadcast['parts'], state: T | null, build: (box: HTMLDivElement, s: T) => void): void {
    const box = this.parts[name];
    const key = state === null || state === '' ? '' : JSON.stringify(state);
    if (this.keys.get(name) === key) return;
    const was = this.keys.get(name) ?? '';
    this.keys.set(name, key);
    box.classList.toggle('on', key !== '');
    if (key === '') return;
    // Coming on fresh plays its entrance; a change of words does not.
    if (was === '') {
      box.classList.remove('enter');
      void box.offsetWidth;
      box.classList.add('enter');
    }
    box.replaceChildren();
    build(box, state as T);
  }

  private face(parent: HTMLElement, index: number, team: 0 | 1): void {
    const box = el(parent, `tv-face team${team}`);
    let src = this.pictures.get(index);
    if (src === undefined) this.pictures.set(index, (src = this.picture(index)));
    if (!src) return;
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    box.appendChild(img);
  }

  update(s: TvState): void {
    this.piece('bug', s.bug, (box, b) => {
      for (const t of [0, 1] as const) {
        const row = el(box, `side team${t}`);
        el(row, 'name', b.names[t]);
        el(row, 'score', b.marks ? b.marks[t] : String(b.score[t]));
      }
      const time = el(box, 'time');
      el(time, 'period', b.period);
      el(time, 'clock', b.clock);
      if (b.night) el(time, 'night', b.night);
      if (b.extra) el(box, `extra ${b.extra.team === -1 ? '' : `team${b.extra.team}`}`, b.extra.text);
    });
    const p = s.plate;
    this.piece('plate', p && { number: p.number, name: p.name, detail: p.detail }, (box, k) => {
      el(box, 'number', k.number);
      const words = el(box, 'words');
      el(words, 'name', k.name);
      el(words, 'detail', k.detail);
      el(box, 'meter');
    });
    const meter = this.parts.plate.querySelector<HTMLElement>('.meter');
    if (p && meter) {
      meter.style.setProperty('--k', String(p.charge > 0 ? p.charge : p.burst));
      meter.dataset.mode = p.charge > 0 ? (p.charge >= 1 ? 'full' : 'shot') : p.burst >= 1 ? 'ready' : 'wait';
    }
    for (const n of ['note', 'banner', 'hint', 'mark'] as const) this.piece(n, s[n], (box, t: string) => el(box, 'words', t));
    const spot = (box: HTMLElement, at: TvSpot, more = ''): void => {
      box.style.transform = `translate(${(at.x * 100).toFixed(2)}cqw, calc(var(--rink-h, 100vh) * ${at.y.toFixed(4)})) translate(-50%, 0) ${more}`;
    };
    this.parts.you.classList.toggle('on', s.you !== null);
    if (s.you) spot(this.parts.you, s.you, s.you.lost === null ? '' : `rotate(${s.you.lost.toFixed(3)}rad)`);
    this.piece('tag', s.you && s.you.lost === null ? s.you.name : null, (box, t: string) => (box.textContent = t));
    if (s.you) spot(this.parts.tag, s.you.tag);
    this.piece('mate', s.mate && s.mate.text, (box, t: string) => (box.textContent = t));
    if (s.mate) spot(this.parts.mate, s.mate);
    for (const i of [0, 1] as const) {
      const say = s.says[i] ?? null;
      const box = this.parts[`say${i}`];
      this.piece(`say${i}`, say && { text: say.text, who: say.who }, (b, t) => el(b, 'words', t.text));
      if (!say) continue;
      // Kept inside the picture; the tail still points at him.
      const half = (box.offsetWidth / 2 + 6) / Math.max(1, this.root.clientWidth);
      const x = Math.max(half, Math.min(1 - half, say.x));
      // And under the scorebug, not over it.
      const bug = this.parts.bug;
      const under = (x - half) * this.root.clientWidth < bug.offsetLeft + bug.offsetWidth ? bug.offsetTop + bug.offsetHeight + 6 : 6;
      box.style.transform = `translate(${(x * 100).toFixed(2)}cqw, max(${under + box.offsetHeight}px, calc(var(--rink-h, 100vh) * ${say.y.toFixed(4)}))) translate(-50%, -100%)`;
      box.style.setProperty('--tail', `${((say.x - x) * this.root.clientWidth).toFixed(1)}px`);
    }
    this.piece('card', s.card, (box, c) => {
      box.dataset.kind = c.kind;
      if (c.index >= 0) this.face(box, c.index, c.team);
      const words = el(box, `words team${c.team}`);
      el(words, 'head', c.head);
      el(words, 'name', c.name);
      el(words, 'detail', c.detail);
      el(words, 'quip', c.quip);
    });
    document.body.classList.toggle('reading', s.panel !== null);
    this.piece('panel', s.panel, (box, q) => {
      el(box, 'title', q.title);
      const top = el(box, 'result');
      for (const t of [0, 1] as const) {
        const side = el(top, `side team${t}`);
        el(side, 'name', q.names[t]);
        el(side, 'score', String(q.score[t]));
      }
      if (q.stars) {
        const list = el(box, 'stars');
        for (const star of q.stars) {
          const one = el(list, `star ${star.up ? 'up' : ''}`);
          this.face(one, star.index, star.team);
          const words = el(one, 'words');
          el(words, 'head', star.title);
          el(words, 'name', star.name);
          el(words, 'detail', star.line);
          el(words, 'prize', star.prize);
        }
      } else {
        const body = el(box, 'body');
        const table = el(body, 'table');
        for (const [label, a, b] of q.rows) {
          const row = el(table, 'row');
          el(row, a > b ? 'n best' : 'n', String(a));
          el(row, 'label', label);
          el(row, b > a ? 'n best' : 'n', String(b));
        }
        const list = el(body, 'scoring');
        el(list, 'head', 'Scoring');
        for (const line of q.scoring) el(list, 'line', line);
      }
      if (q.quote) el(box, 'quote', q.quote);
      const foot = el(box, 'foot');
      el(foot, 'words', q.foot);
      el(foot, 'prompt', q.prompt);
    });
  }

  dispose(): void {
    document.body.classList.remove('reading');
    this.root.remove();
  }
}
