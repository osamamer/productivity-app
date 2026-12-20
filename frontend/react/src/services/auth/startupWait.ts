/**
 * How long a start waits for the identity server before the saved session and cached data are
 * shown. keycloak-js has no timeout of its own: on a connection that died while the computer
 * slept, its request hangs for minutes and the app would stay on a blank window.
 */
export const STARTUP_AUTH_WAIT_MS = 4_000;

/** Resolves to whether `task` finished in time. A failure in time is thrown; a later one is the caller's to handle. */
export function finishesWithin(task: Promise<unknown>, milliseconds: number): Promise<boolean> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(false), milliseconds);
        task.then(() => { clearTimeout(timer); resolve(true); }, error => { clearTimeout(timer); reject(error); });
    });
}
