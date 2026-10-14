// Static game data: enemies, characters, upgrades, meta shop.

export const ENEMIES = {
  mite:     { hp: 14,  speed: 3.7, r: 0.45, dmg: 8,  xp: 1, color: [2.4, 0.25, 0.4],  shape: 'tetra', size: 0.6,  mass: 1 },
  dart:     { hp: 12,  speed: 3.0, r: 0.42, dmg: 10, xp: 2, color: [2.6, 0.9, 0.1],   shape: 'cone',  size: 0.6,  mass: 0.8, ai: 'dash' },
  spitter:  { hp: 30,  speed: 2.5, r: 0.6,  dmg: 8,  xp: 4, color: [0.3, 2.4, 0.8],   shape: 'ico',   size: 0.65, mass: 1.5, ai: 'ranged' },
  brute:    { hp: 110, speed: 2.0, r: 1.15, dmg: 22, xp: 8, color: [1.3, 0.5, 2.6],   shape: 'cube',  size: 1.3,  mass: 6 },
  bomber:   { hp: 18,  speed: 4.6, r: 0.5,  dmg: 26, xp: 3, color: [2.6, 2.2, 0.3],   shape: 'sphere', size: 0.55, mass: 0.8, ai: 'bomber' },
  splitter: { hp: 55,  speed: 2.4, r: 0.85, dmg: 12, xp: 5, color: [2.6, 0.4, 2.0],   shape: 'dodeca', size: 0.95, mass: 2.5, ai: 'split' },
  wisp:     { hp: 26,  speed: 5.2, r: 0.4,  dmg: 9,  xp: 3, color: [0.3, 1.6, 2.8],   shape: 'octa',  size: 0.5,  mass: 0.6, ai: 'orbit' },
};

// Which enemies appear from which wave, and how much of the spawn budget they cost.
export const SPAWN_TABLE = [
  { type: 'mite', from: 1, cost: 1, weight: 10 },
  { type: 'dart', from: 2, cost: 1.5, weight: 5 },
  { type: 'spitter', from: 3, cost: 2.5, weight: 3 },
  { type: 'brute', from: 4, cost: 5, weight: 2 },
  { type: 'wisp', from: 6, cost: 2, weight: 4 },
  { type: 'bomber', from: 7, cost: 2, weight: 3 },
  { type: 'splitter', from: 8, cost: 4, weight: 2.5 },
];

export const BOSS_WAVES = { 5: 'warden', 10: 'colossus', 15: 'heart' };
export const FINAL_WAVE = 15;

export const CHARACTERS = {
  volt: {
    name: 'VOLT', title: 'Rift Runner', color: 0x00e5ff, cost: 0,
    desc: 'Balanced. Rapid-fire blaster, steady nerves.',
    stats: { maxHp: 100, speed: 9 },
    weapon: 'blaster', start: {},
  },
  ember: {
    name: 'EMBER', title: 'Scatter Saint', color: 0xff7a1a, cost: 250,
    desc: 'Close-range shotgun. Every pellet sets things on fire.',
    stats: { maxHp: 125, speed: 8.4 },
    weapon: 'scatter', start: { burn: 1 },
  },
  wraith: {
    name: 'WRAITH', title: 'Phase Blade', color: 0xb26bff, cost: 500,
    desc: 'Fragile and fast. Dashes cut through enemies; blades orbit from the start.',
    stats: { maxHp: 80, speed: 10.5, dashCd: 0.8 },
    weapon: 'blaster', start: { blades: 1, overdrive: 1 },
  },
};

export const RARITY = {
  common:    { label: 'COMMON',    color: '#9fb4ff', weight: 60 },
  rare:      { label: 'RARE',      color: '#3ee8ff', weight: 28 },
  epic:      { label: 'EPIC',      color: '#c66bff', weight: 10 },
  legendary: { label: 'LEGENDARY', color: '#ffc23d', weight: 3 },
};

