import { CAMERAS } from './camera.js';
import { DIFFICULTIES } from './drivers.js';
import { mapSvg } from './hud.js';
import { clock, COIN, css, ICONS, num, ordinal } from './icons.js';
import { cupById, CUPS, cupOpen, standings } from './progression.js';
import { trackById } from './tracks.js';
import { ATTRIBUTES, attributesFor, EXTRAS, MAX_LEVEL, PAINTS, paintById, UPGRADES, vehicleById, VEHICLES } from './vehicles.js';

/**
 * Every menu screen, as functions from the save and the view state to HTML.
 * Buttons carry data-do="action" or data-do="action:value"; ui.js passes those on.
 */
const button = (action, label, cls = '', attrs = '') => `<button class="button ${cls}" data-do="${action}" ${attrs}>${label}</button>`;
const price = (n) => `${COIN}${num(n)}`;
const header = (title, save) => `
  <header class="head">
    <button class="tool" data-do="back" aria-label="Back">${ICONS.back}</button>
    <h2>${title}</h2>
    <p class="purse" aria-label="Coins">${COIN}<b>${num(save.coins)}</b></p>
  </header>`;

/** A row of choices where one is on. */
const choice = (label, key, options, value) => `
  <div class="field"><span>${label}</span>
    <div class="segments" role="group" aria-label="${label}">${options.map(([v, text]) => `
      <button data-do="${key}:${v}" aria-pressed="${String(v) === String(value)}">${text}</button>`).join('')}
    </div>
  </div>`;

/** Buy button, or what is still missing. */
const buyButton = (save, cost, action, label = 'Buy') => (save.coins >= cost
  ? button(action, `${label} ${price(cost)}`, 'gold')
  : button(action, `${price(cost - save.coins)} short`, 'gold', 'disabled'));

const VILLAINS = { vacuum: 'Vacuum', toaster: 'Toaster', spider: 'Spider', worm: 'Sand Worm', drone: 'Drone', hammer: 'Hammer' };

export function home({ save }) {
  const cup = save.cup && cupById(save.cup.id);
  const next = cup
    ? `${cup.name}, race ${save.cup.race + 1} of ${cup.tracks.length}`
    : `Quick race on ${trackById(save.track).name}`;
  const wins = save.stats.wins ? `<p class="record">${save.stats.wins} ${save.stats.wins === 1 ? 'win' : 'wins'}, ${num(save.stats.takedowns)} takedowns</p>` : '';
  return `
    <section class="home">
      <p class="purse" aria-label="Coins">${COIN}<b>${num(save.coins)}</b></p>
      <h1>VeloRush</h1>
      <nav aria-label="Main menu">
        <button class="button big" data-do="play" data-first>Play<small>${next}</small></button>
        ${button('open:cups', 'Championship', 'quiet')}
        ${button('open:quick', 'Quick Race', 'quiet')}
        ${button('open:trial', 'Time Trial', 'quiet')}
        ${button('open:practice', 'Practice', 'quiet')}
        ${button('open:garage', `Garage${save.anyUpgrade ? '<i class="dot"><span class="sr">upgrade available</span></i>' : ''}`, 'quiet')}
        ${button('open:settings', 'Settings', 'quiet')}
      </nav>
      ${wins}
    </section>`;
}

export function cups({ save }) {
  const running = save.cup && cupById(save.cup.id);
  return `
    <section class="sheet">
      ${header('Championship', save)}
      <p class="note">${running ? `The ${running.name} is under way. Starting another cup ends it.` : 'Score points in every race. Finish in the top 3 overall to open the next cup.'}</p>
      <ul class="cups">${CUPS.map((cup, i) => {
        const open = cupOpen(save, i);
        const best = save.cups[cup.id];
        const on = running === cup;
        return `
        <li class="cup ${open ? '' : 'is-locked'} ${on ? 'is-on' : ''}">
          <p class="medal" data-place="${best || ''}">${best ? ordinal(best) : open ? ICONS.trophy : ICONS.lock}</p>
          <div>
            <h3>${cup.name}</h3>
            <p>${cup.tracks.map((id) => trackById(id).name).join(', ')}</p>
            <p class="meta">${DIFFICULTIES[cup.difficulty].name} rivals, ${cup.laps} laps. <span class="price">Win ${price(cup.coins)}</span></p>
          </div>
          ${on ? button('cup-next', `Race ${save.cup.race + 1}/${cup.tracks.length}`, '', 'data-first')
            : open ? button(`cup-start:${cup.id}`, best ? 'Race again' : 'Start', running ? 'quiet' : '', running ? '' : 'data-first')
              : `<p class="needs">Top 3 in ${CUPS[i - 1].name}</p>`}
        </li>`;
      }).join('')}
      </ul>
    </section>`;
}

