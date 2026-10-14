import * as THREE from 'three';
import { neonMaterial } from '../engine/renderer.js';
import { ARENA_R } from './world.js';

const _c = new THREE.Color();
const RED = new THREE.Color(3, 0.2, 0.4);

// Glowing beam used for telegraphs and lasers.
class Beam {
  constructor(scene, color) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0, 0.5);
    this.mat = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.visible = false;
    this.base = color.clone();
    scene.add(this.mesh);
  }
  show(x, z, angle, len, width, intensity) {
    this.mesh.visible = true;
    this.mesh.position.set(x, 0.7, z);
    this.mesh.rotation.y = angle;
    this.mesh.scale.set(width, width * 0.6, len);
    this.mat.color.copy(this.base).multiplyScalar(intensity);
    this.mat.opacity = Math.min(1, intensity);
  }
  hide() { this.mesh.visible = false; }
  dispose() { this.mesh.parent && this.mesh.parent.remove(this.mesh); }
}

function distToBeam(px, pz, x, z, angle, len) {
  const dx = Math.sin(angle), dz = Math.cos(angle);
  const rx = px - x, rz = pz - z;
  const t = Math.max(0, Math.min(len, rx * dx + rz * dz));
  return Math.hypot(rx - dx * t, rz - dz * t);
}

class Boss {
  constructor(game, { name, hp, r, color }) {
    this.game = game;
    this.name = name;
    this.color = new THREE.Color(color);
    this.x = 0; this.z = -14;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.entity = game.enemies.addBoss(this, hp * game.director.bossScale, r);
    this.entity.x = this.x; this.entity.z = this.z;
    this.r = r;
    this.t = 0;
    this.attack = null;
    this.attackT = 0;
    this.cool = 2;
    this.queue = [];
    this.beams = [];
    this.flash = 0;
    this.enter = 1.6;
    this.dead = false;
    game.ui.bossBar(this);
  }

  beam(i) {
    if (!this.beams[i]) this.beams[i] = new Beam(this.game.scene, RED.clone());
    return this.beams[i];
  }

  onHit() { this.flash = 0.06; }

  get hpFrac() { return Math.max(0, this.entity.hp / this.entity.maxHp); }

  // shared helpers
  moveToward(dt, tx, tz, speed) {
    const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz);
    if (d > 0.1) { this.x += (dx / d) * Math.min(d, speed * dt); this.z += (dz / d) * Math.min(d, speed * dt); }
  }
  clampArena() {
    const r = Math.hypot(this.x, this.z), lim = ARENA_R - this.r;
    if (r > lim) { this.x *= lim / r; this.z *= lim / r; }
  }
  contact(dmg) {
    const p = this.game.player;
    if (Math.hypot(p.x - this.x, p.z - this.z) < this.r + p.r) p.hurt(dmg, this.x, this.z);
  }
  summon(type, n, radius = 3, opts = {}) {
    const g = this.game;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      g.director.spawnAt(type, this.x + Math.cos(a) * radius, this.z + Math.sin(a) * radius, opts);
    }
  }

  update(dt, e) {
    const g = this.game;
    this.t += dt;
    this.flash = Math.max(0, this.flash - dt);
    if (this.enter > 0) {
      this.enter -= dt;
      this.group.scale.setScalar(Math.max(0.01, 1 - this.enter / 1.6));
      this.group.position.set(this.x, 0, this.z);
      e.x = this.x; e.z = this.z;
      return;
    }
    this.group.scale.setScalar(1);
    if (this.attack) {
      this.attackT += dt;
      const done = this.attack.call(this, dt, this.attackT);
      if (done) { this.attack = null; this.cool = this.cooldown(); for (const b of this.beams) b && b.hide(); }
    } else {
      this.cool -= dt;
      this.idle(dt);
      if (this.cool <= 0) {
        if (!this.queue.length) this.queue = this.pattern();
        this.attack = this.queue.shift();
        this.attackT = 0;
      }
    }
    this.clampArena();
    e.x = this.x; e.z = this.z;
    this.contact(e.dmg);
    this.animate(dt);
  }

  cooldown() { return 0.9 + this.hpFrac * 0.8; }

  die() {
    const g = this.game;
    this.dead = true;
    for (const b of this.beams) b && b.dispose();
    g.fx.particles.burst(this.x, 1.5, this.z, this.color, { count: 260, speed: 30, size: 0.8, life: 1.4, up: 0.6 });
    g.fx.particles.burst(this.x, 1.5, this.z, _c.setRGB(4, 4, 4), { count: 80, speed: 18, size: 0.5, life: 0.8 });
    for (let i = 0; i < 4; i++) g.after(i * 0.12, () => g.fx.rings.spawn(this.x, this.z, this.color, 1, 14 + i * 4, 0.9));
    g.world.ripple(this.x, this.z, 2.5);
    g.shake.add(1);
    g.hitstop(0.35);
    g.audio.play('explode', { vol: 1, rate: 0.6 });
    g.pickups.dropXp(this.x, this.z, 160);
    g.pickups.drop('shard', this.x, this.z, 25);
    g.pickups.drop('heart', this.x, this.z, 3);
    g.shots.clearHostile();
    this.game.scene.remove(this.group);
    g.director.onBossDead(this);
    g.ui.bossBar(null);
  }
}

