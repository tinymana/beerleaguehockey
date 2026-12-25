/**
 * The season (Decision 102): the next game, the table, the leaders, the last results and your own player; and in the
 * summer the draft (Decision 106). Built for a thumb first (Decision 114). The team names are labelled placeholders.
 */
import Phaser from 'phaser';
import { SCENES } from './config';
import { loadCreatedPlayers, saveCreatedPlayers } from './createdPlayerStore';
import { readPad } from './padInput';
import { fixtureView, historyView, leaderView, leagueFacts, myPlayerView, pickView, prospectView, resultViews, rosterView, stageTitle, tableView } from './seasonView';
import type { ResultView } from './seasonView';
import { loadSeason, saveSeason } from './seasonStore';
import { seasonPlay, tuningPanel } from './session';
import { Screen, button, h, tabs, teamStyle } from './ui/kit';
import type { ScreenParts } from './ui/kit';
import { ratingBar } from './ui/pieces';
import type { CreatedPlayer } from '../dynasty/createdPlayer';
import { PLACEHOLDER_TEAMS, SEASON, bankSeason, draftPick, finishDraft, mayPass, newSeason, nextSeason, nextUserGame, playoffTeams, recordResult, regularRounds, seasonStage, simulateGame, teamColour } from '../dynasty/season';
import type { SeasonState } from '../dynasty/season';
import { isTaken, onTheClock, openPlaces } from '../dynasty/draft';

type Page = 'table' | 'leaders' | 'results' | 'you';
type Ask = 'new' | 'scouts' | 'pass' | null;

export class SeasonScene extends Phaser.Scene {
  private screen: Screen | null = null;
  private state: SeasonState | null = null;
  private warning: string | null = null;
  private created: CreatedPlayer | null = null;
  private page: Page = 'table';
  /** A question on a sheet: nothing is thrown away on one tap. */
  private ask: Ask = null;
  /** The prospect whose sheet is open, and whose place he would take. */
  private prospect: number | null = null;
  private place = 0;
  private draftPage: 'class' | 'team' | 'picks' = 'class';

  constructor() {
    super(SCENES.season);
  }

