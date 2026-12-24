#!/usr/bin/env bash
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 1

if [ -z "${VERIFY_CAPPED:-}" ] && systemd-run --user --scope --quiet true 2>/dev/null; then
  VERIFY_CAPPED=1 exec systemd-run --user --scope --quiet -p MemoryMax=5G -p MemorySwapMax=0 \
    choom -n 900 -- "$0" "$@"
fi

types_only=
if [ "${1:-}" = --types ]; then
  types_only=1
  shift
fi
base=${1:-HEAD}
git rev-parse --verify --quiet "$base^{commit}" >/dev/null || { echo "Unknown revision: $base" >&2; exit 2; }
logs=$(mktemp -d)
trap 'rm -rf "$logs"' EXIT
eslint_cache=(--cache --cache-strategy content --cache-location node_modules/.cache/eslint-verify/)
names=()
pids=()
failed=0
started=$SECONDS

mapfile -t changed < <({ git diff --name-only --diff-filter=d "$base" --; git ls-files --others --exclude-standard; } | sort -u)

changed_in() {
  printf '%s\n' "${changed[@]}" | grep -E "^$1/$2" | sed "s|^$1/||"
}

check() {
  local name=$1 dir=$2
  shift 2
  (
    cd "$dir" && "$@"
    status=$?
    echo "$SECONDS" >"$logs/${#names[@]}.end"
    exit "$status"
  ) >"$logs/${#names[@]}" 2>&1 &
  names+=("$name")
  pids+=($!)
}

finish() {
  local i result
  for i in "${!pids[@]}"; do
    wait "${pids[$i]}" && result="ok  " || result=FAIL
    echo "$result  ${names[$i]} ($(($(<"$logs/$i.end") - started))s)"
    if [ "$result" = FAIL ]; then
      tail -n 60 "$logs/$i"
      failed=1
    fi
  done
  names=()
  pids=()
  started=$SECONDS
}

neighbour_specs() {
  local dir=$1 file spec
  shift
  for file in "$@"; do
    case $file in
      *.spec.ts) spec=$file ;;
      *) spec=${file%.*}.spec.ts ;;
    esac
    [[ $spec == src/* && -f $dir/$spec ]] && echo "$spec"
  done | sort -u
}

dart_tests() {
  local file
  for file in "$@"; do
    case $file in
      test/*_test.dart) echo "$file" ;;
      lib/*) (cd mobile && find test -name "$(basename "${file%.dart}")_test.dart") ;;
    esac
  done | sort -u
}

mapfile -t server < <(changed_in server '(src|test)/.*\.ts$')
mapfile -t web < <(changed_in web '(src|test)/.*\.(ts|svelte)$')
mapfile -t dart < <(changed_in mobile '(lib|test)/.*\.dart$')
mapfile -t pretty < <(printf '%s\n' "${changed[@]}" | grep -E '^i18n/.*\.json$')

if [ -n "$types_only" ]; then
  ((${#server[@]})) && check "server types" server node_modules/.bin/tsc --noEmit
  ((${#web[@]})) && check "web types" web node_modules/.bin/tsc --noEmit
  ((${#dart[@]})) && check "mobile analyze" mobile mise exec -- dart analyze --fatal-infos
  finish
  exit "$failed"
fi

if ((${#server[@]})); then
  mapfile -t specs < <(neighbour_specs server "${server[@]}")
  check "server types" server node_modules/.bin/tsc --noEmit
  check "server lint (${#server[@]} files)" server node_modules/.bin/eslint --quiet "${eslint_cache[@]}" "${server[@]}"
  check "server format" server node_modules/.bin/prettier --check "${server[@]}"
  ((${#specs[@]})) && check "server tests (${#specs[@]} files)" server node_modules/.bin/vitest --config test/vitest.config.mjs --run "${specs[@]}"
  finish
fi

if ((${#web[@]})); then
  mapfile -t specs < <(neighbour_specs web "${web[@]}")
  check "web types" web node_modules/.bin/tsc --noEmit
  check "web svelte" web node_modules/.bin/svelte-check --no-tsconfig --fail-on-warnings --compiler-warnings state_referenced_locally:ignore
  check "web lint (${#web[@]} files)" web node_modules/.bin/eslint --quiet "${eslint_cache[@]}" "${web[@]}"
  check "web format" web node_modules/.bin/prettier --check "${web[@]}"
  ((${#specs[@]})) && check "web tests (${#specs[@]} files)" web node_modules/.bin/vitest --run "${specs[@]}"
  finish
fi

if ((${#dart[@]})); then
  mapfile -t specs < <(dart_tests "${dart[@]}")
  check "mobile analyze" mobile mise exec -- dart analyze --fatal-infos
  ((${#specs[@]})) && check "mobile tests (${#specs[@]} files)" mobile mise exec -- flutter test --no-pub "${specs[@]}"
  finish
fi

if ((${#pretty[@]})); then
  check "i18n format" . node_modules/.bin/prettier --check "${pretty[@]}"
  finish
fi

if printf '%s\n' "${changed[@]}" | grep -qE '^server/src/(controllers|dtos)/.*\.ts$' &&
  ! printf '%s\n' "${changed[@]}" | grep -q '^open-api/immich-openapi-specs.json$'; then
  echo "note  controllers or DTOs changed, the API clients may need: mise //:open-api"
fi

((failed == 0)) && echo "done"
exit "$failed"
