import { TRACKS } from './tracks.js';
import { EXTRAS, MAX_LEVEL, PAINTS, UPGRADES, VEHICLES, paintById, vehicleById } from './vehicles.js';

const KEY = 'tiny-ride-save-v1';
/** Goes up when the circuits change length, which makes older record times unfair to compare. */
const ROADS = 2;

/** Price of going from level n to n + 1. */
const COSTS = [30, 50, 80, 120, 175, 250, 350, 480, 650];

const whole = (value, lo, hi, fallback) =>
  (Number.isFinite(value) ? Math.min(hi, Math.max(lo, Math.floor(value))) : fallback);
const share = (value, fallback) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback);
const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
const times = (data) => Object.fromEntries(Object.entries(data || {}).filter(([, t]) => Number.isFinite(t) && t > 0));
const FREE = { vehicles: ['muscle'], paints: ['factory'], extras: ['none'], tracks: TRACKS.filter((t) => t.price === 0).map((t) => t.id) };
const SHELVES = { vehicles: VEHICLES, paints: PAINTS, extras: EXTRAS, tracks: TRACKS };

/** Player progress, written to localStorage on every change. */
export class Save {
  constructor() {
    let data = {};
    try {
      data = JSON.parse(localStorage.getItem(KEY)) || {};
    } catch {
      // Storage blocked or the save is damaged: start fresh, keep playing.
    }
    const old = data.levels || {};
    this.coins = whole(data.coins, 0, 1e9, 0);
    this.levels = {
      // Saves from before the garage had three upgrades: engine, top speed and handling.
      engine: whole(old.engine ?? old.launch, 1, MAX_LEVEL, 1),
      turbo: whole(old.turbo ?? old.speed, 1, MAX_LEVEL, 1),
      handling: whole(old.handling, 1, MAX_LEVEL, 1),
      grip: whole(old.grip ?? old.handling, 1, MAX_LEVEL, 1),
      durability: whole(old.durability, 1, MAX_LEVEL, 1),
    };
    /** What has been bought or won, by shelf. */
    this.owned = {};
    for (const [shelf, items] of Object.entries(SHELVES)) {
      const ids = items.map((x) => x.id);
      this.owned[shelf] = [...new Set([...FREE[shelf], ...(data.owned?.[shelf] || []).filter((id) => ids.includes(id))])];
    }
    this.vehicle = oneOf(data.vehicle, this.owned.vehicles, 'muscle');
    this.extra = oneOf(data.extra, this.owned.extras, 'none');
    this.paint = Object.fromEntries(VEHICLES.map((v) => [v.id, oneOf(data.paint?.[v.id], this.owned.paints, 'factory')]));

    /** Best three-lap race, best lap, and the splits of that lap, by track. */
    const current = data.roads === ROADS;
    this.times = times(current && data.times);
    this.laps = times(current && data.laps);
    this.splits = current && typeof data.splits === 'object' && data.splits ? data.splits : {};
    this.track = oneOf(data.track, this.owned.tracks, 'living');
    /** Best overall place in each finished cup, and the cup in progress. */
    this.cups = times(data.cups);
    this.cup = data.cup && typeof data.cup.points === 'object' && Number.isInteger(data.cup.race) ? data.cup : null;
    this.stats = { races: 0, wins: whole(data.wins, 0, 1e6, 0), takedowns: 0, stunts: 0, combo: 0, ...times(data.stats) };
    this.quick = {
      rivals: whole(data.quick?.rivals, 1, 6, 6),
      laps: whole(data.quick?.laps, 1, 5, 3),
      difficulty: oneOf(data.quick?.difficulty, ['easy', 'normal', 'hard', 'expert'], 'normal'),
    };
    const s = data.settings || {};
    this.settings = {
      muted: (s.muted ?? data.muted) === true,
      volume: share(s.volume, 0.8),
      music: share(s.music, 0.5),
      camera: oneOf(s.camera, ['chase', 'wide', 'cockpit'], 'chase'),
      quality: oneOf(s.quality, ['auto', 'high', 'low'], 'auto'),
      auto: s.auto === true,
      steering: oneOf(s.steering, ['buttons', 'tilt'], 'buttons'),
    };
  }

  write() {
    try {
      const { coins, levels, owned, vehicle, extra, paint, times: best, laps, splits, track, cups, cup, stats, quick, settings } = this;
      localStorage.setItem(KEY, JSON.stringify({ roads: ROADS, coins, levels, owned, vehicle, extra, paint, times: best, laps, splits, track, cups, cup, stats, quick, settings }));
    } catch {
      // Private browsing or full storage: progress lasts for this session only.
    }
  }

  set(values) {
    Object.assign(this, values);
    this.write();
  }

  configure(values) {
    Object.assign(this.settings, values);
    this.write();
  }

  addCoins(n) {
    this.coins += n;
    this.write();
  }

  has(shelf, id) { return this.owned[shelf].includes(id); }

  price(shelf, id) { return SHELVES[shelf].find((x) => x.id === id).price; }

  unlock(shelf, id) {
    if (this.has(shelf, id)) return false;
    this.owned[shelf].push(id);
    this.write();
    return true;
  }

  /** Buys something off a shelf. */
  purchase(shelf, id) {
    const price = this.price(shelf, id);
    if (this.has(shelf, id) || this.coins < price) return false;
    this.coins -= price;
    return this.unlock(shelf, id);
  }

  /** Cost of the next upgrade level, or null at the maximum. */
  cost(key) { return this.levels[key] >= MAX_LEVEL ? null : COSTS[this.levels[key] - 1]; }

  canUpgrade(key) {
    const cost = this.cost(key);
    return cost !== null && this.coins >= cost;
  }

  upgrade(key) {
    if (!this.canUpgrade(key)) return false;
    this.coins -= this.cost(key);
    this.levels[key] += 1;
    this.write();
    return true;
  }

  get anyUpgrade() { return Object.keys(UPGRADES).some((k) => this.canUpgrade(k)); }

  /** How the player's car looks; `changes` previews something not yet chosen. */
  look(changes = {}) {
    const id = changes.vehicle || this.vehicle;
    const vehicle = vehicleById(id);
    const paint = paintById(changes.paint || this.paint[id]);
    return { vehicle: id, color: paint.color ?? vehicle.color, trim: vehicle.trim, metal: Boolean(paint.metal), extra: changes.extra || this.extra };
  }

  /** Records a finished race. Returns which records fell: { time, lap }. */
  recordRace(id, { seconds, laps, lap, place, mode, takedowns, stunts, combo }) {
    const fell = { time: false, lap: false };
    if (mode === 'race' && laps === 3 && !(this.times[id] <= seconds)) { this.times[id] = seconds; fell.time = true; }
    if (mode !== 'race' && lap && !(this.laps[id] <= lap)) { this.laps[id] = lap; fell.lap = true; }
    this.stats.races += 1;
    if (place === 1 && mode === 'race') this.stats.wins += 1;
    this.stats.takedowns += takedowns;
    this.stats.stunts += stunts;
    this.stats.combo = Math.max(this.stats.combo, combo);
    this.write();
    return fell;
  }
}
