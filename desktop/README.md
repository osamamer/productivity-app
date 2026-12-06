# Claritard for Windows and Linux desktop

An Electron shell around the web app. On first launch the user picks where data lives:

- **On this computer (local mode)** — the app starts the bundled Spring Boot backend with the
  `desktop` profile. It runs a private PostgreSQL (embedded, loopback only, random port) under
  `~/.config/Claritard/local-data`, serves the bundled web app on `http://127.0.0.1:47830`, and
  needs no account. The window blocks every request that is not to that address, and remote
  push notifications are disabled, so nothing reaches the cloud.
- **In the cloud (cloud mode)** — the window runs the web app bundled with this desktop app
  (`resources/cloud-frontend`, served as `claritard://app` by `src/bundledWebApp.js`). Only API
  calls, sign-in and the live WebSocket go to https://claritard.com, so the app opens instantly
  and its interface matches this release rather than whatever the website currently serves. No
  local backend is started.

The window is frameless with the app's own header (`src/appWindow.js`, `src/ui/header.*`): the
header and the web app are separate views, the header follows the page's light or dark
background, and every command lives in its **⋮** menu (`src/appMenu.js`) instead of a menu bar.
Closing the window hides it to a tray icon (`src/tray.js`); the app, and in local mode its
backend, keep running so reminders still arrive. Quit from the tray menu, **⋮ → Quit** or
Ctrl+Q. Reminders appear as native desktop notifications (`src/desktopNotifications.js`)
because Electron cannot list service-worker notifications.
The storage choice can be changed from **⋮ → Change Storage Mode…** or **Settings → Account**.
Local and cloud data are separate; switching copies nothing.

## Install on Windows

