/**
 * The season screen (Decision 102): standings, scoring leaders, the last results and the next game.
 * Plain text in boxes, code-drawn: there is no season art yet. The team names are labelled placeholders.
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES, UI } from './config';
import { loadCreatedPlayers, saveCreatedPlayers } from './createdPlayerStore';
import { Edge, readPad } from './padInput';
import { addText, fontText } from './pixelFont';
import { STANDINGS_HEAD, developmentLines, historyLines, lastResults, leagueLine, nextLine, pickLines, prospectLine, prospectStrengths, retiredLine, rosterLines, scorerLines, stageTitle, standingsLines } from './seasonGame';
import { loadSeason, saveSeason } from './seasonStore';
import { seasonPlay, tuningPanel } from './session';
import { setTitleArtVisible } from './stage';
import type { CreatedPlayer } from '../dynasty/createdPlayer';
import { PLACEHOLDER_TEAMS, SEASON, bankSeason, draftPick, finishDraft, mayPass, newSeason, playoffTeams, nextSeason, nextUserGame, recordResult, regularRounds, seasonStage, simulateGame, teamColour } from '../dynasty/season';
import type { SeasonState } from '../dynasty/season';
import { isTaken, onTheClock, openPlaces } from '../dynasty/draft';

type Command = 'play' | 'sim' | 'next' | 'new' | 'confirm' | 'back';

const LEFT = 16;
const RIGHT = 262;
/** The draft page's list is wider, so its right column starts further over: 30 letters. */
const DRAFT_RIGHT = 286;

export class SeasonScene extends Phaser.Scene {
  private state: SeasonState | null = null;
  private warning: string | null = null;
  private created: CreatedPlayer | null = null;
  private commands: Command[] = [];
  /** The commands last drawn, to notice when the set changes. */
  private shape = '';
  private at = 0;
  /** "New season" asks once more before it throws a season in progress away. */
  private confirming = false;
  private texts: Phaser.GameObjects.BitmapText[] = [];
  /** The draft page (Decision 106): the prospects still free then 'pass' and 'scouts', the row chosen, and which of the places he could take. */
  private picks: (number | 'pass' | 'scouts')[] = [];
  private pickAt = 0;
  private placeAt = 0;
  /** The line under the last playoff place. */
  private rule: Phaser.GameObjects.Graphics | null = null;
  private menu: Phaser.GameObjects.BitmapText[] = [];
  private readonly padUp = new Edge();
  private readonly padDown = new Edge();
  private readonly padLeft = new Edge();
  private readonly padRight = new Edge();
  private readonly padAction = new Edge();
  private readonly padBack = new Edge();

  constructor() {
    super(SCENES.season);
  }

