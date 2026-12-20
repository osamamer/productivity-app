const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ShortcutScan } = require('../src/timeouts/core/shortcutScan');

function startMenu(names) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'claritard-shortcuts-'));
    fs.mkdirSync(path.join(root, 'Tools'));
    names.forEach(name => fs.writeFileSync(path.join(root, name), ''));
    return root;
}

function scanOf(root, options = {}) {
    const reads = [];
    const state = { changes: 0, time: 0 };
    const scan = new ShortcutScan({
        roots: () => [root, path.join(root, 'missing')],
        read: async file => {
            reads.push(path.basename(file));
            return { id: path.basename(file, '.lnk'), file };
        },
        onChange: () => { state.changes += 1; },
        now: () => state.time,
        ...options,
    });
    return { scan, reads, state };
}

test('asking for the apps never waits for the disk, and reports once when the scan is done', async () => {
    const { scan, reads, state } = scanOf(startMenu(['Music.lnk', 'readme.txt', path.join('Tools', 'Editor.lnk')]));

    assert.deepEqual(scan.list(), [], 'nothing is known yet');
    scan.list();
    assert.deepEqual(reads, [], 'no shortcut is read while the caller waits');
    await scan.running;

    assert.deepEqual(scan.list().map(app => app.id).sort(), ['Editor', 'Music']);
    assert.equal(reads.length, 2, 'the second call joined the first scan');
    assert.equal(state.changes, 1);
});

test('the list is kept until it is old, and an unchanged one is not announced again', async () => {
    const root = startMenu(['Music.lnk']);
    const { scan, reads, state } = scanOf(root, { rescanAfterMs: 1000 });
    scan.list();
    await scan.running;

    state.time = 999;
    scan.list();
    assert.equal(scan.running, null);

    state.time = 1000;
    scan.list();
    await scan.running;
    assert.equal(reads.length, 2);
    assert.equal(state.changes, 1);

    fs.writeFileSync(path.join(root, 'Game.lnk'), '');
    state.time = 2000;
    assert.equal(scan.list().length, 1, 'the old list answers meanwhile');
    await scan.running;
    assert.equal(scan.list().length, 2);
    assert.equal(state.changes, 2);
});

test('the event loop runs between shortcuts', async () => {
    const { scan } = scanOf(startMenu(['A.lnk', 'B.lnk', 'C.lnk']));
    let turns = 0;
    const timer = setInterval(() => { turns += 1; }, 0);
    const original = scan.read;
    scan.read = async file => {
        const until = Date.now() + 5;
        while (Date.now() < until);
        return original(file);
    };
    scan.list();
    await scan.running;
    clearInterval(timer);
    assert.ok(turns >= 2, 'other work got its turn');
});
