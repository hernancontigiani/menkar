# What the host stages need beside the package: a virtual display, a session bus, the launcher's
# runner (gtk-launch), a window finder, a screenshot tool, a headless Wayland compositor, and a
# normal user.
if ! { as_root apt-get update -q &&
  as_root apt-get install -y -q --no-install-recommends xvfb xauth x11-utils dbus dbus-x11 \
    xdotool libgtk-3-bin imagemagick weston ca-certificates; } >"$RC_WORK/logs/setup.log" 2>&1; then
  echo "setup: apt-get failed" >&2
  tail -n 30 "$RC_WORK/logs/setup.log" >&2
  exit 1
fi
if [ -n "$RC_AS_USER" ] && ! id "$RC_AS_USER" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "$RC_AS_USER"
fi
