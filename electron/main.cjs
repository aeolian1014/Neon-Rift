const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    fullscreen: true,
    backgroundColor: '#05040b',
    autoHideMenuBar: true,
    title: 'Neon Rift',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false,
    },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  ipcMain.on('quit', () => app.quit());
  ipcMain.on('fullscreen', (_e, on) => win.setFullScreen(!!on));
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
