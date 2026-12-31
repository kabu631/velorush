import { Vector3 } from 'three';
import { GameAudio, SONGS } from './audio.js';
import { CAMERAS } from './camera.js';
import { Controls } from './controls.js';
import { DIFFICULTIES } from './drivers.js';
import { Effects } from './effects.js';
import { clock } from './icons.js';
import { goLandscape, keepLandscape } from './orientation.js';
import { Physics } from './physics.js';
import { cupById, CUP_POINTS, CUPS, cupOpen, freshCup, OBJECTIVES, rewards, standings, TAKEDOWN_COINS } from './progression.js';
import { Race } from './race.js';
import { GameScene, GarageView, Stage } from './scene.js';
import { Save } from './storage.js';
import { Tilt } from './tilt.js';
import { Track } from './track.js';
import { TRACKS } from './tracks.js';
import { UI } from './ui.js';
import { vehicleById } from './vehicles.js';

/** MENU -> COUNTDOWN -> RACING -> FINISHED -> COUNTDOWN (another race) or MENU */
export const State = Object.freeze({ MENU: 'MENU', COUNTDOWN: 'COUNTDOWN', RACING: 'RACING', FINISHED: 'FINISHED' });

const COUNTDOWN = 5.2;                                 // the last three seconds are counted
const RESULTS_DELAY = 2.4;
const HEARING = 90;                                    // metres at which another car's bang fades out
const VILLAIN_COINS = 15;

/** What the player sees when a villain turns up, by plan, and when something gets them. */
const VILLAIN_TEXT = {
  vacuum: { chase: 'Vacuum behind you!', block: 'Vacuum ahead!' },
  toaster: { lob: 'Toaster! Watch the sky!', skid: 'Sliding toast ahead!' },
  spider: { strike: 'Spider overhead! Dodge the webs!', block: 'Spider on the road!' },
  worm: { strike: 'Sand Worm! Dodge the boulders!', block: 'Sand Worm across the road!' },
  drone: { strike: 'Rogue drone! Dodge the bolts!', block: 'Drone blocking the road!' },
  hammer: { strike: 'Hammer time! Dodge it!', block: 'Hammer on the road!' },
};
const CAUGHT = {
  vacuum: 'Swallowed!', toaster: 'Flattened by the toaster!', splat: 'Splat!', toast: 'Butter side down!',
  spider: 'Spider bite!', web: 'Stuck in a web!', worm: 'Eaten by the worm!', boulder: 'Bouldered!', rock: 'Rocked!',
  drone: 'Zapped by the drone!', bolt: 'Struck by a bolt!', hammer: 'Hammered!', slam: 'Hammered!',
};
const VERB = { ram: 'Rammed', foam: 'Foamed', emp: 'Fried', confetti: 'Popped', decoy: 'Fooled', paint: 'Painted' };
const COLORS = { paint: [0xff3fa4, 0x35d3f0, 0xffd32e, 0x7ad62e], foam: [0xff7a1f, 0x2f7fe0, 0xfff6e4] };

class Game {
  constructor() {
    this.save = new Save();
    const { settings } = this.save;
    this.audio = new GameAudio(settings);
    const app = document.getElementById('app');
    keepLandscape(app);
    this.tilt = new Tilt(() => app.classList.contains('turned'));
    this.stage = new Stage(document.getElementById('game'));
    this.stage.setQuality(settings.quality);
    this.tracks = TRACKS.map((def) => new Track(def));
    this.worlds = new Map();
    this.ui = new UI(document.getElementById('ui'), this.save, this.tracks, this._actions());
    this.hud = this.ui.hud;
    this.controls = new Controls({
      isDriving: () => (this.state === State.RACING || this.state === State.COUNTDOWN) && !this.paused,
      auto: () => this.save.settings.auto,
      tilt: () => this.tilt.steer,
      onPower: () => { if (this.state === State.RACING && !this.paused) this.race.activate(this.race.player); },
      onRecover: () => { if (this.state === State.RACING && !this.paused) this.race.recover(this.race.player); },
      onCamera: () => { if (this.state !== State.MENU && !this.paused) this.nextCamera(); },
      onMute: () => this.setSound(settings.muted),
      onPause: () => this.escape(),
      onGesture: () => this.audio.unlock(),
    });
    for (const pad of this.hud.pads) this.controls.bindButton(pad, pad.dataset.pad);

    this.a = new Vector3();
    this.b = new Vector3();
    this.ui.applySettings(settings);
    this.selectTrack(this.save.track);
    this.enterMenu();
    this.last = performance.now();
    this.frame = this.frame.bind(this);
    requestAnimationFrame(this.frame);
  }

