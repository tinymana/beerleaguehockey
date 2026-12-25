# Changelog

Newest first. Player-facing notes for the website live in `site/devnotes.json`.

## 0.30.0 - 2026-12-25 - Tuesday, 10:45 PM

360 tests (three need private files and are skipped without them). Creative director: "movement is better still doesnt scream beer league hockey to me tho" (Decision 118). The hockey underneath is untouched: no rule, speed or computer decision changed. This is who is playing it, where, and what they have to say.

### What was wrong
"HOME" played "AWAY" in two perfect uniforms under a television network's graphics, and a goal by Oleg Rodovich was a goal by nobody in particular. `GAME_DESIGN.md` has asked for adults with jobs, chirpers and a public-access broadcast voice since November, and none of it was on the ice.

### Who they are (`src/dynasty/regulars.ts`)
- Everyone has a nickname (on his back, his tag and the cards), a job, an age, a build, a way of skating and a line about him: #79 "Two Beers" Rodovich, mortician, 50. One speed. Both directions. Worked out from his name, so he is always the same man, in Pick-Up and in a season. Thirteen kinds of skater and three of goalie, using the approved archetypes' names where one fits. No rating changes.
- A created player keeps his own name on his back. His height and weight are what he looks like, and his archetype is his kind.
- **Pick-Up's sides have names:** a different pair each game from the creative director's own list in `GAME_DESIGN.md`. Working names, not final. "The Flaming Zambonis" is left out: half of it is a trademark.

### What they say (`src/app/talk.ts`)
- Speech balloons over their heads: goals, saves, falls, posts, blocks, hits, calls, offside, two centres over a faceoff, men who want the puck, and men who cannot breathe. 178 lines. None is used twice until all of its kind have been.
- One at a time while play is on, about a third of the time, only from people in the picture, never over the scorebug. Options has Chirping: On, Off.

### What it looks like
- **Garage-sale gear:** helmets, gloves, pants and socks in every colour people own, odd socks, faded shirts, and a number made of hockey tape on the man who was called at nine. Bigger differences in build. The sweater is still always the team's.
- **They get tired.** Shorter strides and heads down as they tire, sweat spreading on their shirts through the night, and at a whistle they fold over their sticks. Goalies stand up and wait when it is all at the other end. The picture only: tired men are exactly as fast as before.
- **Beer:** tallboys on top of each net, cans along the ledge, a cooler, and two men a side who never leave the bench. NO BEER ON THE BENCH. WE MEAN IT THIS TIME. One is cracked open after a goal, and three after the final horn.
- New made-up advertisers and signs: Puck Falls Urgent Care (See You Tuesday), Gary's Knee Braces.

### Channel 9 community access
- The network graphics are gone. Two-row scoreboard with the time of night on it (10:45 PM at the opening faceoff, past midnight in overtime), and a title card: Loser buys.
- Goal and penalty cards say what he does for a living and add a remark. On quiet stoppages the camera picks somebody and tells you about him. A bulletin board fills the rest.
- The three stars win a pitcher, wings (mild) and a ride home. The final panel adds falls, a bar tab (a round for each goal let in, one for each trip to the box, one for every four falls), who is buying, and a quote.

### Known issues
- All of the writing, the working names, the signs and the graphics are temporary, for the creative director's approval.
- Season teams still have their placeholder colour names.
- Classic has the names, but not the balloons, the gear or the new graphics.
- Two goalies often both wear 1.
- Not tried on a real phone, gamepad or graphics card. The new sounds have not been listened to.

## 0.29.0 - 2026-12-24 - The puck

349 tests. Creative director: "The puck is behaving weird"; "More specifically it caroms hard off walls" (Decision 117).

### What was wrong
Measured over 20 silver games, computer against computer (`scripts/measure_puck.ts`, new). A game is about 8 minutes of play.
- **Off the boards** it kept 65% of its speed however hard it hit, and lost nothing along the wall. A hard shot wide of the net came back 516 px, past centre ice. The outside of the net threw it back just as hard.
- **It jumped.** 153 times a game it moved more than 6 px further in one step than anything could have moved it: off a man's skates onto his blade, onto the stick for a shot.
- **It went through people:** 26 times a game, most of them hard shots and passes.
- **It hung in the air.** Gravity was half of what a rink has, so a missed shot floated for a second and a half and then landed dead.
- **It stopped dead** at every whistle and in the net on every goal, and dropped straight to the ice off a goalie's pads.
- **It could be carried** through the netting, and over the goal line without a goal.
- **In the picture** it trailed behind the blade, slid back under a man's skates while he wound up, lay on the ice when a goalie had caught it, and could not be seen at all when the man carrying it skated away from the camera.

### What it does now
- **Boards** give. A soft puck comes back with about 40% of its speed into them, a hard one with about 20%, and it loses some along the wall. The same hard shot wide now dies about 170 px off the end boards. It still rims round a corner. The outside of the net is dead.
- **On a stick** it is drawn in to the blade over about a fifth of a second, and passes and shots leave from where it is.
- **Off people:** a puck too hard to take, or in the air, comes off whoever is in the way, square or glancing. "Blocked" shows for a hard one. The computer shoots less often into legs.
- **In the air** it falls at close to real speed and skips when it lands. Shots climb exactly as high as before.
- **Around the net:** a goal goes on into the back of the net and drops. The netting, the posts and the goalie stop a puck on a stick, and one carried over the line past the goalie counts.
- **After a whistle** it runs out along the ice, then somebody flips it to the referee, who drops it from his hand at the faceoff.
- **In the picture** it sits against the forehand of the blade, stays on the ice during a wind-up, leaves on a straight line, and is in the goalie's glove or under him when he has it. Behind a player it shows through him as a dark disc with a pale edge.

### Measured, 100 games a level, computer against computer
| | Goals a game, was | now | Penalties a game, was | now |
| --- | --- | --- | --- | --- |
| Bronze | 5.3 | 4.7 | 6.3 | 1.2 |
| Silver | 9.0 | 8.9 | 7.1 | 2.1 |
| Gold | 9.8 | 9.0 | 5.5 | 5.9 |

- Jumps over 6 px: 153 a game, now under 1. Hard pucks through people: 22, now 1.
- **Six of silver's seven penalties a game were false trips.** When a man gathered the puck off his skates it leapt to his blade, out of a checker's reach, and the referee called the reach a trip. A stick check on a man who has only just got the puck is now nothing at all.
- Silver's computer shoots a little less and a little wilder (`shootChance` 0.13 to 0.115, `wild` 1.55 to 1.7) to keep goals at the agreed 8 to 9. No goalie value changed. All of it is starting values.

### Known issues
- Not played by hand on a real phone, gamepad or graphics card.
- A blade is still drawn through the boards when a man faces them close up. The puck stays on the ice side.
- A puck that starts in among somebody's skates, as in a scrum, still slides out through him.

## 0.28.0 - 2026-12-24 - In your hand

333 tests. Creative director: "we need this mobile first" (Decision 114); "place is a public skate place usually 2 sections of bleachers and max 10 people unless playoffs" (Decision 115); "models are meh" (Decision 116). The game underneath is untouched: no file in `src/match/sim` changed, so rules, speeds and rates are those of v0.27.0.

### Mobile first
On a phone the ice was the only screen that worked: every menu was a shrunken desktop picture with 9 px targets, and phones got a poorer rink.
- **Every off-ice screen is rebuilt for a thumb:** title, Options, credits, Season, the draft and Create a Player. One layout each for a phone upright, a phone sideways, a tablet and a computer. Nothing to press is under 44 px, no text under 14 px, the main button is always at the bottom. Arrow keys, a gamepad and a mouse work on all of them. Questions come up on a sheet, and nothing is thrown away on one tap.
- **Create a Player** is seven steps with Next in one place, the phone's own keyboard for names, and a page for each saved player. A gamepad gets letters to pick from.
- **Season:** the next game with Play and Simulate, then the table, leaders, results and your own player. The draft opens a sheet for each prospect.
- **On the ice:** upright, the picture fills the whole screen and the ice runs on down behind your thumbs. The stick comes up wherever the thumb lands and follows it. Buttons are bigger and answer outside their edges. Cards and panels are tapped to get past. Scorebug, cards and panels are bigger on a phone. Options can put the stick on the right.
- **Pause.** The corner button, Esc and Start used to end the game at once. They now open a sheet: carry on, controls, sound, start again, leave. A call, another tab or turning the phone pauses too, and the screen stays awake during a game. The first game on a machine starts with the controls.
- **Phones get the real picture:** the good figures, shadows, reflections and glow. It softens, then falls back to the plain rink, if the phone cannot keep up. Options has Picture: Auto, Best or Fast.
- **Lighter to load:** the overhead rink's art (hundreds of files) is only fetched for Classic; the title art has a 0.37 MB copy for phones (was 2.4 MB). It can be added to a phone's home screen.

### The building (2.5D rink)
- A town's public skating rink: painted block walls close in, rubber floor, a lit lobby window with the skate counter and snack bar, public skate and rental signs, old banners, benches, bags, skating aids for children, a drinks machine, and the scoreboard on the end wall. The ice machine's garage is behind the side wall.
- Two sets of bleachers. Pick-Up draws 1 to 6 people, a season game 4 to 10. Playoff games fill the place and line the glass: 90, 115, then 150. The noise of the crowd goes with its size.

### The players
- Six different heads, real beards, long hair out of the back of the helmet, bellies, different heights.
- Sweaters are finer cloth, longer, with creases, knit and a number on each arm. Four-roll gloves with tan palms, scuffed helmets, snow on the skates. Goalies have pads with knee rolls, stitching, straps and scuffs, and a catching glove with a dark pocket.
- Each is drawn finely up close and more simply from the stands: about 610,000 triangles a frame, down from about 1,030,000 with the new figures always drawn finely.

### Known issues
- Not tried on a real phone, gamepad or graphics card: checked in phone-sized browser windows with simulated touches.
- Season, Options and Create no longer use the supplied batch 16.11 interface kit or the pixel font: they are made in code and wait for approval (Decision 114). The kit is still in the project.
- Classic keeps its old stands and crowd.
- The people in the bleachers are simple figures close up, and hands show through a glove now and then.

## 0.27.0 - 2026-12-24 - Flowing skating

327 tests. Creative director: "movement is still really bad ice movement should be less rigid sraight line and more smooth and flowing" (Decision 112); "slide stops are a huge thing in hockey and needs to be considered" (Decision 113).

### What was wrong
Measured over 12 games: skaters spent **48% of their time exactly on one of eight ruler lines** (chance alone is 9%), jerked to a halt 16 times a minute each, and turned by sliding from one line to the next while the body snapped round. Everyone froze at a whistle and then appeared at the faceoff.

