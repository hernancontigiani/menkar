#!/usr/bin/env bash
# Installs the Menkar Sandbox .deb on this machine, beside the daily Menkar, which it leaves as it is.
# Usage: ./sandbox-install.sh   (asks for the sudo password; no restart of Menkar is needed)
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
# Reads the version without Node, from the two-space "version" line npm writes.
version="$(sed -n 's/^  "version": "\([0-9A-Za-z.+-]*\)",\{0,1\}$/\1/p' "$root/package.json")"
if [[ ! "$version" =~ ^[0-9][0-9A-Za-z.+-]*$ ]]; then
  echo "Could not read the version in $root/package.json; nothing was installed." >&2
  exit 1
fi
# `npm run package:sandbox` writes release/sandbox/; a package built elsewhere is copied to release/.
deb=""
for candidate in "$root/release/sandbox/menkar-sandbox_${version}_amd64.deb" \
  "$root/release/menkar-sandbox_${version}_amd64.deb"; do
  if [[ -f "$candidate" && ( -z "$deb" || "$candidate" -nt "$deb" ) ]]; then
    deb="$candidate"
  fi
done

if [[ -z "$deb" ]]; then
  echo "No package of Menkar Sandbox $version in $root/release — run 'npm run package:sandbox' first." >&2
  for other in "$root"/release/sandbox/menkar-sandbox_*_amd64.deb "$root"/release/menkar-sandbox_*_amd64.deb; do
    if [[ -f "$other" ]]; then echo "Not taken: $other (another version)" >&2; fi
  done
  exit 1
fi

new="$(dpkg-deb -f "$deb" Version)"
old="$(dpkg-query -W -f='${Version}' menkar-sandbox 2>/dev/null || echo 'not installed')"
echo "Package file: $deb"
echo "Installed:    $old"
echo "Package:      $new"

if [[ "$new" == "$old" ]]; then
  echo "That version is already installed."
  exit 0
fi

sudo apt install -y "$deb"
echo "Now installed: menkar-sandbox $(dpkg-query -W -f='${Version}' menkar-sandbox)."
echo "Menkar, the daily one, is still $(dpkg-query -W -f='${Version}' menkar 2>/dev/null || echo 'not installed')."
echo "Open it from the launcher as \"Menkar Sandbox\"."
