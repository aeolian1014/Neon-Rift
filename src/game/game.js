import * as THREE from 'three';
import { Renderer } from '../engine/renderer.js';
import { Input } from '../engine/input.js';
import { Audio } from '../engine/audio.js';
import { Particles, Rings, Bolts, Floaters, Shake } from './fx.js';
import { World } from './world.js';
import { Player, metaLevels } from './player.js';
import { EnemySystem } from './enemies.js';
import { Projectiles } from './projectiles.js';
import { Pickups } from './pickups.js';
import { Weapons } from './weapons.js';
import { Director } from './director.js';
import { UI } from '../ui/ui.js';
import { loadSave, writeSave } from './save.js';
import { UPGRADES, RARITY, CHARACTERS, META_SHOP, xpForLevel, FINAL_WAVE } from './data.js';

const CAM_OFFSET = new THREE.Vector3(0, 21, 12.5);

class Combo {
  constructor(game) { this.game = game; this.count = 0; this.timer = 0; this.max = 2.6; this.best = 0; }
  add() {
    this.count++; this.timer = this.max;
    if (this.count > this.best) this.best = this.count;
    const marks = { 25: 'NICE', 50: 'GREAT', 100: 'UNREAL', 200: 'GODLIKE', 400: 'RIFTBREAKER' };
    if (marks[this.count]) {
      const g = this.game;
      g.ui.toast(`${this.count} COMBO · ${marks[this.count]}  +◆${Math.floor(this.count / 25)}`, '#ffd23f');
      g.stats.shards += Math.floor(this.count / 25);
      g.audio.play('shard', { vol: 0.7 });
    }
  }
  update(dt) { if (this.timer > 0) { this.timer -= dt; if (this.timer <= 0) this.count = 0; } }
  break() { this.count = 0; this.timer = 0; }
  get mul() { return 1 + Math.min(this.count, 150) * 0.004; }
}