Download the x64 installer from [GitHub Releases](https://github.com/osamamer/productivity-app/releases/latest).
The installer includes Java and PostgreSQL for local mode. Local data lives under
`%APPDATA%\Claritard\local-data`.

- **App pauses** use the shortcuts in the Start menu's **Claritard Boundaries** folder.
  The ordinary Windows shortcuts still open apps directly. Auto-close and daily limits
  also apply to detected windows launched directly, while Claritard is running.
- **Firefox site timers** use the bundled URL Gate add-on. Use **Boundaries → Connect**
  to register the host for your Windows account, and leave Claritard running in the tray.
  The Firefox signing requirements below also apply on Windows.
- **Screen time** counts the foreground app and pauses for inactivity, session lock and
  sleep. Window titles are optional. Windows fullscreen media follows the same idle
  cutoff as other apps.
- Windows app limits cover ordinary executable shortcuts and windows that the current
  Windows account can inspect and control. Store apps and elevated apps may be unavailable.

The release workflow builds the installer on Windows and publishes it alongside the Linux
assets. Set the Actions secrets `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` to sign Windows
installers. Without those secrets, the installer is unsigned and may trigger SmartScreen.

## How cloud mode reaches the server

The bundled page's origin is `claritard://app`, so its requests to claritard.com are cross-origin.
Production allows that origin in the backend's CORS and WebSocket checks
(`APP_CORS_ALLOWED_ORIGINS`, `APP_WEBSOCKET_ALLOWED_ORIGIN_PATTERNS` in
`deployment/docker-compose.production.yml`) and in the Keycloak client's web origins, which
`deployment/deploy-production.sh` adds on every deploy. Sign-in uses the app's own page and a
direct token request, so no Keycloak redirect URI is needed. The page cannot read the website's
storage, so the first launch after this change asks the user to sign in again.

Running from source without `npm run build:resources` has no bundle; cloud mode then loads the
website instead.

## How local auth works

There is no Keycloak in local mode. Each launch, the shell generates a random secret, passes it
to the backend (`DESKTOP_AUTH_SECRET`), and signs an HS256 token for the fixed subject
`local-user`. The backend validates it as a normal resource-server JWT, so controllers,
WebSockets and `CurrentUserService` are unchanged. The preload script gives the token only to
the app's own page. Secret stats unlock without a password in local mode, because there is no
account password; the operating-system account protects local data.

## Commands

```bash
npm install                 # once
npm run build:resources     # unpacked backend, local and cloud web builds, trimmed Java 21 runtime
npm start                   # run from source (uses ./resources)
npm test                    # shell unit tests
npm run dist                # build:resources + AppImage and .deb into ./dist
```

`build:resources` needs a full JDK 21 with `jmods` (default `/usr/lib/jvm/java-21-openjdk-amd64`,
override with `DESKTOP_JDK_HOME`). The cloud address is `CLOUD_ORIGIN` in `src/main.js`.

## Installing a commit locally

`scripts/install-local.sh [commit]` builds the .deb for a master commit (default `HEAD`) and
installs it on this computer, so a change is in the app minutes after it is committed instead of
after the GitHub release. It gives the package the version CI will give that commit
(`<major.minor>.<commit count>`), so when that release appears the updater sees nothing new.
That only holds for a commit that reaches GitHub unchanged, so run it alongside the push, never
on a commit that may still be amended or rebased.

- Builds run in a worktree under `~/.cache/claritard-local-build`, so uncommitted work in any
  checkout stays out, and `npm ci` runs only when a lockfile changed.
- Runs from several agents at once queue on a lock; each builds the newest master commit that
  contains its own, and one no newer than the installed version is skipped.
- A running Claritard is quit first (waiting for any update it starts installing on quit) and
  started again with the same arguments. The install asks for the password through polkit.
- The installed .deb is kept as the base for the next differential update.

GitHub Actions cancels a release still building when a newer commit is pushed, so only the
latest of several quick pushes is released.

## Updates download only what changed

Installed copies update from GitHub releases (`src/autoUpdate.js`), and both packages download
only the parts of the new version that differ from the installed one:

- A **blockmap** lists the checksum and size of every block of a package. Block edges are picked
  from the content (a rolling hash), not at fixed offsets, so inserting bytes changes only the
  blocks around the insert. The updater compares the new blockmap with the installed version's,
  copies matching blocks from the package it already has, and fetches the rest with HTTP range
  requests. The result must match the release's sha512, or it downloads in full.
- **AppImage**: electron-builder embeds the blockmap; the running AppImage is the old package.
- **.deb**: electron-updater has no support, so `src/debUpdater.js` adds it. The release's .deb is
  repacked by `scripts/debDifferential.js` (sorted entries, fixed file dates, `zstd --rsyncable`)
  so unchanged files give unchanged bytes, and gets a `.blockmap`. After an install, the .deb
  stays in `~/.cache/claritard-desktop-updater/installer.deb` as the base for the next update
  (about 250 MB on disk). The first update after a fresh install downloads in full.
- What keeps diffs small: the backend ships unpacked (`resources/backend`) because inside one JAR
  a changed class shifts every library after it, and the cloud web build reuses the local build's
  audio instead of carrying a second copy.

## Limitations

- Desktop packages target Windows x64 and Linux x86-64.
- Desktops without a tray (stock GNOME) show no icon; launching the app again reopens the
  hidden window.
- Port 47830 is fixed because it is baked into the local web build; if another program uses
  it, local mode shows an error.
- Calendar subscriptions the user adds still download their `.ics` feeds from the address the
  user entered; that is the only outbound traffic local mode can make, and only on request.

## Boundaries (app and Firefox time limits)

The web app's **Boundaries** page configures limits that this desktop app enforces on this
computer, in local and cloud mode alike. It replaces the separate App Timeout tool.

- **App pauses.** Choosing an app rewrites its launcher in `~/.local/share/applications` (a backup of
  the original is kept in `~/.local/share/Claritard/timeouts/originals`; turning the pause off
  restores it exactly). Opening the app then shows a countdown that only runs while its window is
  focused. Afterwards the app opens by itself, or after you click Open. The resulting access slot
  lasts for the configured auto-close duration; reopening during that slot skips the wait.
- **Auto-close.** Optionally the app is closed a set time after it opens: a counter in the
  bottom-left corner of Home shows the time left, notifications warn at one minute and ten seconds, then the app gets SIGTERM
  and, five seconds later, SIGKILL (Flatpaks: `flatpak kill`). Closing the app freezes its
  remaining time. Reopening it during the access slot resumes that same session without another
  launch wait; reopening after the slot ends starts a new one after its wait. With a daily
  limit, a session starts from whichever is shorter, its auto-close or the time left today, and the
  daily limit then shows no countdown of its own. Claritard saves the remaining budget while it
  monitors the app, so a restart resumes from the last checkpoint.
- **Firefox site timers.** The **Claritard URL Gate** extension (`firefox-extension/`) sends timed
  sites to a countdown page. Opening one starts a Firefox session; every timed site opened in it
  shares that deadline, which survives closing Firefox or the last timed tab. A site opened into a
  running session gets no more than its own timer, so a shorter one brings the deadline forward. The countdown
  window hides when no timed tab is open and returns when one reopens. At the deadline the timer
  still closes Firefox. Tab visibility requires URL Gate 1.1.2 or later.
  In Boundaries, choose **Connect** to install the native messaging host, then **Open extension
  folder** to find the bundled `claritard-url-gate.xpi`. In Firefox Developer Edition, set
  `xpinstall.signatures.required` to `false` in `about:config`. Open `about:addons` and choose
  **Install Add-on From File** from the gear menu, then select the XPI. The add-on stays installed
  after restart. Firefox Beta and Release require a Mozilla-signed copy. To package the add-on
  on its own when running from source, use `npm run build:extension` in `desktop/`.
  The extension keeps a native port open (`{type: "watch"}`) and the host pushes new rules
  whenever `timeouts.json` changes.

- **Daily limits.** An app or a timed site can have minutes a day. Once they are used up the app
  is closed and its launcher shows "done for today" instead of the countdown; a site's gate page
  says the same and Firefox closes. The app limit applies however the app was started. Claritard
  checks it every five seconds and when KDE reports a window change (`src/timeouts/dailyLimitMonitor.js`).
  Site time counts from opening the site until its Firefox session ends, so opening a site with
  little time left today brings that session's end forward. Counts live in
  `~/.local/share/Claritard/timeouts/daily-usage.json` and reset at local midnight.
- **Today.** The top of the Boundaries tab lists every app and site with a limit: time left today,
  the session status (Paused, Closed, or a countdown while running) and how many sessions
  started today (`opens` in `daily-usage.json`; a site counts once per Firefox session).
- **Background time and minimizing (KDE Plasma and Windows).** App session and daily limits count
  while a window has focus. They pause while the app is in the background or minimized, unless its rule is set to count background time
  (`countMinimized`, off by default; one launcher of a program counting it is enough). A rule can also minimize the app instead of
  quitting it when time is up; it is then minimized again whenever restored, until it quits or is
  opened again through its pause (a new session). A small KWin script
  (`src/timeouts/kwin/claritard-windows.js`) reports window focus and minimized state to the
  `app.claritard.Windows` D-Bus service, and one-off scripts do the minimizing
  (`src/timeouts/windowControl.js`). On GNOME and X11 desktops all time counts and apps are quit.
- **Icons.** App icons come from the launcher's `Icon=` (hicolor, pixmaps, then the desktop's icon
  themes, `core/iconThemes.js`). Site icons are fetched from each timed site itself, without cookies
  or an icon service, and kept in `site-icons.json` (`siteIcons.js`). Only cloud mode fetches them;
  local mode makes no internet requests, so it shows a globe for sites it has no icon for yet.
