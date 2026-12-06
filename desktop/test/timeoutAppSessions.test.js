const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { timeoutPaths } = require('../src/timeouts/core/paths');
const { runningProcesses } = require('../src/timeouts/core/processes');
const { targetIdentity, saveAppSession, readAppSession, liveAppSession, activeAccessSlot } = require('../src/timeouts/core/appSessions');
const { AppSessionMonitor } = require('../src/timeouts/sessionMonitors');
const { TimeoutService } = require('../src/timeouts/service');
const { addDailyUsage } = require('../src/timeouts/core/dailyUsage');

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/** A private script standing in for an app, so only processes this test starts match its target. */
function fakeApp() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claritard-app-sessions-'));
    const script = path.join(root, 'music-player');
    fs.writeFileSync(script, '#!/bin/sh\nwhile :; do sleep 0.2; done\n');
    fs.chmodSync(script, 0o755);
    const paths = timeoutPaths({ HOME: path.join(root, 'home') });
    const target = { executable: script };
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
    return { paths, target, open, cleanup };
}

async function waitFor(condition, timeoutMs = 5000) {
    const until = Date.now() + timeoutMs;
    while (!condition()) {
        if (Date.now() > until) throw new Error('Timed out waiting');
        await sleep(50);
    }
}

function exited(child) {
    return new Promise(resolve => {
        if (child.exitCode !== null || child.signalCode !== null) resolve();
        else child.once('exit', resolve);
    });
}

function monitor(paths, popups, windows) {
    return new AppSessionMonitor({
        paths,
        ...(windows ? { windows } : {}),
        popups,
        notify: () => {},
        appearance: () => null,
        onChange: () => {},
    });
}

test('a timed app keeps its time left after it is closed', () => {
    const { paths, target, cleanup } = fakeApp();
    try {
        const identity = targetIdentity(target);
        saveAppSession(paths, { id: 'a', identity, target, processes: [], deadline: Date.now() + 60_000 });
        saveAppSession(paths, { id: 'b', identity: 'another-app', target, processes: [], deadline: Date.now() + 60_000 });

        assert.equal(liveAppSession(paths, identity).id, 'a');
        assert.equal(liveAppSession(paths, identity, Date.now() + 61_000), null, 'not once the time has run out');
        assert.equal(liveAppSession(paths, 'never-opened'), null);
    } finally {
        cleanup();
    }
});

test('an old saved budget does not bypass a new launch wait', async () => {
    const { paths, target, cleanup } = fakeApp();
    const backup = path.join(paths.stateDir, 'music.desktop');
    const entry = { name: 'Music Player', backup, delaySeconds: 30, closeAfterSeconds: 3600,
        dailyLimitSeconds: 0, message: 'Take a breath', autoOpen: false };
    try {
        fs.mkdirSync(paths.stateDir, { recursive: true });
        fs.writeFileSync(backup, `[Desktop Entry]\nType=Application\nName=Music Player\nExec=${target.executable}\n`);
        saveAppSession(paths, { id: 'saved', identity: targetIdentity(target), target,
            processes: [], remainingMs: 900_000, deadline: null });
        const countdowns = [];
        await TimeoutService.prototype.launch.call({
            paths,
            launchers: { load: () => ({ apps: { 'music.desktop': entry } }) },
            appSessions: { hasActiveSlot: () => false },
            openCountdown: (key, options) => countdowns.push({ key, options }),
        }, { appId: 'music.desktop' });

        assert.equal(countdowns.length, 1);
        assert.equal(countdowns[0].key, 'launch:music.desktop');
        assert.equal(countdowns[0].options.seconds, 30);
        assert.equal(countdowns[0].options.message, 'Take a breath');
    } finally {
        cleanup();
    }
});