export class Game {
  constructor() {
    this.save = loadSave();
    this.renderer = new Renderer(document.getElementById('gl'));
    this.scene = this.renderer.scene;
    this.camera = this.renderer.camera;
    this.input = new Input();
    this.input.binds = this.save.keys;
    this.audio = new Audio();
    this.shake = new Shake();
    this.fx = {
      particles: new Particles(this.scene, this.renderer),
      rings: new Rings(this.scene),
      bolts: new Bolts(this.scene),
      floaters: new Floaters(document.getElementById('fx2d')),
    };
    this.world = new World(this.scene);
    this.director = new Director(this);
    this.enemies = new EnemySystem(this);
    this.shots = new Projectiles(this);
    this.pickups = new Pickups(this);
    this.player = new Player(this);
    this.weapons = new Weapons(this);
    this.combo = new Combo(this);
    this.ui = new UI(this);

    this.state = 'menu';
    this.time = 0;
    this.freeze = 0;
    this.timeScale = 1;
    this.camPos = new THREE.Vector3(0, 30, 30);
    this.camLook = new THREE.Vector3();
    this.godMode = false;
    this.timers = [];
    this.resetStats();
    this.applySettings();

    this.ui.show('title');
    this.ui.setCursor('menu');
    this.player.group.visible = false;
    this.last = performance.now();
    this.renderer.renderer.setAnimationLoop(() => this.frame());

    // first interaction unlocks audio
    const unlock = () => { this.audio.init().then(() => this.audio.playMusic(this.state === 'playing' ? 'combat' : 'menu')); this.audio.resume(); removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); };
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    window.__game = this;
  }

  resetStats() {
    this.stats = { kills: 0, damage: 0, hurt: 0, dashes: 0, time: 0, shards: 0 };
    this.level = 1;
    this.xp = 0;
    this.xpNeed = xpForLevel(1);
    this.pendingLevels = 0;
    this.levelChoices = [];
  }

  applySettings() {
    const st = this.save.settings;
    Object.assign(this.audio.settings, { master: st.master, sfx: st.sfx, music: st.music });
    this.audio.applyVolumes();
    this.shake.scale = st.shake;
    if (window.desktop) window.desktop.setFullscreen(st.fullscreen);
    writeSave(this.save);
  }

  // ---------------------------------------------------------------- flow
  toMenu() {
    this.clearRun();
    this.state = 'menu';
    this.ui.showHud(false);
    this.ui.bossBar(null);
    this.ui.show('title');
    this.ui.setCursor('menu');
    this.player.group.visible = false;
    this.audio.playMusic('menu');
    this.renderer.final.uniforms.uDesat.value = 0;
  }

  clearRun() {
    this.enemies.clear();
    this.shots.clear();
    this.pickups.clear();
    this.fx.particles.clear();
    this.fx.rings.clear();
    this.fx.bolts.clear();
    this.fx.floaters.clear();
    this.timers = [];
    if (this.director.boss) { this.scene.remove(this.director.boss.group); for (const b of this.director.boss.beams) b && b.dispose(); }
    this.director.reset();
  }

  startRun(charId) {
    this.audio.init();
    this.clearRun();
    this.resetStats();
    this.combo = new Combo(this);
    this.save.selected = charId;
    this.save.runs++;
    writeSave(this.save);
    const meta = metaLevels(this.save);
    this.player.reset(charId, meta);
    this.weapons.reset();
    this.rerolls = meta.reroll || 0;
    this.timeScale = 1;
    this.renderer.final.uniforms.uDesat.value = 0;
    this.state = 'playing';
    this.ui.hide();
    this.ui.showHud(true);
    this.ui.setCursor('aim');
    this.camPos.set(0, 40, 30);
    const params = new URLSearchParams(location.search);
    const startWave = parseInt(params.get('wave') || '1', 10);
    this.godMode = params.has('god');
    if (params.has('lvl')) { const n = parseInt(params.get('lvl'), 10); for (let i = 0; i < n; i++) this.autoPick(); }
    this.director.startWave(startWave);
  }

  autoPick() {
    const c = this.rollChoices();
    if (c.length) this.applyUpgrade(c[0]);
  }

  continueEndless() {
    this.director.endless = true;
    this.state = 'playing';
    this.ui.bossBar(null);
    this.ui.hide();
    this.ui.showHud(true);
    this.ui.setCursor('aim');
    this.renderer.final.uniforms.uDesat.value = 0;
    this.director.startWave(this.director.wave + 1);
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.ui.show('pause');
    this.ui.setCursor('menu');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hide();
    this.ui.setCursor('aim');
  }

  hitstop(t) { this.freeze = Math.max(this.freeze, t); }

  // Run fn after `sec` seconds of game time (pauses with the game).
  after(sec, fn) { this.timers.push({ t: sec, fn }); }

  runTimers(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const tm = this.timers[i];
      tm.t -= dt;
      if (tm.t <= 0) { this.timers.splice(i, 1); tm.fn(); }
    }
  }

  onKill(e) {
    this.stats.kills++;
    this.combo.add();
    if (this.player.stats.vampire) this.player.heal(1);
  }

  collect(it) {
    const p = this.player;
    switch (it.type) {
      case 'xp': {
        this.addXp(it.value);
        this.audio.play('pickup', { vol: 0.25, gap: 0.025, rate: 1 + Math.min(0.6, this.combo.count * 0.004) });
        break;
      }
      case 'heart': {
        const h = p.heal(p.stats.maxHp * 0.2);
        this.fx.floaters.add(p.x, 2.4, p.z, '+' + Math.round(h), '#5dff9a', 22, 0.9);
        this.audio.play('heal', { vol: 0.7 });
        this.fx.particles.burst(p.x, 1, p.z, new THREE.Color(0.4, 3, 1), { count: 20, speed: 5, size: 0.35, life: 0.6, up: 1.5 });
        break;
      }
      case 'shard': {
        this.stats.shards++;
        this.audio.play('shard', { vol: 0.35, gap: 0.03 });
        break;
      }
      case 'magnet': {
        this.pickups.vacuum();
        this.audio.play('levelup', { vol: 0.4, rate: 1.5 });
        this.ui.toast('VACUUM', '#ffffff');
        break;
      }
      default: break;
    }
  }

  addXp(v) {
    this.xp += v * this.player.stats.xpMul * this.combo.mul;
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed;
      this.level++;
      this.xpNeed = xpForLevel(this.level);
      this.pendingLevels++;
    }
  }

  // Weighted pick of 3 upgrades the player can still take.
  rollChoices() {
    const p = this.player;
    const wave = this.director.wave;
    const pool = Object.entries(UPGRADES).filter(([id, u]) => (p.levels[id] || 0) < u.max && (!u.minWave || wave >= u.minWave));
    const out = [];
    const n = Math.min(3, pool.length);
    while (out.length < n) {
      let total = 0;
      const cand = pool.filter(([id]) => !out.includes(id));
      const w = cand.map(([id, u]) => {
        let wt = RARITY[u.rarity].weight;
        if (p.levels[id]) wt *= 1.6; // favour deepening a build
        if (u.cat === 'weapon' && !p.levels[id] && this.ownedWeapons() >= 5) wt *= 0.15;
        total += wt; return wt;
      });
      let r = Math.random() * total;
      for (let i = 0; i < cand.length; i++) { r -= w[i]; if (r <= 0) { out.push(cand[i][0]); break; } }
    }
    return out;
  }

  ownedWeapons() { return Object.keys(this.player.levels).filter((k) => UPGRADES[k] && UPGRADES[k].cat === 'weapon' && this.player.levels[k]).length; }

  openLevelUp() {
    this.pendingLevels--;
    this.levelChoices = this.rollChoices();
    if (!this.levelChoices.length) { this.player.heal(30); return; }
    this.state = 'levelup';
    this.audio.play('levelup', { vol: 0.8 });
    this.ui.flash('rgba(120,220,255,0.25)');
    this.ui.show('levelup');
    this.ui.setCursor('menu');
  }

  applyUpgrade(id) {
    const p = this.player;
    p.levels[id] = (p.levels[id] || 0) + 1;
    p.recompute();
    if (id === 'maxhp') p.heal(20);
    if (id === 'dashcd') p.dashCharges = Math.min(p.dashCharges + 1, p.stats.dashCharges);
  }

  pickUpgrade(id) {
    if (this.state !== 'levelup') return;
    this.applyUpgrade(id);
    const p = this.player;
    this.fx.rings.spawn(p.x, p.z, p.color, 0.5, 5, 0.5);
    this.fx.particles.burst(p.x, 1, p.z, p.color, { count: 40, speed: 12, size: 0.45, life: 0.6, up: 1 });
    if (this.pendingLevels > 0) { this.openLevelUp(); return; }
    this.state = 'playing';
    this.ui.hide();
    this.ui.setCursor('aim');
    p.invuln = Math.max(p.invuln, 0.6);
  }

  reroll() {
    if (this.rerolls <= 0 || this.state !== 'levelup') return;
    this.rerolls--;
    this.levelChoices = this.rollChoices();
    this.ui.show('levelup');
  }

  unlock(id) {
    const c = CHARACTERS[id];
    if (this.save.unlocked[id] || this.save.shards < c.cost) return;
    this.save.shards -= c.cost;
    this.save.unlocked[id] = true;
    writeSave(this.save);
    this.audio.play('levelup');
    this.ui.show('select');
  }

  buy(id) {
    const it = META_SHOP[id];
    const lv = this.save.shop[id] || 0;
    const cost = it.base + it.step * lv;
    if (lv >= it.max || this.save.shards < cost) return;
    this.save.shards -= cost;
    this.save.shop[id] = lv + 1;
    writeSave(this.save);
    this.audio.play('levelup', { vol: 0.6 });
    this.ui.show('shop');
  }

  finishRun(win) {
    const s = this.save, st = this.stats, d = this.director;
    const greed = 1 + 0.1 * (s.shop.greed || 0);
    const earned = Math.round((st.shards + d.wave * 4 + st.kills * 0.04) * greed);
    const newBest = d.wave > s.best.wave;
    s.shards += earned;
    s.best.wave = Math.max(s.best.wave, d.wave);
    s.best.kills = Math.max(s.best.kills, st.kills);
    s.best.time = Math.max(s.best.time, st.time);
    if (win) s.best.wins++;
    writeSave(s);
    this.result = { wave: d.wave, time: st.time, kills: st.kills, level: this.level, bestCombo: this.combo.best, damage: st.damage, earned, newBest };
  }

  onPlayerDeath(abandon = false) {
    if (this.state === 'dead' || this.state === 'victory') return;
    this.state = 'dying';
    this.dyingT = abandon ? 0.01 : 1.8;
    this.ui.hide();
    this.finishRun(false);
    if (!abandon) {
      const p = this.player;
      this.audio.play('gameover', { vol: 1 });
      this.fx.particles.burst(p.x, 1, p.z, p.color, { count: 160, speed: 22, size: 0.7, life: 1.4, up: 0.8 });
      this.fx.rings.spawn(p.x, p.z, p.color, 0.5, 12, 1.2);
      this.world.ripple(p.x, p.z, 2);
      this.shake.add(1);
      p.group.visible = false;
    }
  }

  onVictory() {
    if (this.state !== 'playing') return;
    this.state = 'victory';
    this.finishRun(true);
    this.ui.showHud(false);
    this.audio.play('victory', { vol: 1 });
    this.audio.playMusic('menu');
    this.ui.show('victory');
    this.ui.setCursor('menu');
  }

  // ---------------------------------------------------------------- loop
  frame() {
    const now = performance.now();
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    const input = this.input;
    input.pollPad();

    if (this.ui.screen) this.ui.navigate(input);

    if (this.state === 'playing') {
      if (input.tapped('pause')) this.pause();
    } else if (this.state === 'paused') {
      if (input.tapped('pause') && this.ui.screen === 'pause') this.resume();
    }

    let simDt = 0;
    if (this.state === 'playing') {
      if (this.freeze > 0) { this.freeze -= dt; simDt = 0; } else simDt = dt * this.timeScale;
    } else if (this.state === 'dying') {
      simDt = dt * 0.25;
      this.dyingT -= dt;
      this.renderer.final.uniforms.uDesat.value = Math.min(0.85, this.renderer.final.uniforms.uDesat.value + dt);
      if (this.dyingT <= 0) {
        this.state = 'dead';
        this.ui.show('gameover');
        this.ui.setCursor('menu');
        this.ui.showHud(false);
        this.ui.bossBar(null);
        this.audio.playMusic('menu');
      }
    }

    if (this.state === 'playing' || this.state === 'dying') {
      this.simulate(simDt, input);
    } else if (this.state === 'menu' || this.state === 'dead' || this.state === 'victory') {
      this.attract(dt);
    }

    // FX always run in real time so frozen frames still sparkle
    const fxDt = this.state === 'levelup' || this.state === 'paused' ? 0 : (this.freeze > 0 ? dt * 0.15 : simDt || dt);
    this.fx.particles.update(fxDt);
    this.fx.rings.update(fxDt);
    this.fx.bolts.update(fxDt);
    this.shake.update(dt);
    this.updateCamera(dt);
    this.fx.floaters.update(fxDt, this.camera, this.save.settings.damageNumbers && this.state !== 'menu');

    const p = this.player;
    const danger = this.director.bossWave ? 0.6 : p.stats && p.hp / p.stats.maxHp < 0.3 && this.state === 'playing' ? 0.4 : 0;
    this.world.update(dt, this.time, this.state === 'menu' ? { x: Math.sin(this.time * 0.3) * 8, z: Math.cos(this.time * 0.2) * 8 } : p, danger);

    const fin = this.renderer.final.uniforms;
    const hurt = p.hurtFlash || 0;
    fin.uDamage.value = Math.max(hurt * 0.9, this.state === 'playing' && p.hp / p.stats.maxHp < 0.3 ? 0.25 + 0.15 * Math.sin(this.time * 6) : 0);
    fin.uAberration.value = hurt * 0.012 + this.shake.trauma * 0.006;

    if (this.state !== 'menu') this.ui.update(dt);
    this.renderer.render(this.time);
    input.endFrame();
  }

  simulate(dt, input) {
    const p = this.player;
    if (dt > 0) {
      this.stats.time += dt;
      this.runTimers(dt);
      input.updateAim(this.camera, p);
      if (!p.dead) p.update(dt, input);
      const firing = !p.dead && (this.save.settings.autofire || input.mouse.left || (input.usingPad && (input.pad.rx || input.pad.ry)));
      if (!p.dead) this.weapons.update(dt, firing);
      this.director.update(dt);
      this.enemies.update(dt);
      this.shots.update(dt);
      this.pickups.update(dt);
      this.combo.update(dt);
    }
    if (!p.dead) p.render(dt);
    this.enemies.render(this.time);
    this.shots.render(this.time);
    this.pickups.render(this.time);
    this.weapons.render();

    if (this.state === 'playing' && this.pendingLevels > 0 && this.freeze <= 0) this.openLevelUp();
  }

  attract(dt) {
    // slow orbit over the arena behind the menus
    this.enemies.render(this.time);
    this.shots.render(this.time);
    this.pickups.render(this.time);
  }

  updateCamera(dt) {
    const p = this.player;
    let tx, tz, look;
    if (this.state === 'menu') {
      const a = this.time * 0.06;
      this.camPos.lerp(new THREE.Vector3(Math.sin(a) * 34, 17, Math.cos(a) * 34), Math.min(1, dt * 1.5));
      this.camLook.lerp(new THREE.Vector3(0, 0, 0), Math.min(1, dt * 2));
    } else {
      const lead = 2.2;
      tx = p.x + (p.aimx || 0) * lead; tz = p.z + (p.aimz || 0) * lead;
      look = new THREE.Vector3(tx, 0, tz);
      const want = look.clone().add(CAM_OFFSET);
      this.camPos.lerp(want, Math.min(1, dt * 6));
      this.camLook.lerp(look, Math.min(1, dt * 8));
    }
    const s = this.shake;
    this.camera.position.set(this.camPos.x + s.ox, this.camPos.y + s.oy, this.camPos.z + s.oz);
    this.camera.lookAt(this.camLook.x + s.ox * 0.5, 0, this.camLook.z + s.oz * 0.5);
  }
}

export { FINAL_WAVE };
