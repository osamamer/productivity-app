> **Living document.** Keep this file up to date as the codebase evolves. When a section grows large, move the detail into a subdirectory `AGENTS.md` (e.g. `backend/tests/AGENTS.md`, `openapi/AGENTS.md`) and leave a brief summary with a link here. Depth lives close to the code; this file stays navigable.

## Project Overview

Claritard is a full-stack productivity app ("So Life Doesn't Get Overwhelming") for managing tasks, focus sessions, meditation, and daily planning. Built with Spring Boot + React/TypeScript.

## Commands
### Shell environment

The developer uses Fish (`/usr/bin/fish`) as the interactive shell. Do not tell them to source `~/.profile` from Fish; that file contains POSIX/Bash syntax. The original NVM (`nvm.sh`) is Bash-only, so Fish uses the `bass` bridge and the saved `nvm` function in its Fish configuration.


### Running the Full App
```bash
./run-app.sh
```
This reuses healthy Docker services (PostgreSQL and Keycloak) and existing healthy app processes, starting only what is missing. When mobile dependencies, Java 21, `adb`, and an Android AVD or connected device are available, it also starts Metro, starts a single configured AVD when needed, forwards the local Keycloak/backend/Metro ports, and builds/launches the native Android app. The native build and automatic emulator are capped at two workers/cores, run at reduced priority, and do not leave a Gradle daemon running; set `CLARITARD_MOBILE_ANDROID=0` or `CLARITARD_ANDROID_EMULATOR=0` to skip them. Multiple AVDs require `CLARITARD_ANDROID_AVD`. It never uses `sudo` or kills arbitrary port owners. Ctrl+C stops the backend, frontend, Metro, and emulator processes started by that invocation; Docker services remain available for the next run.

### Backend
```bash
cd backend && ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev   # Run with dev profile
cd backend && ./mvnw test                     # All tests
cd backend && ./mvnw -B -ntp -Dtest=EndToEndTest,TaskProjectAssignmentTest,MentalStateServiceTest,CalendarEventServiceTest,NotificationServiceRepeatTest test # Focused CI regression suite
cd backend && ./mvnw test -Dtest=EndToEndTest # Single test class
cd backend && ./mvnw test -Dtest=EndToEndTest#startAndEndSession  # Single test method
cd backend && ./mvnw clean package            # Build JAR
```

### Frontend
```bash
cd frontend/react && npm run dev      # Dev server (port 5173)
cd frontend/react && npm run build    # Production build
cd frontend/react && npm run lint     # ESLint (max-warnings 0)
cd frontend/react && npm run test:regression
cd frontend/mobile && npm run test:regression
```
Whenever a new Android APK is built, send that APK to the user's phone with KDE Connect. Use `build-production-apk-to-drive.sh` for production APKs; it stores the artifact and shares it automatically. If multiple paired KDE Connect devices exist, select the phone by name with `CLARITARD_KDECONNECT_DEVICE`. For other APK build paths, send the resulting APK with `kdeconnect-cli --share` before finishing.
The standalone GitHub Actions workflow `.github/workflows/regression.yml` runs this focused cross-stack regression suite on every push, independently from build/deploy. See [REGRESSION_TESTING.md](REGRESSION_TESTING.md) for its coverage.
The `.github/workflows/smoke.yml` workflow also runs on every push and pull request: it exercises the web sign-in/registration screen in a browser and boots the native Android app in an emulator to verify its sign-in screen renders. Keep smoke checks independent of production accounts and services.

### Dev Coach CLI
```bash
./dev-coach/devcoach doctor                         # Check Java, Codex, Git, skill, and state storage
./dev-coach/devcoach start "describe the change"   # Start a guided lesson session
./dev-coach/devcoach resume                         # Resume this repository's session
./backend/mvnw -f dev-coach/pom.xml test            # Run CLI tests
```

### Default build after changes

After making any change to the repository, build the Linux `.deb` by default with `cd desktop && npm run dist` and report the path `desktop/dist/claritard-desktop_<version>_amd64.deb` in the final message. Skip this only when the user says not to build, or when the build cannot run here (say so and why).

### Commits

Unless the user says otherwise, commit completed changes, install the commit locally with `desktop/scripts/install-local.sh`, then push it before handing off.

