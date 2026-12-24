#!/usr/bin/env bash
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 1

if [ -z "${SMOKE_CAPPED:-}" ] && systemd-run --user --scope --quiet true 2>/dev/null; then
  SMOKE_CAPPED=1 exec systemd-run --user --scope --quiet -p MemoryMax=4G -p MemorySwapMax=0 \
    choom -n 900 -- "$0" "$@"
fi

postgres_image=ghcr.io/immich-app/postgres:14-vectorchord0.4.3-pgvectors0.2.0
redis_image=$(docker images --format '{{.ID}}' valkey/valkey | head -n 1)
redis_image=${redis_image:-valkey/valkey:9}
work=$(mktemp -d)
name=immich-smoke-$$
server_pid=

cleanup() {
  [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null && wait "$server_pid" 2>/dev/null
  docker rm --force --volumes "$name-db" "$name-redis" >/dev/null 2>&1
  rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

fail() {
  echo "FAIL  $1"
  tail -n 40 "$work/server.log" 2>/dev/null
  exit 1
}

wait_for() {
  local seconds=$1
  shift
  for ((i = 0; i < seconds * 2; i++)); do
    "$@" >/dev/null 2>&1 && return 0
    [ -n "$server_pid" ] && ! kill -0 "$server_pid" 2>/dev/null && return 1
    sleep 0.5
  done
  return 1
}

host_port() {
  docker port "$1" "$2" | head -n 1 | sed 's/.*://'
}

[ -f server/dist/main.js ] || fail "server is not built: mise //server:build"
[ -f web/build/index.html ] || fail "web is not built: mise //web:build"

docker run --detach --name "$name-db" --memory 1g --shm-size 128m --publish 127.0.0.1::5432 \
  --env POSTGRES_PASSWORD=postgres --env POSTGRES_DB=immich "$postgres_image" \
  postgres -c shared_preload_libraries=vchord.so -c fsync=off >/dev/null || fail "database container"
docker run --detach --name "$name-redis" --memory 256m --publish 127.0.0.1::6379 "$redis_image" >/dev/null ||
  fail "redis container"
wait_for 40 docker exec "$name-db" psql --host 127.0.0.1 --username postgres --dbname immich --command 'select 1' ||
  fail "database did not start"

mkdir -p "$work/build" "$work/media"
ln -s "$PWD/web/build" "$work/build/www"
mkdir "$work/build/geodata"
touch "$work/build/geodata/"{admin1CodesASCII.txt,admin2Codes.txt,cities500.txt,countryInfo.txt}
echo smoke >"$work/build/geodata/geodata-date.txt"
echo '{"type":"FeatureCollection","features":[{"properties":{"ADMIN":"Smoke","ADM0_A3":"SMK","TYPE":"Country"},"geometry":{"type":"Polygon","coordinates":[[[0,0],[0,1],[1,1],[0,0]]]}}]}' >"$work/build/geodata/ne_10m_admin_0_countries.geojson"
port=$(node -e "const s=require('node:net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
url=http://127.0.0.1:$port

env DB_URL="postgres://postgres:postgres@127.0.0.1:$(host_port "$name-db" 5432)/immich" \
  REDIS_HOSTNAME=127.0.0.1 REDIS_PORT="$(host_port "$name-redis" 6379)" \
  IMMICH_HOST=127.0.0.1 IMMICH_PORT="$port" IMMICH_BUILD_DATA="$work/build" IMMICH_MEDIA_LOCATION="$work/media" \
  NO_COLOR=1 node server/dist/main.js >"$work/server.log" 2>&1 &
server_pid=$!

wait_for 60 curl --fail --silent "$url/api/server/ping" || fail "server did not start"
wait_for 20 grep -q "Immich Microservices is running" "$work/server.log" || fail "background jobs did not start"
[ -n "${SMOKE_LOG:-}" ] && cp "$work/server.log" "$SMOKE_LOG"
wait_for 10 grep -qiE "no schema drift|SchemaDrift|schema drift detected" "$work/server.log"
grep -q "No schema drift detected" "$work/server.log" || fail "database schema and migrations differ"
echo "ok    server starts, migrates an empty database and runs jobs (${SECONDS}s)"

node misc/smoke-web.mjs "$url" || fail "web pages have errors"
kill -0 "$server_pid" 2>/dev/null || fail "server stopped while pages were open"
echo "ok    web pages open without errors (${SECONDS}s)"
