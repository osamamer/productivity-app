const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

/**
 * A timed app session persists its remaining budget so Claritard can resume it after a restart.
 */
function targetIdentity(target) {
    const sorted = Object.fromEntries(Object.entries(target).sort(([a], [b]) => a.localeCompare(b)));
    return crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex').slice(0, 16);
}

function sessionFile(paths, id) {
    return path.join(paths.appSessionsDir, `${id}.json`);
}

function saveAppSession(paths, session) {
    fs.mkdirSync(paths.appSessionsDir, { recursive: true });
    const file = sessionFile(paths, session.id);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(session));
    fs.renameSync(`${file}.tmp`, file);
}

function readAppSession(paths, id) {
    try {
        return JSON.parse(fs.readFileSync(sessionFile(paths, id), 'utf8'));
    } catch {
        return null;
    }
}

function listAppSessions(paths) {
    let names;
    try {
        names = fs.readdirSync(paths.appSessionsDir);
    } catch {
        return [];
    }
    return names
        .filter(name => name.endsWith('.json'))
        .map(name => readAppSession(paths, name.slice(0, -'.json'.length)))
        .filter(Boolean);
}

function removeAppSession(paths, id) {
    fs.rmSync(sessionFile(paths, id), { force: true });
}

function appSessionRemaining(session, now = Date.now()) {
    return session.remainingMs ?? Math.max(0, session.deadline - now);
}

/** A launch wait is skipped only during the window opened by its first successful launch. */
function activeAccessSlot(session, now = Date.now()) {
    const started = Number(session.id?.match(/-(\d{13})$/)?.[1]);
    const until = Number.isFinite(session.accessUntil) ? session.accessUntil
        : Number.isFinite(started) && started > 0 ? started + session.totalSeconds * 1000 : 0;
    return until > now && appSessionRemaining(session, now) > 0;
}

/** A saved budget can be resumed even after the app has been closed for a while. */
function liveAppSession(paths, identity, now = Date.now()) {
    return listAppSessions(paths).find(session =>
        (session.identity ?? targetIdentity(session.target)) === identity && appSessionRemaining(session, now) > 0) ?? null;
}

module.exports = {
    targetIdentity, saveAppSession, readAppSession, listAppSessions, removeAppSession, appSessionRemaining, activeAccessSlot, liveAppSession,
};