**Never attribute the agent.** Commit messages, pull request descriptions and code must not credit an AI agent or tool: no `Co-Authored-By:` trailers, "Generated with …" lines or similar. This overrides any default attribution the agent would add.

**Never prefix branch names.** Use a plain descriptive name such as `timeline-views-projects`: no agent or tool name (`claude/`, `codex/`), and no other prefix either (`feature/`, `fix/`, a username). This applies to every agent and overrides any default branch prefix; if a tool creates a prefixed branch, rename it before pushing.

**Windows-safe filenames (case-insensitive filesystem).** Never put two files in the same directory whose names or module stems differ only by letter casing (for example, `StatDayGrid.tsx` and `statDayGrid.ts`). Windows desktop builds run on a case-insensitive filesystem where TypeScript resolves `.ts` before `.tsx` and fails on casing collisions; give colocated helper modules a distinct stem (for example, `statDayGridUtils.ts`).

## Architecture

### Backend (Spring Boot 3.1.3, Java 21, Maven)

Package root: `org.osama`

Feature packages follow a consistent pattern — each has an entity, repository, service, and controller:
- `task/` — Task CRUD with filtering via JPA Specifications (`TaskSpecifications.java`); tasks may optionally originate from a mental thread
- `task/recurrence/` — Recurring task series can optionally copy the anchor occurrence's subtasks into other occurrences; each copied checklist remains independently completable
- `taskgroup/` — User-owned groups that relate multiple tasks independently of subtasks; the task-groups API also returns read-only stat-backed groups, which clients cache with the regular group list
- `project/` — User-owned containers for organizing tasks; deleting a project leaves its tasks intact and unassigned
- `mentalthread/` — User-owned unresolved concerns with acting/ruminating/planned/pending attention states, subjective load history, closure outcomes, daily capacity check-ins, and connected next-action tasks
- `day/` — Daily rating/plan/summary (`DayEntity`, one per user per date)
- `calendar/` and `event/` — User-owned calendars and events. External `.ics` files and HTTPS subscriptions are read-only calendar sources; parsed occurrences are stored as source-linked events for the rolling one-year-past/two-years-future window. A source keeps its URL and latest payload privately, refreshes subscribed feeds every thirty minutes and uploaded files daily, and removes only its own events when disconnected. Source-linked event edits are rejected, while users can set reminders for one occurrence or all recurrences; saved series preferences apply to future occurrences during sync, which also reschedules moved reminders and removes reminders for cancelled or removed events. The source and external occurrence keys are the foundation for future write-capable connectors.
- `pomodoro/` — Pomodoro timer settings, persisted phase state, automatic/manual phase transitions, and user-owned MP3 sounds. Active focus and break time can be adjusted by the account-configured step; scheduled transitions shift with the current phase, including paused focus sessions. New audio files live in the configured persistent `app.pomodoro.sounds.directory`; the database keeps metadata and supports legacy database blobs.
- `reminder/` — Durable, typed notification inbox shared by calendar reminders, Pomodoro transitions, and mental-state check-ups; check-ups use each user's local time zone, recover missed scheduler ticks for up to five minutes, and expire after thirty minutes
- `stat/` — Daily user-defined tracking plus built-in meditation activity and sleep stats provisioned from `SystemStatCatalog`; built-ins use a stable `systemKey`, cannot be deleted, and expose server-side personal correlation insights. One-time and selected-week tasks created from a statistic retain their definition ID for completion sync; selected-week schedules can target any current or future week for up to 104 weeks, while ongoing schedules use recurring series. Recurring-task removal can retain past occurrences while deleting future ones. Focus time can also link historical Pomodoro tasks by case-insensitive task name, including completed tasks.
- `mentalstate/` — Timestamped, multiple-per-day check-ins that capture energy, activation, stimulation hunger, clarity, valence, and emotional load together with a required Labor, Leisure, or Recovery goal; deterministic state guidance is tailored to the saved goal
- `session/task/` and `session/meditation/` — Session tracking with start/pause/unpause/end lifecycle, published as Spring events via `ApplicationEventPublisher`. Meditation sessions have a one-hour wall-clock deadline from start, including paused time; expiry saves the session at the deadline and caps recorded meditation time at one hour.
- `scheduling/` — Automated job scheduling for pomodoro cycles (`TimedExecutorService`, `ScheduledJob`)
- `user/` — User management and account-scoped preferences backed by Keycloak (see Auth below). Browser storage is migration-only for preferences; cache invalidation must never clear persisted settings.

