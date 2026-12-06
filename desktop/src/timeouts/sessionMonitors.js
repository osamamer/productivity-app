const { runningProcesses, sameSession } = require('./core/processes');
const {
    targetIdentity, saveAppSession, removeAppSession, listAppSessions, liveAppSession, appSessionRemaining, activeAccessSlot,
} = require('./core/appSessions');
const { countsNow } = require('./core/windows');
const { NO_WINDOW_CONTROL, applyTimeUp } = require('./timeUp');
const { readSession, expireBrowser, hasTimedBrowserTab } = require('./core/browserSession');
const { cancelUnit } = require('./core/systemd');
const { appUsageToday, entryProgram } = require('./core/appDailyLimits');
const { addDailyOpen } = require('./core/dailyUsage');

const CHECK_MS = 1000;
const START_WAIT_MS = 60_000;
const WARNINGS = [60, 10];
// A quit or crash can restore up to this much observed time from the last checkpoint.
const SESSION_SAVE_MS = 5000;
// Without a window list, a held app is minimized again this often in case it was restored.
const BLIND_MINIMIZE_MS = 5000;

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/** Sends the "closes in a minute" and "closes in ten seconds" notifications once each. */
class Warnings {
    constructor({ name, totalSeconds, notify, action = 'close' }) {
        this.name = name;
        this.totalSeconds = totalSeconds;
        this.notify = notify;
        this.verb = action === 'minimize' ? 'minimizes' : 'closes';
        this.sent = new Set();
    }

    check(remainingSeconds) {
        for (const threshold of WARNINGS) {
            if (remainingSeconds > threshold || this.totalSeconds < threshold || this.sent.has(threshold)) continue;
            this.sent.add(threshold);
            this.notify({
                title: `${this.name} ${this.verb} soon`,
                body: `${this.name} ${this.verb} in ${threshold} seconds.`,
                tag: `claritard-timeout-${this.name}-${threshold}`,
                targetUrl: null,
            });
        }
    }

    /** Drops the warnings already due, so an app brought back into view is not told "in 60 seconds" late. */
    skip(remainingSeconds) {
        for (const threshold of WARNINGS) {
            if (remainingSeconds <= threshold) this.sent.add(threshold);
        }
    }
}

/**
 * One session per program. Only time with a focused window counts where window state is
 * available. Closing an app saves its remaining time for the next open.
 */
class AppSessionMonitor {
    constructor({ paths, popups, notify, appearance, onChange, windows = NO_WINDOW_CONTROL, loadConfig = null }) {
        this.paths = paths;
        this.popups = popups;
        this.notify = notify;
        this.appearance = appearance;
        this.onChange = onChange;
        this.windows = windows;
        this.loadConfig = loadConfig;
        this.active = new Map();
        this.holds = new Map();
    }

    get busy() {
        return this.holds.size > 0 || [...this.active.values()].some(live => live.state !== 'closed');
    }

    windowsChanged() {
        for (const live of this.active.values()) live.wake?.();
    }

    /**
     * The session being watched for the program with `identity`, for the Boundaries page:
     * `{ deadline, totalSeconds, state }` with state 'running', 'paused' (minimized) or 'closed'
     * (the app quit before its deadline), or null.
     */
    status(identity) {
        const live = this.active.get(identity);
        if (!live?.session) return null;
        return { deadline: live.session.deadline, totalSeconds: live.session.totalSeconds, state: live.state };
    }

    /** Reuses an active access slot and resumes its saved budget when needed. */
    hasActiveSlot(entry) {
        if (!entry.closeAfterSeconds) return false;
        const { identity } = entryProgram(entry);
        const active = this.active.get(identity);
        const session = active?.session ?? liveAppSession(this.paths, identity);
        if (!session || !activeAccessSlot(session)) return false;
        if (!active) this.resume();
        const live = this.active.get(identity);
        if (!live) return false;
        live.expectUntil = Date.now() + START_WAIT_MS;
        live.wake?.();
        return true;
    }

    /** Waits for the launched app to appear, then times it. */
    async start(entry) {
        if (!entry.closeAfterSeconds) return;
        const { target, identity } = entryProgram(entry);
        this.release(identity);
        const live = this.active.get(identity);
        if (live && activeAccessSlot(live.session)) return;
        if (live) this.forget(identity);
        for (const saved of listAppSessions(this.paths)) {
            if ((saved.identity ?? targetIdentity(saved.target)) === identity) removeAppSession(this.paths, saved.id);
        }
        const seconds = this.sessionSeconds(entry);
        const now = Date.now();
        const session = {
            id: `${identity}-${now}`,
            identity,
            name: entry.name,
            target,
            processes: [],
            totalSeconds: seconds,
            accessUntil: now + seconds * 1000,
            remainingMs: seconds * 1000,
            deadline: null,
            onTimeUp: entry.onTimeUp ?? 'close',
            countMinimized: entry.countMinimized === true,
        };
        await this.track(session, now + START_WAIT_MS);
    }

