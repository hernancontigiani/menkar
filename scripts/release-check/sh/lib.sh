# Shared by every host stage's script, fed before it to `bash -s`. The caller sets:
#   RC_VM       1 on the runner's VM, 0 in a dev container (no AppArmor, no sysctl of its own)
#   RC_SUDO     "sudo" where the stage runs as a user with sudo, empty where it runs as root
#   RC_AS_USER  the normal user the app runs as, empty for the current one
#   RC_PACKAGES the packages' folder; RC_WORK a folder shared with the caller
# A check is reported as one RC-CHECK line; the caller reads them, and any check a stage did not
# print reads as failed.
set -uo pipefail
export DEBIAN_FRONTEND=noninteractive
mkdir -p "$RC_WORK/logs"
# Inside a container root writes into a folder of the caller's: hand it back on the way out.
if [ -n "${RC_OWNER:-}" ]; then trap 'chown -R "$RC_OWNER" "$RC_WORK"' EXIT; fi

check() { printf 'RC-CHECK\t%s\t%s\t%s\n' "$1" "$2" "${3:-}"; }
pass() { check "$1" pass "${2:-}"; }
fail() { check "$1" fail "${2:-}"; }

# Runs the check only on the VM; in a dev container prints it as skipped and returns 1.
vm_only() {
  if [ "$RC_VM" = 1 ]; then return 0; fi
  check "$1" skipped "dev container"
  return 1
}

as_root() { if [ -n "$RC_SUDO" ]; then sudo "$@"; else "$@"; fi; }
as_user() { if [ -n "$RC_AS_USER" ]; then runuser -u "$RC_AS_USER" -- "$@"; else "$@"; fi; }
