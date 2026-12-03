const fs = require('node:fs');
const path = require('node:path');

const MAX_ICON_BYTES = 200_000;
const MAX_PAGE_BYTES = 2_000_000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_CANDIDATES = 4;
const REFRESH_MS = 30 * 24 * 60 * 60_000;
const RETRY_MS = 60 * 60_000;

/** Icon addresses a page declares, best first, ending with the conventional /favicon.ico. */
function iconCandidates(html, pageUrl) {
    const links = [...html.matchAll(/<link\b[^>]*>/gi)].flatMap(([tag]) => {
        const attribute = name => {
            const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
            return (match?.[1] ?? match?.[2] ?? match?.[3] ?? '').replaceAll('&amp;', '&');
        };
        const rel = attribute('rel').toLowerCase().split(/\s+/);
        if (!rel.includes('icon') && !rel.includes('apple-touch-icon')) return [];
        const href = attribute('href');
        if (!href || !URL.canParse(href, pageUrl)) return [];
        const size = Number.parseInt(attribute('sizes'), 10) || (rel.includes('icon') ? 16 : 180);
        // Shown at 30 px, so 48 and up stays sharp; the smallest of those is enough.
        return [{ url: new URL(href, pageUrl).href, score: size >= 48 ? size : 10_000 - size }];
    });
    links.sort((a, b) => a.score - b.score);
    const urls = links.map(link => link.url).filter(url => /^https?:/.test(url)).slice(0, MAX_CANDIDATES - 1);
    return [...new Set([...urls, new URL('/favicon.ico', pageUrl).href])];
}

async function readLimited(response, maxBytes) {
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
        size += chunk.length;
        if (size > maxBytes) throw new Error(`${response.url} is larger than ${maxBytes} bytes`);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function request(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    return response;
}

/** The site's icon as a data URL. Rejects when no candidate is a usable image. */
async function downloadSiteIcon(origin) {
    let candidates = [new URL('/favicon.ico', origin).href];
    try {
        const page = await request(origin);
        candidates = iconCandidates((await readLimited(page, MAX_PAGE_BYTES)).toString('utf8'), page.url);
    } catch (error) {
        console.warn(`Could not read ${origin} for its icon, trying /favicon.ico:`, error);
    }
    let failure;
    for (const url of candidates) {
        try {
            const response = await request(url);
            const type = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
            if (!/^image\/[\w.+-]+$/.test(type)) throw new Error(`${url} is not an image (${type})`);
            const bytes = await readLimited(response, MAX_ICON_BYTES);
            if (!bytes.length) throw new Error(`${url} is empty`);
            return `data:${type};base64,${bytes.toString('base64')}`;
        } catch (error) {
            failure = error;
        }
    }
    throw failure;
}

/**
 * Icons of the sites with a timer, fetched from the sites themselves (no third-party icon service,
 * no cookies) and kept on this computer. Nothing is fetched unless `mayFetch()`: local mode
 * promises no internet requests, so there only icons already kept are shown.
 */
class SiteIcons {
    constructor({ file, mayFetch, onChange }) {
        this.file = file;
        this.mayFetch = mayFetch;
        this.onChange = onChange;
        this.attempts = new Map();
        this.icons = this.read();
    }

    read() {
        try {
            return JSON.parse(fs.readFileSync(this.file, 'utf8'));
        } catch (error) {
            if (error.code !== 'ENOENT') console.error('Could not read the saved site icons:', error);
            return {};
        }
    }

    save() {
        try {
            fs.mkdirSync(path.dirname(this.file), { recursive: true });
            fs.writeFileSync(this.file, JSON.stringify(this.icons), { mode: 0o600 });
        } catch (error) {
            console.error('Could not save the site icons:', error);
        }
    }

    /** The icon known now, or null; a missing or old one is fetched in the background. */
    get(siteUrl) {
        const { origin } = new URL(siteUrl);
        const known = this.icons[origin];
        const old = !known || Date.now() - known.fetchedAt > REFRESH_MS;
        const waiting = Date.now() - (this.attempts.get(origin) ?? 0) < RETRY_MS;
        if (old && !waiting && this.mayFetch()) void this.fetch(origin);
        return known?.icon ?? null;
    }

    async fetch(origin) {
        this.attempts.set(origin, Date.now());
        try {
            this.icons[origin] = { icon: await downloadSiteIcon(origin), fetchedAt: Date.now() };
            this.save();
            this.onChange();
        } catch (error) {
            console.warn(`Could not get an icon for ${origin}:`, error);
        }
    }

    /** Forgets sites that no longer have a timer. */
    keepOnly(siteUrls) {
        const origins = new Set(siteUrls.map(url => new URL(url).origin));
        const stale = Object.keys(this.icons).filter(origin => !origins.has(origin));
        if (!stale.length) return;
        for (const origin of stale) {
            delete this.icons[origin];
            this.attempts.delete(origin);
        }
        this.save();
    }
}

module.exports = { SiteIcons, iconCandidates };