### Changed
- **Skating is a curve.** A skater leans in, the turn builds, he carves round keeping his speed, and comes out of it gradually; the faster he goes the wider the turn. Let go in a turn and it runs out. (`src/match/sim/skating.ts`; `edgeGrip` is new in the tuning panel.)
- **Hockey stops.** Pull straight back at speed and he snaps his hips across, both skates slide sideways throwing snow, and he pushes off hard the other way: from full speed about eight feet of slide in a third of a second, and moving well the other way in half a second. Let go in the middle and he slides on. Back at an angle, or slowly, he curls round instead. Better agility stops shorter; a hard stop at speed can still put a poor skater on the ice. The computer stops and goes too (about four times a minute each in silver, more in gold, fewer in bronze), a carrier in silver and gold sometimes pulls up and lets a checker slide by, and most of the ice stops in a spray at the whistle. The stop leaves the ice scraped, and has its own sound.
- **It answers about as quickly as before:** 80% of top speed in 0.37 s (was 0.35), a 45 degree cut in 0.27 s (0.28), a right-angle turn in 0.33 s (0.30), going back the other way in 0.52 s (0.53). The last of his top speed takes longer to find (95% in 0.58 s, was 0.40). He comes out of a right-angle turn at 146 px/s, was 129.
- **Gamepad and touch sticks skate any direction**, not eight, and a light push is an easy pace. Keys are still eight directions, joined by curves.
- **The computer skates the same way.** Players ease into their places and keep pace with the play, carriers weave and swerve round people, chasers take an angle, nobody skates into a net, and defenders back up facing the play.
- **After a whistle everyone skates to his place** for the faceoff, and the camera strolls over with them.
- **Bodies (2.5D rink):** longer strides that ease off at speed, gliding, crossovers in turns, deeper lean, skating backwards, and every pose grows out of the last one. The camera has weight.
- A wobble costs its speed over its length instead of all at once.

### Measured (computer against computer, a game; 40 games now, 12 before)
| Level | Goals (was) | Shots | Falls | Collisions | Time on the eight lines (was) | Time curving (was) |
| --- | --- | --- | --- | --- | --- | --- |
| Bronze | 5.5 (5.2) | 68 | 82 | 5 | 12% (41%) | 68% (49%) |
| Silver | 8.8 (8.4) | 66 | 20 | 6 | 12% (48%) | 72% (43%) |
| Gold | 9.7 (11.8) | 70 | 3 | 24 | 12% (52%) | 74% (39%) |

`npx vite-node scripts/measure_play.ts 40` prints these. Kept there with starting values: how loosely the computer throws the puck at the net (`wild`), how often he pulls up (`pullUp`), the chance of a slip in a hard turn, and the closing speed that counts as a collision. Goalies are untouched. Shots in silver and gold are down from 82 and 92; penalties from about 11 a game to 7.

### Known issues
- Not felt by hand on a real keyboard at full speed, gamepad, phone or graphics card: the feel is measured, not played.
- Season games on the ice were not re-measured separately; they play at silver.
- The overhead Classic view gets the new skating but not the new body movement.

## 0.26.0 - 2026-12-24 - The rink, for real

316 tests. Creative director, on the v0.25.0 look: "i hate how it looks looks like a kids game ... get it a photo real as you can in a 2.5 d space" (Decision 111). The game underneath plays the same: same rules, speeds and measured rates. One scoring fix.

### Changed (the 2.5D rink only; Classic is as it was)
- **People.** New sculpted players, goalies and referees with adult proportions: a real head behind a cage, a visor or nothing, cloth sweaters draped over the pads with their own folds, printed names, numbers, crests and stripes, helmets, gloves, skates with steel, sticks with tape. About 35,000 triangles a man, a third of that on a phone.
- **How they move.** Longer strides that push to the side, one hand on the stick at full speed, eyes on the puck, wind-ups, follow-throughs, falls, arms up after a goal.
- **The ice.** Painted sheet under a gloss that reflects players, boards and lamps, dulled by skate cuts as the period goes on and wet behind the ice machine.
- **The building.** Boards with dasher ads and kick plate, glass and its posts, benches and boxes, bleachers full of people in coats who stand for a goal, a working scoreboard over centre ice, rink lights with shadows.
- **The picture.** Filmed like television: a longer lens, exposure, a little bloom on the lamps, grain. After a goal the camera goes in on the scorer.
- **The graphics on it.** Scorebug, player plate, goal and penalty cards, intermission, three stars and final panels redone as a television broadcast, with a picture of the player in his own gear.
- **It fills the window**, whatever its shape. **Held upright, a phone's picture is now the whole top of the screen**; held sideways it runs edge to edge under the controls, which are restyled to match.

### Added
- A computer that cannot keep up gets a softer picture first, then the plain rink in the middle of the game, without a restart, and remembers it. Changing Rink view in Options gives the full rink another try.

### Fixed
- After a give and go, a scorer could be given an assist on his own goal. Assists now go to the last two *other* players to have had the puck. Old season results are left as they were recorded.

### Known issues
- **Still checked only in a browser drawing in software**, not on a real graphics card, phone or gamepad. How fast it runs on your machine is the first thing to find out. The full rink draws about 1.7 million triangles a frame in 148 calls.
- Menus, Create a Player and the season screens keep the pixel look, so the two styles meet when a game starts.
- Everyone shares one sculpted head, with different skin, hair, stubble and face protection. The face you make in Create a Player is not on the ice.
- The first game waits a moment for the figures to load (about 2.5 MB).
- All of it is code-made and temporary until approved. The advertisers are invented placeholders.

## 0.25.0 - 2026-12-24 - The 2.5D rink, skill levels, and a real draft

309 tests. Decisions 106 to 110.

### Added
- **2.5D rink (Decision 108).** 3D players, goalies, referee, boards, glass, benches, bleachers and crowd behind a 16-bit style camera, drawn from the same simulation. Numbers on backs, reflections, skate marks, snow, goal lamp, celebrations, players sitting in the penalty box. New scorebug, player plate with a burst meter, and an arrow at the edge of the picture when your skater is out of it. The picture fills the window, and loses sharpness before it loses speed on a slow machine. Options, Rink view, Classic brings back the overhead rink.
- **Skill levels (Decision 107).** Bronze, Silver, Gold in Options for Pick-Up. Each skater's own ratings decide whether he falls, wobbles, fumbles a pass or fans on a shot. Skating into an opponent at speed can put him down, and is not a foul. **C with the puck is a burst of speed**; held without it, a burst into a check. In Bronze every side has a beginner and a ringer, and gear that does not match; Gold is even, in full kit.
- **Ice machine and gate (Decision 110)** between periods, in the 2.5D rink.
- **Sound (Decision 109):** skates, shots, posts, boards, hits, whistle, horn, crowd, organ, menu. All made in code.
- **League (Decision 106):** 18 games, top six, first-round byes, and a rookie draft where you pick for your team.

### Changed
- Save and post messages are a small line at the top of the picture during a game, not a banner over the play.
- A game against the computer in Silver or in a season now has falls, fumbles and bursts in it.

### Measured (computer against computer, 12 games each, mean a game)
| Level | Goals | Shots | Falls | Fumbles | Big collisions |
| --- | --- | --- | --- | --- | --- |
| Bronze | 6.3 | 65 | 84 | 21 | 8 |
| Silver | 8.1 | 78 | 16 | 15 | 5 |
| Gold | 10.5 | 97 | 2 | 3 | 23 |
| Season league | 8.7 | 82 | 16 | 15 | 5 |

- Pick-Up goalies move with the level (bronze -26, silver -4, gold +40 rating points); season goalies are untouched.
- League over 22 simulated seasons with the draft: mean rating 29.9 rising to about 33.5; average age 30 to 35.

### Saves
- Season save version 4; versions 1 to 3 are brought up to date (tested). A league in progress keeps the schedule it has and gets top six and the draft from there.

### Known issues
- Not tried on a real phone, a real gamepad or a real graphics card: checked only in a browser drawing in software. Phones get a lighter picture (no reflections or cast shadows, fewer fans).
- Held upright, a phone still shows a small wide picture with empty space under it.
- Sounds were checked for errors, not listened to.
- Shooting practice has no level: no falls and no burst.
- The ice machine and its gate are only in the 2.5D rink.

## 0.24.0 - 2026-11-28 - Ten teams, retirement at 50, rookies, and your own player ages

297 tests. Creative director: retire at 50 with rookies of 19 to 22; your own player ages "depending on DNA"; goalie spread stays, "let's test"; "10 teams per league" (Decision 105).

### Added
- **Ten teams.** A new league has ten placeholder teams (Oranges, Purples, Greys and Teals join the six). Each team plays every other once: **nine games**, five games a round, then the top four play off as before.
- **Retirement at 50.** A league player who would turn 50 hangs them up after the season. **A rookie of 19 to 22 takes his sweater number:** raw (ratings around 25) but with more room to grow than most (ceilings 8 to 22 above). The season screen says who retired.
- **A beer league's ages.** League players now start aged 19 to 46. Development slows at 25, 30 and 36; from 36 a summer takes half a point off every rating, from 43 a whole point; legs and reflexes lose twice as much.
- **Your own player ages, by his DNA.** The mean of his durability and endurance ceilings is his longevity: each ten points above 50 pushes every age above a year later (up to four), each ten below a year earlier, and a summer takes less from the durable (half at 99) and more from the fragile. He does not retire.

### Changed
- The season screen fits ten teams: tighter rows, five scoring leaders, a line under fourth place.
- Home and away are balanced: every team has four or five home games.
- Goalie spread: unchanged, for hands-on testing.

### Measured (ten teams, 24 simulated seasons)
- The league holds its level: mean team rating 29.9 in season 1, 28.8 at its lowest (season 8), 33.0 in season 24; average age 33 to 37; best team about 34 to 37, worst 23 to 27. The first players retire after season 4; one to five a year after that.

### Saves
- No change of format: a league already in progress keeps its six teams and its schedule, and gets retirement and the new ages from its next season. A career's ratings may now fall below where the player started, never below 1.

### Known issues
- Nine games is my reading of "ten teams" (the six-team season was ten games). Home and away against everyone would be eighteen.
- Still the top four of ten in the playoffs.
- A rookie simply appears: no draft, no choice, no scouting. Your team's rookies are picked for you.
- Between seasons your player's Create a Player screen shows his ratings before the summer's loss; the loss shows once the next season is under way and finished.
- All numbers are starting values.

## 0.23.0 - 2026-11-28 - Ratings are everything: goalies, a league that carries over, age

295 tests. Creative director: the development pace is right; "yes, rivals grow or decline"; "ratings are everything and need to affect performance on ice, even with goalies: not all goalies are the same" (Decision 104).

### Ratings bite harder
- Every effect is about doubled. At a rating of 99 against the ordinary 30: top speed +25% (was +12%), acceleration and turning +40%, shot and pass speed +20%, stick-check reach +30%, shots and passes stray a quarter as much (was a third). At 1 the same amounts the other way, and shots stray two and a half times as much.
- **Puck control** now matters: good hands keep a stick-checker further away (up to 30%). Ten skater attributes are on the ice.

### Goalies are not all the same
- **Five goalie ratings are on the ice:** reflexes (how soon he reacts, and how fresh his view of the puck is), positioning (how fast he moves across his crease), glove hand, blocker and pad saves (how quickly each reaches full stretch). An ordinary goalie (30) plays exactly as before.
- Every goalie has ratings: pick-up goalies, league goalies, and a created goalie brings his own. Goalies develop like everyone else.
- **Measured** (30 computer games each, skaters all ordinary):

  | Both goalies rated | Goals a game | Save rate |
  | --- | --- | --- |
  | 10 | 10.0 | 80.3% |
  | 30 (as before) | 8.6 | 83.4% |
  | 50 | 9.2 | 83.2% |
  | 70 | 7.4 | 85.9% |
  | 90 | 6.6 | 87.6% |

  With ordinary goalies and every skater rated 15, 45 or 70: 6.3, 10.2 and 10.3 goals a game. A pick-up game with everyone's own ratings: 8.5.