WebSocket (STOMP) is configured in `WebSocketConfig.java`. The frontend connects via `/ws` (proxied by Vite).

Reminder delivery is database-first. `ScheduledJobExecutor` locks and runs each due Pomodoro job in one transaction with creation of its notification. Other due reminders go to the WebSocket, Expo Push Service, and any registered browser subscriptions. Pomodoro transitions are excluded from remote delivery and are picked up by the open browser app through `/api/v1/notifications/due`; the frontend plays a short transition sound, shows a local browser notification (or an in-app fallback), then acknowledges it. Web Push uses VAPID and the root service worker so other reminders can arrive while the app is closed; browser subscription endpoints are secret capabilities and must not be logged. The app-wide frontend `NotificationCenter` owns the single authenticated socket, synchronizes due notifications on startup/reconnect/focus/visibility/online changes and on a recovery interval. Never add feature-specific ephemeral notification sockets; create another typed durable notification instead.

The mobile client uses Expo remote push for application notifications, including calendar, task, check-up, and meditation notifications; Pomodoro transitions stay local to the browser app. It syncs the device time zone for check-up schedules on startup and foreground, suppresses a check-up when a check-in was recorded within the one-hour mental-state current window before its scheduled time, and expires check-up pushes after thirty minutes. It must not schedule local copies or re-present the durable inbox; startup cleanup only removes schedules left by older mobile builds. The backend records the first dispatch attempt so an unacknowledged remote push is not sent repeatedly.

### Alarms

Task and event delivery settings live in `backend/src/main/java/org/osama/alarm/` (migrations 112–113). Web settings edit alarms and skip individual rings. Only Electron and Android schedule the next seven days, from the authenticated upcoming endpoint and, on Android, from the silent push `AlarmSchedulePusher` sends to every registered phone whenever the schedule changes (received natively, without the app running). Keep presentation acknowledgement distinct from opening a notification. Opening cancels its optional escalation. Wake-up follows the selected local weekdays and bedtime follows Evening, including the previous evening after midnight. The tray queue and Android module retain rings and snoozes offline, so a refreshed schedule never silences them. Android needs notification, exact alarm and full-screen access.

### Desktop app

`desktop/` is an Electron shell (see [desktop/README.md](desktop/README.md)). Users choose **local mode** — the bundled backend runs with the `desktop` profile (`backend/src/main/java/org/osama/desktop/`): embedded PostgreSQL via zonky, per-launch HS256 token instead of Keycloak, static web app served from the backend on `127.0.0.1:47830`, remote push disabled, and the window blocks all non-loopback requests — or **cloud mode**, which loads the hosted web app. The window is frameless with an app-drawn header and ⋮ menu; closing it hides to a tray icon so reminders keep arriving. Frontend code reads `services/desktop.ts` (`isLocalDesktopMode`, `isDesktopApp`, `desktopBridge`) to hide password, logout and web-push UI where they cannot work, and `showSystemNotification` routes through the bridge because Electron's `getNotifications()` never settles.
```bash
cd desktop && npm run build:resources && npm start   # run from source
cd desktop && npm run dist                           # AppImage + .deb in desktop/dist
cd desktop && npm test
```

Windows x64 packaging runs on the Windows runner in `.github/workflows/release-desktop.yml`.
Its local backend uses the Maven `desktop-windows` profile, and the native window observer
provides foreground focus and process identity to screen time and Boundaries. App pauses
use dedicated Start menu shortcuts. Firefox registration uses the current user's registry.

### Database

