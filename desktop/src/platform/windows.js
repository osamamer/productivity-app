const { spawn, execFile } = require('node:child_process');
const { EventEmitter } = require('node:events');
const path = require('node:path');
const { createInterface } = require('node:readline');

const changes = new EventEmitter();
let sample = null;
let observer = null;
let ready = null;

function command(action) {
    const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const script = process.resourcesPath && __dirname.includes('app.asar')
        ? path.join(process.resourcesPath, 'windows.ps1')
        : path.join(__dirname, 'windows.ps1');
    return [shell, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Action', action]];
}

function observe() {
    if (ready) return ready;
    const [shell, args] = command('Watch');
    const child = spawn(shell, [...args, '-ParentPid', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    observer = child;
    child.stderr.setEncoding('utf8').on('data', error => console.error(error.trim()));
    ready = new Promise((resolve, reject) => {
        const startup = setTimeout(() => child.kill(), 15_000);
        const unavailable = error => {
            clearTimeout(startup);
            if (observer === child) {
                observer = null;
                ready = null;
                sample = null;
                changes.emit('sample', null);
            }
            reject(error);
        };
        child.once('error', unavailable);
        child.once('exit', code => unavailable(new Error(`Windows monitoring stopped (exit ${code}).`)));
        createInterface({ input: child.stdout }).on('line', line => {
            if (observer !== child) return;
            try {
                sample = JSON.parse(line);
                clearTimeout(startup);
                changes.emit('sample', sample);
                resolve();
            } catch (error) {
                console.error('Could not read the Windows desktop sample:', error);
            }
        });
    });
    return ready;
}

function subscribe(listener) {
    changes.on('sample', listener);
    if (sample) listener(sample);
    return () => changes.off('sample', listener);
}

function currentSample() {
    return sample;
}

function stop() {
    observer?.kill();
}

function processesFor(target) {
    const wanted = target.executable?.toLowerCase();
    if (!wanted) return [];
    return (sample?.processes ?? []).filter(proc => proc.pid !== process.pid
        && proc.executable.toLowerCase() === wanted);
}

function act(action, processes) {
    if (!processes.length) return Promise.resolve(false);
    const [shell, args] = command(action);
    return new Promise((resolve, reject) => {
        const child = execFile(shell, args, { windowsHide: true, timeout: 12_000 }, (error, output) => {
            if (error) reject(error);
            else resolve(Number(output.trim()) > 0);
        });
        child.stdin.on('error', () => {});
        child.stdin.end(JSON.stringify(processes));
    });
}

module.exports = { observe, subscribe, currentSample, processesFor, act, stop };