- **Time left on Home.** Every open app with an auto-close or daily limit, and every Firefox timer,
  is a counter stacked in the bottom-left corner of Home (`countdowns` in the Boundaries state, kept
  by `src/timeouts/countdownDisplay.js`; drawn by `BoundaryCountdowns` in the web app). A minimized
  app that still counts is marked minimized; one whose time stops in the background shows its time
  left held still and marked paused. A Boundaries setting (no password, `countdownDisplay` in
  `timeouts.json`) can add one system notification saying when the app closes (for a daily limit,
  only in its last five minutes), sent again only if the deadline moves. The one minute and ten
  second warnings come either way. Paused counters send neither, and closed apps show nothing.
- **Password and wait.** Changing any boundary needs a password, then a ten second wait; the unlock
  lasts fifteen minutes or until the page is left (`src/timeouts/core/editLock.js`, enforced in
  the main process). The first visit asks for a password. It is stored hashed in
  `~/.local/share/Claritard/timeouts/password.json`; deleting that file lets you set a new one.
  This is friction, not security: `timeouts.json` can still be edited by hand.

**Profiles are separate apps.** A launcher whose command passes `--profile <name>` (for example a
Nuclear light profile, `nuclear-music-player --profile calm`) is listed, paused and auto-closed on
its own: its processes are told apart from the default profile's by that argument, so closing one
never ends the other. Flatpak launchers are matched by app ID only and do not get this.

Launchers and timers start Claritard with `--timeout-*` switches (see `src/timeouts/cli.js`). If
Claritard is not running, it starts without a window just for the countdown or timer, then quits.
Countdown windows and the gate page use the colors of the web app's current theme.

Limitations, as with App Timeout: apps that are already running, started from a terminal, or
opened by another app through D-Bus skip the pause; launchers that run a shell script cannot be
tracked, except one-line `exec <program> "$@"` wrappers, which are followed to the program.

**Launchers heal themselves.** While Claritard runs it re-checks the wrapped launchers at start,
whenever `~/.local/share/applications` changes, and every minute (`Launchers.repair`). A launcher
the app rewrote (Claude Desktop regenerates its own after every update), deleted while the app is
still installed, or left pointing at an old Claritard location is wrapped again; a package update
to the system launcher refreshes the backup. Wrapped launchers drop `X-*-Generated` keys, the tag
apps use to recognise launchers they own, so such apps leave the wrapper alone. Turning a pause
off in Boundaries is the only way to remove a wrapper; another timeout tool's wrapper is left as
it is.

## Screen time

