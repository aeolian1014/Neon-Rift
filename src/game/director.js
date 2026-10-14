import * as THREE from 'three';
import { SPAWN_TABLE, BOSS_WAVES, FINAL_WAVE, ENEMIES } from './data.js';
import { BOSSES } from './bosses.js';
import { ARENA_R } from './world.js';

const MAX_ALIVE = 280;

// Runs the waves: spawn budget, hordes, elites, bosses.
export class Director {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.wave = 0;
    this.waveT = 0;
    this.waveLen = 0;
    this.budget = 0;
    this.hordeT = 0;
    this.boss = null;
    this.bossWave = false;
    this.endless = false;
    this.between = 0;
    this.pending = [];
  }

  get hpScale() {
    const w = Math.max(1, this.wave);
    let s = 1 + 0.14 * (w - 1) + 0.012 * (w - 1) ** 2;
    if (w > FINAL_WAVE) s *= 1 + 0.15 * (w - FINAL_WAVE);
    return s;
  }
  get dmgScale() { return 1 + 0.05 * (Math.max(1, this.wave) - 1); }
  get bossScale() { return this.wave > FINAL_WAVE ? 1 + 0.6 * Math.floor((this.wave - 1) / FINAL_WAVE) : 1; }

  startWave(n) {
    const g = this.game;
    this.wave = n;
    this.waveT = 0;
    const loopWave = ((n - 1) % FINAL_WAVE) + 1;
    const bossId = BOSS_WAVES[loopWave];
    this.bossWave = !!bossId;
    this.waveLen = this.bossWave ? Infinity : 30 + Math.min(20, n * 1.5);
    this.hordeT = n === 1 ? 999 : 10 + Math.random() * 6;
    this.budget = 3;
    if (bossId) {
      g.ui.banner(`WAVE ${n}`, 'A boss approaches', true);
      g.audio.play('boss_roar', { vol: 1 });
      g.audio.playMusic('boss');
      g.after(1.8, () => {
        if (g.state === 'menu' || this.wave !== n) return;
        this.boss = new BOSSES[bossId](g);
      });
    } else {
      g.ui.banner(`WAVE ${n}`, n === 1 ? 'Survive the rift' : this.flavour(n));
      g.audio.play('wave', { vol: 0.8 });
      g.audio.playMusic('combat');
    }
    g.world.setTheme(this.themeFor(loopWave), loopWave >= 11 ? 0xffc23d : loopWave >= 6 ? 0xff3df0 : 0x00e5ff);
  }

  themeFor(w) {
    if (w >= 11) return 0xff7a1a;
    if (w >= 6) return 0x8a2bff;
    return 0x2b45ff;
  }

  flavour(n) {
    const lines = ['They smell you', 'More of them', 'The rift widens', 'Hold the line', 'Something hungry', 'No rest', 'Faster now', 'They learn', 'Breathe later'];
    return lines[n % lines.length];
  }

  onBossDead() {
    const g = this.game;
    this.boss = null;
    const loopWave = ((this.wave - 1) % FINAL_WAVE) + 1;
    // clear the leftovers so the reward moment is clean
    for (const e of g.enemies.list) if (!e.boss) g.enemies.kill(e);
    g.player.heal(g.player.stats.maxHp * 0.4);
    g.audio.playMusic('combat');
    if (loopWave === FINAL_WAVE && !this.endless) {
      g.after(2.2, () => g.onVictory());
      return;
    }
    this.between = 3;
  }

  spawnAt(type, x, z, opts = {}) {
    const g = this.game;
    const e = g.enemies.spawn(type, x, z, opts);
    e.spawnT = opts.instant ? 0 : 0.25;
    return e;
  }

  // Telegraphed spawn: a ring appears, then the enemy drops in.
  queueSpawn(type, x, z, opts = {}) {
    const g = this.game;
    const r = Math.hypot(x, z), lim = ARENA_R - 1;
    if (r > lim) { x *= lim / r; z *= lim / r; }
    const def = ENEMIES[type];
    g.fx.rings.telegraph(x, z, opts.elite ? GOLD : def._color, def.r * (opts.elite ? 2.4 : 1.6) + 0.3, 0.7);
    this.pending.push({ type, x, z, opts, t: 0.7 });
  }

  pickType() {
    const table = SPAWN_TABLE.filter((s) => this.wave >= s.from || (this.wave > FINAL_WAVE));
    let total = 0;
    for (const s of table) total += s.weight;
    let r = Math.random() * total;
    for (const s of table) { r -= s.weight; if (r <= 0) return s; }
    return table[0];
  }

  spawnPoint(minD = 13, maxD = 22) {
    const p = this.game.player;
    for (let tries = 0; tries < 8; tries++) {
      const a = Math.random() * Math.PI * 2, d = minD + Math.random() * (maxD - minD);
      const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (Math.hypot(x, z) < ARENA_R - 1) return { x, z };
    }
    const a = Math.random() * Math.PI * 2;
    return { x: Math.cos(a) * (ARENA_R - 2), z: Math.sin(a) * (ARENA_R - 2) };
  }

  update(dt) {
    const g = this.game;

    for (let i = this.pending.length - 1; i >= 0; i--) {
      const s = this.pending[i];
      s.t -= dt;
      if (s.t <= 0) {
        this.pending.splice(i, 1);
        const e = this.spawnAt(s.type, s.x, s.z, s.opts);
        g.fx.particles.burst(s.x, 0.5, s.z, e.def._color, { count: 8, speed: 5, size: 0.35, life: 0.35, up: 1.2 });
      }
    }

    if (this.between > 0) {
      this.between -= dt;
      if (this.between <= 0) this.startWave(this.wave + 1);
      return;
    }

    this.waveT += dt;
    const alive = g.enemies.count + this.pending.length;
    const w = this.wave;
    const ramp = Math.min(1, this.waveT / this.waveLen);
    const rate = (this.bossWave ? 0.35 : 1) * (0.7 + w * 0.62 + ramp * (0.8 + w * 0.3));
    this.budget += rate * dt;

    while (this.budget > 1 && alive < MAX_ALIVE) {
      const s = this.pickType();
      if (this.budget < s.cost) break;
      this.budget -= s.cost;
      const elite = w >= 3 && Math.random() < 0.012 + w * 0.002;
      // spawn in small packs of the same type
      const pack = s.type === 'mite' ? 2 + Math.floor(Math.random() * 3) : 1;
      const pt = this.spawnPoint();
      for (let i = 0; i < pack; i++) {
        this.queueSpawn(s.type, pt.x + (Math.random() - 0.5) * 2.5, pt.z + (Math.random() - 0.5) * 2.5, { elite: elite && i === 0 });
      }
      break;
    }

    // hordes: a ring of mites closing in
    if (!this.bossWave) {
      this.hordeT -= dt;
      if (this.hordeT <= 0 && alive < MAX_ALIVE - 40) {
        this.hordeT = 14 + Math.random() * 6;
        const p = g.player;
        const n = 14 + w * 2;
        const type = w >= 6 && Math.random() < 0.4 ? 'wisp' : 'mite';
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          this.queueSpawn(type, p.x + Math.cos(a) * 15, p.z + Math.sin(a) * 15);
        }
        g.ui.toast('HORDE INCOMING', '#ff4f7a');
      }
    }

    if (!this.bossWave && this.waveT >= this.waveLen) {
      g.player.heal(g.player.stats.maxHp * 0.1);
      this.startWave(w + 1);
    }
  }

  get timeLeft() { return this.bossWave ? null : Math.max(0, this.waveLen - this.waveT); }
}

const GOLD = new THREE.Color(3.2, 2.2, 0.4);
