# Neon Rift

Fun Arcade Game for PC — a fast neon arena roguelite. Survive 15 waves, beat three bosses, stack upgrades into a build.

> Built for Windows PC (`release/NeonRift.exe`). A future **Android** release may also follow.

## Download & Play (Windows)

Download from the **[Latest Release](https://github.com/aeolian1014/Neon-Rift/releases/latest)**:

- **`Neon-Rift-Setup-1.0.0.exe`** — Standard Windows installer (adds Start Menu / Desktop shortcut).
- **`NeonRift.exe`** — Portable version (no install needed, run directly).

| Action | Keyboard / mouse | Gamepad |
| --- | --- | --- |
| Move | WASD | Left stick |
| Aim | Mouse | Right stick |
| Dash | Space / Shift | A / LB |
| Nova blast | Right click / E / Q | B / RB |
| Pick upgrade | Click or 1 2 3, R to reroll | D-pad + A, Y to reroll |
| Pause | Esc / P | Start |

## Develop

```bash
npm install
npm run dev     # play in the browser at http://localhost:5190
npm run dist    # build release/NeonRift.exe
```

`?god&bot` in dev mode loads an autopilot for balance testing (`step(frames)` in the console).

## Assets

- Sound effects: generated with ElevenLabs (`assets-src/sfx` are the originals, `public/assets/sfx` the trimmed versions).
- Music: generated with Suno (`assets-src/music` originals).
