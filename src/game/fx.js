import * as THREE from 'three';

const MAX_P = 6000;

// ---------------------------------------------------------------- particles
export class Particles {
  constructor(scene, renderer) {
    this.renderer = renderer;
    this.pos = new Float32Array(MAX_P * 3);
    this.col = new Float32Array(MAX_P * 3);
    this.size = new Float32Array(MAX_P);
    this.alpha = new Float32Array(MAX_P);
    this.vel = new Float32Array(MAX_P * 3);
    this.life = new Float32Array(MAX_P);
    this.maxLife = new Float32Array(MAX_P);
    this.size0 = new Float32Array(MAX_P);
    this.drag = new Float32Array(MAX_P);
    this.grav = new Float32Array(MAX_P);
    this.cursor = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 800 } },
      vertexShader: /* glsl */ `
        attribute float size; attribute float alpha; attribute vec3 color;
        uniform float uScale;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uScale / -mv.z;
          gl_Position = projectionMatrix * mv;
          vColor = color; vAlpha = alpha;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d);
          a = a * a;
          gl_FragColor = vec4(vColor * (1.0 + a * 2.0), a * vAlpha);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, color, size, life, drag = 2.5, grav = 0) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % MAX_P;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.size0[i] = size; this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.drag[i] = drag; this.grav[i] = grav; this.alpha[i] = 1;
  }

  burst(x, y, z, color, { count = 16, speed = 8, size = 0.35, life = 0.6, up = 0.4, drag = 3, grav = 0, spread = 1 } = {}) {
    for (let n = 0; n < count; n++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.emit(x, y, z,
        Math.cos(a) * s * spread, (Math.random() * 2 - 0.3) * s * up, Math.sin(a) * s * spread,
        color, size * (0.5 + Math.random() * 0.8), life * (0.5 + Math.random() * 0.6), drag, grav);
    }
  }

  update(dt) {
    this.mat.uniforms.uScale.value = this.renderer.pointScale;
    for (let i = 0; i < MAX_P; i++) {
      if (this.life[i] <= 0) { if (this.alpha[i] !== 0) { this.alpha[i] = 0; this.size[i] = 0; } continue; }
      this.life[i] -= dt;
      const k = Math.max(0, 1 - this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= k; this.vel[j + 1] = this.vel[j + 1] * k - this.grav[i] * dt; this.vel[j + 2] *= k;
      this.pos[j] += this.vel[j] * dt; this.pos[j + 1] += this.vel[j + 1] * dt; this.pos[j + 2] += this.vel[j + 2] * dt;
      if (this.pos[j + 1] < 0.05) { this.pos[j + 1] = 0.05; this.vel[j + 1] *= -0.4; }
      const t = Math.max(0, this.life[i] / this.maxLife[i]);
      this.alpha[i] = t;
      this.size[i] = this.size0[i] * (0.3 + 0.7 * t);
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;
  }

  clear() { this.life.fill(0); }
}

// --------------------------------------------------------- expanding rings
export class Rings {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.geo = new THREE.RingGeometry(0.92, 1, 64);
    this.geo.rotateX(-Math.PI / 2);
    this.fillGeo = new THREE.CircleGeometry(1, 48);
    this.fillGeo.rotateX(-Math.PI / 2);
  }

  get(fill) {
    let r = this.pool.find((p) => !p.active && p.fill === fill);
    if (!r) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      const mesh = new THREE.Mesh(fill ? this.fillGeo : this.geo, mat);
      r = { mesh, fill, active: false };
      this.scene.add(mesh);
      this.pool.push(r);
    }
    r.active = true; r.mesh.visible = true;
    return r;
  }

  // Expanding shockwave ring.
  spawn(x, z, color, r0, r1, life, y = 0.08, opacity = 1) {
    const r = this.get(false);
    Object.assign(r, { x, z, r0, r1, t: 0, life, opacity, kind: 'wave' });
    r.mesh.position.set(x, y, z);
    r.mesh.material.color.copy(color).multiplyScalar(2.2);
    return r;
  }

  // Telegraph: a filled disc that fills up over `life` then vanishes. Caller can follow it.
  telegraph(x, z, color, radius, life) {
    const r = this.get(true);
    Object.assign(r, { x, z, r0: radius, r1: radius, t: 0, life, opacity: 0.35, kind: 'tele' });
    r.mesh.position.set(x, 0.06, z);
    r.mesh.material.color.copy(color);
    return r;
  }

  update(dt) {
    for (const r of this.pool) {
      if (!r.active) continue;
      r.t += dt;
      const k = r.t / r.life;
      if (k >= 1) { r.active = false; r.mesh.visible = false; continue; }
      if (r.kind === 'wave') {
        const e = 1 - Math.pow(1 - k, 3);
        const s = r.r0 + (r.r1 - r.r0) * e;
        r.mesh.scale.set(s, 1, s);
        r.mesh.material.opacity = (1 - k) * r.opacity;
      } else {
        const s = r.r0 * (0.15 + 0.85 * k);
        r.mesh.scale.set(s, 1, s);
        r.mesh.material.opacity = r.opacity * (0.4 + 0.6 * k) * (0.75 + 0.25 * Math.sin(r.t * 30));
      }
    }
  }

  clear() { for (const r of this.pool) { r.active = false; r.mesh.visible = false; } }
}

// ---------------------------------------------------------- lightning arcs
export class Bolts {
  constructor(scene) {
    this.max = 400;
    this.pos = new Float32Array(this.max * 6);
    this.col = new Float32Array(this.max * 6);
    this.life = new Float32Array(this.max);
    this.base = new Float32Array(this.max * 3);
    this.n = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    this.geo = g;
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.lines = new THREE.LineSegments(g, m);
    this.lines.frustumCulled = false;
    scene.add(this.lines);
    this.cursor = 0;
  }

  seg(x0, y0, z0, x1, y1, z1, color, life) {
    const i = this.cursor; this.cursor = (this.cursor + 1) % this.max;
    this.pos.set([x0, y0, z0, x1, y1, z1], i * 6);
    this.base.set([color.r * 4, color.g * 4, color.b * 4], i * 3);
    this.life[i] = life;
  }

  // Jagged arc between two points.
  arc(ax, az, bx, bz, color, life = 0.16, y = 0.8) {
    const steps = 7;
    let px = ax, pz = az, py = y;
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len, nz = dx / len;
    for (let s = 1; s <= steps; s++) {
      const k = s / steps;
      const j = s === steps ? 0 : (Math.random() * 2 - 1) * Math.min(1.2, len * 0.12);
      const x = ax + dx * k + nx * j, z = az + dz * k + nz * j, yy = y + (Math.random() - 0.5) * 0.4 * (s === steps ? 0 : 1);
      this.seg(px, py, pz, x, yy, z, color, life);
      px = x; pz = z; py = yy;
    }
  }

  // Straight beam (used for boss lasers / telegraphs).
  line(ax, az, bx, bz, color, life = 0.05, y = 0.6) { this.seg(ax, y, az, bx, y, bz, color, life); }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] > 0) this.life[i] -= dt;
      const a = Math.max(0, Math.min(1, this.life[i] * 8));
      for (let v = 0; v < 2; v++) {
        this.col[i * 6 + v * 3] = this.base[i * 3] * a;
        this.col[i * 6 + v * 3 + 1] = this.base[i * 3 + 1] * a;
        this.col[i * 6 + v * 3 + 2] = this.base[i * 3 + 2] * a;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }

  clear() { this.life.fill(0); }
}

// -------------------------------------------------- floating damage numbers
export class Floaters {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.items = [];
    this.v = new THREE.Vector3();
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = innerWidth * dpr;
    this.canvas.height = innerHeight * dpr;
  }

  add(x, y, z, text, color = '#fff', size = 18, life = 0.7) {
    if (this.items.length > 160) this.items.shift();
    this.items.push({ x, y, z, text, color, size, life, max: life, dx: (Math.random() - 0.5) * 0.8 });
  }

  update(dt, camera, visible = true) {
    const c = this.ctx, dpr = this.dpr;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (!visible) return;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i];
      f.life -= dt;
      if (f.life <= 0) { this.items.splice(i, 1); continue; }
      const k = 1 - f.life / f.max;
      this.v.set(f.x + f.dx * k, f.y + k * 1.6, f.z).project(camera);
      if (this.v.z > 1) continue;
      const sx = (this.v.x * 0.5 + 0.5) * innerWidth * dpr;
      const sy = (-this.v.y * 0.5 + 0.5) * innerHeight * dpr;
      const pop = k < 0.15 ? 1 + (0.15 - k) * 4 : 1;
      c.globalAlpha = Math.min(1, f.life / f.max * 2.5);
      c.font = `700 ${Math.round(f.size * pop * dpr)}px Orbitron, sans-serif`;
      c.lineWidth = 4 * dpr;
      c.strokeStyle = 'rgba(0,0,0,0.75)';
      c.strokeText(f.text, sx, sy);
      c.fillStyle = f.color;
      c.fillText(f.text, sx, sy);
    }
    c.globalAlpha = 1;
  }

  clear() { this.items.length = 0; }
}

// ------------------------------------------------------------ camera shake
export class Shake {
  constructor() { this.trauma = 0; this.t = 0; this.scale = 1; this.ox = 0; this.oy = 0; this.oz = 0; }
  add(a) { this.trauma = Math.min(1, this.trauma + a * this.scale); }
  update(dt) {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const s = this.trauma * this.trauma;
    this.ox = s * 1.2 * Math.sin(this.t * 47.3) * Math.cos(this.t * 13.1);
    this.oy = s * 0.8 * Math.sin(this.t * 39.7 + 1.3);
    this.oz = s * 1.2 * Math.cos(this.t * 43.9 + 2.1);
  }
}