// ======================================================= WAVE 5: THE WARDEN
export class Warden extends Boss {
  constructor(game) {
    super(game, { name: 'THE WARDEN', hp: 1900, r: 2.0, color: 0xff2b6e });
    this.bodyMat = neonMaterial({ glow: 0.4, rim: 3 });
    this.bodyMat.emissive = new THREE.Color(2.6, 0.2, 0.7);
    this.body = new THREE.Mesh(new THREE.OctahedronGeometry(1.8), this.bodyMat);
    this.body.position.y = 2.2;
    const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 1.2), toneMapped: false });
    this.rings = [0, 1, 2].map((i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(2.6 + i * 0.5, 0.07, 6, 64), ringMat);
      m.position.y = 2.2;
      this.group.add(m);
      return m;
    });
    this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4, 5), toneMapped: false }));
    this.core.position.y = 2.2;
    this.group.add(this.body, this.core);
  }

  pattern() {
    const list = [this.burst, this.spiral, this.charge, this.burst, this.summonMites];
    if (this.hpFrac < 0.5) list.push(this.charge, this.spiral);
    return list.sort(() => Math.random() - 0.5);
  }

  idle(dt) {
    const p = this.game.player;
    const d = Math.hypot(p.x - this.x, p.z - this.z);
    const a = Math.atan2(this.z - p.z, this.x - p.x) + dt * 0.4;
    const want = 9;
    this.moveToward(dt, p.x + Math.cos(a) * want, p.z + Math.sin(a) * want, d > 14 ? 6 : 3.2);
  }

  burst(dt, t) {
    const g = this.game;
    const waves = this.hpFrac < 0.5 ? 4 : 3;
    const step = 0.45;
    const k = Math.floor(t / step);
    if (k < waves && Math.floor((t - dt) / step) !== k) {
      g.shots.radial(this.x, this.z, 22, 8.5, 14, k * 0.14);
      g.audio.play('shoot', { vol: 0.6, rate: 0.5 });
      g.fx.rings.spawn(this.x, this.z, this.color, 1, 4, 0.3);
    }
    return t > waves * step + 0.3;
  }

  spiral(dt, t) {
    const g = this.game;
    this.sp = (this.sp || 0) + dt;
    if (this.sp > 0.07) {
      this.sp = 0;
      const a = t * 2.4;
      for (let i = 0; i < 3; i++) {
        const aa = a + (i / 3) * Math.PI * 2;
        g.shots.hostile(this.x, this.z, Math.cos(aa) * 9, Math.sin(aa) * 9, 12, 0.28);
      }
    }
    return t > 3.2;
  }

  charge(dt, t) {
    const g = this.game, p = g.player;
    const beam = this.beam(0);
    if (t < 0.9) {
      if (t < 0.6) this.chargeA = Math.atan2(p.x - this.x, p.z - this.z);
      beam.show(this.x, this.z, this.chargeA, 26, 1.6 + Math.sin(t * 40) * 0.3, 0.25 + t * 0.4);
      return false;
    }
    beam.hide();
    if (!this.chargeStart) { this.chargeStart = true; g.audio.play('dash', { vol: 1, rate: 0.5 }); g.shake.add(0.3); }
    const sp = 30;
    this.x += Math.sin(this.chargeA) * sp * dt;
    this.z += Math.cos(this.chargeA) * sp * dt;
    g.fx.particles.burst(this.x, 1.5, this.z, this.color, { count: 4, speed: 4, size: 0.6, life: 0.4 });
    const r = Math.hypot(this.x, this.z);
    if (t > 1.7 || r > ARENA_R - this.r - 0.1) {
      this.chargeStart = false;
      g.shots.radial(this.x, this.z, 16, 7, 12);
      g.shake.add(0.4);
      g.world.ripple(this.x, this.z, 1);
      return true;
    }
    return false;
  }

  summonMites(dt, t) {
    if (t < 0.02) { this.summon('mite', this.hpFrac < 0.5 ? 10 : 7, 3.5); this.game.audio.play('spawn', { vol: 1 }); }
    return t > 0.8;
  }

  animate(dt) {
    this.group.position.set(this.x, 0, this.z);
    this.body.rotation.y += dt * 1.2;
    this.body.position.y = this.core.position.y = 2.2 + Math.sin(this.t * 2) * 0.2;
    this.rings.forEach((r, i) => { r.rotation.x = this.t * (0.8 + i * 0.3); r.rotation.y = this.t * (0.5 - i * 0.4); r.position.y = this.body.position.y; });
    this.bodyMat.emissive.setRGB(2.6, 0.2, 0.7).multiplyScalar(this.flash > 0 ? 2.2 : 1);
    this.core.scale.setScalar(1 + Math.sin(this.t * 8) * 0.15);
  }
}

