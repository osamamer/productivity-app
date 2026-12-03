const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createAuthSecret } = require('../src/localToken');
const { LocalBackend } = require('../src/localBackend');
const windows = require('../src/platform/windows');

async function smoke() {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'Claritard smoke '));
    const backend = new LocalBackend({
        resourcesDir: path.resolve(process.argv[2]),
        dataDir: path.join(directory, 'data'),
        logDir: path.join(directory, 'logs'),
        port: 47830,
    });
    try {
        await windows.observe();
        const sample = windows.currentSample();
        assert.ok(Array.isArray(sample.windows));
        assert.ok(Array.isArray(sample.processes));
        // Boot twice against the same database to catch a Windows shutdown leaving PostgreSQL locked.
        for (let boot = 0; boot < 2; boot++) {
            await backend.start(createAuthSecret());
            const response = await fetch(backend.origin);
            assert.ok(response.ok);
            assert.match(await response.text(), /<script[^>]+assets\//);
            await backend.stop();
        }
    } catch (error) {
        console.error(await fs.readFile(backend.logFile, 'utf8').catch(() => 'No backend log was written.'));
        throw error;
    } finally {
        windows.stop();
        await backend.stop();
        await fs.rm(directory, { recursive: true, force: true });
    }
}

smoke().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
