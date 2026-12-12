#!/bin/sh
# Menkar.app/Contents/Resources/bin/menkar, reached through a link the person makes on their PATH.
# The commands that print and end run as plain Node, before Chromium starts, as on Linux (decision
# 1.220). Anything else is the app.
self=$(readlink -f "$0")
contents=$(dirname "$(dirname "$(dirname "$self")")")
binary="$contents/MacOS/menkar"
cli="$contents/Resources/app.asar/out/main/cli.js"

node() {
  ELECTRON_RUN_AS_NODE=1
  export ELECTRON_RUN_AS_NODE
  exec "$binary" "$cli" "$@"
}

# The options before the command, as the app reads them: switches starting with --, and -f.
leading=0
for arg in "$@"; do
  case "$arg" in
    --version) node --version ;;
    --*|-f) leading=$((leading + 1)) ;;
    *) break ;;
  esac
done

# The command after them; the app itself gets every argument as given.
command() {
  shift "$leading"
  case "${1-}" in
    --version|-v) node --version ;;
    usage) node "$@" ;;
    open) if [ "$#" -eq 1 ]; then node open; fi ;;
  esac
}
command "$@"
exec "$binary" "$@"