- **Production**: PostgreSQL on port 5432 (via Docker)
- **Tests**: H2 in-memory; Liquibase disabled; `spring.jpa.hibernate.ddl-auto=create-drop`
- **Migrations**: Liquibase YAML files in `backend/src/main/resources/db/changelog/changes/`; master file is `db.changelog-master.yaml`. Mental threads, load history, daily capacity check-ins, task connections, individual repeating-calendar-event cancellations, and the Sleep system stat are persisted by the latest migrations. Projects (including recurring-series project assignment) are persisted by migration 069; check-up time zones by 070; soft deletion for application records and association rows by 071; project colors and icons by 073; user-owned calendars and item assignments by 074–075; default calendar accent color by 076; browser push subscriptions by 078; optional recurring task subtask copying by 081; direct stat links for one-time linked tasks by 083; mental-state goals by 084; external calendar sources and event provenance by 085; current-week stat task schedule markers by 086; external event reminder scopes by 090; Pomodoro time adjustment preferences and phase adjustment state by 091.
- **Soft deletion**: All JPA entities, including relationship rows, use `soft_deleted`; entity deletion is an update and normal ORM queries filter deleted rows. New entities and relationship tables must follow the same mapping and receive a forward migration. Bulk mutations must explicitly exclude or mark soft-deleted rows; preserve the previous cascade/unlink behavior in services because database foreign-key delete actions do not run on soft deletes. Keep uniqueness constraints scoped to active rows so a deleted value can be reused.
- Dev applies Liquibase migrations incrementally with `spring.liquibase.drop-first=false`; PostgreSQL data persists in the named `postgres_data` Docker volume across normal app restarts
- The `dev` profile fills missing `sleep_time` entries across the latest year with deterministic demo values after startup, while preserving any dates the user already recorded; test and production profiles never seed this data

### Auth / User Identity

Keycloak is the identity provider. The web browser reaches it through the app-owned `/auth` path (`/auth` is proxied by Vite locally and Caddy in production); the local container listener remains on port 7070 for native development and server-side administration. The backend validates JWTs as an OAuth2 resource server; all API endpoints (except `/actuator/health`) require a valid Bearer token.

**Flow:**
1. `main.tsx` restores any per-tab token session into `keycloak-js`; unauthenticated users remain in the React app and are routed to the app-owned `/sign-in` page.
2. Every API call sends `Authorization: Bearer <token>` via `getAuthHeaders()` (`frontend/react/src/services/utils/authHeaders.ts`) for fetch-based calls, or via the axios interceptor in `axiosConfig.ts`.
3. The backend validates the JWT against the Keycloak JWKS (`SecurityConfig.java`).
4. `CurrentUserService.getCurrentUser()` extracts the `Jwt` from the `SecurityContext` and calls `UserService.getOrCreateFromJwt()`, which finds or auto-creates a `User` entity keyed on the Keycloak `sub` claim. Controllers inject `CurrentUserService` instead of reading a header.

`keycloak.ts` (`frontend/react/src/services/keycloak.ts`) configures the Keycloak instance. The realm/client can be overridden via env vars `VITE_KEYCLOAK_URL`, `VITE_KEYCLOAK_REALM`, `VITE_KEYCLOAK_CLIENT_ID` (defaults: `/auth`, `productivity-app`, `productivity-app-frontend`). The launcher uses dedicated process groups for Maven/Vite and targeted port-owner cleanup; it never kills listeners owned by another account or unidentified root/system processes.