    /** The auto-close time, cut short by what is left of the app's daily limit. */
    sessionSeconds(entry) {
        if (!entry.dailyLimitSeconds) return entry.closeAfterSeconds;
        try {
            const left = appUsageToday(this.paths, entry).leftSeconds;
            return Math.max(1, Math.ceil(Math.min(entry.closeAfterSeconds, left)));
        } catch (error) {
            console.error(`Could not read today's time for ${entry.name}:`, error);
            return entry.closeAfterSeconds;
        }
    }

    countOpen(identity) {
        try {
            addDailyOpen(this.paths, 'apps', identity);
        } catch (error) {
            console.error('Could not count an app session:', error);
        }
    }

    /** Resumes saved budgets. Legacy systemd timers must not enforce a wall-clock deadline. */
    resume() {
        const timed = this.timedIdentities();
        for (const session of listAppSessions(this.paths)) {
            const identity = session.identity ?? targetIdentity(session.target);
            if (this.active.has(identity)) continue;
            // A launcher that now starts another program (or an auto-close turned off) leaves its old
            // session behind; watching it would time a helper process as a second copy of the app.
            if (timed && !timed.has(identity)) {
                removeAppSession(this.paths, session.id);
                continue;
            }
            if (session.backstopUnit || session.remainingMs === undefined) {
                cancelUnit(session.backstopUnit ?? `claritard-app-expire-${session.id}`);
                delete session.backstopUnit;
            }
            if (appSessionRemaining(session) <= 0) {
                removeAppSession(this.paths, session.id);
                continue;
            }
            void this.track(session);
        }
    }

    /** The programs with an auto-close now, or null when the configuration cannot be read. */
    timedIdentities() {
        if (!this.loadConfig) return null;
        try {
            const apps = Object.values(this.loadConfig().apps ?? {});
            return new Set(apps.filter(entry => entry.closeAfterSeconds).map(entry => entryProgram(entry).identity));
        } catch (error) {
            console.error('Could not read which apps have an auto-close:', error);
            return null;
        }
    }

    forget(identity) {
        const live = this.active.get(identity);
        if (!live) return;
        live.stopped = true;
        removeAppSession(this.paths, live.session.id);
        this.active.delete(identity);
        live.wake?.();
        this.onChange();
    }

    async track(session, expectUntil = 0) {
        const identity = session.identity ?? targetIdentity(session.target);
        const live = { session, state: 'starting', expectUntil };
        this.active.set(identity, live);
        try {
            await this.watch(session, live);
        } catch (error) {
            console.error(`Could not time ${session.name}:`, error);
        } finally {
            if (this.active.get(identity) === live) {
                this.active.delete(identity);
                this.onChange();
            }
        }
    }

    /** Polls for process exits and wakes early when the compositor reports a window change. */
    waitForChange(live, ms) {
        return new Promise(resolve => {
            const timer = setTimeout(() => live.wake(), ms);
            live.wake = () => {
                clearTimeout(timer);
                live.wake = null;
                resolve();
            };
        });
    }

    async watch(session, live = {}) {
        live.session = session;
        const warnings = new Warnings({
            name: session.name, totalSeconds: session.totalSeconds, notify: this.notify, action: session.onTimeUp,
        });
        let shown = false;
        let remainingMs = appSessionRemaining(session);
        let lastSaved = 0;
        let hasOpened = session.processes.length > 0;
        session.deadline = null;
        try {
            while (!live.stopped) {
                const now = Date.now();
                const processes = runningProcesses(session.target);
                const same = sameSession(session.target, session.processes, processes);
                const showing = processes.length ? this.windows.isShowing(session.target, processes) : false;
                const focused = processes.length ? this.windows.isFocused?.(session.target, processes) ?? showing : false;
                if (processes.length && !hasOpened) {
                    this.countOpen(session.identity);
                    hasOpened = true;
                }
                if (processes.length) live.expectUntil = 0;
                if (!hasOpened && now >= live.expectUntil) return;

                const state = processes.length
                    ? (countsNow(focused, session.countMinimized) ? 'running' : 'paused')
                    : now < live.expectUntil ? 'starting' : 'closed';
                const changed = state !== live.state;
                if (state === 'running') {
                    if (session.deadline === null || !same) session.deadline = now + remainingMs;
                    remainingMs = Math.max(0, session.deadline - now);
                } else {
                    session.deadline = null;
                }
                live.state = state;
                if (processes.length) session.processes = processes;
                session.remainingMs = remainingMs;
                if (hasOpened && (changed || (processes.length && !same) || (state === 'running' && now - lastSaved >= SESSION_SAVE_MS))) {
                    saveAppSession(this.paths, session);
                    lastSaved = now;
                }
                if (changed) this.onChange();

                if (state === 'running') {
                    if (remainingMs <= 0) {
                        this.popups.close(session.id);
                        removeAppSession(this.paths, session.id);
                        await this.timeUp(session);
                        return;
                    }
                    this.showCountdown(session, showing === false ? 'minimized' : 'running');
                    shown = true;
                    warnings.check(remainingMs / 1000);
                } else if (state === 'paused') {
                    // Minimized and not counting: Home still shows how much is left, held still.
                    this.popups.show(session.id, {
                        name: session.name, remainingMs, totalSeconds: session.totalSeconds,
                        action: session.onTimeUp, status: 'paused',
                    });
                    shown = true;
                } else if (shown) {
                    this.popups.close(session.id);
                    shown = false;
                }
                await this.waitForChange(live, state === 'running' ? Math.min(CHECK_MS, remainingMs) : CHECK_MS);
            }
        } finally {
            if (shown) this.popups.close(session.id);
        }
    }

