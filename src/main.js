import '@fontsource/orbitron/500.css';
import '@fontsource/orbitron/700.css';
import '@fontsource/orbitron/900.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/700.css';
import './style.css';
import { Game } from './game/game.js';

const game = new Game();

if (import.meta.env.DEV && new URLSearchParams(location.search).has('bot')) {
  import('./dev/bot.js').then((m) => m.installBot(game));
}