test('reopening within the access slot skips the wait, but an expired slot does not', () => {
    const { paths, target, cleanup } = fakeApp();
    const backup = path.join(paths.stateDir, 'music.desktop');
    const entry = { name: 'Music Player', backup, closeAfterSeconds: 1800 };
    const identity = targetIdentity(target);
    const timing = monitor(paths, { show() {}, close() {} });
    try {
        fs.mkdirSync(paths.stateDir, { recursive: true });
        fs.writeFileSync(backup, `[Desktop Entry]\nType=Application\nName=Music Player\nExec=${target.executable}\n`);
        const session = { id: 'slot', identity, name: entry.name, target, processes: [],
            totalSeconds: 1800, remainingMs: 1_500_000, deadline: null,
            accessUntil: Date.now() + 15 * 60_000 };
        saveAppSession(paths, session);
        assert.equal(timing.hasActiveSlot(entry), true);
        assert.equal(activeAccessSlot(session, session.accessUntil - 1), true);
        assert.equal(activeAccessSlot(session, session.accessUntil), false);

        timing.forget(identity);
        saveAppSession(paths, { ...session, accessUntil: Date.now() - 1 });
        assert.equal(timing.hasActiveSlot(entry), false);
        saveAppSession(paths, { ...session, accessUntil: undefined });
        assert.equal(timing.hasActiveSlot(entry), false, 'a legacy saved budget has no access slot');
        const legacy = { ...session, id: `${identity}-${Date.now()}`, accessUntil: undefined };
        assert.equal(activeAccessSlot(legacy), true, 'a session from the previous build keeps its recent slot');
    } finally {
        timing.forget(identity);
        cleanup();
    }
});

test('closing freezes a timed app past its original deadline and reopening continues the same session', async () => {
    const { paths, target, open, cleanup } = fakeApp();
    const shown = new Set();
    const popups = { show: id => shown.add(id), close: id => shown.delete(id) };
    const timing = monitor(paths, popups);
    const identity = targetIdentity(target);
    try {
        const first = open();
        await waitFor(() => runningProcesses(target).length === 1);
        const session = {
            id: 'player-1', identity, name: 'Music Player', target,
            processes: runningProcesses(target),
            totalSeconds: 2,
            deadline: Date.now() + 2000,
        };
        saveAppSession(paths, session);
        timing.resume();
        await waitFor(() => shown.has(session.id));

        first.kill('SIGKILL');
        await waitFor(() => timing.status(identity)?.state === 'closed');
        const closed = readAppSession(paths, session.id);
        assert.equal(closed.deadline, null);
        assert.equal(shown.has(session.id), false);
        assert.equal(timing.busy, false, 'a closed app can resume even if Claritard quits');
        await sleep(2100);
        assert.equal(liveAppSession(paths, identity).remainingMs, closed.remainingMs);

        const second = open();
        await waitFor(() => shown.has(session.id));
        const reopened = readAppSession(paths, session.id);
        assert.deepEqual(reopened.processes.map(proc => proc.pid), [second.pid]);
        assert.equal(reopened.remainingMs, closed.remainingMs, 'the reopened app gets its saved budget');
        await exited(second);
        assert.equal(readAppSession(paths, session.id), null, 'the resumed session ends once its budget is used');
    } finally {
        timing.forget(identity);
        cleanup();
    }
});

test('a minimized timed app shows its time left as paused, without warnings, and counts again when restored', async () => {
    const { paths, target, open, cleanup } = fakeApp();
    const shown = new Map();
    const notifications = [];
    const popups = { show: (id, counter) => shown.set(id, counter), close: id => shown.delete(id) };
    let showing = false;
    const windows = { isShowing: () => showing, minimize: async () => false };
    try {
        open();
        await waitFor(() => runningProcesses(target).length === 1);
        const session = {
            id: 'player-3', identity: targetIdentity(target), name: 'Music Player', target,
            processes: runningProcesses(target), totalSeconds: 10, deadline: Date.now() + 1000,
        };
        saveAppSession(paths, session);
        const watcher = new AppSessionMonitor({
            paths, popups, notify: note => notifications.push(note), appearance: () => null,
            onChange: () => {}, windows,
        });
        const watching = watcher.watch(session);

        await sleep(1500);
        assert.equal(shown.get('player-3')?.status, 'paused', 'Home keeps the app, marked paused');
        assert.ok(shown.get('player-3').remainingMs > 0, 'with the time it has left');
        assert.deepEqual(notifications, [], 'no "closes in 60 seconds" warning while minimized');

        showing = true;
        await waitFor(() => shown.get('player-3')?.status === 'running');
        assert.match(notifications[0].body, /10 seconds/, 'the warning is delivered when the clock resumes');

        await watching;
    } finally {
        cleanup();
    }
});

