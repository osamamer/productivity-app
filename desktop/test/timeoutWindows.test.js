const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { timeoutPaths } = require('../src/timeouts/core/paths');
const { appSettings, countdownDisplay, saveConfig, emptyConfig } = require('../src/timeouts/core/config');
const { programWindows, isShowing, isFocused, countsNow } = require('../src/timeouts/core/windows');
const { addDailyUsage } = require('../src/timeouts/core/dailyUsage');
const { appUsageToday, entryProgram, limitedApps } = require('../src/timeouts/core/appDailyLimits');
const { runningProcesses } = require('../src/timeouts/core/processes');
const { targetIdentity, saveAppSession, readAppSession } = require('../src/timeouts/core/appSessions');
const { CountdownDisplay } = require('../src/timeouts/countdownDisplay');
const { DailyLimitMonitor } = require('../src/timeouts/dailyLimitMonitor');
const { AppSessionMonitor } = require('../src/timeouts/sessionMonitors');

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitFor(condition, timeoutMs = 5000) {
    const until = Date.now() + timeoutMs;
    while (!condition()) {
        if (Date.now() > until) throw new Error('Timed out waiting');
        await sleep(50);
    }
}

/** A private script standing in for an app, with a launcher whose rule the test chooses. */
function fakeApp(rule) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claritard-windows-'));
    const paths = timeoutPaths({ HOME: path.join(root, 'home') });
    const script = path.join(root, 'music-player');
    fs.writeFileSync(script, '#!/bin/sh\nwhile :; do sleep 0.2; done\n');
    fs.chmodSync(script, 0o755);
    const backup = path.join(root, 'music.desktop');
    fs.writeFileSync(backup, `[Desktop Entry]\nType=Application\nName=Music\nExec=${script}\n`);
    const entry = {
        name: 'Music', backup, delaySeconds: 0, closeAfterSeconds: 0, dailyLimitSeconds: 0, autoOpen: true, message: '', ...rule,
    };
    const config = { ...emptyConfig(), apps: { 'music.desktop': entry } };
    saveConfig(paths.configFile, config);
    const children = [];
    const open = () => {
        const child = spawn(script, [], { stdio: 'ignore' });
        children.push(child);
        return child;
    };
    const cleanup = () => {
        children.forEach(child => child.kill('SIGKILL'));
        fs.rmSync(root, { recursive: true, force: true });
    };
    return { paths, target: { executable: script }, entry, config, open, cleanup };
}

/** Window control as KDE would give it: `showing` is what the app's windows look like now. */
function fakeWindows(showing) {
    return {
        showing,
        focused: null,
        minimized: 0,
        isShowing() {
            return this.showing;
        },
        isFocused() {
            return this.focused ?? this.showing;
        },
        async minimize() {
            this.minimized += 1;
            this.showing = false;
            return true;
        },
    };
}

const popups = { show() {}, close() {} };

function isRunning(child) {
    return child.exitCode === null && child.signalCode === null;
}

// ---- Settings ----

test('apps close when time is up unless told to minimize', () => {
    const defaults = appSettings({ delaySeconds: 5 });
    assert.equal(defaults.onTimeUp, 'close');

    const custom = appSettings({ delaySeconds: 5, countMinimized: false, onTimeUp: 'minimize' });
    assert.equal(custom.onTimeUp, 'minimize');

    assert.throws(() => appSettings({ delaySeconds: 5, onTimeUp: 'explode' }), /closed or minimized/);
});

test('time left is shown on Home, optionally with notifications, nothing else', () => {
    assert.equal(emptyConfig().countdownDisplay, 'home');
    assert.equal(countdownDisplay('notification'), 'notification');
    assert.throws(() => countdownDisplay('window'), /on Home/, 'the small windows are gone');
});

