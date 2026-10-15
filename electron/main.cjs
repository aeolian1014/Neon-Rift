const { app, BrowserWindow, ipcMain, protocol, net } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

// Serve the built game from app://game/ so fetch() works for audio (file:// blocks it).
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const DIST = path.join(__dirname, '..', 'dist');

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    fullscreen: true,
    backgroundColor: '#05040b',
    autoHideMenuBar: true,
    title: 'Neon Rift',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false,
    },
  });
  win.setMenu(null);
  win.loadURL('app://game/index.html');

  // NEONRIFT_SMOKE=1: load hidden, report whether the game and its audio came up, then quit.
  if (process.env.NEONRIFT_SMOKE) {
    win.hide();
    win.webContents.on('did-finish-load', async () => {
      const report = await win.webContents.executeJavaScript(`(async () => {
        const g = window.__game; if (!g) return 'no game';
        await g.audio.init();
        return JSON.stringify({ state: g.state, sounds: Object.keys(g.audio.buffers).length });
      })()`);
      console.log('SMOKE', report);
      app.quit();
    });
  }

  ipcMain.on('quit', () => app.quit());
  ipcMain.on('fullscreen', (_e, on) => win.setFullScreen(!!on));
}

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(DIST, rel || 'index.html'));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