// ===================================================== WAVE 10: THE COLOSSUS
export class Colossus extends Boss {
  constructor(game) {
    super(game, { name: 'THE COLOSSUS', hp: 9000, r: 2.6, color: 0x8a5cff });
    this.mats = [];
    this.cubes = [];
    const mat = neonMaterial({ glow: 0.35, rim: 2.6 });
    mat.emissive = new THREE.Color(1.2, 0.5, 3);
    this.bodyMat = mat;
    for (let x = -1; x <= 1; x += 2) for (let y = 0; y <= 1; y++) for (let z = -1; z <= 1; z += 2) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), mat);
      c.userData.home = new THREE.Vector3(x * 0.9, 1.2 + y * 1.8, z * 0.9);
      c.position.copy(c.userData.home);
      this.cubes.push(c);
      this.group.add(c);
    }
    this.eye = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1, 2), toneMapped: false }));
    this.eye.position.y = 2.1;
    this.group.add(this.eye);
    this.airborne = 0;
  }

  pattern() {
    const list = [this.slam, this.sweep, this.rain, this.slam, this.summonBrutes];
    if (this.hpFrac < 0.5) list.push(this.sweep, this.rain);
    return list.sort(() => Math.random() - 0.5);
  }

  idle(dt) {
    const p = this.game.player;
    this.moveToward(dt, p.x, p.z, 2.4);
  }

  slam(dt, t) {
    const g = this.game, p = g.player;
    if (t < 0.02) {
      this.slamX = p.x; this.slamZ = p.z;
      this.tele = g.fx.rings.telegraph(this.slamX, this.slamZ, RED, 5, 1.1);
      this.fromX = this.x; this.fromZ = this.z;
      g.audio.play('dash', { vol: 0.8, rate: 0.4 });
    }
    if (t < 1.1) {
      const k = t / 1.1;
      this.x = this.fromX + (this.slamX - this.fromX) * k;
      this.z = this.fromZ + (this.slamZ - this.fromZ) * k;
      this.airborne = Math.sin(k * Math.PI) * 7;
      return false;
    }
    if (!this.landed) {
      this.landed = true;
      this.airborne = 0;
      g.shake.add(0.8);
      g.world.ripple(this.x, this.z, 2);
      g.audio.play('explode', { vol: 1, rate: 0.5 });
      g.fx.rings.spawn(this.x, this.z, this.color, 1, 8, 0.6);
      g.fx.particles.burst(this.x, 0.4, this.z, this.color, { count: 80, speed: 20, size: 0.6, life: 0.7, up: 0.2 });
      if (Math.hypot(p.x - this.x, p.z - this.z) < 5 + p.r) p.hurt(32, this.x, this.z);
      g.shots.radial(this.x, this.z, this.hpFrac < 0.5 ? 28 : 20, 8, 14);
    }
    if (t > 1.6) { this.landed = false; return true; }
    return false;
  }

  sweep(dt, t) {
    const g = this.game, p = g.player;
    const n = this.hpFrac < 0.5 ? 2 : 1;
    if (t < 0.02) { this.sweepA = Math.atan2(p.x - this.x, p.z - this.z) - 1.2; this.sweepDir = Math.random() < 0.5 ? 1 : -1; if (this.sweepDir < 0) this.sweepA += 2.4; }
    const len = 34;
    for (let i = 0; i < n; i++) {
      const a = this.sweepA + i * Math.PI;
      const b = this.beam(i);
      if (t < 1.0) b.show(this.x, this.z, a, len, 0.35, 0.3 + t * 0.4);
      else {
        b.show(this.x, this.z, a, len, 1.1 + Math.sin(t * 50) * 0.15, 3);
        if (distToBeam(p.x, p.z, this.x, this.z, a, len) < 0.55 + p.r) p.hurt(26, this.x + Math.sin(a) * 5, this.z + Math.cos(a) * 5);
        if (Math.random() < 0.8) {
          const d = Math.random() * len;
          g.fx.particles.emit(this.x + Math.sin(a) * d, 0.7, this.z + Math.cos(a) * d, 0, 3, 0, RED, 0.5, 0.4, 2);
        }
      }
    }
    if (t >= 1.0) { this.sweepA += dt * 1.15 * this.sweepDir; if (t < 1.05) g.audio.play('nova', { vol: 0.6, rate: 1.6 }); }
    return t > 3.8;
  }

  rain(dt, t) {
    const g = this.game, p = g.player;
    if (t < 0.02) {
      this.drops = [];
      const n = this.hpFrac < 0.5 ? 9 : 6;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, d = i === 0 ? 0 : 2 + Math.random() * 6;
        const x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
        this.drops.push({ x, z, at: 1.0 + i * 0.12, done: false });
        g.fx.rings.telegraph(x, z, RED, 2.4, 1.0 + i * 0.12);
      }
    }
    for (const d of this.drops) {
      if (!d.done && t >= d.at) {
        d.done = true;
        g.fx.particles.burst(d.x, 0.4, d.z, this.color, { count: 30, speed: 12, size: 0.5, life: 0.5 });
        g.fx.rings.spawn(d.x, d.z, this.color, 0.5, 3, 0.4);
        g.audio.play('explode', { vol: 0.5, gap: 0.05 });
        g.shake.add(0.15);
        if (Math.hypot(p.x - d.x, p.z - d.z) < 2.4 + p.r * 0.5) p.hurt(22, d.x, d.z);
      }
    }
    return t > 2.4;
  }

  summonBrutes(dt, t) {
    if (t < 0.02) { this.summon('brute', this.hpFrac < 0.5 ? 3 : 2, 4); this.summon('mite', 8, 6); this.game.audio.play('spawn', { vol: 1 }); }
    return t > 1;
  }

  animate(dt) {
    this.group.position.set(this.x, this.airborne, this.z);
    this.group.rotation.y += dt * 0.5;
    this.cubes.forEach((c, i) => {
      const h = c.userData.home;
      const breathe = 1 + Math.sin(this.t * 2 + i) * 0.06 + (this.airborne > 0 ? 0.25 : 0);
      c.position.set(h.x * breathe, h.y, h.z * breathe);
      c.rotation.set(Math.sin(this.t + i) * 0.2, this.t * 0.3 * (i % 2 ? 1 : -1), 0);
    });
    this.bodyMat.emissive.setRGB(1.2, 0.5, 3).multiplyScalar(this.flash > 0 ? 2.2 : 1);
    this.eye.scale.setScalar(1 + Math.sin(this.t * 6) * 0.2);
  }
}