test('launchers of one program share the most demanding rule', () => {
    const { entry, config, cleanup } = fakeApp({ dailyLimitSeconds: 600, countMinimized: false, onTimeUp: 'minimize' });
    try {
        config.apps['music-alias.desktop'] = { ...entry, dailyLimitSeconds: 1200, countMinimized: true, onTimeUp: 'close' };
        const [app] = limitedApps(config);
        assert.equal(app.limitSeconds, 600);
        assert.equal(app.onTimeUp, 'close', 'one alias closing is enough');
        assert.equal(app.countMinimized, true, 'one alias counting minimized time is enough');
    } finally {
        cleanup();
    }
});

// ---- Which windows are on screen ----

test('an app is showing while one of its windows is not minimized', () => {
    const target = { executable: '/usr/bin/player' };
    const processes = [{ pid: 10 }, { pid: 11 }];
    const snapshot = [
        { pid: 10, appId: 'player', minimized: true },
        { pid: 11, appId: 'player', minimized: false },
        { pid: 99, appId: 'editor', minimized: false },
    ];
    assert.deepEqual(programWindows(snapshot, target, processes).map(window => window.pid), [10, 11]);
    assert.equal(isShowing(snapshot, target, processes), true);
    assert.equal(isShowing(snapshot.slice(0, 1), target, processes), false, 'only minimized windows');
    assert.equal(isShowing([], target, processes), false, 'no windows: hidden to the tray');
    assert.equal(isShowing(null, target, processes), null, 'unknown without window control');
    assert.equal(isFocused([{ pid: 11, focused: true }], target, processes), true);
    assert.equal(isFocused([{ pid: 11, focused: false }], target, processes), false);
    assert.equal(isFocused(null, target, processes), null);
});

test('a Flatpak window matches by its app ID, whatever process drew it', () => {
    const target = { flatpak: 'com.spotify.Client' };
    const snapshot = [{ pid: 4242, appId: 'com.spotify.Client', minimized: false }];
    assert.equal(isShowing(snapshot, target, [{ pid: 1, instance: '7' }]), true);
});

test('timers run for visible windows and fall back to process tracking when window state is unavailable', () => {
    assert.equal(countsNow(true), true);
    assert.equal(countsNow(false), false, 'minimized or hidden to the tray');
    assert.equal(countsNow(null), true, 'no window list on this desktop');
    assert.equal(countsNow(false, true), true, 'a rule counting minimized time keeps counting');
});

test('minimized time is left out unless an app is set to count it', () => {
    assert.equal(appSettings({ delaySeconds: 5 }).countMinimized, false);
    assert.equal(appSettings({ delaySeconds: 5, countMinimized: true }).countMinimized, true);
});

test('notification countdowns announce each deadline once, and again when it moves', () => {
    const notes = [];
    let mode = 'notification';
    const display = new CountdownDisplay({ notify: note => notes.push(note), mode: () => mode });
    const deadline = Date.now() + 25 * 60_000;
    display.show('a', { name: 'Music', deadline });
    display.show('a', { name: 'Music', deadline: deadline + 5000 });
    assert.equal(notes.length, 1);
    assert.match(notes[0].title, /^Music closes at /);
    assert.equal(notes[0].body, '25 minutes left.');

    display.show('a', { name: 'Music', deadline: deadline + 10 * 60_000, action: 'minimize' });
    assert.equal(notes.length, 2, 'a pause moved the deadline');
    assert.match(notes[1].title, /^Music minimizes at /);

    mode = 'home';
    display.show('a', { name: 'Music', deadline: deadline + 30 * 60_000 });
    assert.equal(notes.length, 2, 'Home only sends nothing');
});

