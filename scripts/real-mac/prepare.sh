#!/bin/bash
# Sets up the rented Mac for the day on the real Mac, run there as ec2-user over SSH, after
# `collect.sh send` has put the scripts and the .dmg in ~/real-mac. Node 22, the repository at a ref
# and its build, the four agents' CLIs at the versions Menkar is validated with, and Screen Sharing.
# Each download is checked against its publisher's sum. It writes ~/real-mac, the agents' own
# folders, one marked block in the login shell's rc file, and Screen Sharing's switch, which is its
# one sudo. It installs no app and logs in to nothing: the .dmg is installed by a person, from a
# browser, as the first check; the logins and ec2-user's password are the human's.
#
# Usage: prepare.sh --repo <git url> --ref <commit, branch or tag> [--skip-agents] [--skip-screen-sharing]
#
# macOS's /bin/bash is 3.2: no associative arrays, no mapfile, and an empty array trips `set -u`.
set -euo pipefail

ROOT="$HOME/real-mac"
NODE_LINE=22
MIN_MACOS=26
MIN_FREE_GB=20

# The versions each agent's descriptor names as validated; a test keeps them equal.
CLAUDE_VERSION=2.1.356
CODEX_VERSION=0.169.0
CODEX_SHA256=8a232260df7a12c5e83e0b4b7659e1c8d9259b41942517bc0068d8ab55c36461
OPENCODE_VERSION=2.5.1
OPENCODE_SHA256=f24bb17c7176a9064827b5098d953583aed4df89b01432ae99abfe3e6068e5ca
CURSOR_VERSION=2026.11.13-eacade1
CURSOR_SHA256=087220ccf1e124dcdf2753601422892042a45a2c577ef0ea25b8a5b0e47bb691

repo=''
ref=''
agents=1
screen=1
while [ $# -gt 0 ]; do
  case "$1" in
    --repo) repo="${2:-}"; shift 2 ;;
    --ref) ref="${2:-}"; shift 2 ;;
    --skip-agents) agents=0; shift ;;
    --skip-screen-sharing) screen=0; shift ;;
    *) echo "prepare.sh: unknown argument $1" >&2; exit 2 ;;
  esac
done
if [ -z "$repo" ] || [ -z "$ref" ]; then
  echo "usage: prepare.sh --repo <git url> --ref <ref> [--skip-agents] [--skip-screen-sharing]" >&2
  exit 2
fi

stop() {
  echo "prepare.sh: $*" >&2
  exit 1
}

# This Mac: macOS 26 or later on Apple silicon, not root, the compilers, and room for the build.
[ "$(uname -s)" = Darwin ] || stop "this is not a Mac"
[ "$(uname -m)" = arm64 ] || stop "this Mac is not Apple silicon"
[ "$(id -u)" != 0 ] || stop "run it as ec2-user, not as root"
major="$(sw_vers -productVersion | cut -d. -f1)"
[ "$major" -ge "$MIN_MACOS" ] || stop "macOS $(sw_vers -productVersion) is older than $MIN_MACOS"
xcode-select -p >/dev/null 2>&1 || stop "no Command Line Tools: the native modules cannot be built"
free_kb="$(df -k "$HOME" | awk 'NR == 2 { print $4 }')"
[ "$free_kb" -ge $((MIN_FREE_GB * 1024 * 1024)) ] ||
  stop "less than $MIN_FREE_GB GB free in $HOME: grow the volume and its APFS container first"
[ -f "$ROOT/dmg/SHA256SUMS-macos" ] || stop "no $ROOT/dmg/SHA256SUMS-macos: run collect.sh send first"

mkdir -p "$ROOT/evidence/prepare" "$ROOT/downloads" "$ROOT/agents"
exec > >(tee -a "$ROOT/evidence/prepare/log.txt") 2>&1
echo "== prepare.sh, $(date -u +%FT%TZ), macOS $(sw_vers -productVersion) ($(sw_vers -buildVersion))"

# The .dmg and its sums, as the release's job wrote them.
(cd "$ROOT/dmg" && shasum -a 256 --check --strict SHA256SUMS-macos)

