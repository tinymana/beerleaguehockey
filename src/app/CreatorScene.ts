/**
 * Create a Player (Decisions 39, 58, 66, 75), built for a thumb first (Decision 114): your players, then one thing at a
 * time with Next always in the same place, then the player's own page. Choices are shown as the range they lead to; the
 * player is rolled once, when he is confirmed, and kept. There is no re-roll.
 */
import Phaser from 'phaser';
import { Rng } from '../core/rng';
import { ATTRIBUTE_LABELS, attributesFor, overall } from '../dynasty/attributes';
import type { AttributeKey, Position } from '../dynasty/attributes';
import { EQUIPMENT_SLOTS, NATIONALITIES, composeAppearance, equipmentOptions, nationalityByCode, optionsFor, randomizeAppearance, skinToneColors } from '../dynasty/appearance';
import type { AppearanceRecord, CatalogOption, EquipmentSlot } from '../dynasty/appearance';
import { startingArchetypeById, startingArchetypesFor } from '../dynasty/archetypes';
import { CREATED_PLAYER_AGE, backgroundById, backgroundsForAge } from '../dynasty/backgrounds';
import { CREATED_PLAYER_CONFIG, NAME_MAX, PROFILE_LIMITS, choosePickUpPlayer, cleanName, confirmDraft, currentRatings, deletePlayer, draftInput, draftProblems, emptyDraft, reconcileDraft, setPlayerAppearance, setPlayerNumber } from '../dynasty/createdPlayer';
import type { CreatedPlayer, CreatedPlayerStore, PlayerDraft, PlayerProfile } from '../dynasty/createdPlayer';
import { attributeBounds } from '../dynasty/dna';
import { influenceById, influenceName, influenceSource, registerWiderRegistry, searchInfluences } from '../dynasty/influences';
import type { InfluenceRecord } from '../dynasty/influences';
import { randomName } from '../dynasty/names';
import { developmentFocus, playStyleById, playStylesFor } from '../dynasty/playStyles';
import { inSeason } from '../dynasty/season';
import { SCENES } from './config';
import { loadCreatedPlayers, saveCreatedPlayers } from './createdPlayerStore';
import { readPad } from './padInput';
import { loadSeason } from './seasonStore';
import { tuningPanel } from './session';
import { Screen, button, h, segments } from './ui/kit';
import type { ScreenParts } from './ui/kit';
import { pixel, rangeBar, ratingBar } from './ui/pieces';

const STEPS = ['Who he is', 'His look', 'Where he learned', 'Who he watched', 'How he plays', 'In the room', 'Look him over'] as const;
type Rect = [number, number, number, number];
const FRAMES = { key: 'character-frames', url: './assets/character/frames.json' };
const CARDS = { key: 'cards-16-10-manifest', url: './assets/cards/16_10/manifest.json', art: './assets/cards/16_10/card_art.png' };
const RESULT_LIMIT = 80;
const POSITIONS: readonly { value: Position; label: string }[] = [{ value: 'forward', label: 'Forward' }, { value: 'defense', label: 'Defense' }, { value: 'goalie', label: 'Goalie' }];
const SLOTS = ['60%', '25%', '15%'] as const;

/** The parts of a look, in tabs. `stored`: remembered, but there is no layer art to draw it with yet. */
const LOOK: readonly { id: string; label: string; stored: boolean }[] = [
  { id: 'face', label: 'Face', stored: false },
  { id: 'country', label: 'Country', stored: false },
  { id: 'hair', label: 'Hair', stored: true },
  { id: 'facialHair', label: 'Beard', stored: true },
  { id: 'skinTone', label: 'Skin', stored: true },
  { id: 'bodyType', label: 'Build', stored: true },
  ...EQUIPMENT_SLOTS.map((s) => ({ id: `equipment.${s}`, label: s.charAt(0).toUpperCase() + s.slice(1), stored: true })),
];

/**
 * Which batch 16.09 icon stands for each attribute. Where the batch has none of its own for one, a related one is shared
 * (wrist and slap shots share the shot icons); balance, faceoffs and recovery have none.
 */
