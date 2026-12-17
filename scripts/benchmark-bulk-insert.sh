#!/usr/bin/env bash
# Bulk-insert benchmark for Meerkat DSA.
#
# Starts Meerkat on a brand-new SQLite database in bulk-insert mode, listening
# only for plaintext IDM (idm://localhost:4632). Times
# `create-test-dit --single --profile=root --accessPoint=idm://localhost:4632`
# and appends one row to benchmark-results/bulk-insert.csv.
#
# `seconds` is the wall-clock time of that create-test-dit process, including
# the tool's own 3 second pause after the administrator entry is created.
# Database migration and DSA startup happen before the timer starts.
#
# `entries` is the number of rows in the SQLite `Entry` table after seeding
# minus the number present once the DSA is up (the root DSE). That count is
# the entries the seed actually stored. Generated RDNs can collide, so it can
# sit a little under the number of add attempts.
#
# Loop bounds in apps/create-test-dit for --profile=root (seedUS):
#   9999 people under c=US,st=FL,l=HIL,l=Tampa,l=Westchase
#      (for i = 1; i < 10000)
#     99 people under c=US,st=FL,l=MAR,l=Ocala
#      (for i = 1; i < 100)
#      4 organizations under c=US,st=FL,l=MAR,l=Ocala
#      (for i = 1; i < 5)
#
# Successful adds are logged every CREATE_TEST_DIT_LOG_EVERY entries (100).
# Meerkat's log level is warning so per-operation debug lines are not written.
#
# Usage:
#   scripts/benchmark-bulk-insert.sh
# Environment:
#   SKIP_INSTALL=1   do not run npm ci when node_modules is missing
#   SKIP_BUILD=1     reuse dist/apps/meerkat and dist/apps/create-test-dit
#   BENCHMARK_NOTES  extra text appended to the notes column

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [[ -s "$NVM_DIR/nvm.sh" ]]; then
    set +u
    # shellcheck disable=SC1091
    . "$NVM_DIR/nvm.sh"
    nvm install
    nvm use
    set -u
    # Cloud Agent shells keep /exec-daemon/node (Node 22) ahead of nvm, and
    # `nvm which` follows that PATH entry. Meerkat needs the .nvmrc runtime.
    NVM_RC_VERSION="$(tr -d '[:space:]' <"$ROOT/.nvmrc")"
    export PATH="${NVM_DIR}/versions/node/v${NVM_RC_VERSION}/bin:${PATH}"
    hash -r
fi

NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [[ "$NODE_MAJOR" -lt 24 ]]; then
    echo "Meerkat requires Node.js >= 24 (this repo's .nvmrc). Current: $(node -v)" >&2
    exit 1
fi

if [[ "${SKIP_INSTALL:-0}" != "1" && ! -d node_modules ]]; then
    npm ci
fi

if [[ "${SKIP_BUILD:-0}" != "1" ]]; then
    npx prisma generate --schema=apps/meerkat/src/prisma/schema.prisma
    npx nx run meerkat:build
    npx nx run create-test-dit:build
fi

if [[ -f dist/apps/meerkat/main.mjs ]]; then
    MEERKAT_BIN="$ROOT/dist/apps/meerkat/main.mjs"
elif [[ -f dist/apps/meerkat/main.js ]]; then
    MEERKAT_BIN="$ROOT/dist/apps/meerkat/main.js"
else
    echo "Meerkat build output not found under dist/apps/meerkat." >&2
    exit 1
fi
SEED_BIN="$ROOT/dist/apps/create-test-dit/main.js"
if [[ ! -f "$SEED_BIN" ]]; then
    echo "create-test-dit build output not found at $SEED_BIN." >&2
    exit 1
fi

IDM_PORT=4632
LOG_EVERY=100
RESULTS="$ROOT/benchmark-results/bulk-insert.csv"
WORK="$ROOT/benchmark-results/work"
DB="$WORK/bulk-insert.db"
MEERKAT_LOG="$WORK/meerkat.log"
SEED_LOG="$WORK/create-test-dit.log"
mkdir -p "$WORK" "$(dirname "$RESULTS")"

# Do not connect to the IDM port. A TCP client that writes anything (including
# the newline from `echo >/dev/tcp/...`) is parsed as an IDM version byte.
# /proc/net/tcp state 0A is LISTEN. `ss` is not required.
port_listening() {
    local hex
    hex="$(printf '%04X' "$1")"
    awk -v hex="$hex" '
        NR > 1 && $4 == "0A" && $2 ~ ":" hex "$" { found = 1 }
        END { exit !found }
    ' /proc/net/tcp /proc/net/tcp6
}