**Required Keycloak setup (one-time, via the proxied admin console at http://localhost:5173/auth):**
1. Create realm `productivity-app`.
2. Create client `productivity-app-frontend`: type = Public, enable Direct access grants, valid redirect URIs = `http://localhost:5173/*`, web origins = `http://localhost:5173`.
3. In that client's settings, ensure the token includes `email`, `given_name`, `family_name`, `preferred_username` claims (add mappers under Client scopes if needed). The backend falls back gracefully if claims are absent, but user display will be degraded.
4. Local `run-app.sh` applies the `productivity` Login Theme and enables self-registration for hosted flows used by native clients. The web app uses its own `/sign-in` form and Keycloak's direct-access grant so the browser does not navigate to the OIDC authorization URL. This web flow stores tokens in per-tab session storage and does not support redirect-based identity features such as social login or most MFA flows; moving tokens to HttpOnly cookies requires a backend-for-frontend session design.

Web registration uses the unauthenticated `POST /api/v1/auth/register` endpoint. The backend validates the submitted profile, creates the identity through the Keycloak admin API, and leaves application-user provisioning to the first authenticated API call. Keep every other user-management endpoint authenticated.

All user-scoped entities (Task, DayEntity, MeditationSession, TaskSession, Pomodoro, MentalThread, MentalCapacityCheckIn) have a mandatory `user` foreign key. Users are auto-provisioned on first API call — no manual user creation is needed.

### Frontend (React 18, TypeScript, Vite)

- **State**: React Context — `UserContext` (auth), `TaskContext` (tasks), `ThemeContext`
- **API layer**: `frontend/react/src/services/api/` — feature services such as `taskService.ts`, `dayService.ts`, and `mentalThreadService.ts`; authenticated requests use `getAuthHeaders()`. Transient failures on GET requests retry for up to three seconds through `services/utils/apiFetch.ts` or the shared Axios client; write requests are sent once.
- **UI**: Material-UI (MUI) v7
- **Forms**: Formik + Yup
- **Calendar**: FullCalendar
- **Routing**: React Router v6 (`App.tsx`)
- **Loading**: Apply account-scoped cached preferences before the first render; on a cold session, the preference fetch is required and runs alongside app code so theme and accent are correct immediately. Do not impose the three-second shared GET timeout on this required request or swallow its failure and render the default accent. Warm unrelated shared data after mount. Notes show their note snapshot before categories finish; Calendar renders when calendars and either tasks or events are ready, then fills in stats, groups, templates, and sources; Stats shows definitions before groups finish. Optional fetches must not gate an already useful view.
- **Notes**: `pages/NotesPage.tsx` and `components/notes/`; the frontend calls the planned authenticated API through `services/api/notesService.ts`, with its backend contract tracked in `backend/NOTES_BACKEND_TODO.md`
- **Mental threads**: `pages/MentalThreadsPage.tsx` and `components/mental-threads/`; the dashboard keeps total subjective load separate from the user's daily capacity check-in
- **Mental state**: `pages/MentalStatePage.tsx` and `components/mental-state/`; each check-in records six signals and a required Labor, Leisure, or Recovery goal, calculates private derived scores on the backend, returns the saved goal, state, and goal-specific suggestions, and supports multiple entries per day
- **Mental loading**: Opening `/mental` warms all mental threads and their summary, mental-state history, the active meditation session, and current-month meditation statistics. These account-scoped reads remain cached for a day and are updated or invalidated by writes. The live meditation timer still verifies session status with the server. The app shell does not fetch mental-state history before the Mental area opens.
- **Local backups**: Settings → Account enables per-device, per-account IndexedDB snapshots through `services/backup/`. The authenticated `/api/v1/users/me/backup` endpoint captures active records (including secret statistics and their history) in a repeatable-read transaction; explicit coverage lives in `backend/src/main/java/org/osama/backup/BackupService.java`. Refresh daily while open and on overdue startup/focus/reconnect; replace snapshots atomically from the active backend, never upload them. Failed refreshes retain the last copy. The separate sandboxed viewer is read-only and can be downloaded as standalone HTML. Audio bytes, subscription URLs/payloads, sign-in secrets, push credentials, and scheduler jobs are excluded. Disabling removes this account's copy; clearing browser/app storage also removes it.
- **Read caches**: Stable frontend read caches use a one-day ceiling and rely on write updates or invalidation, date-scoped keys, and explicit refreshes to stay current. Do not reintroduce short TTLs as a substitute for mutation handling. Live Pomodoro and meditation sessions continue server reconciliation while active.
- **Stats task schedules**: `pages/StatsPage.tsx` and `components/stats/`; Boolean stats can create one-time tasks, schedules for any current or future week range, or ongoing weekly recurring tasks. The stat context menu edits a selected week range or changes the ongoing recurring schedule.
- **Pomodoro timer**: `components/timer/PomodoroTimer.tsx` and the compact countdown in `components/FlatTaskRow.tsx` expose hover controls for extending or shortening the active focus or break; the step is configured in Settings and defaults to five minutes.
- **Pomodoro audio**: `services/api/pomodoroSoundService.ts` stores uploaded MP3s in user-scoped IndexedDB and streams uncached audio progressively through Media Source Extensions where supported; keep preload behavior independent of playback startup.
- **Projects**: `pages/ProjectsPage.tsx` and `components/projects/`; master/detail view with saved project colors/icons, task progress and due-date overview, inline quick-add, collapsible completed tasks, and project assignment in the task details panel
- **Tasks page**: `pages/TaskPage.tsx` loads page-specific task DTOs from `/api/v1/tasks/page`; the DTO includes batched focus history, which the page snapshot and per-task stats caches keep warm for the details panel
- **Task recurrence history**: Changing series time preserves historical and completed occurrences at their original timestamps; expansion must reserve their dates so it cannot create incomplete copies.
- **Task order**: Home on web and desktop can sort today's tasks by time or by priority (High, Medium, Low, with earliest first within each priority). Dragging selects Custom for that Home day. Completing or reopening Home tasks changes status without persisting a new global order. Explicit reorder requests preserve the positions of unselected tasks and return only changed task rows; clients merge those rows into their cached snapshots.
- **Home task details**: `pages/HomePage.tsx` warms `taskDetailsCache` for today's and older tasks; `FlatTaskRow` prepares subtasks and recurrence state before enabling the details panel, with detail cache misses limited to four concurrent loads
- **Home task loading**: Home loads today's tasks and incomplete older tasks without waiting for `/api/v1/tasks/main`. The sidebar's task count uses the today-only endpoint. The Tasks page keeps its own paged snapshot, while pages that need the complete task set can load it separately.
- **Calendar cache**: Calendar keeps the event response in a per-account, current-month session snapshot and uses the shared main-task session snapshot so known events and tasks render immediately after navigation or a page reload. Event changes from Calendar or Home update the shared event snapshot; explicit calendar refreshes bypass the event request cache.

### Services / Ports

| Service    | Port | Notes                          |
|------------|------|--------------------------------|
| Frontend   | 5173 | Vite dev server                |
| Backend    | 8080 | Spring Boot; also WebSocket    |
| PostgreSQL | 5432 | Docker                         |
| Keycloak   | 7070 | Docker, `start-dev` mode       |

Docker services are defined in `deployment/docker-compose.yml`. Environment variables (DB credentials, Keycloak admin) live in `deployment/.env`.

### Dev Coach

`dev-coach/` is a standalone Java 17 CLI and does not depend on the Spring Boot application. It calls `codex exec` in a read-only sandbox, validates course/lesson/assessment responses against bundled JSON Schemas, and stores resumable state outside the repository. The repo-scoped `.agents/skills/guided-development/` skill defines the teaching and assessment workflow. Keep rendering and session control in the CLI; keep repository-aware teaching decisions in the skill and Codex adapter.

### CI/CD

**Prefix all index names with `idx_app_` to avoid collisions with Keycloak.** Keycloak shares the same PostgreSQL database and creates its own indexes (e.g. `IDX_USER_EMAIL` on `USER_ENTITY`). PostgreSQL index names are unique per schema and case-insensitive, so a plain `idx_user_email` on our `app_user` table collides with Keycloak's index of the same name, causing one of them to fail on startup. Always use `idx_app_<table>_<column>` for our indexes.

**Application versioning.** `VERSION` is the semantic version baseline. `scripts/resolve-version.sh` adds one patch for each first-parent commit after the most recent commit that changed `VERSION`; CI resolves it with full Git history and tags production images with both that version and the commit SHA. Bump `VERSION` manually for a major/minor release. Keep Maven's `revision` default and web/mobile package/app metadata aligned with the baseline. EAS continues to manage Android build numbers remotely so app-version based OTA runtime compatibility remains stable between native releases.

**Always use `ifNotExists: true` on `createIndex` in Liquibase changesets.** Partial runs (e.g. a failed startup) can leave indexes in the DB without a corresponding `DATABASECHANGELOG` entry. On the next run Liquibase tries to create them again and fails. `ifNotExists: true` makes index creation idempotent and prevents this.

**Never edit a Liquibase changeset after it may have been applied.** Liquibase stores each applied changeset's checksum in `DATABASECHANGELOG`; changing the file later prevents startup with a checksum validation failure. Restore the applied changeset exactly and put every subsequent schema or data change in a new, sequentially numbered changeset. Never work around this with `clearCheckSums` or `validCheckSum` unless the user explicitly authorizes a deliberate migration-history repair.

**Coordinate parallel Liquibase work.** In this shared working tree, assign one owner to each migration file and its `db.changelog-master.yaml` include; parallel contributors must not edit or reuse that migration ID. Freeze the migration before any process starts Spring against the shared dev database. `run-app.sh`, `spring-boot:run`, and any build or test task that boots Spring can apply Liquibase changesets. Once a startup may have run, treat included changesets as applied even if startup later fails, leave them byte-for-byte unchanged, and put later changes in a new sequential changeset. Separate worktrees isolate source edits but do not isolate a shared database, so serialize app startups around migrations or give each concurrent run its own database.

**Keycloak schema backups include its Liquibase ledger.** Never copy or restore Keycloak tables without `databasechangelog` and `databasechangeloglock`. Keycloak's schema and migration history are one recovery unit; separating them makes Keycloak replay its initial migrations against existing tables. Keep the production Keycloak image pinned, and perform version upgrades only as explicit maintenance with a verified full backup. When an application migration creates a table, add that table to `app_tables` in `deployment/migrate-keycloak-database.sh` so the legacy split tool cannot copy it into the Keycloak database.

**Never hardcode credentials in `.properties` files.** All secrets (DB user/password, etc.) live in `deployment/.env` and are referenced via `${ENV_VAR}` placeholders in `application-dev.properties`. `run-app.sh` sources `.env` before starting the backend so Spring Boot can resolve them.

**Always activate the `dev` profile when running locally.** Without `-Dspring-boot.run.profiles=dev`, Spring Boot uses the default profile which has no datasource config — it silently falls back to an in-memory H2 database, losing all data on restart, and no `issuer-uri` is set so the JwtDecoder bean cannot be created. `run-app.sh` passes this flag automatically; when running manually always include it.

**Never enable Liquibase `drop-first` in the dev profile.** Local development data must survive restarts and schema changes must be delivered as forward Liquibase changesets. Docker Compose uses the named `postgres_data` volume; normal `docker compose down` is safe, but `docker compose down -v` intentionally deletes that data.

**Spring Security `requestMatchers` with multiple servlets.** The H2 dependency is on the runtime classpath (needed for tests), which causes Spring Boot to register an H2 console servlet alongside the `DispatcherServlet`. This makes `requestMatchers(String)` throw an ambiguity error at startup. Always use `AntPathRequestMatcher` explicitly in `SecurityConfig`:
```java
.requestMatchers(new AntPathRequestMatcher("/actuator/health")).permitAll()
```

`.github/workflows/verify.yml` (**Verify**) runs on push to every branch:
- **Backend**: `./mvnw clean verify` with Java 21 (Temurin), using H2 test profile
- **Frontend**: lint and `npm run build -- --mode=production`
- **Mobile**: lint, typecheck and Android export

`.github/workflows/build.yml` (**Deploy**) runs on push to `master`: it calls `verify.yml` first, and only if that passes builds the production images and deploys them. Other branches run Verify only.

## Coding Style

**No redundant comments.** Comments explain *why*, not *what*. If a comment adds nothing beyond reading the code, delete it. In tests, section-labelling comments are acceptable — tests serve as documentation.

**Document serious limitations.** Thread-safety caveats, known edge cases, and non-obvious constraints must be stated in comments or docstrings. These are not redundant — they prevent bugs.

**Small files and methods.** Keep functions short and focused on one thing. Split files when they grow beyond a single clear responsibility. Directory structure should reflect the architecture — a new contributor should be able to guess where code lives.

**Modular, testable code.** Small functions with clear inputs and outputs. Prefer pure functions where possible. If something is hard to test, restructure it rather than working around it.

**Tests are documentation.** Test names and structure should teach a reader how the system behaves. A new developer should be able to read the tests and understand the API, edge cases, and invariants. Prioritize clarity over cleverness.

**Rendering and loading behavior.** The user cares very much about how the interface renders and about flashes or visual jumps while content is loading. Whenever implementing a feature, treat state shape, caching, loading transitions, and render behavior as part of the feature: preserve stable UI where possible, avoid unnecessary loading flashes, and prevent avoidable full rerenders. Prefer targeted state updates, memoization or stable references when they materially help, and cache or prefetch data when appropriate so already-visible content does not needlessly disappear and reappear.

**Optimistic interactions and animations.** Direct-manipulation controls such as sliders, toggles, and inline edits must update visible state immediately, remain interactive while persistence is in flight, and avoid a `Saving` indicator for each small auto-save. Guard optimistic mutations against out-of-order responses so an older request cannot overwrite a newer value, and roll back only the latest failed mutation. For FLIP or layout animations, key the animation effect from layout-affecting values such as order, size, status, or displayed labels, not whole response objects or timestamps; backend reconciliation must not replay a completed animation or cause a bounce. Test rapid repeated changes with delayed responses.

**Real tests, minimal mocks.** Test actual behavior through real code paths. Only mock at true system boundaries (external services, network, filesystem). Never mock internal classes just to isolate a unit.

**Always log caught exceptions with the exception object.** Use `logger.error("context: {}", e.getMessage(), e)` (Java) or equivalent so the full stack trace appears in the log. Never swallow exceptions silently or log only a generic message.

**Backend event logging.** Log successful user-visible state changes at `INFO` with the user and resource identifiers plus relevant structured values. Keep read-only queries quiet, use `WARN` for rejected input or missing resources, and never log passwords, access tokens, or free-form private text unless the feature explicitly requires it (stat values are intentional audit data).

**User-facing errors.** Translate authentication and API failures into concise, user-oriented messages at the UI boundary. Never display provider names (including Keycloak), OAuth/OIDC grant or protocol terminology, endpoint URLs, hostnames, raw exception text, or raw response descriptions to users. Keep implementation details in developer-facing logs and diagnostics only.

**Prefer direct manipulation over obvious instructional UI.** Do not add permanent helper text, drag handles, or mode-launch buttons for interactions users can perform directly on the content. Make the content itself draggable/selectable, provide immediate visual feedback, and reveal contextual actions only after they become relevant. Keep grouped items inline with the list they organize, and let focus modes fully remove distractions until the user explicitly reveals them.

**Modal and popup preference.** The user does not like large modals that blur the whole app. Prefer inline editing and small anchored popups for confirmations or contextual actions. Any delete action initiated from a menu must use a small anchored popup for confirmation; recurring occurrence/series choices follow the same rule. Calendar event/task popups and day expansions must remain fully visible in the browser window, repositioning above or below the anchored day as needed, and must never be clipped by the calendar scroller. Reserve full-page dialogs for substantial editing forms.

**App-styled date/time controls.** Use the app's themed date/time picker components and popup surfaces for date and time input. Do not fall back to unstyled browser or platform-native date/time controls when an app-styled picker is available; match the existing picker popup styling.

**Mobile keyboard visibility.** Every new mobile screen, form, sheet, or popup that accepts text must use the shared keyboard-aware surfaces (`Screen`, `ModalSheet`, `KeyboardAwareScrollView`, or `KeyboardAwareView`) so the focused field remains visible above the opened keyboard. Do not add a standalone scroll view around inputs without keyboard avoidance and focused-input reveal behavior.

**Mobile date input preference.** When a mobile scheduling control offers a date choice, use a `Custom` action that opens a themed date/time popup. Do not leave a `Someday` action that silently means “no date.”

**Don't add what wasn't asked for.** If the task is "write tests", don't modify production code without asking. Don't add features, abstractions, or considerations that weren't requested. When in doubt, ask first.

**Add new files to git — always, unless there's a clear reason not to.** When creating a new file, stage it with `git add`. Only skip this if the file contains secrets, is generated/build output, or is otherwise intentionally untracked.

**Explain completed work.** After implementing a feature or non-trivial change, show the user the important parts of the code and explain the design, including anything interesting, non-obvious, or worth learning from. Keep the handoff focused on the decisions that help the user understand and maintain the change.

**Frontend-first backend handoffs.** When asked to finish a frontend and leave backend TODOs, build the frontend against the authenticated API as though that backend already exists. Also create compile-ready backend scaffolding—entities, DTOs, repositories, controllers, service signatures, migrations, and test structure—so the remaining TODOs cover meaningful behavior rather than boilerplate. Never substitute browser persistence unless the user explicitly requests an offline or local-first mode.

## Mistakes

After a non-trivial mistake, Codex must ask the user: "Should I add a note to AGENTS.md to prevent this from happening again?"

When diagnosing suspend or resume failures, inspect suspend entries across every boot involved in a test before deciding which sleep mode was tested. A reboot resets temporary `/sys/power/mem_sleep` changes, but a failed suspend may have occurred before that reboot.
