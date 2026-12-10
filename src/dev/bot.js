// Dev-only autopilot for balance testing: open with ?god&bot, then call step(frames) from the console.
import * as THREE from 'three';

export function installBot(g) {
  const v = new THREE.Vector3();
  window.botLog = [];
  window.botErrors = [];
  addEventListener('error', (e) => window.botErrors.push(e.message));
  window.step = (n, pick = 'first') => {
    for (let i = 0; i < n; i++) {
      if (g.state === 'levelup') g.pickUpgrade(pick === 'random' ? g.levelChoices[Math.floor(Math.random() * g.levelChoices.length)] : g.levelChoices[0]);
      if (g.state !== 'playing' && g.state !== 'dying') break;
      const k = g.input.keys, p = g.player;
      k.clear();
      // steer away from nearby threats, drift around the centre (a rough stand-in for a player)
      let mx = 0, mz = 0, close = 0;
      for (const e of g.enemies.list) {
        const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 0.1;
        if (d < 7 + e.r) { const w = 1 / (d * d); mx += dx * w; mz += dz * w; if (d < 2 + e.r) close++; }
      }
      for (const s of g.shots.enemy) {
        const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz) || 0.1;
        if (d < 4) { const w = 0.6 / (d * d); mx += dx * w; mz += dz * w; }
      }
      const cr = Math.hypot(p.x, p.z);
      const ta = Math.atan2(p.z, p.x) + 1.4;
      mx += (-p.x / (cr || 1)) * Math.max(0, cr - 12) * 0.02 + Math.cos(ta) * 0.02;
      mz += (-p.z / (cr || 1)) * Math.max(0, cr - 12) * 0.02 + Math.sin(ta) * 0.02;
      const ml = Math.hypot(mx, mz) || 1;
      const dx = mx / ml, dz = mz / ml;
      const b = g.input.binds;
      if (dz < -0.38) k.add(b.up); if (dz > 0.38) k.add(b.down);
      if (dx < -0.38) k.add(b.left); if (dx > 0.38) k.add(b.right);
      if (close >= 2 && p.novaT <= 0) g.input.pressed.add(b.nova);
      else if (close >= 1) g.input.pressed.add(b.dash);
      const e = g.enemies.nearest(p.x, p.z, 30);
      if (e) {
        v.set(e.x, 0, e.z).project(g.camera);
        g.input.mouse.x = (v.x * 0.5 + 0.5) * innerWidth;
        g.input.mouse.y = (-v.y * 0.5 + 0.5) * innerHeight;
      }
      g.last = performance.now() - 1000 / 60;
      const w = g.director.wave;
      g.frame();
      if (g.director.wave !== w) {
        window.botLog.push({ wave: g.director.wave, t: Math.round(g.stats.time), lvl: g.level, kills: g.stats.kills, hurt: Math.round(g.stats.hurt) });
      }
    }
    const b = g.director.boss;
    return { state: g.state, wave: g.director.wave, t: Math.round(g.stats.time), boss: b ? +b.hpFrac.toFixed(2) : null, enemies: g.enemies.count, lvl: g.level, hurt: Math.round(g.stats.hurt) };
  };
}
