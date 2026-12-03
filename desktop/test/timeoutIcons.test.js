const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { iconDataUrl } = require('../src/timeouts/core/icons');
const { SiteIcons, iconCandidates } = require('../src/timeouts/siteIcons');

function tempHome() {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'claritard-icons-'));
    return { home, env: { HOME: home, XDG_DATA_DIRS: path.join(home, 'system') } };
}

function write(file, content) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
}

async function withSite(respond, run) {
    const server = http.createServer(respond);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
        await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
        server.closeAllConnections();
        server.close();
    }
}

test('a generic icon name is found in a theme the chosen KDE theme inherits from', () => {
    const { home, env } = tempHome();
    const icons = path.join(home, '.local', 'share', 'icons');
    write(path.join(home, '.config', 'kdeglobals'), '[General]\nName=x\n\n[Icons]\nTheme=Mine\n');
    write(path.join(icons, 'Mine', 'index.theme'), '[Icon Theme]\nInherits=Parent\nDirectories=apps/48\n');
    write(path.join(icons, 'Parent', 'index.theme'), '[Icon Theme]\nDirectories=apps/16,apps/48\n');
    write(path.join(icons, 'Parent', 'apps', '16', 'utilities-terminal.svg'), 'small');
    write(path.join(icons, 'Parent', 'apps', '48', 'utilities-terminal.svg'), 'right size');

    assert.equal(iconDataUrl('utilities-terminal', { env }), `data:image/svg+xml;base64,${Buffer.from('right size').toString('base64')}`);
    assert.equal(iconDataUrl('not-installed', { env }), null);
});

test('a large PNG is shrunk instead of left out', () => {
    const { home, env } = tempHome();
    const file = path.join(home, 'big.png');
    write(file, Buffer.alloc(300_000));
    assert.equal(iconDataUrl(file, { env, shrink: () => 'data:small' }), 'data:small');
});

test('the sharpest small icon a page declares comes first, and /favicon.ico last', () => {
    const html = `<link rel="shortcut icon" href="/16.png" sizes="16x16"><link rel=icon href=/64.png sizes=64x64>
        <link rel="apple-touch-icon" href="https://cdn.test/touch.png?a=1&amp;b=2"><link rel="stylesheet" href="/x.css">`;
    assert.deepEqual(iconCandidates(html, 'https://site.test/home'), [
        'https://site.test/64.png', 'https://cdn.test/touch.png?a=1&b=2', 'https://site.test/16.png', 'https://site.test/favicon.ico',
    ]);
});

test('a site icon is fetched once, kept across restarts and forgotten with its timer', async () => {
    const { home } = tempHome();
    const file = path.join(home, 'site-icons.json');
    let requests = 0;
    await withSite((request, response) => {
        requests++;
        if (request.url !== '/icon.png') return response.end('<link rel="icon" href="/icon.png">');
        response.setHeader('content-type', 'image/png');
        return response.end('png');
    }, async origin => {
        const url = `${origin}/path`;
        const expected = `data:image/png;base64,${Buffer.from('png').toString('base64')}`;
        await new Promise(resolve => {
            const icons = new SiteIcons({ file, mayFetch: () => true, onChange: resolve });
            assert.equal(icons.get(url), null);
            icons.get(url);
        });
        assert.equal(requests, 2);

        const restarted = new SiteIcons({ file, mayFetch: () => true, onChange: () => {} });
        assert.equal(restarted.get(url), expected);
        restarted.keepOnly([]);
        assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), {});
        assert.equal(requests, 2);
    });
});

test('local mode never contacts a site', async () => {
    const { home } = tempHome();
    let requests = 0;
    await withSite((_request, response) => { requests++; response.end(); }, async origin => {
        const icons = new SiteIcons({ file: path.join(home, 'icons.json'), mayFetch: () => false, onChange: () => {} });
        assert.equal(icons.get(origin), null);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.equal(requests, 0);
    });
});
