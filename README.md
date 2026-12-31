# VeloRush

A 3D toy-car combat race in the browser. Up to seven little cars race through a giant house, a jungle, a canyon, a neon city and a stunt arena, with loops, jumps, shortcuts, power-ups to pick up and a villain on every track.

Everything is made in code: models, textures, music and sounds. There are no asset files to download.

## Run it

Needs [Node.js](https://nodejs.org) 20.19 or newer, or 22.12 or newer.

```
npm install
npm run dev
```

Open http://localhost:5173. For a production version:

```
npm run build
npm run preview
```

`dist/` can be hosted on any static web server.

## Modes

- **Championship**: four cups, scored over several races. Finish in the top 3 overall to open the next cup.
- **Quick Race**: any track you own, 1 to 6 rivals, 1, 2, 3 or 5 laps, four difficulties.
- **Time Trial**: just you and the clock, with split times.
- **Practice**: drive for as long as you like.

## Controls

| Action | Keyboard |
| --- | --- |
| Accelerate | W or up arrow |
| Brake and reverse | S or down arrow |
| Steer | A / D or left / right arrow |
| Drift | Space |
| Turbo | Shift |
| Use power-up | E |
| Back to the track | R |
| Change camera | C |
| Mute | M |
| Pause | Escape or P |

Phones and tablets get on-screen buttons and always play in landscape. If the phone is held upright the game turns on its side, even when the phone's rotation is locked. Settings has two more choices for them:

- **Steering**: buttons, or tilt. With tilt you lean the device left or right. It needs a motion sensor and a secure (https) address, and iPhones and iPads ask for permission first. On your own Wi-Fi, `npm run dev -- --host` prints a secure address for this when `.cert` holds a `key.pem` and `cert.pem`; the browser warns about the home-made certificate the first time.
- **Accelerate**: by hand, or automatic for one-thumb driving.

## Tracks

| Track | Price | Villain |
| --- | --- | --- |
| Living Room | Free | Robot vacuum |
| Kitchen | Free | Toaster |
| Jungle Canopy | 300 | Giant spider |
| Desert Canyon | 600 | Sand worm |
| Neon City | 900 | Rogue drone |
| Stunt Arena | 1,500 | Giant hammer |

Finishing a cup race on a track opens it in the other modes for free. Hit a villain with a power-up to stun it and earn 15 coins.

## Power-ups

Drive through a box to carry one.

| Power-up | What it does |
| --- | --- |
| Turbo Blast | A burst of speed |
| EMP Pulse | Jams every car nearby |
| Paint Splash | Splashes the car ahead |
| Foam Launcher | A dart that follows the car ahead |
| Bubble Shield | Protection for up to 7 seconds |
| Magnetic Field | Pulls in coins for 8 seconds |
| Ghost Mode | Drive through trouble for 5 seconds |
| Confetti Burst | Knocks back cars close to you |
| Decoy Car | A fake car that draws attacks |
| Repair Boost | Full durability, and clears any effects |

Hitting a car hard from behind wrecks it, and rivals can do it to you. A wrecked car is back after about two seconds.

## Garage

Seven cars, nine paints, four extras, and five upgrades (engine, turbo, handling, grip, durability) with 10 levels each. Coins come from finishing places, coins on the track, stunts, takedowns and a goal set for each race.

Progress is saved in the browser's `localStorage` under `tiny-ride-save-v1`. Clearing the site's data resets the game.

## Code

| File | What it does |
| --- | --- |
| `src/main.js` | Game states, main loop, links race events to sound and effects |
| `src/tracks.js`, `src/track.js` | The six circuits, and turning them into driveable tracks and shortcuts |
| `src/race.js` | Driving, collisions, wrecks, laps and positions |
| `src/drivers.js` | Difficulties and rival personalities |
| `src/powerups.js`, `src/pickups.js` | What power-ups do, and how pickups look |
| `src/stunts.js` | Stunt scoring and combos |
| `src/villain.js`, `src/villainModels.js` | The six villains |
| `src/vehicles.js`, `src/cars.js` | Car stats, paints and extras, and car models |
| `src/progression.js`, `src/storage.js` | Cups, goals, rewards, prices and saved progress |
| `src/scene.js`, `src/camera.js`, `src/cutaway.js` | Renderer, race and garage scenes, cameras, seeing the car through things in the way |
| `src/circuit.js`, `src/rooms.js`, `src/worlds.js`, `src/models.js` | Track surface and scenery |
| `src/effects.js`, `src/audio.js` | Particles, sounds and music |
| `src/physics.js` | cannon-es world for loose blocks and dominoes |
| `src/ui.js`, `src/screens.js`, `src/hud.js`, `src/icons.js` | Menus and race display |
| `src/controls.js`, `src/tilt.js`, `src/orientation.js` | Keyboard, touch and tilt input, landscape on phones and tablets |

Cars are not rigid bodies. They move along the track in its own coordinates (distance, side, height), which keeps the loops and jumps reliable. Built with Three.js, cannon-es and Vite.
