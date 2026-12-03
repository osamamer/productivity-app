const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');

/**
 * Where app timeouts keep their files. A pure function of the environment so the Firefox
 * native host, which runs outside Electron, finds the same files as the app.
 */
function timeoutPaths(env = process.env) {
    const home = env.HOME || os.homedir();
    const windows = process.platform === 'win32';
    const dataHome = windows ? env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
        : env.XDG_DATA_HOME || path.join(home, '.local', 'share');
    const configHome = windows ? env.APPDATA || path.join(home, 'AppData', 'Roaming')
        : env.XDG_CONFIG_HOME || path.join(home, '.config');
    const stateDir = path.join(dataHome, 'Claritard', 'timeouts');
    const applicationsDir = windows ? path.join(configHome, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
        : path.join(dataHome, 'applications');
    return {
        home,
        dataHome,
        stateDir,
        configFile: path.join(configHome, 'Claritard', 'timeouts.json'),
        applicationsDir,
        managedShortcutsDir: path.join(applicationsDir, 'Claritard Boundaries'),
        originalsDir: path.join(stateDir, 'originals'),
        appSessionsDir: path.join(stateDir, 'app-sessions'),
        browserSessionFile: path.join(stateDir, 'browser-session.json'),
        browserTabsFile: path.join(stateDir, 'browser-tabs.json'),
        browserLockFile: path.join(stateDir, 'browser-session.lock'),
        dailyUsageFile: path.join(stateDir, 'daily-usage.json'),
        dailyUsageLockFile: path.join(stateDir, 'daily-usage.lock'),
        siteIconsFile: path.join(stateDir, 'site-icons.json'),
        passwordFile: path.join(stateDir, 'password.json'),
        browserHostDir: path.join(stateDir, 'browser-host'),
        browserHostPipe: windows ? '\\\\.\\pipe\\claritard-url-gate-' + createHash('sha256')
            .update(stateDir.toLowerCase()).digest('hex').slice(0, 24) : null,
        launchCommandFile: path.join(stateDir, 'browser-host', 'launch.json'),
        firefoxHostManifestDir: windows ? path.join(stateDir, 'browser-host') : path.join(home, '.mozilla', 'native-messaging-hosts'),
        logFile: path.join(stateDir, 'timeouts.log'),
    };
}

module.exports = { timeoutPaths };
