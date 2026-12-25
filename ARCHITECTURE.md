# Architecture and data model

Beer League Hockey - Tiny Mana Studios. Part of the project knowledge base (see `CLAUDE.md`).

**How to read status in these documents**

- **Approved**: decided by the creative director. Build to it.
- **Proposed**: the developer's recommendation. Not approved; do not build on it without sign-off.
- **Open**: unresolved; needs a prototype or a decision.

Current authorization: **Milestone 0 and the skating prototype only.**

The five-module architecture is **approved**. Data shapes for systems beyond the skating prototype are **proposed** sketches and are not implemented.

## What exists in code today

| Path | Contents |
| --- | --- |
| `src/core` | Seeded RNG with named streams, math helpers |
| `src/match/sim` | On-ice simulation: skaters, puck, rink collision, shooting, goalies, the computer team (`teamAi.ts`) and the full game around it (`match.ts`: clock, faceoffs, rules, contact, penalties, shootout), tuning data. Pure TypeScript, fixed 60 Hz step |
| `src/match/view` | Phaser-side helpers for the match: temporary code-drawn textures, camera maths |
| `src/app` | Phaser boot, title screen and menu, skating scene, pixel font, gamepad helper, developer tuning panel, integer-scaled stage |
| `src/dynasty`, `src/lifestyle` | Placeholders with module rules. Not started |
| `tests` | Vitest suites, including a module-boundary test |
| `site` | Marketing website; `npm run build:site` assembles it with the game under `/play/` |

## Architecture

The game is three independent TypeScript packages in one Vite project: a match engine that knows nothing about leagues, a dynasty simulation that knows nothing about Phaser, and a thin app shell that connects them through one contract.

```
+--------------------------------------------------------------------+
| app: Phaser scenes, menus, save/load; passes setups and results    |
+--------------------------------------------------------------------+
        |                                              |
+------------------+   MatchSetup (rosters, rules, seed)  +----------------------+
| match engines    | <----------------------------------- | dynasty simulation   |
|  ArcadeMatch     |                                      |  league, rosters,    |
|  QuickSim        | -----------------------------------> |  money, history      |
+------------------+   MatchResult (score, events, stats) +----------------------+
                                                                  ^ commands
                                                          +----------------------+
                                                          | lifestyle            |
                                                          +----------------------+
+--------------------------------------------------------------------+
| core: shared types, stable IDs, seeded RNG, league rules           |
+--------------------------------------------------------------------+
```

The dynasty sends a setup to whichever engine runs the game and gets back a result in the same shape, so playing and simulating are interchangeable.

### Packages

| Package | Owns | Depends on |
| --- | --- | --- |
| `core` | Shared types, IDs, seeded RNG, the `MatchSetup` and `MatchResult` contract, league rules | Nothing |
| `match` | Arcade hockey: fixed-timestep simulation of skaters, puck, goalies, AI, rules and stat tracking. Rendering, input and audio are a Phaser layer on top | `core`, Phaser (view layer only) |
| `dynasty` | League state, schedule, standings, playoffs, rosters, availability, finances, aging, recruitment, history, and the quick-sim engine | `core` only. No Phaser, no DOM |
| `lifestyle` | Locations, dialogue runner, story event templates and their effects | `core`, and `dynasty` through commands |
| `app` | Phaser scenes, menus, save and load, and the orchestration between the others | Everything |

### Rules that keep the two halves independent

- **One-way contract.** The dynasty builds a `MatchSetup`; an engine returns a `MatchResult`. Neither engine can read or write league state.
- **Two engines, one interface.** `ArcadeMatch` (played) and `QuickSim` (simulated) both implement `MatchEngine`. The dynasty cannot tell which produced a result except by the `source` field.
- **Match logic is separate from Phaser.** The hockey simulation runs at a fixed 60 Hz step in plain TypeScript; Phaser only draws state and reads input. That lets tests run thousands of headless AI-versus-AI games to calibrate the quick sim.
- **Commands in, events out.** All dynasty changes go through named commands such as `applyResult`, `signPlayer`, `collectFee` and `advanceDay`. Each either fully applies or throws and changes nothing.
- **Seeded everything.** One master seed per save. Each subsystem draws from its own named RNG stream, so adding a random roll in recruiting never changes injury outcomes. No `Math.random` and no wall-clock time inside `match` logic or `dynasty`.
- **Abandoned games are safe.** A played game writes nothing until the final horn. Quitting mid-game leaves the fixture as scheduled.

