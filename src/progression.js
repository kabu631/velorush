import { RIVALS } from './race.js';

/** Championship cups, in the order they unlock. A top-three finish overall opens the next one. */
export const CUPS = [
  { id: 'rookie', name: 'Rookie Cup', difficulty: 'easy', laps: 2, tracks: ['living', 'kitchen', 'jungle'], coins: 250 },
  { id: 'street', name: 'Street Cup', difficulty: 'normal', laps: 2, tracks: ['kitchen', 'desert', 'living', 'jungle'], coins: 500 },
  { id: 'pro', name: 'Pro Cup', difficulty: 'hard', laps: 3, tracks: ['neon', 'jungle', 'desert', 'arena'], coins: 900 },
  { id: 'legend', name: 'Legend Cup', difficulty: 'expert', laps: 3, tracks: ['living', 'kitchen', 'jungle', 'desert', 'neon', 'arena'], coins: 2000 },
];
export const cupById = (id) => CUPS.find((c) => c.id === id);
export const cupOpen = (save, index) => index === 0 || (save.cups[CUPS[index - 1].id] || 9) <= 3;

export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2];
export const freshCup = (id) => ({ id, race: 0, points: Object.fromEntries(['You', ...RIVALS.map((r) => r.name)].map((n) => [n, 0])) });
export const standings = ({ points }) => Object.entries(points).map(([name, n]) => ({ name, points: n }))
  .sort((a, b) => b.points - a.points || (a.name === 'You' ? -1 : 1));

const PRIZES = [150, 110, 85, 65, 50, 35, 25];
const PAY = { easy: 0.8, normal: 1, hard: 1.3, expert: 1.6 };
export const TAKEDOWN_COINS = 10;
export const STUNT_RATE = 100;                         // points per coin

/** One of these is set for every race. check(player, stunts) runs at the finish. */
export const OBJECTIVES = [
  { text: 'Finish without wrecking', coins: 40, check: (p, s, log) => log.wrecks === 0 },
  { text: 'Wreck 2 rivals', coins: 40, check: (p) => p.takedowns >= 2 },
  { text: 'Score 3,000 in stunts', coins: 40, check: (p, s) => s.score >= 3000 },
  { text: 'Reach a x4 stunt combo', coins: 40, check: (p, s) => s.best >= 4 },
  { text: 'Land 3 drifts', coins: 40, check: (p, s, log) => log.drifts >= 3 },
  { text: 'Finish in the top 3', coins: 40, rivals: 4, check: (p) => p.finished <= 3 },
];

/** Everything a finished race pays, line by line. */
export function rewards({ race, picked, objective, met }) {
  const { player, stunts, config } = race;
  const lines = [];
  if (config.mode === 'race') {
    const field = config.rivals / 6;
    lines.push(['Finishing prize', Math.max(5, Math.round(PRIZES[Math.min(6, player.finished - 1)] * PAY[config.difficulty] * (config.laps / 3) * (0.4 + field * 0.6)))]);
  } else lines.push(['Time trial', 15]);
  lines.push(['Coins collected', picked]);
  lines.push([`Stunt bonus (${stunts.score.toLocaleString('en')} points)`, Math.floor(stunts.score / STUNT_RATE)]);
  if (config.mode === 'race') lines.push([player.takedowns === 1 ? 'Rival bonus (1 takedown)' : `Rival bonus (${player.takedowns} takedowns)`, player.takedowns * TAKEDOWN_COINS]);
  if (objective && met) lines.push([`Objective: ${objective.text}`, objective.coins]);
  return lines;
}
