import * as THREE from 'three';

const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hit = new THREE.Vector3();

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, left: false, right: false, moved: false };
    this.aim = new THREE.Vector3();
    this.usingPad = false;
    this.pad = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.padPrev = [];

    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      this.usingPad = false;
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; this.usingPad = false;
    });
    addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.mouse.left = true; this.pressed.add('Mouse0'); }
      if (e.button === 2) { this.mouse.right = true; this.pressed.add('Mouse2'); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(code) { return this.keys.has(code); }
  hit(code) { return this.pressed.has(code); }
  any(...codes) { return codes.some((c) => this.pressed.has(c)); }

  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = pads && [...pads].find((p) => p);
    if (!gp) return;
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
    this.pad.lx = dz(gp.axes[0]); this.pad.ly = dz(gp.axes[1]);
    this.pad.rx = dz(gp.axes[2]); this.pad.ry = dz(gp.axes[3]);
    const map = { 0: 'PadA', 1: 'PadB', 2: 'PadX', 3: 'PadY', 9: 'PadStart', 12: 'PadUp', 13: 'PadDown', 14: 'PadLeft', 15: 'PadRight', 4: 'PadLB', 5: 'PadRB', 6: 'PadLT', 7: 'PadRT' };
    gp.buttons.forEach((b, i) => {
      const was = this.padPrev[i];
      if (b.pressed && !was && map[i]) { this.pressed.add(map[i]); this.usingPad = true; }
      this.padPrev[i] = b.pressed;
    });
    if (this.pad.lx || this.pad.ly || this.pad.rx || this.pad.ry) this.usingPad = true;
  }

  moveVector() {
    let x = 0, z = 0;
    if (this.down('KeyW') || this.down('ArrowUp')) z -= 1;
    if (this.down('KeyS') || this.down('ArrowDown')) z += 1;
    if (this.down('KeyA') || this.down('ArrowLeft')) x -= 1;
    if (this.down('KeyD') || this.down('ArrowRight')) x += 1;
    x += this.pad.lx; z += this.pad.ly;
    const l = Math.hypot(x, z);
    if (l > 1) { x /= l; z /= l; }
    return { x, z };
  }

  // Updates this.aim to the world point under the cursor (or right-stick direction from the player).
  updateAim(camera, player) {
    if (this.usingPad) {
      if (this.pad.rx || this.pad.ry) {
        this.aim.set(player.x + this.pad.rx * 8, 0, player.z + this.pad.ry * 8);
      }
      return;
    }
    ndc.set((this.mouse.x / innerWidth) * 2 - 1, -(this.mouse.y / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(plane, hit)) this.aim.copy(hit);
  }

  endFrame() { this.pressed.clear(); }
}