### Tooling

- TypeScript in strict mode, Vite for dev and build, Phaser 3 for rendering, input and audio. I will confirm the current stable Phaser release when scaffolding.
- Vitest for unit and simulation tests; an automated boundary test enforces the package rules above.
- GitHub Actions runs type-check, tests and a build on every push.
- Content (names, occupations, dialogue, event templates, team identities) lives in JSON data files, not code.

### Requirements added by the director's response

The five-module architecture is approved. These rules now apply to all future work.

- **Money is integer cents.** No floating-point currency anywhere.
- **Results are idempotent.** Applying the same `MatchResult` twice changes nothing the second time.
- **History is snapshotted.** A game record keeps the team identity and player ratings as they were that night, so old box scores survive renames and aging.
- **Tuning is data.** Gameplay values live in config objects with a live developer panel, never as constants buried in logic.
- **No duplicate accounting.** Each stat is stored once at game level; season and career totals are derived.
- **No silent corruption.** Saves validate on load and after every season; a failed check stops and reports instead of continuing.
- **Headless always works.** Match logic and the dynasty run without rendering for tests and balancing.
- **Minimal dependencies.** Runtime dependency list today: Phaser only.

### How the new systems fit

- **Competition context.** `MatchSetup` carries a small `competition` field naming the competition, its kind (exhibition, league season, league playoff, tournament) and stage. Engines ignore its meaning; the dynasty uses it to route stats and standings. Tournaments reuse the same contract.
- **Competitions as plug-ins.** League seasons and tournament editions both implement one `Competition` interface (entrants, fixtures, apply result, standings or bracket, finished). Formats such as round robin and single elimination are reusable runners.
- **Identity, authority and control are separate.** A person, a franchise, who manages that franchise, and what the user controls on the ice are four different records, so career transitions are role changes, not mode switches.
- **Characters.** Appearance is a small serializable config; one renderer in the app layer composes layered sprites at three sizes (portrait, avatar, on-ice). The dynasty stores only the config.
- **Dialogue.** A template-and-rules engine in `lifestyle`, fed by game state from `dynasty`. No network calls.
- **Prestige.** Append-only award events in `dynasty`, each with a unique key so it cannot be granted twice; rank and rankings are derived.
- **Multiplayer readiness.** Every dynasty change is a serializable command stamped with who issued it, the simulation is deterministic, and storage sits behind an interface. That is enough to add shared leagues later without adding any networking now.

## Dynasty module: what exists (v0.3.0)

`src/dynasty` is pure TypeScript and imports only `src/core`. A test enforces that it never touches Phaser, `app`, the match internals or the clock.

| File | Holds |
| --- | --- |
| `attributes.ts` | Attribute keys and labels for skaters and goalies; `PlayerAttributes` with four separate layers (current, potential, temporary modifiers, log of permanent changes); `effectiveRating`, `applyPermanentChange` (applied once, by id) |
| `influences.ts` | The Hockey Influences registry API: lookup, which influences suit a position, display name by name set (`real` or `fictional`), registry checks |
| `data/curatedInfluences.ts` | Generated by `scripts/data/build_influences.py` from `data/influences/curated.tsv` and the reference CSV. Never edited by hand |
| `backgrounds.ts` | Hockey backgrounds: starting level, spread, experience, youngest believable age |
| `dna.ts` | `generateDNA` (seeded, named streams: level, talent, current, potential), `influenceBias` (zero-sum blend of up to three influences), `attributeBounds` (the range any seed can roll), `serializeDNA` and `parseDNA` (versioned; refuses what it does not understand), `DNA_CONFIG` (all balancing values) |

How a player is rolled: background gives a starting level; each attribute is that level, plus the blended influence weight times a scale, plus an experience shift for the mental attributes, plus bounded noise. Potential is built the same way around a separately rolled talent, with a larger influence scale, and is never less than a few points above the start. Influence weights are centred on zero, so choosing a hero changes the shape of a player and never the size.

Saves do not exist yet. DNA is the first record designed to go into one: it carries a version, neutral influence ids and the seed.

## Data model

Every person, team and game has a permanent ID that is never reused, and history is stored as append-only records that reference those IDs. That is what keeps a 30-season save consistent.

### Core entities

