// WebAudio wrapper. Plays recorded files from /assets when present and
// falls back to small synthesized sounds so the game is never silent.

const SFX_FILES = [
  'shoot', 'hit', 'kill', 'pickup', 'levelup', 'hurt', 'dash', 'nova', 'explode',
  'boss_roar', 'select', 'hover', 'zap', 'missile', 'wave', 'heal', 'shard', 'gameover', 'victory', 'spawn',
];
const MUSIC_FILES = ['menu', 'combat', 'boss'];
// Recorded samples are mastered loud; the frequent ones sit lower in the mix.
const SAMPLE_GAIN = { shoot: 0.4, hit: 0.45, kill: 0.6, pickup: 0.45, shard: 0.55, zap: 0.7, hover: 0.7, missile: 0.6, spawn: 0.5 };

export class Audio {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.last = {};
    this.music = null;
    this.musicName = null;
    this.settings = { master: 0.8, sfx: 0.8, music: 0.6 };
  }

  async init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.connect(this.master);
    this.applyVolumes();
    const load = async (name, url) => {
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const buf = await res.arrayBuffer();
        this.buffers[name] = await this.ctx.decodeAudioData(buf);
      } catch { /* missing file: synth fallback */ }
    };
    await Promise.all([
      ...SFX_FILES.map((n) => load(n, `assets/sfx/${n}.mp3`)),
      ...MUSIC_FILES.map((n) => load('music_' + n, `assets/music/${n}.mp3`)),
    ]);
    if (this.pendingMusic) { const m = this.pendingMusic; this.pendingMusic = null; this.playMusic(m); }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.settings.master;
    this.sfxGain.gain.value = this.settings.sfx;
    this.musicGain.gain.value = this.settings.music * 0.7;
  }

  play(name, { vol = 1, rate = 1, vary = 0.08, gap = 0.03 } = {}) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.last[name] && now - this.last[name] < gap) return;
    this.last[name] = now;
    const r = rate * (1 + (Math.random() * 2 - 1) * vary);
    const buf = this.buffers[name];
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf; src.playbackRate.value = r;
      const g = this.ctx.createGain(); g.gain.value = vol * (SAMPLE_GAIN[name] ?? 1);
      src.connect(g).connect(this.sfxGain);
      src.start();
      return;
    }
    this.synth(name, vol, r);
  }

  playMusic(name) {
    if (!this.ctx) { this.pendingMusic = name; return; }
    if (this.musicName === name) return;
    const buf = this.buffers['music_' + name];
    const now = this.ctx.currentTime;
    if (this.music) {
      const old = this.music;
      old.gain.gain.setTargetAtTime(0, now, 0.4);
      setTimeout(() => { try { old.src.stop(); } catch {} }, 2500);
      this.music = null;
    }
    this.musicName = name;
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(1, now, 0.5);
    src.connect(gain).connect(this.musicGain);
    src.start();
    this.music = { src, gain };
  }

  // ---- synthesized fallbacks -------------------------------------------
  synth(name, vol, rate) {
    const c = this.ctx, t = c.currentTime;
    const out = c.createGain(); out.connect(this.sfxGain);
    const osc = (type, f0, f1, dur, v = 0.3) => {
      const o = c.createOscillator(); const g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f0 * rate, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * rate), t + dur);
      g.gain.setValueAtTime(v * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
    };
    const noise = (dur, v = 0.3, freq = 1200) => {
      const len = Math.floor(c.sampleRate * dur);
      const b = c.createBuffer(1, len, c.sampleRate); const d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const s = c.createBufferSource(); s.buffer = b;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
      const g = c.createGain(); g.gain.value = v * vol;
      s.connect(f).connect(g).connect(out); s.start(t);
    };
    switch (name) {
      case 'shoot': osc('square', 880, 220, 0.07, 0.06); break;
      case 'hit': osc('triangle', 300, 120, 0.06, 0.12); break;
      case 'kill': osc('square', 500, 60, 0.12, 0.1); noise(0.1, 0.12, 2400); break;
      case 'pickup': osc('sine', 900, 1500, 0.07, 0.08); break;
      case 'shard': osc('sine', 1200, 2400, 0.12, 0.1); break;
      case 'levelup': [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.synthTone(f, 0.18, vol), i * 70)); break;
      case 'hurt': osc('sawtooth', 220, 60, 0.25, 0.25); noise(0.2, 0.2, 800); break;
      case 'dash': noise(0.18, 0.2, 3000); osc('sine', 200, 900, 0.15, 0.08); break;
      case 'nova': osc('sawtooth', 120, 40, 0.5, 0.3); noise(0.5, 0.3, 1500); break;
      case 'explode': noise(0.4, 0.35, 900); osc('sine', 120, 30, 0.35, 0.3); break;
      case 'zap': noise(0.08, 0.15, 6000); osc('square', 1600, 400, 0.08, 0.05); break;
      case 'missile': noise(0.25, 0.1, 2000); break;
      case 'boss_roar': osc('sawtooth', 90, 30, 1.2, 0.35); noise(1.0, 0.3, 500); break;
      case 'select': osc('square', 660, 990, 0.08, 0.08); break;
      case 'hover': osc('sine', 1200, 1300, 0.03, 0.03); break;
      case 'wave': osc('sawtooth', 220, 440, 0.4, 0.12); break;
      case 'heal': osc('sine', 600, 1200, 0.3, 0.12); break;
      case 'spawn': osc('sine', 200, 600, 0.2, 0.03); break;
      case 'gameover': osc('sawtooth', 300, 40, 1.5, 0.25); break;
      case 'victory': [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => this.synthTone(f, 0.3, vol), i * 110)); break;
      default: break;
    }
  }

  synthTone(f, dur, vol) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.value = f;
    g.gain.setValueAtTime(0.15 * vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.sfxGain); o.start(t); o.stop(t + dur);
  }
}