const MODES = {
  quick: { title: 'Quick Race', note: '' },
  trial: { title: 'Time Trial', note: 'Three laps alone against the clock. Your fastest lap is saved, with a split at every checkpoint.' },
  practice: { title: 'Practice', note: 'No rivals, no villain and no finish line. Find the shortcuts and try the jumps.' },
};

export function picker({ save, maps, track: chosen, tracks }, mode) {
  const { title, note } = MODES[mode];
  const def = trackById(chosen);
  const owned = save.has('tracks', chosen);
  const q = save.quick;
  const best = (id) => {
    if (!save.has('tracks', id)) return `${ICONS.lock} ${price(trackById(id).price)}`;
    if (mode === 'quick') return save.times[id] ? `Best ${clock(save.times[id])}` : 'Not raced yet';
    return save.laps[id] ? `Lap ${clock(save.laps[id])}` : 'No lap yet';
  };
  return `
    <section class="sheet picker">
      ${header(title, save)}
      <div class="tracks" role="group" aria-label="Track">${tracks.map(({ def: d }) => `
        <button class="track ${save.has('tracks', d.id) ? '' : 'is-locked'}" data-do="track:${d.id}" aria-pressed="${d.id === chosen}">
          ${mapSvg(maps.get(d.id))}<b>${d.name}</b><span>${best(d.id)}</span>
        </button>`).join('')}
      </div>
      <p class="blurb"><b>${def.name}.</b> ${def.blurb}. ${mode === 'quick' ? `Watch out for the ${VILLAINS[def.villain]}.` : ''}</p>
      ${note ? `<p class="note">${note}</p>` : ''}
      ${mode === 'quick' ? `
        <div class="options">
          ${choice('Rivals', 'rivals', [1, 2, 3, 4, 5, 6].map((n) => [n, n]), q.rivals)}
          ${choice('Laps', 'laps', [1, 2, 3, 5].map((n) => [n, n]), q.laps)}
          ${choice('Difficulty', 'difficulty', Object.entries(DIFFICULTIES).map(([k, d]) => [k, d.name]), q.difficulty)}
        </div>` : ''}
      <div class="foot">${owned
        ? button(`race:${mode}`, mode === 'practice' ? 'Drive' : 'Race', 'big', 'data-first')
        : `<p class="needs">Unlock it here, or race it in the Championship.</p>${buyButton(save, def.price, `buy:tracks:${chosen}`, 'Unlock')}`}
      </div>
    </section>`;
}