// Each upgrade: max level, rarity, icon glyph, text(level) -> description of the NEXT level.
export const UPGRADES = {
  // ---- core stats
  damage:    { name: 'Overcharge',    max: 8, rarity: 'common', icon: '✦', cat: 'stat', text: () => '+20% damage' },
  firerate:  { name: 'Hair Trigger',  max: 8, rarity: 'common', icon: '≫', cat: 'stat', text: () => '+15% fire rate' },
  multishot: { name: 'Split Barrel',  max: 5, rarity: 'rare',   icon: '⫶', cat: 'stat', text: () => '+1 projectile' },
  pierce:    { name: 'Rail Core',     max: 4, rarity: 'rare',   icon: '➶', cat: 'stat', text: () => 'Shots pierce +1 enemy' },
  ricochet:  { name: 'Ricochet',      max: 3, rarity: 'rare',   icon: '↯', cat: 'stat', text: () => 'Shots bounce to +1 nearby enemy' },
  crit:      { name: 'Weak Point',    max: 5, rarity: 'common', icon: '◎', cat: 'stat', text: () => '+8% crit chance' },
  critdmg:   { name: 'Executioner',   max: 4, rarity: 'rare',   icon: '✸', cat: 'stat', text: () => '+50% crit damage' },
  velocity:  { name: 'Accelerator',   max: 4, rarity: 'common', icon: '➤', cat: 'stat', text: () => '+20% shot speed & range' },
  maxhp:     { name: 'Plating',       max: 6, rarity: 'common', icon: '⬢', cat: 'stat', text: () => '+20 max HP, heal 20' },
  regen:     { name: 'Nanites',       max: 5, rarity: 'common', icon: '✚', cat: 'stat', text: () => '+0.6 HP per second' },
  speed:     { name: 'Thrusters',     max: 5, rarity: 'common', icon: '⇡', cat: 'stat', text: () => '+8% move speed' },
  magnet:    { name: 'Gravity Well',  max: 4, rarity: 'common', icon: '◉', cat: 'stat', text: () => '+50% pickup range' },
  armor:     { name: 'Hardlight',     max: 4, rarity: 'rare',   icon: '⛨', cat: 'stat', text: () => '-12% damage taken' },
  dashcd:    { name: 'Blink Coil',    max: 4, rarity: 'common', icon: '⟿', cat: 'stat', text: () => '-15% dash cooldown, +1 dash charge at Lv2' },
  novacd:    { name: 'Capacitor',     max: 4, rarity: 'rare',   icon: '❂', cat: 'stat', text: () => '-18% Nova cooldown, +30% Nova damage' },
  // ---- weapons & effects
  blades:    { name: 'Orbit Blades',  max: 5, rarity: 'rare',   icon: '✣', cat: 'weapon', text: (l) => (l === 0 ? 'Two blades orbit you, shredding anything close' : '+1 blade, +15% blade damage') },
  chain:     { name: 'Arc Coil',      max: 5, rarity: 'rare',   icon: 'ϟ', cat: 'weapon', text: (l) => (l === 0 ? 'Lightning jumps between 3 enemies every 1.4s' : '+1 jump, faster arcs') },
  drones:    { name: 'Drone Wing',    max: 4, rarity: 'epic',   icon: '⌬', cat: 'weapon', text: (l) => (l === 0 ? 'A drone follows you and fires at the nearest enemy' : '+1 drone') },
  missiles:  { name: 'Swarm Pods',    max: 5, rarity: 'epic',   icon: '⇶', cat: 'weapon', text: (l) => (l === 0 ? 'Homing missiles launch every 2.2s and explode' : '+1 missile per volley') },
  frost:     { name: 'Cryo Field',    max: 4, rarity: 'rare',   icon: '❄', cat: 'weapon', text: (l) => (l === 0 ? 'Nearby enemies are slowed 30% and take frost damage' : 'Bigger field, stronger slow') },
  explosive: { name: 'Payload',       max: 4, rarity: 'epic',   icon: '✺', cat: 'weapon', text: (l) => (l === 0 ? 'Shots explode on impact' : 'Bigger, stronger explosions') },
  burn:      { name: 'Thermite',      max: 4, rarity: 'rare',   icon: '♨', cat: 'weapon', text: (l) => (l === 0 ? 'Shots ignite enemies for 3s' : '+50% burn damage') },
  overdrive: { name: 'Overdrive',     max: 3, rarity: 'rare',   icon: '⚡', cat: 'weapon', text: (l) => (l === 0 ? 'Dashing through enemies deals heavy damage' : '+60% dash damage, wider hit') },
  // ---- legendaries (one each, wave 6+)
  bullethell:{ name: 'Bullet Hell',   max: 1, rarity: 'legendary', icon: '☄', cat: 'legend', minWave: 6, text: () => '+3 projectiles, wider spread. -15% damage' },
  glass:     { name: 'Glass Cannon',  max: 1, rarity: 'legendary', icon: '◇', cat: 'legend', minWave: 6, text: () => '+70% damage. Max HP is halved' },
  vampire:   { name: 'Bloodline',     max: 1, rarity: 'legendary', icon: '♥', cat: 'legend', minWave: 6, text: () => 'Every kill heals 1 HP' },
  thunder:   { name: 'Stormcaller',   max: 1, rarity: 'legendary', icon: '☈', cat: 'legend', minWave: 6, text: () => 'Critical hits call down lightning' },
  timewarp:  { name: 'Slow Time',     max: 1, rarity: 'legendary', icon: '⧗', cat: 'legend', minWave: 6, text: () => 'All enemies and their shots move 20% slower' },
  supernova: { name: 'Supernova',     max: 1, rarity: 'legendary', icon: '✹', cat: 'legend', minWave: 6, text: () => 'Nova fires twice and leaves a burning ring' },
};

export const META_SHOP = {
  vitality: { name: 'Vitality',   desc: '+10 max HP',            max: 5, base: 40,  step: 40, icon: '⬢' },
  power:    { name: 'Power',      desc: '+6% damage',            max: 5, base: 50,  step: 50, icon: '✦' },
  agility:  { name: 'Agility',    desc: '+4% move speed',        max: 5, base: 40,  step: 40, icon: '⇡' },
  greed:    { name: 'Greed',      desc: '+10% shards earned',    max: 5, base: 60,  step: 60, icon: '◆' },
  wisdom:   { name: 'Wisdom',     desc: '+8% XP gained',         max: 5, base: 50,  step: 50, icon: '✧' },
  reroll:   { name: 'Reroll',     desc: '+1 level-up reroll per run', max: 3, base: 80, step: 80, icon: '↻' },
  revive:   { name: 'Second Life',desc: 'Revive once per run with 50% HP', max: 1, base: 300, step: 0, icon: '✚' },
};

export function xpForLevel(level) {
  return Math.round(6 + level * 5 + Math.pow(level, 1.6) * 1.5);
}