The Day page's **Plan and screen** card shows planned calendar events and focus sessions above
which app was in focus, minute by minute; the calendar's Day view shows the same as tall columns,
and the web app's Digital wellbeing page adds a report over the last week to year, read through
`getDailyTotals` (app time per local date, up to 370 days). It is opt-in, works in local and cloud mode alike, and
the data never leaves this computer. Code lives in `src/usage/` (`core/` is plain Node and unit
tested).

- **Focus.** Wayland hides other apps' windows, so only the compositor can tell which one has
  focus. Both desktops call back into the `app.claritard.Usage` D-Bus service this app owns
  (`dbus-next`, `src/usage/focusBus.js`) with the app id, caption, fullscreen state and process id
  of the focused window (`FocusWithPid`/`TitleWithPid`; the pid-less `Focus`/`Title` stay for a
  GNOME extension from an older release that the shell runs until the next login).
  - **KDE Plasma 6:** `src/usage/kwin/claritard-usage.js` runs inside KWin (copied to
    `~/.local/share/Claritard/usage/` and loaded over D-Bus as `claritard-usage`). Quitting unloads
    it; starting replaces any copy a crash left behind.
  - **GNOME 45+:** `src/usage/gnome/` is a GNOME Shell extension, installed to
    `~/.local/share/gnome-shell/extensions/claritard-usage@claritard.app/` and turned on through
    `org.gnome.Shell` when tracking starts, off when it stops. It only calls while the app owns its
    D-Bus name. GNOME looks for new extensions only at login, so the first time screen time is
    turned on the card asks for one log out and back in. A changed extension also needs a new
    login before the shell runs it.
- **Idle.** `powerMonitor.getSystemIdleTime()` is always 0 on Wayland desktops here, so idle comes
  from the compositor. On KDE, `src/usage/waylandIdle.js` speaks the `ext_idle_notifier_v1`
  protocol directly over the Wayland socket, using the input-only notification because media
  players hold idle inhibitors. Mutter has no such protocol and its IdleMonitor watches never fire
  while an inhibitor is held, so on GNOME `src/usage/mutterIdle.js` reads `GetIdletime` (which
  ignores inhibitors) when the timeout could first be reached and uses a user-active watch for
  resumed input. After 3 minutes without input the open segment ends, backdated to the last input,
  unless the focused window is fullscreen and playing sound (watching a video). The lock screen (ScreenSaver
  `ActiveChanged`: `org.freedesktop.ScreenSaver` on KDE, `org.gnome.ScreenSaver` on GNOME) and
  suspend also end it.
- **Sound.** `src/usage/audioWatcher.js` follows `pactl subscribe` and reads which streams are not
  corked; a stream counts for the focused window when its pid is the window's or a descendant
  (browsers play from a child process). A paused video corks its stream, so it stops counting.
  Inhibit-aware idle is no use here: some app nearly always holds an inhibitor, and the compositor
  does not say whose. Without `pactl`, or without a pid, fullscreen counts as playing.
- **Screens off (KDE).** `src/usage/waylandDisplays.js` binds KWin's `org_kde_kwin_dpms_manager`
  for every `wl_output`. While no real output is connected and powered on (all DPMS off, or every
  monitor unplugged so only KWin's `Placeholder-1` output is left) nothing counts, fullscreen
  included; the time shows as "away". A monitor turned off with its own button is only seen if it
  drops off the cable (DisplayPort usually does, some HDMI monitors do not). Shared Wayland
  plumbing is in `src/usage/waylandConnection.js`.
- **Brief visits.** Focus passes through windows for a moment when a switcher cycles, a window
  closes or an app starts. Visits to one app shorter than 5 s are recorded but left out when the
  page reads screen time (`dropBriefVisits` in `src/usage/core/segments.js`).
- **Activity assignments.** In Digital wellbeing, use the tag next to an app to count its screen
  time toward an activity. The assignment applies to screen time on this desktop, including
  existing recordings. The activity report gives manually timed spans priority when they overlap.
- **Storage.** One JSON-lines file per local date in `~/.local/share/Claritard/usage/days/`, holding
  app segments and the spans when tracking was running (the page uses those to tell "away" from
  "not tracked"). Segments are cut every 60 s, so a crash loses at most a minute. Settings are in
  `~/.config/Claritard/usage.json`; "Start at login" writes `~/.config/autostart/claritard.desktop`,
  which starts the app with `--hidden` (window stays in the tray).
- **Packaging.** `dbus-next` has an optional native dependency (`usocket`) that it only needs for
  passing file descriptors; it falls back to a plain socket without it. `npmRebuild` is off and the
  module is excluded from the package so electron-builder never tries to compile it.

Limitations: KDE Plasma 6 and GNOME 45+ only (other desktops show the reason on the card); time is only
recorded while Claritard runs; window titles are whatever the app puts in its title bar.
