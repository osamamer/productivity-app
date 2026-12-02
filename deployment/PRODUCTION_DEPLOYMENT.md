# Production deployment

This deployment keeps local development unchanged. Local development continues to use
`./run-app.sh` and `deployment/docker-compose.yml`; production uses the separate
`deployment/docker-compose.production.yml` stack.

## Recommended size and cost

For a personal or small invite-only installation, use one Linux VPS with at least 2
vCPUs and 4 GB RAM. Build images on the server initially, or use CI to build them if
you want the smaller server to have less build-time memory pressure. A 4 GB instance
is enough for low traffic; move to 8 GB if Keycloak, Maven builds, or concurrent users
start causing memory pressure.

The cheapest practical paid option is a low-cost VPS. Hetzner's Germany/Finland
cost-optimized plans currently list 4 GB instances around $6.49-$6.99/month before
VAT and IPv4 charges, subject to availability. DigitalOcean is simpler for beginners,
but its current 4 GB Basic Droplet is listed at $24/month. Oracle Cloud's Always Free
Ampere allowance can provide up to 2 OCPUs and 12 GB RAM, but capacity and account
availability make it a better experiment than a dependable first production host.

You also need a domain. The VPS, domain, and backups are the real costs; the software
stack itself is open source.

## 1. Create the server

Create an Ubuntu or Debian VPS in a European region reasonably close to your users.
Add an SSH key during creation. Then connect as the provider's initial user:

```sh
ssh root@SERVER_IP
```

Create a non-root deployment user and enable a firewall. If your provider gives you a
different initial user, substitute it for `root`:

```sh
adduser deploy
usermod -aG sudo deploy
apt update
apt install -y ca-certificates curl git ufw
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable
```

Install Docker Engine and the Compose plugin using the official Docker instructions,
then verify:

```sh
docker --version
docker compose version
```

Log in as `deploy` for the remaining steps:

```sh
su - deploy
sudo usermod -aG docker "$USER"
```

Log out and back in once so the Docker group change takes effect.

## 2. Point DNS at the server

Create these DNS records, both pointing to `SERVER_IP`:

```text
app.example.com   A   SERVER_IP
auth.example.com  A   SERVER_IP
```

Wait until both names resolve before starting Caddy. Caddy will obtain and renew the
HTTPS certificates automatically.

For Claritard's public deployment, the equivalent values can be `claritard.com` and
`auth.claritard.com`. The application origin proxies Keycloak under `/auth`, so new
web builds use `https://claritard.com/auth` and no Keycloak port or separate auth
hostname appears during the app-owned password flow. `AUTH_DOMAIN` remains Keycloak's
canonical token issuer for compatibility with existing realm data and installed
mobile builds. The proxy does not rewrite that issuer; the backend must validate the
`https://${AUTH_DOMAIN}/realms/productivity-app` value contained in access tokens.

## 3. Install the application

Clone the repository into `/opt`:

```sh
sudo mkdir -p /opt/productivity-app
sudo chown deploy:deploy /opt/productivity-app
git clone YOUR_REPOSITORY_URL /opt/productivity-app
cd /opt/productivity-app
```

Create the production environment file outside Git:

```sh
cp deployment/.env.production.example /opt/productivity-app/.env
chmod 600 /opt/productivity-app/.env
```

Edit `/opt/productivity-app/.env`. Use real domains and strong, different passwords.
For random values, run this locally or on the server:

```sh
openssl rand -hex 32
```

Set `IMAGE_PREFIX` to the lowercase GHCR prefix for this repository, for example:

```dotenv
IMAGE_PREFIX=ghcr.io/your-github-owner/productivity-app
IMAGE_TAG=latest
```

The production compose file pulls `${IMAGE_PREFIX}-backend` and
`${IMAGE_PREFIX}-edge`; it does not build application images on the VPS.

Validate the Compose file before starting anything:

```sh
docker compose \
  --env-file /opt/productivity-app/.env \
  -f deployment/docker-compose.production.yml config >/dev/null
```

## 4. Configure GitHub deployment

The workflow in `.github/workflows/verify.yml` verifies every push to a branch other than
`master`. The one in `.github/workflows/build.yml` runs on every push to `master`, without
verifying again: it builds both production images, publishes them to GHCR under the commit SHA, and deploys that exact SHA over SSH. The server
fetches the same commit before running the deployment script, so deployment files and
images cannot silently come from different revisions.

