import * as THREE from 'three';

const CAP = 700;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

const GEM_COLORS = [
  { min: 0, color: new THREE.Color(0.3, 2.6, 0.9), size: 0.22 },
  { min: 5, color: new THREE.Color(0.3, 1.4, 3.0), size: 0.32 },
  { min: 20, color: new THREE.Color(2.2, 0.5, 3.0), size: 0.45 },
  { min: 80, color: new THREE.Color(3.2, 2.4, 0.5), size: 0.6 },
];
const HEART = new THREE.Color(3.2, 0.4, 0.7);
const SHARD = new THREE.Color(1.2, 2.4, 3.2);
const MAGNET = new THREE.Color(3, 3, 3);

export class Pickups {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.pool = [];
    const mk = (geo) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ toneMapped: false }), CAP);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
      m.frustumCulled = false; m.count = 0;
      game.scene.add(m);
      return m;
    };
    this.gemMesh = mk(new THREE.OctahedronGeometry(1));
    const heart = new THREE.Shape();
    heart.moveTo(0, -0.9);
    heart.bezierCurveTo(-1.4, 0.1, -0.7, 1.1, 0, 0.45);
    heart.bezierCurveTo(0.7, 1.1, 1.4, 0.1, 0, -0.9);
    const hg = new THREE.ExtrudeGeometry(heart, { depth: 0.35, bevelEnabled: false });
    hg.center();
    this.heartMesh = mk(hg);
    this.shardMesh = mk(new THREE.TetrahedronGeometry(1));
    this.magnetMesh = mk(new THREE.TorusGeometry(0.6, 0.18, 8, 20));
  }

  _add(type, x, z, value) {
    let it;
    if (this.items.length >= CAP) {
      if (type !== 'xp') return;
      // too many gems: fold the value into the nearest one
      let best = null, bd = 1e9;
      for (const o of this.items) {
        if (o.type !== 'xp') continue;
        const d = (o.x - x) ** 2 + (o.z - z) ** 2;
        if (d < bd) { bd = d; best = o; }
      }
      if (best) best.value += value;
      return;
    }
    it = this.pool.pop() || {};
    const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 3;
    Object.assign(it, { type, x, z, value, vx: Math.cos(a) * s, vz: Math.sin(a) * s, y: 0.5, vy: 4 + Math.random() * 2, pulled: false, t: Math.random() * 6, dead: false, age: 0 });
    this.items.push(it);
  }

  dropXp(x, z, xp) {
    // split into a few gems so kills feel like a payout
    let left = Math.round(xp);
    while (left > 0) {
      const v = left >= 80 ? 80 : left >= 20 ? 20 : left >= 5 ? 5 : 1;
      this._add('xp', x, z, v);
      left -= v;
      if (this.items.length > CAP - 5) break;
    }
  }

  drop(type, x, z, n = 1) { for (let i = 0; i < n; i++) this._add(type, x, z, 1); }

  vacuum() { for (const it of this.items) if (it.type === 'xp' || it.type === 'shard') it.pulled = true; }

  update(dt) {
    const g = this.game, p = g.player;
    const mag = p.stats.magnet;
    for (const it of this.items) {
      if (it.dead) continue;
      it.t += dt; it.age += dt;
      // pop-out arc
      if (it.y > 0.45 || it.vy > 0) {
        it.vy -= 22 * dt; it.y += it.vy * dt;
        if (it.y < 0.45) { it.y = 0.45; it.vy = 0; }
      }
      const dx = p.x - it.x, dz = p.z - it.z;
      const d = Math.hypot(dx, dz) || 0.001;
      if (it.age > 0.3 && (d < mag || it.pulled)) it.pulled = true;
      if (it.pulled) {
        const sp = 14 + it.age * 4;
        it.vx += ((dx / d) * sp - it.vx) * Math.min(1, dt * 10);
        it.vz += ((dz / d) * sp - it.vz) * Math.min(1, dt * 10);
      } else {
        const k = Math.max(0, 1 - dt * 5);
        it.vx *= k; it.vz *= k;
      }
      it.x += it.vx * dt; it.z += it.vz * dt;
      if (d < p.r + 0.5 && it.age > 0.15) {
        it.dead = true;
        g.collect(it);
      }
    }
    let w = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.dead) { this.pool.push(it); continue; }
      this.items[w++] = it;
    }
    this.items.length = w;
  }

  render(time) {
    const meshes = { xp: this.gemMesh, heart: this.heartMesh, shard: this.shardMesh, magnet: this.magnetMesh };
    const n = { xp: 0, heart: 0, shard: 0, magnet: 0 };
    for (const it of this.items) {
      const mesh = meshes[it.type];
      const i = n[it.type]++;
      let size = 0.3, color = MAGNET;
      if (it.type === 'xp') {
        let tier = GEM_COLORS[0];
        for (const t of GEM_COLORS) if (it.value >= t.min) tier = t;
        size = tier.size; color = tier.color;
      } else if (it.type === 'heart') { size = 0.45; color = HEART; }
      else if (it.type === 'shard') { size = 0.3; color = SHARD; }
      const bob = Math.sin(it.t * 4) * 0.12;
      _e.set(it.type === 'heart' ? 0 : it.t * 2, it.t * 2.5, 0);
      _q.setFromEuler(_e);
      _m.compose(_p.set(it.x, it.y + bob, it.z), _q, _s.setScalar(size * (it.type === 'xp' ? 1 : 1 + Math.sin(it.t * 6) * 0.1)));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, color);
    }
    for (const k in meshes) {
      meshes[k].count = n[k];
      meshes[k].instanceMatrix.needsUpdate = true;
      if (meshes[k].instanceColor) meshes[k].instanceColor.needsUpdate = true;
    }
  }

  clear() {
    for (const it of this.items) this.pool.push(it);
    this.items.length = 0;
    this.render(0);
  }
}

export { SHARD, HEART };
