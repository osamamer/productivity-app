#!/usr/bin/env bash
set -Eeuo pipefail

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
project_dir=$(cd -- "${script_dir}/.." && pwd)
env_file=${PRODUCTIVITY_ENV_FILE:-${project_dir}/.env}
compose_file=${PRODUCTIVITY_COMPOSE_FILE:-${project_dir}/deployment/docker-compose.production.yml}
state_file=${PRODUCTIVITY_DEPLOYMENT_STATE_FILE:-${project_dir}/.last-deployed-image-tag}
image_tag=${1:-${IMAGE_TAG:-latest}}

if [[ ! "${image_tag}" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$ ]]; then
  echo "Invalid image tag: ${image_tag}" >&2
  exit 2
fi

if [[ ! -r "${env_file}" ]]; then
  echo "Missing or unreadable environment file: ${env_file}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${env_file}"
set +a

: "${POSTGRES_USER:?POSTGRES_USER must be set in ${env_file}}"
: "${POSTGRES_DB:?POSTGRES_DB must be set in ${env_file}}"
: "${KEYCLOAK_DB:?KEYCLOAK_DB must be set in ${env_file}}"
: "${MONITORING_DB_PASSWORD:?MONITORING_DB_PASSWORD must be set in ${env_file}}"

# Lets the dashboard's netdata user read the Docker socket to name containers.
DOCKER_GID=$(stat -c %g /var/run/docker.sock)
export DOCKER_GID

compose=(docker compose --env-file "${env_file}" -f "${compose_file}" -p productivity-app)

export IMAGE_TAG="${image_tag}"
"${compose[@]}" config >/dev/null

previous_tag=""
if [[ -r "${state_file}" ]]; then
  IFS= read -r previous_tag < "${state_file}" || true
fi

wait_for_postgres() {
  local deadline=$((SECONDS + 60))

  while (( SECONDS < deadline )); do
    if "${compose[@]}" exec -T postgres pg_isready \
      --username "${POSTGRES_USER}" \
      --dbname "${KEYCLOAK_DB}" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done

  echo "PostgreSQL did not become ready for the Keycloak database." >&2
  "${compose[@]}" logs --tail=100 postgres >&2 || true
  return 1
}

