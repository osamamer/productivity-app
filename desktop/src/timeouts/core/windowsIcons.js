const path = require('node:path');

const RETRY_AFTER_MS = 10 * 60_000;
const ANNOUNCE_AFTER_MS = 750;
const ICON_EXTENSIONS = new Set(['.exe', '.ico', '.dll']);

/**
 * Files Windows can take an icon from, best first: the program itself, then the icon the Start Menu
 * shortcut names (many apps keep their icon in a separate .ico or resource DLL).
 */
function iconSources({ executable, shortcutIcon } = {}) {
    const sources = [];
    if (executable && path.win32.isAbsolute(executable)) sources.push(executable);
    if (shortcutIcon && path.win32.isAbsolute(shortcutIcon) && ICON_EXTENSIONS.has(path.win32.extname(shortcutIcon).toLowerCase())) {
        sources.push(shortcutIcon);
    }
    return [...new Set(sources)];
}

/**
 * Icons for Windows apps, found without blocking the settings page: `get` answers from what is
 * known and starts a lookup for the rest, calling `onChange` when some arrived so the page asks again.
 * Icons arriving close together are announced once, since every announcement reloads the whole page state.
 * `load(file)` resolves a data URL, or null when the file has no usable icon; it may also reject.
 * A failed lookup is tried again only after `retryAfterMs`. Not safe to share between processes.
 */
class WindowsIcons {
    constructor({ load, onChange = () => {}, retryAfterMs = RETRY_AFTER_MS, announceAfterMs = ANNOUNCE_AFTER_MS, now = Date.now }) {
        this.load = load;
        this.onChange = onChange;
        this.retryAfterMs = retryAfterMs;
        this.announceAfterMs = announceAfterMs;
        this.announcement = null;
        this.now = now;
        this.entries = new Map();
    }

    get(sources) {
        if (!sources.length) return null;
        const key = sources.join('|');
        const entry = this.entries.get(key);
        if (entry?.url) return entry.url;
        const settled = entry && !entry.pending;
        if (!entry || (settled && this.now() - entry.failedAt >= this.retryAfterMs)) this.start(key, sources);
        return null;
    }

    start(key, sources) {
        const entry = { url: null, pending: true, failedAt: 0 };
        this.entries.set(key, entry);
        this.lookUp(sources).then(url => {
            entry.url = url;
            entry.failedAt = this.now();
            entry.pending = false;
            if (url) this.announce();
        });
    }

    announce() {
        this.announcement ??= setTimeout(() => {
            this.announcement = null;
            this.onChange();
        }, this.announceAfterMs);
        this.announcement.unref?.();
    }

    async lookUp(sources) {
        for (const file of sources) {
            try {
                const url = await this.load(file);
                if (url) return url;
            } catch (error) {
                console.error(`Could not read the icon of ${file}:`, error);
            }
        }
        return null;
    }
}

module.exports = { WindowsIcons, iconSources };