const ATTRIBUTE_ICONS: Partial<Record<AttributeKey, string>> = {
  skatingSpeed: 'skating', acceleration: 'acceleration', agility: 'agility', endurance: 'endurance',
  wristShotPower: 'shot_power', wristShotAccuracy: 'shot_accuracy', slapShotPower: 'shot_power', slapShotAccuracy: 'shot_accuracy',
  passing: 'passing', puckControl: 'puck_control', offensiveAwareness: 'shooting', defensiveAwareness: 'defense',
  checking: 'checking', strength: 'strength', discipline: 'discipline', durability: 'durability', leadership: 'leadership',
  composure: 'composure', hockeyIQ: 'hockey_iq', reflexes: 'goaltending', positioning: 'positioning', gloveHand: 'save_hands',
  blocker: 'save_hands', padSaves: 'goaltending', reboundControl: 'rebound_control', puckHandling: 'stickhandling',
};

const feetInches = (inches: number): string => `${Math.floor(inches / 12)}'${inches % 12}"`;
const ovr = (p: CreatedPlayer): number => Math.round(overall(currentRatings(p), attributesFor(p.dna.position)));
const positionName = (p: Position): string => POSITIONS.find((x) => x.value === p)?.label ?? '';
/** The clock only picks which roll comes up; everything rolled is seeded. */
const clockRng = (): Rng => new Rng((Date.now() ^ Math.floor(performance.now() * 1000)) >>> 0);

type View = 'players' | 'build' | 'player' | 'look';
type Sheet = 'ratings' | 'confirm' | 'delete' | 'number' | null;

export class CreatorScene extends Phaser.Scene {
  private screen: Screen | null = null;
  private store!: CreatedPlayerStore;
  private warning: string | null = null;
  private view: View = 'players';
  private step = 0;
  private sheet: Sheet = null;
  private slot = 0;
  private query = '';
  private lookTab = 'face';
  /** Parts of the look the randomizer must leave alone. */
  private readonly locks = new Set<string>();
  /** The confirmed player being shown. */
  private shown: CreatedPlayer | null = null;
  private frames: Record<string, [string, number, number, number, number]> = {};
  private cards: Record<string, Rect> = {};

  constructor() {
    super(SCENES.creator);
  }

  preload(): void {
    for (const f of [FRAMES, CARDS]) if (!this.cache.json.exists(f.key)) this.load.json(f.key, f.url);
  }

