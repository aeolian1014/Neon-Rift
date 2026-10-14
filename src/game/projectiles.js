import * as THREE from 'three';
import { ARENA_R } from './world.js';

const CAP = 1200;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const HOSTILE = new THREE.Color(3.0, 0.25, 1.6);
const HOSTILE_CORE = new THREE.Color(4, 3, 4);
const SPARK = new THREE.Color(2, 2, 2);
const MISSILE = new THREE.Color(3, 1.2, 0.3);

export class Projectiles {
  constructor(game) {
    this.game = game;
    this.friendly = [];
    this.enemy = [];
    this.pool = [];
    const boltGeo = new THREE.CapsuleGeometry(0.11, 0.8, 2, 6);
    boltGeo.rotateX(Math.PI / 2);
    this.boltMesh = new THREE.InstancedMesh(boltGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), CAP);
    this.boltMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.orbMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), CAP);
    this.orbMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    this.orbCore = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: HOSTILE_CORE, toneMapped: false }), CAP);
    for (const m of [this.boltMesh, this.orbMesh, this.orbCore]) { m.frustumCulled = false; m.count = 0; game.scene.add(m); }
    this.orbMesh.material.transparent = true;
    this.orbMesh.material.opacity = 0.55;
    this.orbMesh.material.depthWrite = false;
  }

  _get() { return this.pool.pop() || {}; }

  // Player shot.
  fire(x, z, dx, dz, o) {
    if (this.friendly.length >= CAP) return null;
    const s = this._get();
    Object.assign(s, {
      x, z, vx: dx * o.speed, vz: dz * o.speed, speed: o.speed, dmg: o.dmg, life: o.life,
      pierce: o.pierce || 0, bounce: o.bounce || 0, r: o.r || 0.25, hits: s.hits || [],
      color: o.color, crit: o.crit, kind: o.kind || 'bolt', target: o.target || null, turn: o.turn || 0,
      len: o.len || 1, blast: o.blast || 0, burn: o.burn || 0, dead: false, age: 0,
    });
    s.hits.length = 0;
    this.friendly.push(s);
    return s;
  }

  hostile(x, z, vx, vz, dmg, r = 0.3, life = 6) {
    if (this.enemy.length >= CAP) return;
    const s = this._get();
    Object.assign(s, { x, z, vx, vz, dmg, r, life, dead: false, age: 0 });
    this.enemy.push(s);
  }

  // Ring of hostile shots.
  radial(x, z, n, speed, dmg, offset = 0, r = 0.32) {
    for (let i = 0; i < n; i++) {
      const a = offset + (i / n) * Math.PI * 2;
      this.hostile(x, z, Math.cos(a) * speed, Math.sin(a) * speed, dmg, r);
    }
  }

  clearHostile(x, z, radius) {
    const g = this.game;
    for (const s of this.enemy) {
      if (s.dead) continue;
      if (radius == null || (s.x - x) ** 2 + (s.z - z) ** 2 < radius * radius) {
        s.dead = true;
        g.fx.particles.burst(s.x, 0.6, s.z, HOSTILE, { count: 3, speed: 3, size: 0.3, life: 0.3 });
      }
    }
  }

  update(dt) {
    const g = this.game, E = g.enemies, p = g.player;
    const timeMul = p.stats.timewarp ? 0.8 : 1;

    for (const s of this.friendly) {
      if (s.dead) continue;
      s.age += dt;
      s.life -= dt;
      if (s.life <= 0) { s.dead = true; if (s.kind === 'missile') this.blast(s); continue; }
      if (s.kind === 'missile') {
        if (!s.target || s.target.dead) s.target = E.nearest(s.x, s.z, 22);
        if (s.target && s.age > 0.15) {
          const tx = s.target.x - s.x, tz = s.target.z - s.z;
          const tl = Math.hypot(tx, tz) || 1;
          const sp = Math.hypot(s.vx, s.vz);
          const k = Math.min(1, s.turn * dt);
          s.vx += ((tx / tl) * sp - s.vx) * k;
          s.vz += ((tz / tl) * sp - s.vz) * k;
          const nl = Math.hypot(s.vx, s.vz) || 1;
          s.vx = (s.vx / nl) * sp * 1.01; s.vz = (s.vz / nl) * sp * 1.01;
        }
        if (Math.random() < 0.7) g.fx.particles.emit(s.x, 0.7, s.z, -s.vx * 0.1, 0.5, -s.vz * 0.1, MISSILE, 0.35, 0.35, 2);
      }
      s.x += s.vx * dt; s.z += s.vz * dt;
      if (s.x * s.x + s.z * s.z > (ARENA_R + 6) ** 2) { s.dead = true; continue; }

      E.query(s.x, s.z, s.r + 2.6, (e) => {
        if (e.spawnT > 0 || s.dead) return;
        const rr = s.r + e.r;
        if ((e.x - s.x) ** 2 + (e.z - s.z) ** 2 > rr * rr) return;
        if (s.hits.includes(e.id)) return;
        this.hitEnemy(s, e);
        if (s.dead) return false;
      });
    }

    for (const s of this.enemy) {
      if (s.dead) continue;
      s.age += dt;
      s.life -= dt;
      if (s.life <= 0) { s.dead = true; continue; }
      s.x += s.vx * dt * timeMul; s.z += s.vz * dt * timeMul;
      if (s.x * s.x + s.z * s.z > (ARENA_R + 4) ** 2) { s.dead = true; continue; }
      const rr = s.r + p.r * 0.75;
      if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < rr * rr) {
        if (p.hurt(s.dmg, s.x, s.z)) s.dead = true;
      }
    }

    this.compact(this.friendly);
    this.compact(this.enemy);
  }

  hitEnemy(s, e) {
    const g = this.game, P = g.player.stats;
    s.hits.push(e.id);
    const len = Math.hypot(s.vx, s.vz) || 1;
    const dx = s.vx / len, dz = s.vz / len;
    g.enemies.damage(e, s.dmg, { crit: s.crit, kx: dx, kz: dz, knock: s.kind === 'missile' ? 0 : 3.2 });
    g.fx.particles.burst(s.x, 0.7, s.z, s.color, { count: s.crit ? 10 : 5, speed: 7, size: 0.28, life: 0.25 });
    g.audio.play('hit', { vol: 0.35, gap: 0.04 });
    if (s.burn && !e.dead) { e.burnT = 3; e.burnDps = Math.max(e.burnDps, s.burn); }
    if (s.crit && P.thunder) g.weapons.strike(e, s.dmg * 0.8);
    if (s.blast) this.blast(s);
    if (s.kind === 'missile') { s.dead = true; return; }
    if (s.bounce > 0) {
      const next = g.enemies.nearest(s.x, s.z, 9, (o) => s.hits.includes(o.id));
      if (next) {
        s.bounce--;
        const nx = next.x - s.x, nz = next.z - s.z, nl = Math.hypot(nx, nz) || 1;
        s.vx = (nx / nl) * s.speed; s.vz = (nz / nl) * s.speed;
        s.life = Math.max(s.life, 0.6);
        return;
      }
    }
    if (s.pierce > 0) { s.pierce--; return; }
    s.dead = true;
  }

  blast(s) {
    const g = this.game;
    const R = s.blast;
    g.fx.particles.burst(s.x, 0.6, s.z, MISSILE, { count: 14 + R * 6, speed: 6 + R * 3, size: 0.45, life: 0.45 });
    g.fx.rings.spawn(s.x, s.z, MISSILE, 0.2, R, 0.3);
    g.audio.play('explode', { vol: 0.25, gap: 0.06, rate: 1.4 });
    const dmg = s.kind === 'missile' ? s.dmg : s.dmg * 0.5;
    g.enemies.query(s.x, s.z, R + 1.5, (e) => {
      if (s.kind !== 'missile' && s.hits.includes(e.id) && s.hits[s.hits.length - 1] === e.id) return;
      const d = Math.hypot(e.x - s.x, e.z - s.z);
      if (d < R + e.r) g.enemies.damage(e, dmg, { kx: (e.x - s.x) / (d || 1), kz: (e.z - s.z) / (d || 1), knock: 5, color: '#ffb36b' });
    });
  }

  compact(arr) {
    let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const s = arr[i];
      if (s.dead) { this.pool.push(s); continue; }
      arr[w++] = s;
    }
    arr.length = w;
  }

  render(time) {
    let n = 0;
    for (const s of this.friendly) {
      const len = Math.hypot(s.vx, s.vz) || 1;
      _q.setFromUnitVectors(_p.set(0, 0, 1), _s.set(s.vx / len, 0, s.vz / len));
      const k = s.kind === 'missile' ? 1.3 : s.len;
      _m.compose(_p.set(s.x, 0.7, s.z), _q, _s.set(k * (s.r / 0.25), k * (s.r / 0.25), k * (s.kind === 'missile' ? 0.8 : 1.2)));
      this.boltMesh.setMatrixAt(n, _m);
      this.boltMesh.setColorAt(n, s.kind === 'missile' ? MISSILE : s.color);
      n++;
    }
    this.boltMesh.count = n;
    this.boltMesh.instanceMatrix.needsUpdate = true;
    if (this.boltMesh.instanceColor) this.boltMesh.instanceColor.needsUpdate = true;

    let m = 0;
    for (const s of this.enemy) {
      const pulse = 1 + Math.sin(time * 20 + s.age * 10) * 0.12;
      const grow = Math.min(1, s.age * 8);
      _m.compose(_p.set(s.x, 0.7, s.z), _q.identity(), _s.setScalar(s.r * 1.6 * pulse * grow));
      this.orbMesh.setMatrixAt(m, _m);
      this.orbMesh.setColorAt(m, HOSTILE);
      _m.compose(_p, _q, _s.setScalar(s.r * 0.75 * grow));
      this.orbCore.setMatrixAt(m, _m);
      m++;
    }
    this.orbMesh.count = m; this.orbCore.count = m;
    this.orbMesh.instanceMatrix.needsUpdate = true;
    this.orbCore.instanceMatrix.needsUpdate = true;
    if (this.orbMesh.instanceColor) this.orbMesh.instanceColor.needsUpdate = true;
  }

  clear() {
    for (const s of this.friendly) this.pool.push(s);
    for (const s of this.enemy) this.pool.push(s);
    this.friendly.length = 0; this.enemy.length = 0;
    this.render(0);
  }
}

export { HOSTILE, SPARK, UP };