test('Home counters list what shows now, soonest first, and report only real changes', () => {
    let changes = 0;
    const display = new CountdownDisplay({ notify() {}, mode: () => 'home', onChange: () => { changes += 1; } });
    const now = Date.now();
    display.show('music', { name: 'Music', deadline: now + 20 * 60_000, totalSeconds: 1800 });
    display.show('daily-chat', { name: 'Chat', deadline: now + 4 * 60_000, totalSeconds: 3600 });
    assert.deepEqual(display.active().map(counter => counter.name), ['Chat', 'Music']);
    assert.equal(changes, 2);

    display.show('daily-chat', { name: 'Chat', deadline: now + 4 * 60_000 + 500, totalSeconds: 3600 });
    assert.equal(changes, 2, 'a daily limit recomputed half a second later is not news');

    display.close('music');
    display.close('music');
    assert.deepEqual(display.active().map(counter => counter.key), ['daily-chat']);
    assert.equal(changes, 3);
});

test('a paused counter holds its time left, sorts by it, and is never announced', () => {
    const notes = [];
    let changes = 0;
    const display = new CountdownDisplay({ notify: note => notes.push(note), mode: () => 'notification', onChange: () => { changes += 1; } });
    const now = Date.now();
    display.show('music', { name: 'Music', deadline: now + 20 * 60_000, totalSeconds: 1800, announce: false });
    display.show('chat', { name: 'Chat', remainingMs: 5 * 60_000, totalSeconds: 3600, status: 'paused' });
    assert.deepEqual(display.active(now).map(counter => [counter.name, counter.status]), [['Chat', 'paused'], ['Music', 'running']]);
    assert.equal(display.active(now)[0].deadline, null);
    assert.deepEqual(notes, [], 'paused and unannounced counters send nothing');

    display.show('music', { name: 'Music', deadline: now + 20 * 60_000, totalSeconds: 1800, status: 'minimized', announce: false });
    assert.equal(changes, 3, 'turning minimized is news for the page');
});

// ---- Daily limits ----

test('daily limits stay frozen while minimized by default', async () => {
    const { paths, entry, config, open, cleanup } = fakeApp({ dailyLimitSeconds: 3600 });
    try {
        open();
        await sleep(200);
        const windows = fakeWindows(false);
        const monitor = new DailyLimitMonitor({ paths, loadConfig: () => config, popups, notify() {}, appearance: () => null, onChange() {}, windows });
        await monitor.check();
        await sleep(1100);
        await monitor.check();
        assert.equal(appUsageToday(paths, entry).usedSeconds, 0);

        windows.showing = true;
        await monitor.check();
        assert.equal(appUsageToday(paths, entry).usedSeconds, 0, 'paused time is not charged when restored');
        await sleep(1100);
        await monitor.check();
        assert.ok(appUsageToday(paths, entry).usedSeconds >= 1, 'counts again once restored');
    } finally {
        cleanup();
    }
});

test('a visible app in the background does not consume its daily limit', async () => {
    const { paths, entry, config, open, cleanup } = fakeApp({ dailyLimitSeconds: 3600 });
    try {
        open();
        await sleep(200);
        const windows = fakeWindows(true);
        windows.focused = false;
        const monitor = new DailyLimitMonitor({ paths, loadConfig: () => config, popups, notify() {}, appearance: () => null, onChange() {}, windows });
        await monitor.check();
        await sleep(1100);
        await monitor.check();
        assert.equal(appUsageToday(paths, entry).usedSeconds, 0);

        windows.focused = true;
        await monitor.check();
        await sleep(1100);
        await monitor.check();
        assert.ok(appUsageToday(paths, entry).usedSeconds >= 1);
    } finally {
        cleanup();
    }
});

test('daily limits keep counting while minimized for an app set to count it', async () => {
    const { paths, entry, config, open, cleanup } = fakeApp({ dailyLimitSeconds: 3600, countMinimized: true });
    try {
        open();
        await sleep(200);
        const windows = fakeWindows(false);
        const monitor = new DailyLimitMonitor({ paths, loadConfig: () => config, popups, notify() {}, appearance: () => null, onChange() {}, windows });
        await monitor.check();
        await sleep(1100);
        await monitor.check();
        assert.ok(appUsageToday(paths, entry).usedSeconds >= 1);
    } finally {
        cleanup();
    }
});