test('a new monitor restores a closed app’s saved time without starting it', async () => {
    const { paths, target, cleanup } = fakeApp();
    const timing = monitor(paths, { show() {}, close() {} });
    const identity = targetIdentity(target);
    try {
        saveAppSession(paths, {
            id: 'player-2', identity, name: 'Music Player', target, processes: [{ pid: 123, stamp: 'old' }],
            totalSeconds: 60, deadline: null, remainingMs: 25_000,
        });
        timing.resume();
        assert.deepEqual(timing.status(identity), { state: 'closed', deadline: null, totalSeconds: 60 });
        assert.equal(readAppSession(paths, 'player-2').remainingMs, 25_000);
    } finally {
        timing.forget(identity);
        cleanup();
    }
});

test('a saved session for a program the launcher no longer starts is dropped instead of timed', () => {
    const { paths, target, cleanup } = fakeApp();
    const backup = path.join(paths.stateDir, 'music.desktop');
    fs.mkdirSync(paths.stateDir, { recursive: true });
    fs.writeFileSync(backup, `[Desktop Entry]\nType=Application\nName=Music\nExec=${target.executable}\n`);
    const config = { apps: { 'music.desktop': { name: 'Music', backup, closeAfterSeconds: 60 } } };
    const timing = new AppSessionMonitor({
        paths, popups: { show() {}, close() {} }, notify() {}, appearance: () => null, onChange() {}, loadConfig: () => config,
    });
    const identity = targetIdentity(target);
    const oldTarget = { executable: '/usr/bin/old-music-player' };
    try {
        saveAppSession(paths, {
            id: 'old-music', identity: targetIdentity(oldTarget), name: 'Music', target: oldTarget,
            processes: [], totalSeconds: 60, deadline: null, remainingMs: 25_000,
        });
        saveAppSession(paths, {
            id: 'music', identity, name: 'Music', target, processes: [{ pid: 123, stamp: 'old' }],
            totalSeconds: 60, deadline: null, remainingMs: 25_000,
        });
        timing.resume();

        assert.equal(readAppSession(paths, 'old-music'), null, 'the old program’s session is gone');
        assert.equal(timing.status(targetIdentity(oldTarget)), null);
        assert.equal(timing.status(identity)?.state, 'closed', 'the current program’s saved time is kept');
    } finally {
        timing.forget(identity);
        cleanup();
    }
});

test('an auto-close session starts from what is left of the daily limit when that is shorter', () => {
    const { paths, target, cleanup } = fakeApp();
    try {
        const backup = path.join(paths.stateDir, 'music.desktop');
        fs.mkdirSync(paths.stateDir, { recursive: true });
        fs.writeFileSync(backup, `[Desktop Entry]\nType=Application\nName=Music\nExec=${target.executable}\n`);
        const entry = { name: 'Music', backup, closeAfterSeconds: 1800, dailyLimitSeconds: 3600 };
        const timing = monitor(paths, { show() {}, close() {} });

        assert.equal(timing.sessionSeconds(entry), 1800, 'the full 30 minutes while the day has more');
        addDailyUsage(paths, 'apps', targetIdentity(target), 2700);
        assert.equal(timing.sessionSeconds(entry), 900, 'only the 15 minutes left today');
        assert.equal(timing.sessionSeconds({ ...entry, dailyLimitSeconds: 0 }), 1800, 'no daily limit, no cut');
    } finally {
        cleanup();
    }
});