# Node 22 from nodejs.org, checked against the release's SHASUMS256.txt.
node_base="https://nodejs.org/dist/latest-v$NODE_LINE.x"
curl -fsSL --retry 3 -o "$ROOT/downloads/SHASUMS256.txt" "$node_base/SHASUMS256.txt"
node_line="$(grep -E "  node-v$NODE_LINE\.[0-9]+\.[0-9]+-darwin-arm64\.tar\.gz\$" "$ROOT/downloads/SHASUMS256.txt")" ||
  stop "no darwin-arm64 tarball in Node's SHASUMS256.txt"
node_tarball="${node_line##* }"
curl -fsSL --retry 3 -o "$ROOT/downloads/$node_tarball" "$node_base/$node_tarball"
(cd "$ROOT/downloads" && echo "$node_line" | shasum -a 256 --check --strict)
rm -rf "$ROOT/node"
mkdir -p "$ROOT/node"
tar -xzf "$ROOT/downloads/$node_tarball" -C "$ROOT/node" --strip-components 1
export PATH="$ROOT/node/bin:$PATH"
echo "node $(node --version), npm $(npm --version)"

# The repository at the ref, built as the CI builds it.
if [ ! -d "$ROOT/menkar/.git" ]; then git clone "$repo" "$ROOT/menkar"; fi
git -C "$ROOT/menkar" fetch --tags origin
commit="$(git -C "$ROOT/menkar" rev-parse --verify --quiet "origin/$ref^{commit}" ||
  git -C "$ROOT/menkar" rev-parse --verify "$ref^{commit}")"
git -C "$ROOT/menkar" checkout --detach "$commit"
echo "menkar at $commit"
cd "$ROOT/menkar"
npm ci
node node_modules/electron/install.js
MENKAR_FLAVOR_BUILD=menkar npm run build

# check-package-mac reads the .dmg of the checkout's own version from release/.
version="$(node -p "require('./package.json').version")"
dmg="Menkar_${version}_arm64.dmg"
[ -f "$ROOT/dmg/$dmg" ] || stop "no $dmg in $ROOT/dmg: the .dmg is not of the ref's version $version"
mkdir -p release
cp "$ROOT/dmg/$dmg" "release/$dmg"

expect_version() {
  local expected="$1"
  shift
  local got
  got="$("$@" --version 2>&1 | head -n 1)"
  case "$got" in
    *"$expected"*) echo "$1: $got" | tee -a "$ROOT/evidence/prepare/versions.txt" ;;
    *) stop "$1 answers '$got', not $expected" ;;
  esac
}

install_claude() {
  # The documented installer; it checks the binary against the version's manifest itself. The
  # manifest is fetched again here and the installed file compared, and its signature read.
  curl -fsSL https://claude.ai/install.sh | bash -s "$CLAUDE_VERSION"
  local binary="$HOME/.local/share/claude/versions/$CLAUDE_VERSION"
  curl -fsSL --retry 3 -o "$ROOT/downloads/claude-manifest.json" \
    "https://downloads.claude.ai/claude-code-releases/$CLAUDE_VERSION/manifest.json"
  local want got
  want="$(node -p "require('$ROOT/downloads/claude-manifest.json').platforms['darwin-arm64'].checksum")"
  got="$(shasum -a 256 "$binary" | cut -d' ' -f1)"
  [ "$want" = "$got" ] || stop "Claude Code's binary is $got, its manifest says $want"
  codesign --verify --strict "$binary"
  # The Authority lines come only at -dvv.
  local signature
  signature="$(codesign -dvv "$binary" 2>&1)"
  case "$signature" in
    *"Authority=Developer ID Application: Anthropic"*) ;;
    *) stop "Claude Code's binary is not signed by Anthropic: $signature" ;;
  esac
  expect_version "$CLAUDE_VERSION" "$HOME/.local/bin/claude"
}

install_codex() {
  # The standalone package, the layout Menkar was validated with, against its pinned sum.
  local archive="$ROOT/downloads/codex-$CODEX_VERSION.tar.gz"
  local target="$ROOT/agents/codex-$CODEX_VERSION"
  curl -fsSL --retry 3 -o "$archive" \
    "https://github.com/openai/codex/releases/download/rust-v$CODEX_VERSION/codex-package-aarch64-apple-darwin.tar.gz"
  echo "$CODEX_SHA256  $archive" | shasum -a 256 --check --strict
  rm -rf "$target"
  mkdir -p "$target"
  tar -xzf "$archive" -C "$target"
  expect_version "codex-cli $CODEX_VERSION" "$target/bin/codex"
}

