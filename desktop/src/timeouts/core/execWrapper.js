const fs = require('node:fs');
const path = require('node:path');

const WRAPPER_SHELLS = new Set(['sh', 'bash', 'dash']);
const MAX_WRAPPER_BYTES = 4096;
const MAX_DEPTH = 4;
// Ways a wrapper names its own folder, real or as invoked.
const REAL_DIR = [
    '$(dirname "$(readlink -f "$0")")',
    '$(dirname "$(readlink -f -- "$0")")',
    '$(dirname "$(realpath "$0")")',
];
const INVOKED_DIR = ['$(dirname "$0")', '$(dirname -- "$0")', '${0%/*}'];
// A word with nothing the shell would expand: plain, or in double quotes.
const WORD = /"[^"$`\\]+"|[^\s"'$`\\]+/;
const EXEC_LINE = new RegExp(`^exec((?:\\s+(?:${WORD.source}))+)\\s+"\\$@"$`);
const WORDS = new RegExp(WORD.source, 'g');
// Shell options change nothing about which program runs.
const SET_LINE = /^set(?:\s+-[a-zA-Z]+|\s+-o\s+\w+)*$/;

function readHead(file) {
    try {
        const fd = fs.openSync(file, 'r');
        try {
            const buffer = Buffer.alloc(MAX_WRAPPER_BYTES + 1);
            const length = fs.readSync(fd, buffer, 0, buffer.length, 0);
            return length > MAX_WRAPPER_BYTES ? null : buffer.subarray(0, length).toString('utf8');
        } finally {
            fs.closeSync(fd);
        }
    } catch {
        return null;
    }
}

function isExecutableFile(file) {
    try {
        fs.accessSync(file, fs.constants.X_OK);
        return fs.statSync(file).isFile();
    } catch {
        return false;
    }
}

function unquote(word) {
    return word.startsWith('"') ? word.slice(1, -1) : word;
}

/**
 * The command a one-line shell wrapper hands over to, `[program, ...fixedArguments]`, or null
 * when `invoked` is not such a wrapper. Only `#!/bin/sh` scripts whose body is `exec <program>
 * [arguments] "$@"`, optionally after `set` lines, count, because `exec` replaces the shell: the
 * app's processes then run `<program>`, never the script.
 */
function wrappedCommand(invoked) {
    const real = fs.realpathSync(invoked);
    const text = readHead(real);
    if (!text?.startsWith('#!')) return null;
    const [shebang, ...rest] = text.split('\n');
    const interpreter = shebang.slice(2).trim().split(/\s+/);
    const shell = path.basename(interpreter[0] === '/usr/bin/env' ? interpreter[1] ?? '' : interpreter[0]);
    if (!WRAPPER_SHELLS.has(shell)) return null;
    const body = rest.map(line => line.trim()).filter(line => line && !line.startsWith('#') && !SET_LINE.test(line));
    if (body.length !== 1) return null;
    let line = body[0];
    for (const idiom of REAL_DIR) line = line.split(idiom).join(path.dirname(real));
    for (const idiom of INVOKED_DIR) line = line.split(idiom).join(path.dirname(invoked));
    const match = EXEC_LINE.exec(line);
    if (!match) return null;
    const [program, ...args] = match[1].match(WORDS).map(unquote);
    return path.isAbsolute(program) && isExecutableFile(program) ? [program, ...args] : null;
}

/**
 * Follows wrappers like `exec "$(dirname "$(readlink -f "$0")")/ChatGPT" "$@"` (the ChatGPT
 * desktop app's `codex-launcher`) or `exec /usr/lib/nuclear/electron /usr/lib/nuclear/main.mjs
 * "$@"` to the command that actually runs, `[program, ...fixedArguments]`. Anything else comes
 * back as `[executable]`.
 */
function followExecWrappers(executable) {
    let command = [executable];
    for (let depth = 0; depth < MAX_DEPTH; depth += 1) {
        let next;
        try {
            next = wrappedCommand(command[0]);
        } catch {
            return command;
        }
        if (!next) return command;
        command = [...next, ...command.slice(1)];
    }
    return command;
}

module.exports = { followExecWrappers };
