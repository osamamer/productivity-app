const fs = require('node:fs');
const path = require('node:path');
const { BrowserWindow, ipcMain } = require('electron');
const { reconcile, resolveRing } = require('./alarmQueue');

const ICON = path.join(__dirname, '..', 'assets', 'icon.png');

/** `appearance` returns the web app's theme colors (see TimeoutService.appearance), or null for the default look. */
function startAlarms(directory, mode, trusted, notify, appearance) {
    const file = path.join(directory, 'alarms-' + mode + '.json');
    let state;
    let active;
    try {
        state = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') console.error('Could not restore alarm queue', error);
    }

    function save() {
        try {
            fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
            fs.renameSync(file + '.tmp', file);
        } catch (error) {
            console.error('Could not persist alarm queue', error);
        }
    }

    function tick() {
        if (active) return;
        const item = state?.items.find(item => item.due <= Date.now());
        if (!item) return;
        const theme = appearance();
        const win = new BrowserWindow({
            width: 420, height: item.options.challenge === 'PHRASE' ? 420 : 360, center: true, show: false,
            frame: false, alwaysOnTop: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false,
            title: 'Claritard alarm', icon: ICON, backgroundColor: theme?.background ?? '#1e2124',
            webPreferences: { preload: path.join(__dirname, 'alarmPreload.js'), sandbox: true,
                contextIsolation: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' },
        });
        active = { win, item };
        win.on('close', event => { if (active?.win === win) event.preventDefault(); });
        win.on('closed', () => { if (active?.win === win) active = null; });
        win.webContents.once('did-finish-load', () => {
            win.webContents.send('alarm:ring', item);
            win.show();
            win.focus();
        });
        win.webContents.on('render-process-gone', () => win.destroy());
        void win.loadFile(path.join(__dirname, 'ui/alarm.html'), { query: { theme: JSON.stringify(theme ?? null) } });
    }

    ipcMain.handle('alarm:sync', (event, owner, items, confirmed) => {
        if (!trusted(event.sender)) return [];
        if (owner !== state?.owner) {
            active?.win.destroy();
            active = null;
            state = null;
        }
        if (owner && Array.isArray(items)) state = reconcile(state, owner, items, Date.now(), confirmed);
        save();
        tick();
        return state?.pending ?? [];
    });
    ipcMain.on('alarm:action', (event, action) => {
        if (!active || event.sender !== active.win.webContents) return;
        resolveRing(state, active.item.key, action, Date.now());
        save();
        active.win.destroy();
        active = null;
        tick();
        notify();
    });
    const timer = setInterval(tick, 1000);
    return () => {
        clearInterval(timer);
        active?.win.destroy();
    };
}

module.exports = { startAlarms };
