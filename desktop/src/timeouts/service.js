const { dialog, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { createServer } = require('node:net');
const { timeoutPaths } = require('./core/paths');
const { appSettings, urlSettings, countdownDisplay } = require('./core/config');
const { normalizeUrl } = require('./core/urls');
const { Launchers, OWN_DESKTOP_IDS } = require('./core/launchers');
const { installedLaunchers } = require('./core/installedApps');
const { iconDataUrl } = require('./core/icons');
const { shrinkIcon } = require('./shrinkIcon');
const { WindowsIcons, iconSources } = require('./core/windowsIcons');
const { fileIconDataUrl } = require('./windowsFileIcon');
const { SiteIcons } = require('./siteIcons');
const { launchOriginal, spawnDetached } = require('./core/launchOriginal');
const { activeSession, expireBrowser, readSession, urlSecondsToday } = require('./core/browserSession');
const { appUsageToday, entryProgram } = require('./core/appDailyLimits');
const { readDailyUsage } = require('./core/dailyUsage');
const { EditLock } = require('./core/editLock');
const { watchDir } = require('./core/fileWatch');
const { installBrowserHost, refreshBrowserHost, isBrowserHostInstalled } = require('./browserHost');
const { CountdownWindow, installCountdownIpc } = require('./windows');
const { AppSessionMonitor, BrowserSessionMonitor } = require('./sessionMonitors');
const { DailyLimitMonitor } = require('./dailyLimitMonitor');
const { CountdownDisplay } = require('./countdownDisplay');
const { WindowControl } = require('./windowControl');
const { WindowsWindowControl } = require('./windowsWindowControl');
const { WindowsLaunchers } = require('./windowsLaunchers');
const { observe, processesFor } = require('../platform/windows');

const isWindows = process.platform === 'win32';

function openOriginal(backup, options) {
    if (!isWindows) {
        launchOriginal(backup, options);
        return;
    }
    void shell.openPath(backup).then(error => {
        if (error) dialog.showErrorBox('Claritard', error);
    }).catch(error => dialog.showErrorBox('Claritard', error.message));
}

const MAX_DELAY_SECONDS = 86400;
/** Backstop for launcher changes the folder watch misses (e.g. a package update in /usr/share). */
const LAUNCHER_REPAIR_MS = 60_000;
const APPEARANCE_KEYS = ['background', 'paper', 'text', 'textSecondary', 'primary', 'onPrimary'];
const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i;

/** Keeps only the theme colors the timeout windows use. */
function sanitizeAppearance(input) {
    if (!input || typeof input !== 'object') return null;
    const appearance = { mode: input.mode === 'light' ? 'light' : 'dark' };
    for (const key of APPEARANCE_KEYS) {
        if (typeof input[key] === 'string' && COLOR.test(input[key])) appearance[key] = input[key];
    }
    return appearance;
}

/**
 * App and Firefox URL timeouts: delayed launches, auto-closing apps, and the settings the web
 * app's Boundaries page edits. Works the same in local and cloud mode, because it only touches
 * this computer.
 */
class TimeoutService {
    constructor({ command, extensionDir, notify, onIdleChange, onStatusChange, mayFetchIcons }) {
        this.paths = timeoutPaths();
        this.command = command;
        this.extensionDir = extensionDir;
        this.notify = notify;
        this.onIdleChange = onIdleChange;
        const LauncherManager = isWindows ? WindowsLaunchers : Launchers;
        this.launchers = new LauncherManager({ paths: this.paths, selfCommand: command, onChange: onStatusChange });
        this.countdowns = new Map();
        this.lastWindowsAppProcesses = new Map();
        this.iconCache = new Map();
        this.windowsIcons = isWindows ? new WindowsIcons({ load: fileIconDataUrl, onChange: onStatusChange }) : null;
        this.siteIcons = new SiteIcons({ file: this.paths.siteIconsFile, mayFetch: mayFetchIcons, onChange: onStatusChange });
        this.countdownDisplay = new CountdownDisplay({ notify, mode: () => this.countdownDisplayMode(), onChange: onStatusChange });
        const DesktopWindows = isWindows ? WindowsWindowControl : WindowControl;
        this.windows = new DesktopWindows({
            stateDir: this.paths.stateDir,
            onChange: () => {
                this.appSessions.windowsChanged();
                if (isWindows && this.windows.available) this.startObservedAppTimers();
                void this.dailyLimits.check();
            },
        });
        const appWindows = {
            isShowing: (target, processes) => this.windows.appIsShowing(target, processes),
            isFocused: (target, processes) => this.windows.isFocused(target, processes),
            minimize: (target, processes) => this.windows.minimize(target, processes),
        };
        const shared = {
            paths: this.paths,
            popups: this.countdownDisplay,
            notify,
            appearance: () => this.appearance(),
            onChange: () => {
                onStatusChange();
                this.onIdleChange();
            },
            windows: this.windows,
        };
        this.appSessions = new AppSessionMonitor({ ...shared, windows: appWindows, loadConfig: () => this.launchers.load() });
        this.browserSessions = new BrowserSessionMonitor(shared);
        this.dailyLimits = new DailyLimitMonitor({
            ...shared,
            windows: appWindows,
            loadConfig: () => this.launchers.load(),
            isTimed: identity => this.appSessions.status(identity) !== null,
        });
        this.editLock = new EditLock({ file: this.paths.passwordFile });
        installCountdownIpc(sender => [...this.countdowns.values()].find(countdown => countdown.webContents === sender));
    }

    /** Windows sees direct launches too, so auto-close does not require the managed shortcut. */
    startObservedAppTimers() {
        try {
            const next = new Map();
            for (const entry of Object.values(this.launchers.load().apps)) {
                if (!entry.closeAfterSeconds || !entry.executable) continue;
                const current = processesFor(entry);
                if (!current.length) continue;
                const earlier = this.lastWindowsAppProcesses.get(entry.executable) ?? [];
                next.set(entry.executable, current);
                if (current.some(proc => earlier.some(old => old.pid === proc.pid && old.stamp === proc.stamp))) continue;
                if (appUsageToday(this.paths, entry).leftSeconds > 0 && !this.appSessions.hasActiveSlot(entry)) {
                    void this.appSessions.start(entry);
                }
            }
            this.lastWindowsAppProcesses = next;
        } catch (error) {
            console.error('Could not start a Windows app timer:', error);
        }
    }

    get busy() {
        return this.countdowns.size > 0 || this.appSessions.busy || this.browserSessions.busy || this.dailyLimits.busy;
    }

    /** Starts enforcement that must run whenever Claritard is running. */
    start() {
        fs.mkdirSync(this.paths.stateDir, { recursive: true });
        this.repairLaunchers();
        try {
            refreshBrowserHost(this.paths, this.command);
        } catch (error) {
            console.error('Could not refresh the Firefox native host:', error);
        }
        if (!isWindows) this.watchLaunchers();
        if (isWindows) void this.windows.start().then(() => {
            if (this.windows.available) this.startMonitors();
        });
        else {
            void this.windows.start();
            this.startMonitors();
        }
        if (isWindows) {
            // The Firefox host grants timers only when this desktop can enforce them.
            const server = createServer(connection => connection.end(this.windows.available ? 'Claritard' : ''));
            server.on('error', error => console.error('Could not start the Firefox timer availability check:', error));
            server.listen(this.paths.browserHostPipe);
            server.unref();
        }
    }

    startMonitors() {
        this.appSessions.resume();
        this.browserSessions.start();
        this.dailyLimits.start();
    }

    repairLaunchers() {
        try {
            this.launchers.repair();
        } catch (error) {
            console.error('Could not repair the app timeout launchers:', error);
        }
    }

    /**
     * Apps can replace their own launcher at any time (Claude Desktop rewrites it after an
     * update), so wrapped launchers are re-checked whenever the folder changes and every minute.
     */
    watchLaunchers() {
        if (this.launcherTimer) return;
        try {
            watchDir(this.paths.applicationsDir, () => this.repairLaunchers(), {
                filter: name => name.endsWith('.desktop'),
                debounceMs: 1000,
            });
        } catch (error) {
            console.error('Could not watch the applications folder:', error);
        }
        this.launcherTimer = setInterval(() => this.repairLaunchers(), LAUNCHER_REPAIR_MS);
        this.launcherTimer.unref?.();
    }

    countdownDisplayMode() {
        try {
            return this.launchers.load().countdownDisplay === 'notification' ? 'notification' : 'home';
        } catch (error) {
            console.error('Could not read how countdowns are shown:', error);
            return 'home';
        }
    }

    appearance() {
        try {
            return this.launchers.load().appearance ?? null;
        } catch (error) {
            console.error('Could not read the timeout appearance:', error);
            return null;
        }
    }

    async handleCommand(command) {
        try {
            if (command.type === 'launch') await this.launch(command);
            else if (command.type === 'run') this.run(command);
            else if (command.type === 'expire-app') this.appSessions.resume();
            else if (command.type === 'expire-browser') {
                if (isWindows) await observe();
                await expireBrowser(this.paths, command.sessionId);
            }
            else if (command.type === 'install-browser-host') installBrowserHost(this.paths, this.command);
            // 'watch' needs nothing more: start() already watches the Firefox session.
        } catch (error) {
            console.error(`The ${command.type} timeout command failed:`, error);
            dialog.showErrorBox('Claritard', error.message);
        } finally {
            this.onIdleChange();
        }
    }

    openCountdown(key, options) {
        const existing = this.countdowns.get(key);
        if (existing) {
            existing.focus();
            return;
        }
        const countdown = new CountdownWindow({
            ...options,
            appearance: this.appearance(),
            onClosed: () => {
                this.countdowns.delete(key);
                this.onIdleChange();
            },
        });
        this.countdowns.set(key, countdown);
        this.onIdleChange();
    }

    async launch({ appId, action, uris }) {
        const entry = this.launchers.load().apps[appId];
        if (!entry) throw new Error('This application no longer has a configured delay. Open its launcher again.');
        if (appUsageToday(this.paths, entry).leftSeconds <= 0) {
            await dialog.showMessageBox({
                type: 'info',
                title: 'Claritard',
                message: `${entry.name} is done for today`,
                detail: `Its daily limit of ${Math.round(entry.dailyLimitSeconds / 60)} minutes is used up. It opens again tomorrow.`,
            });
            return;
        }
        if (this.appSessions.hasActiveSlot(entry)) {
            openOriginal(entry.backup, { uris, action });
            if (entry.dailyLimitSeconds) this.dailyLimits.expect();
            return;
        }
        this.openCountdown(`launch:${appId}`, {
            name: entry.name,
            seconds: entry.delaySeconds,
            message: entry.message,
            autoOpen: entry.autoOpen,
            onOpen: () => {
                try {
                    openOriginal(entry.backup, { uris, action });
                    void this.appSessions.start(entry);
                    if (entry.dailyLimitSeconds) this.dailyLimits.expect();
                } catch (error) {
                    console.error(`Could not open ${entry.name}:`, error);
                    dialog.showErrorBox('Claritard', error.message);
                }
            },
        });
    }

    /** `claritard --timeout-run -- <command>`: a countdown before any command. */
    run({ command, seconds, message, autoOpen }) {
        if (!command.length || !Number.isInteger(seconds) || seconds < 0 || seconds > MAX_DELAY_SECONDS) {
            throw new Error('Provide a command and a delay between 0 and 86400 seconds.');
        }
        this.openCountdown(`run:${JSON.stringify(command)}`, {
            name: path.basename(command[0]),
            seconds,
            message,
            autoOpen,
            onOpen: () => spawnDetached(command),
        });
    }

    // ---- What the Boundaries page asks for ----

    icon(name) {
        if (!this.iconCache.has(name)) this.iconCache.set(name, iconDataUrl(name, { shrink: shrinkIcon }));
        return this.iconCache.get(name);
    }

    /** Linux launchers name an icon in their .desktop file; Windows apps get theirs from the executable. */
    appIcon(launcher) {
        if (this.windowsIcons) return this.windowsIcons.get(iconSources(launcher));
        return launcher.icon ? this.icon(launcher.icon) : null;
    }

    appGroups(config) {
        if (isWindows) return this.launchers.groupedApps(config);
        const launchers = installedLaunchers();
        const shown = [...launchers.values()].filter(launcher =>
            !OWN_DESKTOP_IDS.has(launcher.id) && (launcher.visible || config.apps[launcher.id]));
        return this.launchers.groupedApps(shown, config);
    }

    getState() {
        const config = this.launchers.load();
        const opens = readDailyUsage(this.paths).opens;
        const apps = this.appGroups(config).map(({ representative, members }) => {
            const entry = config.apps[representative.id] ?? null;
            const identity = entry && this.programIdentity(entry);
            return {
                id: representative.id,
                name: representative.name,
                icon: this.appIcon(representative),
                aliases: members.map(member => member.id),
                settings: entry && {
                    delaySeconds: entry.delaySeconds,
                    closeAfterSeconds: entry.closeAfterSeconds,
                    dailyLimitSeconds: entry.dailyLimitSeconds ?? 0,
                    autoOpen: entry.autoOpen,
                    message: entry.message,
                    onTimeUp: entry.onTimeUp ?? 'close',
                },
                usedTodaySeconds: entry?.dailyLimitSeconds ? this.appSecondsToday(entry) : 0,
                opensToday: identity ? opens.apps[identity] ?? 0 : 0,
                session: identity ? this.appSessions.status(identity) : null,
            };
        });
        const current = readSession(this.paths);
        this.siteIcons.keepOnly(Object.keys(config.urls));
        const urls = Object.entries(config.urls)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([url, rule]) => ({
                url,
                ...rule,
                icon: this.siteIcons.get(url),
                dailyLimitSeconds: rule.dailyLimitSeconds ?? 0,
                usedTodaySeconds: Math.round(urlSecondsToday(this.paths, url, current)),
                opensToday: opens.urls[url] ?? 0,
            }));
        const session = activeSession(this.paths);
        return {
            apps,
            urls,
            editLock: this.editLock.status(),
            countdownDisplay: this.countdownDisplayMode(),
            countdowns: this.countdownDisplay.active(),
            windowControl: this.windows.available,
            browser: {
                hostInstalled: isBrowserHostInstalled(this.paths),
                extensionDir: this.extensionDir,
                sessionDeadline: session ? Math.round(session.deadline * 1000) : null,
                unlockedUrls: session ? session.rules : [],
            },
        };
    }

    programIdentity(entry) {
        try {
            return entryProgram(entry).identity;
        } catch (error) {
            console.error(`Could not read the launcher of ${entry.name}:`, error);
            return null;
        }
    }

    appSecondsToday(entry) {
        try {
            return Math.round(appUsageToday(this.paths, entry).usedSeconds);
        } catch (error) {
            console.error(`Could not read today's time for ${entry.name}:`, error);
            return 0;
        }
    }

    groupMembers(appId) {
        const config = this.launchers.load();
        const group = this.appGroups(config).find(candidate => candidate.representative.id === appId);
        if (!group) throw new Error('That app is no longer installed.');
        return group.members.map(({ id, file }) => ({ id, file }));
    }

    lockReason(appId) {
        const [first] = this.groupMembers(appId);
        return this.launchers.lockReason(first.id, first.file);
    }

    saveApp(appId, settings) {
        this.editLock.assertUnlocked();
        const members = this.groupMembers(appId);
        const previous = this.launchers.load().apps[appId];
        const next = appSettings(settings);
        const identity = previous && this.programIdentity(previous);
        this.launchers.configureGroup(members, next);
        if (identity && (previous.closeAfterSeconds !== next.closeAfterSeconds
            || previous.dailyLimitSeconds !== next.dailyLimitSeconds
            || (previous.onTimeUp ?? 'close') !== next.onTimeUp)) {
            this.appSessions.forget(identity);
        }
    }

    removeApp(appId) {
        this.editLock.assertUnlocked();
        const entry = this.launchers.load().apps[appId];
        const identity = entry && this.programIdentity(entry);
        this.launchers.configureGroup(this.groupMembers(appId), null);
        if (identity) this.appSessions.forget(identity);
    }

    saveUrl(previousUrl, url, settings) {
        this.editLock.assertUnlocked();
        const config = this.launchers.load();
        const key = normalizeUrl(url);
        if (previousUrl && previousUrl !== key) delete config.urls[previousUrl];
        config.urls[key] = urlSettings(settings);
        this.launchers.save(config);
        return key;
    }

    removeUrl(url) {
        this.editLock.assertUnlocked();
        const config = this.launchers.load();
        delete config.urls[url];
        this.launchers.save(config);
    }

    /** How time left is shown. Not a boundary, so it needs no password. */
    setCountdownDisplay(value) {
        const config = this.launchers.load();
        config.countdownDisplay = countdownDisplay(value);
        this.launchers.save(config);
        this.countdownDisplay.modeChanged();
    }

    // ---- The password and wait before any boundary can change ----

    editStatus() {
        return this.editLock.status();
    }

    setEditPassword(password) {
        return this.editLock.setPassword(password);
    }

    unlockEditing(password) {
        return this.editLock.unlock(password);
    }

    lockEditing() {
        return this.editLock.lock();
    }

    installBrowserHost() {
        installBrowserHost(this.paths, this.command);
    }

    async openExtensionFolder() {
        const failure = await shell.openPath(this.extensionDir);
        if (failure) throw new Error(failure);
    }

    setAppearance(input) {
        const appearance = sanitizeAppearance(input);
        if (!appearance) return;
        const config = this.launchers.load();
        if (JSON.stringify(config.appearance) === JSON.stringify(appearance)) return;
        config.appearance = appearance;
        this.launchers.save(config);
    }
}

module.exports = { TimeoutService };