  create(): void {
    tuningPanel().hide();
    this.frames = (this.cache.json.get(FRAMES.key) as { frames: CreatorScene['frames'] } | undefined)?.frames ?? {};
    this.cards = (this.cache.json.get(CARDS.key) as { frames: CreatorScene['cards'] } | undefined)?.frames ?? {};
    const loaded = loadCreatedPlayers();
    this.store = loaded.store;
    this.warning = loaded.warning;
    this.view = this.store.players.length || this.started() ? 'players' : 'build';
    if (!this.store.draft) this.store = { ...this.store, draft: emptyDraft() };
    Object.assign(this, { step: 0, sheet: null, slot: 0, query: '', lookTab: 'face', shown: null });

    // Development only: a wider registry kept outside the repository (licence unverified). Builds never look for it.
    if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
      void fetch('./private/influences_wider.txt')
        .then((r) => (r.ok ? r.text() : ''))
        .then((text) => {
          if (text.includes('|')) registerWiderRegistry(text);
        })
        .catch(() => undefined);
    }
    this.screen = new Screen('creator', () => this.back());
    this.draw();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.screen?.close();
      this.screen = null;
    });
  }

  update(): void {
    this.screen?.pad(readPad(this));
  }

  // ---- state

  private get draft(): PlayerDraft {
    return this.store.draft ?? emptyDraft();
  }

  /** Has anything been put into the draft yet? */
  private started(): boolean {
    const d = this.store.draft;
    return d !== null && Boolean(d.firstName || d.lastName || d.primary || d.playStyle || d.archetype);
  }

  /** `quiet`: while a name is being typed the page is left alone, or the keyboard would close. */
  private setDraft(change: Partial<PlayerDraft>, quiet = false): void {
    this.store = { ...this.store, draft: reconcileDraft({ ...this.draft, ...change }) };
    this.persist();
    if (!quiet) this.draw();
  }

  private setProfile(change: Partial<PlayerProfile>, quiet = false): void {
    this.setDraft({ profile: { ...this.draft.profile, ...change } }, quiet);
  }

  private persist(): void {
    if (!saveCreatedPlayers(this.store) && !this.warning) this.warning = 'This browser will not let the game save: he will be gone when the page closes.';
  }

  /** For automated checks. */
  state(): { view: View; step: string; sheet: Sheet; draft: PlayerDraft; players: number; warning: string | null } {
    return { view: this.view, step: STEPS[this.step] ?? '', sheet: this.sheet, draft: this.draft, players: this.store.players.length, warning: this.warning };
  }

  private back(): void {
    if (this.view === 'look') this.go('player');
    else if (this.view === 'player') this.go('players');
    else if (this.view === 'build' && this.step > 0) this.toStep(this.step - 1);
    else if (this.view === 'build' && (this.store.players.length || this.started())) this.go('players');
    else this.scene.start(SCENES.title);
  }

  private go(view: View): void {
    this.view = view;
    this.sheet = null;
    this.query = '';
    this.draw();
    this.screen?.top();
  }

  private toStep(step: number): void {
    this.step = Math.max(0, Math.min(STEPS.length - 1, step));
    this.go('build');
  }

  private open(sheet: Sheet): void {
    this.sheet = sheet;
    this.draw();
  }

  // ---- pictures

  private frame(id: string | undefined, scale = 1): HTMLElement | null {
    const f = id ? this.frames[id] : undefined;
    if (!f) return null;
    const [atlas, x, y, w, height] = f;
    return pixel(`./assets/character/${atlas}.png`, [x, y, w, height], scale);
  }

  /** An empty space where the batch has no icon, so the bars stay in line. */
  private icon(key: AttributeKey): HTMLElement {
    return this.frame(`icon:${ATTRIBUTE_ICONS[key]}`) ?? h('span', { class: 'pic' });
  }

  private card(id: string): HTMLElement | null {
    const f = this.cards[id];
    return f ? pixel(CARDS.art, f) : null;
  }

  private portrait(a: AppearanceRecord, position: Position): HTMLElement {
    const look = composeAppearance(a, position);
    return h('div', { class: 'portrait' }, this.frame(look.portrait[0]?.frame, 2), this.frame(look.body[0]?.frame, 1), this.frame(look.flag?.frame, 1));
  }

  // ---- drawing

  private draw(): void {
    const s = this.screen;
    if (!s) return;
    s.draw(this.view === 'players' ? this.players() : this.view === 'build' ? this.build() : this.view === 'look' && this.shown ? this.editLook(this.shown) : this.shown ? this.playerPage(this.shown) : this.players());
  }

  private note(): HTMLElement | null {
    return this.warning ? h('p', { class: 'warn' }, this.warning) : null;
  }

  private players(): ScreenParts {
    const list = this.store.players;
    const full = list.length >= CREATED_PLAYER_CONFIG.maxPlayers;
    const d = this.draft;
    const name = `${d.firstName} ${d.lastName}`.trim();
    return {
      head: { title: 'Your players', sub: `${list.length} of ${CREATED_PLAYER_CONFIG.maxPlayers}`, back: 'Menu' },
      body: [
        this.note(),
        list.length ? h('div', { class: 'list wide2' }, list.map((p) => button([h('span', { class: 't' }, `${p.firstName} ${p.lastName}`), h('span', { class: 'd' }, `${positionName(p.dna.position)}, ${startingArchetypeById(p.archetype)?.name ?? ''}${p.id === this.store.pickUpId ? '. Plays in Pick-Up' : ''}`), h('span', { class: 'v num' }, ovr(p))], () => { this.shown = p; this.go('player'); }, { id: `player${p.id}`, class: 'item' }))) : h('p', { class: 'story' }, 'Nobody confirmed yet.'),
        full ? h('p', { class: 'small' }, 'That is a full bench. Let somebody go to make another.') : null,
      ],
      dock: full ? [] : [button(this.started() ? `Carry on with ${name || 'your player'}` : 'New player', () => this.go('build'), { id: 'new', kind: 'go' })],
      first: 'new',
    };
  }

  private build(): ScreenParts {
    const problems = draftProblems(this.draft);
    const last = this.step === STEPS.length - 1;
    const body = [this.who, this.look, this.background, this.influences, this.style, this.archetype, this.review][this.step]?.call(this) ?? [];
    return {
      head: { title: 'Create a player', sub: `${this.step + 1} of ${STEPS.length}`, back: this.step === 0 ? (this.store.players.length ? 'Players' : 'Menu') : 'Back' },
      body: [
        this.note(),
        h('div', { class: 'stack' }, h('div', { class: 'steps', 'aria-hidden': 'true' }, STEPS.map((_, i) => h('i', { class: i === this.step ? 'now' : this.done(i) ? 'done' : '' }))), h('div', { class: 'step-name' }, h('h2', null, STEPS[this.step] ?? ''), this.draft.primary && !last ? button('Ratings', () => this.open('ratings'), { id: 'ratings', kind: 'quiet' }) : null)),
        ...body,
      ],
      dock: last
        ? [button('Confirm him', () => this.open('confirm'), { id: 'confirm', kind: 'go', off: problems.length > 0 })]
        : [button(this.done(this.step) ? 'Next' : 'Skip for now', () => this.toStep(this.step + 1), { id: 'next', kind: this.done(this.step) ? 'go' : 'plain', note: STEPS[this.step + 1] })],
      sheet: this.sheet === 'ratings' ? { title: 'Where he starts', close: () => this.open(null), body: [h('p', { class: 'small' }, 'Light: where each rating will start. Grey: how high it may go one day. Rolled once, when you confirm him.'), h('div', { class: 'bars' }, this.ranges())] } : this.sheet === 'confirm' ? { title: 'Lock him in?', close: () => this.open(null), body: [h('p', { class: 'story' }, 'He is rolled once, now, inside the ranges you have seen. The result is kept, and there is no going back.')], dock: [button('Not yet', () => this.open(null), { id: 'no' }), button('Lock him in', () => this.confirm(), { id: 'yes', kind: 'go' })] } : null,
      first: 'next',
    };
  }

  private done(step: number): boolean {
    const d = this.draft;
    return [Boolean(d.firstName.trim() && d.lastName.trim()), true, true, d.primary !== null, d.playStyle !== null, d.archetype !== null, draftProblems(d).length === 0][step] ?? false;
  }

  /** The range each rating will start in, and how high it may go, from the choices so far. */
  private ranges(count = 99): HTMLElement[] {
    const input = draftInput(this.draft, 0);
    if (!input) return [];
    return attributesFor(this.draft.position)
      .map((key) => ({ key, b: attributeBounds(input, key) }))
      .sort((x, y) => (count < 99 ? y.b.current[1] - x.b.current[1] : 0))
      .slice(0, count)
      .map(({ key, b }) => rangeBar(ATTRIBUTE_LABELS[key], b.current, b.potential, this.icon(key)));
  }

  private field(label: string, value: string, max: number, set: (v: string) => void, more: Record<string, unknown> = {}): HTMLElement {
    const input = h('input', { type: 'text', value, maxlength: max, autocomplete: 'off', autocapitalize: 'words', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'data-id': `field.${label}`, onInput: () => {
      const clean = more.inputmode === 'numeric' ? input.value.replace(/\D/g, '').slice(0, max) : cleanName(input.value, max);
      if (clean !== input.value) input.value = clean;
      set(clean);
    }, onChange: () => this.draw(), ...more });
    return h('label', { class: 'field' }, label, input);
  }

  private stepper(label: string, shown: string, value: number, [lo, hi]: readonly [number, number], by: number, set: (v: number) => void): HTMLElement {
    return h('div', { class: 'field' }, h('span', { style: { display: 'block', 'margin-bottom': '5px', 'font-size': '16px', color: 'var(--ice)' } }, label), h('div', { class: 'stepper' }, button('-', () => set(Math.max(lo, value - by)), { id: `${label}-`, off: value <= lo }), h('span', { class: 'n num' }, shown), button('+', () => set(Math.min(hi, value + by)), { id: `${label}+`, off: value >= hi })));
  }

  private who(): HTMLElement[] {
    const d = this.draft;
    const p = d.profile;
    return [
      h('div', { class: 'stack' },
        h('div', { class: 'two' }, this.field('First name', d.firstName, NAME_MAX, (v) => this.setDraft({ firstName: v }, true)), this.field('Last name', d.lastName, NAME_MAX, (v) => this.setDraft({ lastName: v }, true))),
        button('Give him a name', () => {
          const name = randomName(clockRng(), d.appearance.nationality);
          this.setDraft({ firstName: name.first.slice(0, NAME_MAX), lastName: name.last.slice(0, NAME_MAX) });
        }, { id: 'name' }),
      ),
      h('div', { class: 'stack' }, h('h3', null, 'Position'), segments('position', POSITIONS, d.position, (position) => this.setDraft({ position }))),
      h('div', { class: 'stack' }, h('h3', null, 'Shoots'), segments('shoots', [{ value: 'L' as const, label: 'Left' }, { value: 'R' as const, label: 'Right' }], p.shoots, (shoots) => this.setProfile({ shoots }))),
      h('div', { class: 'two' }, this.field('Number', p.number === null ? '' : String(p.number), 2, (v) => this.setProfile({ number: v === '' ? null : Number(v) }, true), { inputmode: 'numeric', placeholder: '0 to 99' }), this.field('Hometown', p.hometown, PROFILE_LIMITS.hometownMax, (v) => this.setProfile({ hometown: v }, true))),
      h('div', { class: 'two' }, this.stepper('Height', feetInches(p.heightIn), p.heightIn, PROFILE_LIMITS.heightIn, 1, (heightIn) => this.setProfile({ heightIn })), this.stepper('Weight', `${p.weightLb} lb`, p.weightLb, PROFILE_LIMITS.weightLb, 5, (weightLb) => this.setProfile({ weightLb }))),
      h('p', { class: 'small' }, `Every created player starts at ${CREATED_PLAYER_AGE}. Number, height, weight and hometown change no ratings.`),
    ];
  }

  private look(): (HTMLElement | null)[] {
    const d = this.draft;
    return this.lookPicker(d.appearance, d.position, (appearance) => this.setDraft({ appearance }));
  }

  /** The same choices for a draft and for a confirmed player: a different place to save them. */
  private lookPicker(a: AppearanceRecord, position: Position, save: (next: AppearanceRecord) => void): (HTMLElement | null)[] {
    const tab = LOOK.find((t) => t.id === this.lookTab) ?? (LOOK[0] as (typeof LOOK)[number]);
    const locked = this.locks.has(tab.id);
    const tile = (o: CatalogOption, on: boolean, picture: HTMLElement | null, act: () => void): HTMLElement => button([picture ?? h('span', null, '-'), h('span', null, o.label)], act, { id: `tile.${o.id}`, on, class: 'tile' });
    const none = (on: boolean, act: () => void): HTMLElement => button('None', act, { id: 'tile.none', on, class: 'tile' });
    let tiles: HTMLElement[];
    if (tab.id === 'country') {
      const q = this.query.trim().toLowerCase();
      const found = NATIONALITIES.filter((n) => !q || n.name.toLowerCase().includes(q));
      const mine = nationalityByCode(a.nationality);
      const first = mine && !q ? [mine, ...found.filter((n) => n !== mine)] : found;
      tiles = [none(a.nationality === null, () => save({ ...a, nationality: null })), ...first.map((n) => tile({ id: n.code, label: n.name }, a.nationality === n.code, this.frame(`flag:${n.code}`), () => save({ ...a, nationality: n.code })))];
    } else if (tab.id.startsWith('equipment.')) {
      const slot = tab.id.slice(10) as EquipmentSlot;
      const set = (id: string | null): void => {
        const equipment = { ...a.equipment };
        if (id) equipment[slot] = id;
        else delete equipment[slot];
        save({ ...a, equipment });
      };
      tiles = [none(!a.equipment[slot], () => set(null)), ...equipmentOptions(slot).map((o) => tile(o, a.equipment[slot] === o.id, this.frame(o.frame), () => set(o.id)))];
    } else {
      const part = tab.id as 'face' | 'hair' | 'facialHair' | 'skinTone' | 'bodyType';
      const swatch = (id: string): HTMLElement => h('span', { style: { display: 'flex', height: '44px', width: '60px' } }, Object.values(skinToneColors(id) ?? {}).map((c) => h('span', { style: { flex: '1', background: c } })));
      tiles = optionsFor(part).map((o) => tile(o, a[part] === o.id, part === 'skinTone' ? swatch(o.id) : this.frame(o.frame), () => save({ ...a, [part]: o.id })));
      if (part === 'hair' || part === 'facialHair') tiles.unshift(none(a[part] === null, () => save({ ...a, [part]: null })));
    }
    return [
      this.portrait(a, position),
      h('div', { class: 'row' }, button('Surprise me', () => save(randomizeAppearance(a, this.locks, clockRng())), { id: 'random' }), tab.id === 'country' ? null : button(locked ? `${tab.label} kept` : `Keep ${tab.label.toLowerCase()}`, () => { if (locked) this.locks.delete(tab.id); else this.locks.add(tab.id); this.draw(); }, { id: 'keep', on: locked })),
      h('div', { class: 'strip', 'data-scroll': 'look' }, LOOK.map((t) => button(t.label, () => { this.lookTab = t.id; this.query = ''; this.draw(); }, { id: `look.${t.id}`, on: t.id === tab.id }))),
      tab.id === 'country' ? this.search('Find a country') : null,
      tab.stored ? h('p', { class: 'small' }, 'Remembered, but not drawn on him yet: that art is still to come.') : null,
      h('div', { class: 'tiles' }, tiles),
    ];
  }

  /** A search box that narrows the list under it without closing the keyboard. */
  private search(label: string): HTMLElement {
    return h('input', { type: 'text', value: this.query, placeholder: label, 'aria-label': label, autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', 'data-id': 'search', onInput: (e: Event) => {
      const input = e.target as HTMLInputElement;
      this.query = cleanName(input.value, 24);
      const at = input.selectionStart ?? this.query.length;
      this.draw();
      const again = this.screen?.root.querySelector<HTMLInputElement>('[data-id="search"]');
      again?.focus({ preventScroll: true });
      again?.setSelectionRange(at, at);
    } });
  }

  private background(): HTMLElement[] {
    const d = this.draft;
    return [
      h('p', { class: 'story' }, 'How good he is on day one, and how much experience he brings. It does not change what he can become.'),
      h('div', { class: 'list wide2' }, backgroundsForAge(CREATED_PLAYER_AGE).map((b) => button(h('span', { class: 't' }, b.label), () => this.setDraft({ background: b.id }), { id: `bg.${b.id}`, class: 'item', on: d.background === b.id }))),
    ];
  }

  private assigned(id: string | null): Partial<PlayerDraft> | null {
    const d = this.draft;
    if (this.slot === 0) return id ? { primary: id, secondaries: d.secondaries.filter((s) => s !== id) } : null;
    if (!d.primary || id === d.primary) return null;
    const secondaries = [...d.secondaries];
    const at = this.slot - 1;
    if (id === null) secondaries.splice(at, 1);
    else {
      const other = secondaries.indexOf(id);
      if (other >= 0) secondaries.splice(other, 1);
      secondaries.splice(Math.min(at, secondaries.length), 0, id);
    }
    return { secondaries: secondaries.slice(0, 2) };
  }

  private influences(): (HTMLElement | null)[] {
    const d = this.draft;
    const chosen = [d.primary, ...d.secondaries];
    const available = d.primary ? Math.min(3, 2 + d.secondaries.length) : 1;
    this.slot = Math.min(this.slot, available - 1);
    const found = searchInfluences(d.position, this.query, RESULT_LIMIT);
    const about = (i: InfluenceRecord): string => (influenceSource(i) === 'limited' ? 'Limited data: shapes nothing' : i.tags.join(', '));
    return [
      h('p', { class: 'story' }, 'One he grew up watching, and up to two more. They move his ability around; they never add any.'),
      h('div', { class: 'slots' }, SLOTS.map((share, i) => {
        const who = chosen[i] ? influenceById(chosen[i] as string) : undefined;
        return button(who ? influenceName(who) : i === 0 ? 'First' : 'Another', () => { this.slot = i; this.draw(); }, { id: `slot${i}`, on: this.slot === i, off: i >= available, note: share });
      })),
      this.slot > 0 && chosen[this.slot] ? button('Take him out', () => { const c = this.assigned(null); if (c) this.setDraft(c); }, { id: 'clear' }) : null,
      this.search('Search by name'),
      h('div', { class: 'list wide2' }, found.map((i) => {
        const at = chosen.indexOf(i.id);
        return button([h('span', { class: 't' }, influenceName(i)), h('span', { class: 'd' }, about(i)), at >= 0 ? h('span', { class: 'v' }, SLOTS[at]) : null], () => {
          const change = this.assigned(i.id);
          if (!change) return;
          this.setDraft(change, true);
          if (this.slot < 2) this.slot = Math.min(this.slot + 1, 1 + this.draft.secondaries.length, 2);
          this.draw();
        }, { id: `inf.${i.id}`, class: 'item', on: at >= 0 });
      })),
      found.length >= RESULT_LIMIT ? h('p', { class: 'small' }, `The first ${RESULT_LIMIT}. Search for the rest.`) : found.length ? null : h('p', { class: 'story' }, 'Nobody by that name.'),
    ];
  }

  private style(): HTMLElement[] {
    const d = this.draft;
    const list = (keys: readonly AttributeKey[]): string => keys.map((k) => ATTRIBUTE_LABELS[k].toLowerCase()).join(', ');
    return [
      h('p', { class: 'story' }, 'A quarter of how his starting ability is spread, and what he gets better at fastest.'),
      h('div', { class: 'list wide2' }, playStylesFor(d.position).map((s) => button([h('span', { class: 't' }, s.name), h('span', { class: 'd' }, s.toward.length ? `More ${list(s.toward)}. Less ${list(s.away)}.` : `An even start. A little faster at ${developmentFocus(s).length} skills.`), h('span', { class: 'v' }, this.card(s.id))], () => this.setDraft({ playStyle: s.id }), { id: `style.${s.id}`, class: 'item', on: d.playStyle === s.id }))),
    ];
  }

  private archetype(): HTMLElement[] {
    const d = this.draft;
    return [
      h('p', { class: 'story' }, 'Who he is in the dressing room. It changes over a career, and never changes a rating.'),
      h('div', { class: 'list wide2' }, startingArchetypesFor(d.position, d.background).map((a) => button([h('span', { class: 't' }, a.name), h('span', { class: 'd' }, a.description), h('span', { class: 'v' }, this.card(a.id))], () => this.setDraft({ archetype: a.id }), { id: `arch.${a.id}`, class: 'item', on: d.archetype === a.id }))),
    ];
  }

  private review(): (HTMLElement | null)[] {
    const d = this.draft;
    const where = (problem: string): number => (problem.includes('name') ? 0 : problem.includes('influence') ? 3 : problem.includes('style') ? 4 : 5);
    const problems = draftProblems(d);
    const names = [d.primary, ...d.secondaries].map((id) => influenceById(id ?? '')).filter((i): i is InfluenceRecord => i !== undefined).map((i) => influenceName(i));
    const row = (label: string, value: string, step: number): HTMLElement => button([h('span', { class: 'd' }, label), h('span', { class: 't' }, value || 'Not chosen')], () => this.toStep(step), { id: `row${label}`, class: 'item' });
    return [
      this.portrait(d.appearance, d.position),
      problems.length ? h('section', { class: 'plate stack' }, h('h3', null, 'Still to choose'), h('div', { class: 'list' }, problems.map((p) => button(h('span', { class: 't' }, p), () => this.toStep(where(p)), { id: `need.${p}`, class: 'item' })))) : null,
      h('div', { class: 'list wide2' },
        row('Name', `${d.firstName} ${d.lastName}`.trim(), 0),
        row('Position', `${positionName(d.position)}, shoots ${d.profile.shoots === 'L' ? 'left' : 'right'}`, 0),
        row('Learned the game', backgroundById(d.background)?.label ?? '', 2),
        row('Watched', names.join(', '), 3),
        row('Plays like', playStyleById(d.playStyle ?? '')?.name ?? '', 4),
        row('In the room', startingArchetypeById(d.archetype ?? '')?.name ?? '', 5),
      ),
      d.primary ? h('section', { class: 'plate stack' }, h('h3', null, 'What he will be best at'), h('div', { class: 'bars' }, this.ranges(6)), button('All his ratings', () => this.open('ratings'), { id: 'ratings', kind: 'quiet' })) : null,
    ];
  }

  // ---- a confirmed player

  private playerPage(p: CreatedPlayer): ScreenParts {
    const now = currentRatings(p);
    const style = playStyleById(p.dna.playStyle ?? '');
    const watched = influenceById(p.dna.primary);
    const picked = this.store.pickUpId === p.id;
    const c = p.career;
    const fact = (value: string | number, label: string): HTMLElement => h('div', { class: 'fact' }, h('b', { class: 'num' }, value), h('span', null, label));
    const numberSheet = (): NonNullable<ScreenParts['sheet']> => ({ title: 'His number', close: () => this.open(null), body: [h('div', { class: 'numbers' }, button('None', () => this.setNumber(null), { id: 'n.none', on: p.profile.number === null }), ...Array.from({ length: 100 }, (_, n) => button(String(n), () => this.setNumber(n), { id: `n.${n}`, on: p.profile.number === n })))] });
    const pick = (): HTMLElement => button(picked ? 'Plays in Pick-Up' : 'Use in Pick-Up', () => this.pickUp(picked ? null : p.id), { id: 'pickup', kind: picked ? 'plain' : 'go', on: picked, note: picked ? 'Tap to leave him out' : 'And in your next league' });
    return {
      split: true,
      head: { title: `${p.firstName} ${p.lastName}`, sub: p.profile.number === null ? '' : `#${p.profile.number}`, back: 'Players' },
      body: [
        h('div', { class: 'left long stack' },
          this.note(),
          this.portrait(p.appearance, p.dna.position),
          h('div', { class: 'only-wide' }, pick()),
          h('div', { class: 'facts' }, fact(ovr(p), 'Overall'), fact(p.age, 'Age'), fact(feetInches(p.profile.heightIn), 'Height'), fact(p.profile.weightLb, 'Pounds')),
          c ? h('div', { class: 'facts' }, fact(c.seasons.length, 'Seasons'), fact(c.games, 'Games'), fact(c.goals, 'Goals'), fact(c.assists, 'Assists')) : null,
          h('p', { class: 'story' }, `${positionName(p.dna.position)}, shoots ${p.profile.shoots === 'L' ? 'left' : 'right'}.${p.profile.hometown ? ` From ${p.profile.hometown}.` : ''} ${style ? `${style.name}. ` : ''}${startingArchetypeById(p.archetype)?.name ?? ''} in the room.${watched ? ` Grew up watching ${influenceName(watched)}.` : ''}`),
          h('div', { class: 'row' }, button('Look', () => this.go('look'), { id: 'look' }), button('Number', () => this.open('number'), { id: 'number' }), button('Let him go', () => this.open('delete'), { id: 'delete', kind: 'danger', mute: true })),
        ),
        h('div', { class: 'stack' },
          h('section', { class: 'plate stack' }, h('h3', null, 'Best at'), h('div', { class: 'tags' }, p.dna.strengths.map((k) => h('span', null, ATTRIBUTE_LABELS[k]))), h('h3', null, 'Needs work'), h('div', { class: 'tags' }, p.dna.weaknesses.map((k) => h('span', null, ATTRIBUTE_LABELS[k]))), p.dna.tendencies.length ? h('p', { class: 'small' }, `Tends to: ${p.dna.tendencies.join(', ')}.`) : null),
          h('section', { class: 'plate stack' }, h('h3', null, 'His ratings'), h('p', { class: 'small' }, 'Green: now. Grey: how high it can go.'), h('div', { class: 'bars' }, attributesFor(p.dna.position).map((k) => ratingBar({ label: ATTRIBUTE_LABELS[k], now: now[k] ?? 0, cap: p.dna.potential[k] }, this.icon(k))))),
        ),
      ],
      dock: [pick()],
      sheet: this.sheet === 'number' ? numberSheet() : this.sheet === 'delete' ? { title: 'Let him go?', close: () => this.open(null), body: [h('p', { class: 'story' }, `${p.firstName} ${p.lastName} is removed from this browser for good. He cannot be brought back.`)], dock: [button('Keep him', () => this.open(null), { id: 'no' }), button('Let him go', () => this.remove(p), { id: 'yes', kind: 'danger' })] } : null,
      first: 'pickup',
    };
  }

  private editLook(p: CreatedPlayer): ScreenParts {
    return { head: { title: 'His look', sub: p.lastName, back: 'Done' }, body: this.lookPicker(p.appearance, p.dna.position, (next) => this.change((s, id) => setPlayerAppearance(s, id, next))), dock: [button('Done', () => this.go('player'), { id: 'done', kind: 'go' })] };
  }

  private setNumber(n: number | null): void {
    this.sheet = null;
    this.change((s, id) => setPlayerNumber(s, id, n));
  }

  /** Save a change to the confirmed player being shown. Only the look or the number: the roll is never touched. */
  private change(to: (store: CreatedPlayerStore, id: number) => CreatedPlayerStore): void {
    if (!this.shown) return;
    const id = this.shown.id;
    this.store = to(this.store, id);
    this.persist();
    this.shown = this.store.players.find((p) => p.id === id) ?? this.shown;
    this.draw();
  }

  private confirm(): void {
    // The app layer may use the clock to pick the seed; the roll itself is seeded and happens once.
    const result = confirmDraft(this.store, clockRng().int(2147483647));
    if (!result.player) {
      this.warning = result.problems[0] ?? null;
      this.open(null);
      return;
    }
    this.store = { ...result.store, draft: emptyDraft() };
    this.persist();
    this.shown = result.player;
    this.step = 0;
    this.go('player');
  }

  private pickUp(id: number | null): void {
    this.store = choosePickUpPlayer(this.store, id);
    this.persist();
    this.draw();
  }

  private remove(p: CreatedPlayer): void {
    // A player on a team in the season in progress cannot be deleted (Decision 63).
    const result = deletePlayer(this.store, p.id, (id) => inSeason(loadSeason().state, id));
    if (result.problems.length) {
      this.warning = result.problems[0] ?? null;
      this.open(null);
      return;
    }
    this.store = result.store;
    this.persist();
    this.shown = null;
    this.go('players');
  }
}
