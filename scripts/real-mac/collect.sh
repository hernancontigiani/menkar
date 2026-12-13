#!/bin/bash
# The day on the real Mac, from this machine: `send` copies the scripts and a rehearsal's .dmg to the
# Mac's ~/real-mac, `fetch` brings its evidence back, and `teardown` runs teardown.sh there once the
# evidence is here. The host and the key are arguments: no address or key lives in the repository.
#
# Usage: collect.sh send     --host <address> --key <private key> --dmg <folder of packages-macos-*>
#        collect.sh fetch    --host <address> --key <private key> --to <new folder>
#        collect.sh teardown --host <address> --key <private key>
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"

command="${1:-}"
[ $# -gt 0 ] && shift
host=''
key=''
dmg=''
to=''
while [ $# -gt 0 ]; do
  case "$1" in
    --host) host="${2:-}"; shift 2 ;;
    --key) key="${2:-}"; shift 2 ;;
    --dmg) dmg="${2:-}"; shift 2 ;;
    --to) to="${2:-}"; shift 2 ;;
    *) echo "collect.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done

usage() {
  sed -n '/^# Usage:/,/^set /p' "$0" | sed '$d; s/^# \{0,1\}//' >&2
  exit 2
}
[ -n "$host" ] && [ -n "$key" ] || usage
[ -f "$key" ] || { echo "collect.sh: no key at $key" >&2; exit 1; }

# A new host's key is accepted the first time and held to afterwards.
SSH_OPTS=(-i "$key" -o StrictHostKeyChecking=accept-new -o BatchMode=yes)
target="ec2-user@$host"

case "$command" in
  send)
    [ -n "$dmg" ] || usage
    [ -f "$dmg/SHA256SUMS-macos" ] || { echo "collect.sh: no SHA256SUMS-macos in $dmg" >&2; exit 1; }
    ssh "${SSH_OPTS[@]}" "$target" 'mkdir -p real-mac/scripts real-mac/dmg'
    scp "${SSH_OPTS[@]}" "$HERE/prepare.sh" "$HERE/run.sh" "$target:real-mac/scripts/"
    scp "${SSH_OPTS[@]}" "$dmg"/*.dmg "$dmg/SHA256SUMS-macos" "$target:real-mac/dmg/"
    echo "sent: run   bash real-mac/scripts/prepare.sh --repo <url> --ref <ref>   on the Mac"
    ;;
  fetch)
    [ -n "$to" ] || usage
    [ ! -e "$to" ] || { echo "collect.sh: $to exists; name a new folder" >&2; exit 1; }
    mkdir -p "$to"
    scp "${SSH_OPTS[@]}" -r "$target:real-mac/evidence/." "$to/"
    echo "fetched into $to:"
    (cd "$to" && find . -maxdepth 2 | sort)
    [ ! -f "$to/summary.txt" ] || cat "$to/summary.txt"
    ;;
  teardown)
    ssh "${SSH_OPTS[@]}" "$target" 'bash -s' <"$HERE/teardown.sh"
    echo "The instance still runs and is still charged: terminate it, release the host after its"
    echo "24 hours, delete the key, and remove the host from known_hosts (ssh-keygen -R $host)."
    ;;
  *) usage ;;
esac
