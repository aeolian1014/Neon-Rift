import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uAberration: { value: 0 },
    uDamage: { value: 0 },
    uTime: { value: 0 },
    uDesat: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAberration, uDamage, uTime, uDesat;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float d = length(c);
      vec2 off = c * (0.0025 + uAberration) * d * 2.0;
      vec3 col;
      col.r = texture2D(tDiffuse, vUv + off).r;
      col.g = texture2D(tDiffuse, vUv).g;
      col.b = texture2D(tDiffuse, vUv - off).b;
      float vig = smoothstep(0.95, 0.25, d);
      col *= mix(0.45, 1.0, vig);
      float edge = smoothstep(0.2, 0.75, d);
      col = mix(col, col * vec3(1.3, 0.35, 0.4) + vec3(0.12, 0.0, 0.02), uDamage * edge);
      float g = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, vec3(g) * vec3(0.8, 0.85, 1.0), uDesat);
      float n = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
      col += (n - 0.5) * 0.03;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(this.pixelRatio);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x04030a);
    this.scene.fog = new THREE.Fog(0x04030a, 38, 80);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.85, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.final = new ShaderPass(FinalShader);
    this.composer.addPass(this.final);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.width = w; this.height = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w * 0.5, h * 0.5);
  }

  // Pixels per world unit at distance 1 — used by point-sprite shaders.
  get pointScale() {
    return (this.height * this.pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2));
  }

  render(time) {
    this.final.uniforms.uTime.value = time % 100;
    this.composer.render();
  }
}

// Faceted neon material: dark lit body + per-instance colour glow + fresnel rim.
export function neonMaterial({ glow = 0.35, rim = 2.2, base = 0x1a1a24, metal = 0.4, rough = 0.35 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: base, metalness: metal, roughness: rough, flatShading: true });
  m.userData.uniforms = { uGlow: { value: glow }, uRim: { value: rim } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, m.userData.uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uGlow; uniform float uRim;\nvoid main() {')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rimF = pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.0);
        #ifdef USE_COLOR
          totalEmissiveRadiance += vColor.rgb * (uGlow + rimF * uRim);
        #else
          totalEmissiveRadiance += emissive * (uGlow + rimF * uRim);
        #endif`
      )
      // keep the lit body dark so the glow carries the colour
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = vec3(0.10);');
  };
  return m;
}
