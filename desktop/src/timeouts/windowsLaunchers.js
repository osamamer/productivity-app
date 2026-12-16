const { app, shell } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadConfig, saveConfig } = require('./core/config');
const { processesFor } = require('../platform/windows');

function shortcutFiles(directory) {
    try {
        return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
            const file = path.join(directory, entry.name);
            if (entry.isDirectory()) return shortcutFiles(file);
            return entry.isFile() && path.extname(file).toLowerCase() === '.lnk' ? [file] : [];
        });
    } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'EACCES') throw error;
        return [];
    }
}

function executablePath(target) {
    if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== '.exe') return null;
    try {
        return fs.realpathSync(target).toLowerCase();
    } catch {
        return null;
    }
}

class WindowsLaunchers {
    constructor({ paths, selfCommand }) {
        this.paths = paths;
        this.selfCommand = selfCommand;
    }

    load() {
        return loadConfig(this.paths.configFile);
    }

    save(config) {
        saveConfig(this.paths.configFile, config);
    }

    groupedApps(config) {
        const allUsers = process.env.ProgramData && path.join(process.env.ProgramData, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
        const roots = [this.paths.applicationsDir, app.getPath('desktop'), allUsers].filter(Boolean);
        const found = new Map();
        for (const root of roots) {
            for (const file of shortcutFiles(root)) {
                if (file.startsWith(this.paths.managedShortcutsDir + path.sep)) continue;
                const launcher = this.readShortcut(file);
                if (launcher && !found.has(launcher.id)) found.set(launcher.id, launcher);
            }
        }
        for (const [id, entry] of Object.entries(config.apps)) {
            if (!found.has(id) && executablePath(entry.executable ?? '')) found.set(id, { ...entry, id, file: entry.source });
        }
        return [...found.values()]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(representative => ({ representative, members: [representative] }));
    }

    readShortcut(file) {
        try {
            const details = shell.readShortcutLink(file);
            const executable = executablePath(details.target);
            const systemRoot = (process.env.SystemRoot || 'C:\\Windows').toLowerCase() + path.sep;
            if (!executable || executable === executablePath(this.selfCommand[0]) || executable.startsWith(systemRoot)) return null;
            const id = crypto.createHash('sha256').update(executable).digest('hex').slice(0, 20);
            return { id, file, name: path.basename(file, path.extname(file)), executable, shortcutIcon: details.icon || null };
        } catch {
            return null;
        }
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
