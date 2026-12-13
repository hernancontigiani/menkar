#!/bin/bash
# Undoes the day on the rented Mac, streamed there by `collect.sh teardown` after the evidence is
# fetched: Menkar quit and removed with its folders, each agent logged out and removed with its
# folders and Keychain items, prepare.sh's block taken out of the rc file, and ~/real-mac deleted.
# Each part goes on when another fails, and what remains is listed at the end: terminating the
# instance is still the human's, and is what ends the charge.
set -euo pipefail

ROOT="$HOME/real-mac"
left=''

try() {
  if ! "$@" >/dev/null 2>&1; then left="$left
  not done: $*"; fi
}

# A logout reaches the agent's server, so it goes before its files.
try osascript -e 'quit app "Menkar"'
# An agent that is not installed has nothing to log out of.
logout() {
  if [ -x "$1" ]; then try "$@"; fi
}
logout "$HOME/.local/bin/claude" auth logout
for codex in "$ROOT"/agents/codex-*/bin/codex; do logout "$codex" logout; done
logout "$HOME/.local/bin/cursor-agent" logout

delete_keychain_item() {
  # Absent is fine: the item was only written if a login went to the Keychain.
  security delete-generic-password "$@" >/dev/null 2>&1 || true
  if security find-generic-password "$@" >/dev/null 2>&1; then left="$left
  Keychain item still there: $*"; fi
}
delete_keychain_item -s 'Claude Code-credentials'
delete_keychain_item -s 'Codex Auth'
for item in access-token refresh-token api-key bedrock-access-key bedrock-secret-key bedrock-session-token; do
  delete_keychain_item -s "cursor-$item" -a cursor-user
done

for rc in "$HOME/.zshrc" "$HOME/.bash_profile"; do
  [ -f "$rc" ] || continue
  kept="$(mktemp)"
  awk '/^# >>> menkar real-mac >>>$/ { skip = 1 } !skip { print } /^# <<< menkar real-mac <<<$/ { skip = 0 }' \
    "$rc" >"$kept"
  cat "$kept" >"$rc"
  rm -f "$kept"
done

rm -rf \
  /Applications/Menkar.app \
  "$HOME/Library/Application Support/menkar" "$HOME/Library/Caches/menkar" "$HOME/Menkar" \
  "$HOME/.local/bin/claude" "$HOME/.local/share/claude" "$HOME/.claude" "$HOME/.claude.json" \
  "$HOME/.codex" \
  "$HOME/.opencode" "$HOME/.local/share/opencode" "$HOME/.config/opencode" \
  "$HOME/.local/state/opencode" "$HOME/.cache/opencode" \
  "$HOME/.local/bin/cursor-agent" "$HOME/.local/bin/agent" "$HOME/.local/share/cursor-agent" \
  "$HOME/.cursor" "$HOME/.config/cursor" \
  "$ROOT"

for path in /Applications/Menkar.app "$HOME/.claude" "$HOME/.codex" "$HOME/.local/share/opencode" "$HOME/.cursor" "$ROOT"; do
  if [ -e "$path" ]; then left="$left
  still there: $path"; fi
done
# Lines an installer may have added on its own, for the human to read: prepare.sh adds only its block.
for rc in "$HOME/.zshrc" "$HOME/.bash_profile" "$HOME/.zprofile"; do
  if [ -f "$rc" ] && grep -n 'PATH' "$rc" >/dev/null; then left="$left
  PATH lines in $rc: $(grep -n 'PATH' "$rc" | tr '\n' ' ')"; fi
done

if [ -n "$left" ]; then
  echo "teardown: done, except:$left"
  exit 1
fi
echo "teardown: done; nothing of the day is left in $HOME"
