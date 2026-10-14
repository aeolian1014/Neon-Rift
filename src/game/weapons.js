import * as THREE from 'three';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const BOLT = new THREE.Color(0.6, 1.6, 3.2);
const FROST = new THREE.Color(0.4, 1.4, 2.6);
const DRONE = new THREE.Color(2.4, 2.8, 3.2);

export class Weapons {
  constructor(game) {
    this.game = game;
    this.bladeAngle = 0;
    this.chainT = 0;
    this.missileT = 0;
    this.frostTick = 0;
    this.droneT = [];
    this.shotColor = new THREE.Color();

    const bladeGeo = new THREE.ConeGeometry(0.22, 1.3, 3);
    bladeGeo.rotateZ(-Math.PI / 2);
    this.bladeMesh = new THREE.InstancedMesh(bladeGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), 12);
    this.bladeMesh.frustumCulled = false;
    this.bladeMesh.count = 0;
    game.scene.add(this.bladeMesh);

    this.droneMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: DRONE, toneMapped: false }), 6);
    this.droneMesh.frustumCulled = false;
    this.droneMesh.count = 0;
    game.scene.add(this.droneMesh);
    this.drones = [];

    const fg = new THREE.RingGeometry(0.97, 1, 64); fg.rotateX(-Math.PI / 2);
    this.frostRing = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: FROST, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }));
    const ffg = new THREE.CircleGeometry(1, 48); ffg.rotateX(-Math.PI / 2);
    this.frostFill = new THREE.Mesh(ffg, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.35, 0.7), transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.frostRing.position.y = 0.07; this.frostFill.position.y = 0.05;
    this.frostRing.visible = this.frostFill.visible = false;
    game.scene.add(this.frostRing, this.frostFill);
  }

  reset() {
    this.bladeAngle = 0; this.chainT = 0; this.missileT = 0; this.frostTick = 0;
    this.drones = [];
    this.fireT = 0;
    this.pendingNova = 0;
  }

  rollDamage(base) {
    const s = this.game.player.stats;
    const crit = Math.random() < s.crit;
    return { dmg: base * (crit ? s.critMult : 1) * (0.9 + Math.random() * 0.2), crit };
  }

  update(dt, firing) {
    const g = this.game, p = g.player, s = p.stats;
    this.shotColor.copy(p.color).multiplyScalar(2.6);

    // ---- main gun
    this.fireT -= dt;
    if (firing && this.fireT <= 0 && p.dashT <= 0) {
      this.fireT = 1 / s.fireRate;
      this.fireMain();
    }

    // ---- orbit blades
    const nb = s.blades ? s.blades + 1 : 0;
    this.bladeAngle += dt * 3.6;
    if (nb) {
      const R = 2.5 + s.blades * 0.15;
      const dmg = s.dmg * 0.9 * (1 + 0.15 * (s.blades - 1));
      for (let i = 0; i < nb; i++) {
        const a = this.bladeAngle + (i / nb) * Math.PI * 2;
        const bx = p.x + Math.cos(a) * R, bz = p.z + Math.sin(a) * R;
        g.enemies.query(bx, bz, 1.8, (e) => {
          if (e.bladeCd > 0 || e.spawnT > 0) return;
          if ((e.x - bx) ** 2 + (e.z - bz) ** 2 > (e.r + 0.65) ** 2) return;
          e.bladeCd = 0.3;
          const r = this.rollDamage(dmg);
          g.enemies.damage(e, r.dmg, { crit: r.crit, kx: Math.cos(a + 1.57), kz: Math.sin(a + 1.57), knock: 5 });
          g.fx.particles.burst(bx, 0.8, bz, this.shotColor, { count: 4, speed: 6, size: 0.25, life: 0.2 });
          g.audio.play('hit', { vol: 0.25, gap: 0.05, rate: 1.4 });
        });
      }
    }

    // ---- chain lightning
    if (s.chain) {
      this.chainT -= dt;
      if (this.chainT <= 0) {
        const first = g.enemies.nearest(p.x, p.z, 13);
        if (first) {
          this.chainT = Math.max(0.55, 1.4 - 0.15 * (s.chain - 1));
          this.chain(p.x, p.z, first, 2 + s.chain, s.dmg * 1.4);
        } else this.chainT = 0.2;
      }
    }

    // ---- drones
    while (this.drones.length < s.drones) this.drones.push({ x: p.x, z: p.z, t: Math.random() * 0.5 });
    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      const a = p.time * 1.2 + (i / this.drones.length) * Math.PI * 2;
      const tx = p.x + Math.cos(a) * 1.8, tz = p.z + Math.sin(a) * 1.8;
      d.x += (tx - d.x) * Math.min(1, dt * 6); d.z += (tz - d.z) * Math.min(1, dt * 6);
      d.t -= dt;
      if (d.t <= 0) {
        const tgt = g.enemies.nearest(d.x, d.z, 14);
        if (tgt) {
          d.t = 0.5;
          const dx = tgt.x - d.x, dz = tgt.z - d.z, l = Math.hypot(dx, dz) || 1;
          const r = this.rollDamage(s.dmg * 0.6);
          g.shots.fire(d.x, d.z, dx / l, dz / l, { speed: 32, dmg: r.dmg, crit: r.crit, life: 0.6, color: DRONE, r: 0.18, len: 0.7 });
        } else d.t = 0.15;
      }
    }

    // ---- missiles
    if (s.missiles) {
      this.missileT -= dt;
      if (this.missileT <= 0 && g.enemies.count > 0) {
        this.missileT = 2.2;
        const n = s.missiles;
        for (let i = 0; i < n; i++) {
          const a = Math.atan2(p.aimz, p.aimx) + Math.PI + (i - (n - 1) / 2) * 0.5;
          const r = this.rollDamage(s.dmg * 2.2);
          g.shots.fire(p.x, p.z, Math.cos(a), Math.sin(a), { kind: 'missile', speed: 16, turn: 5, dmg: r.dmg, crit: r.crit, life: 3, color: DRONE, r: 0.3, blast: 2.2 + s.missiles * 0.15 });
        }
        g.audio.play('missile', { vol: 0.4 });
      }
    }

    // ---- frost field
    const fr = s.frost ? 3.2 + s.frost * 0.7 : 0;
    this.frostRing.visible = this.frostFill.visible = !!s.frost;
    if (s.frost) {
      this.frostRing.position.x = this.frostFill.position.x = p.x;
      this.frostRing.position.z = this.frostFill.position.z = p.z;
      const pulse = 1 + Math.sin(p.time * 3) * 0.02;
      this.frostRing.scale.setScalar(fr * pulse); this.frostFill.scale.setScalar(fr * pulse);
      this.frostTick -= dt;
      const tick = this.frostTick <= 0;
      if (tick) this.frostTick = 0.5;
      const slow = 0.7 - 0.08 * (s.frost - 1);
      g.enemies.query(p.x, p.z, fr + 1, (e) => {
        if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 > (fr + e.r) ** 2) return;
        e.slow = Math.min(e.slow, e.boss ? 0.85 : slow);
        if (tick) g.enemies.damage(e, s.dmg * 0.35 * s.frost, { color: '#8fdcff', silent: true });
      });
      if (Math.random() < 0.5) {
        const a = Math.random() * Math.PI * 2, rr = Math.random() * fr;
        g.fx.particles.emit(p.x + Math.cos(a) * rr, 0.2, p.z + Math.sin(a) * rr, 0, 1.2, 0, FROST, 0.22, 0.8, 1);
      }
    }

    if (this.pendingNova > 0) {
      this.pendingNova -= dt;
      if (this.pendingNova <= 0) this.novaBlast(false);
    }
  }

  fireMain() {
    const g = this.game, p = g.player, s = p.stats;
    const base = Math.atan2(p.aimz, p.aimx);
    const ox = p.x + p.aimx * 0.9, oz = p.z + p.aimz * 0.9;
    if (s.weapon === 'scatter') {
      const n = 5 + s.shots - 1;
      const spread = 0.55 + 0.04 * n;
      for (let i = 0; i < n; i++) {
        const a = base + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0) + (Math.random() - 0.5) * 0.06;
        const r = this.rollDamage(s.dmg * 0.62);
        g.shots.fire(ox, oz, Math.cos(a), Math.sin(a), {
          speed: s.projSpeed * (0.75 + Math.random() * 0.15), dmg: r.dmg, crit: r.crit, life: s.range * 0.55,
          pierce: s.pierce, bounce: s.ricochet, color: this.shotColor, r: 0.2, len: 0.7,
          blast: s.explosive ? 1.0 + 0.3 * s.explosive : 0, burn: s.burn ? s.dmg * 0.35 * (1 + 0.5 * (s.burn - 1)) : 0,
        });
      }
      g.audio.play('shoot', { vol: 0.5, rate: 0.7 });
      g.shake.add(0.06);
    } else {
      const n = s.shots;
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * s.spread;
        const r = this.rollDamage(s.dmg);
        g.shots.fire(ox, oz, Math.cos(a), Math.sin(a), {
          speed: s.projSpeed, dmg: r.dmg, crit: r.crit, life: s.range,
          pierce: s.pierce, bounce: s.ricochet, color: this.shotColor, r: 0.25 + (r.crit ? 0.05 : 0),
          blast: s.explosive ? 1.0 + 0.3 * s.explosive : 0, burn: s.burn ? s.dmg * 0.35 * (1 + 0.5 * (s.burn - 1)) : 0,
        });
      }
      g.audio.play('shoot', { vol: 0.35 });
    }
    g.fx.particles.burst(ox, 1, oz, this.shotColor, { count: 3, speed: 4, size: 0.3, life: 0.12 });
  }

  chain(fx, fz, first, jumps, dmg) {
    const g = this.game;
    const hit = new Set();
    let cur = first, px = fx, pz = fz;
    for (let j = 0; j < jumps && cur; j++) {
      hit.add(cur.id);
      g.fx.bolts.arc(px, pz, cur.x, cur.z, BOLT, 0.18);
      const r = this.rollDamage(dmg);
      g.enemies.damage(cur, r.dmg, { crit: r.crit, color: '#9fdcff' });
      g.fx.particles.burst(cur.x, 0.8, cur.z, BOLT, { count: 6, speed: 6, size: 0.3, life: 0.25 });
      px = cur.x; pz = cur.z;
      cur = g.enemies.nearest(px, pz, 6.5, (e) => hit.has(e.id));
    }
    g.audio.play('zap', { vol: 0.45, gap: 0.05 });
  }

  // Stormcaller: lightning from the sky on crit.
  strike(e, dmg) {
    const g = this.game;
    if (Math.random() > 0.35) return;
    g.fx.bolts.arc(e.x + (Math.random() - 0.5) * 2, e.z - 1, e.x, e.z, BOLT, 0.2, 9);
    g.fx.bolts.seg(e.x, 9, e.z - 1, e.x, 0.3, e.z, BOLT, 0.15);
    g.enemies.query(e.x, e.z, 2.5, (o) => {
      if ((o.x - e.x) ** 2 + (o.z - e.z) ** 2 < 2.2 * 2.2) g.enemies.damage(o, dmg, { color: '#9fdcff' });
    });
    g.fx.rings.spawn(e.x, e.z, BOLT, 0.2, 2.2, 0.25);
    g.audio.play('zap', { vol: 0.35, gap: 0.08, rate: 0.7 });
  }

  nova(free) {
    const g = this.game, s = g.player.stats;
    this.novaBlast(free);
    if (s.supernova) this.pendingNova = 0.35;
  }

  novaBlast() {
    const g = this.game, p = g.player, s = p.stats;
    const R = 7.5;
    g.audio.play('nova', { vol: 0.9 });
    g.shake.add(0.5);
    g.world.ripple(p.x, p.z, 1.4);
    g.fx.rings.spawn(p.x, p.z, p.color, 0.5, R, 0.45);
    g.fx.rings.spawn(p.x, p.z, _c.setRGB(3, 3, 3), 0.5, R * 0.8, 0.3);
    g.fx.particles.burst(p.x, 0.8, p.z, p.color, { count: 90, speed: 26, size: 0.5, life: 0.6, up: 0.15, drag: 3 });
    g.shots.clearHostile(p.x, p.z, R);
    g.enemies.query(p.x, p.z, R + 1.5, (e) => {
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d > R + e.r) return;
      const r = this.rollDamage(s.novaDmg * (s.dmg / 10));
      g.enemies.damage(e, r.dmg, { crit: r.crit, kx: (e.x - p.x) / (d || 1), kz: (e.z - p.z) / (d || 1), knock: 26 });
      if (s.supernova && !e.dead) { e.burnT = 3; e.burnDps = Math.max(e.burnDps, s.dmg * 1.5); }
    });
    g.hitstop(0.05);
  }

  dashHit() {
    const g = this.game, p = g.player, s = p.stats;
    const R = 1.4 + 0.3 * s.overdrive;
    g.enemies.query(p.x, p.z, R + 1.2, (e) => {
      if (e.dashHit > 0) return;
      if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 > (R + e.r) ** 2) return;
      e.dashHit = 0.4;
      const r = this.rollDamage(s.dmg * 3 * (1 + 0.6 * (s.overdrive - 1)));
      g.enemies.damage(e, r.dmg, { crit: r.crit, kx: -p.dashDir.z, kz: p.dashDir.x, knock: 10 });
      g.fx.particles.burst(e.x, 0.8, e.z, p.color, { count: 10, speed: 9, size: 0.35, life: 0.3 });
    });
  }

  render() {
    const g = this.game, p = g.player, s = p.stats;
    const nb = s.blades ? s.blades + 1 : 0;
    const R = 2.5 + s.blades * 0.15;
    for (let i = 0; i < nb; i++) {
      const a = this.bladeAngle + (i / nb) * Math.PI * 2;
      _e.set(0, -a, 0);
      _q.setFromEuler(_e);
      _m.compose(_p.set(p.x + Math.cos(a) * R, 0.9, p.z + Math.sin(a) * R), _q, _s.set(1, 1, 1));
      this.bladeMesh.setMatrixAt(i, _m);
      this.bladeMesh.setColorAt(i, this.shotColor);
    }
    this.bladeMesh.count = nb;
    this.bladeMesh.instanceMatrix.needsUpdate = true;
    if (this.bladeMesh.instanceColor) this.bladeMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < this.drones.length; i++) {
      const d = this.drones[i];
      _e.set(p.time * 3, p.time * 4, 0);
      _q.setFromEuler(_e);
      _m.compose(_p.set(d.x, 1.6 + Math.sin(p.time * 4 + i) * 0.15, d.z), _q, _s.set(1, 1, 1));
      this.droneMesh.setMatrixAt(i, _m);
    }
    this.droneMesh.count = this.drones.length;
    this.droneMesh.instanceMatrix.needsUpdate = true;
  }
}
