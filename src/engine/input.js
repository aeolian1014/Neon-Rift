import * as THREE from 'three';

const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hit = new THREE.Vector3();

// Rebindable actions (keyboard). Arrows, mouse and gamepad stay fixed alongside these.
export const DEFAULT_BINDS = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', dash: 'Space', nova: 'KeyE', pause: 'KeyP' };
const FIXED = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], dash: ['PadA', 'PadLB'], nova: ['Mouse2', 'PadB', 'PadRB'], pause: ['Escape', 'PadStart'] };

const NAMES = { Space: 'SPACE', ShiftLeft: 'L-SHIFT', ShiftRight: 'R-SHIFT', ControlLeft: 'L-CTRL', ControlRight: 'R-CTRL', AltLeft: 'L-ALT', AltRight: 'R-ALT', Enter: 'ENTER', Backspace: 'BKSP', CapsLock: 'CAPS', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backquote: '`', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' };
export function keyName(code) {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'NUM ').toUpperCase();
}

export class Input {
  constructor() {
    this.binds = { ...DEFAULT_BINDS };
    this.capture = null; // when set, the next key press is handed to it instead of the game
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, left: false, right: false, moved: false };
    this.aim = new THREE.Vector3();
    this.usingPad = false;
    this.pad = { lx: 0, ly: 0, rx: 0, ry: 0 };
    this.padPrev = [];

    addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault();
        if (e.repeat) return;
        const cb = this.capture; this.capture = null;
        cb(e.code);
        return;
      }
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
  codes(action) { return [this.binds[action], ...FIXED[action]]; }
  held(action) { return this.codes(action).some((c) => this.keys.has(c)); }
  tapped(action) { return this.any(...this.codes(action)); }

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
    if (this.held('up')) z -= 1;
    if (this.held('down')) z += 1;
    if (this.held('left')) x -= 1;
    if (this.held('right')) x += 1;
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