  // --- What buttons do ---------------------------------------------------------------------

  _actions() {
    const { save } = this;
    const redraw = () => this.ui.draw();
    const pick = (values) => { Object.assign(this.ui.view.garage, values); this._preview(); redraw(); };
    return {
      click: () => { this.audio.unlock(); this.audio.click(); },
      opened: (screen) => this._opened(screen),
      play: () => (save.cup ? this.raceCup() : this.startSession('quick', save.track)),
      race: (mode) => this.startSession(mode, this.ui.view.track),
      track: (id) => {
        this.ui.view.track = id;
        if (save.has('tracks', id)) save.set({ track: id });
        redraw();
        this.selectTrack(id);
        this._lineUp();
      },
      rivals: (n) => { save.set({ quick: { ...save.quick, rivals: Number(n) } }); redraw(); },
      laps: (n) => { save.set({ quick: { ...save.quick, laps: Number(n) } }); redraw(); },
      difficulty: (d) => { save.set({ quick: { ...save.quick, difficulty: d } }); redraw(); },
      buy: (shelf, id) => this.buy(shelf, id),
      cups: () => { this.enterMenu(); this.ui.only('home', 'cups'); },
      'cup-start': (id) => { save.set({ cup: freshCup(id) }); this.raceCup(); },
      'cup-next': () => this.raceCup(),

      tab: (tab) => pick({ tab }),
      'show-car': (id) => pick({ vehicle: id, paint: save.paint[id] }),
      'show-paint': (id) => {
        if (save.has('paints', id) && save.has('vehicles', this.ui.view.garage.vehicle)) save.set({ paint: { ...save.paint, [this.ui.view.garage.vehicle]: id } });
        pick({ paint: id });
      },
      'show-extra': (id) => { if (save.has('extras', id)) save.set({ extra: id }); pick({ extra: id }); },
      drive: (id) => { save.set({ vehicle: id }); this.audio.buy(); redraw(); },
      upgrade: (key) => this.upgrade(key),

      sound: (v) => this.setSound(v === 'on'),
      camera: (mode) => this.setCamera(mode),
      quality: (quality) => this.setQuality(quality),
      steering: (v) => { this.setSteering(v); redraw(); },
      auto: (v) => { save.configure({ auto: v === 'on' }); this.ui.applySettings(save.settings); redraw(); },
      slide: (key, value) => { save.configure({ [key]: value }); this.audio.set(save.settings); },
      mute: () => this.setSound(save.settings.muted),
      'camera-next': () => this.nextCamera(),

      pause: () => this.pause(),
      resume: () => this.resume(),
      restart: () => this.restart(),
      next: () => this.next(),
      'to-garage': () => { this.enterMenu(); this.ui.only('home', 'garage'); },
      menu: () => this.enterMenu(),
    };
  }

  /** The garage has its own scene; other menus show the track. */
  _opened(screen) {
    const garage = screen === 'garage';
    if (garage) {
      const { save } = this;
      this.garage ||= new GarageView(this.stage.environment);
      if (this.stage.view !== this.garage) {
        Object.assign(this.ui.view.garage, { tab: 'cars', vehicle: save.vehicle, paint: save.paint[save.vehicle], extra: save.extra });
        this._preview();
        this.stage.show(this.garage);
      }
    } else if (this.view && this.stage.view !== this.view) {
      this.stage.show(this.view);
      if (this.state === State.MENU) this._lineUp();
    }
    // Back on the main menu, a track that is still locked is no longer on show.
    if (screen === 'home' && this.view && this.track.def.id !== this.save.track) {
      this.ui.view.track = this.save.track;
      this.selectTrack(this.save.track);
      this._lineUp();
    }
  }