| Entity | Key fields | Notes |
| --- | --- | --- |
| Player | id, name, birth year, position, handedness, attributes, potential, archetype, occupation id, personality traits, availability profile, fee reliability, loyalty, ambition, status | Status is active, free agent, retired or moved away. Retired players stay in the database forever |
| Team | id, name, colors, crest, division id, roster (player ids plus jersey numbers), lines, budget ledger, chemistry map, rival ids | The roster is a list of contracts-by-handshake: player id, joined season, fee share, amount paid |
| Division | id, tier, name, rules id, team ids | Tier 1 is Gold |
| Season | id, year, term, schedule, standings, playoff bracket, awards, promotions and relegations, status | Closed seasons are immutable |
| Game | id, season id, date, home and away team ids, status, result id | Status is scheduled, played, simulated or forfeited |
| Game result | game id, score by period, box score per player, goal and penalty events, three stars, source, RNG seed | The single contract between the match engines and the dynasty |
| Career stat line | player id, season id, team id, division tier, GP, G, A, PIM, shots, plus goalie stats | One row per player per team per season; totals are derived, never stored twice |
| Transaction | id, date, type, player id, from team, to team, detail | Joins, departures, retirements, promotions, suspensions |
| Ledger entry | id, team id, date, type, amount, player id | Fees, sponsor income, bar tabs, fines |
| Story event | id, date, template id, participants, choices made, effects applied | Makes lifestyle outcomes replayable and auditable |
| Record and honor | type, holder id, value, season id | Records, trophies, retired numbers, Hall of Fame inductions |

### People, franchises, roles and competitions

The Nov 25 direction splits "Team" and "Player" above into finer records. These shapes are proposals and none is implemented in the prototype.

```ts
interface Person {
  id: PersonId;                       // permanent, never reused
  name: { first: string; last: string; nickname?: string };
  nationalityId: string;              // selects name and hometown pools only
  hometown: string; birthYear: number;
  appearance: AppearanceConfig;       // base look; aged look is derived
  agingSeed: number;                  // when hair grays or thins, weight drift
  hockeyBackground: HockeyBackground; // beginner ... former pro
  archetype: string; personality: string[]; speakingStyle: string;
  language: { native: string; englishFluency: 1 | 2 | 3 | 4 };
  occupationId: string;
  attributes: Attributes; potential: number;
  wallet: Cents;                      // personal money, separate from any team
  status: 'active' | 'free-agent' | 'retired' | 'moved-away';
}

interface Franchise {
  id: FranchiseId; name: string; abbreviation: string;
  colors: { primary: string; secondary: string; accent: string };
  crestId: string; uniforms: { home: UniformId; away: UniformId };
  foundedYear: number; backstory: string;
  culture: CultureId;                 // weights for the AI manager
  kind: 'league' | 'custom' | 'tournament-only';
  divisionId?: DivisionId;            // changes with promotion; identity does not
  ledger: LedgerEntry[];              // team money, integer cents
}

interface RosterSpot {                // membership, not ownership
  personId: PersonId; teamEntryId: string;
  kind: 'regular' | 'guest' | 'emergency-sub';
  from: GameDate; to?: GameDate;
}

interface ManagementRole {            // authority over a franchise
  personId: PersonId; franchiseId: FranchiseId;
  role: 'owner' | 'manager' | 'captain';
  from: GameDate; to?: GameDate;
}

interface UserSeat {                  // what a human controls
  userId: UserId; personId?: PersonId;
  onIceControl: 'whole-team' | 'captain-lock' | 'none';
}

interface CompetitionContext {
  competitionId: CompetitionId;
  kind: 'exhibition' | 'league-season' | 'league-playoff' | 'tournament';
  stage?: string;                     // 'group A', 'semifinal', ...
}

interface PrestigeAward {             // append-only, auditable
  awardKey: string;                   // unique: franchise + competition + type
  franchiseId: FranchiseId; competitionId: CompetitionId;
  seasonId?: SeasonId; type: string; xp: number; date: GameDate;
}
```

- **Tournaments** are a `Tournament` (permanent identity, reputation, host, eligibility) with yearly `TournamentEdition` records (entrants, fee, prize pool, format, rules, results, awards, MVP).
- **Stat buckets:** every stat line is tagged regular season, league playoff or tournament through the game's competition. Combined career totals are computed, never stored.
- **Reputation** for franchises and people is a derived, moving value; prestige rank is derived from the sum of awards against configurable thresholds.
- **Nationality, name pools, occupations, cultures, speaking styles and dialogue templates** are data files with their own version numbers.

