const { powerMonitor } = require('electron');
const { observe, subscribe } = require('../platform/windows');

class WindowsFocusWatcher {
    constructor({ onFocus, onTitle, onLockChange }) {
        this.onFocus = onFocus;
        this.onTitle = onTitle;
        this.onLockChange = onLockChange;
        this.focus = null;
        this.locked = powerMonitor.getSystemIdleState(1) === 'locked';
        this.lock = () => this.setLocked(true);
        this.unlock = () => this.setLocked(false);
    }

    async start() {
        await observe();
        powerMonitor.on('lock-screen', this.lock);
        powerMonitor.on('unlock-screen', this.unlock);
        this.onLockChange(this.locked);
        this.unsubscribe = subscribe(sample => {
            const window = sample?.windows.find(candidate => candidate.focused);
            const app = sample?.processes.find(candidate => candidate.pid === window?.pid);
            const focus = {
                appId: app?.executable.toLowerCase() ?? '',
                pid: app?.pid ?? 0,
                title: window?.title ?? '',
                fullscreen: false,
            };
            const previous = this.focus;
            this.focus = focus;
            if (!previous || previous.appId !== focus.appId || previous.pid !== focus.pid) this.onFocus(focus);
            else if (previous.title !== focus.title) this.onTitle(focus);
        });
    }

    setLocked(value) {
        this.locked = value;
        this.onLockChange(value);
    }

    async isLocked() {
        return this.locked;
    }

    async stop() {
        powerMonitor.off('lock-screen', this.lock);
        powerMonitor.off('unlock-screen', this.unlock);
        this.unsubscribe?.();
    }
}

function startWindowsIdleMonitor({ timeoutMs, onIdle, onActive }) {
    let idle = false;
    function check() {
        const elapsed = powerMonitor.getSystemIdleTime() * 1000;
        const next = elapsed >= timeoutMs;
        if (next === idle) return;
        idle = next;
        if (idle) onIdle(Date.now() - elapsed);
        else onActive();
    }
    check();
    const timer = setInterval(check, 1000);
    return { stop: () => clearInterval(timer) };
}

module.exports = { WindowsFocusWatcher, startWindowsIdleMonitor };