### A league that carries over
- **"Next season" keeps the league:** the same six teams and the same players, a year older, on a new schedule. Each starts from what last season made of him. "Start a new league" is still there (it asks first).
- **Rivals grow or decline with age.** Up to 24 a player develops at full pace, 25 to 28 at 60%, 29 to 31 at 30%, 32 and over at 10%. From 31 he also loses a little every summer, more each year, his legs and reflexes twice as fast. League players start aged 19 to 32.
- **The league remembers:** each finished season's champions, final order, your team's place and record, the scoring leader and your player's line. The season screen shows the last three and the league's average age.
- Your created player keeps his career from season to season in the same league. **He is not aged by these rules yet.**

### Saves
- Season save version 3 (ages, goalie ratings, season number, history). **Version 1 and 2 saves are brought up to date when read**, tested.

### Known issues
- **Nobody retires and no rookies arrive.** Measured over twelve simulated seasons: the league's level rises for about five seasons (29.8 to 31.1), then falls as everyone ages (24.8 by season 12, average age 38). Retirement and new players are not approved, so they are not built.
- Your own player never declines.
- All numbers are starting values, not approved balance. The goalie figures at 30 and 50 are within noise of each other.

## 0.22.0 - 2026-11-28 - Players develop

285 tests. Creative director: "yes that's perfect" to progression (Decision 103).

### Added
- **Players get better by playing.** Each game closes 1.2% of the gap between a rating and its ceiling, so progress is quick at first and slows as a player nears his ceiling. A goal or an assist counts as a quarter of a game extra. Nothing ever goes down or past a ceiling.
- **A created player's play style finally does what it promised:** its attributes develop 20% faster (Decisions 48, 57), and nothing is slowed.
- **Everyone in the league develops,** not only you: each generated player has ceilings 4 to 14 above where he starts. Simulated games and the ice both use the developed ratings.
- **"Your player" on the season screen:** games, goals, assists, his overall and how far it has risen, and the three ratings that have grown most.
- **A finished season goes into his career.** His ratings as the season left them, and his games, goals and assists, are saved with the created player. His next season, Pick-Up and the Create a Player screen all start from what he has become.

### How it is built
- `src/dynasty/development.ts` is pure and tested. **Nothing is stored during a season:** a player's ratings today are worked out from where he started the season, his ceilings and the results, so nothing can be counted twice.
- A season is added to a career once, when it is complete, and is recognised by its seed: counting it again changes nothing.
- Saves: the season save is now version 2 (each player has ceilings); **a version 1 save is brought up to date when read**, tested. A created player's career is an optional part of his record; older saves read as before, and a damaged career is repaired or dropped.

### Measured (one created forward, six simulated seasons)
- Overall 29.4 at creation with a ceiling of 58.0: 33.6 after one season, 37.7 after two, 43.9 after four, 48.8 after six. Skating speed 27 to 44. League teams rise about 1.5 to 2.5 points over a season.

### Known issues
- **The league starts again each season** with new players at the same level, so a developed player pulls further ahead of it every year. Carrying the league's players over is not built.
- A season abandoned before the final adds nothing to a career.
- Goalies do not develop: goalie ratings are not on the ice yet.
- No aging or decline, no training, no practice between games.
- All rates are starting values, not approved balance.

## 0.21.0 - 2026-11-28 - Season mode

278 tests. Creative director: "1 then 2", then "next" (Decision 102). Built to the defaults proposed in the v0.20.0 report.

### Added
- **Season on the main menu** (in the place of "League Dynasty: coming soon"). Six teams play each other home and away, ten games each; the top four go to one-game semifinals (1 v 4, 2 v 3) and a final.
- **You play your team's games on the ice**; the rest of each round is simulated the moment your game ends. You can also simulate your own game. Your team is always the side you control, at home or away.
- **Your created player joins the Reds** if one is chosen with "Use in Pick-Up" when the season starts; without one you play a team of regulars. Every player in the league has a name, number, face and ratings, and each team has its own level.
- **The season screen:** standings (GP, W, L, OTL, PTS, GF, GA; two points a win, one for an overtime or shootout loss), the six scoring leaders, the latest round's results, the next game, and the champions at the end.
- **Team names on the ice:** the scorebug, goal cards, penalty cards, summary and three stars say "Reds" and "Whites" in a season game.
- **Saved in the browser** as soon as a game ends, so closing the page cannot lose a result. Leaving a game before the final horn records nothing. A save that cannot be read is set aside, not overwritten.
- A created player on a team in a season in progress cannot be deleted.

### How it is built
- `src/dynasty/season.ts` is pure and tested: schedule, simulated games, results, standings, scorers, playoffs, save and load. **Standings and statistics are worked out from the results every time**, so recording a game twice changes nothing and nothing can be counted twice.
- Season games always use the standard rules, not the Options screen.