### The game result contract

Both the arcade engine and the simulator take the same input and return the same output.

```ts
interface MatchSetup {
  gameId: GameId;
  seed: number;
  rules: LeagueRules;          // period length, skaters, penalties, offsides
  home: MatchTeam;             // dressed players, lines, attributes snapshot
  away: MatchTeam;
}

interface MatchResult {
  gameId: GameId;
  source: 'played' | 'simulated';
  score: { home: number; away: number; byPeriod: [number, number][] };
  wentToOvertime: boolean;
  events: MatchEvent[];        // goals, assists, penalties, injuries, fights
  playerStats: Record<PlayerId, PlayerGameStats>;
  threeStars: PlayerId[];
}
```

The dynasty validates every result before applying it: goals must sum to the score, every player ID must be on a dressed roster, and a game can be applied once only.

### League rules as data

```ts
interface LeagueRules {
  periods: number; periodMinutes: number;
  skatersPerSide: 3 | 4 | 5;
  checking: 'off' | 'penalized' | 'on';
  offsides: boolean; icing: boolean;
  gamesPerSeason: number; playoffTeams: number;
  promoteCount: number; relegateCount: number;
  seasonFee: number; rosterMin: number; rosterMax: number;
}
```

### Saves

- One save is one JSON document with a `schemaVersion`, the master seed, the RNG state, and every table above.
- Each schema change ships a migration function from version N to N+1. Loading runs migrations in order; old saves are never rewritten in place until the migrated copy validates.
- Stored in IndexedDB with three rotating autosave slots, plus manual export and import as a file.
- Integrity checks run on load and after each season: no orphan IDs, no player on two teams, ledger totals match budgets, career totals match game logs.

## Risks and engineering practice

The biggest risk is arcade feel, which no document can settle, so it is tackled first and judged by you on a playable build.

| Risk | Mitigation |
| --- | --- |
| The skating and one-timers do not feel right | Prototype in week one; expose every tuning value in a live debug panel; you sign off before Milestone 2 closes |
| Played and simulated games produce different stat profiles | Calibrate the quick sim against thousands of headless arcade games; a test fails if scoring rates diverge beyond a set margin |
| Long saves drift or corrupt | Append-only history, atomic commands, integrity checks each season, 50-season soak tests in CI |
| Leagues go bankrupt or ratings inflate over decades | Soak tests track fee solvency, rating distributions and roster sizes per season against target bands |
| Scope creep from the lifestyle layer | Lifestyle only acts through dynasty commands and is content-driven; nothing in Milestones 1 to 6 depends on it |
| Art consistency between key art and sprites | Lock the palette from the attached pieces; build a sprite style test early in Milestone 1 for your approval |

### Working agreements

- **Git:** small commits on feature branches, a tagged checkpoint at each milestone, `main` always playable.
- **Changelog:** `CHANGELOG.md` updated with every merge, grouped by milestone.
- **Tests:** unit tests for rules and simulation logic, determinism tests (same seed, same result), contract tests for `MatchResult`, and multi-season soak tests.
- **Saves:** schema version bumped with every shape change, with a migration and a test fixture from the previous version.
- **Approval:** I bring you a short proposal before locking any major mechanic; design changes are recorded in this document.

## The created-player store (v0.4.0)

- **Created players** (`src/dynasty/createdPlayer.ts`, pure): a draft (choices only) and confirmed players (DNA rolled once). Versioned; a damaged confirmed player makes the read fail rather than vanish. `src/app/createdPlayerStore.ts` keeps it in local storage and sets a damaged save aside.
- **Wider influence registry:** `src/dynasty/data/influencesExtended.ts` is one packed string, parsed on first use.

## 2.5D view (v0.25.0, realistic since v0.26.0)

`src/match/view3d/` is a second view of the same simulation, beside `src/match/view/`. `SkatingScene` steps the sim, then hands `Rink3D` the state to draw (`frame`) and the events that happened (`events`); `toScreen` gives back where a spot on the ice is in the picture, for tags and the arrow. It obeys the same boundaries: it may import `core` and `match/sim`, never `app` or `dynasty`. three.js is used only here.