Create a GitHub repository environment named `production` for the deployment secrets.
Add these non-secret repository variables under Settings → Secrets and variables →
Actions → Variables (the Keycloak values are optional and default as shown):

```text
APP_DOMAIN=app.example.com
AUTH_DOMAIN=auth.example.com
KEYCLOAK_REALM=productivity-app
KEYCLOAK_CLIENT_ID=productivity-app-frontend
```

Add these environment secrets:

```text
PRODUCTION_HOST=your-server-hostname
PRODUCTION_USER=deploy
PRODUCTION_PATH=/opt/productivity-app
PRODUCTION_SSH_KEY=<private key whose public key is authorized for deploy>
PRODUCTION_KNOWN_HOSTS=<verified output of ssh-keyscan -H your-server-hostname>
EXPO_PUSH_ACCESS_TOKEN=<optional Expo Push Service access token>
```

Generate a VAPID key pair once for browser notifications and keep it stable across
deployments. Add the output as `WEB_PUSH_VAPID_PUBLIC_KEY` and
`WEB_PUSH_VAPID_PRIVATE_KEY` in the production server's `.env` file. Set
`WEB_PUSH_VAPID_SUBJECT` to a monitored `mailto:` address. The public key is also
needed by browsers when they subscribe; changing either key requires users to enable
browser notifications again.

```sh
node scripts/generate-web-push-vapid-keys.mjs
```

Store the complete SSH private key, including its `BEGIN` and `END` lines. Verify the
server fingerprint independently before adding `PRODUCTION_KNOWN_HOSTS`; strict host
key checking is intentional. If the repository is private, give the server's Git
remote a read-only deploy key so `git fetch origin master` can update the checkout.

Protect `master` and require the verification checks before merging. This keeps the
automatic deployment path limited to reviewed, green changes while still allowing a
manual `workflow_dispatch` run for a redeploy.

## 5. Start production

Validate the Compose file and start the infrastructure services. The first application
deployment is normally performed by GitHub Actions after the GHCR package is published:

```sh
docker compose \
  --env-file /opt/productivity-app/.env \
  -f deployment/docker-compose.production.yml config >/dev/null

docker compose \
  --env-file /opt/productivity-app/.env \
  -f deployment/docker-compose.production.yml up -d postgres keycloak
```

For a manual first deployment after an image has been published, log in to GHCR with
a token that has package read access and run:

```sh
echo GHCR_READ_TOKEN | docker login ghcr.io --username YOUR_GITHUB_USERNAME --password-stdin
./deployment/deploy-production.sh latest
```

The deployment script pulls the requested immutable tag, starts the backend, waits for
its health check, then starts Caddy. It records the last successful tag and restores
the previous container images if a later rollout fails health checks. Database
migrations are forward-only; a container rollback does not undo a migration.

Keycloak is deliberately pinned to `26.5.2` in both Compose files. An application
deployment must not implicitly upgrade the identity database. Upgrade Keycloak only
as a separate maintenance operation with a fresh full backup and a tested restore.
Before every startup, the deployment script verifies that an existing Keycloak schema
also contains Keycloak's `databasechangelog` history. If tables exist without that
history, deployment stops before Keycloak can enter the destructive migration loop.

Watch startup logs:

```sh
docker compose \
  --env-file /opt/productivity-app/.env \
  -f deployment/docker-compose.production.yml logs -f backend keycloak edge
```

The backend runs Liquibase with `ddl-auto=validate`; it applies new migrations without
dropping existing data. Do not use `docker compose down -v` in production.

## 6. Configure Keycloak

Open `https://${APP_DOMAIN}/auth` (for example, `https://claritard.com/auth`) and
sign in to the administrator console using the credentials from `.env`.

Create realm `productivity-app`, then create a public client:

- Client ID: `productivity-app-frontend`
- Client authentication: off
- Standard flow: on
- Valid redirect URI: `https://app.example.com/*`
- Web origin: `https://app.example.com`

Ensure the client token includes `email`, `given_name`, `family_name`, and
`preferred_username` claims. In Realm settings → Themes, select `productivity` as
the Login Theme. The theme is mounted into the Keycloak container from
`deployment/keycloak-theme`; its login page reuses the app favicon from the stable
`https://${APP_DOMAIN}/favicon.png` route. Create a test user and verify that login,
task creation, password changes, and logout all work.