  create(): void {
    tuningPanel().hide();
    seasonPlay.gameId = null;
    const loaded = loadSeason();
    this.state = loaded.state;
    this.warning = loaded.warning;
    const store = loadCreatedPlayers().store;
    this.created = store.players.find((p) => p.id === store.pickUpId) ?? null;
    this.ask = null;
    this.prospect = null;
    this.bank();
    this.screen = new Screen('season', () => this.scene.start(SCENES.title));
    this.draw();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.screen?.close();
      this.screen = null;
    });
  }

  update(): void {
    this.screen?.pad(readPad(this));
  }

  /** For automated checks. */
  shown(): { page: string; season: number | null; drafting: boolean } {
    return { page: this.page, season: this.state?.number ?? null, drafting: onTheClock(this.state?.draft ?? null) === this.state?.userTeam };
  }

  private draw(): void {
    const s = this.state;
    if (!s) this.screen?.draw(this.welcome());
    else if (onTheClock(s.draft) === s.userTeam) this.screen?.draw(this.draftRoom(s));
    else this.screen?.draw(this.hub(s));
  }

  private keep(next: SeasonState): void {
    this.state = next;
    saveSeason(next);
    this.bank();
  }

  // ---- no season yet

  private welcome(): ScreenParts {
    const teams = PLACEHOLDER_TEAMS.length;
    const who = this.created;
    return {
      head: { title: 'Season', back: 'Menu' },
      body: [
        this.warning ? h('p', { class: 'warn' }, this.warning) : null,
        h('section', { class: 'plate stack' },
          h('h3', null, 'A league of your own'),
          h('p', { class: 'story' }, `${teams} teams play ${regularRounds(teams)} games each. The top ${SEASON.playoffTeams} make the playoffs, and the first two skip a round.`),
          h('p', { class: 'story' }, 'You play your team’s games, or simulate any you would rather skip. Every summer everyone is a year older, and you pick a rookie in the draft.'),
        ),
        h('section', { class: 'plate stack' },
          h('h3', null, 'Your player'),
          who ? h('p', { class: 'story' }, `#${who.profile.number ?? '--'} ${who.firstName} ${who.lastName} joins the ${PLACEHOLDER_TEAMS[0]?.name ?? 'home side'}.`) : h('p', { class: 'story' }, 'Nobody chosen: you get a team of regulars. Make a player and choose “Use in Pick-Up” to bring him along.'),
          who ? null : button('Create a player', () => this.scene.start(SCENES.creator), { id: 'create' }),
        ),
        h('p', { class: 'small' }, 'Team names and colours are placeholders.'),
      ],
      dock: [button('Start the season', () => this.start(), { id: 'start', kind: 'go' })],
      first: 'start',
    };
  }

  // ---- the hub

  private hub(s: SeasonState): ScreenParts {
    const game = nextUserGame(s);
    const over = seasonStage(s) === 'complete';
    const act = (): HTMLElement[] =>
      game
        ? [button('Play', () => { seasonPlay.gameId = game.id; this.scene.start(SCENES.skating); }, { id: 'play', kind: 'go' }), button('Simulate', () => this.simulate(s), { id: 'sim' })]
        : over
          ? [button('Next season', () => this.nextYear(s), { id: 'next', kind: 'go', note: 'Same league, a year on' })]
          : [];
    const list: readonly { id: Page; label: string }[] = [{ id: 'table', label: 'Table' }, { id: 'leaders', label: 'Leaders' }, { id: 'results', label: 'Results' }, { id: 'you', label: 'You' }];
    return {
      head: { title: `Season ${s.number}`, sub: stageTitle(s).replace(/^Season \d+ */, '').replace(/^is over$/, 'Over'), back: 'Menu' },
      body: [
        h('div', { class: 'left stack' }, this.warning ? h('p', { class: 'warn' }, this.warning) : null, this.fixture(s, act())),
        h('div', { class: 'stack' }, tabs(list, this.page, (id) => { this.page = id as Page; this.draw(); }), h('section', { class: 'plate' }, ...this.pageBody(s))),
      ],
      split: true,
      dock: act(),
      sheet: this.ask === 'new' ? this.question('Start a new league?', 'This one, and everything its teams have done, is gone for good. Your created players keep their careers.', 'Throw it away and start over', () => this.start()) : null,
      first: game ? 'play' : 'next',
    };
  }

  private question(title: string, text: string, yes: string, act: () => void): NonNullable<ScreenParts['sheet']> {
    const close = (): void => {
      this.ask = null;
      this.draw();
    };
    return { title, close, body: [h('p', { class: 'story' }, text)], dock: [button('No', close, { id: 'no' }), button(yes, () => { this.ask = null; act(); }, { id: 'yes', kind: 'danger' })] };
  }

  /** The next game, or how it all ended. */
  private fixture(s: SeasonState, actions: HTMLElement[]): HTMLElement {
    const f = fixtureView(s);
    return h('section', { class: 'plate fixture' },
      h('div', { class: 'what' }, h('span', null, f.what), h('span', null, f.where)),
      ...f.sides.map((t) => h('div', { class: 'side', style: teamStyle(teamColour(t.team)) }, h('b', null, t.name, h('small', null, t.record)), h('span', { class: 'num' }, t.right))),
      actions.length ? h('div', { class: 'actions only-wide' }, ...actions) : null,
    );
  }

  private pageBody(s: SeasonState): (HTMLElement | null)[] {
    if (this.page === 'leaders') {
      const rows = leaderView(s, 20);
      if (!rows.length) return [h('p', { class: 'story' }, 'Nobody has scored yet.')];
      return [h('table', { class: 'table' }, h('thead', null, h('tr', null, h('th', null), h('th', { class: 'l' }, 'Player'), h('th', null, 'GP'), h('th', null, 'G'), h('th', null, 'A'), h('th', null, 'Pts'))), h('tbody', null, rows.map((r, i) => h('tr', { class: r.mine ? 'mine' : '', style: teamStyle(teamColour(r.team)) }, h('td', { class: 'rank' }, i + 1), h('td', { class: 'l name' }, h('i', { class: 'chip' }), r.name), h('td', null, r.games), h('td', null, r.goals), h('td', null, r.assists), h('td', { class: 'pts' }, r.points)))))];
    }
    if (this.page === 'results') {
      const groups = resultViews(s);
      const row = (r: ResultView): HTMLElement => h('div', { class: 'result' }, h('span', { class: r.away.score > r.home.score ? 'won' : '' }, r.away.name), h('span', { class: 'score num' }, `${r.away.score} - ${r.home.score}`, r.how ? h('small', null, r.how) : null), h('span', { class: r.home.score > r.away.score ? 'won' : '' }, r.home.name));
      const past = historyView(s);
      return [
        ...(groups.length ? groups.flatMap((g) => [h('h3', { style: { margin: '6px 0 4px' } }, g.title), ...g.games.map(row)]) : [h('p', { class: 'story' }, 'No games played yet.')]),
        past.length ? h('h3', { style: { margin: '22px 0 6px' } }, 'Past seasons') : null,
        ...past.map((text) => h('p', { style: { padding: '7px 0', 'border-top': '1px solid var(--line)' } }, text)),
      ];
    }
    if (this.page === 'you') return this.you(s);
    const rows = tableView(s);
    const cut = playoffTeams(s);
    return [
      h('table', { class: 'table' },
        h('thead', null, h('tr', null, h('th', null), h('th', { class: 'l' }, 'Team'), h('th', null, 'GP'), h('th', null, 'W'), h('th', null, 'L'), h('th', null, 'OTL'), h('th', { class: 'extra' }, 'GF'), h('th', { class: 'extra' }, 'GA'), h('th', null, 'Pts'))),
        h('tbody', null, rows.map((r, i) => h('tr', { class: `${r.mine ? 'mine' : ''} ${i === cut ? 'cut' : ''}`, style: teamStyle(teamColour(r.team)) }, h('td', { class: 'rank' }, i + 1), h('td', { class: 'l name' }, h('i', { class: 'chip' }), r.name), h('td', null, r.played), h('td', null, r.wins), h('td', null, r.losses), h('td', null, r.overtimeLosses), h('td', { class: 'extra' }, r.goalsFor), h('td', { class: 'extra' }, r.goalsAgainst), h('td', { class: 'pts' }, r.points)))),
      ),
      h('p', { class: 'small', style: { 'margin-top': '12px' } }, `The top ${cut} make the playoffs. Team names are placeholders.`),
    ];
  }

  private you(s: SeasonState): (HTMLElement | null)[] {
    const me = myPlayerView(s);
    const facts = leagueFacts(s);
    return [
      ...(me
        ? [
            h('div', { class: 'stack' },
              h('h3', null, me.name),
              h('div', { class: 'big' }, h('b', { class: 'num' }, me.overall), h('span', null, me.rise)),
              h('div', { class: 'facts' }, me.line.map((f) => h('div', { class: 'fact' }, h('b', { class: 'num' }, f.value), h('span', null, f.label)))),
              me.gains.length ? h('h3', { style: { 'margin-top': '6px' } }, 'Coming along') : null,
              h('div', { class: 'bars' }, me.gains.map((g) => ratingBar(g))),
            ),
          ]
        : [h('p', { class: 'story' }, 'There is no created player in this league. Choose one with “Use in Pick-Up” before you start the next.')]),
      h('h3', { style: { margin: '24px 0 8px' } }, 'The league'),
      ...facts.map((text) => h('p', { style: { padding: '5px 0' } }, text)),
      h('div', { style: { 'margin-top': '16px' } }, button('Start a new league', () => { this.ask = 'new'; this.draw(); }, { id: 'new', kind: 'danger', mute: true })),
    ];
  }

  // ---- the draft (Decision 106)

  private draftRoom(s: SeasonState): ScreenParts {
    const d = s.draft;
    const team = s.teams[s.userTeam];
    if (!d || !team) return { body: [] };
    const free = d.prospects.map((_, i) => i).filter((i) => !isTaken(d, i) && openPlaces(d, team, i).length > 0);
    const open = this.prospect !== null && free.includes(this.prospect) ? this.prospect : null;
    const list = this.draftPage === 'class'
      ? h('div', { class: 'list wide2' }, free.map((i) => {
          const p = prospectView(s, i);
          return button([h('span', { class: 't' }, p.name), h('span', { class: 'd' }, `${p.position}, ${p.age}, now ${p.now}`), h('span', { class: `v grade ${p.grade}` }, p.grade)], () => { this.prospect = i; this.place = 0; this.draw(); }, { id: `p${i}`, class: 'item' });
        }))
      : this.draftPage === 'team'
        ? h('section', { class: 'plate' }, ...this.roster(s, []))
        : h('section', { class: 'plate' }, ...(pickView(s, 30).map((text) => h('p', { style: { padding: '8px 0', 'border-top': '1px solid var(--line)' } }, text))), d.picks.length ? null : h('p', { class: 'story' }, 'You have the first pick.'));
    return {
      head: { title: 'Rookie draft', sub: `Pick ${d.picks.length + 1} of ${d.order.length}`, back: 'Menu' },
      body: [
        h('p', { class: 'story' }, `The ${team.name} are on the clock. The letter is what the scouts think he will become.`),
        tabs([{ id: 'class', label: 'Prospects' }, { id: 'team', label: 'Your team' }, { id: 'picks', label: 'Picks' }], this.draftPage, (id) => { this.draftPage = id as typeof this.draftPage; this.draw(); }),
        list,
      ],
      dock: [
        mayPass(s) ? button('Pass', () => { this.ask = 'pass'; this.draw(); }, { id: 'pass' }) : null,
        button('Let the scouts pick', () => { this.ask = 'scouts'; this.draw(); }, { id: 'scouts' }),
      ],
      sheet: this.ask === 'scouts' ? this.question('Let the scouts finish?', 'They make this pick and every one you have left.', 'Let them', () => this.picked(finishDraft(s))) : this.ask === 'pass' ? this.question('Pass on this pick?', 'Nobody joins and nobody leaves.', 'Pass', () => this.picked(draftPick(s, null))) : open !== null ? this.prospectSheet(s, open) : null,
      first: free.length ? `p${free[0]}` : 'scouts',
    };
  }

  private roster(s: SeasonState, open: readonly number[]): HTMLElement[] {
    return rosterView(s, s.userTeam).map((p, i) => h('div', { class: 'result', style: { 'grid-template-columns': '40px minmax(0,1fr) auto' } }, h('span', { style: { 'text-align': 'left', color: 'var(--gold)', 'font-weight': '800' } }, p.place), h('span', { class: open.includes(i) ? 'won' : '' }, p.name, p.gone ? h('small', null, 'Retired: his place must be filled') : null), h('span', { class: 'num' }, p.gone ? '' : `${p.age}, rated ${p.now}`)));
  }

  private prospectSheet(s: SeasonState, index: number): NonNullable<ScreenParts['sheet']> {
    const p = prospectView(s, index);
    const d = s.draft;
    const team = s.teams[s.userTeam];
    const places = d && team ? openPlaces(d, team, index) : [];
    const men = rosterView(s, s.userTeam);
    const at = places[Math.min(this.place, places.length - 1)];
    const close = (): void => {
      this.prospect = null;
      this.draw();
    };
    return {
      title: p.full,
      close,
      body: [
        h('div', { class: 'facts' }, h('div', { class: 'fact' }, h('b', null, p.position), h('span', null, 'Position')), h('div', { class: 'fact' }, h('b', { class: 'num' }, p.age), h('span', null, 'Age')), h('div', { class: 'fact' }, h('b', { class: 'num' }, p.now), h('span', null, 'Now')), h('div', { class: 'fact' }, h('b', null, p.grade), h('span', null, 'Scouts'))),
        h('h3', null, 'Best at'),
        h('div', { class: 'bars' }, p.strengths.map((g) => ratingBar(g))),
        h('h3', null, places.length > 1 ? 'Whose place does he take?' : 'He takes the place of'),
        h('div', { class: 'list' }, places.map((place, i) => {
          const m = men[place];
          return button([h('span', { class: 't' }, m?.gone ? 'An empty place' : (m?.name ?? '')), h('span', { class: 'd' }, m?.gone ? `${m.place}: nobody leaves` : `${m?.place}, ${m?.age}, rated ${m?.now}. He leaves the team.`)], () => { this.place = i; this.draw(); }, { id: `place${i}`, class: 'item', on: place === at });
        })),
      ],
      dock: [button(`Draft ${p.last}`, () => { if (at !== undefined) this.picked(draftPick(s, { prospect: index, place: at })); }, { id: 'draft', kind: 'go', off: at === undefined })],
    };
  }

  private picked(next: SeasonState): void {
    this.prospect = null;
    this.place = 0;
    if (next !== this.state) this.keep(next);
    this.draw();
    this.screen?.top();
  }

  // ---- what the buttons do

  private simulate(s: SeasonState): void {
    const game = nextUserGame(s);
    if (!game) return;
    const outcome = recordResult(s, game.id, simulateGame(s, game));
    if (outcome.problems.length === 0) this.keep(outcome.state);
    this.draw();
  }

  /** The same teams and players, a year older (Decision 104). His finished season is in his career first. */
  private nextYear(s: SeasonState): void {
    this.bank();
    const store = loadCreatedPlayers().store;
    const next = nextSeason(s, store.players.find((p) => p.id === s.createdId) ?? null);
    if (next !== s) this.keep(next);
    this.page = 'table';
    this.draftPage = 'class';
    this.draw();
    this.screen?.top();
  }

  private start(): void {
    const s = this.state;
    // Each season has its own seed: the count of seasons started, mixed with who is playing.
    const seed = ((s ? s.seed : 2026) * 9973 + 101 + (this.created?.id ?? 0)) % 2147483647;
    this.keep(newSeason(seed, this.created));
    this.warning = null;
    this.page = 'table';
    this.draw();
    this.screen?.top();
  }

  /**
   * A finished season goes into the created player's career: the ratings it left him with, his games and points.
   * Counted once: a season already in his career changes nothing.
   */
  private bank(): void {
    const s = this.state;
    if (!s || s.createdId === null || seasonStage(s) !== 'complete') return;
    const loaded = loadCreatedPlayers();
    const player = loaded.store.players.find((p) => p.id === s.createdId);
    if (!player) return;
    const banked = bankSeason(player, s);
    if (banked === player) return;
    saveCreatedPlayers({ ...loaded.store, players: loaded.store.players.map((p) => (p.id === banked.id ? banked : p)) });
    // The player shown on this screen is the one just written.
    if (this.created?.id === banked.id) this.created = banked;
  }
}
