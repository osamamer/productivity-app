# claritard-boundaries (Android)

Native side of the mobile app's Boundaries screens, ported from the Guard Bear app blocker.
Autolinked as a local Expo module; there is no iOS or web implementation (`Boundaries` is null there).

- `BoundariesAccessibilityService` is the enforcement point: on every foreground-window change it
  checks the app's rule and sends the user home when the app is blocked, out of time or out of
  opens. It also ticks once a second to count time. Its messages ("open 2 of 3", "1 minute left")
  are drawn by `BoundaryToast` as accessibility overlays in the colors the app last reported.
- `UsageTracker` counts today's minutes and opens. An open is an unlock: once unlocked, the app
  can be left and reopened freely without counting another open or showing the countdown. With a
  time per open, the open lasts until that much time was spent in front, through screen locks;
  with the rule's `countBackground` switch on, it runs on the clock from the unlock instead (so
  music playing with the screen off uses it up). Without a time per open, it ends when the screen
  locks or turns off. When a clock-timed open expires, the app is force-stopped even if its audio
  service is still playing behind a locked screen; the accessibility ticker enforces this while
  awake and an alarm wakes it as a fallback.
  Being kicked out also ends the open. Daily time only counts while the app is in front with the
  screen on and unlocked; counts reset at local midnight, while an ongoing timed open keeps its
  original deadline.
- `BoundaryDelayOverlay` is the "pause before opening": a full-screen countdown (styled like the
  desktop countdown window) drawn over a locked app before it unlocks. Leaving the app or turning
  the screen off resets it, but a return within three seconds resumes it, because foreground
  detection flickers during app transitions. It keeps the screen on while counting (and for a
  minute after) so a screen timeout can't lock the phone and restart a long wait. When it ends
  the app unlocks by itself or after tapping Open.
- `BoundariesPrefs` keeps rules and the two password hashes (PBKDF2) in EncryptedSharedPreferences.
  Adding or tightening a rule is free; loosening or removing one needs the master password (checked
  by the UI with `isLooser` in `src/lib/boundaryRules.ts`). The screens can always be read; the unlock
  password allows changes in them for ten minutes (`BoundariesGate`) and also pauses enforcement for five minutes (`AutoResumeReceiver` resumes it). Unlocking and the
  change-passwords screen wait ten seconds after the password, before anything can change
  (`usePasswordWait`); a loosening action confirmed with a password (saving a looser rule, pause,
  master override) applies at once.
- `AppStopper` is how every kick and expiry shuts an app down: `MediaStopper` stops its audio first,
  then it is force-stopped. Without Shizuku nothing else can stop a music player's foreground
  service (since Android 14 `killBackgroundProcesses` cannot touch other apps at all). With the
  optional "media control" (notification access for `BoundariesMediaListener`, grantable through
  Shizuku too) only that app's media sessions are paused and stopped, and they are stopped again
  each tick if they start playing before the app is unlocked again. Without it, whatever is playing
  is paused with a pause media key and a moment of audio focus, which may pause an allowed app too.
- `ShizukuBridge` + `BoundariesShellService` optionally force-stop blocked apps with adb-shell
  privilege, including their background audio services. Stop requests made while Shizuku is
  binding are retried briefly. Without Shizuku permission, Android only permits a best-effort
  background-process kill. Shizuku can also turn the accessibility service on where Android marks it "restricted" for
  sideloaded apps. Shizuku's server must be restarted after every reboot on unrooted phones.
- **Step aside** (`StepAsideController`, `StepAsideAlarm`, `StepAsideReceiver`,
  `StepAsideNotification`, `FocusedPackageParser`) is for banking apps that distrust any enabled
  accessibility service: while an app on the user-picked list (the "Step aside for these apps"
  screen) is in the foreground, the service removes itself from
  `Settings.Secure enabled_accessibility_services` through the Shizuku shell process, all
  boundaries pause, and everything comes back after three consecutive focus polls (10s apart)
  without a step-aside app in front. Step-aside apps are never blocked, even if they have a rule.
  The state machine is persisted (`pending` → `active` → back to none); `pending` never disables
  enforcement, and a `pending` that cannot be confirmed within a minute is dropped. Re-checking
  runs on an alarm, on unlock (`USER_PRESENT`) and on boot; while the service is off, the focus
  is read with `dumpsys window` in the shell process (no usage-access permission needed). Needs
  Shizuku for the automatic off/on; without it the apps are still never blocked, but their
  warning may appear.
- `BoundariesAdminReceiver` (device admin) and the service's uninstall guard add friction to
  uninstalling Claritard. Neither is a guarantee: ADB, safe mode or a factory reset still work.
- The accessibility service posts a countdown notification for each app with an active limit: a bar
  that empties as the time runs out, with the time left, which Android renders, above it. Per-open limits continue in the background,
  while daily usage only counts in the foreground. Boot and resume receivers restore the alarms
  independently of notification permission.

Android will not let an app enable its own accessibility service; the user turns it on once in
Settings. Google Play restricts accessibility-based blockers, so this suits sideloaded builds.
