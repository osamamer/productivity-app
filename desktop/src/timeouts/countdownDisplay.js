const ANNOUNCE_AGAIN_AFTER_MS = 60_000;
/** Daily-limit deadlines are recomputed every check; smaller moves are not news for the page. */
const REPORT_AGAIN_AFTER_MS = 2_000;

function clockTime(ms) {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function minutesLeft(deadline, now) {
    const minutes = Math.max(1, Math.round((deadline - now) / 60_000));
    return `${minutes} minute${minutes === 1 ? '' : 's'} left`;
}

function timeLeft(counter, now) {
    return counter.status === 'paused' ? counter.remainingMs : counter.deadline - now;
}

function moved(previous, counter) {
    if (counter.status === 'paused') return Math.abs((previous.remainingMs ?? 0) - counter.remainingMs) >= REPORT_AGAIN_AFTER_MS;
    return previous.deadline === null || Math.abs(previous.deadline - counter.deadline) >= REPORT_AGAIN_AFTER_MS;
}

/**
 * Keeps the counters of timed apps (and Firefox) that are open, which the web app draws in the corner
 * of Home, and, when the Boundaries page chose notifications too, sends one system notification
 * saying when each closes. A counter is `running`, `minimized` (still counting while minimized) or
 * `paused` (minimized and not counting, holding `remainingMs` instead of a deadline). Monitors call
 * `show` as often as they like; a notification is only sent for counters that ask to be announced,
 * and again only when the deadline moves by more than a minute (for example after a pause while the
 * app was minimized). `onChange` only fires when a counter appears, goes, moves or changes state.
 */
class CountdownDisplay {
    constructor({ notify, mode, onChange = () => {} }) {
        this.notify = notify;
        this.mode = mode;
        this.onChange = onChange;
        this.announced = new Map();
        this.counters = new Map();
    }

    show(key, { name, deadline = null, remainingMs = null, totalSeconds, action = 'close', status = 'running', announce = true }) {
        const previous = this.counters.get(key);
        const counter = status === 'paused'
            ? { key, name, deadline: null, remainingMs: Math.max(0, remainingMs ?? 0), totalSeconds, action, status }
            : { key, name, deadline, totalSeconds, action, status };
        this.counters.set(key, counter);
        if (!previous || moved(previous, counter) || previous.action !== action || previous.status !== status) {
            this.onChange();
        }
        if (status !== 'paused' && announce && this.mode() === 'notification') this.announce({ name, deadline, action });
    }

    close(key) {
        if (this.counters.delete(key)) this.onChange();
    }

    /** Counters showing now, the least time left first. */
    active(now = Date.now()) {
        return [...this.counters.values()].sort((a, b) => timeLeft(a, now) - timeLeft(b, now));
    }

    /** Lets countdowns already showing announce themselves again under the new choice. */
    modeChanged() {
        this.announced.clear();
    }

    announce({ name, deadline, action = 'close' }, now = Date.now()) {
        const previous = this.announced.get(name);
        if (previous !== undefined && Math.abs(previous - deadline) < ANNOUNCE_AGAIN_AFTER_MS) return;
        this.announced.set(name, deadline);
        this.notify({
            title: `${name} ${action === 'minimize' ? 'minimizes' : 'closes'} at ${clockTime(deadline)}`,
            body: `${minutesLeft(deadline, now)}.`,
            tag: `claritard-countdown-${name}`,
            targetUrl: null,
        });
    }
}

module.exports = { CountdownDisplay };