// =================================================== WAVE 15: THE RIFT HEART
export class Heart extends Boss {
  constructor(game) {
    super(game, { name: 'THE RIFT HEART', hp: 13000, r: 2.4, color: 0xffd23f });
    this.x = 0; this.z = 0;
    this.entity.x = 0; this.entity.z = 0;
    this.bodyMat = neonMaterial({ glow: 0.6, rim: 3.5 });
    this.bodyMat.emissive = new THREE.Color(3, 2, 0.4);
    this.body = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 0), this.bodyMat);
    this.body.position.y = 2.6;
    this.shell = new THREE.Mesh(new THREE.IcosahedronGeometry(3, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 1.2, 0.2), wireframe: true, toneMapped: false, transparent: true, opacity: 0.5 }));
    this.shell.position.y = 2.6;
    this.shards = [];
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.TetrahedronGeometry(0.5), this.bodyMat);
      this.shards.push(s);
      this.group.add(s);
    }
    this.group.add(this.body, this.shell);
    this.phase = 1;
  }

  update(dt, e) {
    const f = this.hpFrac;
    const newPhase = f > 0.66 ? 1 : f > 0.33 ? 2 : 3;
    if (newPhase !== this.phase) {
      this.phase = newPhase;
      this.queue = [];
      const g = this.game;
      g.ui.banner(newPhase === 2 ? 'THE HEART CRACKS' : 'FINAL PULSE', newPhase === 2 ? 'Phase II' : 'Phase III');
      g.audio.play('boss_roar', { vol: 1 });
      g.shake.add(0.8);
      g.shots.radial(this.x, this.z, 40, 10, 14);
      g.world.ripple(this.x, this.z, 2.5);
      if (newPhase === 3) { this.summon('brute', 2, 5, { elite: true }); }
    }
    super.update(dt, e);
  }

  cooldown() { return [0, 1.1, 0.8, 0.5][this.phase]; }

  pattern() {
    if (this.phase === 1) return [this.flower, this.summonWisps, this.flower, this.aimed].sort(() => Math.random() - 0.5);
    if (this.phase === 2) return [this.cross, this.flower, this.aimed, this.summonWisps].sort(() => Math.random() - 0.5);
    return [this.cross, this.storm, this.flower, this.aimed, this.storm].sort(() => Math.random() - 0.5);
  }

  idle(dt) {
    const p = this.game.player;
    const a = this.t * 0.25;
    this.moveToward(dt, Math.cos(a) * 4, Math.sin(a) * 4, 2);
    if (this.phase >= 2 && Math.random() < dt * 1.5) {
      const aa = Math.atan2(p.z - this.z, p.x - this.x);
      this.game.shots.hostile(this.x, this.z, Math.cos(aa) * 10, Math.sin(aa) * 10, 12, 0.3);
    }
  }

  flower(dt, t) {
    const g = this.game;
    this.fl = (this.fl || 0) + dt;
    const rate = this.phase === 3 ? 0.11 : 0.15;
    if (this.fl > rate) {
      this.fl = 0;
      const arms = this.phase === 1 ? 5 : 7;
      for (let i = 0; i < arms; i++) {
        const a = t * 1.6 + (i / arms) * Math.PI * 2;
        const b = -t * 1.1 + (i / arms) * Math.PI * 2;
        g.shots.hostile(this.x, this.z, Math.cos(a) * 8, Math.sin(a) * 8, 12, 0.28);
        if (this.phase >= 2) g.shots.hostile(this.x, this.z, Math.cos(b) * 6, Math.sin(b) * 6, 12, 0.28);
      }
    }
    return t > 3.5;
  }

  aimed(dt, t) {
    const g = this.game, p = g.player;
    const n = this.phase + 2;
    const step = 0.35;
    const k = Math.floor(t / step);
    if (k < n && Math.floor((t - dt) / step) !== k) {
      const base = Math.atan2(p.z - this.z, p.x - this.x);
      for (let i = -3; i <= 3; i++) {
        const a = base + i * 0.13;
        g.shots.hostile(this.x, this.z, Math.cos(a) * 13, Math.sin(a) * 13, 14, 0.3);
      }
      g.audio.play('shoot', { vol: 0.6, rate: 0.6 });
    }
    return t > n * step + 0.3;
  }

  cross(dt, t) {
    const g = this.game, p = g.player;
    const arms = this.phase === 3 ? 6 : 4;
    const len = 40;
    if (t < 0.02) { this.crossA = Math.random() * Math.PI; this.crossDir = Math.random() < 0.5 ? 1 : -1; }
    for (let i = 0; i < arms; i++) {
      const a = this.crossA + (i / arms) * Math.PI * 2;
      const b = this.beam(i);
      if (t < 1.1) b.show(this.x, this.z, a, len, 0.3, 0.3 + t * 0.4);
      else {
        b.show(this.x, this.z, a, len, 1.0 + Math.sin(t * 50) * 0.12, 3);
        if (distToBeam(p.x, p.z, this.x, this.z, a, len) < 0.5 + p.r) p.hurt(24, this.x + Math.sin(a) * 5, this.z + Math.cos(a) * 5);
      }
    }
    if (t >= 1.1) this.crossA += dt * (this.phase === 3 ? 0.75 : 0.55) * this.crossDir;
    if (t > 1.1 && t < 1.15) g.audio.play('nova', { vol: 0.6, rate: 1.4 });
    return t > 5;
  }

  storm(dt, t) {
    const g = this.game, p = g.player;
    this.st = (this.st || 0) + dt;
    if (this.st > 0.22) {
      this.st = 0;
      const x = p.x + (Math.random() - 0.5) * 12, z = p.z + (Math.random() - 0.5) * 12;
      g.fx.rings.telegraph(x, z, RED, 2, 0.8);
      g.after(0.8, () => {
        if (this.dead || g.state !== 'playing') return;
        g.fx.bolts.seg(x, 12, z, x, 0.2, z, _c.setRGB(3, 2, 0.5), 0.2);
        g.fx.particles.burst(x, 0.4, z, this.color, { count: 18, speed: 10, size: 0.4, life: 0.4 });
        g.audio.play('zap', { vol: 0.4, gap: 0.05, rate: 0.6 });
        if (Math.hypot(p.x - x, p.z - z) < 2 + p.r * 0.5) p.hurt(20, x, z);
      });
    }
    return t > 3.5;
  }

  summonWisps(dt, t) {
    if (t < 0.02) { this.summon('wisp', 6, 4); this.summon('spitter', 3, 6); this.game.audio.play('spawn', { vol: 1 }); }
    return t > 1;
  }

  animate(dt) {
    this.group.position.set(this.x, 0, this.z);
    const beat = Math.pow(Math.max(0, Math.sin(this.t * (2 + this.phase))), 8);
    this.body.scale.setScalar(1 + beat * 0.15);
    this.body.rotation.y += dt * 0.6;
    this.body.rotation.x += dt * 0.3;
    this.shell.rotation.y -= dt * 0.3;
    this.shell.rotation.z += dt * 0.2;
    this.shards.forEach((s, i) => {
      const a = this.t * (1 + this.phase * 0.3) + (i / 6) * Math.PI * 2;
      s.position.set(Math.cos(a) * 4, 2.6 + Math.sin(this.t * 2 + i) * 0.8, Math.sin(a) * 4);
      s.rotation.set(this.t * 2, this.t * 3, 0);
    });
    const ph = [0, 1, 1.4, 2][this.phase];
    this.bodyMat.emissive.setRGB(3, 2 / ph, 0.4).multiplyScalar((this.flash > 0 ? 2.2 : 1) * (1 + beat));
  }
}

export const BOSSES = { warden: Warden, colossus: Colossus, heart: Heart };