export function garage({ save, garage: g }) {
  const car = vehicleById(g.vehicle);
  const owned = save.has('vehicles', car.id);
  const now = attributesFor(car, save.levels);
  const mine = attributesFor(vehicleById(save.vehicle), save.levels);
  const tabs = [['cars', 'Cars'], ['paint', 'Paint'], ['extras', 'Extras'], ['upgrades', 'Upgrades']];
  const stats = `<dl class="stats">${Object.entries(ATTRIBUTES).map(([k, name]) => `
    <div><dt>${name}</dt><dd><i style="--now:${now[k].toFixed(3)};--mine:${mine[k].toFixed(3)}"></i></dd></div>`).join('')}</dl>`;

  let body;
  if (g.tab === 'cars') {
    body = `
      <ul class="cars">${VEHICLES.map((v) => `
        <li><button data-do="show-car:${v.id}" aria-pressed="${v.id === car.id}">
          <i style="background:${css(paintById(save.paint[v.id]).color ?? v.color)}"></i><b>${v.name}</b>
          <span>${v.id === save.vehicle ? 'Driving' : save.has('vehicles', v.id) ? 'Owned' : price(v.price)}</span>
        </button></li>`).join('')}
      </ul>
      <div class="about"><h3>${car.name}</h3><p>${car.category}</p></div>${stats}
      <div class="foot">${!owned ? buyButton(save, car.price, `buy:vehicles:${car.id}`)
        : car.id === save.vehicle ? button('back', 'Done') : button(`drive:${car.id}`, 'Drive this car')}</div>`;
  } else if (g.tab === 'paint' || g.tab === 'extras') {
    const paint = g.tab === 'paint';
    const shelf = paint ? 'paints' : 'extras';
    const id = paint ? g.paint : g.extra;
    const item = (paint ? PAINTS : EXTRAS).find((p) => p.id === id);
    const has = save.has(shelf, id);
    body = `
      <ul class="${paint ? 'swatches' : 'cars'}">${(paint ? PAINTS : EXTRAS).map((p) => `
        <li><button data-do="${paint ? 'show-paint' : 'show-extra'}:${p.id}" aria-pressed="${p.id === id}">
          ${paint ? `<i class="${p.metal ? 'metal' : ''}" style="background-color:${css(p.color ?? car.color)}"></i>` : ''}
          <b>${p.name}</b><span>${save.has(shelf, p.id) ? 'Owned' : price(p.price)}</span>
        </button></li>`).join('')}
      </ul>
      <div class="foot">${!owned && paint ? `<p class="needs">Buy the ${car.name} to paint it.</p>`
        : has ? button('back', 'Done') : buyButton(save, item.price, `buy:${shelf}:${id}`)}</div>`;
  } else {
    body = `
      <p class="note">Upgrades fit every car you own.</p>
      <ul class="upgrades">${Object.entries(UPGRADES).map(([key, u]) => {
        const level = save.levels[key];
        const cost = save.cost(key);
        return `
        <li class="${g.flash === key ? 'is-bought' : ''}">
          <span class="icon">${ICONS[key]}</span>
          <div><h3>${u.name} <small>${level}/${MAX_LEVEL}</small></h3><p>${u.effect}</p>
            <div class="pips" aria-hidden="true">${Array.from({ length: MAX_LEVEL }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</div></div>
          <button class="button gold" data-do="upgrade:${key}" ${save.canUpgrade(key) ? '' : 'disabled'}
            aria-label="${cost === null ? `${u.name} is at the top level` : `Upgrade ${u.name} to level ${level + 1} for ${cost} coins`}">${cost === null ? 'Max' : price(cost)}</button>
        </li>`;
      }).join('')}</ul>${stats}`;
  }
  return `
    <section class="sheet garage">
      ${header('Garage', save)}
      <div class="segments tabs" role="group" aria-label="Garage section">${tabs.map(([id, name]) => `
        <button data-do="tab:${id}" aria-pressed="${g.tab === id}">${name}</button>`).join('')}</div>
      ${body}
    </section>`;
}

const KEYS = [['W', 'Accelerate'], ['S', 'Brake, reverse'], ['A D', 'Steer'], ['Space', 'Drift'], ['Shift', 'Turbo'], ['E', 'Use power-up'], ['R', 'Reset car'], ['C', 'Camera'], ['M', 'Mute'], ['Esc', 'Pause']];

export function settings({ save, touch, tiltNote }) {
  const s = save.settings;
  const slider = (key, label) => `
    <label class="field"><span>${label}</span><input type="range" min="0" max="100" step="5" value="${Math.round(s[key] * 100)}" data-set="${key}"></label>`;
  return `
    <section class="sheet narrow">
      ${header('Settings', save)}
      ${touch ? `${choice('Steering', 'steering', [['buttons', 'Buttons'], ['tilt', 'Tilt']], s.steering)}
      <p class="note" role="status">${tiltNote || (s.steering === 'tilt' ? 'Lean left or right to steer, like holding a wheel.' : '')}</p>` : ''}
      ${choice('Sound', 'sound', [['on', 'On'], ['off', 'Off']], s.muted ? 'off' : 'on')}
      ${slider('volume', 'Volume')}
      ${slider('music', 'Music')}
      ${choice('Camera', 'camera', Object.entries(CAMERAS), s.camera)}
      ${choice('Graphics', 'quality', [['auto', 'Auto'], ['high', 'High'], ['low', 'Light']], s.quality)}
      ${choice('Accelerate', 'auto', [['off', 'By hand'], ['on', 'Automatic']], s.auto ? 'on' : 'off')}
      ${touch ? '' : `<dl class="keys">${KEYS.map(([k, what]) => `<div><dt>${k.split(' ').map((x) => `<kbd>${x}</kbd>`).join(' ')}</dt><dd>${what}</dd></div>`).join('')}</dl>
      <p class="note">The arrow keys work too.</p>`}
    </section>`;
}

export function pause({ mission }) {
  return `
    <section class="card" role="dialog" aria-modal="true" aria-label="Paused">
      <h2>Paused</h2>
      ${mission ? `<p class="note">Objective: ${mission}</p>` : ''}
      <div class="stack">
        ${button('resume', 'Resume', '', 'data-first')}
        ${button('restart', 'Restart Race', 'quiet')}
        ${button('open:settings', 'Settings', 'quiet')}
        ${button('menu', 'Return to Main Menu', 'quiet')}
      </div>
    </section>`;
}

const title = (r) => {
  if (r.mode === 'trial') return r.records.lap ? 'New best lap!' : 'Trial complete';
  if (r.place === 1) return 'Winner!';
  if (r.place === r.field) return 'Last one home';
  return { 2: 'So close!', 3: 'On the podium' }[r.place] || 'Good fight';
};

/** r: see Game.finish() */
export function results({ save, result: r }) {
  const total = r.lines.reduce((sum, [, n]) => sum + n, 0);
  const cup = r.cup && cupById(r.cup.id);
  return `
    <section class="card results" role="dialog" aria-modal="true" aria-label="Results">
      <div>
      <div class="result-head">
        <p class="medal" data-place="${r.mode === 'trial' ? 1 : r.place}">${r.mode === 'trial' ? ICONS.engine : ordinal(r.place)}</p>
        <div><h2>${title(r)}</h2><p>${cup ? `${cup.name}, race ${r.cup.race} of ${cup.tracks.length}` : r.track.name}</p></div>
      </div>
      <dl class="times">
        <div><dt>Time</dt><dd>${clock(r.time)}${r.records.time ? ' <b class="tag">Best</b>' : ''}</dd></div>
        <div><dt>Best lap</dt><dd>${clock(r.lap)}${r.records.lap ? ' <b class="tag">Best</b>' : ''}</dd></div>
        <div><dt>Collected</dt><dd>${r.collected} of ${r.available}</dd></div>
      </dl>
      ${r.order.length > 1 ? `<ol class="table">${r.order.map((x) => `
        <li class="${x.isPlayer ? 'me' : ''}"><i style="background:${css(x.color)}"></i>${x.name}${cup ? `<b>+${x.points}</b>` : ''}</li>`).join('')}</ol>`
        : `<ol class="table">${r.laps.map((t) => `<li class="${t === r.lap ? 'me' : ''}">${clock(t)}</li>`).join('')}</ol>`}
      </div>
      <div>
      <dl class="earned">
        ${r.lines.map(([label, n]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`).join('')}
        ${r.objective && !r.met ? `<div class="missed"><dt>Objective missed: ${r.objective.text}</dt><dd>0</dd></div>` : ''}
        <div class="total"><dt>Coins earned</dt><dd>${COIN}<span data-total="${total}">${total}</span></dd></div>
      </dl>
      ${r.news.length ? `<ul class="news">${r.news.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
      <div class="actions">
        ${button('next', cup ? (r.cup.done ? 'Cup result' : 'Standings') : 'Next Race', '', 'data-first')}
        ${r.cup?.done ? '' : button('restart', 'Replay', 'quiet')}
        ${button('to-garage', `Garage${save.anyUpgrade ? '<i class="dot"><span class="sr">upgrade available</span></i>' : ''}`, 'quiet')}
        ${button('menu', 'Menu', 'quiet')}
      </div>
      </div>
    </section>`;
}

/** Points so far, or the final table of a cup. */
export function table({ result: { cup: state } }) {
  const cup = cupById(state.id);
  const { place } = state;
  return `
    <section class="card" role="dialog" aria-modal="true" aria-label="Standings">
      ${state.done ? `
        <p class="medal trophy" data-place="${place}">${ordinal(place)}</p>
        <h2>${place === 1 ? `You won the ${cup.name}!` : place <= 3 ? `${cup.name} podium` : `${cup.name} finished`}</h2>
        <p class="note">${state.prize ? `${price(state.prize)} prize` : 'Finish in the top 3 overall for a prize.'}</p>`
        : `<h2>${cup.name}</h2><p class="note">After race ${state.race} of ${cup.tracks.length}</p>`}
      <ol class="table long">${standings(state).map((x) => `
        <li class="${x.name === 'You' ? 'me' : ''}">${x.name}<b>${x.points}</b></li>`).join('')}</ol>
      ${state.done && state.news.length ? `<ul class="news">${state.news.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}
      <div class="stack">
        ${state.done ? button('cups', 'Championship', '', 'data-first') : button('cup-next', `Next: ${trackById(cup.tracks[state.race]).name}`, '', 'data-first')}
        ${button('menu', 'Main Menu', 'quiet')}
      </div>
    </section>`;
}
