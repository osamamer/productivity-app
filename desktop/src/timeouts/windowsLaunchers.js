const { app, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadConfig, saveConfig } = require('./core/config');
const { ShortcutScan } = require('./core/shortcutScan');
const { processesFor } = require('../platform/windows');

const RECHECK_AFTER_MS = 5 * 60_000;

function executablePath(target) {
    if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== '.exe') return null;
    try {
        return fs.realpathSync(target).toLowerCase();
    } catch {
        return null;
    }
}

async function executablePathSoon(target) {
    if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== '.exe') return null;
    try {
        return (await fs.promises.realpath(target)).toLowerCase();
    } catch {
        return null;
    }
}

class WindowsLaunchers {
    constructor({ paths, selfCommand, onChange }) {
        this.paths = paths;
        this.selfCommand = selfCommand;
        this.onChange = onChange;
        this.uninstalled = new Set();
        this.checkedAt = new Map();
        this.scan = new ShortcutScan({
            roots: () => [
                paths.applicationsDir,
                app.getPath('desktop'),
                process.env.ProgramData && path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
            ].filter(Boolean),
            ignore: file => file.startsWith(paths.managedShortcutsDir + path.sep),
            read: file => this.readShortcutSoon(file),
            onChange,
        });
    }

    load() {
        return loadConfig(this.paths.configFile);
    }

    save(config) {
        saveConfig(this.paths.configFile, config);
    }

    /** Answers from the last scan; an app with rules is listed even before the first one finishes. */
    groupedApps(config) {
        const found = new Map(this.scan.list().map(launcher => [launcher.id, launcher]));
        for (const [id, entry] of Object.entries(config.apps)) {
            if (!found.has(id) && entry.executable && this.seemsInstalled(entry.executable)) found.set(id, { ...entry, id, file: entry.source });
        }
        return [...found.values()]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(representative => ({ representative, members: [representative] }));
    }

    /** Answers from the last check and looks again in the background, as the disk may be slow to answer. */
    seemsInstalled(executable) {
        if (Date.now() - (this.checkedAt.get(executable) ?? 0) >= RECHECK_AFTER_MS) {
            this.checkedAt.set(executable, Date.now());
            void executablePathSoon(executable).then(found => {
                if (Boolean(found) !== this.uninstalled.has(executable)) return;
                if (found) this.uninstalled.delete(executable);
                else this.uninstalled.add(executable);
                this.onChange?.();
            });
        }
        return !this.uninstalled.has(executable);
    }

    readShortcut(file) {
        try {
            const details = shell.readShortcutLink(file);
            return this.launcherOf(file, details, executablePath(details.target));
        } catch {
            return null;
        }
    }

    /** Resolves the target off the main thread; only the short read of the shortcut itself blocks. */
    async readShortcutSoon(file) {
        try {
            const details = shell.readShortcutLink(file);
            return this.launcherOf(file, details, await executablePathSoon(details.target));
        } catch {
            return null;
        }
    }

    launcherOf(file, details, executable) {
        this.selfExecutable ??= executablePath(this.selfCommand[0]);
        const systemRoot = (process.env.SystemRoot || 'C:\\Windows').toLowerCase() + path.sep;
        if (!executable || executable === this.selfExecutable || executable.startsWith(systemRoot)) return null;
        const id = crypto.createHash('sha256').update(executable).digest('hex').slice(0, 20);
        return { id, file, name: path.basename(file, path.extname(file)), executable, shortcutIcon: details.icon || null };
    }

    lockReason(appId, file) {
        const app = this.load().apps[appId] ?? this.readShortcut(file);
        if (!app) return 'This shortcut no longer opens a supported Windows app.';
        return processesFor(app).length ? 'Close this app completely before changing its settings.' : null;
    }

    shortcutPath(id, name) {
        if (!/^[0-9a-f]{20}$/.test(id)) throw new Error('Invalid Windows app ID.');
        const safeName = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').trim().slice(0, 85);
        return path.join(this.paths.managedShortcutsDir, `${safeName || 'App'} (Claritard ${id.slice(0, 6)}).lnk`);
    }

    configureGroup([{ id, file }], settings) {
        const reason = this.lockReason(id, file);
        if (reason) throw new Error(reason);
        const config = this.load();
        const previous = config.apps[id];
        if (!settings) {
            if (!previous) return;
            fs.rmSync(this.shortcutPath(id, previous.name), { force: true });
            delete config.apps[id];
            this.save(config);
            return;
        }
        const installed = this.readShortcut(file);
        const source = installed ?? previous;
        const backup = path.join(this.paths.originalsDir, `${id}.lnk`);
        fs.mkdirSync(this.paths.originalsDir, { recursive: true });
        if (installed) fs.copyFileSync(file, backup);
        const entry = { executable: source.executable, name: previous?.name ?? source.name, source: file, backup, ...settings };
        config.apps[id] = entry;
        this.save(config);
        this.writeShortcut(id, entry);
    }

    writeShortcut(id, entry) {
        const filename = this.shortcutPath(id, entry.name);
        fs.mkdirSync(this.paths.managedShortcutsDir, { recursive: true });
        const [target, ...prefix] = this.selfCommand;
        const args = [...prefix.map(value => `"${value}"`), `--timeout-launch=${id}`].join(' ');
        if (!shell.writeShortcutLink(filename, 'create', { target, args, description: entry.name })) {
            throw new Error(`Could not create the Claritard shortcut for ${entry.name}.`);
        }
    }

    repair() {
        for (const [id, entry] of Object.entries(this.load().apps)) {
            if (fs.existsSync(entry.backup) && executablePath(entry.executable ?? '')
                && !fs.existsSync(this.shortcutPath(id, entry.name))) this.writeShortcut(id, entry);
        }
    }
}

module.exports = { WindowsLaunchers };