verify_keycloak_schema() {
  local table_count client_exists realm_exists changelog_exists changelog_lock_exists keycloak_change_count

  table_count=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${KEYCLOAK_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select count(*) from pg_tables where schemaname = 'public';" | tr -d '[:space:]') || return 1

  if [[ "${table_count}" == "0" ]]; then
    echo "The Keycloak database is empty; Keycloak will initialize it."
    return 0
  fi

  client_exists=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${KEYCLOAK_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select to_regclass('public.client') is not null;" | tr -d '[:space:]') || return 1
  realm_exists=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${KEYCLOAK_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select to_regclass('public.realm') is not null;" | tr -d '[:space:]') || return 1
  changelog_exists=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${KEYCLOAK_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select to_regclass('public.databasechangelog') is not null;" | tr -d '[:space:]') || return 1
  changelog_lock_exists=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${KEYCLOAK_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select to_regclass('public.databasechangeloglock') is not null;" | tr -d '[:space:]') || return 1

  if [[ "${client_exists}" != "t" || "${realm_exists}" != "t" || "${changelog_exists}" != "t" || "${changelog_lock_exists}" != "t" ]]; then
    echo "Refusing to start Keycloak: ${KEYCLOAK_DB} contains ${table_count} public tables but is not a complete Keycloak schema." >&2
    echo "Restore the entire Keycloak database, including databasechangelog and databasechangeloglock, from one matching backup." >&2
    return 1
  fi

  keycloak_change_count=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${KEYCLOAK_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select count(*) from public.databasechangelog where filename like 'META-INF/%';" | tr -d '[:space:]') || return 1

  if [[ ! "${keycloak_change_count}" =~ ^[0-9]+$ || "${keycloak_change_count}" == "0" ]]; then
    echo "Refusing to start Keycloak: schema tables exist, but ${KEYCLOAK_DB}.public.databasechangelog has no Keycloak migration history." >&2
    echo "This is the unsafe partial-restore state that causes 'relation client already exists'." >&2
    return 1
  fi

  echo "Keycloak schema preflight passed with ${keycloak_change_count} recorded migrations."
}

wait_for_keycloak() {
  local deadline=$((SECONDS + 300))
  local container_id health

  while (( SECONDS < deadline )); do
    container_id=$("${compose[@]}" ps -q keycloak 2>/dev/null || true)
    if [[ -n "${container_id}" ]]; then
      health=$(docker inspect --format '{{.State.Health.Status}}' "${container_id}" 2>/dev/null || true)
      case "${health}" in
        healthy)
          return 0
          ;;
        unhealthy)
          break
          ;;
      esac
    fi
    sleep 5
  done

  echo "Keycloak did not become healthy." >&2
  "${compose[@]}" logs --tail=100 keycloak >&2 || true
  return 1
}

configure_mobile_sign_in() {
  local realm=${KEYCLOAK_REALM:-productivity-app}
  local admin_realm=${KEYCLOAK_ADMIN_REALM:-master}
  local client_name=${KEYCLOAK_CLIENT_ID:-productivity-app-frontend}
  local client_id offline_scope_id

  echo "Applying the mobile sign-in configuration..."
  for attempt in {1..10}; do
    if "${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh config credentials \
      --server http://localhost:8080/auth \
      --realm "${admin_realm}" \
      --user "${KEYCLOAK_ADMIN_USER}" \
      --password "${KEYCLOAK_ADMIN_PASSWORD}" >/dev/null 2>&1 \
      && "${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh update "realms/${realm}" \
        -s rememberMe=true \
        -s accessTokenLifespan=300 \
        -s ssoSessionIdleTimeout=2592000 \
        -s ssoSessionMaxLifespan=31536000 \
        -s ssoSessionIdleTimeoutRememberMe=2592000 \
        -s ssoSessionMaxLifespanRememberMe=31536000 \
        -s clientSessionIdleTimeout=2592000 \
        -s clientSessionMaxLifespan=31536000 \
        -s offlineSessionIdleTimeout=2592000 \
        -s offlineSessionMaxLifespanEnabled=true \
        -s offlineSessionMaxLifespan=31536000 \
        -s clientOfflineSessionIdleTimeout=2592000 \
        -s clientOfflineSessionMaxLifespan=31536000 \
        -s attributes.frontendUrl="https://${AUTH_DOMAIN}" >/dev/null 2>&1 \
      && client_id=$("${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh get clients \
        -r "${realm}" \
        -q "clientId=${client_name}" \
        --fields id \
        --format csv \
        --noquotes 2>/dev/null | tr -d '\r' | tail -n 1) \
      && [[ -n "${client_id}" ]]; then
      "${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh update "clients/${client_id}" \
        -r "${realm}" \
        -s directAccessGrantsEnabled=true >/dev/null
      allow_desktop_web_origin "${realm}" "${client_id}"
      offline_scope_id=$(
        "${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh get client-scopes \
          -r "${realm}" \
          -q name=offline_access \
          --fields id \
          --format csv \
          --noquotes 2>/dev/null | tr -d '\r' | tail -n 1
      )
      if [[ -n "${offline_scope_id}" ]]; then
        "${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh update \
          "clients/${client_id}/optional-client-scopes/${offline_scope_id}" \
          -r "${realm}" >/dev/null
      else
        echo "The Keycloak offline_access scope was not found; mobile sessions may expire with the SSO session." >&2
      fi
      return 0
    fi

    sleep 2
  done

  echo "The mobile sign-in client ${client_name} was not found; configure it before using mobile sign-in." >&2
  return 0
}

# The Linux desktop app's cloud mode serves the web app from claritard://app and signs in with
# a cross-origin token request, so Keycloak must send CORS headers for that origin. Existing web
# origins are kept.
allow_desktop_web_origin() {
  local realm=$1 client_id=$2
  local desktop_origin="claritard://app"
  local current origins

  current=$("${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh get "clients/${client_id}" \
    -r "${realm}" --fields webOrigins 2>/dev/null | tr -d '\r') || {
    echo "Could not read the Keycloak web origins; the desktop app may not be able to sign in." >&2
    return 0
  }
  if grep -Fq "\"${desktop_origin}\"" <<<"${current}"; then
    return 0
  fi

  origins=$(grep -o '"[^"]*"' <<<"${current}" | grep -v '^"webOrigins"$' | paste -sd, -)
  origins="[${origins:+${origins},}\"${desktop_origin}\"]"
  if "${compose[@]}" exec -T keycloak /opt/keycloak/bin/kcadm.sh update "clients/${client_id}" \
    -r "${realm}" -s "webOrigins=${origins}" >/dev/null; then
    echo "Allowed the desktop app origin ${desktop_origin} in Keycloak."
  else
    echo "Could not allow ${desktop_origin} in Keycloak; the desktop app may not be able to sign in." >&2
  fi
}

verify_keycloak_issuer() {
  local realm=${KEYCLOAK_REALM:-productivity-app}
  local expected_issuer="https://${AUTH_DOMAIN}/realms/${realm}"
  local discovery

  discovery=$("${compose[@]}" run --rm --no-deps --entrypoint curl backend \
    -fsS "http://keycloak:8080/auth/realms/${realm}/.well-known/openid-configuration") || {
    echo "Could not read Keycloak's OpenID discovery document." >&2
    return 1
  }

  if ! grep -Fq "\"issuer\":\"${expected_issuer}\"" <<<"${discovery}"; then
    echo "Refusing to start the backend: Keycloak is not advertising the configured issuer ${expected_issuer}." >&2
    return 1
  fi

  echo "Keycloak issuer matches the backend configuration."
}

# A backend container killed mid-migration (for example, by a healthcheck timeout or rollback)
# leaves Liquibase's databasechangeloglock row locked, blocking every subsequent deploy.
# Because this function runs only after stopping the sole backend container, any remaining lock
# is guaranteed to be stale.
clear_stale_liquibase_lock() {
  local lock_table_exists locked_info

  lock_table_exists=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${POSTGRES_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select to_regclass('public.databasechangeloglock') is not null;" | tr -d '[:space:]') || return 1

  if [[ "${lock_table_exists}" != "t" ]]; then
    return 0
  fi

  locked_info=$("${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${POSTGRES_DB}" \
    --tuples-only \
    --no-align \
    --set=ON_ERROR_STOP=1 \
    --command "select coalesce(lockedby, 'unknown') || ' since ' || coalesce(lockgranted::text, 'unknown') from public.databasechangeloglock where locked = true limit 1;") || return 1

  if [[ -n "${locked_info}" ]]; then
    echo "Clearing stale Liquibase changelog lock (${locked_info})..."
    "${compose[@]}" exec -T postgres psql \
      --username "${POSTGRES_USER}" \
      --dbname "${POSTGRES_DB}" \
      --set=ON_ERROR_STOP=1 \
      --command "update public.databasechangeloglock set locked = false, lockgranted = null, lockedby = null where locked = true;" >/dev/null || return 1
  fi
}

wait_for_backend() {
  local deadline=$((SECONDS + 300))
  local container_id health

  while (( SECONDS < deadline )); do
    container_id=$("${compose[@]}" ps -q backend 2>/dev/null || true)
    if [[ -n "${container_id}" ]]; then
      health=$(docker inspect --format '{{.State.Health.Status}}' "${container_id}" 2>/dev/null || true)
      case "${health}" in
        healthy)
          return 0
          ;;
        unhealthy)
          break
          ;;
      esac
    fi
    sleep 5
  done

  echo "Backend did not become healthy for image tag ${IMAGE_TAG}." >&2
  "${compose[@]}" logs --tail=100 backend >&2 || true
  return 1
}

wait_for_edge() {
  local deadline=$((SECONDS + 60))
  local container_id state

  while (( SECONDS < deadline )); do
    container_id=$("${compose[@]}" ps -q edge 2>/dev/null || true)
    if [[ -n "${container_id}" ]]; then
      state=$(docker inspect --format '{{.State.Status}}' "${container_id}" 2>/dev/null || true)
      case "${state}" in
        running)
          return 0
          ;;
        exited|dead)
          break
          ;;
      esac
    fi
    sleep 2
  done

  echo "Caddy edge did not stay running for image tag ${IMAGE_TAG}." >&2
  "${compose[@]}" logs --tail=100 edge >&2 || true
  return 1
}

# Every deploy pulls new image tags and nothing else removes the old ones. On 2026-11-16
# that filled the disk mid-deploy and PostgreSQL could not complete crash recovery.
# Images used by any container (running or stopped) are kept, so the current release
# stays available for rollback. Volumes are never touched.
remove_unused_images() {
  echo "Removing Docker images and build cache no container uses..."
  docker image prune --all --force >/dev/null || echo "Could not prune unused images." >&2
  docker builder prune --all --force >/dev/null || echo "Could not prune the build cache." >&2
}

require_free_disk() {
  local minimum_kb=$((${PRODUCTIVITY_MIN_FREE_DISK_GB:-3} * 1024 * 1024))
  local docker_root available_kb
  docker_root=$(docker info --format '{{.DockerRootDir}}')
  available_kb=$(df --output=avail -k "${docker_root}" | tail -n 1 | tr -d '[:space:]')

  if (( available_kb < minimum_kb )); then
    echo "Refusing to deploy: only $((available_kb / 1024)) MB free under ${docker_root}." >&2
    echo "PostgreSQL cannot recover from a crash without free space; free disk space first." >&2
    return 1
  fi
}

# pg_monitor can read statistics and sizes but no table contents.
ensure_monitoring_role() {
  "${compose[@]}" exec -T postgres psql \
    --username "${POSTGRES_USER}" \
    --dbname "${POSTGRES_DB}" \
    --set=ON_ERROR_STOP=1 \
    --set=password="${MONITORING_DB_PASSWORD}" >/dev/null <<'SQL'
set client_min_messages = warning;
select format('create role netdata login password %L', :'password')
where not exists (select from pg_roles where rolname = 'netdata') \gexec
select format('alter role netdata login password %L', :'password') \gexec
grant pg_monitor to netdata;
SQL
}

# The dashboard is not part of the app's health: a failure here is reported but never
# fails the deploy or triggers a rollback.
start_monitor() {
  echo "Starting the server dashboard..."
  if ensure_monitoring_role \
    && "${compose[@]}" pull monitor \
    && "${compose[@]}" up -d --no-build monitor; then
    echo "Server dashboard is running at https://${APP_DOMAIN}/monitor/."
  else
    echo "The server dashboard could not start; the application is unaffected." >&2
  fi
}

remove_unused_images
require_free_disk

rollout() {
  local tag=$1
  export IMAGE_TAG="${tag}"

  echo "Pulling production images with tag ${IMAGE_TAG}..."
  "${compose[@]}" pull backend edge || return 1

  echo "Ensuring PostgreSQL is running..."
  "${compose[@]}" up -d --no-build postgres || return 1
  wait_for_postgres || return 1

  echo "Validating the Keycloak database before startup..."
  verify_keycloak_schema || return 1

  echo "Starting the pinned Keycloak service..."
  "${compose[@]}" up -d --no-build keycloak || return 1
  wait_for_keycloak || return 1
  configure_mobile_sign_in || return 1
  verify_keycloak_issuer || return 1

  echo "Starting backend ${IMAGE_TAG}..."
  "${compose[@]}" stop backend || return 1
  clear_stale_liquibase_lock || return 1
  "${compose[@]}" up -d --no-build backend || return 1
  wait_for_backend || return 1

  echo "Starting edge ${IMAGE_TAG}..."
  "${compose[@]}" up -d --no-build edge || return 1
  wait_for_edge || return 1
}

if rollout "${image_tag}"; then
  printf '%s\n' "${image_tag}" > "${state_file}"
  echo "Production deployment is healthy at ${image_tag}."
  start_monitor
  exit 0
fi

if [[ -n "${previous_tag}" && "${previous_tag}" != "${image_tag}" ]]; then
  echo "The new image failed health checks; restoring containers at ${previous_tag}." >&2
  if rollout "${previous_tag}"; then
    printf '%s\n' "${previous_tag}" > "${state_file}"
    echo "Container rollback completed. Database migrations, if any, were not rolled back." >&2
  else
    echo "Container rollback failed; inspect the production stack immediately." >&2
  fi
fi

exit 1
