import * as THREE from 'three';
import { neonMaterial } from '../engine/renderer.js';
import { ARENA_R } from './world.js';
import { CHARACTERS, META_SHOP } from './data.js';

const _c = new THREE.Color();

export class Player {
  constructor(game) {
    this.game = game;
    this.group = new THREE.Group();
    this.color = new THREE.Color(0x00e5ff);

    const bodyMat = neonMaterial({ glow: 0.5, rim: 3 });
    bodyMat.emissive = this.color.clone();
    this.bodyMat = bodyMat;
    const body = new THREE.Mesh(new THREE.OctahedronGeometry(0.62, 0), bodyMat);
    body.scale.set(1, 1.35, 1);
    body.position.y = 1.05;
    this.body = body;

    const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4), toneMapped: false });
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), coreMat);
    core.position.y = 1.05;
    this.core = core;

    this.ringMat = new THREE.MeshBasicMaterial({ color: this.color.clone().multiplyScalar(3), toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.05, 6, 48), this.ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.55;
    this.ring = ring;

    const gunGeo = new THREE.BoxGeometry(0.16, 0.16, 0.7);
    gunGeo.translate(0, 0, 0.75);
    this.gun = new THREE.Mesh(gunGeo, this.ringMat);
    this.gun.position.y = 1.0;

    // aim line on the floor
    const aimGeo = new THREE.PlaneGeometry(0.08, 3.5);
    aimGeo.rotateX(-Math.PI / 2);
    aimGeo.translate(0, 0.07, 2.6);
    this.aimMat = new THREE.MeshBasicMaterial({ color: this.color.clone().multiplyScalar(1.2), transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false });
    this.aimLine = new THREE.Mesh(aimGeo, this.aimMat);

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.6, depthWrite: false }));
    shadow.position.y = 0.03;

    // dash charge pips
    this.pips = [];
    for (let i = 0; i < 3; i++) {
      const pip = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), toneMapped: false }));
      this.pips.push(pip);
      this.group.add(pip);
    }

    this.group.add(body, core, ring, this.gun, this.aimLine, shadow);
    game.scene.add(this.group);
    this.reset('volt', {});
  }

  reset(charId, meta) {
    const ch = CHARACTERS[charId];
    this.charId = charId;
    this.char = ch;
    this.x = 0; this.z = 0; this.vx = 0; this.vz = 0; this.r = 0.6;
    this.levels = {};
    for (const [k, v] of Object.entries(ch.start)) this.levels[k] = v;
    this.meta = meta;
    this.recompute();
    this.hp = this.stats.maxHp;
    this.invuln = 0; this.hurtFlash = 0;
    this.dashT = 0; this.dashCharges = this.stats.dashCharges; this.dashRecharge = 0; this.dashDir = { x: 0, z: 1 };
    this.novaT = 0;
    this.fireT = 0;
    this.aimx = 0; this.aimz = 1;
    this.dead = false;
    this.revives = meta.revive || 0;
    this.yaw = 0;
    this.time = 0;
    this.color.set(ch.color);
    this.bodyMat.emissive.copy(this.color);
    this.ringMat.color.copy(this.color).multiplyScalar(3);
    this.aimMat.color.copy(this.color).multiplyScalar(1.2);
    this.group.visible = true;
  }

  // Derive every number from character + meta + run upgrades.
  recompute() {
    const L = (k) => this.levels[k] || 0;
    const ch = this.char, m = this.meta || {};
    const prevMax = this.stats ? this.stats.maxHp : null;
    const s = {
      weapon: ch.weapon,
      dmg: 10 * (1 + 0.2 * L('damage')) * (1 + 0.06 * (m.power || 0)) * (L('glass') ? 1.7 : 1) * (L('bullethell') ? 0.85 : 1),
      fireRate: (ch.weapon === 'scatter' ? 1.7 : 4.2) * (1 + 0.15 * L('firerate')),
      shots: 1 + L('multishot') + (L('bullethell') ? 3 : 0),
      spread: L('bullethell') ? 0.16 : 0.1,
      pierce: L('pierce'),
      ricochet: L('ricochet'),
      crit: 0.05 + 0.08 * L('crit'),
      critMult: 2 + 0.5 * L('critdmg'),
      projSpeed: 30 * (1 + 0.2 * L('velocity')),
      range: 0.75 * (1 + 0.2 * L('velocity')),
      maxHp: Math.round(((ch.stats.maxHp || 100) + 20 * L('maxhp') + 10 * (m.vitality || 0)) * (L('glass') ? 0.5 : 1)),
      regen: 0.6 * L('regen'),
      speed: (ch.stats.speed || 9) * (1 + 0.08 * L('speed')) * (1 + 0.04 * (m.agility || 0)),
      magnet: 3.2 * (1 + 0.5 * L('magnet')),
      armor: 1 - 0.12 * L('armor'),
      dashCd: (ch.stats.dashCd || 1.1) * Math.pow(0.85, L('dashcd')),
      dashCharges: 1 + (L('dashcd') >= 2 ? 1 : 0) + (L('dashcd') >= 4 ? 1 : 0),
      novaCd: 9 * Math.pow(0.82, L('novacd')),
      novaDmg: 45 * (1 + 0.3 * L('novacd')),
      xpMul: 1 + 0.08 * (m.wisdom || 0),
      blades: L('blades'), chain: L('chain'), drones: L('drones'), missiles: L('missiles'),
      frost: L('frost'), explosive: L('explosive'), burn: L('burn'), overdrive: L('overdrive'),
      thunder: L('thunder'), timewarp: L('timewarp'), vampire: L('vampire'), supernova: L('supernova'),
    };
    this.stats = s;
    if (prevMax != null && s.maxHp !== prevMax) {
      if (s.maxHp > prevMax) this.hp += s.maxHp - prevMax;
      this.hp = Math.min(this.hp, s.maxHp);
    }
  }

  hurt(amount, fx, fz) {
    const g = this.game;
    if (this.invuln > 0 || this.dead) return false;
    if (g.godMode) { g.stats.hurt += amount * this.stats.armor; this.invuln = 0.6; return true; }
    const dmg = amount * this.stats.armor;
    this.hp -= dmg;
    this.invuln = 0.6;
    this.hurtFlash = 1;
    const dx = this.x - fx, dz = this.z - fz, d = Math.hypot(dx, dz) || 1;
    this.vx += (dx / d) * 10; this.vz += (dz / d) * 10;
    g.fx.particles.burst(this.x, 1, this.z, _c.setRGB(3, 0.3, 0.4), { count: 22, speed: 10, size: 0.4, life: 0.5 });
    g.fx.floaters.add(this.x, 2.2, this.z, '-' + Math.round(dmg), '#ff4466', 22, 0.8);
    g.audio.play('hurt', { vol: 0.8, gap: 0.1 });
    g.shake.add(0.45);
    g.hitstop(0.07);
    g.stats.hurt += dmg;
    g.combo.break();
    if (this.hp <= 0) {
      if (this.revives > 0) {
        this.revives--;
        this.hp = this.stats.maxHp * 0.5;
        this.invuln = 2.5;
        g.weapons.nova(true);
        g.ui.banner('SECOND LIFE', 'Revived');
        g.audio.play('heal');
      } else {
        this.hp = 0;
        this.dead = true;
        g.onPlayerDeath();
      }
    }
    return true;
  }

  heal(n) {
    const before = this.hp;
    this.hp = Math.min(this.stats.maxHp, this.hp + n);
    return this.hp - before;
  }

  update(dt, input) {
    const g = this.game, s = this.stats;
    this.time += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
    if (s.regen) this.heal(s.regen * dt);

    // aim
    const ax = input.aim.x - this.x, az = input.aim.z - this.z;
    const al = Math.hypot(ax, az);
    if (al > 0.3) { this.aimx = ax / al; this.aimz = az / al; }

    // dash charges
    if (this.dashCharges < s.dashCharges) {
      this.dashRecharge += dt;
      if (this.dashRecharge >= s.dashCd) { this.dashRecharge = 0; this.dashCharges++; }
    } else this.dashRecharge = 0;
    this.novaT = Math.max(0, this.novaT - dt);

    const mv = input.moveVector();
    if (this.dashT > 0) {
      this.dashT -= dt;
      const sp = 34;
      this.vx = this.dashDir.x * sp; this.vz = this.dashDir.z * sp;
      g.fx.particles.emit(this.x, 1, this.z, 0, 0, 0, _c.copy(this.color).multiplyScalar(2), 0.9, 0.3, 4);
      if (s.overdrive) g.weapons.dashHit();
    } else {
      const sp = s.speed;
      const k = Math.min(1, dt * 14);
      this.vx += (mv.x * sp - this.vx) * k;
      this.vz += (mv.z * sp - this.vz) * k;
      if (input.any('Space', 'ShiftLeft', 'PadA', 'PadLB') && this.dashCharges > 0) {
        this.dashCharges--;
        this.dashT = 0.16;
        this.invuln = Math.max(this.invuln, 0.24);
        const ml = Math.hypot(mv.x, mv.z);
        this.dashDir = ml > 0.1 ? { x: mv.x / ml, z: mv.z / ml } : { x: this.aimx, z: this.aimz };
        g.audio.play('dash', { vol: 0.6 });
        g.fx.rings.spawn(this.x, this.z, this.color, 0.4, 2.2, 0.3);
        g.stats.dashes++;
      }
    }
    if (input.any('Mouse2', 'KeyQ', 'KeyE', 'PadB', 'PadRB') && this.novaT <= 0) {
      this.novaT = s.novaCd;
      g.weapons.nova(false);
    }

    this.x += this.vx * dt; this.z += this.vz * dt;
    const r = Math.hypot(this.x, this.z);
    const lim = ARENA_R - this.r;
    if (r > lim) { this.x *= lim / r; this.z *= lim / r; }
  }

  render(dt) {
    const t = this.time;
    this.group.position.set(this.x, 0, this.z);
    const want = Math.atan2(this.aimx, this.aimz);
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 20);
    this.gun.rotation.y = this.yaw;
    this.aimLine.rotation.y = this.yaw;
    this.body.rotation.y = t * 1.5;
    const lean = Math.min(0.35, Math.hypot(this.vx, this.vz) * 0.025);
    this.body.rotation.x = lean * Math.cos(this.yaw);
    this.body.rotation.z = -lean * Math.sin(this.yaw);
    this.body.position.y = 1.05 + Math.sin(t * 3) * 0.08;
    this.core.position.y = this.body.position.y;
    this.ring.rotation.z = t * 2;
    this.ring.scale.setScalar(1 + Math.sin(t * 5) * 0.04);
    const blink = this.invuln > 0 && this.dashT <= 0 && Math.sin(t * 40) > 0;
    this.body.visible = !blink;
    const hurt = this.hurtFlash;
    this.bodyMat.emissive.copy(this.color).lerp(_c.setRGB(3, 0.2, 0.3), hurt);
    const n = this.stats.dashCharges;
    for (let i = 0; i < 3; i++) {
      const pip = this.pips[i];
      pip.visible = i < n;
      const a = this.yaw + Math.PI + (i - (n - 1) / 2) * 0.45;
      pip.position.set(Math.sin(a) * 1.15, 0.55, Math.cos(a) * 1.15);
      pip.material.color.setScalar(i < this.dashCharges ? 3 : 0.25);
    }
  }
}

export function metaLevels(save) {
  const out = {};
  for (const k of Object.keys(META_SHOP)) out[k] = save.shop[k] || 0;
  return out;
}
