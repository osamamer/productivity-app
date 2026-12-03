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

/**
 * Keeps the counters of apps (and Firefox) that close soon, which the web app draws in the corner
 * of Home, and, when the Boundaries page chose notifications too, sends one system notification
 * saying when each closes. Monitors call `show` as often as they like; a notification is only sent
 * again when the deadline moves by more than a minute (for example after a pause while the app
 * was minimized), and `onChange` only fires when a counter appears, goes or moves.
 */
class CountdownDisplay {
    constructor({ notify, mode, onChange = () => {} }) {
        this.notify = notify;
        this.mode = mode;
        this.onChange = onChange;
        this.announced = new Map();
        this.counters = new Map();
    }

    show(key, { name, deadline, totalSeconds, action = 'close' }) {
        const previous = this.counters.get(key);
        this.counters.set(key, { key, name, deadline, totalSeconds, action });
        if (!previous || Math.abs(previous.deadline - deadline) >= REPORT_AGAIN_AFTER_MS || previous.action !== action) {
            this.onChange();
        }
        if (this.mode() === 'notification') this.announce({ name, deadline, action });
    }

    close(key) {
        if (this.counters.delete(key)) this.onChange();
    }

    /** Counters showing now, soonest first. */
    active() {
        return [...this.counters.values()].sort((a, b) => a.deadline - b.deadline);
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
