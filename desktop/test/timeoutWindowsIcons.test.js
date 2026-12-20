const test = require('node:test');
const assert = require('node:assert/strict');
const { WindowsIcons, iconSources } = require('../src/timeouts/core/windowsIcons');

const settle = () => new Promise(resolve => setImmediate(resolve));

test('icon sources start with the executable and add the shortcut icon file when it is a usable kind', () => {
    assert.deepEqual(
        iconSources({ executable: 'C:\\Apps\\Game\\game.exe', shortcutIcon: 'C:\\Apps\\Game\\game.ico' }),
        ['C:\\Apps\\Game\\game.exe', 'C:\\Apps\\Game\\game.ico'],
    );
});

test('icon sources skip an icon that repeats the executable, is relative or is not an icon file', () => {
    assert.deepEqual(iconSources({ executable: 'C:\\a.exe', shortcutIcon: 'C:\\a.exe' }), ['C:\\a.exe']);
    assert.deepEqual(iconSources({ executable: 'C:\\a.exe', shortcutIcon: 'a.ico' }), ['C:\\a.exe']);
    assert.deepEqual(iconSources({ executable: 'C:\\a.exe', shortcutIcon: 'C:\\readme.txt' }), ['C:\\a.exe']);
    assert.deepEqual(iconSources({}), []);
});

test('an icon is not known on first ask, then is answered from the cache and announced once loaded', async () => {
    const loaded = [];
    let changes = 0;
    const icons = new WindowsIcons({
        load: async file => { loaded.push(file); return 'data:image/png;base64,AAA'; },
        onChange: () => { changes += 1; },
        announceAfterMs: 20,
    });

    assert.equal(icons.get(['C:\\a.exe']), null);
    await settle();
    assert.equal(changes, 0, 'announced a moment later');
    icons.get(['C:\\b.exe']);
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal(changes, 1, 'icons arriving together are announced once');
    assert.equal(icons.get(['C:\\a.exe']), 'data:image/png;base64,AAA');
    assert.equal(icons.get(['C:\\a.exe']), 'data:image/png;base64,AAA');
    assert.deepEqual(loaded, ['C:\\a.exe', 'C:\\b.exe']);
});

test('while a lookup is under way it is not started again', async () => {
    let calls = 0;
    const icons = new WindowsIcons({ load: async () => { calls += 1; return null; } });

    icons.get(['C:\\a.exe']);
    icons.get(['C:\\a.exe']);
    await settle();

    assert.equal(calls, 1);
});

test('the next source is tried when the first has no icon or fails', async () => {
    const icons = new WindowsIcons({
        load: async file => {
            if (file.endsWith('.exe')) throw new Error('no icon resource');
            return 'data:image/png;base64,BBB';
        },
    });
    const originalError = console.error;
    console.error = () => {};
    try {
        icons.get(['C:\\a.exe', 'C:\\a.ico']);
        await settle();
    } finally {
        console.error = originalError;
    }

    assert.equal(icons.get(['C:\\a.exe', 'C:\\a.ico']), 'data:image/png;base64,BBB');
});

test('an app with no icon is looked up again only after the retry delay', async () => {
    let calls = 0;
    let time = 0;
    const icons = new WindowsIcons({ load: async () => { calls += 1; return null; }, retryAfterMs: 1000, now: () => time });

    icons.get(['C:\\a.exe']);
    await settle();
    time = 999;
    icons.get(['C:\\a.exe']);
    await settle();
    assert.equal(calls, 1);
    time = 1000;
    icons.get(['C:\\a.exe']);
    await settle();
    assert.equal(calls, 2);
});

test('nothing is looked up for an app with no source', () => {
    let calls = 0;
    const icons = new WindowsIcons({ load: async () => { calls += 1; return null; } });

    assert.equal(icons.get([]), null);
    assert.equal(calls, 0);
});
