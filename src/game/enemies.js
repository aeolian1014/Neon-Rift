import * as THREE from 'three';
import { ENEMIES } from './data.js';
import { neonMaterial } from '../engine/renderer.js';
import { ARENA_R } from './world.js';

const CAP = 500;
const CELL = 2.5;

function shapeGeo(shape) {
  switch (shape) {
    case 'tetra': return new THREE.TetrahedronGeometry(1);
    case 'cone': { const g = new THREE.ConeGeometry(0.55, 1.8, 4); g.rotateX(Math.PI / 2); return g; }
    case 'ico': return new THREE.IcosahedronGeometry(1, 0);
    case 'cube': return new THREE.BoxGeometry(1.3, 1.3, 1.3);
    case 'sphere': return new THREE.IcosahedronGeometry(1, 1);
    case 'dodeca': return new THREE.DodecahedronGeometry(1);
    case 'octa': { const g = new THREE.OctahedronGeometry(1); g.scale(0.8, 1.2, 0.8); return g; }
    default: return new THREE.IcosahedronGeometry(1, 0);
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const WHITE = new THREE.Color(6, 6, 6);
const GOLD = new THREE.Color(3.2, 2.2, 0.4);

export class EnemySystem {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.pool = [];
    this.grid = new Map();
    this.nextId = 1;
    this.meshes = {};
    this.shadow = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }),
      CAP,
    );
    this.shadow.frustumCulled = false;
    game.scene.add(this.shadow);
    for (const [type, def] of Object.entries(ENEMIES)) {
      const mesh = new THREE.InstancedMesh(shapeGeo(def.shape), neonMaterial({ glow: 0.25, rim: 2.4 }), CAP);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
      mesh.frustumCulled = false;
      mesh.count = 0;
      game.scene.add(mesh);
      this.meshes[type] = mesh;
      def._color = new THREE.Color(...def.color);
      def._pcolor = new THREE.Color(...def.color).multiplyScalar(0.6);
    }
  }

  get count() { return this.list.length; }

  spawn(type, x, z, opts = {}) {
    const def = ENEMIES[type];
    const g = this.game;
    const e = this.pool.pop() || {};
    const hpScale = g.director.hpScale;
    const elite = !!opts.elite;
    Object.assign(e, {
      id: this.nextId++, type, def, x, z, vx: 0, vz: 0, kx: 0, kz: 0,
      hp: def.hp * hpScale * (elite ? 6 : 1), maxHp: 0,
      r: def.r * (elite ? 1.5 : 1), size: def.size * (elite ? 1.5 : 1),
      speed: def.speed * (opts.speedMul || 1) * (0.92 + Math.random() * 0.16),
      dmg: def.dmg * g.director.dmgScale * (elite ? 1.5 : 1),
      mass: def.mass * (elite ? 4 : 1), elite,
      flash: 0, slow: 1, burnT: 0, burnDps: 0, burnTick: 0, bladeCd: 0, dashHit: 0,
      t: Math.random() * 10, state: 0, st: 0, dirx: 0, dirz: 0, yaw: 0, spawnT: 0.25,
      dead: false, boss: null, orbitDir: Math.random() < 0.5 ? 1 : -1,
    });
    e.maxHp = e.hp;
    this.list.push(e);
    return e;
  }

  // Bosses live in the same list so every weapon can hit them.
  addBoss(controller, hp, r) {
    const e = this.pool.pop() || {};
    Object.assign(e, {
      id: this.nextId++, type: 'boss', def: null, x: controller.x, z: controller.z, vx: 0, vz: 0, kx: 0, kz: 0,
      hp, maxHp: hp, r, size: r, speed: 0, dmg: 30, mass: 1000, elite: false,
      flash: 0, slow: 1, burnT: 0, burnDps: 0, burnTick: 0, bladeCd: 0, dashHit: 0, t: 0, state: 0, st: 0,
      dead: false, boss: controller, spawnT: 0,
    });
    this.list.push(e);
    return e;
  }

  // ---------------------------------------------------------- spatial grid
  rebuildGrid() {
    for (const arr of this.grid.values()) arr.length = 0;
    for (const e of this.list) {
      const k = ((Math.floor(e.x / CELL) + 512) << 10) | (Math.floor(e.z / CELL) + 512);
      let arr = this.grid.get(k);
      if (!arr) { arr = []; this.grid.set(k, arr); }
      arr.push(e);
    }
  }

  query(x, z, r, cb) {
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let gx = x0; gx <= x1; gx++) {
      for (let gz = z0; gz <= z1; gz++) {
        const arr = this.grid.get(((gx + 512) << 10) | (gz + 512));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const e = arr[i];
          if (e.dead) continue;
          if (cb(e) === false) return;
        }
      }
    }
  }

  nearest(x, z, maxR = 999, exclude = null) {
    let best = null, bd = maxR * maxR;
    for (const e of this.list) {
      if (e.dead || e.spawnT > 0 || (exclude && exclude(e))) continue;
      const d = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ---------------------------------------------------------- damage
  damage(e, amount, { crit = false, kx = 0, kz = 0, knock = 0, color = null, silent = false } = {}) {
    if (e.dead) return;
    const g = this.game;
    e.hp -= amount;
    e.flash = 0.08;
    if (knock && e.mass < 100) {
      const k = knock / e.mass;
      e.kx += kx * k; e.kz += kz * k;
    }
    g.stats.damage += amount;
    if (!silent) {
      const big = amount >= 100 ? 24 : amount >= 30 ? 20 : 16;
      g.fx.floaters.add(e.x, 1.2 + e.size, e.z, Math.round(amount).toString(), crit ? '#ffd23f' : (color || '#ffffff'), crit ? big + 6 : big, crit ? 0.85 : 0.6);
    }
    if (e.boss) e.boss.onHit && e.boss.onHit(amount);
    if (e.hp <= 0) this.kill(e);
  }

  kill(e) {
    if (e.dead) return;
    e.dead = true;
    const g = this.game;
    if (e.boss) { e.boss.die(); return; }
    const def = e.def;
    g.fx.particles.burst(e.x, 0.6, e.z, def._pcolor, { count: e.elite ? 50 : 18 + e.size * 10, speed: 9 + e.size * 4, size: 0.4 + e.size * 0.2, life: 0.7 });
    g.fx.particles.burst(e.x, 0.6, e.z, WHITE, { count: 6, speed: 5, size: 0.3, life: 0.25 });
    g.fx.rings.spawn(e.x, e.z, def._pcolor, 0.3, 1.6 + e.size, 0.35);
    g.audio.play('kill', { vol: 0.5, gap: 0.035 });
    g.shake.add(e.elite ? 0.35 : 0.04 + e.size * 0.03);
    g.onKill(e);
    const xp = def.xp * (e.elite ? 12 : 1);
    g.pickups.dropXp(e.x, e.z, xp);
    if (e.elite) {
      g.pickups.drop('shard', e.x, e.z, 3 + Math.floor(Math.random() * 4));
      g.hitstop(0.06);
    }
    if (Math.random() < 0.012 + (e.elite ? 0.5 : 0)) g.pickups.drop('heart', e.x, e.z);
    if (Math.random() < 0.004) g.pickups.drop('magnet', e.x, e.z);
    if (def.ai === 'split') {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const m = this.spawn('mite', e.x + Math.cos(a) * 0.8, e.z + Math.sin(a) * 0.8);
        m.spawnT = 0; m.kx = Math.cos(a) * 8; m.kz = Math.sin(a) * 8;
      }
    }
    if (def.ai === 'bomber') this.explodeBomber(e, false);
  }

  explodeBomber(e, triggered) {
    const g = this.game;
    const R = 3.2;
    g.fx.particles.burst(e.x, 0.5, e.z, e.def._color, { count: 40, speed: 16, size: 0.6, life: 0.6 });
    g.fx.rings.spawn(e.x, e.z, e.def._color, 0.5, R, 0.4);
    g.world.ripple(e.x, e.z, 0.6);
    g.audio.play('explode', { vol: 0.6 });
    g.shake.add(0.2);
    const p = g.player;
    if (triggered && Math.hypot(p.x - e.x, p.z - e.z) < R + p.r) p.hurt(e.dmg, e.x, e.z);
    // chain reaction: bombers hurt other enemies too
    this.query(e.x, e.z, R, (o) => {
      if (o === e || o.boss) return;
      const d = Math.hypot(o.x - e.x, o.z - e.z);
      if (d < R + o.r) this.damage(o, 40 * g.director.hpScale, { kx: (o.x - e.x) / (d || 1), kz: (o.z - e.z) / (d || 1), knock: 14 });
    });
  }

  // ---------------------------------------------------------- update
  update(dt) {
    const g = this.game, p = g.player;
    const timeMul = g.player.stats.timewarp ? 0.8 : 1;
    this.rebuildGrid();

    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (e.dead) continue;
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      if (e.spawnT > 0) { e.spawnT -= dt; continue; }
      if (e.bladeCd > 0) e.bladeCd -= dt;
      if (e.dashHit > 0) e.dashHit -= dt;

      // burn
      if (e.burnT > 0) {
        e.burnT -= dt; e.burnTick -= dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.33;
          this.damage(e, e.burnDps * 0.33, { color: '#ff8c3a' });
          g.fx.particles.emit(e.x + (Math.random() - 0.5) * e.r, 0.8, e.z + (Math.random() - 0.5) * e.r, 0, 2.5, 0, BURN, 0.35, 0.4, 1);
          if (e.dead) continue;
        }
      }

      if (e.boss) { e.boss.update(dt * timeMul, e); continue; }

      const dx = p.x - e.x, dz = p.z - e.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const nx = dx / dist, nz = dz / dist;
      const spd = e.speed * e.slow * timeMul;
      let tx = nx * spd, tz = nz * spd, accel = 6;

      switch (e.def.ai) {
        case 'dash':
          if (e.state === 0) {
            if (dist < 9 && e.t > 1) { e.state = 1; e.st = 0.55; }
          } else if (e.state === 1) {
            tx = tz = 0; e.st -= dt; e.dirx = nx; e.dirz = nz;
            if (e.st <= 0) { e.state = 2; e.st = 0.45; }
          } else if (e.state === 2) {
            tx = e.dirx * 17 * timeMul; tz = e.dirz * 17 * timeMul; accel = 30; e.st -= dt;
            if (Math.random() < 0.6) g.fx.particles.emit(e.x, 0.6, e.z, 0, 0, 0, e.def._pcolor, 0.4, 0.3, 4);
            if (e.st <= 0) { e.state = 3; e.st = 0.7; }
          } else {
            tx *= 0.3; tz *= 0.3; e.st -= dt;
            if (e.st <= 0) { e.state = 0; e.t = 0; }
          }
          break;
        case 'ranged': {
          if (dist < 8) { tx = -nx * spd; tz = -nz * spd; }
          else if (dist < 12.5) { tx = -nz * spd * 0.7 * e.orbitDir; tz = nx * spd * 0.7 * e.orbitDir; }
          e.st -= dt;
          if (e.st <= 0 && dist < 18) {
            e.st = 2.2 + Math.random() * 0.8;
            g.shots.hostile(e.x, e.z, nx * 9, nz * 9, e.dmg, 0.35);
            g.fx.particles.burst(e.x, 0.7, e.z, e.def._color, { count: 6, speed: 4, size: 0.3, life: 0.3 });
          }
          break;
        }
        case 'bomber':
          if (e.state === 0 && dist < 1.8 + p.r) { e.state = 1; e.st = 0.4; }
          if (e.state === 1) {
            tx *= 0.2; tz *= 0.2; e.st -= dt;
            e.flash = Math.sin(e.st * 60) > 0 ? 0.05 : 0;
            if (e.st <= 0) { e.dead = true; g.onKill(e); this.explodeBomber(e, true); g.pickups.dropXp(e.x, e.z, e.def.xp); continue; }
          }
          break;
        case 'orbit': {
          const want = 6.5;
          const tang = e.orbitDir;
          const radial = dist > want ? 1 : -0.5;
          if (e.state === 0) {
            tx = (nx * radial * 0.6 - nz * tang) * spd; tz = (nz * radial * 0.6 + nx * tang) * spd;
            e.st += dt;
            if (e.st > 3 + Math.random() * 3) { e.state = 1; e.st = 0.6; e.dirx = nx; e.dirz = nz; }
          } else {
            tx = e.dirx * spd * 2.4; tz = e.dirz * spd * 2.4; e.st -= dt;
            if (e.st <= 0) { e.state = 0; e.st = 0; }
          }
          break;
        }
        default: break;
      }

      e.vx += (tx - e.vx) * Math.min(1, accel * dt);
      e.vz += (tz - e.vz) * Math.min(1, accel * dt);
      e.x += (e.vx + e.kx) * dt;
      e.z += (e.vz + e.kz) * dt;
      const kd = Math.max(0, 1 - 8 * dt);
      e.kx *= kd; e.kz *= kd;
      e.slow = 1;

      // separation
      this.query(e.x, e.z, e.r + 1.2, (o) => {
        if (o === e || o.spawnT > 0) return;
        const ox = e.x - o.x, oz = e.z - o.z;
        const d2 = ox * ox + oz * oz;
        const rr = e.r + o.r;
        if (d2 < rr * rr && d2 > 0.0001) {
          const d = Math.sqrt(d2);
          const push = (rr - d) * 0.5 * (o.mass / (e.mass + o.mass)) * 2;
          e.x += (ox / d) * push; e.z += (oz / d) * push;
        }
      });

      // keep in arena
      const er = Math.hypot(e.x, e.z);
      if (er > ARENA_R + 3) { e.x *= (ARENA_R + 3) / er; e.z *= (ARENA_R + 3) / er; }

      // contact damage
      if (dist < e.r + p.r && e.def.ai !== 'bomber') {
        if (p.hurt(e.dmg, e.x, e.z)) { e.kx -= nx * 6; e.kz -= nz * 6; }
      }

      if (Math.abs(e.vx) + Math.abs(e.vz) > 0.1) {
        const want = Math.atan2(e.vx, e.vz);
        let d = want - e.yaw;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        e.yaw += d * Math.min(1, dt * 8);
      }
    }

    // compact dead entries
    let w = 0;
    for (let i = 0; i < this.list.length; i++) {
      const e = this.list[i];
      if (e.dead) { this.pool.push(e); continue; }
      this.list[w++] = e;
    }
    this.list.length = w;
  }

  render(time) {
    const counts = {};
    let sc = 0;
    for (const type in this.meshes) counts[type] = 0;
    for (const e of this.list) {
      if (e.boss) {
        _m.compose(_p.set(e.x, 0.04, e.z), _q.identity(), _s.set(e.r * 1.2, 1, e.r * 1.2));
        this.shadow.setMatrixAt(sc++, _m);
        continue;
      }
      const mesh = this.meshes[e.type];
      const i = counts[e.type]++;
      const spawnK = e.spawnT > 0 ? 1 - e.spawnT / 0.25 : 1;
      const bob = Math.sin(e.t * 4 + e.id) * 0.12;
      const hitSq = e.flash > 0 ? 1.18 : 1;
      let s = e.size * spawnK * hitSq;
      if (e.def.ai === 'bomber' && e.state === 1) s *= 1 + (0.4 - e.st) * 1.2;
      if (e.def.ai === 'dash' && e.state === 1) _p.set(e.x + (Math.random() - 0.5) * 0.15, e.size + 0.2, e.z + (Math.random() - 0.5) * 0.15);
      else _p.set(e.x, e.size + 0.2 + bob, e.z);
      const spin = e.def.shape === 'cone' ? 0 : e.t * (e.def.shape === 'cube' ? 0.6 : 1.6);
      _e.set(e.def.shape === 'cone' ? 0 : spin * 0.7, e.yaw + spin, 0);
      _q.setFromEuler(_e);
      _m.compose(_p, _q, _s.set(s, s, s));
      mesh.setMatrixAt(i, _m);
      if (e.flash > 0) _c.copy(WHITE);
      else if (e.elite) _c.copy(e.def._color).lerp(GOLD, 0.5 + 0.5 * Math.sin(time * 6));
      else if (e.burnT > 0) _c.copy(e.def._color).lerp(BURN, 0.35);
      else _c.copy(e.def._color);
      mesh.setColorAt(i, _c);
      _m.compose(_p.set(e.x, 0.04, e.z), _q.identity(), _s.set(e.r * 1.3, 1, e.r * 1.3));
      this.shadow.setMatrixAt(sc++, _m);
    }
    for (const type in this.meshes) {
      const mesh = this.meshes[type];
      mesh.count = counts[type];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    }
    this.shadow.count = sc;
    this.shadow.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const e of this.list) { e.dead = true; this.pool.push(e); }
    this.list.length = 0;
    this.render(0);
  }
}

const BURN = new THREE.Color(2.6, 0.8, 0.15);
