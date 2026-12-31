const lerp = (a, b, t) => a + (b - a) * t;

/** Attributes run from 1 to 10 and are what the garage shows. */
export const ATTRIBUTES = { speed: 'Top speed', accel: 'Acceleration', handling: 'Handling', grip: 'Grip', boost: 'Boost', durability: 'Durability' };

export const VEHICLES = [
  { id: 'muscle', name: 'Bruiser', category: 'Muscle Racer', price: 0, color: 0xe0392b, trim: 0xfff1d8, speed: 5, accel: 6, handling: 5, grip: 5, boost: 5, durability: 6 },
  { id: 'speedster', name: 'Dart', category: 'Speedster', price: 250, color: 0x1d9bb8, trim: 0xfff1d8, speed: 7, accel: 6, handling: 6, grip: 5, boost: 6, durability: 3 },
  { id: 'offroad', name: 'Biscuit Box', category: 'Off-Road Mini Racer', price: 350, color: 0xe9a52b, trim: 0x5b3a22, speed: 4, accel: 7, handling: 5, grip: 9, boost: 5, durability: 7 },
  { id: 'drift', name: 'Sidewinder', category: 'Drift Machine', price: 500, color: 0x4b9a4a, trim: 0xf6e27a, speed: 6, accel: 6, handling: 9, grip: 3, boost: 7, durability: 4 },
  { id: 'tank', name: 'Anvil', category: 'Heavyweight Tank Racer', price: 650, color: 0x4a4a52, trim: 0xff7a3d, speed: 4, accel: 4, handling: 5, grip: 7, boost: 6, durability: 10 },
  { id: 'formula', name: 'Needle', category: 'Formula Toy Racer', price: 900, color: 0x8a4fa3, trim: 0xf7d9ef, speed: 8, accel: 8, handling: 8, grip: 8, boost: 5, durability: 2 },
  { id: 'hyper', name: 'Nova', category: 'Futuristic Hypercar', price: 1500, color: 0xe86f9a, trim: 0x2b3f6b, speed: 10, accel: 8, handling: 7, grip: 7, boost: 10, durability: 5 },
];
export const vehicleById = (id) => VEHICLES.find((v) => v.id === id) || VEHICLES[0];

export const PAINTS = [
  { id: 'factory', name: 'Factory', price: 0 },
  { id: 'red', name: 'Candy red', color: 0xd8261c, price: 40 },
  { id: 'blue', name: 'Deep blue', color: 0x1746c8, price: 40 },
  { id: 'lime', name: 'Lime', color: 0x7ac420, price: 40 },
  { id: 'black', name: 'Midnight', color: 0x1c1d24, price: 80 },
  { id: 'pearl', name: 'Pearl', color: 0xf2ece0, price: 80 },
  { id: 'copper', name: 'Copper', color: 0xc8622a, price: 150, metal: true },
  { id: 'chrome', name: 'Chrome', color: 0xdfe5ea, price: 300, metal: true },
  { id: 'gold', name: 'Gold', color: 0xe8b53a, price: 500, metal: true },
];
export const paintById = (id) => PAINTS.find((p) => p.id === id) || PAINTS[0];

export const EXTRAS = [
  { id: 'none', name: 'Nothing', price: 0 },
  { id: 'flag', name: 'Flag', price: 60 },
  { id: 'horns', name: 'Horns', price: 120 },
  { id: 'propeller', name: 'Propeller', price: 180 },
  { id: 'crown', name: 'Crown', price: 400 },
];

export const UPGRADES = {
  engine: { name: 'Engine', effect: 'Quicker off the line, faster flat out' },
  turbo: { name: 'Turbo', effect: 'Stronger turbo that lasts longer' },
  handling: { name: 'Handling', effect: 'Sharper steering' },
  grip: { name: 'Grip', effect: 'Holds corners instead of sliding wide' },
  durability: { name: 'Durability', effect: 'Takes more hits before it wrecks' },
};
export const MAX_LEVEL = 10;
/** Every upgrade at the same level, which may be a fraction. */
export const levelsAt = (n) => Object.fromEntries(Object.keys(UPGRADES).map((k) => [k, n]));

/** Attributes with upgrades counted in, for the garage bars. The scale's end is a maxed-out 10. */
export function attributesFor(vehicle, levels) {
  const up = (k) => (levels[k] - 1) / 9;
  return {
    speed: (vehicle.speed + up('engine') * 9) / 19,
    accel: (vehicle.accel + up('engine') * 9) / 19,
    handling: (vehicle.handling + up('handling') * 9) / 19,
    grip: (vehicle.grip + up('grip') * 9) / 19,
    boost: (vehicle.boost + up('turbo') * 9) / 19,
    durability: (vehicle.durability + up('durability') * 9) / 19,
  };
}

/** Vehicle and upgrade levels to driving numbers. */
export function statsFor(vehicle, levels) {
  const up = (k) => (levels[k] - 1) / 9;
  const own = (k) => (vehicle[k] - 1) / 9;
  return {
    top: 34.6 + own('speed') * 4 + up('engine') * 9.5,
    accel: 14 + own('accel') * 7 + up('engine') * 11,
    steer: 11 + own('handling') * 3 + up('handling') * 5.5,
    slip: 0.134 - own('grip') * 0.02 - up('grip') * 0.032,  // how hard corners push the car wide
    grip: 5 + own('grip') * 2 + up('grip') * 3.5,
    pad: 1.27 + up('turbo') * 0.08,
    turbo: 1.17 + own('boost') * 0.05 + up('turbo') * 0.08,
    drain: lerp(0.46, 0.27, own('boost') * 0.3 + up('turbo') * 0.7),
    fragile: 1.25 - own('durability') * 0.4 - up('durability') * 0.45,
  };
}