### Not approved, not final
- **Team names and colours are placeholders** (Reds, Blues, Greens, Golds, Blacks, Whites), and on the ice the two sides still look like Home and Away: no team uniforms.
- Simulated scores come from a simple formula (about four goals a team, moved by the teams' ratings). All numbers are starting values.

### Known issues
- One season at a time; starting a new one throws the old one away (it asks once).
- No progression: ratings do not change during or after a season. No trades, injuries, schedule dates, awards or history of past seasons.
- Statistics kept: goals and assists only. Goalies have none.
- The season screen is plain text in a box.

## 0.20.0 - 2026-11-28 - Your player on the ice, and ratings that matter

266 tests. Creative director: next features, "1 then 2": the created player on the ice with attributes, then season mode (Decision 101).

### Added
- **Your created player plays in Pick-Up.** The player marked "Use in Pick-Up" in Create a Player takes a place on the home side: a forward at centre, a defenseman at left defense, with his name, number and face on the name tag, goal cards, penalty clocks and three stars. A teammate wearing his number takes another. A line at the start says he is in the line-up.
- **Ratings change how skaters play** (`src/match/sim/skaterMods.ts`, `sim.setSkaterMods`). Nine of the 21 skater attributes are used so far:

  | Attribute | What it changes | At 99 / at 1 |
  | --- | --- | --- |
  | Skating speed | Top speed | +12% / -12% |
  | Acceleration | How fast speed builds | +20% / -20% |
  | Agility | How quickly he turns | +20% / -20% |
  | Wrist shot power, Slap shot power | Shot speed | +10% / -10% |
  | Wrist shot accuracy, Slap shot accuracy | How far a shot strays from his aim | about a third / twice the stray |
  | Passing | Pass speed and how far a pass strays | +10% / -10% |
  | Checking | Stick-check reach | +15% / -15% |

- **A rating of 30 plays exactly as the game played before** (an ordinary beer-league skater). A newly created forward's ratings average about 28 (measured over 30: 23 to 32), so he starts as an ordinary player, with his strengths and weaknesses showing.
- **Every pick-up skater has throwaway ratings** between 20 and 40, different each game, so no two play quite alike. The names, numbers and faces each game gives are unchanged.

### Measured (computer on both sides, 40 games, regulation)
- 7.9 goals a game with ratings on (8.5 without): shots now stray a little.

### Not yet
- **A created goalie** is in the net by name, number and face only: goalie ratings do nothing yet, and you cannot play as the goalie.
- The other twelve skater attributes (balance, strength, faceoffs, puck control, endurance, awareness and the rest) change nothing yet.
- Ratings never change: there is no progression, and a created player uses the ratings he was created with.
- All the numbers above are starting values, not approved balance.

## 0.19.0 - 2026-11-28 - New fans in the stands

259 tests. Creative director: a second stands sheet, then "yes to all" to using its fans as a stopgap (Decision 100).

### Added
- **The side stands are filled with the new fans.** 64 fans cut from the Nov 28 concept sheet and reduced to 16x24 (`scripts/art/process_fans.py` -> `public/assets/crowd/fans_16x24.png`). 23 seated fans fill the seats; the same seats, gaps and aisles as before, the same crowd every time, about 55% full.
- **They cheer a goal:** everyone throws their arms up for a moment, each a beat apart, bouncing.
- **Seat rows and aisle steps are drawn in code** under them (temporary): the sheet's stand pieces could not be used.

### Stopgap, not final
- The fans are **reduced from larger art** (about 26x46 down to 16x24) with the creative director's approval; this is the same kind of exception as the goalie and the card faces. They are replaced when fans arrive drawn at 16x24.
- The batch 13 seating and spectators are no longer drawn in arenas that use the sheet (they remain in the repository).

### Known issues
- A cheering fan is a different person for that moment: the sheet has no sitting and cheering picture of the same fan.
- The fans face the camera on both sides, not the ice. The 16 back-view fans and the standing ones are not used yet; they would suit stands behind the near net, which do not exist.
- Only goals get a reaction. The Arena Lab's stand, bang, drink and heckle buttons do nothing with these fans.
- The sheet's stand pieces (part B) were drawn from mixed camera angles and are not in the game.

## 0.18.0 - 2026-11-27 - A stick aims for itself

257 tests. Creative director: 8 to 9 goals a game "seems more normal"; "yes" to analogue aim for sticks; fans at 16x24, "let's see it" (Decision 99).

### Added
- **Analogue shot aim for gamepad and touch sticks.** A shot now goes exactly where the stick is pushed, not to the nearest of eight directions, so a stick can pick a corner on its own. Skating is unchanged (eight ways). One-timers take the stick's line too. The keyboard keeps its eight directions and its aim help. `SimInput.aimX`, `aimY`.

### Recorded (no change)
- Scoring at about 8.5 goals a game between computer teams is accepted as normal.
- Fans for the new stands will be 16x24. A size mock-up was made outside the game from the concept sheet (a rough reduction, for judging size only; not production art and not in the repository).

### Known issues
- Not tried on a real gamepad or phone: how easy corners are with a stick is unknown. A d-pad still gives eight directions.
- Analogue aim has no wander: the shot goes exactly where the stick points.

## 0.17.1 - 2026-11-27 - Fewer goals: aim help is for the keyboard player

256 tests. Creative director: "eek way too many goals"; then option A, "aim help for sure", and "for keyboard player; with joystick I don't think we need it" (Decision 98).

### Changed
- **Shot aim help is now only for the player, and only on a keyboard.** Computer skaters (opponents and your own teammates) shoot where their sticks point. A gamepad stick or the touch stick gets no help either. The help itself is unchanged for a keyboard, and so is the goalie.
- **The computer no longer throws diagonal shots wide.** Its "pick a corner" shot relied on the help; without it a diagonal goes at exactly 45 degrees, so the computer now only tries one when that line ends between the posts, and otherwise shoots straight at the net.

### Measured (computer on both sides, regulation only)
| | Goals a game | Shots | Saves |
| --- | --- | --- | --- |
| Before (30 games) | 14.1 | 75 | 38 |
| Now (40 games) | 8.5 | 75 | 44 |

- Totals now run from 3 to 15, most often 8 to 10. 7 of 40 games were tied after three (it was 4 of 40).
- The first measurement of this option gave 5.4, but that was with the computer firing half its shots wide of an empty net, which looked wrong and failed a test; fixing that gives 8.5.
- With a human on a keyboard the home side still has the help, so its scoring depends on the hands; not measurable here.

### Known issues
- A stick still shoots one of eight ways, like the keyboard, so without the help corners are hard to pick with a gamepad or on a phone. True analogue aim for sticks would be a separate change.
- If 8.5 is still too many, the next levers are how often the computer shoots (half as often measured about a fifth fewer goals) and the wander on the player's aim help.

## 0.17.0 - 2026-11-27 - Options: the Pick-Up rules

254 tests. Creative director: "yes to all this for now" (Decision 96).

### Added
- **An Options screen** on the main menu (it used to hold only the credits). Six Pick-Up rules, each changed with Left and Right, Enter, a click or a tap:
  - Period length: 1:00, 2:00, **3:00**, 5:00 (a penalty stays a tenth of a period)
  - Icing, Offside, Penalties: **On** or Off
  - Overtime: Off, 1:00, **2:00**, 3:00 (Off sends a tie straight to the shootout)
  - Overtime skaters: **3 on 3**, 4 on 4, 5 on 5
- "Back to the standard rules" puts the bold values back; a changed value shows in white. The choices are kept in the browser (`blh.rules.v1`) and apply to the next Pick-Up game. Credits moved inside Options.
- Rules and their words are in `src/app/gameRules.ts`, tested, including damaged saved values.

### Recorded (no change)
- The shootout being rare, the three-stars formula and the name tag under the skates are accepted for now.

### Known issues
- The screen is plain text in a box, code-drawn; no options art exists.
- The choices offered are for trying things out. None is approved balance, and only the standard set matches the rulings.
- Changing rules during a game is not possible; they are read when a game starts.

## 0.16.0 - 2026-11-27 - Three on three, and the stars one at a time

249 tests. Creative director: "2 min ot 3 on 3 reveal 1 at a time" (Decision 95).

### Changed
- **Overtime is 2:00** (was 1:00), still sudden death.
- **Overtime is three on three.** Each side keeps its centre, left wing and right defenceman; the other two sit. A penalty carried into overtime, or taken in it, leaves that side a man down until it ends (three on two). `MATCH.overtimeSkaters`.
- **The three stars come up one at a time, third star first**, a beat apart (1.6 s). Shoot or Space brings the next one straight away; with all three up it goes on to the summary. A press in the first half second after the horn is ignored, so a held button no longer skips the panel.

### Measured
- 40 overtimes with the computer on both sides: every one ended with a goal, half of them inside 16 seconds, the longest at 1:25; none reached the shootout. Three computer skaters a side leave a lot of open ice. 12 penalties were called in those 40 overtimes.

### Known issues
- With the computer teams the shootout is now close to unreachable; a human game will be slower, but probably not by enough. Not changed: the length and the numbers are the creative director's.
- The two skaters who sit simply leave the ice; nobody is drawn on the bench for them.
- No names for the other skaters, no line changes, no sound.

## 0.15.0 - 2026-11-27 - Overtime

247 tests. Creative director: "ok" to overtime before the shootout (Decision 94).

### Added
- **Sudden-death overtime.** A game tied after three periods goes to a break ("Tied after three: overtime"), then one overtime period of 1:00 on the running clock. The next goal wins: its goal card is shown, then the three stars and the final summary, marked "(overtime)". No goal and it goes to the shootout as before.
- Overtime is five on five with the normal rules; penalties carry over and can be called. The scorebug and the goal lines read "OT". Overtime goals count on the score and for the three stars (shootout goals still do not).
- `MATCH.overtimeSeconds` (60; 0 switches overtime off). **A starting value, not approved.**

### Measured
- 40 games with the computer playing both sides: 4 were tied after three, and all 4 were settled in overtime; none reached the shootout. The computer teams score a lot (about 16 goals a game), so one minute is usually enough for them; a human game may differ.

### Known issues
- With overtime this long the shootout will be rare. Shorter overtime, or fewer skaters, are the levers; neither is decided.
- No names for the other skaters, no line changes, no sound.

## 0.14.1 - 2026-11-27 - Names on the ice

246 tests. Creative director: "go for it", to the recommended next step of v0.14.0 (Decision 93).

### Added
- **Your skater's name follows him.** Under the gold ring: his number and surname in gold on a dark plate ("19 Kowalski"). It changes the moment you switch players.
- **The pass target shows his number** in white under his ring, so you know who the puck is going to and who will be on the goal card.
- Tags are hidden on the intermission and final panels and when your skater is in the box. Words built in `src/app/matchText.ts` (`nameTag`, `numberTag`), tested for length against the name pools.

### Known issues
- Plain text on a plate, code-drawn and temporary. Only your skater and the pass target are named: opponents, other teammates and goalies are not.
- A tag can cover the puck or a skater just below yours.

## 0.14.0 - 2026-11-27 - Three stars

245 tests. Creative director: "ok next is 3 stars" (Decision 92).

### Added
- **Three stars of the game.** When the game ends the first thing shown is a Three stars panel: three 32 px portraits, each with his rank and side, number and name, and his night ("2 goals, 1 assist", "21 saves, shutout"). Shoot or Space goes on to the final summary, and again to a new game.
- **How they are picked** (`src/app/stars.ts`, tested; `STARS` holds the numbers): 3 points a goal, 2 an assist; a goalie gets 0.3 a save, loses 1.5 a goal against and gets 4 for a shutout. Ties go to the winning side, then to goals. Shootout goals do not count. **Starting values, not approved balance.**
- **The goalies have names.** Each pick-up side's goalie gets a fictional name, a face and a goalie's number (1, 30, 31, 35 or 33, whichever no skater on his side wears). They are added after the ten skaters, so the skaters each seed produces are the same as before.

### Known issues
- The panel is plain text and boxes; the supplied three-stars graphic waits for the re-issue at game sizes (Decision 86).
- Saves are the only goalie statistic: a goalie is not credited for the shootout.
- A skater who scored nothing can be third star in a game with little scoring; his line reads "Steady game".
- No names over the players on the ice, no overtime, no line changes, no sound.

## 0.13.3 - 2026-11-26 - The GOAL! splash goes away

240 tests. Creative director report: "when a goal is scored the goal image doesn't disappear".

### Changed
- **The GOAL! splash is a pop, not a fixture.** It shows for 1.3 seconds and goes, leaving the goal card to be read for the rest of the stoppage (it used to stay up for the whole 4 seconds, covering the middle of the ice).
- **It can no longer outlive the stoppage.** Its visibility is now tied to the game: the moment play is on again, or the card is skipped, it is gone whatever its timer says.

### Investigated
- A splash that never disappears could not be reproduced in v0.13.2: in desktop Chrome and an emulated phone both ways up, with the computer playing and with real key presses (no skip, a skip, mashing Shoot, holding Shoot), it went every time, as did shootout goals. The change above removes the only way it could stay, a timer running on after the stoppage, and shortens it regardless. If it still sticks after a reload, the device and what the game is doing behind it are needed.

### Fixed
- **Automated checks on GitHub failed on v0.13.2:** the whole-game test ran past the 5-second limit on GitHub's slower machine (the 4-second goal stoppage made simulated games longer). The limit for tests is now 60 seconds. No game code was wrong.

## 0.13.2 - 2026-11-26 - Faces and names

240 tests. The creative director's answers on the goal card (Decision 91).

### Added
- **A portrait on the card.** The 24 preset faces (batch 16.02) at half size, 32x32, in a gold window on the left of the card ("64 can be 32": `scripts/art/process_faces32.py` halves each face exactly and brings it to a small palette). Each pick-up player gets his own face; no two of the ten share one.
- **A penalty card.** When a penalty is whistled the same card names the player going to the box, with his face, the foul, "2 minutes" and the time. Play stops for at least 2.6 s so it can be read.
- **Names on the penalty clocks** under the scorebug: "#67 Hagdahl tripping 0:14".
- **A scoring summary on the intermission and final panels:** one line a goal with period, time, side, scorer and the assisting numbers, "PP" for a power-play goal. With more than five goals the oldest fold into "3 earlier goals". The final panel's title now says who won.
- The words on the cards and panels are built in `src/app/matchText.ts` and tested, including that the longest names fit.

### Changed
- The goal card is wider (348 px) to make room for the portrait; assists on it show number and surname.
- Approved: the card stays up 4 seconds and can be skipped (Decision 91).

### Known issues
- The half-size faces are painted portraits reduced, not drawn as pixel art, and keep their grey studio background.
- Goalies and the referee have no names. No names over the players on the ice. No three stars yet.

## 0.13.1 - 2026-11-26 - Who scored

236 tests. Creative director request (Decision 90): after a goal, a screen showing who scored and who assisted, as in the NHL games.

### Added
- **Goal card.** After every goal play stops for 4 seconds and a card comes up under the GOAL! splash: which side scored (and whether on the power play), the scorer's number and name with his goals tonight, up to two assists in passing order (or "Unassisted"), the period and time, and the score. Shoot (Space, pad A, or the touch button) moves on to the faceoff early.
- **Names and numbers.** Each pick-up game gets two sides of five fictional skaters from the name pools, with sweater numbers that do not repeat on a team (`src/dynasty/pickupRoster.ts`). A new game draws new players.
- A goal that goes in off the defending team is shown as "Off a defender" with no scorer.

### Known issues
- The card is plain text in a box: the supplied scorer graphic has a face painted in and waits for the re-issue. No portrait is shown.
- Names appear only on the goal card: not yet on penalties, the intermission and final panels, or over the players. Goalies have no names.
- The sides are still Home and Away.

## 0.13.0 - 2026-11-26 - Touch controls, a beat for the call, the GOAL! splash, the Puck Falls map

234 tests. Creative director requests and answers of the afternoon (Decision 89).

### Added
- **Touch controls for phones and tablets, sideways and upright.** A thumb stick (bottom left) and Shoot, Pass and Check buttons (bottom right), plus a small Menu button. They appear only on a touch screen and only during a game on the ice; several fingers work at once (skate, hold Check, tap Shoot). Shoot also wins draws and carries on from the panels.
  - **Sideways:** the game fills the height of the screen and the controls lie over the stands at either side, clear of the ice.
  - **Upright:** the game sits at the top and the controls take the room under it.
  - On a touch screen during a game the picture is stretched to fill the room it has, so pixels are not always whole-number size there (a phone needs the size more). Desktop is unchanged: whole-number pixels only.
  - The controls are plain code-drawn blocks: no control art has been supplied.
- **A beat for the penalty call.** When the referee sees a foul his arm goes up and play carries on for 0.7 s; then he blows it down. The offender then skates to his penalty box himself (home's on the left boards, away's on the right, where the arena art has them), and the faceoff waits for him (5 s at most). He comes back out of the same door. A goal against the team about to be penalized during the beat wipes the call out. One call at a time.
- **Broadcast graphics on the ice (stopgap).** Three of the supplied batch 01 overlays, reduced to game size the way the skater and goalie were (`scripts/art/process_broadcast.py`): the **GOAL! splash** pops in on every goal with who scored under it, a **Faceoff** tag while the teams line up, a **Power play** tag while one side is a skater up. They are the three with no sample text painted in. Temporary until the re-issue at game sizes (Decision 86); the scorebug, penalty tag, panels and player lines still need that re-issue.
- **Website:** the Welcome to Puck Falls card now shows the supplied town map (`Puck_Falls_Winter_Sunset_Townscape`), and opens the full-size map when clicked.

### Known issues
- Touch: untested on a real phone (checked in an emulated 390x844 phone both ways up, with real touch events). No touch way yet to switch to shooting practice (T) or open the tuning panel. Create a Player is tappable but was not designed for a phone-sized screen.
- The stretched picture on phones can show slightly uneven pixels.
- The walk to the box is the ordinary skating art; he vanishes at the door rather than sitting in the box.
- The reduced overlays are soft compared with true pixel art.

## 0.12.0 - 2026-11-26 - The referee is on the ice

229 tests. The referee sprites arrived (package `BLH_referee_32bit.zip`) and are in the game (Decision 88).

### Added
- **A referee on the ice**, drawn with the supplied 32 px art, unchanged: front and back views, standing, skating, and three signals. `scripts/art/ingest_referee.py` copies the 18 frames and stops if one is not 32x32.
- He follows the play from along the side boards, across the ice from the puck; comes to the dot for every faceoff and stands beside it, not between the centres; the puck is not dropped until he is there. He signals a goal (pointing), a penalty (arm up) and other stoppages (wash-out), standing still while he does.
- Rules for him are in `src/match/sim/referee.ts`. He is not a body yet: skaters and the puck pass through him.

### Art as measured
- 18 frames of 32x32 plus a 288x64 sheet that matches them exactly; clean transparency, 21 to 25 colours, feet on row 27 as specified, so he needs no adjustment. `skate_02` and `skate_04` are the same picture as `idle_01` in both views, so the stride is three distinct pictures. No side views, no falling or dazed frames (the earlier batch 01 sheet has those, not at this size).
- He is the first figure on the ice at the true 32 px scale: beside him the skaters and goalies (48 px art shown at two-thirds) look softer.

### Not done
- **Puck Falls map on the website:** still not received.

## 0.11.1 - 2026-11-26 - One-timers, and who you are

226 tests. Creative director requests after playing v0.11.0 (Decision 87).

### Added
- **One-timers.** Hold shoot before a pass reaches you and the puck is hit first time instead of settled: at least 60% of a full slap shot however briefly you wound up, 12% faster than the same shot from a standstill, and low like a slap shot. It goes where you are holding if that is toward the net you attack (a diagonal picks that corner), otherwise straight at the net. A puck lying still is just picked up. The passer gets the assist. The computer's skaters one-time passes that reach them in shooting range.
- **Who you control:** a thicker gold ring at the skates and a gold arrow bobbing over the head (temporary, code-drawn).
- **Who the pass goes to:** while you carry the puck, a thin white ring marks the teammate the held direction points at.

### Measured (computer against computer, three games)
- 3, 6 and 9 one-timers a game, 2 of the 18 scored. Final scores 5-3, 5-5, 5-10.

### Not done, and why
- **Referee sprites:** the file attached as the referee sprites was the goal package again (byte-for-byte the same `BLH_goals_40x32.zip`). Nothing to put in yet.
- **Puck Falls map on the website:** no map image has been received in any upload or art package, so the Welcome to Puck Falls card is unchanged.

## 0.11.0 - 2026-11-26 - A full pick-up game

223 tests. Built on the creative director's nine rulings on the match plan (Decision 86): "just build out now and we can scale back".

### Added
- **A game with a start and an end.** Pick-Up is now three 3:00 periods on a running clock, an intermission summary after each, and a final panel with the winner. The clock keeps running through a freeze, an icing or an offside and stops for goals, penalties and period breaks.
- **Faceoffs** at all nine dots. Both teams line up on their own sides, the puck is dropped after a short wait that varies, and the first centre to press a button after the drop wins it, back to his defence or wherever the player is holding. Pressing before the drop loses it. You take the draws.
- **Whistles:** goal, the goalie freezing the puck, icing (no-touch, not called on a short-handed team), offside (immediate). Icing and offside each have a switch (`sim.rules`); on by default.
- **The contact button** (C or V; Y on a pad), on defence:
  - **Tap: stick check.** Knocks the puck off a carrier within reach. From behind it may be called hooking. A stick that finds a skater instead of the puck may be called tripping or slashing. Reaching nothing leaves you flat-footed for a moment.
  - **Hold: bump.** Leaning on an opponent slows him.
  - **Hold too long: check.** He goes down and the puck is free. Likely called roughing, or boarding near the boards.
  - The puck no longer comes off on touch in a game: it takes the button. The computer's skaters use the same button, and now and then hold it too long.
- **Penalties and power plays.** Five minors, each a tenth of a period (18 s at 3:00). The offender leaves the ice, his team plays short (never more than two in the box), a power-play goal lets him out, and the faceoff is in his end.
- **Referees who miss things.** Each game draws one of three placeholder referees ("By the book", "Lets them play", "Hates stick work") who call each foul with different likelihoods, and more often from behind. The referee is named at the opening faceoff and on the summary panels.
- **Shootout** for a tie after three periods: three shots each, decided early when one side cannot be caught, then sudden death. One shot, no rebounds. Shootout goals stay off the score.
- **Game numbers:** goals with scorer and up to two assists, shots, saves, faceoffs won, takeaways, penalty minutes, power-play goals; shown on the intermission and final panels.
- The computer's attackers wait at the blue line for the puck, and its carrier holds up when a teammate is still in the zone.
- The computer's shooter picks a corner only half the time.

### Measured (computer against computer, three whole games)
- Goals per game 7, 14 and 20; shots 74 to 86; offside whistles 13 to 15; penalties 5 to 10; freezes 2 to 6; icing 0 (the computer does not dump the puck). Play is live for about 80% of the time.

### Known issues
- **No referee on the ice yet:** the supplied sheet has no back view (north-facing row). Whistles and calls happen without him being drawn.
- **Presentation is plain text** in the game's font. The supplied broadcast graphics are to be re-issued at game sizes (Decision 86) before they go in.
- **No names or numbers:** the scorer is recorded but not announced. No three stars.
- A knocked-down skater is the standing art laid on its side (no fallen frame at this size yet).
- A penalized skater simply disappears and reappears by the boards; he is not shown in the penalty box.
- A third penalty against a team with two already in the box is not called.
- Offside is immediate: no delayed offside or tag-up. The computer still goes offside fairly often.
- A shootout between two computer teams can run long: their shooters are not good at it.
- Shooting practice (T) is unchanged and has no clock or rules.
- No sound. Team colours are still the temporary gold tint. No overtime period: a tie goes straight to the shootout, as ruled.

## 0.10.1 - 2026-11-26 - End boards drawn as one piece

205 tests.

### Changed
- **North and south ends (creative director, Nov 26; Decision 84):** each end of the standard arena is drawn as one continuous code-drawn board, corner to corner, as it was before the batch 10 end boards went in. The supplied end boards only cover the short straight between the corners and the supplied corners do not fit the rink, so the mix read as broken. The goal lamps stay, just outside the ice.
- The supplied end boards, their glass and the two sponsor panels are kept in a new Arena Lab arena, "End board art", for comparison. The side boards are unchanged.

### Known issues
- The ends are temporary code-drawn art again, and the sponsor panels (Penalty Box Sports Bar, Top Shelf Hockey) are off the standard rink until end boards arrive that include the corners at the rink's radius (`ARENA.md` A8).

## 0.10.0 - 2026-11-26 - 5-on-5 test game, shot aim help, goalie art

204 tests. Three things the creative director asked for after playing v0.9.2 (Decision 83).

### Added
- **5-on-5 test game.** Pick-Up now opens two teams of five with a goalie each. You control one home skater (gold ring); the computer plays the other nine with the same eight-way stick and buttons you have. Home attacks the top net.
  - **Pass** (Z, K or Shift; B on a pad): to the teammate the held direction points at, led to where he is going. Control follows the pass. Without the puck the same button gives you the teammate nearest the puck. You always control your team's puck carrier.
  - **Puck battles:** an opponent's stick or body on a carried puck knocks it loose. Skaters cannot skate through each other. No body checks.
  - **Computer team** (`src/match/sim/teamAi.ts`): a formation that follows the puck, one skater to the puck, a carrier who skates in, passes under pressure and shoots in range. Reacts to a puck drop after a short random delay so the player can win it.
  - After a goal everyone lines up at centre again. Score and running clock on screen. T switches to one-skater shooting practice and back; R restarts from a faceoff.
  - **Not in it:** offsides, icing, penalties, periods, line changes, checking, fatigue, attributes. Every skater is identical.
- **Shot aim help.** A shot with a diagonal held toward a net is aimed at the corner on that side, allowing for the skater's own drift, when that is within 200 px of the goal line and no more than about 50 degrees off where the stick points. The aim point wanders up to 6 px either way (seeded), so some find the post or the goalie. Straight shots are untouched. Values in `AIM` (`tuning.ts`); the computer's skaters use the same help.
- **Goalie art** from the supplied batch 01 sheet (`Blue_and_Red_Hockey_Goalie_Sprite_Sheet`), brought to game size by the same pass as the skater (`scripts/art/process_goalie.py`): ready, shuffle, glove, blocker, pad and cover poses, facing the camera in the far net and from behind in the near net. Replaces the code-drawn stand-in.

### Measured
- **Aim help, goalie set, shooter standing, 300 shots each, diagonal held toward the far or open corner:** slot wrist 35% goals (34% saved, 31% post), slot slap 48%; high slot wrist 13%, slap 40%; circle wrist 21%, slap 53%; point slap 34%. Before the help the same diagonals from the slot, high slot and point missed the net entirely (0 of 300 on goal). The goalie is unchanged.
- **Computer against computer, ten minutes:** 87 shots, 14 goals (9 to 5), possession 13,197 to 13,004 ticks.

### Known issues
- **Slap shots beat a set goalie often** (40 to 53% from good ice with the aim help): his glove and pads take 0.3 s to reach and a hard shot arrives sooner. Left alone: goalie values are not changed without a ruling.
- Team colours are temporary: the away side is the home art through a gold tint. The skater and goalie are still 48 px art shown at two-thirds.
- The computer's skaters steer in eight directions and can bunch up along the boards and behind the net; a skater who is stuck steps sideways, and a stuck carrier passes or shoots.
- Skaters still pass through the goalies. The near goalie is partly hidden by the south net's solid back netting.
- No sound.

## 0.9.2 - 2026-11-26 - Goals at the 32 px scale

190 tests. The first goal art delivered at the true size is in the game, in place of the stand-in nets.

### Added
- **Goals drawn at the gameplay scale** (package `BLH_goals_40x32.zip`, received Nov 26): north and south goals, 40x32, placed by the anchors of `ART_BRIEF.md` section 11, with the four-frame net ripple played on a goal. Shown unchanged. `scripts/art/ingest_goals.py` copies them from the external art folder and stops if a file is not the specified size.
- Stand-in nets remain as the fallback if any frame is missing. The Goal art fit test arena still shows the batch 11 goals.

### Changed
- Removed the "Temp art - 32 px scale test" label, which overlapped the shot counters.

### Known issues
- **The goal art differs from the specification** (measured; base art, in for evaluation, Decision 82): a 1 px dark outline on each side of the posts makes the net read 38 px wide with a 30 px opening, while the puck scores across the full 32; the north crossbar is two rows thick; the back of both nets tapers to 28 px; the south posts are 1 px wide on rows 3 to 6 and the south back netting is solid, so a puck in the back of that net is hidden; the back bar opens in the south ripple and the red base bar moves in the north ripple; ripple frames 1 and 4 are identical.
- Not in the package: water bottle (8x8), bottle knock (24x24), dislodged goal (56x40). Peg marks (40x8) were delivered and checked but are not in the game: dislodged goals are not a mechanic.
- The skater and goalie are still the old art shown at two-thirds; crease, circles and ice colour await new art.

## 0.9.1 - 2026-11-26 - Attribute icons; 112,000 names; the 32 px scale locked

188 tests (three need private files and are skipped without them).

### Added
- **Attribute panel with icons (Decision 77):** two columns, each attribute with its batch 16.09 icon at 32 px, its name, a bar and its numbers. Move into it with Right from the list, through it with the arrows or stick, or click an attribute; the card shows the icon large with the exact range or rating.
- **Name pools: about 112,000 combinations (Decision 75).** Forty more given names per nationality and surnames composed the way each language builds them (Lind + qvist, Koski + nen, Fed + enko). The fictional professionals keep their names: they draw only from the original core names.
- The generator cannot produce a name matching a real professional on the private check list: the surnames and the few pairs that would are left out.

### Changed
- **The 32 px scale is locked for art production (Decision 81).**

### Known issues
- **Icons missing from batch 16.09** (32x32 and 64x64 each): `balance`, `faceoffs`, `recovery` have none and show an empty labelled tile. Wrist and slap shot power share `shot_power`; wrist and slap accuracy share `shot_accuracy`; glove hand and blocker share `save_hands`; reflexes and pad saves share `goaltending`; offensive awareness uses `shooting`. Nine more icons would give every attribute its own: `wrist_shot_power`, `wrist_shot_accuracy`, `slap_shot_power`, `slap_shot_accuracy`, `offensive_awareness`, `glove_hand`, `blocker`, `pad_saves`, `reflexes`.
- Some composed surnames will read as unusual to a native speaker; the pools are easy to prune.
- Names are still plain letters: no accents until the font can draw them.

## 0.9.0 - 2026-11-26 - The 32-pixel scale

185 tests. The creative director chose the smaller scale after a side-by-side comparison (Decision 80).

### Changed
- **Player 32 px, goal mouth 32 px.** The same proportion as before, with more ice around the play.
- The goal (posts, depth, height, goal line), the goalie, the skater's body and stick reach, puck pickup and how high shots climb are all scaled by the same two-thirds, so what was tested at the larger size carries over.
- Skating and shot speeds are unchanged, so everything is quicker relative to the player.

### Measured (goalie set, same shots as before, scaled)
Slot 22%, circles 4%, sharp angle 7%, point 2%: the same as at the larger scale, as intended.

### Known issues
- **The skater and stand-in goalie are the old art shown at two-thirds size.** It looks rough. It is temporary until the skater is redrawn at 32 px.
- The crease is the supplied art at twice its size: bigger than the new goal calls for.
- Feel is untested at this scale: the stick, the turning circle and the speeds may want retuning.
- Faceoff circle lines are still thick and the ice still blue (supplied art).
- The batch 11 goal art (37 px) now nearly fits the 36 px net, but it is the old drawing and is still fit-test only.

## 0.8.1 - 2026-11-26 - Goalie fix: the sides

185 tests. From the creative director's first playtest: "goalies seem to let in sides a lot".

### Fixed
- **The goalie was half size.** His width was left at the old 24 px net's scale. He is now three feet wide at the 48 px net's scale (24 px), and the stand-in drawing matches.
- **He plays the angle properly:** he stands 18 px out (was 10), follows the puck's angle out to hugging a post, and backs onto his line for sharp angles.
- **The near post is sealed:** a shot along the goal line can no longer slip between him and the post he is standing against.

### Changed
- **Glove, blocker and kick saves take time.** His body is always there; his reach grows over about a third of a second after he reacts. A quick shot to a corner beats him; a slow one from distance does not.

### Measured (goalie set, 45 shots on net from each spot)
| From | Before | Now |
| --- | --- | --- |
| Slot | 36% score | 22% |
| Circles | 20 to 22% | 4% |
| Sharp angle | 51% | 7% |
| Point | 22% | 4% |

These are with him standing ready. Catching him moving, or on the wrong side, scores far more often, as it should.

## 0.8.0 - 2026-11-25 - Milestone 1: shooting and a basic goalie

182 tests. In Pick-Up.

### Added
- **Wrist and slap shots:** a quick release is a wrist shot that climbs; holding past half the wind-up is a slap shot, harder and lower. The puck now has height, with a shadow under it.
- **Posts and crossbar:** a puck on the iron comes back out; one above the bar sails over the net. Shots are judged at the exact point they cross the goal line.
- **A basic goalie in each net:** he stands on the line between the puck and the middle of the net, slides at a fixed speed, and reacts to where the puck was a moment ago. Pads stop low shots and kick out rebounds; the body and glove hold the puck and drop it; the blocker steers it wide. A low shot through the middle gets by only while he is sliding (five-hole). The north and south goalies catch with the same hand, so their glove sides are mirrored on screen.
- **Readout:** shots, saves, iron and goals, and what the last shot did. G removes or restores the goalies.
- Pixel templates for the north and south goal art (`art/templates/goal_*_template_*.png`).

### Changed
- The body model in Create a Player uses the wedge-corrected frames.

### Known issues
- **Starting values, not balance.** Nothing was tuned to make the bigger net harder; shot lift, goalie speed, reach and reaction are settings for you to judge.
- The goalie is a labelled code-drawn stand-in. He does not come out, drop, poke-check, cover loose pucks or play the puck, and the skater can pass through him.
- Shot direction is the stick direction or the held direction; there is no separate aim for high or low.
- No opponents, passing or teammates.
- Attribute panel redesign and name pool expansion are still not done.

## 0.7.0 - 2026-11-25 - The 48-pixel goal

171 tests (2 need the private authoring file and are skipped without it).

### Changed
- **Goal mouth widened from 24 to 48 px (Decision 76).** 2 px posts, 52 px outside, deeper and taller in proportion, with the goal line moved out so the ice behind the net is unchanged. The stand-in net, the collision box and the scoring test all come from one setting; 40 px is kept as a test value. A goal now needs the whole puck between the posts.
- The supplied creases are shown at twice their size to match, until redrawn.
- Master art packages moved out of the repository; ingest scripts read them from a configurable folder (`BLH_ART_DIR`).
- The curated authoring file moved to private storage. The game and its tests run without it.

### Added
- `ART_BRIEF.md` section 11: exact goal, crease, bottle, ripple, knock-off and dislodged-net specification; section 12: the updated request for the art tool.
- `COMPOSITOR_ART_SPEC.md`: clarifications, approved counts, 12 casual outfits, fit classes, and the proof-of-concept package.

### Known issues
- **Not locked:** the goal dimensions wait on shooting and goaltending tests.
- Faceoff circles are still thick and the ice still blue: both are supplied art, which the game never recolours or redraws. New art is specified.
- Shooting feel was tuned for the old net and has not been retuned. There is no goalie yet.
- Switching between 40 and 48 is a one-number change in code, not an in-game switch.
- The attribute panel redesign and the name pool expansion are not done.
- The batch 11 goal art is now smaller than the net (37 px against 52) and remains fit-test only.

## 0.6.0 - 2026-11-25 - A fictional hockey universe; profile details; randomize with locks; edit a saved player's look

166 tests.

### Added
- **Profile details:** hometown, jersey number, shoots left or right, height and weight. None changes a rating.
- **Randomize look** with **field locks**: locked fields are kept; nationality is never randomized.
- **Edit a saved player:** change their look or jersey number from Saved Players. The roll, influences and ratings are never touched (tested).
- `COMPOSITOR_ART_SPEC.md` and `docs/compositor_template.png`: the exact layer specification and alignment template for the art team.

### Changed
- **Fictional names everywhere (Decision 74):** the 64 curated influences appear under their fictional identities, and no real name is built into the game. Ids are unchanged, so saved players load as before.
- Fictional professionals are confirmed at full strength: no influence is mechanically better than another.
- Batch 19 master package moved out of the repository to external art storage (Decision 75).

### Known issues
- **Attribute icons are not in yet.** The batch 16.09 icons are 32x32 at their smallest and the attribute rows are 14 px tall; art is never resampled, so the attribute panel needs a new layout first.
- **Name pools are not expanded yet** (about 3,000 combinations against the 100,000 target).
- The batch 19 zip is still in the branch's history (50 MB) until a second history clean-up, which needs approval.
- The deployed equipment atlas still contains the excluded branded items as unused pixels.
- Batches 09 to 16 master packages are still in the repository.
- Skating checkpoint approved (Decision 73), but on-ice work has not started: the net-size ruling is open.

## 0.5.0 - 2026-11-25 - Appearance and nationality; fictional professionals and aliases; history rewritten

162 tests.

### Added
- **Nationality step:** 249 flags, searchable. Random names use the nationality when there is a name pool for it.
- **Appearance step (Decisions 66, 72):** 56 preset faces, hair, facial hair, 24 skin tones, 12 body types and five unbranded gear slots, each chosen in a picker with its picture. The face and the body model are drawn; the rest are stored picks shown as reference art until layer art exists.
- **Appearance record and compositor:** versioned, stored with the draft and the confirmed player, repaired on load, changeable after confirmation without touching the roll.
- **Fictional professional registry (Decision 68):** the 240 invented professionals now have a handedness (25% right, a setting), a career accomplishment (flavour) and a balanced style profile from one of the 18 play styles.
- **64 fictional aliases** for the curated influences, as distinct identities.
- `POPULATION_PLAN.md`: architecture for procedural player generation. Not built.
- `.github/workflows/pages.yml`: prepared, manual-only, with a guard that refuses private or dataset-derived files.
- Batch 19 (career rewards and collectibles) filed as reference art. Not integrated: collectibles are not authorized, and the package describes itself as reference crops.

### Changed
- **Repository history rewritten (Decision 67):** licence-unverified data removed from every commit; all commit ids changed. See `REPO_HISTORY_REWRITE.md`.
- `src/dynasty/data/influences.ts` is now `curatedInfluences.ts`.
- 172 high-confidence reconciliation matches accepted (private).

### Known issues
- Hair, facial hair, skin tone, body type and gear are not drawn on the player: no layer art exists. Exact missing assets: `CREATOR_PLAN.md` section 12.
- Helmets and gloves cannot be chosen (branded art excluded).
- A confirmed player's look cannot be edited on screen yet.
- Fictional professionals now shape a player as strongly as curated ones. See the checkpoint question on this.
- GitHub still serves the pre-rewrite commits by id until GitHub Support purges them.
- The real names of the 64 curated influences are still shown; the fictional switch is one setting.

## 0.4.1 - 2026-11-25 - Data precautions; Hybrid Goalie; delete, Pick-Up choice, name entry; card pictures

155 tests.

### Added
- **PS18 Hybrid Goalie (Decision 62):** flat starting allocation; 7% faster development on six technique attributes; nothing slowed.
- **Stored players (Decision 63):** delete a created player, with an explicit confirmation; choose one for Pick-Up; ids are never reused; the limit of eight is a setting.
- **Name entry (Decision 64):** an on-screen keyboard for gamepad and mouse, a random-name button drawing on fictional name pools for twelve nationalities, and physical keyboard typing as before. Random names can be edited.
- **Card pictures (batch 16.10):** play style and starting archetype cards show their illustrations; influences show a silhouette.
- **Fictional fallback registry (Decision 61):** 240 invented professionals so the wider influence list works with no outside data.
- **Reconciliation, classified (Decision 65):** 208 high confidence, 224 for manual review, 6 rejected, 41 unresolved. Nothing is accepted until reviewed.
- `REPO_HISTORY_REWRITE.md`: backup, affected references and proposed commands. Not executed.

### Changed
- **The biographical file and everything generated from licence-unverified data are out of the repository tree** and git-ignored. The curated registry is built from its own file alone and no longer carries country, handedness, height, weight or outside ids.
- The real wider registry is loaded only by the development server from private data. Builds use the fictional fallback.

### Known issues
- **Older commits still contain the removed files** until the history rewrite is approved and run.
- The appearance work authorized in Decision 66 has not been started.
- Random names pick a nationality pool at random until the nationality step exists.
- Choosing a Pick-Up player records the choice; the skating prototype does not use a created player's ratings yet (on-ice work is gated).
- No dynasty careers exist, so career protection on delete is a tested hook with nothing to protect yet.
- Hybrid Goalie has no card picture in the package; batch 16.10 art has transparency and cropping issues (`CARD_ART_SPEC.md` section 9).
- A player made in v0.4.0 with a real wider-registry influence still loads, showing that influence as an unlisted professional.

## 0.4.0 - 2026-11-25 - Create a Player V1 (first build); the wider influence registry

145 tests. On the ice nothing changed.

### Added
- **Off-ice rendering profile (Decision 38):** off-ice screens draw at 960x540 and the ice stays 480x320, in one game. Whole-number scaling where the window allows; smaller windows shrink to fit with letterboxing.
- **Create a Player V1 (Decision 58)**, drawn with the batch 16.11 interface kit: Profile (name, position), Background, Influences (search across 8,662 people; one primary and two secondaries at 60 / 25 / 15), Play Style, Archetype, Review, Saved Players. Keyboard, mouse and gamepad. Open it from the menu or with `#creator`.
- **No re-roll.** Before confirmation the screen shows the range each attribute can start in and the range of its potential, updating as you browse choices. The player is rolled once, at confirmation, and kept. A draft stores choices only: no seed, no ratings.
- **Stored players:** up to 8 confirmed players kept in the browser, versioned, with tests. A save that cannot be read is set aside, not overwritten.
- **Starting archetypes** AR01 to AR07 in the game, offered by background and position (Decisions 54, 55).
- **Wider influence registry (Decision 53):** everyone in the biographical file is selectable. 830 skaters carry one mild leaning (finisher: offensive awareness; playmaker: passing); the rest are neutral and labelled limited data; goalies outside the curated ten are neutral. The 64 curated profiles are unchanged and listed first.
- **Reconciliation worklist** for the 479 unmerged statistics records, with suggested matches, and a decisions file the audit applies.

### Changed
- The earlier creator foundation screen is replaced by V1. Its re-roll button is gone on purpose.
- **Raw NHL statistics removed from the repository** and kept in a git-ignored folder (licence pending, Decision 53).

### Known issues
- Card pictures are labelled placeholders; the font is the temporary 5x7.
- Appearance, equipment, nationality, attribute icons and randomize are not built yet.
- Names accept letters, spaces, apostrophes and hyphens, 12 characters; there is no offensive-name filter. Gamepad cannot type a name.
- Stored players cannot be deleted in V1, and the limit of 8 is a proposed value.
- A determined player can still confirm several players and keep the best. Only a rule on which created player may enter a career can close that; it belongs to the career design.
- The bundle grew by about 300 kB for the wider registry.
- The title screen and menu are still in the 480x320 profile.
- PS18 Hybrid Goalie is proposed, not implemented.

## 0.3.2 - 2026-11-25 - Play style in the DNA engine; NHL statistics audit

Nothing visible in the game changed. 132 tests.

### Added
- **Play Style in player generation (Decision 48):** a chosen style takes 25% of the starting attribute spread, proportionally from the influences, inside the same budget. Natural ceilings are set from the influences alone and never move. A 20% faster-development setting is stored for progression. Both are settings in `DNA_CONFIG`.
- **Play style registry** (`src/dynasty/playStyles.ts`): the 17 proposed styles and their leanings as provisional data.
- **Player DNA version 2:** records the play style. Version 1 records are read as having none, with a tested migration; a player with no style generates exactly as before.
- **NHL statistics audit** (`npm run data:audit`): matches the delivered career statistics against the biographical file without ever merging on a name alone, and writes review files to `data/derived/`. Results in `INFLUENCE_ENGINE.md`.
- **Documents:** `CARD_ART_SPEC.md` (batch 16.10 card art), `REGISTRIES.md` section 3 rewritten for review, Decisions 47 to 52 and P28.

### Known issues
- The creator screen does not offer a play style yet (Creator V1, Play Style tab).
- Generated influence profiles are not active, by ruling. The dataset supports one tendency for skaters and none for goalies; see the recommendation in `INFLUENCE_ENGINE.md` section 8.
- The dataset's licence is unknown. Raw files are for internal development only.
- 479 statistics records are unmerged pending a person's decision.
- Creator V1 (960x540 off-ice profile, interface kit, appearance) has not been started.

## 0.3.1 - 2026-11-25 - Locker room art (fit test)

Ten more packages (batches 15.01 to 15.10) ingested: 16,577 assets from 80 packages, 0 errors. Nothing in play changed.

### Added (developer only)
- **Locker room fit test**, opened from the Arena Asset Lab or with `#locker-room`: one room assembled from the supplied floor, walls, doorway, lockers, benches, gear, whiteboard and trophy cabinet, with ten people in it.
- Five moods that play every supplied animation: getting dressed, beers, after a win, after a loss, team talk (coach and captain). Blue and red colour sets. A labelled sample-trophy toggle to check the cabinet slots.
- Ingest: a `locker` category for batch 15.

### Known issues
- It is a fit test, not a place in the game: nothing reads or changes game state, and the lifestyle locations are not authorized.
- No south-east wall corner was supplied; the south-west corner is mirrored.
- The design has captains and managers but no coach. `ARENA.md` A28.
- Players are baked blue or red and do not reflect a created player's appearance. Green and neutral lockers have no matching players or benches.
- The trophy cabinet is empty by design: it will be filled from career history only.

## 0.3.0 - 2026-11-25 - Track B begins: menu, Hockey Influences, Player DNA, creator foundation

First career-side release, authorized by Decision 34. Track A (the hockey match) is still gated on the skating checkpoint; nothing on the ice changed except the nets (below).

### Added
- **Main menu:** Pick-Up, League Dynasty, Create, Leaderboard, Options. Pick-Up opens the skating prototype; Create opens the player creator; League Dynasty and Leaderboard say they are not built. Options holds the credits until there are settings.
- **Hockey Influences registry:** 64 curated professionals (40 forwards, 14 defencemen, 10 goalies) with hand-written style profiles in `data/influences/curated.tsv`. Position, birth year, country, shooting side, height and weight come from the supplied reference file at build time. Ids are neutral ("F07"); every display name can be replaced by a fictional alias.
- **Player attributes:** the 21 skater attributes from the brief and a proposed goalie set of 17; current ability, potential, temporary modifiers and permanent changes are separate.
- **Player DNA:** one seed, a position, a hockey background, one primary and up to two secondary influences produce starting ratings, natural potential, strengths, weaknesses and tendencies. Background sets level and experience; influences move ability around without adding any. The same choices and seed always give the same player. DNA serializes with a version number.
- **Create a Player (foundation):** choose position, background and influences, re-roll, and see every attribute as now-against-potential. Keyboard and gamepad.
- 18 new automated tests (124 in all): registry soundness, determinism, range and balance checks over thousands of generated players, save round trip, module boundaries.

### Changed
- **Goals (Decision 34):** the gameplay net keeps its size and the goal art is being redrawn to fit it (`ART_BRIEF.md` section 10). The standard arena shows stand-in nets again, at the size the puck hits; the batch 11 goals and their goal states are in the new "Goal art fit test" arena only. The net ripple on a goal is therefore off in play until redrawn art arrives; the goal lamp and crowd celebration still fire.
- **Stands (Decision 34):** three seating tiers a side is the approved look; no longer reported as a fit problem.

### Known issues
- The creator is a foundation: no name, appearance, gear, nationality or jersey number, and nothing is saved. The player you make lasts until the page closes.
- With 54 skater influences, choosing one by stepping left and right is slow. A proper picker comes with the full creator.
- Every balancing number (background levels, influence strength, talent spread) is a proposal awaiting your review.
- Four of the ten hockey backgrounds cannot apply to an 18-year-old and are not offered in the creator (`EXPANSION_PLAN.md` Q24).
- No fictional aliases are written yet: real names cannot be switched off until all 64 exist.

## 0.2.5 - 2026-11-25 - Arena equipment (Lab tests)

Eight more packages (batches 14.01 to 14.08) ingested: 12,436 assets from 70 packages, 0 errors. Nothing in this release changes what you see in play: every piece in batch 14 waits on a system that does not exist yet, or on room the world does not have. No gameplay physics changed.

### Added (Arena Asset Lab only)
- Run resurfacer: the supplied ice resurfacer drives the sheet in lanes, lays its trail, and cleans the ice wear under it.
- Debris test: one of each debris piece on the ice, above the markings and below the skaters.
- Light pools test: the supplied soft glow under two rows of lights.
- Scoreboard test: all four states, pinned to the screen, with sample numbers in the manifest's score, clock and period fields.
- Ingest: tile lists under any manifest key.

### Known issues
- The resurfacer garage does not fit: it is 96 px deep and there are 55 px beside the boards. The resurfacer is 28 px wide and the doors open 24 px. `ARENA.md` A24.
- Banners, retired jerseys, arena signs and light fixtures are registered but not placed: there are no walls, rafters or beams outside the ice, and banners and jerseys must come from real dynasty records. `ARENA.md` A25, A27.
- The scoreboard's penalty timers need a 3x5 font the game does not have; those two fields are left empty. `ARENA.md` A26.
- The resurfacer does not reach into the rounded corners: about a tenth of the sheet keeps its wear after a pass.
- The scoreboard and one sponsor panel name the arena "The Ice Barn". No arena name has been approved. `ARENA.md` A26.

## 0.2.4 - 2026-11-25 - Stands, crowd and goal lamps

Fifteen more packages (batches 13.01 to 13.15) ingested: 9,610 assets from 62 packages, 0 errors. No gameplay physics changed.

### Added
- Seating down the west and east sides, outside the glass and in step with the board modules, with stairs every fifth module and a gap wherever a bench, penalty box or the timekeeper stands.
- A seated crowd: 68 fans in 120 visible seats (55% house). Who sits where comes from a seeded stream, so the crowd is the same every time and a fuller house only adds people.
- In play: a fan somewhere takes a sip every few seconds, and on a goal the lamp behind that net flashes for three seconds while the crowd plays the goal celebration.
- Arena Asset Lab: sit, stand, fans cheer, goal, bang glass (front row only), drink, heckle, goal lamps, and a readout of seats on screen, seats taken and seats that fall outside the world.
- Ingest: manifests that list animations under `sequences`; the registry is written compactly and single tiles no longer carry a hash. The game loads 184 files for 9,610 assets.

### Known issues
- Only three of the four seating tiers fit. The world is 480 px wide, the same as the screen, and the outer tier of each side falls outside it. `ARENA.md` A20.
- No seating art exists for the ends or corners, so the stand-in backdrop still shows there. `ARENA.md` A20.
- With no teams yet the whole building celebrates every goal. `ARENA.md` A21.
- The goal lamps are squeezed against the top and bottom edge of the world: there is no room beyond the end glass. `ARENA.md` A21.
- Registered but not placed: railings, aisles, tunnels, departing fans, columns and beams, sign holders, the beacon and siren fixtures. `ARENA.md` A22.
- One supplied sign reads "USA", a real place. `ARENA.md` A23.
- The registry is 2.5 MB of JSON (about 200 KB compressed), read once at start.

## 0.2.3 - 2026-11-25 - Benches, penalty boxes and doors

Ten more packages (batches 12.01 to 12.10) ingested: 4,327 assets from 47 packages, 0 errors. No gameplay physics changed.

### Added
- Home bench (west) and away bench (east) at centre ice, a penalty box south of each, and the timekeeper booth beside the east penalty box, all standing against the outside edge of the side boards and drawn behind the boards and glass.
- Six seated players on each bench, drawn between the bench's seating and enclosure layers.
- Animated doors (12.09) at every bench and penalty-box door, closed in play. They replace the static 10.12 gates at the same anchor; the free-standing gates proposed in v0.2.1 are gone.
- Arena Asset Lab: bench buttons (empty, seated, standing, cheer, groan), open and close doors, and a footprint report (off the ice, on screen, no overlaps, every door on a whole board module).
- Ingest: any file a manifest gives an atlas rectangle for is now served from the batch atlas rather than loaded on its own. The game loads 133 files for 4,327 assets.

### Known issues
- Every placement is my proposal: the packages call positions, anchors and spacing provisional. `ARENA.md` A16.
- Bench players wear placeholder blue and red. No team colours are approved. `ARENA.md` A17.
- Cheer and groan play only in the Lab: there are no teams to cheer for yet. Bench equipment (12.10) is registered but not placed, because the package gives no positions. `ARENA.md` A18.
- An open door shows the dark backdrop through the board opening: no threshold or floor art covers that strip. Doors stay closed in play.
- The west timekeeper booth is not used.

## 0.2.2 - 2026-11-25 - Goal nets

Ten more packages (batches 11.01 to 11.10) ingested: 3,157 assets from 37 packages, 0 errors. No gameplay physics changed: the net the puck collides with and the scoring test are exactly as before.

### Added
- Supplied north and south goals replace the stand-in nets, placed by their manifest mouth anchors on the goal lines and depth-sorted against the skater.
- Net ripple plays once on the scored net when the sim reports a goal. Visual only.
- Arena Asset Lab: goal state buttons (rest, scored, net ripple, bottle off, dislodged) and a goal fit readout comparing the drawn goal with the physics net.
- Ingest: animation batches. Single frame files are checked against their strip and filed as `frame` (not loaded separately); per-tile notes are summarised per batch; a `previewOnly` entry may be a single name.

### Changed
- The practice sheet arena keeps the stand-in nets, which are drawn at the size of the physics net, for comparison.

### Known issues
- The supplied goals are larger than the gameplay net: 37 px between the posts against a 24 px physics mouth, and about 25 px deep against 10 px. A puck can pass through the drawn posts' outer edges and net. Needs a ruling: `ARENA.md` A13.
- Scored, bottle knock-off and dislodged goal art is shown only in the Lab. No bottle or dislodged-net mechanic exists or is authorized.
- The registry is now 1.2 MB of JSON (3,157 entries), loaded once at start.
- Curved corner glass, benches, penalty boxes, stands, spectators and equipment are still missing.

## 0.2.1 - 2026-11-25 - Boards, glass, gates and sponsor panels

Thirteen more packages (batches 10.02 to 10.14) dropped into `art/packages/` and ingested with the same pipeline: 991 assets from 27 packages, 0 errors.

### Added
- Supplied straight boards on all four sides (east, north and south join west); the south boards are a foreground layer.
- Glass panes and support posts along every straight run, each pane with its own damage state (intact, cracked, shattered, missing). Visual only.
- Player gates that replace whole side-board modules, closed or open; glass is removed over an open gate.
- Sponsor panels on the end boards, clipped to the board face.
- "Corner art fit test" arena and a glass damage test in the Arena Asset Lab.
- Ingest: new folders (`boards/corners`, `boards/gates`, `boards/ads`, `boards/kickplates`, `glass`), multi-asset manifests, and an "unfit" slot status for art that arrived but cannot be used as drawn.
- Identical files now share one texture; the game loads 76 files for 991 assets.

### Changed
- Stand-in boards are drawn only in the corners, where no supplied art fits.
- The east boards are the supplied module, no longer a mirrored west module.

### Known issues
- The supplied corner boards do not fit the rink's corner radius and are not used outside the fit test. See `ARENA.md` A8.
- Curved corner glass, nets, benches, penalty boxes, stands, spectators and equipment are still missing.

## 0.2.0 - 2026-11-25 - Modular arena and Arena Asset Lab

Scope: integration of supplied arena art only. No gameplay physics changed; the simulation and its tests are untouched.

### Added
- **Asset pipeline:** `npm run assets:ingest` reads `art/packages/BLH_Batch_*.zip`, validates every PNG, files it under `public/assets/arena/` with its original name and bytes, and writes a central registry with a list of missing art slots. 201 assets from 14 packages registered, 0 errors.
- **Modular arena renderer** (`src/match/view/arena/`): the rink is assembled from 8x8 tile layers and independent sprites in twelve switchable layers, clipped to the ice outline, driven by an arena configuration. Three configurations: standard, supplied art only, practice sheet.
- **Supplied art in the game:** ice surface, scratches, light reflections, centre line, blue lines, goal lines, faceoff circles, dots and hash marks, centre circle, both creases, referee crease, centre-ice logo and west boards.
- **Cosmetic ice wear** that follows the skater and clears on resurfacing.
- **Arena Asset Lab** (press L on the title screen, or load with `#arena-lab`): rink preview, configuration selector, layer switches, tile grid, collision overlay, alignment guides, goal alignment tests, logo replacement test, wear control, art slots, asset browser, ingestion report.
- `ARENA.md`, screenshots in `docs/arena/`, 24 new tests (76 total).

### Changed
- Default camera tilt 0.78 to 0.74, to agree with the proportions of the supplied circles (open decision; slider unchanged).
- Code-drawn ice and markings removed. Code-drawn boards, stands and nets remain only as labeled stand-ins for art not yet supplied.

### Known issues
- Faceoff and centre circles are supplied at about a quarter of the rink's scale and are shown at 4x, so they look blockier than the rest. See `ARENA.md` A1.
- East boards are the west module mirrored (provisional). End boards, corners, glass, nets, benches, stands and spectators are stand-ins or absent until batches 10 to 14 arrive.
- Supplied side boards and stand-in corner boards do not match where they meet.

## 0.1.2 - 2026-11-25 - Supplied skater art

### Added
- The skater uses the creative director's supplied sprite sheet (art batch 01), processed to game resolution by `scripts/art/process_skater.py` into `public/assets/skater_base.png` (10 poses x 5 directions, 48x48 cells, feet-aligned, hard-edged, 28 colors).
- Pose selection: stride cycle, glide, brake, wind-up, shot. West-side directions mirror the east-side rows.
- Art batch 01 filed under `art/source/generated-batch-01/` (21 unique files; 11 duplicate uploads dropped). Review and gap list in `ASSET_MANIFEST.md`.
- Design: referee knock-out mechanic recorded (`GAME_DESIGN.md`, `DECISIONS.md` #26). Not implemented; it belongs with penalties in Milestone 2.

### Removed
- Code-drawn temporary skater.

### Known issues
- The carried puck follows the simulated stick blade, which does not line up exactly with the drawn stick in every direction.
- Feet alignment between frames is automatic and wobbles by a pixel or two in places.
- Mirrored directions flip the stick hand.
- Rink, nets, puck and font are still temporary code-drawn art.

## 0.1.1 - 2026-11-25 - Angled overhead camera

Requested by the creative director after playing v0.1.0. View-only change: the skating simulation and its tests are untouched.

### Changed
- Camera is now an angled overhead (three-quarter) view. The ice is foreshortened vertically; boards and nets have height; the near boards and nets draw in front of the skater.
- Temporary skater is an upright figure (48x48 cell, feet-anchored) in eight directions, replacing the top-down marker.
- Depth sorting by screen position.

### Added
- `cameraTilt` tuning value and slider (0.6 to 1.0, default 0.78). 1.0 is the old straight-down view. Changing it redraws the rink and restarts the prototype scene.
- `src/match/view/projection.ts` and projection tests (47 tests total).
- Rink layout templates regenerated for the tilted view; `ART_BRIEF.md` updated to match.

### Known issues
- Moving the tilt slider resets the skater and puck to centre ice.
- The puck has no height yet, so shots stay on the ice.

## 0.1.0 - 2026-11-25 - Milestone 0 and skating prototype

Checkpoint: awaiting creative approval. Nothing beyond this is authorized.

### Added
- Repository scaffold: TypeScript (strict), Phaser 3.90.0, Vite, Vitest, GitHub Actions CI.
- Project knowledge base: `GAME_DESIGN.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `DECISIONS.md`, `BACKLOG.md`, `ASSET_MANIFEST.md`, `CLAUDE.md`, `README.md`.
- Title screen: the supplied menu-free title art at full resolution behind a transparent, integer-scaled game canvas.
- Interactive main menu (keyboard, mouse, controller): New Career, Continue Career, Exhibition, Multiplayer, Options, Credits. Unbuilt modes show Coming Soon. Credits screen works.
- Skating prototype (Exhibition): one skater, one puck, vertical NHL-proportioned rink, scrolling camera that always keeps the skater on screen.
- Skating model: eight-direction input, acceleration, momentum, braking against travel, gliding, carving turns, board collisions including rounded corners.
- Puck: pickup on the stick blade, wind-up shots, friction, board rebounds, two nets with a goal counter.
- Keyboard and standard-mapping gamepad support.
- Developer tuning panel (backquote): max speed, acceleration, deceleration, turning responsiveness, ice friction, puck friction, pickup radius, shot velocity, board restitution, camera follow, camera look-ahead. Live, persisted per browser, with reset and copy.
- Temporary code-drawn rink, skater, puck and 5x7 pixel font for the style test.
- Seeded RNG with named streams (`src/core/rng.ts`) for later simulation work.
- Static marketing website in `site/` with the game embedded under `/play/`.
- 43 automated tests: RNG determinism, skating physics, boards, possession and shooting, goals, sim determinism, camera, font data, integer scaling, module boundaries.

### Known issues
- Temporary skater sprite is rough: no stop, shot or skate-cycle animation beyond two frames.
- No sound.
- The puck can be carried into the net mouth on the blade without counting as a goal; only a loose puck scores.
- Gamepad support was verified by code path and tests only, not with a physical controller.
- Window smaller than 480x320 is not supported (desktop first).