install_opencode() {
  # OpenCode 2 has no installer that checks a sum: the release's zip, against its pinned sum, into
  # the folder OpenCode's own installers use.
  local archive="$ROOT/downloads/opencode-$OPENCODE_VERSION.zip"
  curl -fsSL --retry 3 -o "$archive" \
    "https://github.com/anomalyco/opencode/releases/download/v$OPENCODE_VERSION/opencode-darwin-arm64.zip"
  echo "$OPENCODE_SHA256  $archive" | shasum -a 256 --check --strict
  mkdir -p "$HOME/.opencode/bin"
  unzip -o -q "$archive" opencode -d "$HOME/.opencode/bin"
  chmod 755 "$HOME/.opencode/bin/opencode"
  NO_COLOR=1 expect_version "v$OPENCODE_VERSION" "$HOME/.opencode/bin/opencode"
}

install_cursor() {
  # Cursor's installer names one version, today's, and checks nothing: its own steps, at the
  # validated version, against a pinned sum.
  local archive="$ROOT/downloads/cursor-agent-$CURSOR_VERSION.tar.gz"
  local target="$HOME/.local/share/cursor-agent/versions/$CURSOR_VERSION"
  curl -fsSL --retry 3 -o "$archive" \
    "https://downloads.cursor.com/lab/$CURSOR_VERSION/darwin/arm64/agent-cli-package.tar.gz"
  echo "$CURSOR_SHA256  $archive" | shasum -a 256 --check --strict
  rm -rf "$target"
  mkdir -p "$target" "$HOME/.local/bin"
  tar -xzf "$archive" -C "$target" --strip-components 1
  ln -sf "$target/cursor-agent" "$HOME/.local/bin/cursor-agent"
  ln -sf "$target/cursor-agent" "$HOME/.local/bin/agent"
  expect_version "$CURSOR_VERSION" "$HOME/.local/bin/cursor-agent"
}

# The login shell is what Menkar reads its PATH from when started from the Dock, so each agent's
# folder goes there, and Claude Code keeps the validated version instead of updating itself.
rc_block() {
  local shell rc kept
  shell="$(dscl . -read "/Users/$USER" UserShell | awk '{ print $2 }')"
  case "$shell" in
    */zsh) rc="$HOME/.zshrc" ;;
    *) rc="$HOME/.bash_profile" ;;
  esac
  touch "$rc"
  kept="$(mktemp)"
  awk '/^# >>> menkar real-mac >>>$/ { skip = 1 } !skip { print } /^# <<< menkar real-mac <<<$/ { skip = 0 }' \
    "$rc" >"$kept"
  {
    cat "$kept"
    echo '# >>> menkar real-mac >>>'
    echo "export PATH=\"\$HOME/.local/bin:\$HOME/.opencode/bin:$ROOT/agents/codex-$CODEX_VERSION/bin:\$PATH\""
    echo 'export DISABLE_UPDATES=1'
    echo '# <<< menkar real-mac <<<'
  } >"$rc"
  rm -f "$kept"
  echo "PATH and DISABLE_UPDATES in $rc"
}

screen_sharing() {
  sudo launchctl enable system/com.apple.screensharing
  sudo launchctl load -w /System/Library/LaunchDaemons/com.apple.screensharing.plist
}

if [ "$agents" = 1 ]; then
  : >"$ROOT/evidence/prepare/versions.txt"
  install_claude
  install_codex
  install_opencode
  install_cursor
  rc_block
fi

if [ "$screen" = 1 ]; then
  screen_sharing
  echo "Screen Sharing is on. The human sets ec2-user's password (sudo passwd ec2-user), then opens"
  echo "  ssh -i <key> -L 5900:localhost:5900 ec2-user@<host>   and   vnc://localhost:5900"
fi

echo "== prepared: menkar $commit, the .dmg $dmg staged in $ROOT/dmg"
