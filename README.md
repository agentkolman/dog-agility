# Fast & Clean

A dog agility game. You are the dog, running an AKC-style Master Standard course of 20 obstacles in an indoor show arena.

## Play

```bash
./play.sh
```

This opens `dist/index.html` in Chrome. The game is that one file: it needs no internet, server, install or sound.
`play.sh` tells Chrome to draw 3D on the processor, which it needs on a machine with no graphics card.
If you have a graphics card, use `./play.sh --gpu`, or just open `dist/index.html`.

To move the game to another machine, copy `play.sh` and the `dist` folder.

## Controls

| Key | What the dog does |
| --- | --- |
| Left, Right | Turn. A tap nudges, a hold builds to a full turn. |
| Up | Drive: run faster than the trained pace. This also raises excitement. |
| Down | Collect: shorten stride, then stop, then back up. |
| Space | Take off. |
| C | Change camera (chase, dog's eye, TV) |
| R | Restart |
| Esc | Pause |

The driving keys can be changed in Settings.

With no keys held, the dog runs at its trained pace and does its own footwork on the contacts and in the weave poles.
Steering, pace and take-off timing are yours. Nothing goes wrong at random: every fault comes from what you did, and the game says what it was.

## Rules

Jump heights, obstacle sizes, spacing, course times and faults follow the AKC agility regulations (January 2024 edition with the 2026 supplement).
A qualifying round needs a score of 100. You can finish the round after a disqualifying fault, as in a real trial.
There is no pause table: Master Standard no longer allows one.

Two things are invented: the dogs' speed and power figures, which are tuned to give believable times, and the rival dogs and their results.

## Change it

Needs Node 22.18 or later.

```bash
npm install
```

```bash
npm run build
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Live version while editing |
| `npm test` | Physics, judging and full-course tests |
| `npm run typecheck` | Type check |
| `node scripts/human.ts` | Difficulty check: simulated keyboard players at three skill levels |
| `node scripts/play.mjs <folder>` | Plays the built file in Chrome and saves screenshots to the folder |

The rules, physics and dog behavior are in `src/sim` and run without any graphics. Drawing is in `src/render`, menus in `src/ui`.
To tune a dog, edit `src/sim/breeds.ts`. The course is the `COURSE` list in `src/sim/course.ts`.

## License

The game's own code is under the [MIT License](LICENSE).
The built file also includes three.js, Rapier and the Barlow fonts, each under its own license: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
