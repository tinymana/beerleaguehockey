/** The main menu, Options and the credits, on the title art. Built for a thumb first (Decision 114); see ui/kit.ts. */
import Phaser from 'phaser';
import { SCENES, VERSION } from './config';
import { loadCreatedPlayers } from './createdPlayerStore';
import { RULE_ROWS, isDefault, saveRules, standardRules } from './gameRules';
import type { GameRules, RuleRow } from './gameRules';
import { readPad } from './padInput';
import { forgetPlainRink } from './rinkCanvas';
import { stageTitle } from './seasonView';
import { loadSeason } from './seasonStore';
import { gameRules, seasonPlay, tuningPanel } from './session';
import { sound } from './sound';
import { isTouch } from './touchControls';
import { Screen, button, h, segments } from './ui/kit';

type View = 'menu' | 'options' | 'credits';

export class TitleScene extends Phaser.Scene {
  private screen: Screen | null = null;
  private view: View = 'menu';

  constructor() {
    super(SCENES.title);
  }

  create(): void {
    tuningPanel().hide();
    // Developer shortcut: the Arena Asset Lab. Not part of the player menu.
    this.input.keyboard?.on('keydown-L', () => {
      if (this.view === 'menu') this.scene.start(SCENES.arenaLab);
    });
    this.open('menu');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.keyboard?.removeAllListeners();
      this.screen?.close();
      this.screen = null;
    });
  }

  update(): void {
    this.screen?.pad(readPad(this));
  }

  private open(view: View): void {
    this.view = view;
    this.screen?.close();
    this.screen = new Screen(view === 'menu' ? 'title' : 'settings', () => this.back());
    this.draw();
  }

  private back(): void {
    if (this.view === 'credits') this.open('options');
    else if (this.view === 'options') this.open('menu');
  }

  private draw(): void {
    if (this.view === 'menu') this.menu();
    else if (this.view === 'options') this.options();
    else this.credits();
  }

  private menu(): void {
    const season = loadSeason().state;
    const store = loadCreatedPlayers().store;
    const mine = store.players.find((p) => p.id === store.pickUpId);
    const art = h('picture', null, h('source', { srcset: './assets/title-locker-room.png', media: '(min-width: 1100px)' }), h('img', { src: './assets/title-locker-room.webp', alt: 'Beer League Hockey', draggable: 'false' }));
    this.screen?.draw({
      first: 'play',
      body: [
        h('div', { class: 'art' }, art),
        h('div', { class: 'menu' },
          // Pick-Up, not a season game.
          button('Pick-Up', () => { seasonPlay.gameId = null; this.scene.start(SCENES.skating); }, { id: 'play', kind: 'go', note: mine ? `5 on 5 with ${mine.firstName} ${mine.lastName}` : '5 on 5, right now' }),
          button('Season', () => this.scene.start(SCENES.season), { id: 'season', note: season ? stageTitle(season).replace(/ {2}/, ': ') : 'Start a league' }),
          button('Create a player', () => this.scene.start(SCENES.creator), { id: 'create', note: store.players.length ? `${store.players.length} saved` : 'Make your own' }),
          h('div', { class: 'row' }, button('Options', () => this.open('options'), { id: 'options' }), button('Leaderboard', () => undefined, { off: true, note: 'Coming soon' })),
        ),
        h('div', { class: 'foot' }, h('span', null, `V${VERSION} prototype`), h('span', null, isTouch() ? '' : 'Arrows and Enter, or a gamepad')),
      ],
    });
  }

  private setting(row: RuleRow): HTMLElement {
    const rules = gameRules.current;
    return h('div', { class: 'setting' }, h('div', { class: 'label' }, row.label), segments(row.key, row.choices.map((value) => ({ value, label: row.show(value) })), rules[row.key], (value) => this.change({ [row.key]: value })));
  }

  private change(to: Partial<GameRules>): void {
    gameRules.current = { ...gameRules.current, ...to };
    if (to.view3d !== undefined || (to.picture !== undefined && to.icing === undefined)) forgetPlainRink();
    sound.setOn(gameRules.current.sound);
    sound.wake();
    saveRules(gameRules.current);
    this.draw();
  }

  private options(): void {
    const rows = RULE_ROWS.filter((r) => !r.touch || isTouch());
    const group = (name: string, of: RuleRow['group']): HTMLElement => h('section', { class: 'plate' }, h('h3', null, name), ...rows.filter((r) => r.group === of).map((r) => this.setting(r)));
    this.screen?.draw({
      head: { title: 'Options', back: 'Menu' },
      body: [
        group('Picture, sound and controls', 'machine'),
        group('Pick-Up rules', 'rules'),
        h('p', { class: 'small' }, 'A season is always played under the standard rules, at silver.'),
      ],
      dock: [
        button('Standard rules', () => this.change(standardRules(gameRules.current)), { id: 'standard', off: isDefault(gameRules.current) }),
        button('Credits', () => this.open('credits'), { id: 'credits' }),
      ],
    });
  }

  private credits(): void {
    const line = (what: string, who: string): HTMLElement => h('p', null, h('span', { class: 'small' }, what), h('b', null, who));
    this.screen?.draw({
      head: { title: 'Credits', back: 'Options' },
      body: [h('section', { class: 'plate credits' }, line('A game by', 'Tiny Mana Studios'), line('Creative direction and artwork', 'Tiny Mana Studios'), line('Game development', 'Built with Claude'), h('p', { class: 'small' }, 'The 3D rink, players, sounds and these screens are temporary, made in code. Heads: MakeHuman (CC0). Lettering: Barlow Condensed and Lobster (OFL).'))],
    });
  }
}