  _preview() {
    const { vehicle, paint, extra } = this.ui.view.garage;
    this.garage?.show(this.save.look({ vehicle, paint, extra }));
  }

  buy(shelf, id) {
    const { save, ui } = this;
    if (!save.purchase(shelf, id)) return;
    this.audio.buy();
    const { garage } = ui.view;
    if (shelf === 'vehicles') save.set({ vehicle: id });
    if (shelf === 'paints') save.set({ paint: { ...save.paint, [garage.vehicle]: id } });
    if (shelf === 'extras') save.set({ extra: id });
    if (shelf === 'tracks') save.set({ track: id });
    ui.draw();
  }

  upgrade(key) {
    if (!this.save.upgrade(key)) return;
    this.audio.buy();
    this.ui.view.garage.flash = key;
    this.ui.draw();
    this.ui.view.garage.flash = null;
  }

  setSound(on) {
    this.save.configure({ muted: !on });
    this.audio.set(this.save.settings);
    this.ui.applySettings(this.save.settings);
    if (this.ui.current === 'settings') this.ui.draw();
  }

  setCamera(mode) {
    this.save.configure({ camera: mode });
    this.view.chase.mode = mode;
    if (this.ui.current === 'settings') this.ui.draw();
  }

  nextCamera() {
    const modes = Object.keys(CAMERAS);
    const mode = modes[(modes.indexOf(this.save.settings.camera) + 1) % modes.length];
    this.setCamera(mode);
    this.hud.call(`${CAMERAS[mode]} camera`);
  }