    async timeUp(session) {
        const result = await applyTimeUp({
            windows: this.windows, target: session.target, processes: session.processes, onTimeUp: session.onTimeUp,
        });
        if (result === 'minimized') void this.hold(session);
    }

    /** Keeps a minimized session's windows minimized while the same processes run. */
    async hold(session) {
        const identity = session.identity ?? targetIdentity(session.target);
        if (this.holds.has(identity)) return;
        const hold = { released: false };
        this.holds.set(identity, hold);
        this.onChange();
        let lastMinimized = Date.now();
        try {
            while (!hold.released && sameSession(session.target, session.processes, runningProcesses(session.target))) {
                const showing = this.windows.isShowing(session.target, session.processes);
                if (showing === true || (showing === null && Date.now() - lastMinimized >= BLIND_MINIMIZE_MS)) {
                    await this.windows.minimize(session.target, session.processes);
                    lastMinimized = Date.now();
                }
                await sleep(CHECK_MS);
            }
        } finally {
            if (this.holds.get(identity) === hold) this.holds.delete(identity);
            this.onChange();
        }
    }

    /** Stops holding a program minimized, because it was opened again through its launcher. */
    release(identity) {
        const hold = this.holds.get(identity);
        if (!hold) return;
        hold.released = true;
        this.holds.delete(identity);
    }

    showCountdown(session, status = 'running') {
        this.popups.show(session.id, {
            name: session.name,
            deadline: session.deadline,
            totalSeconds: session.totalSeconds,
            appearance: this.appearance(),
            action: session.onTimeUp,
            status,
        });
    }
}

/**
 * Shows the Firefox countdown while a URL timer session runs and closes Firefox at its end.
 * The session file is shared with the native host, so this polls it.
 */
class BrowserSessionMonitor {
    constructor({ paths, popups, notify, appearance, onChange, windows = NO_WINDOW_CONTROL }) {
        this.paths = paths;
        this.windows = windows;
        this.popups = popups;
        this.notify = notify;
        this.appearance = appearance;
        this.onChange = onChange;
        this.current = null;
        this.expiring = false;
        this.timer = null;
    }

    get busy() {
        return this.current !== null || this.expiring;
    }

    start() {
        if (this.timer) return;
        this.check();
        this.timer = setInterval(() => this.check(), CHECK_MS);
    }

    check() {
        const session = readSession(this.paths);
        // A daily limit can bring the deadline forward; show the new one.
        const changed = this.current && (session?.id !== this.current.id || session.deadline !== this.current.deadline);
        if (!session || changed) this.stopShowing();
        if (!session) return;
        const remaining = (session.deadline - Date.now() / 1000);
        if (remaining <= 0) {
            void this.expire(session.id);
            return;
        }
        if (!this.current) {
            const totalSeconds = Math.max(1, Math.round(session.deadline - (session.startedAt ?? Date.now() / 1000)));
            this.current = {
                id: session.id,
                deadline: session.deadline,
                key: null,
                shown: false,
                totalSeconds,
                warnings: new Warnings({ name: 'Firefox', totalSeconds: Infinity, notify: this.notify }),
            };
            this.onChange();
        }
        const firefox = { ...session.target, anyProfile: true };
        const processes = hasTimedBrowserTab(this.paths, session.id) ? runningProcesses(firefox) : [];
        const visible = processes.length > 0 && countsNow(this.windows.isShowing(firefox, processes));
        if (visible && !this.current.shown) {
            // A popup may still be closing when a tab reopens.
            this.current.key = `browser-${session.id}-${session.deadline}-${Date.now()}`;
            this.popups.show(this.current.key, {
                name: 'Firefox',
                deadline: session.deadline * 1000,
                totalSeconds: this.current.totalSeconds,
                appearance: this.appearance(),
            });
        } else if (!visible && this.current.shown) {
            this.popups.close(this.current.key);
        }
        this.current.shown = visible;
        if (visible) this.current.warnings.check(remaining);
        else this.current.warnings.skip(remaining);
    }

    stopShowing() {
        if (!this.current) return;
        if (this.current.key) this.popups.close(this.current.key);
        this.current = null;
        this.onChange();
    }

    async expire(id) {
        if (this.expiring) return;
        this.expiring = true;
        this.stopShowing();
        try {
            await expireBrowser(this.paths, id);
        } catch (error) {
            console.error('Could not close Firefox when its URL timer ended:', error);
        } finally {
            this.expiring = false;
            this.onChange();
        }
    }
}

module.exports = { AppSessionMonitor, BrowserSessionMonitor, Warnings };