if port_listening "$IDM_PORT"; then
    echo "Plaintext IDM port ${IDM_PORT} is already in use." >&2
    exit 1
fi

# Fresh database. Relative sqlite URLs are resolved from the repo root.
rm -f "$DB" "${DB}-wal" "${DB}-shm" "${DB}-journal"
export DATABASE_URL="file:${DB}"

echo "Applying migrations to ${DATABASE_URL}"
npx prisma migrate deploy --schema=apps/meerkat/src/prisma/schema.prisma

# dotenv does not override variables that are already set, including empty
# ones. Empty protocol ports keep those listeners off so the timed run is
# plaintext IDM only.
export MEERKAT_BULK_INSERT_MODE=1
export MEERKAT_IDM_PORT="$IDM_PORT"
export MEERKAT_IDMS_PORT=
export MEERKAT_LDAP_PORT=
export MEERKAT_LDAPS_PORT=
export MEERKAT_ITOT_PORT=
export MEERKAT_ITOTS_PORT=
export MEERKAT_WEB_ADMIN_PORT=
export MEERKAT_MY_ACCESS_POINT_NSAPS="idm://localhost:${IDM_PORT}"
export MEERKAT_LOG_LEVEL=warning
export MEERKAT_NO_COLOR=1
export NO_COLOR=1
export CREATE_TEST_DIT_LOG_EVERY="$LOG_EVERY"

MEERKAT_PID=""
stop_meerkat() {
    if [[ -n "${MEERKAT_PID}" ]] && kill -0 "$MEERKAT_PID" 2>/dev/null; then
        kill "$MEERKAT_PID" 2>/dev/null || true
        local _
        for _ in $(seq 1 100); do
            if ! kill -0 "$MEERKAT_PID" 2>/dev/null; then
                break
            fi
            sleep 0.1
        done
        if kill -0 "$MEERKAT_PID" 2>/dev/null; then
            kill -9 "$MEERKAT_PID" 2>/dev/null || true
        fi
        wait "$MEERKAT_PID" 2>/dev/null || true
    fi
    MEERKAT_PID=""
}
trap stop_meerkat EXIT

echo "Starting Meerkat (bulk insert, plaintext IDM :${IDM_PORT})"
node "$MEERKAT_BIN" start >"$MEERKAT_LOG" 2>&1 &
MEERKAT_PID=$!

ready=0
for _ in $(seq 1 180); do
    if ! kill -0 "$MEERKAT_PID" 2>/dev/null; then
        echo "Meerkat exited before plaintext IDM was listening. Log follows." >&2
        cat "$MEERKAT_LOG" >&2
        exit 1
    fi
    if port_listening "$IDM_PORT"; then
        ready=1
        break
    fi
    sleep 1
done
if [[ "$ready" -ne 1 ]]; then
    echo "Timed out waiting for plaintext IDM on port ${IDM_PORT}. Log follows." >&2
    cat "$MEERKAT_LOG" >&2
    exit 1
fi

bulk_ok=0
for _ in $(seq 1 50); do
    if grep -q "bulk insert mode" "$MEERKAT_LOG"; then
        bulk_ok=1
        break
    fi
    if ! kill -0 "$MEERKAT_PID" 2>/dev/null; then
        echo "Meerkat exited while confirming bulk insert mode. Log follows." >&2
        cat "$MEERKAT_LOG" >&2
        exit 1
    fi
    sleep 0.2
done
if [[ "$bulk_ok" -ne 1 ]]; then
    echo "Meerkat is listening, but the log never reported bulk insert mode." >&2
    cat "$MEERKAT_LOG" >&2
    exit 1
fi

count_entries() {
    local db=$1
    local attempt n
    for attempt in $(seq 1 30); do
        if n=$(sqlite3 -cmd '.timeout 5000' "$db" 'SELECT COUNT(*) FROM "Entry";' 2>/dev/null); then
            if [[ "$n" =~ ^[0-9]+$ ]]; then
                printf '%s\n' "$n"
                return 0
            fi
        fi
        sleep 0.2
    done
    echo "Could not count Entry rows in ${db}." >&2
    return 1
}

STARTUP_ROWS="$(count_entries "$DB")"
echo "Entry rows after startup: ${STARTUP_ROWS}"