  setQuality(quality) {
    this.save.configure({ quality });
    this.stage.setQuality(quality);
    // Turning shadows on or off needs every shader rebuilt.
    for (const view of [this.garage, ...[...this.worlds.values()].map((w) => w.view)]) {
      view?.scene.traverse((o) => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; });
    }
    this.ui.draw();
  }

  /** Escape: back out of a menu, or pause and carry on. */
  escape() {
    if (this.ui.back()) this.audio.click();
    else if (this.paused) this.resume();
    else this.pause();
  }

  // --- Tracks ------------------------------------------------------------------------------

  /** Builds a track's race and scene the first time it is chosen, then keeps them. */
  _world(id) {
    if (!this.worlds.has(id)) {
      const track = this.tracks.find((t) => t.def.id === id);
      const race = new Race(track, this._events());
      const physics = new Physics(race);
      physics.onKnock = (racer, body) => this.onKnock(racer, body);
      const view = new GameScene(race, physics, this.stage.environment);
      this.worlds.set(id, { track, race, physics, view, effects: new Effects(view.scene, view.camera) });
    }
    return this.worlds.get(id);
  }

  selectTrack(id) {
    if (this.track?.def.id === id) return;
    Object.assign(this, this._world(id));
    this.stage.show(this.view);
  }

  // --- States ------------------------------------------------------------------------------

  setState(state) {
    this.state = state;
    this.ui.setState(state);
  }

  /** Puts the cars on the grid with the player's current car. */
  _lineUp(config = {}) {
    const { save, race } = this;
    this.paused = false;
    this.picked = 0;
    this.collected = 0;
    this.resultsIn = null;
    this.trail = 0;
    this.log = { wrecks: 0, drifts: 0 };
    this.splits = [];
    const look = save.look();
    Object.assign(race.player.info, look);
    race.reset({ vehicle: vehicleById(save.vehicle), levels: save.levels, ...config });
    this.view.setPlayer(look);
    this.view.chase.mode = save.settings.camera;
    this.view.chase.fresh = true;
    this.physics.reset();
    this.effects.clear();
    this.controls.releaseAll();
  }

  enterMenu() {
    this._bank();
    this.setState(State.MENU);
    this.selectTrack(this.save.track);
    this.ui.view.track = this.save.track;
    this._lineUp();
    this.audio.play(SONGS.menu);
    this.ui.only('home');
  }

  /** 'buttons' or 'tilt'. The steering buttons stay until the sensor really answers. */
  async setSteering(steering) {
    this.save.configure({ steering });
    this.ui.view.tiltNote = '';
    const problem = steering === 'tilt' ? await this.tilt.start() : this.tilt.stop();
    if (this.save.settings.steering !== steering) { this.tilt.stop(); return; }   // changed again meanwhile
    if (problem) {
      this.tilt.stop();
      this.save.configure({ steering: 'buttons' });
      this.ui.view.tiltNote = problem;
    }
    this.ui.root.classList.toggle('tilting', this.tilt.live);
    if (this.ui.current === 'settings') this.ui.draw();
  }

  /** mode: 'quick', 'trial', 'practice' or 'cup'. */
  startSession(mode, id) {
    if (this.save.settings.steering === 'tilt' && !this.tilt.live) this.setSteering('tilt');
    goLandscape();
    const { save } = this;
    const config = {
      quick: { mode: 'race', ...save.quick },
      trial: { mode: 'trial', laps: 3 },
      practice: { mode: 'practice' },
      cup: save.cup && { mode: 'race', rivals: 6, laps: cupById(save.cup.id).laps, difficulty: cupById(save.cup.id).difficulty },
    }[mode];
    const goals = OBJECTIVES.filter((o) => !o.rivals || config.rivals >= o.rivals);
    this.session = {
      mode, track: id, config,
      cup: mode === 'cup' ? structuredClone(save.cup) : null,         // as it stood before this race
      objective: config.mode === 'race' ? goals[Math.floor(Math.random() * goals.length)] : null,
    };
    this._startRace();
  }

  raceCup() {
    const { cup } = this.save;
    this.startSession('cup', cupById(cup.id).tracks[cup.race]);
  }

  _startRace() {
    this._bank();
    const { mode, track, config, objective, cup } = this.session;
    this.selectTrack(track);
    this._lineUp(config);
    this.stage.show(this.view);
    this.ui.view.mission = objective?.text;
    this.hud.start(this.race, this.ui.view.maps.get(track));
    const { def } = this.track;
    const about = {
      quick: () => `${config.laps} ${config.laps === 1 ? 'lap' : 'laps'}, ${DIFFICULTIES[config.difficulty].name}`,
      cup: () => `${cupById(cup.id).name}, race ${cup.race + 1} of ${cupById(cup.id).tracks.length}`,
      trial: () => (this.save.laps[track] ? `Lap to beat ${clock(this.save.laps[track])}` : 'Set your first lap time'),
      practice: () => 'Practice',
    }[mode]();
    this.hud.brief(`<h2>${def.name}</h2><p>${about}</p>${objective ? `<p class="goal">Objective: ${objective.text}. +${objective.coins} coins</p>` : ''}`);
    this.countdown = COUNTDOWN;
    this.lastCount = 4;
    this.audio.play(SONGS[track]);
    this.ui.only();
    this.setState(State.COUNTDOWN);
  }

  restart() {
    // A cup race that is run again does not count twice.
    if (this.session.cup) this.save.set({ cup: structuredClone(this.session.cup) });
    this._startRace();
  }

  /** Coins picked up in a race that is abandoned still count. */
  _bank() {
    if (this.state === State.RACING && this.picked) this.save.addCoins(this.picked);
    this.picked = 0;
  }

  pause() {
    if (this.paused || (this.state !== State.RACING && this.state !== State.COUNTDOWN)) return;
    this.paused = true;
    this.controls.releaseAll();
    this.audio.drive(0, true, { running: false });
    this.audio.vacuum(0, false);
    this.ui.only('pause');
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.ui.only();
  }

  // --- The finish --------------------------------------------------------------------------

  finish() {
    if (this.state !== State.RACING) return;
    const { race, save, session, track } = this;
    const { player, config, stunts } = race;
    const { objective } = session;
    const place = player.finished;
    const met = Boolean(objective?.check(player, stunts, this.log));
    const lines = rewards({ race, picked: this.picked, objective, met });
    this.picked = 0;
    save.addCoins(lines.reduce((sum, [, n]) => sum + n, 0));
    const records = save.recordRace(track.def.id, {
      seconds: player.finishTime, laps: config.laps, lap: player.bestLap, place, mode: config.mode,
      takedowns: player.takedowns, stunts: stunts.score, combo: stunts.best,
    });
    if (config.mode === 'trial') records.lap = this.newLap;
    const order = [...race.racers].sort((x, y) => x.rank - y.rank)
      .map((r, i) => ({ name: r.info.name, color: r.info.color, isPlayer: r.isPlayer, points: CUP_POINTS[i] }));
    const news = [];
    this.result = {
      mode: config.mode, track: track.def, place, field: race.racers.length, time: player.finishTime, laps: player.laps, lap: player.bestLap,
      collected: this.collected, available: track.coins.length * config.laps, records, lines, objective, met, order, news,
      cup: session.cup && this._scoreCup(order),
    };
    if (session.cup && save.unlock('tracks', track.def.id)) news.push(`${track.def.name} is now open in every mode`);
    this.ui.view.result = this.result;

    this.setState(State.FINISHED);
    this.resultsIn = RESULTS_DELAY;
    this.view.chase.cinematic(1);
    const won = config.mode !== 'race' || place <= 3;
    this.hud.count(config.mode === 'trial' ? 'Finish!' : place === 1 ? 'You win!' : `P${place}`);
    if (won) { this.audio.finish(); this.effects.confetti(this._at(player)); } else this.audio.defeat();
  }

  /** Adds this race to the cup. The last race also settles it. */
  _scoreCup(order) {
    const { save } = this;
    const state = structuredClone(this.session.cup);
    const cup = cupById(state.id);
    for (const { name, points } of order) state.points[name] += points;
    state.race += 1;
    if (state.race < cup.tracks.length) { save.set({ cup: state }); return state; }

    const place = standings(state).findIndex((x) => x.name === 'You') + 1;
    const next = CUPS.indexOf(cup) + 1;
    const wasOpen = next < CUPS.length && cupOpen(save, next);
    const prize = Math.round(cup.coins * ([1, 0.5, 0.3][place - 1] || 0));
    save.set({ cup: null, cups: { ...save.cups, [cup.id]: Math.min(place, save.cups[cup.id] || 9) } });
    if (prize) save.addCoins(prize);
    const news = next < CUPS.length && !wasOpen && cupOpen(save, next) ? [`${CUPS[next].name} is open`] : [];
    return { ...state, done: true, place, prize, news };
  }

  /** The main button under the results. */
  next() {
    const { save, session } = this;
    if (session.cup) { this.ui.only('table'); return; }
    const open = TRACKS.filter((t) => save.has('tracks', t.id));
    const { id } = open[(open.findIndex((t) => t.id === session.track) + 1) % open.length];
    save.set({ track: id });
    this.startSession(session.mode, id);
  }

  // --- Race events ---------------------------------------------------------------------------

  _at(r, out = this.a) { return (r.route || this.track).point(r.s, r.u, (r.h || 0) + 0.5, out); }

  _velocity(r, out = this.b) { return out.copy((r.route || this.track).forward(r.s)).multiplyScalar(r.v || 0); }

  /** 1 beside the player, falling to 0 at the edge of hearing. */
  _volume(at) {
    const d = Math.abs(this.track.delta(this.race.player.s, at.s));
    return Math.max(0, 1 - d / HEARING) ** 1.5;
  }

  _ring(r, color, size) {
    this.effects.wave(this._at(r), (r.route || this.track).orientation(r.s), color, size);
  }

  _lapDone(r) {
    const { def } = this.track;
    const { save, race } = this;
    const time = r.laps[r.laps.length - 1];
    const lap = this.splits;
    this.splits = [];
    if (race.config.mode === 'race') return;
    const best = save.laps[def.id];
    if (best) this.hud.split(time - best);
    if (best && best <= time) return;
    this.newLap = true;
    save.set({ laps: { ...save.laps, [def.id]: time }, splits: { ...save.splits, [def.id]: lap } });
    if (best) this.hud.call('Best lap', 'good', clock(time));
  }

  _events() {
    const mine = (fn) => (r, ...rest) => { if (r.isPlayer) fn(r, ...rest); };
    return {
      coin: (r, c) => {
        this.picked += 1;
        this.collected += 1;
        this.audio.coin();
        this.effects.coinBurst(this._at(r), this._velocity(r));
        this.ui.bumpCoins();
      },
      box: mine(() => this.audio.pickup()),
      nitro: mine((r) => { this.audio.pickup(); this.effects.zap(this._at(r)); }),
      pad: (r, pad) => {
        this.view.flashPad(pad.id);
        if (!r.isPlayer) return;
        this.audio.boost();
        this.effects.boost(this._at(r), this._velocity(r));
      },
      takeoff: mine((r) => { if (r.v > 20) this.audio.jump(); }),
      land: (r, air) => {
        const volume = this._volume(r);
        if (volume <= 0) return;
        this.audio.thud(air * 12 * volume);
        this.effects.landDust(this._at(r), air);
        if (r.isPlayer) this.view.chase.bump(air * 0.35);
      },
      bump: (r, force) => {
        const volume = this._volume(r);
        if (volume <= 0) return;
        this.audio.thud(force * volume);
        this.effects.impact({ ...this._at(r), strength: force }, this._velocity(r));
        if (r.isPlayer) this.view.chase.bump(Math.min(0.5, force / 26));
      },
      scrape: mine((r, side) => this.effects.impact({ ...r.route.point(r.s, side * 5.8, 0.5, this.a), strength: 1 }, this._velocity(r))),
      drift: mine((r, seconds) => {
        this.log.drifts += 1;
        this.audio.boost();
        if (seconds > 1) this.effects.boost(this._at(r), this._velocity(r));
      }),
      stunt: (r, name, points, combo) => {
        this.audio.stunt(combo);
        this.hud.call(name, 'stunt', `+${points}${combo > 1 ? ` x${combo}` : ''}`);
        if (name === 'Barrel roll' || name === 'Massive air') this.view.chase.cinematic(0.22);
      },
      power: (r, kind, target) => {
        this.audio.power(kind, this._volume(r));
        if (kind === 'emp') this._ring(r, 0x5cf2ff, 26);
        else if (kind === 'confetti') { this._ring(r, 0xffc21a, 12); this.effects.party(this._at(r), this._velocity(r)); }
        else if (kind === 'turbo') { if (r.isPlayer) this.effects.boost(this._at(r), this._velocity(r)); }
        else if (kind === 'repair') this._ring(r, 0x7cff6b, 5);
        else if (kind === 'bubble' || kind === 'magnet' || kind === 'ghost') this._ring(r, 0x9fe6ff, 5);
        if (target?.isPlayer) this.hud.danger(kind === 'foam' ? 'Foam dart incoming!' : 'Paint incoming!');
      },
      splash: (at, kind) => {
        const p = this._at(at);
        this.effects.splash(p, COLORS[kind], kind === 'paint' ? 46 : 26);
        this.physics.blast(p, 0.4);
        this.audio.splat(this._volume(at));
      },
      decoyGone: (d) => this.effects.zap(this._at(d)),
      block: (r) => {
        this._ring(r, 0x9fe6ff, 6);
        this.effects.zap(this._at(r));
        if (r.isPlayer) { this.hud.call('Blocked!', 'good'); this.audio.power('bubble', 0.8); }
      },
      hit: (r, by, cause) => {
        if (cause === 'emp' || cause === 'bolt') this.effects.zap(this._at(r));
        if (cause === 'confetti') this.effects.party(this._at(r), this._velocity(r));
        if (r.isPlayer) {
          this.audio.thud(14);
          this.view.chase.bump(cause === 'paint' ? 0.2 : 0.6);
          this.hud.danger(CAUGHT[cause] || `${VERB[cause]} by ${by?.info?.name || 'someone'}!`);
        } else if (by?.isPlayer) this.hud.call(`${VERB[cause]} ${r.info.name}`, 'good');
      },
      wreck: (r, by, cause) => {
        this.effects.debris(this._at(r), this._velocity(r), r.info.color);
        const volume = this._volume(r);
        if (volume > 0) {
          this.effects.explosion(this._at(r), 0.6);
          this.physics.blast(this.a, 0.6);
          this.audio.explosion(volume * 0.6);
        }
        if (r.isPlayer) {
          this.log.wrecks += 1;
          this.view.chase.bump(1);
          this.hud.danger(CAUGHT[cause] || (by ? `${VERB[cause] || 'Wrecked'} by ${by.info.name}!` : 'Crashed!'));
        } else if (by?.isPlayer) {
          this.audio.takedown();
          this.hud.call(`${VERB[cause] || 'Wrecked'} ${r.info.name}!`, 'takedown', `+${TAKEDOWN_COINS}`);
        }
      },
      fall: mine(() => {
        this.log.wrecks += 1;
        this.audio.fall();
        this.hud.danger('Off the track!');
      }),
      fork: mine(() => this.hud.call('Shortcut!', 'good')),
      checkpoint: mine((r, index, time) => {
        this.splits[index - 1] = time;
        const best = this.race.config.mode === 'race' ? null : this.save.splits[this.track.def.id]?.[index - 1];
        if (best) this.hud.split(time - best);
        if (this.race.config.mode !== 'race') this.audio.checkpoint(!best || time <= best);
      }),
      lap: mine((r) => {
        this._lapDone(r);
        const left = this.race.config.laps - r.lap;
        this.audio.lap();
        this.hud.call(left === 1 ? 'Final lap!' : `Lap ${r.lap + 1}`, 'good', clock(r.laps[r.laps.length - 1]));
      }),
      finish: mine((r) => { this._lapDone(r); this.finish(); }),
      villain: (event, detail) => this._villainEvent(event, detail),
    };
  }

  _villainEvent(event, detail) {
    const { player, villain } = this.race;
    if (event === 'warning' && this.state === State.RACING) {
      this.audio.alarm();
      this.hud.danger(VILLAIN_TEXT[villain.kind][detail]);
    } else if (event === 'land') {
      this.effects.landDust(this._at(villain), 1.6);
      this.audio.thud(20 * this._volume(villain));
      this.view.chase.bump(0.4 * this._volume(villain));
    } else if (event === 'stunned' && detail === player) {
      this.picked += VILLAIN_COINS;
      this.audio.takedown();
      this.hud.call(`${villain.name} down!`, 'takedown', `+${VILLAIN_COINS}`);
    } else if (event === 'pop') this.audio.toastPop(this._volume(villain));
    else if (event === 'splat') {
      this.audio.splat(this._volume(detail));
      this.effects.crumbs(this.track.point(detail.s, detail.u, 0.3, this.a));
    } else if (event === 'strike') {
      const volume = this._volume(detail);
      const p = this.track.point(detail.s, detail.u, 0.3, this.a);
      this.audio.strike(villain.kind, volume);
      if (villain.kind === 'drone') this.effects.zap(p);
      else this.effects.landDust(p, 1.2);
      this.view.chase.bump(0.3 * volume);
    }
  }

  onKnock(racer, body) {
    if (body.sleepState === 0 && body.velocity.lengthSquared() > 90) return;
    const volume = this._volume(racer);
    if (volume <= 0) return;
    this.audio.thud(8 * volume);
    if (racer.isPlayer) racer.v *= 0.985;
  }

  // --- Loop ------------------------------------------------------------------------------------

  frame(now) {
    requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.tick(this.paused ? 0 : dt);
    this.stage.watchFrameRate(dt);
  }

  tick(dt) {
    const { race, view, physics, stage, audio, save } = this;
    if (stage.view === this.garage) {
      this.garage.update(dt);
      audio.tickMusic(false);
      stage.render();
      return;
    }
    if (this.state === State.COUNTDOWN) this._count(dt);
    race.update(dt, this.controls.state);
    if (dt > 0) physics.update(dt);
    if (this.resultsIn !== null && (this.resultsIn -= dt) <= 0) {
      this.resultsIn = null;
      this.ui.only('results');
    }

    const { player, villain, config } = race;
    const menu = this.state === State.MENU;
    this._trails(dt);
    view.update(dt, menu ? 'menu' : 'race', this.state === State.COUNTDOWN ? Math.min(1, Math.max(0, (this.countdown - 0.8) / (COUNTDOWN - 1.2))) : 0);
    if (!this.paused) {
      audio.drive(player.out ? 0 : Math.abs(player.v), !player.air, { running: !menu && !player.out, drifting: Boolean(player.drifting), turbo: player.turboOn });
      const hum = { vacuum: 1, drone: 2.6 }[villain.kind];
      audio.vacuum(hum && villain.visible && !menu ? this._volume(villain) : 0, villain.dizzy > 0, hum || 1);
      audio.tickMusic(this.state === State.RACING && config.laps - player.lap === 1);
    }
    this.effects.update(dt, this.state === State.RACING && !player.out ? player.v : 0, stage.renderer.domElement.height, view.camera.fov);
    if (!menu) {
      this.hud.update(race);
      this.ui.setCoins(save.coins + this.picked);
    }
    stage.render();
  }

  _count(dt) {
    this.countdown -= dt;
    const n = Math.ceil(this.countdown);
    if (n < this.lastCount && n > 0) {
      this.lastCount = n;
      this.hud.count(String(n));
      this.audio.countdown(false);
    }
    if (this.countdown > 0) return;
    this.hud.count('Go!');
    this.audio.countdown(true);
    this.race.started = true;
    this.newLap = false;
    this.setState(State.RACING);
  }

  /** Smoke from wrecks and slides, sparks from drifts, trails behind foam and paint, dust going into the vacuum. */
  _trails(dt) {
    this.trail += dt;
    if (this.trail < 1 / 40) return;
    this.trail = 0;
    const { race, effects } = this;
    const { player, villain } = race;
    for (const r of race.racers) {
      if (this._volume(r) <= 0) continue;
      if (r.wreck > 0) effects.smoke(this._at(r), 0x4a4038, 0.55);
      else if (r.spin > 0 || (!r.air && !r.out && Math.abs(r.vu) > 9)) effects.smoke(this._at(r));
      if (r.drifting && !r.air) { effects.smoke(this._at(r), 0xe8e0d4, 0.25); effects.driftSparks(this.a, r.driftTime > 0.55); }
      if (r.emp > 0 && Math.random() < 0.3) effects.zap(this._at(r));
      if (r.health < 0.35 && !r.out) effects.smoke(this._at(r), 0x6a6058, 0.3);
    }
    for (const k of race.powerups.foam) effects.smoke(this._at(k), 0xffd9a8, 0.4);
    for (const k of race.powerups.paint) effects.smoke(this._at(k), COLORS.paint[k.id % 4], 0.8);
    if (villain.pull > 0) effects.suction(this._at(player), this.track.point(villain.s + 3, villain.u, villain.h, this.b), villain.pull);
  }
}

try {
  const game = new Game();
  if (import.meta.env.DEV) window.__game = game;       // for poking at from the console
} catch (error) {
  console.error(error);
  document.getElementById('ui').innerHTML =
    '<p class="loading">VeloRush could not start. It needs a browser with WebGL 2 and hardware acceleration switched on.</p>';
}
