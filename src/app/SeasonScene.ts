/**
 * The season screen (Decision 102): standings, scoring leaders, the last results and the next game.
 * Plain text in boxes, code-drawn: there is no season art yet. The team names are labelled placeholders.
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES, UI } from './config';
import { loadCreatedPlayers, saveCreatedPlayers } from './createdPlayerStore';
import { Edge, readPad } from './padInput';
import { addText, fontText } from './pixelFont';
import { STANDINGS_HEAD, developmentLines, historyLines, lastResults, leagueLine, nextLine, retiredLine, scorerLines, stageTitle, standingsLines } from './seasonGame';
import { loadSeason, saveSeason } from './seasonStore';
import { seasonPlay, tuningPanel } from './session';
import { setTitleArtVisible } from './stage';
import type { CreatedPlayer } from '../dynasty/createdPlayer';
import { PLACEHOLDER_TEAMS, SEASON, bankSeason, newSeason, nextSeason, nextUserGame, recordResult, regularRounds, seasonStage, simulateGame } from '../dynasty/season';
import type { SeasonState } from '../dynasty/season';

type Command = 'play' | 'sim' | 'next' | 'new' | 'confirm' | 'back';

const LEFT = 16;
const RIGHT = 262;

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
  /** The line under the last playoff place. */
  private rule: Phaser.GameObjects.Graphics | null = null;
  private menu: Phaser.GameObjects.BitmapText[] = [];
  private readonly padUp = new Edge();
  private readonly padDown = new Edge();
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
    g.fillStyle(UI.navy, 1).fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    g.lineStyle(1, UI.ice, 1).strokeRect(4.5, 4.5, GAME_WIDTH - 9, GAME_HEIGHT - 9);
    g.lineStyle(1, UI.blue, 1).strokeRect(6.5, 6.5, GAME_WIDTH - 13, GAME_HEIGHT - 13);
    g.lineBetween(10, 24.5, GAME_WIDTH - 10, 24.5);

    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-UP', () => this.move(-1));
      kb.on('keydown-W', () => this.move(-1));
      kb.on('keydown-DOWN', () => this.move(1));
      kb.on('keydown-S', () => this.move(1));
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
        `${teams} teams, ${rounds} games each, then the top ${SEASON.playoffTeams} play off:`,
        'semifinals and a final, one game each. Then the same',
        'league goes again next season, everyone a year older:',
        `the young improve, the old slow down and retire at ${SEASON.retireAge}.`,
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
    } else {
      this.line(GAME_WIDTH - LEFT, 11, stageTitle(s), UI.ice).setOrigin(1, 0);
      // Standings, the player's team in gold, a gap and a rule under the last playoff place.
      const rows = standingsLines(s);
      this.line(LEFT, 32, STANDINGS_HEAD, UI.ice);
      rows.forEach((row, i) => this.line(LEFT, 44 + i * 10 + (i >= SEASON.playoffTeams ? 4 : 0), row.text, row.team === s.userTeam ? UI.gold : UI.white));
      this.rule = this.add.graphics();
      this.rule.lineStyle(1, UI.blue, 1).lineBetween(LEFT, 44 + SEASON.playoffTeams * 10 + 0.5, LEFT + 222, 44 + SEASON.playoffTeams * 10 + 0.5);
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
      this.line(RIGHT, 100, `Top ${SEASON.playoffTeams} make the playoffs`, UI.dim);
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

  private select(index: number): void {
    this.at = index;
    this.menu.forEach((t, i) => t.setText(fontText(`${i === index ? '> ' : '  '}${String(t.getData('label'))}`)).setTint(i === index ? UI.gold : UI.ice));
  }

  private move(step: number): void {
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
    if (command === 'back') {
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
