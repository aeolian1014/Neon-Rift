import { DEFAULT_BINDS } from '../engine/input.js';

const KEY = 'neonrift_save_v1';

const DEFAULT = {
  shards: 0,
  shop: {},
  unlocked: { volt: true },
  selected: 'volt',
  best: { wave: 0, kills: 0, time: 0, wins: 0 },
  runs: 0,
  settings: { master: 0.8, sfx: 0.8, music: 0.6, shake: 1, autofire: true, damageNumbers: true, fullscreen: true },
  keys: { ...DEFAULT_BINDS },
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT);
    const s = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT), ...s,
      best: { ...DEFAULT.best, ...(s.best || {}) },
      settings: { ...DEFAULT.settings, ...(s.settings || {}) },
      unlocked: { ...DEFAULT.unlocked, ...(s.unlocked || {}) },
      shop: { ...(s.shop || {}) },
      keys: { ...DEFAULT.keys, ...(s.keys || {}) },
    };
  } catch {
    return structuredClone(DEFAULT);
  }
}

export function writeSave(save) {
  try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage unavailable */ }
}
