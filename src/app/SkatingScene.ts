import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES, UI } from './config';
import { Edge, readPad } from './padInput';
import { addText, fontText } from './pixelFont';
import { PLAY_SCALE } from '../match/sim/rink';
import { arenaChoice, matchMode, seasonPlay, tuning, tuningPanel, gameRules } from './session';
import { DEFAULT_RULES, applyRules } from './gameRules';
import { gameSeed, gameSides, resultFromMatch } from './seasonGame';
import type { GameSides } from './seasonGame';
import { loadSeason, saveSeason } from './seasonStore';
import { recordResult, teamColour } from '../dynasty/season';
import type { SeasonGame, SeasonState } from '../dynasty/season';
import { buzz, isTouch, releaseTouch, showTouchControls, touchState } from './touchControls';
import { pictureShare } from './stage';
import { arenaReady, loadArena } from './arenaArt';
import { Pause } from './ui/pause';
import { Screen, h } from './ui/kit';
import { turnoutFor } from './turnout';
import { directionIndex8, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { quantize8, stickMove } from '../match/sim/input';
import type { SimInput } from '../match/sim/input';
import { SIM_DT, SkatingSim } from '../match/sim/skatingSim';
import { MATCH, clockText, periodText } from '../match/sim/match';
import { GOALIE_INDEX, makePickupRoster, withCreatedPlayer } from '../dynasty/pickupRoster';
import { goalieModsFromRatings, modsFromRatings } from '../match/sim/skaterMods';
import { loadCreatedPlayers } from './createdPlayerStore';
import { PRIZES, SIDES, barTab, calledLine, foulQuip, goalCardLines, goalQuip, lifeLine, nameTag, nightClock, notice, numberTag, penaltyCardLines, penaltyClockLine, scoringLines } from './matchText';
import { KIND_OF_ARCHETYPE, buildOf, pickupTeams, regulars } from '../dynasty/regulars';
import type { Regular } from '../dynasty/regulars';
import { Talk } from './talk';
import { pressOnStars, starUp, starsShown, threeStars } from './stars';
import type { Star } from './stars';
import { fullLine } from '../dynasty/pickupRoster';
import type { RosterPlayer } from '../dynasty/pickupRoster';
import { refereeFrame } from '../match/sim/referee';
import type { MatchState } from '../match/sim/match';
import type { SimEvent, Skater } from '../match/sim/skatingSim';
import { cameraTargetY, stepCamera } from '../match/view/cameraModel';
import { GOALIE_SHEET, goalieFrame } from '../match/view/goalieSprite';
import type { GoaliePose } from '../match/view/goalieSprite';
import { projectY } from '../match/view/projection';
import { SKATER_SHEET, choosePose, skaterFrame } from '../match/view/skaterSprite';
import { ArenaRenderer } from '../match/view/arena/ArenaRenderer';
import { arenaConfig } from '../match/view/arena/config';
import { layerDepth } from '../match/view/arena/layout';
import { REGISTRY_KEY } from '../match/view/arena/registry';
import type { ArenaRegistry } from '../match/view/arena/registry';
import { TEX } from '../match/view/textures';
import { Rink3D } from '../match/view3d/Rink3D';
import type { Detail } from '../match/view3d/Rink3D';
import { PICKUP_COLOURS } from '../match/view3d/kits';
import { SKILL_LEVELS, LEVELS, SKILL, atLevel, skillFromRatings, turnout } from '../match/sim/skill';
import { Hud } from './hud';
import { Broadcast } from './broadcast';
import type { TvCard, TvPanel, TvState } from './broadcast';
import { Sharpness, crestImage, plainRink, readyRink, rinkCanvas, rinkModels, showRink } from './rinkCanvas';
import { sound } from './sound';

const STRIDE_LENGTH = 11;
const DEPTH_FRONT_BOARDS = layerDepth('frontBoards');
const DEPTH_HUD = layerDepth('ui');
/** Skating this many pixels over a tile takes it from fresh to fully worn. */
const WEAR_DISTANCE = 900;
/** Temporary team colours for the 5-on-5 test: the away side is the same art shown through a gold tint. Not uniforms. */
const AWAY_TINT = 0xffc94d;
/** Seconds the GOAL! splash stays up. */
const SPLASH_TIME = 1.3;
/** Seconds of the ice machine at work before the intermission numbers cover it. */
const BREAK_LOOK = 6;
/** Have we already waited once for the 2.5D rink's files? */
let waited = false;
/** This browser turned out to have no 3D: every game is the overhead one. */
let no3d = false;
const HELP_KEY = 'blh.help.v1';

/** Has whoever plays on this machine been shown the controls? Says yes from then on. */
function firstGame(): boolean {
  try {
    if (window.localStorage.getItem(HELP_KEY)) return false;
    window.localStorage.setItem(HELP_KEY, '1');
    return true;
  } catch {
    return false;
  }
}
/** Seconds a goalie holds a save pose. */
const SAVE_POSE_TIME = 0.45;

/**
 * Skating prototype view. Reads input, steps the simulation at a fixed
 * 60 Hz, and draws the interpolated result. No game rules live here.
 */
export class SkatingScene extends Phaser.Scene {
  private sim!: SkatingSim;
  private accumulator = 0;
  private prev = { sx: 0, sy: 0, px: 0, py: 0 };
  private prevSkaters: { x: number; y: number }[] = [];
  private camY = 0;
  private tilt = 1;
  /** The overhead rink from the supplied art (Options: Classic), or null when the 2.5D rink is up. */
  private arena: ArenaRenderer | null = null;
  /** The 2.5D rink (Decision 108), or null: Classic is chosen, or this browser has no 3D. */
  private rink3d: Rink3D | null = null;
  private openRink: (detail: Detail) => Rink3D | null = () => null;
  /** The rink without reflections, cast shadows or glow: phones, and computers the full one is too much for. */
  private plain = false;
  private sharp = new Sharpness();
  /** The sheet over a stopped game, while there is one. */
  private paused: Pause | null = null;
  /** The size the paused picture was last drawn at. */
  private still = '';
  /** A tap on a card or a panel: the same as pressing shoot to get past it. */
  private tapped = false;
  /** Nothing is set up yet: the 2.5D rink's files are still loading. */
  private waiting = false;
  private hud: Hud | null = null;
  /** The television graphics that go with the 2.5D rink; the pixel-font screens stay with the overhead one. */
  private tv: Broadcast | null = null;
  /** What the television graphics have to place in the picture this frame. */
  private spots: Pick<TvState, 'you' | 'mate'> = { you: null, mate: null };
  private colours: [number, number] = [PICKUP_COLOURS[0], PICKUP_COLOURS[1]];
  private hint!: Phaser.GameObjects.BitmapText;
  private bannerPlate!: Phaser.GameObjects.Rectangle;
  private hintPlate!: Phaser.GameObjects.Rectangle;
  private hintTime = 0;
  /** Seconds this intermission has lasted. */
  private breakTime = 0;
  private notePlate!: Phaser.GameObjects.Rectangle;
  private wearTimer = 0;
  private worldHeight = 0;

  private skaterSprites: Phaser.GameObjects.Image[] = [];
  private marker!: Phaser.GameObjects.Ellipse;
  private arrow!: Phaser.GameObjects.Image;
  private passRing!: Phaser.GameObjects.Ellipse;
  /** Names on the ice: the controlled skater's number and surname, the pass target's number. Each on a dark plate. */
  private nameText!: Phaser.GameObjects.BitmapText;
  private namePlate!: Phaser.GameObjects.Rectangle;
  private mateText!: Phaser.GameObjects.BitmapText;
  private matePlate!: Phaser.GameObjects.Rectangle;
  private refSprite!: Phaser.GameObjects.Image;
  private goalSplash!: Phaser.GameObjects.Image;
  private goalSub!: Phaser.GameObjects.BitmapText;
  private tagFaceoff!: Phaser.GameObjects.Image;
  private tagPowerPlay!: Phaser.GameObjects.Image;
  private splashTimer = 0;
  private roster: RosterPlayer[] = [];
  /** Who they all are when they are not here, in roster order. */
  private who: Regular[] = [];
  private talk: Talk | null = null;
  private seed = 0;
  /** How often each side has fallen over: it goes on the bar tab. */
  private falls: [number, number] = [0, 0];
  /** Stoppages so far, and who the camera has picked on in this one, or -1. */
  private stops = 0;
  private meet = -1;
  /** Seconds since the opening faceoff was set up: the title card has a moment to be read. */
  private opened = 0;
  /** The roster place of the created player in this game, or -1. */
  private created = -1;
  /** The season game this is, when it was started from the season screen; its result is recorded at the final horn. */
  private season: { state: SeasonState; game: SeasonGame; sides: GameSides; recorded: boolean } | null = null;
  private goalCard!: Phaser.GameObjects.Graphics;
  private goalLines: Phaser.GameObjects.BitmapText[] = [];
  private cardFace!: Phaser.GameObjects.Image;
  /** After the final horn: the three stars first, then the summary. */
  private finalPage: 'stars' | 'summary' = 'stars';
  private stars: Star[] | null = null;
  /** What somebody said on the way off. */
  private lastWord = '';
  private starFaces: Phaser.GameObjects.Image[] = [];
  private starFrames: Phaser.GameObjects.Graphics[] = [];
  /** Seconds the three stars panel has been up: they are revealed one at a time. */
  private starTime = 0;
  private starLines: Phaser.GameObjects.BitmapText[] = [];
  private lastInput: SimInput = { moveX: 0, moveY: 0, shoot: false };
  private goaliePoses: { pose: GoaliePose; time: number }[] = [];
  private puck!: Phaser.GameObjects.Image;
  private puckShadow!: Phaser.GameObjects.Ellipse;
  private goalieSprites: Phaser.GameObjects.Image[] = [];
  private hudLast!: Phaser.GameObjects.BitmapText;
  private hudSpeed!: Phaser.GameObjects.BitmapText;
  private hudGoals!: Phaser.GameObjects.BitmapText;
  private banner!: Phaser.GameObjects.BitmapText;
  private chargeBar!: Phaser.GameObjects.Graphics;
  private bannerTimer = 0;
  private panel!: Phaser.GameObjects.Graphics;
  private panelLines: Phaser.GameObjects.BitmapText[] = [];
  private readonly padGo = new Edge();
  private drawNote = { text: '', time: 0 };

  private keys!: Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'space' | 'j' | 'x' | 'z' | 'k' | 'shift' | 'c' | 'v', Phaser.Input.Keyboard.Key>;
  private readonly padSelect = new Edge();
  private readonly padStart = new Edge();
  private readonly padAlt = new Edge();
  private readonly padMode = new Edge();

  constructor() {
    super(SCENES.skating);
  }

  preload(): void {
    // Only the overhead rink needs the arena art.
    if (!gameRules.current.view3d || no3d || (waited && !rinkModels())) loadArena(this);
  }

  create(): void {
    this.paused?.close();
    this.paused = null;
    if (gameRules.current.view3d && !waited && !rinkModels()) {
      // The figures are still on their way (a slow connection): wait for them, or for word that they are not coming.
      const wait = new Screen('waiting', () => this.scene.start(SCENES.title));
      wait.draw({ body: [h('p', { class: 'getting' }, 'Getting the ice ready')] });
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => wait.close());
      void readyRink().then(() => {
        waited = true;
        if (this.scene.isActive()) this.scene.restart();
      });
      this.waiting = true;
      return;
    }
    this.waiting = false;
    this.sim = new SkatingSim(tuning);
    this.accumulator = 0;
    this.bannerTimer = 0;
    const rink = this.sim.rink;

    // The camera tilt is view-only: the simulation never knows about it.
    this.tilt = tuning.cameraTilt;
    this.wearTimer = 0;

    // Milestone 1 shooting prototype (Decision 78): a basic goalie in each net. G takes them out or puts them back.
    this.sim.setGoalies(true);
    // The 5-on-5 test game: two teams of five, the computer playing everyone the player does not control.
    // Pick-Up is a full game: clock, whistles, the contact button, penalties (Decision 86). Each game draws its own referee.
    matchMode.games++;
    // A season game (Decision 102): the two teams from the schedule, the standard rules, its own seed.
    const saved = seasonPlay.gameId !== null ? loadSeason().state : null;
    const fixture = saved?.games.find((g) => g.id === seasonPlay.gameId && !g.result) ?? null;
    this.season = saved && fixture ? { state: saved, game: fixture, sides: gameSides(saved, fixture), recorded: false } : null;
    if (!this.season) seasonPlay.gameId = null;
    else matchMode.teams = true;
    const seed = this.season ? gameSeed(this.season.state, this.season.game) : 11 + matchMode.games * 7919;
    this.seed = seed;
    // Pick-Up's sides wear two working names off the creative director's list, a different pair each game.
    const [us, them] = pickupTeams(seed);
    SIDES.names = this.season ? [this.season.sides.teams[0].name, this.season.sides.teams[1].name] : [us.name, them.name];
    SIDES.short = this.season ? [SIDES.names[0], SIDES.names[1]] : [us.short, them.short];
    this.falls = [0, 0];
    this.stops = 0;
    this.meet = -1;
    this.opened = 0;
    // The rules chosen on the Options screen (Pick-Up only): lengths go into the match data before the game is set up.
    this.sim.rules = applyRules(this.season ? { ...DEFAULT_RULES } : gameRules.current);
    // The league level (Decision 107): chosen for Pick-Up; the season league is silver, and its players' own ratings do the rest.
    const level = SKILL_LEVELS[this.season ? 1 : gameRules.current.level] ?? 'silver';
    this.sim.setLevel(matchMode.teams ? level : null);
    this.sim.setTeams(matchMode.teams, matchMode.teams, seed);
    // Fictional names and numbers for tonight's two sides, so a goal can say who scored.
    this.roster = this.season ? this.season.sides.roster : makePickupRoster(seed);
    // Pick-Up's throwaway players are as good as the level they turned up to. A season's players are who they are.
    // The lower the level the more mismatched they are: each side of a bronze game has a raw beginner and a ringer.
    if (!this.season) {
      const rng = new Rng(seed).fork('turnout');
      const offsets = [...turnout(5, LEVELS[level].mismatch, rng), ...turnout(5, LEVELS[level].mismatch, rng)];
      this.roster = this.roster.map((p, i) => ({ ...p, ratings: atLevel(p.ratings, i >= 10 ? LEVELS[level].goalieShift : LEVELS[level].shift + (offsets[i] ?? 0)) }));
    }
    // The created player chosen for Pick-Up takes a place on the home side, and every skater plays by his ratings (Decision 101).
    const store = loadCreatedPlayers().store;
    // In a season he is already on his team.
    const mine = this.season ? null : (store.players.find((p) => p.id === store.pickUpId) ?? null);
    if (mine) this.roster = withCreatedPlayer(this.roster, mine);
    this.created = this.roster.findIndex((p) => p.createdId !== undefined);
    this.who = regulars(
      this.roster.map((p) => {
        // A created player looks the way he was made; what he is like comes from the archetype he chose.
        const own = p.createdId !== undefined ? store.players.find((q) => q.id === p.createdId) : undefined;
        const kind = own ? KIND_OF_ARCHETYPE[own.archetype] : undefined;
        return { first: p.first, last: p.last, ...(p.age !== undefined ? { age: p.age } : {}), ...(own ? { build: buildOf(own.profile.heightIn, own.profile.weightLb) } : {}), ...(kind ? { kind } : {}) };
      }),
      (i) => i >= 10,
    );
    if (matchMode.teams) {
      this.roster.slice(0, 10).forEach((p, i) => {
        this.sim.setSkaterMods(i, modsFromRatings(p.ratings));
        this.sim.setSkaterSkill(i, skillFromRatings(p.ratings));
      });
      // Not all goalies are the same (Decision 104): each plays by his own ratings.
      for (const team of [0, 1] as const) this.sim.setGoalieMods(team, goalieModsFromRatings(this.roster[GOALIE_INDEX[team]]?.ratings ?? {}));
    } else if (mine && mine.dna.position !== 'goalie') {
      // Practice: the one skater on the ice is him.
      this.sim.setSkaterMods(0, modsFromRatings(this.roster[this.created]?.ratings ?? {}));
    }
    // Say so, once the screen is up.
    const me = this.roster[this.created];
    if (me) this.time.delayedCall(400, () => this.flash(`${me.number} ${me.last} is in the line-up`, 1.6));
    // The picture: the 2.5D rink, unless Classic is chosen or 3D is not to be had.
    this.colours = this.season ? [teamColour(this.season.sides.teams[0].id), teamColour(this.season.sides.teams[1].id)] : [PICKUP_COLOURS[0], PICKUP_COLOURS[1]];
    const files = gameRules.current.view3d && !no3d ? rinkModels() : null;
    const canvas = files ? rinkCanvas() : null;
    this.sharp = new Sharpness(isTouch() ? 0.6 : 0.45);
    const people = turnoutFor(this.season?.game.stage ?? null, seed);
    sound.setHouse(people);
    this.openRink = (detail) => canvas && files
      ? Rink3D.create(canvas, {
          sim: this.sim,
          models: files,
          colours: this.colours,
          names: [SIDES.names[0], SIDES.names[1]],
          players: this.roster.map((p, i) => ({ number: p.number, name: this.callName(i), ...this.shape(i), hand: (mine && p.createdId === mine.id ? mine.profile.shoots === 'L' : (p.number + i) % 5 < 3) ? 1 : -1 })),
          crest: crestImage(),
          oddGear: this.season ? LEVELS.silver.oddGear : LEVELS[level].oddGear,
          detail,
          people,
          near: isTouch(),
        })
      : null;
    // The Picture option: Fast is the plain rink; Best holds on to everything; Auto starts high and eases off if it must.
    const picture = gameRules.current.picture;
    this.plain = picture === 2 || (picture === 0 && plainRink());
    this.rink3d = this.openRink(this.plain ? 'plain' : isTouch() ? 'phone' : 'full');
    if (!this.rink3d && !arenaReady(this)) {
      // No 3D here after all: go round again for the overhead rink's art.
      no3d = true;
      this.scene.restart();
      this.waiting = true;
      return;
    }
    // The overhead rink's screens are set in a pixel font with no room for a full name.
    if (!this.rink3d) SIDES.names = SIDES.short;
    this.talk = this.rink3d && matchMode.teams && gameRules.current.chirps ? new Talk(seed, (i) => this.inPicture(i) !== null) : null;
    this.arena = this.rink3d ? null : new ArenaRenderer(this, this.cache.json.get(REGISTRY_KEY) as ArenaRegistry, arenaConfig(arenaChoice.id), rink, this.tilt);
    this.worldHeight = this.arena?.worldHeight ?? GAME_HEIGHT;
    showRink(this.rink3d !== null);
    this.goalieSprites = [];
    this.goaliePoses = [];
    for (const g of this.sim.goalies) {
      // Goalie art from the supplied sheet, shown at the play scale like the skater. The top goalie defends against team 0, so he is on the away side.
      const sprite = this.add.image(g.x, 0, GOALIE_SHEET.key, 0).setOrigin(GOALIE_SHEET.feet.x / GOALIE_SHEET.cell, GOALIE_SHEET.feet.y / GOALIE_SHEET.cell).setScale(PLAY_SCALE);
      if (matchMode.teams && g.end === 'top') sprite.setTint(AWAY_TINT);
      this.goalieSprites.push(sprite);
      this.goaliePoses.push({ pose: 'ready', time: 0 });
    }
    this.puckShadow = this.add.ellipse(0, 0, 5, 3, 0x1b2a5a, 0.45).setVisible(false);

    this.puck = this.add.image(0, 0, TEX.puck);
    this.skaterSprites = this.sim.skaters.map((s) => {
      const sprite = this.add
        .image(0, 0, SKATER_SHEET.key, 0)
        .setOrigin(SKATER_SHEET.feet.x / SKATER_SHEET.cell, SKATER_SHEET.feet.y / SKATER_SHEET.cell)
        // Decision 80: the player is 32 px. Until the skater is redrawn at that size, the 48 px art is shown shrunk by
        // the display (temporary and rough: this is the one place art is not shown at a whole-number scale).
        .setScale(PLAY_SCALE);
      if (s.team === 1) sprite.setTint(AWAY_TINT);
      return sprite;
    });
    // Who you control (temporary, code-drawn): a gold ring at his skates and a gold arrow bobbing over his head.
    this.marker = this.add.ellipse(0, 0, 22, 11).setStrokeStyle(2, UI.gold, 1).setVisible(matchMode.teams);
    if (!this.textures.exists('tmp-you')) {
      const g = this.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(UI.navy, 1).fillTriangle(0, 0, 11, 0, 5.5, 8);
      g.fillStyle(UI.gold, 1).fillTriangle(2, 1, 9, 1, 5.5, 6);
      g.generateTexture('tmp-you', 11, 8);
      g.destroy();
    }
    this.arrow = this.add.image(0, 0, 'tmp-you').setOrigin(0.5, 1).setVisible(matchMode.teams);
    // The referee: supplied 32 px art, feet on row 27 of the frame.
    this.refSprite = this.add.image(0, 0, 'ref/referee_front_idle_01').setOrigin(0.5, 28 / 32).setVisible(false);
    // The teammate a pass would go to: a thin white ring at his skates.
    this.passRing = this.add.ellipse(0, 0, 18, 9).setStrokeStyle(1, UI.white, 0.9).setVisible(false);
    // Name tags under the skates (plain text on a plate: temporary until name plates are supplied).
    this.namePlate = this.add.rectangle(0, 0, 10, 9, UI.navy, 0.7).setOrigin(0.5, 0).setVisible(false);
    this.nameText = addText(this, 0, 0, '', UI.gold).setOrigin(0.5, 0).setVisible(false);
    this.matePlate = this.add.rectangle(0, 0, 10, 9, UI.navy, 0.7).setOrigin(0.5, 0).setVisible(false);
    this.mateText = addText(this, 0, 0, '', UI.white).setOrigin(0.5, 0).setVisible(false);

    this.cameras.main.setBounds(0, 0, rink.worldWidth, this.worldHeight);
    this.camY = projectY(this.sim.skater.y, this.tilt);
    this.capturePrev();

    // The 2.5D rink draws the people itself: put the flat ones away.
    if (this.rink3d) for (const o of [...this.skaterSprites, ...this.goalieSprites, this.puck, this.marker]) o.setVisible(false);

    // HUD: fixed to the screen. A game has the scorebug; practice keeps its two plain bars.
    this.hud = matchMode.teams ? new Hud(this, DEPTH_HUD, this.colours) : null;
    if (!matchMode.teams) {
      const bars = this.add.graphics().setScrollFactor(0).setDepth(DEPTH_HUD);
      bars.fillStyle(UI.navy, 0.8);
      bars.fillRect(0, 0, GAME_WIDTH, 12);
      bars.fillRect(0, GAME_HEIGHT - 12, GAME_WIDTH, 12);
      this.fixed(addText(this, 4, 3, 'Shooting practice', UI.gold));
    }
    this.tapped = false;
    this.tv = this.rink3d ? new Broadcast(this.colours, (i) => this.rink3d?.portrait(i) ?? '', () => (this.tapped = true)) : null;
    // Everything the scene itself draws over the 2.5D rink is words, and the television graphics say them.
    this.cameras.main.setVisible(this.tv === null);
    this.notePlate = this.add.rectangle(GAME_WIDTH / 2, 11, 10, 13, UI.navy, 0.85).setOrigin(0.5, 0).setScrollFactor(0).setDepth(DEPTH_HUD).setVisible(false);
    this.hudGoals = this.fixed(addText(this, GAME_WIDTH - 4, 3, matchMode.teams ? '' : 'Goals 0', UI.white).setOrigin(1, 0));
    this.hudSpeed = this.fixed(addText(this, 4, GAME_HEIGHT - 9, '', UI.ice));
    this.hudLast = this.fixed(addText(this, GAME_WIDTH / 2, 14, '', UI.gold).setOrigin(0.5, 0));
    this.hintTime = 0;
    this.hint = this.fixed(
      // Keyboard hints; on a touch screen the buttons are on the glass.
      addText(this, GAME_WIDTH - 4, GAME_HEIGHT - (matchMode.teams ? 13 : 9), isTouch() ? '' : matchMode.teams ? 'Space:shoot  Z:pass/switch  C:burst/check' : 'Tap:wrist  Hold:slap  G:goalie  R:puck  T:5 on 5  Esc:pause', UI.ice).setOrigin(1, 0),
    );
    this.banner = this.fixed(addText(this, GAME_WIDTH / 2, 120, '', UI.gold, 3).setOrigin(0.5, 0.5)).setVisible(false);
    this.bannerPlate = this.add.rectangle(GAME_WIDTH / 2, 120, 10, 33, UI.navy, 0.88).setStrokeStyle(1, UI.gold, 1).setScrollFactor(0).setDepth(DEPTH_HUD).setVisible(false);
    this.hintPlate = this.add.rectangle(GAME_WIDTH, GAME_HEIGHT - 3, 10, 12, UI.navy, 0.8).setOrigin(1, 1).setScrollFactor(0).setDepth(DEPTH_HUD).setVisible(false);
    // Broadcast graphics from the supplied batch 01 sheet, reduced to game size (temporary until the re-issue, Decision 86).
    const overlay = (key: string, x: number, y: number): Phaser.GameObjects.Image => this.add.image(x, y, key).setScrollFactor(0).setDepth(DEPTH_HUD + 1).setVisible(false);
    this.goalSplash = overlay('ui/goal_splash', GAME_WIDTH / 2, 92);
    // After a goal: who scored, who helped, when, and the score (plain text in a box until the scorer graphic is re-issued).
    this.goalCard = this.add.graphics().setScrollFactor(0).setDepth(DEPTH_HUD).setVisible(false);
    this.goalCard.fillStyle(UI.navy, 0.94).fillRect(66, 138, 348, 62);
    this.goalCard.fillStyle(UI.red, 1).fillRect(66, 138, 348, 2);
    this.goalCard.lineStyle(1, UI.gold, 1).strokeRect(66.5, 138.5, 347, 61);
    // A portrait window on the left: his face at 32 px, in a gold frame.
    this.goalCard.lineStyle(1, UI.gold, 1).strokeRect(76.5, 152.5, 33, 33);
    this.cardFace = this.add.image(77, 153, 'face32', 0).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH_HUD + 1).setVisible(false);
    this.goalLines = [0, 1, 2, 3].map((i) => this.fixed(addText(this, 282, 144 + i * 13, '', i === 0 ? UI.gold : i === 3 ? UI.ice : UI.white).setOrigin(0.5, 0)).setVisible(false));
    this.goalSub = this.fixed(addText(this, GAME_WIDTH / 2, 160, '', UI.gold, 2).setOrigin(0.5, 0.5)).setVisible(false);
    this.tagFaceoff = overlay('ui/tag_faceoff', GAME_WIDTH / 2, 40);
    this.tagPowerPlay = overlay('ui/tag_power_play', 46, 28);
    this.splashTimer = 0;
    // Intermission and final panel: plain text in the game's font until the broadcast graphics are re-issued at game size.
    this.panel = this.add.graphics().setScrollFactor(0).setDepth(DEPTH_HUD + 2).setVisible(false);
    this.panel.fillStyle(UI.navy, 0.95).fillRect(84, 46, 312, 222);
    this.panel.lineStyle(1, UI.gold, 1).strokeRect(84.5, 46.5, 311, 221);
    this.panelLines = [];
    // Three stars: a face, a title, a name and his night, three times over.
    this.finalPage = 'stars';
    this.stars = null;
    this.starFrames = [];
    this.starTime = 0;
    this.starFaces = [];
    this.starLines = [];
    for (let i = 0; i < 3; i++) {
      const y = 84 + i * 54;
      const frame = this.add.graphics().setScrollFactor(0).setDepth(DEPTH_HUD + 3).setVisible(false);
      frame.lineStyle(1, UI.gold, 1).strokeRect(111.5, y - 0.5, 33, 33);
      this.starFrames.push(frame);
      this.starFaces.push(this.add.image(112, y, 'face32', 0).setOrigin(0, 0).setScrollFactor(0).setDepth(DEPTH_HUD + 4).setVisible(false));
      for (let line = 0; line < 3; line++) {
        this.starLines.push(addText(this, 156, y + 1 + line * 11, '', line === 0 ? UI.gold : line === 1 ? UI.white : UI.ice).setScrollFactor(0).setDepth(DEPTH_HUD + 4).setVisible(false));
      }
    }
    for (let i = 0; i < 17; i++) {
      this.panelLines.push(addText(this, GAME_WIDTH / 2, 53 + i * 12.5, '', UI.white).setOrigin(0.5, 0).setScrollFactor(0).setDepth(DEPTH_HUD + 3).setVisible(false));
    }
    this.chargeBar = this.add.graphics().setDepth(DEPTH_FRONT_BOARDS + 1);

    const kb = this.input.keyboard;
    if (!kb) throw new Error('Keyboard input unavailable');
    this.keys = kb.addKeys({
      up: 'UP',
      down: 'DOWN',
      left: 'LEFT',
      right: 'RIGHT',
      w: 'W',
      a: 'A',
      s: 'S',
      d: 'D',
      space: 'SPACE',
      j: 'J',
      x: 'X',
      z: 'Z',
      k: 'K',
      shift: 'SHIFT',
      c: 'C',
      v: 'V',
    }) as typeof this.keys;
    kb.on('keydown-T', () => this.toggleMode());
    // Phones and tablets: the on-screen stick and buttons, for as long as this scene is up.
    showTouchControls(true, () => this.pause());
    document.body.classList.toggle('lefty', gameRules.current.lefty);
    // Nobody plays a game they cannot see: a call, another tab, or a phone turned over stops the clock.
    const away = (): void => {
      if (document.hidden) this.pause();
    };
    const turned = (): void => this.pause();
    document.addEventListener('visibilitychange', away);
    if (isTouch()) window.screen.orientation?.addEventListener?.('change', turned);
    // And a phone must not go to sleep on a breakaway.
    let awake: { release(): Promise<void> } | null = null;
    void (navigator as unknown as { wakeLock?: { request(kind: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').then((lock) => (awake = lock)).catch(() => undefined);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      showTouchControls(false);
      document.removeEventListener('visibilitychange', away);
      window.screen.orientation?.removeEventListener?.('change', turned);
      void awake?.release().catch(() => undefined);
      this.paused?.close();
      this.paused = null;
    });
    if (matchMode.teams && firstGame()) this.pause(true);
    kb.on('keydown-R', () => this.sim.resetPuck());
    kb.on('keydown-G', () => {
      if (matchMode.teams) return;
      const on = this.sim.goalies.length === 0;
      this.sim.setGoalies(on);
      for (const sprite of this.goalieSprites) sprite.setVisible(on);
    });
    kb.on('keydown-BACKTICK', () => tuningPanel().toggle());
    kb.on('keydown-ESC', () => this.pause());

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      kb.removeAllListeners();
      // Phaser keeps swallowing the keys a scene asked for; the off-ice screens need them back.
      kb.clearCaptures();
      tuningPanel().hide();
      this.arena?.destroy();
      this.arena = null;
      this.tv?.dispose();
      this.tv = null;
      this.rink3d?.dispose();
      this.rink3d = null;
      showRink(false);
      sound.leaveRink();
    });
  }

  update(_time: number, deltaMs: number): void {
    if (this.waiting) return;
    const pad = readPad(this);
    if (this.paused) {
      this.paused.pad(pad);
      // The picture stands still, but it still has to fit a window that changes.
      const size = `${this.sharp.size().join()},${pictureShare()}`;
      if (this.rink3d && size !== this.still) this.draw3d(this.rink3d, 1, 0);
      this.still = size;
      return;
    }
    if (this.padSelect.pressed(pad.select)) tuningPanel().toggle();
    if (!matchMode.teams && this.padAlt.pressed(pad.alt)) this.sim.resetPuck();
    if (this.padStart.pressed(pad.start)) {
      this.pause();
      return;
    }

    if (tuning.cameraTilt !== this.tilt) {
      // The tilt slider redraws the rink; restart the scene on the new projection.
      this.scene.restart();
      return;
    }

    if (this.padMode.pressed(pad.select && pad.alt)) {
      this.toggleMode();
      return;
    }
    const input = this.readInput(pad.x, pad.y, pad.action, pad.back);
    if (matchMode.teams) input.check = this.keys.c.isDown || this.keys.v.isDown || pad.alt || touchState.check;
    this.lastInput = input;
    // Between periods and after the final horn the shoot button carries on.
    const phase = this.sim.match?.phase;
    if (phase === 'final') this.recordSeasonResult();
    if (phase === 'final' && this.finalPage === 'stars') this.starTime += deltaMs / 1000;
    const go = this.padGo.pressed(input.shoot) || this.tapped;
    this.tapped = false;
    // Shoot gets past the goal card once it has been read.
    if (go) this.sim.skipGoalPause();
    if (go && (phase === 'intermission' || phase === 'final')) {
      if (phase === 'final' && this.finalPage === 'stars') {
        // Shoot brings up the next star; once all three are up it goes on to the summary.
        const next = pressOnStars(this.starTime);
        if (next === null) this.finalPage = 'summary';
        else this.starTime = next;
      } else if (phase === 'final') {
        if (this.season) this.exitToMenu();
        else this.scene.restart();
        return;
      }
      this.sim.advance();
    }
    // Clamp long frames (tab switches) so the sim never spirals.
    this.accumulator += Math.min(deltaMs, 100) / 1000;
    while (this.accumulator >= SIM_DT) {
      this.capturePrev();
      const events = this.sim.step(input);
      for (const e of events) sound.event(e);
      this.rink3d?.events(events);
      this.talk?.hear(events, this.sim);
      this.handleEvents(events);
      // Cosmetic ice wear follows the skater. It never feeds back into the simulation.
      this.sim.skaters.forEach((sk, i) => {
        const was = this.prevSkaters[i] ?? sk;
        const moved = Math.hypot(sk.x - was.x, sk.y - was.y);
        if (moved < 10) this.arena?.addTraffic(sk.x, sk.y, moved / WEAR_DISTANCE);
      });
      this.accumulator -= SIM_DT;
    }
    this.wearTimer += deltaMs;
    if (this.wearTimer > 400) {
      this.wearTimer = 0;
      this.arena?.refreshWear();
    }
    this.sharp.note();
    if (this.rink3d && this.sharp.struggling && !this.plain && gameRules.current.picture !== 1) {
      this.plain = true;
      this.rink3d.dispose();
      this.rink3d = this.openRink('plain');
      this.sharp.eased();
    }
    const me = this.sim.skater;
    const live = this.sim.match === null || this.sim.match.phase === 'play' || this.sim.match.phase === 'shootout';
    sound.rink(live ? Math.min(1, Math.hypot(me.vx, me.vy) / tuning.maxSpeed) : 0, me.pushing, Math.min(deltaMs, 100) / 1000);
    this.draw(this.accumulator / SIM_DT, Math.min(deltaMs, 100) / 1000);
  }

  /** What he is called on the ice: his nickname, or his own name for a player somebody made. */
  private callName(index: number): string {
    const p = this.roster[index];
    return (p?.createdId === undefined ? this.who[index]?.nick : p.last) ?? p?.last ?? '';
  }

  /** The roster by what is on their backs, for the short lines. */
  private asCalled(): RosterPlayer[] {
    return this.roster.map((p, i) => ({ ...p, last: this.callName(i) }));
  }

  /** What he looks like, as the rink wants it. */
  private shape(index: number): Pick<Regular, 'build' | 'form' | 'taped'> | Record<string, never> {
    const w = this.who[index];
    return w ? { build: w.build, form: w.form, taped: w.taped && this.roster[index]?.createdId === undefined } : {};
  }

  /** Where over somebody's head there is room for him to say something, or null when he is out of the picture. */
  private inPicture(who: number): { x: number; y: number } | null {
    const at = this.rink3d?.headOf(who) ?? null;
    return at && at.x > 0.04 && at.x < 0.96 && at.y > 0.17 && at.y < 0.95 ? at : null;
  }

  private fixed<T extends Phaser.GameObjects.BitmapText>(obj: T): T {
    obj.setScrollFactor(0).setDepth(DEPTH_HUD + 1);
    return obj;
  }

  private toggleMode(): void {
    // Practice is for Pick-Up; a season game is a game.
    if (this.season) return;
    matchMode.teams = !matchMode.teams;
    this.scene.restart();
  }

  private readInput(padX: number, padY: number, padShoot: boolean, padPass: boolean): SimInput {
    const k = this.keys;
    let x = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
    let y = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
    // Shot aim help is for the keyboard; a gamepad or the touch stick aims for itself (Decision 98).
    const keyboard = x !== 0 || y !== 0;
    if (x === 0 && y === 0) {
      x = padX;
      y = padY;
    }
    // The on-screen stick, when neither keys nor a pad are being used.
    if (x === 0 && y === 0) {
      x = touchState.x;
      y = touchState.y;
    }
    // Keys give eight directions and he curves between them; a stick is followed exactly, and a light push is an easy pace (Decision 112).
    const move = keyboard ? { ...quantize8(x, y), effort: 1 } : stickMove(x, y);
    const stick = !keyboard && (move.x !== 0 || move.y !== 0);
    return {
      ...(stick ? { aimX: move.x, aimY: move.y } : {}),
      moveX: move.x,
      moveY: move.y,
      effort: move.effort,
      shoot: k.space.isDown || k.j.isDown || k.x.isDown || padShoot || touchState.shoot,
      pass: k.z.isDown || k.k.isDown || k.shift.isDown || padPass || touchState.pass,
      aimHelp: keyboard,
    };
  }

  private capturePrev(): void {
    this.prev.sx = this.sim.skater.x;
    this.prev.sy = this.sim.skater.y;
    this.prev.px = this.sim.puck.x;
    this.prev.py = this.sim.puck.y;
    this.prevSkaters = this.sim.skaters.map((s) => ({ x: s.x, y: s.y }));
  }

  private handleEvents(events: SimEvent[]): void {
    for (const e of events) {
      if (e.type === 'fall') this.falls[e.skater < 5 ? 0 : 1]++;
      if (e.type === 'whistle') {
        this.stops++;
        // Every other quiet stoppage the camera finds somebody and tells you about him.
        const quiet = e.reason === 'icing' || e.reason === 'offside' || e.reason === 'freeze';
        this.meet = quiet && this.stops % 2 === 0 ? (this.seed + this.stops * 5) % 12 : -1;
      }
      if (e.type === 'goal') {
        const inShootout = this.sim.match?.phase === 'shootout';
        const who = inShootout ? 'Scores!' : matchMode.teams ? (e.end === 'top' ? `${SIDES.names[0]} scores!` : `${SIDES.names[1]} scores!`) : 'Goal!';
        if (matchMode.teams) {
          // The supplied GOAL! splash pops in, with who scored under it.
          this.goalSplash.setVisible(true).setScale(0.4);
          this.tweens.add({ targets: this.goalSplash, scale: 1, duration: 160, ease: 'Back.Out' });
          // In a game the card under the splash says who; in a shootout a line of text is enough.
          this.goalSub.setText(fontText(who)).setVisible(inShootout || !this.sim.match);
          // The splash is a pop, not a fixture: it goes after a moment and leaves the card to be read.
          this.splashTimer = SPLASH_TIME;
          this.banner.setVisible(false);
          this.bannerTimer = 0;
        } else {
          this.banner.setText(fontText(e.fiveHole ? 'Five-hole!' : who)).setVisible(true);
          this.bannerTimer = 1.2;
        }
        this.cameras.main.shake(180, 0.006);
        buzz(90);
        // Supplied net ripple: visual only, the goal itself was already decided by the sim.
        const end = e.end === 'top' ? 'north' : 'south';
        this.arena?.setGoalState(end, 'ripple');
        // Goal lamp and crowd: also visual only. With no teams yet, the whole building celebrates.
        this.arena?.flashLamp(end);
        this.arena?.crowdReact('goal');
        sound.organ();
      } else if (e.type === 'save' || e.type === 'post' || e.type === 'crossbar' || e.type === 'over') {
        const text = e.type === 'save' ? `${e.kind} save` : e.type === 'post' ? 'Post!' : e.type === 'crossbar' ? 'Crossbar!' : 'Over the net';
        if (this.sim.match) {
          // In a game a small line at the top: a banner would cover the rebound.
          this.drawNote = { text, time: 1 };
        } else {
          this.banner.setText(fontText(text)).setVisible(true);
          this.bannerTimer = 0.9;
        }
        if (e.type === 'save') {
          const i = this.sim.goalies.findIndex((g) => g.end === e.end);
          const pose = this.goaliePoses[i];
          if (pose) [pose.pose, pose.time] = [e.kind === 'body' ? 'cover' : e.kind, SAVE_POSE_TIME];
        }
      } else if (e.type === 'whistle' && e.reason !== 'goal' && e.reason !== 'start') {
        const text = e.reason === 'icing' ? 'Icing' : e.reason === 'offside' ? 'Offside' : e.reason === 'freeze' ? 'Whistle' : '';
        if (text) this.flash(text, 1);
      } else if (e.type === 'penalty') {
        // The penalty card says who and what for; nothing to flash.
      } else if (e.type === 'hit') {
        this.cameras.main.shake(90, 0.004);
        if (e.target === this.sim.controlled || e.team === 0) buzz(30);
        if (e.clean) this.drawNote = { text: 'Big hit!', time: 1 };
      } else if (e.type === 'block' && e.speed > 300 && this.sim.match) {
        this.drawNote = { text: 'Blocked', time: 0.8 };
      } else if (e.type === 'fall' && e.skater === this.sim.controlled) {
        this.drawNote = { text: 'Lost an edge!', time: 1 };
      } else if (e.type === 'fumble' && e.skater === this.sim.controlled) {
        this.drawNote = { text: 'Off the stick', time: 0.8 };
      } else if (e.type === 'draw' && e.team !== -1 && this.sim.match?.reason !== 'start') {
        this.drawNote = { text: e.team === 0 ? 'Draw won' : 'Draw lost', time: 1.2 };
      } else if (e.type === 'period') {
        const next = this.sim.match?.phase;
        this.flash(e.period < 3 ? `End of the ${periodText(e.period)}` : next === 'intermission' ? 'Tied: overtime' : next === 'shootout' ? 'Shootout' : 'Final horn', 1.2);
      } else if (e.type === 'attempt' && !e.goal) {
        this.flash('No goal', 0.9);
      } else if (e.type === 'shot') {
        if (e.fanned) this.drawNote = { text: 'Fanned on it', time: 0.9 };
        else if (e.oneTimer) this.drawNote = { text: 'One-timer!', time: 1.2 };
        if (e.power > 0.8) this.cameras.main.shake(60, 0.002);
      }
    }
  }

  private draw(alpha: number, dt: number): void {
    const { skater, puck } = this.sim;
    // Control can move to another skater between steps: interpolate from that skater's own last position.
    const was = this.prevSkaters[this.sim.controlled] ?? skater;
    const sx = lerp(was.x, skater.x, alpha);
    const sy = lerp(was.y, skater.y, alpha);
    // A puck that just teleported (reset) must not be interpolated.
    const jumped = Math.hypot(puck.x - this.prev.px, puck.y - this.prev.py) > 40;
    const px = jumped ? puck.x : lerp(this.prev.px, puck.x, alpha);
    const py = jumped ? puck.y : lerp(this.prev.py, puck.y, alpha);

    if (this.rink3d) {
      this.draw3d(this.rink3d, alpha, dt);
      this.drawWords(dt);
      return;
    }
    const k = this.tilt;
    const skaterX = Math.round(sx);
    const skaterY = Math.round(projectY(sy, k));
    const puckX = Math.round(px);
    const puckY = Math.round(projectY(py, k));

    this.sim.skaters.forEach((sk, i) => this.drawSkater(sk, i, alpha));
    const ref = this.sim.referee;
    this.refSprite.setVisible(ref !== null);
    if (ref) {
      const ry = Math.round(projectY(ref.y, k));
      this.refSprite.setTexture(`ref/${refereeFrame(ref)}`).setPosition(Math.round(ref.x), ry).setDepth(ry);
    }
    const mine = matchMode.teams && !skater.out;
    this.marker.setPosition(skaterX, skaterY).setDepth(skaterY - 0.7).setVisible(mine);
    this.arrow.setPosition(skaterX, skaterY - 21 + Math.round(Math.sin(this.sim.tick / 9) * 1.5)).setDepth(skaterY + 400).setVisible(mine);
    const mate = mine && skater.hasPuck ? this.sim.passMate(skater, this.lastInput) : null;
    this.passRing.setVisible(mate !== null);
    if (mate) {
      const my = Math.round(projectY(mate.y, k));
      this.passRing.setPosition(Math.round(mate.x), my).setDepth(my - 0.7);
    }
    // Tags only while play is on or lining up, never over a card or a panel.
    const named = mine && this.sim.match !== null && this.sim.match.phase !== 'intermission' && this.sim.match.phase !== 'final';
    this.placeTag(this.nameText, this.namePlate, named ? nameTag(this.roster, this.sim.controlled) : '', skaterX, skaterY + 7);
    this.placeTag(this.mateText, this.matePlate, named && mate ? numberTag(this.roster, mate.index) : '', mate ? Math.round(mate.x) : 0, mate ? Math.round(projectY(mate.y, k)) + 6 : 0);
    const carrier = this.sim.carrier();
    const carrierY = carrier ? Math.round(projectY(carrier.y, k)) : skaterY;
    // A carried puck sits on the blade; draw it just in front of or behind the body as the stick points.
    // A lifted puck is drawn above its shadow by its height, seen through the camera tilt.
    const lift = Math.round(puck.z * Math.sqrt(1 - k * k));
    this.puckShadow.setVisible(lift > 0).setPosition(puckX, puckY).setDepth(puckY - 0.6);
    this.sim.goalies.forEach((g, i) => {
      const gy = Math.round(projectY(g.y, k));
      const state = this.goaliePoses[i];
      if (state && state.time > 0) state.time -= dt;
      const pose: GoaliePose = g.holding > 0 ? 'cover' : state && state.time > 0 ? state.pose : Math.abs(g.vx) > 8 ? 'shuffle' : 'ready';
      const look = goalieFrame(g.end === 'top', pose, this.sim.tick / 10);
      this.goalieSprites[i]?.setFrame(look.frame).setFlipX(look.flip).setPosition(Math.round(g.x), gy + 2).setDepth(gy);
    });
    this.puck.setPosition(puckX, puckY - lift).setDepth(puck.state === 'carried' ? carrierY + (puckY >= carrierY ? 0.5 : -0.5) : puckY - 0.5);

    // Wind-up meter under the skater.
    this.chargeBar.clear();
    if (skater.hasPuck && skater.charge > 0) {
      const w = 20;
      const bx = skaterX - w / 2;
      const by = skaterY + 6;
      this.chargeBar.fillStyle(UI.navy, 1).fillRect(bx - 1, by - 1, w + 2, 4);
      this.chargeBar.fillStyle(this.sim.chargeLevel() >= 1 ? UI.red : UI.gold, 1).fillRect(bx, by, Math.round(w * this.sim.chargeLevel()), 2);
    }

    // With teams the camera stays on the puck; alone it keeps the skater in view.
    const follow = matchMode.teams ? puck : skater;
    const target = cameraTargetY(
      {
        skaterY: projectY(follow.y, k),
        skaterVy: follow.vy * k,
        puckY: projectY(puck.y, k),
        puckVy: puck.vy * k,
        hasPuck: matchMode.teams || skater.hasPuck,
      },
      tuning.cameraLookahead,
      GAME_HEIGHT,
      this.worldHeight,
    );
    this.camY = stepCamera(this.camY, target, tuning.cameraFollow, dt);
    this.cameras.main.setScroll(0, Math.round(this.camY - GAME_HEIGHT / 2));
    this.drawWords(dt);
  }

  /** One frame of the 2.5D rink, and the marks and tags that go over it. */
  private draw3d(view: Rink3D, alpha: number, dt: number): void {
    const { skater } = this.sim;
    const m = this.sim.match;
    const mine = matchMode.teams && !skater.out && !skater.toBox && m?.phase !== 'intermission' && m?.phase !== 'final';
    const mate = mine && skater.hasPuck ? this.sim.passMate(skater, this.lastInput) : null;
    this.goaliePoses.forEach((p) => {
      if (p.time > 0) p.time -= dt;
    });
    const goal = m && m.phase === 'whistle' && m.reason === 'goal' ? m.goals[m.goals.length - 1] : undefined;
    // Arms up and the camera in close until they turn for the faceoff. The goal that wins it in overtime has no faceoff.
    const scored = goal && m && (m.stopped < MATCH.celebrate + 0.2 || m.period > MATCH.periods) ? goal : undefined;
    const won = m && m.phase === 'final' && m.winner !== null ? m.winner : -1;
    view.resize(...this.sharp.size(), pictureShare());
    view.frame({ alpha, dt, prev: this.prevSkaters, prevPuck: { x: this.prev.px, y: this.prev.py }, poses: this.goaliePoses, mate: mate ? mate.index : -1, lead: tuning.cameraLookahead, celebrating: scored ? scored.team : won, focus: scored ? scored.scorer : -1 });
    // The gold arrow over his head: at the edge of the picture, pointing the way, when he is out of it.
    const head = view.toScreen(skater.x, skater.y, 33);
    const [hx, hy] = [head.x * GAME_WIDTH, head.y * GAME_HEIGHT];
    const x = Math.max(10, Math.min(GAME_WIDTH - 10, hx));
    // Clear of the scorebug, which is deep enough to hide it on a phone.
    const y = Math.max(this.tv ? (isTouch() && x < GAME_WIDTH * 0.62 ? 68 : 30) : 46, Math.min(GAME_HEIGHT - 14, hy));
    const lost = Math.hypot(x - hx, y - hy) > 6;
    this.arrow
      .setScrollFactor(0)
      .setDepth(DEPTH_HUD - 1)
      .setVisible(mine)
      .setPosition(Math.round(x), Math.round(y + Math.sin(this.sim.tick / 9) * 1.5))
      .setRotation(lost ? Math.atan2(hy - y, hx - x) - Math.PI / 2 : 0);
    const named = mine && m !== null && m.phase !== 'intermission' && m.phase !== 'final';
    const tag = (text: Phaser.GameObjects.BitmapText, plate: Phaser.GameObjects.Rectangle, words: string, who: Skater | null): void => {
      const at = who ? view.toScreen(who.x, who.y + 13) : { x: 0, y: 0 };
      this.placeTag(text.setScrollFactor(0), plate.setScrollFactor(0), words, Math.round(at.x * GAME_WIDTH), Math.round(at.y * GAME_HEIGHT));
      plate.setDepth(DEPTH_HUD - 2);
      text.setDepth(DEPTH_HUD - 1);
    };
    tag(this.nameText, this.namePlate, named && !lost ? nameTag(this.roster, this.sim.controlled) : '', skater);
    tag(this.mateText, this.matePlate, named && mate ? numberTag(this.roster, mate.index) : '', mate);
    this.chargeBar.clear();
    const share = (x: number, y: number): { x: number; y: number } => ({ x: x / GAME_WIDTH, y: y / GAME_HEIGHT });
    this.talk?.step(dt, this.sim, (i) => view.puffOf(i));
    const under = view.toScreen(skater.x, skater.y + 15);
    const near = scored !== undefined;
    this.spots = {
      you: mine && !near ? { ...(lost ? share(x, y) : { x: head.x, y: Math.max(0.1, head.y - 0.02) }), tag: under, name: named ? `${this.roster[this.sim.controlled]?.number ?? ''} ${this.callName(this.sim.controlled)}` : '', lost: lost ? Math.atan2(hy - y, hx - x) - Math.PI / 2 : null } : null,
      mate: named && mate ? { ...view.toScreen(mate.x, mate.y + 15), text: numberTag(this.roster, mate.index) } : null,
    };
  }

  /** Everything written on the screen, whichever rink is under it. */
  private drawWords(dt: number): void {
    const { skater, puck } = this.sim;
    const speed = Math.hypot(skater.vx, skater.vy);
    if (this.hud) {
      const who = this.roster[this.sim.controlled];
      const phase = this.sim.match?.phase;
      const up = who && !isTouch() && phase !== 'intermission' && phase !== 'final';
      this.hud.showPlate(up ? { name: nameTag(this.roster, this.sim.controlled), detail: `${skater.role} ${SIDES.names[0]}`, face: who.face, burst: skater.burst > 0 ? skater.burst / SKILL.burstTime : 1 - skater.burstWait / SKILL.burstWait, charge: skater.hasPuck ? this.sim.chargeLevel() : 0 } : null);
      // The buttons are written up for the first half minute, then get out of the way.
      if (phase === 'play') this.hintTime += dt;
      this.hintPlate.setSize(Math.ceil(this.hint.width) + 8, 12);
      this.hintPlate.setVisible(this.hint.text !== '' && this.hintTime < 30 && phase !== 'intermission' && phase !== 'final');
      this.hint.setVisible(this.hintTime < 30 && phase !== 'intermission' && phase !== 'final');
    }

    const puckSpeed = Math.round(Math.hypot(puck.vx, puck.vy));
    // The speed readout is for tuning the skating; the 5-on-5 controls need the room.
    this.hudSpeed.setText(fontText(matchMode.teams ? '' : `Skater ${Math.round(speed)}  Puck ${puckSpeed}`));
    const st = this.sim.stats;
    if (this.sim.match) {
      this.drawMatch(this.sim.match);
    } else {
      this.hudGoals.setText(fontText(`Shots ${st.shots}  Saves ${st.saves}  Iron ${st.posts + st.crossbars}  Goals ${this.sim.goals}`));
    }
    if (!this.sim.match) this.hudLast.setText(fontText(st.last));

    if (this.drawNote.time > 0) this.drawNote.time -= dt;
    this.opened += dt;
    if (this.splashTimer > 0) {
      this.splashTimer -= dt;
      if (this.splashTimer <= 0) {
        this.goalSplash.setVisible(false);
        this.goalSub.setVisible(false);
      }
    }
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner.setVisible(false);
    }
    this.bannerPlate.setVisible(this.banner.visible).setSize(Math.ceil(this.banner.width) + 24, 33);
    this.bannerPlate.setOrigin(0.5, 0.5);
    if (this.tv) this.tv.update(this.television());
  }

  /** The state of the game as the television graphics want it. */
  private television(): TvState {
    const m = this.sim.match;
    const { skater } = this.sim;
    const [home, away] = this.sim.score;
    const banner = this.bannerTimer > 0 ? this.banner.text : '';
    if (!m) {
      const st = this.sim.stats;
      return { bug: null, plate: null, says: [], mark: '', ...this.spots, note: `Shots ${st.shots}   Saves ${st.saves}   Iron ${st.posts + st.crossbars}   Goals ${this.sim.goals}${st.last ? `   ${st.last}` : ''}`, banner, hint: this.hint.text, card: null, panel: null };
    }
    const stopped = m.phase === 'whistle';
    const scored = stopped && m.reason === 'goal' ? m.goals[m.goals.length - 1] : undefined;
    const called = stopped && m.reason === 'penalty' ? m.penalties[m.penalties.length - 1] : undefined;
    let card: TvCard | null = null;
    if (scored) {
      const [, name = '', detail = ''] = goalCardLines(m, scored, this.asCalled(), [home, away]);
      const by = this.roster[scored.scorer];
      const tally = m.goals.filter((g) => g.scorer === scored.scorer).length;
      card = { kind: 'goal', team: scored.team, head: `${SIDES.names[scored.team]} goal${scored.powerPlay ? ' - power play' : ''}`, name: by ? `${calledLine(by, this.who[scored.scorer])}${tally > 1 ? ` (${tally})` : ''}` : name, detail: by ? `${lifeLine(this.who[scored.scorer])}. ${detail}` : detail, quip: by ? goalQuip(scored, tally, this.seed) : 'It went in off somebody. He is not raising his hand.', index: scored.scorer };
    } else if (called) {
      const [head = '', name = '', detail = ''] = penaltyCardLines(m, called, this.roster);
      const by = this.roster[called.skater];
      card = { kind: 'penalty', team: called.team, head, name: by ? calledLine(by, this.who[called.skater]) : name, detail: `${detail}, two minutes`, quip: foulQuip(called, this.seed), index: called.skater };
    } else if (m.reason === 'start' && this.opened < 4.2 && m.phase !== 'final') {
      card = { kind: 'open', team: 0, head: 'Channel 9 community access', name: `${SIDES.names[0]} v ${SIDES.names[1]}`, detail: this.season ? 'League night. Rink one, the only rink' : 'Tuesday, 10:45 PM. Rink one, the only rink', quip: 'Loser buys.', index: -1 };
    } else if (this.meet >= 0 && this.roster[this.meet] && ((stopped && m.stopped > 0.45) || m.phase === 'faceoff')) {
      const p = this.roster[this.meet] as RosterPlayer;
      const w = this.who[this.meet];
      const team = (this.meet < 10 ? (this.meet < 5 ? 0 : 1) : this.meet - 10) as 0 | 1;
      card = { kind: 'meet', team, head: SIDES.names[team], name: calledLine(p, w), detail: lifeLine(w), quip: w?.line ?? '', index: this.meet };
    }
    const who = this.roster[this.sim.controlled];
    const showing = this.panel.visible;
    const live = !showing && m.phase !== 'intermission' && m.phase !== 'final';
    return {
      bug: this.hud?.last ?? null,
      plate: who && live && !card && !isTouch() ? { number: String(who.number), name: this.callName(this.sim.controlled), detail: lifeLine(this.who[this.sim.controlled]), burst: skater.burst > 0 ? skater.burst / SKILL.burstTime : 1 - skater.burstWait / SKILL.burstWait, charge: skater.hasPuck ? this.sim.chargeLevel() : 0 } : null,
      ...this.spots,
      note: card || showing ? '' : this.hudLast.text || (m.phase === 'faceoff' && m.reason !== 'start' ? notice(this.seed, this.stops) : ''),
      banner: card || showing ? '' : banner,
      hint: this.hint.visible && !card ? this.hint.text : '',
      card,
      panel: showing ? this.panelNow(m) : null,
      says: showing || !this.talk ? [] : this.talk.up.map((b) => ({ ...(this.inPicture(b.who) ?? { x: -1, y: -1 }), text: b.text, who: b.who })).filter((b) => b.x >= 0),
      mark: live && !isTouch() && !this.hint.visible ? 'Channel 9 community access' : '',
    };
  }

  /** The intermission or final panel, as the television graphics want it. */
  private panelNow(m: MatchState): TvPanel {
    const [home, away] = this.sim.score;
    const go = isTouch() ? '' : 'Space: ';
    const say = (words: string): string => (go ? `${go}${words}` : words.charAt(0).toUpperCase() + words.slice(1));
    const how = m.shootout ? ' - shootout' : m.period > 3 ? ' - overtime' : '';
    const [a, b] = m.stats;
    const base = { names: [SIDES.names[0], SIDES.names[1]] as [string, string], score: [home, away] as [number, number], rows: [], scoring: [], quote: '', foot: `Referee: ${m.referee.label}` };
    if (m.phase === 'final' && this.finalPage === 'stars') {
      const shown = starsShown(this.starTime);
      return {
        ...base,
        title: `Three stars${how}`,
        stars: (this.stars ?? []).map((star, i) => ({ title: `${['1st', '2nd', '3rd'][i]} star`, name: this.roster[star.index] ? calledLine(this.roster[star.index] as RosterPlayer, this.who[star.index]) : '', line: `${star.goalie ? 'Goalie - ' : ''}${star.line}`, prize: PRIZES[i] ?? '', index: star.index, team: star.team, up: starUp(i, shown) })),
        prompt: say(shown < 3 ? 'next star' : 'game summary'),
      };
    }
    const over = m.phase === 'final';
    const tab = barTab(m, [home, away], this.falls);
    // The losers pay, whatever the tab says; the winners remember it for them.
    const buying = m.winner === null ? '' : `${SIDES.names[m.winner === 0 ? 1 : 0]} are buying`;
    return {
      ...base,
      foot: over && buying ? buying : `${nightClock(m, MATCH.periodSeconds)}. Referee: ${m.referee.label}`,
      quote: over ? this.lastWord : '',
      title: over ? `Final${how}` : m.period >= 3 ? 'Tied after three' : `End of the ${periodText(m.period)} period`,
      stars: null,
      rows: [['Shots', a.shots, b.shots], ['Saves', a.saves, b.saves], ['Faceoffs', a.faceoffs, b.faceoffs], ['Takeaways', a.takeaways, b.takeaways], ['Penalty minutes', a.pim, b.pim], ['Falls', this.falls[0], this.falls[1]], ['Bar tab, rounds', tab[0], tab[1]]],
      scoring: scoringLines(m, this.roster, 7),
      prompt: say(over ? (this.season ? 'back to the season' : 'play again') : m.period >= 3 ? 'sudden death' : 'next period'),
    };
  }

  /** Put a tag and its plate under a skater, kept on the ice picture; an empty tag hides both. */
  private placeTag(text: Phaser.GameObjects.BitmapText, plate: Phaser.GameObjects.Rectangle, words: string, x: number, y: number): void {
    const show = words !== '';
    text.setVisible(show);
    plate.setVisible(show);
    if (!show) return;
    const letters = fontText(words);
    if (text.text !== letters) text.setText(letters);
    const w = Math.ceil(text.width) + 4;
    const cx = Math.max(w / 2 + 1, Math.min(this.sim.rink.worldWidth - w / 2 - 1, x));
    plate.setSize(w, 9).setPosition(cx, y).setDepth(y + 399);
    text.setPosition(cx, y + 1).setDepth(y + 400);
  }

  private drawSkater(sk: Skater, i: number, alpha: number): void {
    const sprite = this.skaterSprites[i];
    const was = this.prevSkaters[i] ?? sk;
    if (!sprite) return;
    // A skater who was just moved to a faceoff spot must not be interpolated.
    const jumped = Math.hypot(sk.x - was.x, sk.y - was.y) > 40;
    const x = Math.round(jumped ? sk.x : lerp(was.x, sk.x, alpha));
    const y = Math.round(projectY(jumped ? sk.y : lerp(was.y, sk.y, alpha), this.tilt));
    const speed = Math.hypot(sk.vx, sk.vy);
    const pose = choosePose({
      speed,
      pushing: sk.pushing,
      againstTravel: sk.pushing && Math.cos(sk.facing) * sk.vx + Math.sin(sk.facing) * sk.vy < 0,
      charging: sk.hasPuck && sk.charge > 0,
      sinceShot: (this.sim.tick - sk.shotTick) * SIM_DT,
    });
    const look = skaterFrame(directionIndex8(sk.facing), pose, sk.stride / STRIDE_LENGTH);
    // Off the ice (penalty box, shootout) he is not drawn; knocked down, the same art is laid on its side (temporary: no fallen frame yet).
    sprite.setVisible(!sk.out).setAngle(sk.down > 0 ? 90 : 0);
    sprite.setFrame(look.frame).setFlipX(look.flip).setPosition(x, sk.down > 0 ? y - 5 : y).setDepth(y);
  }

  private flash(text: string, seconds: number): void {
    this.banner.setText(fontText(text)).setVisible(true);
    this.bannerTimer = seconds;
  }

  /** The scorebug line, the penalty clocks under it, and the intermission and final panel. Text only, for now. */
  private drawMatch(m: MatchState): void {
    const [home, away] = this.sim.score;
    const so = m.shootout;
    if (so && m.phase === 'shootout') {
      const marks = (r: boolean[]): string => r.map((g) => (g ? 'O' : 'X')).join('') || '-';
      this.hud?.update({ names: SIDES.names, score: [home, away], period: 'S/O', clock: String(so.results[0].length + 1), extra: null, marks: [marks(so.results[0]).slice(-3), marks(so.results[1]).slice(-3)] });
    } else {
      const down = [0, 1].map((t) => m.penalties.filter((p) => p.team === t));
      const upBy = (down[1]?.length ?? 0) - (down[0]?.length ?? 0);
      const left = Math.max(0, ...((upBy > 0 ? down[1] : down[0]) ?? []).map((p) => p.left));
      this.hud?.update({
        names: SIDES.names,
        score: [home, away],
        period: periodText(m.period),
        clock: clockText(m.clock),
        night: nightClock(m, m.period > MATCH.periods ? MATCH.overtimeSeconds : MATCH.periodSeconds),
        extra: upBy !== 0 ? { text: `Power play ${clockText(left)}`, team: upBy > 0 ? 0 : 1 } : m.penalties.length ? { text: 'Even, both short', team: -1 } : null,
        marks: null,
      });
    }
    if (this.drawNote.time > 0 && m.phase === 'play') {
      this.hudLast.setText(fontText(this.drawNote.text));
    } else if (m.penalties.length) {
      this.hudLast.setText(fontText(penaltyClockLine(m, this.rink3d ? this.asCalled() : this.roster)));
    } else if (m.phase === 'faceoff' || m.phase === 'draw') {
      this.hudLast.setText(fontText(m.reason === 'start' || m.reason === 'period' ? `Referee: ${m.referee.label}` : ''));
    } else {
      this.hudLast.setText('');
    }
    const note = this.hudLast.text !== '';
    this.notePlate.setVisible(note);
    if (note) this.notePlate.setSize(Math.ceil(this.hudLast.width) + 10, 13);
    // The card: who scored, or who is going to the box, for as long as play is stopped for it.
    const stopped = m.phase === 'whistle';
    const scored = stopped && m.reason === 'goal' ? m.goals[m.goals.length - 1] : undefined;
    const called = stopped && m.reason === 'penalty' ? m.penalties[m.penalties.length - 1] : undefined;
    const card = scored ? goalCardLines(m, scored, this.roster, [home, away]) : called ? penaltyCardLines(m, called, this.roster) : null;
    const face = this.roster[scored ? scored.scorer : called ? called.skater : -1];
    this.goalCard.setVisible(card !== null);
    this.cardFace.setVisible(card !== null && face !== undefined);
    if (face) this.cardFace.setFrame(face.face);
    for (const line of this.goalLines) line.setVisible(card !== null);
    if (card) {
      this.goalLines.forEach((line, i) => line.setText(fontText(card[i] ?? '')));
    }
    // The splash never outlives the stoppage it belongs to: once play is on again it is gone, whatever its timer says.
    const goalStop = (stopped && m.reason === 'goal') || m.phase === 'shootout';
    if (!goalStop && (this.goalSplash.visible || this.goalSub.visible)) {
      this.splashTimer = 0;
      this.goalSplash.setVisible(false);
      this.goalSub.setVisible(false);
    }
    // Faceoff tag while the teams line up; power play tag while one side is a skater up (never both at once).
    const short = [0, 1].map((t) => m.penalties.filter((p) => p.team === t).length);
    const powerPlay = short[0] !== short[1] && (m.phase === 'play' || m.phase === 'faceoff' || m.phase === 'draw' || m.phase === 'whistle');
    const facing = (m.phase === 'faceoff' || m.phase === 'draw') && this.splashTimer <= 0;
    this.tagFaceoff.setVisible(facing && !powerPlay);
    // The scorebug says so now; the supplied tag stays with the overhead view.
    this.tagPowerPlay.setVisible(powerPlay && !this.rink3d).setPosition(46, 48);
    // Between periods the machine has the rink to itself for a moment before the numbers come up (2.5D view).
    if (m.phase !== 'intermission') this.breakTime = 0;
    else this.breakTime += this.game.loop.delta / 1000;
    const show = m.phase === 'final' || (m.phase === 'intermission' && (!this.rink3d || this.breakTime > BREAK_LOOK));
    const starPage = m.phase === 'final' && this.finalPage === 'stars';
    this.panel.setVisible(show);
    const shown = starsShown(this.starTime);
    this.starFrames.forEach((frame, i) => frame.setVisible(starPage && starUp(i, shown)));
    this.starFaces.forEach((face, i) => face.setVisible(starPage && starUp(i, shown)));
    this.starLines.forEach((line, i) => line.setVisible(starPage && starUp(Math.floor(i / 3), shown)));
    for (const line of this.panelLines) line.setVisible(show);
    if (!show) return;
    if (starPage) {
      // Picked once, when the game ends.
      if (!this.stars) {
        this.stars = threeStars(m, [home, away]);
        // The first man off the ice with something to say: usually one of the losers.
        const sore = this.seed % 3 !== 0;
        const side = sore ? (m.winner === 0 ? 1 : 0) : (m.winner ?? 0);
        const at = side * 5 + (this.seed % 5);
        this.lastWord = this.talk ? `“${this.talk.quote(!sore)}” ${this.callName(at)}, ${SIDES.short[side]}` : '';
      }
      const result = `Final: ${SIDES.names[0]} ${home}  ${SIDES.names[1]} ${away}${so ? ' (shootout)' : m.period > 3 ? ' (overtime)' : ''}`;
      const prompt = shown < 3 ? (isTouch() ? 'Shoot: next star' : 'Space: next star') : isTouch() ? 'Shoot: game summary' : 'Space: game summary';
      this.panelLines.forEach((line, i) => line.setText(fontText(i === 0 ? 'Three stars' : i === 1 ? result : i === 16 ? prompt : '')).setTint(i === 0 ? UI.gold : i === 16 ? UI.ice : UI.white));
      this.stars.forEach((star, i) => {
        const who = this.roster[star.index];
        this.starFaces[i]?.setFrame(who ? who.face : 0);
        const title = `${['1st', '2nd', '3rd'][i]} star  -  ${SIDES.names[star.team]}${star.goalie ? ' goalie' : ''}`;
        [title, who ? fullLine(who) : '', star.line].forEach((text, line) => this.starLines[i * 3 + line]?.setText(fontText(text)));
      });
      return;
    }
    const [a, b] = m.stats;
    const row = (label: string, x: number, y: number): string => `${String(x).padStart(3)}   ${label.padEnd(12)}${String(y).padStart(3)}`;
    const winner = m.winner === null ? '' : `: ${SIDES.names[m.winner]} win${this.season ? '' : 's'}`;
    const goals = scoringLines(m, this.roster, 5);
    const lines = [
      m.phase === 'final' ? `Final${winner}${so ? ' (shootout)' : m.period > 3 ? ' (overtime)' : ''}` : m.period >= 3 ? 'Tied after three: overtime' : `End of the ${periodText(m.period)} period`,
      `${SIDES.names[0].padEnd(19)}${SIDES.names[1]}`,
      row('Goals', home, away),
      row('Shots', a.shots, b.shots),
      row('Saves', a.saves, b.saves),
      row('Faceoffs', a.faceoffs, b.faceoffs),
      row('Takeaways', a.takeaways, b.takeaways),
      row('Penalty min', a.pim, b.pim),
      row('PP goals', a.powerPlayGoals, b.powerPlayGoals),
      'Scoring',
      ...goals,
    ];
    while (lines.length < 15) lines.push('');
    lines.push(`Referee: ${m.referee.label}`);
    lines.push(m.phase === 'final' ? (this.season ? (isTouch() ? 'Shoot: back to the season' : 'Space: back to the season') : isTouch() ? 'Shoot: play again' : 'Space: play again   Esc: menu') : m.period >= 3 ? (isTouch() ? 'Shoot: sudden death' : 'Space: sudden death, next goal wins') : isTouch() ? 'Shoot: next period' : 'Space: next period');
    this.panelLines.forEach((line, i) => line.setText(fontText(lines[i] ?? '')).setTint(i === 0 || i === 9 ? UI.gold : i === 16 ? UI.ice : i >= 10 && i < 15 ? UI.ice : UI.white));
  }

  /** Esc: out of a Pick-Up game to the menu; out of a season game back to the season (an unfinished game is not recorded). */
  /** Stop the game under a sheet: carry on, start again or leave. `help` opens it on the controls. */
  private pause(help = false): void {
    if (this.paused || this.waiting) return;
    releaseTouch();
    this.still = '';
    sound.leaveRink();
    this.input.keyboard?.resetKeys();
    this.input.keyboard?.disableGlobalCapture();
    const resume = (): void => {
      this.paused?.close();
      this.paused = null;
      this.input.keyboard?.enableGlobalCapture();
      this.input.keyboard?.resetKeys();
      // Whatever closed the sheet is not also a shot.
      this.padGo.pressed(true);
      this.accumulator = 0;
    };
    this.paused = new Pause({ resume, again: this.season ? null : () => this.scene.restart(), leave: () => this.exitToMenu(), season: this.season !== null, first: help });
  }

  private exitToMenu(): void {
    const season = this.season !== null;
    seasonPlay.gameId = null;
    this.scene.start(season ? SCENES.season : SCENES.title);
  }

  /** The final horn of a season game: write the result down straight away, so closing the page cannot lose it. */
  private recordSeasonResult(): void {
    const s = this.season;
    const m = this.sim.match;
    if (!s || !m || s.recorded || m.phase !== 'final') return;
    s.recorded = true;
    // Read the save again: it is the truth, and recording a game that already has a result changes nothing.
    const latest = loadSeason().state ?? s.state;
    const outcome = recordResult(latest, s.game.id, resultFromMatch(s.sides.userSide, [this.sim.score[0], this.sim.score[1]], m));
    if (outcome.problems.length === 0) saveSeason(outcome.state);
    else this.flash('The result could not be saved', 2);
  }
}