  create(): void {
    setTitleArtVisible(false);
    tuningPanel().hide();
    seasonPlay.gameId = null;
    const loaded = loadSeason();
    this.state = loaded.state;
    this.warning = loaded.warning;
    const store = loadCreatedPlayers().store;
    this.created = store.players.find((p) => p.id === store.pickUpId) ?? null;
    this.confirming = false;
    this.at = 0;
    this.texts = [];
    this.menu = [];
    this.bank();

    const g = this.add.graphics();
    g.setDepth(-2);
    g.fillStyle(UI.navy, 1).fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    g.fillStyle(UI.navyLight, 1).fillRect(8, 8, GAME_WIDTH - 16, 16);
    g.lineStyle(1, UI.ice, 1).strokeRect(4.5, 4.5, GAME_WIDTH - 9, GAME_HEIGHT - 9);
    g.lineStyle(1, UI.blue, 1).strokeRect(6.5, 6.5, GAME_WIDTH - 13, GAME_HEIGHT - 13);
    g.lineBetween(10, 24.5, GAME_WIDTH - 10, 24.5);

    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-UP', () => this.move(-1));
      kb.on('keydown-W', () => this.move(-1));
      kb.on('keydown-DOWN', () => this.move(1));
      kb.on('keydown-S', () => this.move(1));
      kb.on('keydown-LEFT', () => this.turn(-1));
      kb.on('keydown-A', () => this.turn(-1));
      kb.on('keydown-RIGHT', () => this.turn(1));
      kb.on('keydown-D', () => this.turn(1));
      kb.on('keydown-ENTER', () => this.activate());
      kb.on('keydown-SPACE', () => this.activate());
      kb.on('keydown-ESC', () => this.leave());
    }
    this.draw();
  }

  update(): void {
    const pad = readPad(this);
    if (this.padUp.pressed(pad.y < -0.5)) this.move(-1);
    if (this.padDown.pressed(pad.y > 0.5)) this.move(1);
    if (this.padLeft.pressed(pad.x < -0.5)) this.turn(-1);
    if (this.padRight.pressed(pad.x > 0.5)) this.turn(1);
    if (this.padAction.pressed(pad.action || pad.start)) this.activate();
    if (this.padBack.pressed(pad.back)) this.leave();
  }

  private line(x: number, y: number, text: string, tint: number = UI.white, scale = 1): Phaser.GameObjects.BitmapText {
    const t = addText(this, x, y, text, tint, scale);
    this.texts.push(t);
    return t;
  }

  /** Throw the words away and write the screen again from the season as it stands. */
  private draw(): void {
    for (const t of [...this.texts, ...this.menu]) t.destroy();
    this.rule?.destroy();
    this.rule = null;
    this.texts = [];
    this.menu = [];
    const s = this.state;
    this.line(LEFT, 11, 'Season', UI.gold);
    if (!s) {
      this.line(GAME_WIDTH - LEFT, 11, 'No season yet', UI.ice).setOrigin(1, 0);
      const teams = PLACEHOLDER_TEAMS.length;
      const rounds = regularRounds(teams);
      [
        `${teams} teams, ${rounds} games each home and away, then the top ${SEASON.playoffTeams} play off:`,
        'the first two go straight to the semifinals. Every summer',
        'the league is a year older: the young improve, the old',
        `retire at ${SEASON.retireAge}, and you pick a rookie in the draft.`,
        '',
        "You play your team's games. The others are simulated.",
        'Standard rules: 3:00 periods, 2:00 overtime, shootout.',
        '',
        this.created ? `Your player: #${this.created.profile.number ?? '--'} ${this.created.firstName} ${this.created.lastName} (${this.created.dna.position})` : 'No created player chosen: you play a team of regulars.',
        this.created ? 'He joins the Reds.' : 'Choose one with "Use in Pick-Up" in Create, then start.',
        '',
        'Team names and colours are placeholders.',
      ].forEach((text, i) => this.line(LEFT, 40 + i * 12, text, text.startsWith('Your player') ? UI.gold : UI.ice));
      if (this.warning) this.line(LEFT, 190, this.warning.slice(0, 74), UI.red);
      this.commands = ['new', 'back'];
    } else if (onTheClock(s.draft) === s.userTeam) {
      this.drawDraft(s);
      return;
    } else {
      this.line(GAME_WIDTH - LEFT, 11, stageTitle(s), UI.ice).setOrigin(1, 0);
      // Standings, the player's team in gold, a gap and a rule under the last playoff place.
      const rows = standingsLines(s);
      this.line(LEFT, 32, STANDINGS_HEAD, UI.ice);
      rows.forEach((row, i) => this.line(LEFT, 44 + i * 10 + (i >= playoffTeams(s) ? 4 : 0), row.text, row.team === s.userTeam ? UI.gold : UI.white));
      this.rule = this.add.graphics();
      // Team colours down the side of the table, and every other row a shade lighter.
      rows.forEach((row, i) => {
        const y = 43 + i * 10 + (i >= playoffTeams(s) ? 4 : 0);
        if (i % 2 === 0) this.rule?.fillStyle(UI.navyLight, 0.55).fillRect(LEFT + 4, y - 1, 224, 10);
        this.rule?.fillStyle(teamColour(row.team), 1).fillRect(LEFT - 4, y - 1, 4, 10);
      });
      this.rule.setDepth(-1);
      this.rule.lineStyle(1, UI.blue, 1).lineBetween(LEFT, 44 + playoffTeams(s) * 10 + 0.5, LEFT + 222, 44 + playoffTeams(s) * 10 + 0.5);
      // Scoring leaders: as many as fit under the table.
      const under = 44 + rows.length * 10 + 14;
      this.line(LEFT, under, 'Scoring leaders', UI.ice);
      const leaders = scorerLines(s, Math.max(3, Math.floor((216 - under - 12) / 10)));
      leaders.forEach((row, i) => this.line(LEFT, under + 12 + i * 10, row.text, row.mine ? UI.gold : UI.white));
      if (leaders.length === 0) this.line(LEFT, under + 12, 'Nobody has scored yet.', UI.dim);
      // The latest results, on the right.
      const last = lastResults(s);
      this.line(RIGHT, 32, last.title || 'No games played yet', UI.ice);
      last.lines.forEach((text, i) => this.line(RIGHT, 44 + i * 10, text));
      this.line(RIGHT, 100, `Top ${playoffTeams(s)} make the playoffs`, UI.dim);
      this.line(RIGHT, 110, 'Placeholder team names', UI.dim);
      // The created player's season: his line, his overall and what has grown most (Decision 103).
      const progress = developmentLines(s);
      if (progress.length) {
        this.line(RIGHT, 126, 'Your player', UI.ice);
        progress.forEach((text, i) => this.line(RIGHT, 138 + i * 10, text, i === 0 ? UI.gold : UI.white));
      }
      // What is next.
      this.line(LEFT, 224, nextLine(s), UI.gold);
      const mine = nextUserGame(s);
      // The league's past, bottom right: the last seasons, who has just retired, and how old the league is.
      const past = historyLines(s, 3);
      this.line(RIGHT, 206, past.length ? 'Past seasons' : leagueLine(s), past.length ? UI.ice : UI.dim);
      past.forEach((text, i) => this.line(RIGHT, 218 + i * 10, text));
      if (past.length) {
        this.line(RIGHT, 218 + past.length * 10 + 2, leagueLine(s), UI.dim);
        const gone = retiredLine(s);
        if (gone) this.line(RIGHT, 218 + past.length * 10 + 12, gone, UI.dim);
      }
      const over = seasonStage(s) === 'complete';
      const fresh: Command = this.confirming ? 'confirm' : 'new';
      this.commands = mine ? ['play', 'sim', fresh, 'back'] : over ? ['next', fresh, 'back'] : [fresh, 'back'];
    }
    const label = (c: Command): string =>
      c === 'play' ? 'Play the game' : c === 'sim' ? 'Simulate it' : c === 'confirm' ? 'Really start over? Press again' : c === 'next' ? 'Next season: same league, a year on' : c === 'new' ? (s ? 'Start a new league' : 'Start the season') : 'Back to the menu';
    // A different set of commands (the season ended, or a new one began): start at the top one.
    const shape = this.commands.filter((c) => c !== 'confirm' && c !== 'new').join(',');
    if (shape !== this.shape) this.at = 0;
    this.shape = shape;
    this.at = Math.min(this.at, this.commands.length - 1);
    this.commands.forEach((c, i) => {
      const t = addText(this, LEFT, 238 + i * 12, '').setInteractive({ useHandCursor: true });
      t.on('pointerover', () => this.select(i));
      t.on('pointerdown', () => {
        this.select(i);
        this.activate();
      });
      t.setData('label', label(c));
      this.menu.push(t);
    });
    this.line(GAME_WIDTH - LEFT, GAME_HEIGHT - 20, 'Up Down: choose   Enter: go   Esc: menu', UI.dim).setOrigin(1, 0);
    this.select(this.at);
  }

  /** The draft page: the class on the left, the chosen prospect, the team and the latest picks on the right. */
  private drawDraft(s: SeasonState): void {
    const d = s.draft;
    const team = s.teams[s.userTeam];
    if (!d || !team) return;
    this.commands = [];
    this.shape = 'draft';
    this.picks = [...d.prospects.map((_, i) => i).filter((i) => !isTaken(d, i) && openPlaces(d, team, i).length > 0), ...(mayPass(s) ? (['pass'] as const) : []), 'scouts'];
    this.pickAt = Math.max(0, Math.min(this.pickAt, this.picks.length - 1));
    const chosen = this.picks[this.pickAt];
    this.line(GAME_WIDTH - LEFT, 11, stageTitle(s), UI.ice).setOrigin(1, 0);
    this.line(LEFT, 32, `${team.name}: pick ${d.picks.length + 1} of ${d.order.length}`, UI.ice);
    const ROWS = 22;
    const top = Math.max(0, Math.min(this.pickAt - Math.floor(ROWS / 2), this.picks.length - ROWS));
    this.picks.slice(top, top + ROWS).forEach((pick, i) => {
      const index = top + i;
      const prospect = typeof pick === 'number' ? d.prospects[pick] : undefined;
      const label = prospect ? prospectLine(prospect) : pick === 'pass' ? 'Pass: keep the team as it is' : 'Let the scouts finish the draft';
      const t = addText(this, LEFT, 46 + i * 11, fontText(`${index === this.pickAt ? '> ' : '  '}${label}`), index === this.pickAt ? UI.gold : UI.white).setInteractive({ useHandCursor: true });
      t.on('pointerdown', () => {
        if (this.pickAt === index) this.activate();
        else this.turnTo(index);
      });
      this.texts.push(t);
    });
    const places = typeof chosen === 'number' ? openPlaces(d, team, chosen) : [];
    this.placeAt = places.length ? ((this.placeAt % places.length) + places.length) % places.length : 0;
    const prospect = typeof chosen === 'number' ? d.prospects[chosen] : undefined;
    if (prospect) {
      this.line(DRAFT_RIGHT, 32, `${prospect.player.first} ${prospect.player.last}, ${prospect.player.age}`.slice(0, 30), UI.gold);
      prospectStrengths(prospect, 4).forEach((text, i) => this.line(DRAFT_RIGHT, 44 + i * 10, text));
    } else {
      this.line(DRAFT_RIGHT, 32, chosen === 'pass' ? 'Nobody joins and nobody leaves.' : 'The scouts pick for you.', UI.gold);
    }
    this.line(DRAFT_RIGHT, 92, 'Your team           Age Now', UI.ice);
    rosterLines(s, s.userTeam).forEach((text, i) => this.line(DRAFT_RIGHT, 104 + i * 10, text, places[this.placeAt] === i ? UI.gold : UI.white));
    if (places.length) this.line(DRAFT_RIGHT, 168, places.length > 1 ? '< > chooses who makes way' : 'He takes the gold place', UI.ice);
    this.line(DRAFT_RIGHT, 186, 'Latest picks', UI.ice);
    pickLines(s, 8).forEach((text, i) => this.line(DRAFT_RIGHT, 198 + i * 10, text.slice(0, 30)));
    this.line(GAME_WIDTH - LEFT, GAME_HEIGHT - 20, 'Up Down: prospect   Enter: pick   Esc: menu', UI.dim).setOrigin(1, 0);
  }

  private turnTo(index: number): void {
    this.pickAt = index;
    this.placeAt = 0;
    this.draw();
  }

  /** Left and right on the draft page: whose place he takes. */
  private turn(step: number): void {
    if (this.shape !== 'draft') return;
    this.placeAt += step;
    this.draw();
  }

  private pickNow(s: SeasonState): void {
    const chosen = this.picks[this.pickAt];
    const d = s.draft;
    const team = s.teams[s.userTeam];
    if (chosen === undefined || !d || !team) return;
    let next = s;
    if (chosen === 'scouts') next = finishDraft(s);
    else if (chosen === 'pass') next = draftPick(s, null);
    else {
      const place = openPlaces(d, team, chosen)[this.placeAt];
      if (place !== undefined) next = draftPick(s, { prospect: chosen, place });
    }
    if (next === s) return;
    this.state = next;
    saveSeason(next);
    this.pickAt = 0;
    this.placeAt = 0;
    this.at = 0;
    this.draw();
  }

  private select(index: number): void {
    this.at = index;
    this.menu.forEach((t, i) => t.setText(fontText(`${i === index ? '> ' : '  '}${String(t.getData('label'))}`)).setTint(i === index ? UI.gold : UI.ice));
  }

  private move(step: number): void {
    if (this.shape === 'draft') {
      this.turnTo((this.pickAt + step + this.picks.length) % this.picks.length);
      return;
    }
    if (this.commands.length === 0) return;
    if (this.confirming) {
      // Moving off the question withdraws it.
      this.confirming = false;
      this.draw();
    }
    this.select((this.at + step + this.commands.length) % this.commands.length);
  }

  private activate(): void {
    const command = this.commands[this.at];
    const s = this.state;
    if (this.shape === 'draft' && s) {
      this.pickNow(s);
    } else if (command === 'back') {
      this.leave();
    } else if (command === 'play' && s) {
      const game = nextUserGame(s);
      if (!game) return;
      seasonPlay.gameId = game.id;
      this.scene.start(SCENES.skating);
    } else if (command === 'sim' && s) {
      const game = nextUserGame(s);
      if (!game) return;
      const outcome = recordResult(s, game.id, simulateGame(s, game));
      if (outcome.problems.length === 0) {
        this.state = outcome.state;
        saveSeason(outcome.state);
        this.bank();
      }
      this.draw();
    } else if (command === 'next' && s) {
      // The same teams and players, a year older (Decision 104). His finished season is in his career first.
      this.bank();
      const store = loadCreatedPlayers().store;
      const next = nextSeason(s, store.players.find((p) => p.id === s.createdId) ?? null);
      if (next !== s) {
        this.state = next;
        saveSeason(next);
        this.at = 0;
      }
      this.draw();
    } else if (command === 'new' && s) {
      // A league is only thrown away on a second press.
      this.confirming = true;
      this.draw();
    } else if (command === 'new' || command === 'confirm') {
      this.confirming = false;
      // Each season has its own seed: the count of seasons started, mixed with who is playing.
      const seed = ((s ? s.seed : 2026) * 9973 + 101 + (this.created?.id ?? 0)) % 2147483647;
      this.state = newSeason(seed, this.created);
      saveSeason(this.state);
      this.at = 0;
      this.draw();
    }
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

  private leave(): void {
    this.scene.start(SCENES.title);
  }
}
