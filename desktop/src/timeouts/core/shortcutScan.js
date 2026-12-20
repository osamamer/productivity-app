const fs = require('node:fs/promises');
const path = require('node:path');

const RESCAN_AFTER_MS = 5 * 60_000;

const breathe = () => new Promise(resolve => setImmediate(resolve));

async function shortcutFiles(directory) {
    let entries;
    try {
        entries = await fs.readdir(directory, { withFileTypes: true });
    } catch (error) {
        if (!['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) console.error(`Could not read shortcuts in ${directory}:`, error);
        return [];
    }
    const files = [];
    for (const entry of entries) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) files.push(...await shortcutFiles(file));
        else if (entry.isFile() && path.extname(file).toLowerCase() === '.lnk') files.push(file);
    }
    return files;
}

/**
 * The apps Start Menu and desktop shortcuts open, found without holding up the main process:
 * reading hundreds of shortcuts at once froze every window, worst when the disk had just woken or
 * a target sits on an unreachable network drive. `list` answers at once with what is known and
 * starts a scan when that is missing or older than `rescanAfterMs`; `onChange` fires once per
 * scan that found something different, so whoever asked can ask again.
 *
 * `read(file)` resolves the app a shortcut opens, or null. Limitation: an app installed while
 * Claritard runs appears at the first `list` after the next scan.
 */
class ShortcutScan {
    constructor({ roots, ignore = () => false, read, onChange = () => {}, rescanAfterMs = RESCAN_AFTER_MS, now = Date.now }) {
        Object.assign(this, { roots, ignore, read, onChange, rescanAfterMs, now });
        this.apps = [];
        this.scannedAt = null;
        this.running = null;
    }

    list() {
        if (!this.running && (this.scannedAt === null || this.now() - this.scannedAt >= this.rescanAfterMs)) {
            this.running = this.scan()
                .catch(error => console.error('Could not look for installed apps:', error))
                .finally(() => {
                    this.scannedAt = this.now();
                    this.running = null;
                });
        }
        return this.apps;
    }

    async scan() {
        const found = new Map();
        for (const root of this.roots()) {
            for (const file of await shortcutFiles(root)) {
                if (this.ignore(file)) continue;
                const launcher = await this.read(file);
                if (launcher && !found.has(launcher.id)) found.set(launcher.id, launcher);
                await breathe();
            }
        }
        const apps = [...found.values()];
        if (JSON.stringify(apps) === JSON.stringify(this.apps)) return;
        this.apps = apps;
        this.onChange();
    }
}

module.exports = { ShortcutScan };