- **Figures** are sculpted offline (`scripts/art/sculpt/`) and written as small binaries, carried as base64 in JSON because some hosts will not serve unknown file types: 28 bytes a point (place, material, normal, garment coordinates, tint and shade, four bones) after a JSON header that holds the stance they were sculpted in and the size of a unit. `model.ts` reads them; `figure.ts` places 17 bones straight from the pose and has one shader look the material up by number, so a whole man is a few draw calls. Stripes, crest, name and number are printed from the garment coordinates, so they sit on the folds.
- **Ice** is painted once, scratched as the period goes on, and reflects by drawing the scene again from under the sheet at a lower size.
- **The picture** is drawn in high range with four samples, then exposed, bloomed, graded and grained in `post.ts`.
- **Words** are a page layer (`#tv`, `src/app/broadcast.ts`) fed one plain `TvState` a frame. Phaser's camera is hidden in this view but its scene still runs the game, input and sound.
- **How much a machine gets** is `detail`: `full`, `phone` (the same things at phone sizes) or `plain` (plain figures, no reflection, cast shadows or bloom). `Sharpness` (`src/app/rinkCanvas.ts`) softens the picture after a slow spell, then rebuilds the view as `plain` and remembers it. The Picture option overrides that.
- **Two copies of every man.** The fine one is drawn from about 190 pixels tall, the plain one below that; the plain one always throws the shadow and is what the ice reflects. Heads, beards, hair and helmets are groups in the same file, so each man is a body and a head.
- **Upright phones.** The canvas covers the screen; the camera is framed for the part above the thumbs (`share`) and an off-centre view carries the same picture on down. `toScreen` answers in shares of the part above.

## Off-ice screens (v0.28.0)

Each is a Phaser scene that owns a `Screen` (`src/app/ui/kit.ts`): plain page elements over the hidden game canvas. A scene keeps its state, and `draw` rebuilds the page from it, keeping scroll and highlight by `data-id`. What the screens say comes from pure modules (`seasonView.ts`, `gameRules.ts`, `src/dynasty`), which is what the tests cover. `nav.ts` is the pure part of moving about with keys or a pad. `ui.css` is written for an upright phone, with wider layouts as additions. The pause sheet (`ui/pause.ts`) is the same `Screen` over a stopped game.

## Skating (v0.27.0)

`src/match/sim/skating.ts` is one pure function, `skate(skater, want, legs, dt)`. The state is a velocity, the way he faces, and how hard he is turning. A direction held bends the velocity round at a rate limited by grip over speed and eased in and out, so any change of direction, from keys, a stick or the computer, is a curve. The exception is the hockey stop: pushed straight back at speed, the velocity keeps its line and is braked while the body goes across it. `SkatingSim.stepSkater` works out his legs (top speed, push, grip) from the tuning, his ratings, the level and what he is doing, and calls it. The computer (`teamAi.ts`) gives a direction, an effort and sometimes a way to face; it adds up where he wants to be, the play's own speed, and room round other people. `scripts/measure_play.ts` measures movement as well as scoring.

### Who they are and what they say (Decision 118)

`src/dynasty/regulars.ts` turns a name into a person: a hash of the name seeds the draw, so nothing is stored and a season's players are the same men every week. The view gets plain data (`Player3D.build`, `form`, `taped`), since `src/match` never imports `dynasty`. `src/app/talk.ts` is pure: it reads the sim's events and state, keeps at most two lines alive, and is told by a callback who is in the picture (`Rink3D.headOf`). `Broadcast` places the balloons. A test plays the same game with it on and off and gets the same game.

### The puck (Decision 117)

`src/match/sim/puck.ts` holds how the puck moves by itself, as small pure functions: `fly` (height, falling, the skip when it lands), `offBoards`, `offLegs` (a swept test in the man's own frame, so nothing fast slips through), `inNetting`, and `gather` (what is left of the way to the blade). `SkatingSim` keeps the states (`free`, `carried`, `inNet`, `held`) and two things about them: `offBlade`, how far a carried puck still is from the blade, and `caughtBy`, which goalie has it. The view reads these in `Rink3D.placePuck`. The drawn blade reaches further than the simulation's, so the drawn puck sits on the drawn blade and, once sent, closes the gap over distance rather than time: its line stays straight. `scripts/measure_puck.ts` counts everything it does that a real puck could not.