echo "Seeding with create-test-dit (progress every ${LOG_EVERY} prepared or added entries)."
echo "The Westchase loop builds its arguments before the first add."
SEED_START_NS="$(date +%s%N)"
set +e
node "$SEED_BIN" \
    --single \
    --profile=root \
    --accessPoint="idm://localhost:${IDM_PORT}" \
    2>&1 | tee "$SEED_LOG"
SEED_STATUS=${PIPESTATUS[0]}
set -e
SEED_END_NS="$(date +%s%N)"
if [[ "$SEED_STATUS" -ne 0 ]]; then
    echo "create-test-dit exited ${SEED_STATUS}. Meerkat log: ${MEERKAT_LOG}" >&2
    exit "$SEED_STATUS"
fi

# Subtract in bash so the nanosecond timestamps are not rounded as floats.
ELAPSED_NS=$((SEED_END_NS - SEED_START_NS))
SECONDS_ELAPSED="$(awk -v ns="$ELAPSED_NS" 'BEGIN { printf "%.3f", ns / 1000000000 }')"

# Release the database before the final count so SQLite is not mid-write.
stop_meerkat
FINAL_ROWS="$(count_entries "$DB")"
ENTRIES_CREATED=$((FINAL_ROWS - STARTUP_ROWS))
if [[ "$ENTRIES_CREATED" -lt 0 ]]; then
    echo "Entry count went from ${STARTUP_ROWS} to ${FINAL_ROWS}." >&2
    exit 1
fi

GIT_COMMIT="$(git rev-parse HEAD)"
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    GIT_COMMIT="${GIT_COMMIT}-dirty"
fi
UNAME_S="$(uname -a)"
CPU_MODEL="$(awk -F: '/^model name/ { sub(/^[[:space:]]+/, "", $2); print $2; exit }' /proc/cpuinfo || true)"
if [[ -z "$CPU_MODEL" ]]; then
    CPU_MODEL="$(lscpu | awk -F: '/Model name/ { sub(/^[[:space:]]+/, "", $2); print $2; exit }')"
fi
CPU_COUNT="$(nproc)"
CPU="${CPU_COUNT} x ${CPU_MODEL}"
MEM_KB="$(awk '/^MemTotal:/ { print $2; exit }' /proc/meminfo)"
MEMORY="${MEM_KB} kB"
RECORDED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
NODE_VERSION="$(node -v)"

NOTES="recorded_at=${RECORDED_AT}; node=${NODE_VERSION}; plaintext IDM idm://localhost:${IDM_PORT}; MEERKAT_BULK_INSERT_MODE=1; only the IDM listener is enabled; MEERKAT_LOG_LEVEL=warning; CREATE_TEST_DIT_LOG_EVERY=${LOG_EVERY}; seconds is create-test-dit wall time for --single --profile=root; entries is SQLite Entry rows after seed (${FINAL_ROWS}) minus rows after startup (${STARTUP_ROWS}); Westchase people loop creates 9999 attempts under c=US,st=FL,l=HIL,l=Tampa,l=Westchase (i=1; i<10000); Ocala people loop creates 99 attempts under c=US,st=FL,l=MAR,l=Ocala (i=1; i<100); Ocala organization loop creates 4 attempts (i=1; i<5)"
if [[ -n "${BENCHMARK_NOTES:-}" ]]; then
    NOTES="${NOTES}; ${BENCHMARK_NOTES}"
fi

csv_quote() {
    local s=$1
    s=${s//\"/\"\"}
    printf '"%s"' "$s"
}

if [[ ! -s "$RESULTS" ]]; then
    printf '%s\n' 'seconds,entries,git_commit,uname,cpu,memory,notes' >"$RESULTS"
fi

{
    csv_quote "$SECONDS_ELAPSED"
    printf ','
    csv_quote "$ENTRIES_CREATED"
    printf ','
    csv_quote "$GIT_COMMIT"
    printf ','
    csv_quote "$UNAME_S"
    printf ','
    csv_quote "$CPU"
    printf ','
    csv_quote "$MEMORY"
    printf ','
    csv_quote "$NOTES"
    printf '\n'
} >>"$RESULTS"

echo "Appended ${RESULTS}"
echo "seconds=${SECONDS_ELAPSED} entries=${ENTRIES_CREATED} commit=${GIT_COMMIT}"
echo "cpu=${CPU}"
echo "memory=${MEMORY}"
echo "uname=${UNAME_S}"