test('an app whose rule minimizes stays running when its daily time is used up, and is minimized again when restored', async () => {
    const { paths, entry, config, open, cleanup } = fakeApp({ dailyLimitSeconds: 60, onTimeUp: 'minimize' });
    try {
        addDailyUsage(paths, 'apps', entryProgram(entry).identity, 60);
        const child = open();
        await sleep(200);
        const windows = fakeWindows(true);
        const notes = [];
        const monitor = new DailyLimitMonitor({
            paths, loadConfig: () => config, popups, notify: note => notes.push(note), appearance: () => null, onChange() {}, windows,
        });
        await monitor.check();
        assert.equal(windows.minimized, 1);
        assert.match(notes.at(-1).body, /stays minimized until tomorrow/);

        await monitor.check();
        assert.equal(windows.minimized, 1, 'left alone while it stays minimized');
        windows.showing = true;
        await monitor.check();
        assert.equal(windows.minimized, 2);
        assert.ok(isRunning(child));
    } finally {
        cleanup();
    }
});

// ---- Auto-close ----

function monitor(paths, windows) {
    return new AppSessionMonitor({
        paths, popups, notify() {}, appearance: () => null, onChange() {}, windows,
    });
}

async function timedSession(paths, target, seconds, rule) {
    await waitFor(() => runningProcesses(target).length === 1);
    const session = {
        id: `player-${Date.now()}`, identity: targetIdentity(target), name: 'Music', target,
        processes: runningProcesses(target), totalSeconds: seconds, deadline: Date.now() + seconds * 1000, ...rule,
    };
    saveAppSession(paths, session);
    return session;
}

test('the compositor pauses and resumes an auto-close session with the same remaining time', async () => {
    const { paths, target, open, cleanup } = fakeApp({});
    const windows = fakeWindows(true);
    const timing = monitor(paths, windows);
    let session;
    try {
        open();
        session = await timedSession(paths, target, 60, {});
        timing.resume();
        assert.equal(timing.status(session.identity).state, 'running');

        windows.showing = false;
        timing.windowsChanged();
        await waitFor(() => timing.status(session.identity).state === 'paused');
        const paused = readAppSession(paths, session.id);
        assert.equal(paused.deadline, null);
        await sleep(1200);
        assert.equal(readAppSession(paths, session.id).remainingMs, paused.remainingMs);

        windows.showing = true;
        timing.windowsChanged();
        await waitFor(() => timing.status(session.identity).state === 'running');
        assert.equal(readAppSession(paths, session.id).remainingMs, paused.remainingMs);
    } finally {
        if (session) timing.forget(session.identity);
        cleanup();
    }
});

test('an app whose rule minimizes is minimized at its deadline, kept minimized, and freed by a new open', async () => {
    const { paths, target, open, cleanup } = fakeApp({});
    try {
        const child = open();
        const session = await timedSession(paths, target, 1, { onTimeUp: 'minimize' });
        const windows = fakeWindows(true);
        const timing = monitor(paths, windows);
        await timing.watch(session);
        assert.equal(windows.minimized, 1);
        assert.ok(isRunning(child));
        assert.equal(readAppSession(paths, session.id), null, 'the open is over');
        assert.equal(timing.busy, true, 'held while it runs');

        windows.showing = true;
        await waitFor(() => windows.minimized === 2);

        timing.release(session.identity);
        assert.equal(timing.busy, false);
    } finally {
        cleanup();
    }
});

test('without window control an app whose rule minimizes is closed instead', async () => {
    const { paths, target, open, cleanup } = fakeApp({});
    try {
        const child = open();
        const session = await timedSession(paths, target, 1, { onTimeUp: 'minimize' });
        await monitor(paths, undefined).watch(session);
        await waitFor(() => !isRunning(child), 8000);
    } finally {
        cleanup();
    }
});