The backend's issuer URL must match Keycloak's canonical public URL, even though the
web client accesses Keycloak through the application proxy. For the example domains,
the JWT issuer is `https://${AUTH_DOMAIN}/realms/productivity-app`.

## 7. Verify the application

Check the public health endpoint:

```sh
curl -fsS https://app.example.com/actuator/health
```

Then test in the browser:

1. Login and refresh the page.
2. Create and complete a task.
3. Start and stop a Pomodoro session.
4. Confirm browser notifications and the WebSocket-driven timer updates.
5. Restart the backend and confirm data remains present.

## Server dashboard

Each deploy also starts Netdata (the `monitor` service) after the app is healthy. It is
served at `https://APP_DOMAIN/monitor/` behind basic auth; choose **Skip and use the
dashboard anonymously** on the sign-in screen, since nothing is sent to Netdata Cloud.

It shows CPU, memory, disk space and I/O, load, per-container usage, PostgreSQL
(connections, database sizes, locks, cache hits, WAL, vacuum, transaction wraparound),
public and internal endpoint checks (`httpcheck`) and certificate expiry (`x509check`),
with Netdata's built-in alerts. Interface traffic covers the app containers, not the
host's public network card. History is capped at roughly 600 MB of disk.

Set these in `.env` before the first deploy that includes it:

```sh
docker run --rm caddy:2-alpine caddy hash-password --plaintext 'your-dashboard-password'
openssl rand -hex 24
```

```dotenv
MONITOR_USER=admin
MONITOR_PASSWORD_HASH='$2a$14$...'
MONITORING_DB_PASSWORD=<hex value>
```

The deploy creates the `netdata` PostgreSQL role with `pg_monitor`, which can read
statistics but not table contents. A dashboard failure is reported in the deploy log and
never rolls the app back.

## 8. Backups

The Docker volumes are persistence, not backups. The repository includes
`deployment/backup-production.sh` to dump both databases and archive the
`pomodoro_sounds` volume:

```sh
sudo mkdir -p /opt/productivity-backups
sudo chown deploy:deploy /opt/productivity-backups
PRODUCTIVITY_BACKUP_DIR=/opt/productivity-backups \
  /opt/productivity-app/deployment/backup-production.sh
```

Schedule it daily. Production uses `/etc/cron.d/claritard-backup`:

```cron
17 3 * * * root PRODUCTIVITY_BACKUP_DIR=/opt/productivity-backups /opt/productivity-app/deployment/backup-production.sh >> /opt/productivity-backups/backup.log 2>&1
```

The script keeps the newest 14 timestamped backups of each kind
(`PRODUCTIVITY_BACKUP_KEEP` overrides this) and never deletes dumps it did not name.
Retention counts backups rather than days, so a stopped job never ages out the last good copy.

`deploy-production.sh` removes Docker images that no container uses before pulling a release,
and refuses to deploy with less than 3 GB free (`PRODUCTIVITY_MIN_FREE_DISK_GB`). Old image
tags otherwise accumulate until the disk fills, and PostgreSQL cannot finish crash recovery
on a full disk.

Copy all database dumps and `pomodoro-sounds-*.tar.gz` archives to a separate machine or object-storage bucket and periodically test a
restore. The VPS provider's snapshot/backup feature is useful as a second layer, but
should not be the only copy.

Always restore a Keycloak dump as a complete database. Never restore only realm/client
tables, and never exclude `databasechangelog` or `databasechangeloglock`; the schema
and those migration-ledger tables are one recovery unit. A dump created by
`backup-production.sh` includes all of them.

If deployment reports that schema tables exist without Keycloak migration history,
leave Keycloak stopped. Move the invalid database aside, create a clean database with
the same name, and restore one complete `keycloak-*.dump` made while the database was
healthy. Do not fabricate changelog rows or use Liquibase checksum overrides: the
ledger must come from the same snapshot as the schema and realm data.

## Updating the deployment

After merging a tested change to `master`, GitHub Actions automatically:

1. Runs backend verification and frontend lint/build.
2. Builds and publishes backend and edge images tagged with the commit SHA.
3. SSHes to the VPS, fetches that exact commit, and runs
   `deployment/deploy-production.sh <commit-sha>`.
4. Waits for the backend health check before bringing up the new edge image.

Use the workflow's `workflow_dispatch` action for a manual redeploy of the current
`master` commit. Keep the daily database dump and an off-server copy of those backups;
an image rollback cannot recover deleted or migrated data.
