#!/usr/bin/env bash
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 1

base=${1:-@{upstream\}}
log=$(mktemp)
trap 'rm -f "$log"' EXIT

git rev-parse --verify --quiet "$base^{commit}" >/dev/null || { echo "Unknown revision: $base" >&2; exit 2; }
if [ -n "$(git status --porcelain)" ]; then
  echo "note  uncommitted changes are checked too but will not be pushed:"
  git status --short
fi

touched() {
  { git diff --name-only "$base" --; git ls-files --others --exclude-standard; } |
    grep -vE '\.spec\.ts$|_test\.dart$|/test/|\.md$|mise\.toml$' | grep -qE "$1"
}

step() {
  local name=$1 start=$SECONDS
  shift
  if "$@" >"$log" 2>&1; then
    echo "ok    $name ($((SECONDS - start))s)"
  else
    echo "FAIL  $name ($((SECONDS - start))s)"
    tail -n 60 "$log"
    exit 1
  fi
}

smoke=
touched '^packages/sdk/' && step "sdk build" mise //:sdk:build

./misc/verify.sh "$base" || exit 1

if touched '^(server|native|packages/plugin-(sdk|core))/'; then
  step "server build" mise //server:build
  smoke=1
fi
if touched '^(web|packages/sdk)/'; then
  step "web build" mise //web:build
  smoke=1
fi
if [ -n "$smoke" ]; then
  [ -f server/dist/main.js ] || step "server build" mise //server:build
  [ -f web/build/index.html ] || step "web build" mise //web:build
  ./misc/smoke.sh || exit 1
fi
if touched '^(native|mobile/(android|pigeon|packages))/|^mobile/pubspec\.'; then
  step "apk build" mise //mobile:build:apk
fi

echo "ready to push"
