#!/usr/bin/env bash
# Installs the .deb that `npm run package` left in release/, on this machine.
# Usage: ./install-local.sh   (asks for the sudo password; restart Menkar afterwards)
set -euo pipefail

root="$(cd "$(dirname "$0")" && pwd)"
# Reads the version without Node, from the two-space "version" line npm writes.
version="$(sed -n 's/^  "version": "\([0-9A-Za-z.+-]*\)",\{0,1\}$/\1/p' "$root/package.json")"
if [[ ! "$version" =~ ^[0-9][0-9A-Za-z.+-]*$ ]]; then
  echo "Could not read the version in $root/package.json; nothing was installed." >&2
  exit 1
fi
deb="$root/release/menkar_${version}_amd64.deb"

if [[ ! -f "$deb" ]]; then
  echo "No package of Menkar $version at $deb — run 'npm run package' first." >&2
  for other in "$root"/release/menkar_*_amd64.deb; do
    if [[ -f "$other" ]]; then echo "Not taken: $other (another version)" >&2; fi
  done
  exit 1
fi

new="$(dpkg-deb -f "$deb" Version)"
old="$(dpkg-query -W -f='${Version}' menkar 2>/dev/null || echo 'not installed')"
echo "Installed: $old"
echo "Package:   $new"

if [[ "$new" == "$old" ]]; then
  echo "That version is already installed."
  exit 0
fi

sudo apt install -y "$deb"
echo "Now installed: $(dpkg-query -W -f='${Version}' menkar). Restart Menkar to use it."
