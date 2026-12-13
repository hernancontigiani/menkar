#!/bin/bash
# The part of the day on the real Mac a script can do, run on the Mac after prepare.sh: what this
# Mac answers, the .dmg's contents, the installed app's signature, and the e2e specs that only a
# real Mac can settle. Each step writes its evidence under ~/real-mac/evidence/<step>/ and goes on
# when another failed; the exit code says whether any did. The specs open windows, so ec2-user must
# be logged in on the Mac's screen (through Screen Sharing) while they run.
#
# Usage: run.sh [step ...]   steps: facts package app reds packaged suite
#        (none: facts package app reds packaged; `suite` is the whole e2e suite, about an hour)
set -euo pipefail

ROOT="$HOME/real-mac"
APP=/Applications/Menkar.app

[ -d "$ROOT/menkar/node_modules" ] || { echo "run.sh: run prepare.sh first" >&2; exit 1; }
export PATH="$ROOT/node/bin:$PATH"
cd "$ROOT/menkar"

if [ $# -eq 0 ]; then set -- facts package app reds packaged; fi

failed=''
summary="$ROOT/evidence/summary.txt"
mkdir -p "$ROOT/evidence"
echo "== run.sh $*, $(date -u +%FT%TZ), menkar $(git rev-parse HEAD)" >>"$summary"

record() {
  local step="$1" outcome="$2"
  echo "$step: $outcome" | tee -a "$summary"
  if [ "$outcome" != passed ]; then failed="$failed $step"; fi
}

# A step's command, its output in <step>/output.txt; a failure is recorded, not fatal.
step() {
  local name="$1"
  shift
  local dir="$ROOT/evidence/$name"
  mkdir -p "$dir"
  if "$@" >"$dir/output.txt" 2>&1; then record "$name" passed; else record "$name" "failed ($?)"; fi
}

on_screen() {
  [ "$(stat -f %Su /dev/console)" = "$USER" ] && return 0
  echo "run.sh: $USER is not logged in on the screen; the specs cannot open windows" >&2
  return 1
}

app_signature() {
  [ -d "$APP" ] || { echo "no $APP: install it from the .dmg first (check DMG-1)"; return 1; }
  codesign -dv --verbose=4 "$APP"
  codesign --verify --deep --strict --verbose=2 "$APP"
  # Gatekeeper refuses an ad-hoc signature: its answer is the evidence, not the step's outcome.
  spctl --assess --type execute -vv "$APP" || true
  xattr -l "$APP"
}

# The specs a hosted Mac left red or could not settle, by name.
reds() {
  local out="$ROOT/evidence/reds"
  local status=0
  npx playwright test e2e/terminal.spec.ts --grep 'TRM-11|TRM-23' --output "$out/terminal" --reporter=line || status=1
  npx playwright test e2e/titlebar.spec.ts --grep 'LOOK-56' --output "$out/titlebar" --reporter=line || status=1
  npx playwright test e2e/scroll.spec.ts --grep 'TRM-59' --output "$out/scroll" --reporter=line || status=1
  npx playwright test e2e/ui-size.spec.ts e2e/work-view.spec.ts --output "$out/size" --reporter=line || status=1
  return "$status"
}

# What the package job runs on the app out of the .dmg, TRM-11 and TRM-23 included.
packaged() {
  [ -d "$APP" ] || { echo "no $APP: install it from the .dmg first (check DMG-1)"; return 1; }
  MENKAR_E2E_EXECUTABLE="$APP/Contents/MacOS/menkar" npx playwright test \
    e2e/version.spec.ts e2e/terminal.spec.ts e2e/hangup.spec.ts e2e/integrations.spec.ts \
    --output "$ROOT/evidence/packaged/test-results" --reporter=line
}

suite() {
  npx playwright test --output "$ROOT/evidence/suite/test-results" --reporter=line
}

export MENKAR_E2E_ISOLATED=1 MENKAR_E2E_WORKERS=1

for name in "$@"; do
  case "$name" in
    facts) step facts node scripts/macos-facts.mjs ;;
    package) step package node scripts/check-package-mac.mjs --record "$ROOT/evidence/package/listing" ;;
    app) step app app_signature ;;
    reds | packaged | suite)
      if on_screen; then
        mkdir -p "$ROOT/evidence/screen"
        swift scripts/macos-screen.swift >"$ROOT/evidence/screen/output.txt" 2>&1 || true
        step "$name" "$name"
      else
        record "$name" "not run: ec2-user is not on the screen"
      fi
      ;;
    *) echo "run.sh: unknown step $name" >&2; exit 2 ;;
  esac
done

if [ -n "$failed" ]; then
  echo "== failed:$failed (evidence in $ROOT/evidence)"
  exit 1
fi
echo "== all passed (evidence in $ROOT/evidence)"
