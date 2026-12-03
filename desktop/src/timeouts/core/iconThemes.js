const fs = require('node:fs');
const path = require('node:path');

const EXTENSIONS = ['.svg', '.png'];
const FALLBACK_THEMES = ['breeze', 'Adwaita', 'Yaru', 'gnome'];
const TARGET_SIZE = 48;

/** The theme chosen in KDE Plasma; other desktops use the fallback themes. */
function chosenTheme(env) {
    const configHome = env.XDG_CONFIG_HOME || path.join(env.HOME, '.config');
    const text = readIfPresent(path.join(configHome, 'kdeglobals'));
    return text.match(/^\[Icons\]\n(?:(?!\[).*\n)*?Theme=(.+)$/m)?.[1].trim() ?? null;
}

function readIfPresent(file) {
    try {
        return fs.readFileSync(file, 'utf8');
    } catch (error) {
        if (error.code !== 'ENOENT') console.error(`Could not read ${file}:`, error);
        return '';
    }
}

/** A theme's folders, those closest to the size shown first, and the themes it inherits from. */
function parseTheme(text) {
    const value = key => text.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1] ?? '';
    const list = key => value(key).split(',').map(item => item.trim()).filter(Boolean);
    const size = directory => Number(directory.match(/\d+/)?.[0] ?? TARGET_SIZE);
    const directories = list('Directories')
        .filter(directory => !directory.includes('symbolic') && !directory.includes('@'))
        .sort((a, b) => Math.abs(size(a) - TARGET_SIZE) - Math.abs(size(b) - TARGET_SIZE));
    return { directories, inherits: list('Inherits') };
}

/** The file of a themed icon in the chosen theme, the themes it inherits from, or a common one. */
function themedIconFile(icon, dataRoots, env) {
    // An icon name is a plain file name; anything else could point outside the theme folders.
    if (icon.includes('/')) return null;
    const roots = [path.join(env.HOME, '.icons'), ...dataRoots.map(root => path.join(root, 'icons'))];
    const queue = [chosenTheme(env), ...FALLBACK_THEMES].filter(Boolean);
    const seen = new Set(['hicolor']);
    while (queue.length) {
        const theme = queue.shift();
        if (seen.has(theme)) continue;
        seen.add(theme);
        const folders = roots.map(root => path.join(root, theme));
        const text = folders.map(folder => readIfPresent(path.join(folder, 'index.theme'))).find(Boolean);
        if (!text) continue;
        const { directories, inherits } = parseTheme(text);
        for (const directory of directories) {
            for (const folder of folders) {
                for (const extension of EXTENSIONS) {
                    const candidate = path.join(folder, directory, `${icon}${extension}`);
                    if (fs.existsSync(candidate)) return candidate;
                }
            }
        }
        queue.unshift(...inherits);
    }
    return null;
}

module.exports = { themedIconFile };
