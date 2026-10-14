import * as THREE from 'three';

export const ARENA_R = 30;
const MAX_RIPPLES = 8;

export class World {
  constructor(scene) {
    this.scene = scene;
    this.ripples = Array.from({ length: MAX_RIPPLES }, () => new THREE.Vector4(0, 0, -100, 0));
    this.rippleCursor = 0;
    this.tint = new THREE.Color(0x3b2bff);

    // ---- floor: dark glass with a neon grid, ripples and a light pool under the player
    this.floorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPlayer: { value: new THREE.Vector2() },
        uTint: { value: this.tint },
        uAccent: { value: new THREE.Color(0x00e5ff) },
        uRipples: { value: this.ripples },
        uDanger: { value: 0 },
        uR: { value: ARENA_R },
      },
      vertexShader: /* glsl */ `
        varying vec2 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uDanger, uR;
        uniform vec2 uPlayer;
        uniform vec3 uTint, uAccent;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        varying vec2 vW;
        float grid(vec2 p, float s, float w) {
          vec2 g = abs(fract(p / s - 0.5) - 0.5) * s;
          vec2 fw = fwidth(p) * 1.2;
          vec2 l = 1.0 - smoothstep(vec2(0.0), fw + w, g);
          return max(l.x, l.y);
        }
        void main() {
          vec2 p = vW;
          float warp = 0.0;
          for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age < 0.0 || age > 1.6) continue;
            float d = distance(p, r.xy);
            float front = age * 22.0;
            float band = exp(-pow((d - front) * 0.9, 2.0));
            warp += band * r.w * (1.0 - age / 1.6);
          }
          vec2 dir = normalize(p - uPlayer + 0.0001);
          vec2 q = p + dir * warp * 0.6;
          float r = length(p);
          float g1 = grid(q, 2.0, 0.015);
          float g2 = grid(q, 10.0, 0.05);
          float pd = distance(p, uPlayer);
          float pool = exp(-pd * pd * 0.012);
          float edgeFade = smoothstep(uR + 2.0, uR - 6.0, r);
          vec3 base = vec3(0.012, 0.010, 0.03);
          vec3 tint = mix(uTint, vec3(1.0, 0.1, 0.25), uDanger);
          vec3 col = base;
          col += tint * g1 * (0.025 + pool * 0.16) * edgeFade;
          col += tint * g2 * (0.07 + pool * 0.22) * edgeFade;
          col += uAccent * warp * 0.6;
          float pulse = 0.5 + 0.5 * sin(uTime * 1.3 - r * 0.25);
          col += tint * 0.012 * pulse * edgeFade;
          col += vec3(0.03, 0.05, 0.1) * pool * 0.4;
          // arena border glow
          float border = exp(-pow((r - uR) * 3.5, 2.0));
          float outer = exp(-pow((r - uR - 0.8) * 1.2, 2.0)) * step(uR, r);
          col += mix(uAccent, vec3(1.0, 0.15, 0.35), uDanger) * (border * 0.9 + outer * 0.12);
          col *= smoothstep(uR + 9.0, uR + 1.0, r) * 0.9 + 0.1 * step(r, uR);
          gl_FragColor = vec4(col, 1.0);
        }`,
      extensions: { derivatives: true },
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 160, 1, 1), this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    this.floor = floor;

    // ---- arena wall: a band of light pillars around the edge
    const pillarGeo = new THREE.BoxGeometry(0.35, 1, 0.35);
    pillarGeo.translate(0, 0.5, 0);
    const count = 72;
    this.pillars = new THREE.InstancedMesh(pillarGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), count);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    this.pillarH = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const h = 0.6 + Math.random() * 2.4;
      this.pillarH.push(h);
      m.compose(new THREE.Vector3(Math.cos(a) * (ARENA_R + 0.6), 0, Math.sin(a) * (ARENA_R + 0.6)), new THREE.Quaternion(), new THREE.Vector3(1, h, 1));
      this.pillars.setMatrixAt(i, m);
      this.pillars.setColorAt(i, c.setRGB(0.1, 0.45, 1.1));
    }
    scene.add(this.pillars);

    // ---- distant monoliths for depth
    const monoGeo = new THREE.BoxGeometry(1, 1, 1);
    const monoMat = new THREE.MeshStandardMaterial({ color: 0x0b0a18, roughness: 0.6, metalness: 0.5, emissive: 0x150a40, emissiveIntensity: 0.6 });
    this.monoliths = new THREE.InstancedMesh(monoGeo, monoMat, 40);
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = ARENA_R + 10 + Math.random() * 30;
      const h = 4 + Math.random() * 18;
      const w = 1.5 + Math.random() * 4;
      m.compose(new THREE.Vector3(Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 3, 0)),
        new THREE.Vector3(w, h, w));
      this.monoliths.setMatrixAt(i, m);
    }
    scene.add(this.monoliths);

    // ---- floating dust
    const dustN = 500;
    const dp = new Float32Array(dustN * 3);
    for (let i = 0; i < dustN; i++) {
      dp[i * 3] = (Math.random() - 0.5) * 90;
      dp[i * 3 + 1] = Math.random() * 14;
      dp[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0x6e7bff, size: 0.09, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(this.dust);

    // ---- lights
    scene.add(new THREE.HemisphereLight(0x6070ff, 0x100020, 0.9));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(10, 20, 8);
    scene.add(key);
    this.playerLight = new THREE.PointLight(0x00e5ff, 30, 16, 1.6);
    this.playerLight.position.set(0, 3, 0);
    scene.add(this.playerLight);
  }

  ripple(x, z, strength = 1) {
    const r = this.ripples[this.rippleCursor];
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
    r.set(x, z, this.floorMat.uniforms.uTime.value, strength);
  }

  setTheme(tint, accent) {
    this.tint.set(tint);
    this.floorMat.uniforms.uAccent.value.set(accent);
  }

  update(dt, time, player, danger) {
    const u = this.floorMat.uniforms;
    u.uTime.value = time;
    u.uPlayer.value.set(player.x, player.z);
    u.uDanger.value += (danger - u.uDanger.value) * Math.min(1, dt * 3);
    this.playerLight.position.set(player.x, 3, player.z);
    this.dust.rotation.y += dt * 0.01;
    this.dust.position.y = Math.sin(time * 0.2) * 0.5;
  }
}
