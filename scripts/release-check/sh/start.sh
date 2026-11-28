# Stage start: the installed app started from its launcher, as a normal user with a fresh HOME, on a
# virtual display and a session bus. It leaves for the caller each Menkar process's cmdline and
# status (whether the sandbox is on is judged there), a screenshot and the app's log.
WAIT_SHOWN=60
WAIT_EXIT=10

user_tmp() { as_user mktemp -d "/tmp/menkar-$1-XXXXXX"; }

home="$(user_tmp start)"
echo "$home" >"$RC_WORK/start-home"
mkdir -p "$RC_WORK/procs" "$RC_WORK/shots"
chmod 777 "$RC_WORK/procs" "$RC_WORK/shots" "$RC_WORK/logs"

# Each Menkar process: the main (the binary's own, whose parent is not one), then every descendant
# by PPid. A sandboxed child's exe link is unreadable from outside its namespace; its status is not.
cat >"$RC_WORK/menkar-procs.sh" <<'PROCS'
main=""
for dir in /proc/[0-9]*; do
  [ "$(readlink "$dir/exe" 2>/dev/null)" = /opt/Menkar/menkar ] || continue
  parent="$(sed -n 's/^PPid:[[:space:]]*//p' "$dir/status" 2>/dev/null)"
  if [ "$(readlink "/proc/$parent/exe" 2>/dev/null)" != /opt/Menkar/menkar ]; then main="${dir#/proc/}"; fi
done
[ -n "$main" ] || exit 0
echo "main $main"
echo "$main"
wanted=" $main "
grew=1
while [ "$grew" = 1 ]; do
  grew=0
  for dir in /proc/[0-9]*; do
    pid="${dir#/proc/}"
    case "$wanted" in *" $pid "*) continue ;; esac
    parent="$(sed -n 's/^PPid:[[:space:]]*//p' "$dir/status" 2>/dev/null)"
    case "$wanted" in *" $parent "*) wanted="$wanted$pid "; echo "$pid"; grew=1 ;; esac
  done
done
PROCS

cat >"$RC_WORK/start-inner.sh" <<'INNER'
set -u
log="$XDG_CACHE_HOME/menkar/menkar.log"
result() { printf '%s\t%s\n' "$1" "$2" >>"$RC_WORK/start-results"; }
gtk-launch menkar >"$RC_WORK/logs/start-gtk-launch.log" 2>&1
end=$((SECONDS + WAIT_SHOWN))
until grep -q 'first_window_shown=' "$log" 2>/dev/null || [ "$SECONDS" -ge "$end" ]; do sleep 0.5; done
if grep -q 'first_window_shown=' "$log" 2>/dev/null; then result shown yes; else result shown no; fi
# The window maps a moment after the log line.
end=$((SECONDS + 10))
until xdotool search --onlyvisible --class menkar >/dev/null 2>&1 || [ "$SECONDS" -ge "$end" ]; do sleep 0.5; done
result visible "$(xdotool search --onlyvisible --class menkar 2>/dev/null | head -n 1)"
sleep 2
import -window root "$RC_WORK/shots/first-start.png" 2>>"$RC_WORK/logs/start-screenshot.log"
bash "$RC_WORK/menkar-procs.sh" >"$RC_WORK/procs/list"
main="$(awk '$1 == "main" { print $2 }' "$RC_WORK/procs/list")"
for pid in $(grep -v '^main' "$RC_WORK/procs/list"); do
  cat "/proc/$pid/cmdline" >"$RC_WORK/procs/$pid.cmdline" 2>/dev/null
  cat "/proc/$pid/status" >"$RC_WORK/procs/$pid.status" 2>/dev/null
  printf '%s %s\n' "$pid" "$(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null | cut -c1-400)" \
    >>"$RC_WORK/logs/start-procs.txt"
done
if [ -z "$main" ]; then result exit "no main process"; exit 0; fi
kill -TERM "$main"
end=$((SECONDS + WAIT_EXIT))
while [ -d "/proc/$main" ] && [ "$SECONDS" -lt "$end" ]; do sleep 0.2; done
if [ -d "/proc/$main" ]; then
  # What held the quit, if it shows: a dialog, a window left.
  import -window root "$RC_WORK/shots/after-sigterm.png" 2>>"$RC_WORK/logs/start-screenshot.log"
  kill -KILL "$main"
  result exit "still running ${WAIT_EXIT} s after SIGTERM; killed"
else
  result exit ok
fi
cp "$log" "$RC_WORK/logs/start-menkar.log" 2>/dev/null
INNER

: >"$RC_WORK/start-results"
chmod 666 "$RC_WORK/start-results"
as_user env -u WAYLAND_DISPLAY -u DISPLAY HOME="$home" XDG_CONFIG_HOME="$home/.config" \
  XDG_CACHE_HOME="$home/.cache" XDG_DATA_HOME="$home/.local/share" RC_WORK="$RC_WORK" \
  WAIT_SHOWN="$WAIT_SHOWN" WAIT_EXIT="$WAIT_EXIT" \
  xvfb-run -a -s '-screen 0 1440x900x24' dbus-run-session -- bash "$RC_WORK/start-inner.sh" \
  >"$RC_WORK/logs/start-session.log" 2>&1

value() { awk -F '\t' -v key="$1" '$1 == key { print $2 }' "$RC_WORK/start-results"; }
if [ "$(value shown)" = yes ]; then
  pass start.window-shown "first_window_shown= in the log"
else
  fail start.window-shown "no first_window_shown= within ${WAIT_SHOWN} s: logs/start-menkar.log"
fi
if [ -n "$(value visible)" ]; then
  pass start.window-visible "window $(value visible)"
else
  fail start.window-visible "xdotool finds no visible menkar window"
fi
if [ -s "$RC_WORK/shots/first-start.png" ]; then pass start.screenshot; else fail start.screenshot "no screenshot"; fi
if [ "$(value exit)" = ok ]; then pass start.exit "exited after SIGTERM"; else fail start.exit "$(value exit)"; fi

# Ubuntu's default session is Wayland: the same launcher under a headless compositor, no X display.
if vm_only start.wayland-window; then
  whome="$(user_tmp wayland)"
  runtime="$(user_tmp runtime)"
  as_root chmod 700 "$runtime"
  cat >"$RC_WORK/wayland-inner.sh" <<'WAYLAND'
set -u
# The default renderer of the headless backend draws nothing, so no window would ever be shown.
weston --backend=headless --renderer=pixman --socket=rc-wayland >"$RC_WORK/logs/start-weston.log" 2>&1 &
weston=$!
end=$((SECONDS + 10))
until [ -S "$XDG_RUNTIME_DIR/rc-wayland" ] || [ "$SECONDS" -ge "$end" ]; do sleep 0.2; done
export WAYLAND_DISPLAY=rc-wayland XDG_SESSION_TYPE=wayland
gtk-launch menkar >"$RC_WORK/logs/start-wayland-launch.log" 2>&1
log="$XDG_CACHE_HOME/menkar/menkar.log"
end=$((SECONDS + WAIT_SHOWN))
until grep -q 'first_window_shown=' "$log" 2>/dev/null || [ "$SECONDS" -ge "$end" ]; do sleep 0.5; done
bash "$RC_WORK/menkar-procs.sh" >"$RC_WORK/procs/wayland-list"
main="$(awk '$1 == "main" { print $2 }' "$RC_WORK/procs/wayland-list")"
shown=no
grep -q 'first_window_shown=' "$log" 2>/dev/null && shown=yes
flags=""
for pid in $(grep -v '^main' "$RC_WORK/procs/wayland-list"); do
  flags="$flags $(tr '\0' ' ' <"/proc/$pid/cmdline" 2>/dev/null)"
done
case "$flags" in *--no-sandbox*) sandbox=no ;; *) sandbox=yes ;; esac
printf 'shown\t%s\nsandbox\t%s\n' "$shown" "$sandbox" >"$RC_WORK/wayland-results"
[ -n "$main" ] && kill -TERM "$main"
end=$((SECONDS + WAIT_EXIT))
while [ -n "$main" ] && [ -d "/proc/$main" ] && [ "$SECONDS" -lt "$end" ]; do sleep 0.2; done
[ -n "$main" ] && [ -d "/proc/$main" ] && kill -KILL "$main"
kill "$weston"
cp "$log" "$RC_WORK/logs/start-wayland-menkar.log" 2>/dev/null
WAYLAND
  : >"$RC_WORK/wayland-results"
  chmod 666 "$RC_WORK/wayland-results"
  as_user env -u DISPLAY -u WAYLAND_DISPLAY HOME="$whome" XDG_CONFIG_HOME="$whome/.config" \
    XDG_CACHE_HOME="$whome/.cache" XDG_DATA_HOME="$whome/.local/share" \
    XDG_RUNTIME_DIR="$runtime" RC_WORK="$RC_WORK" WAIT_SHOWN="$WAIT_SHOWN" WAIT_EXIT="$WAIT_EXIT" \
    dbus-run-session -- bash "$RC_WORK/wayland-inner.sh" >"$RC_WORK/logs/start-wayland-session.log" 2>&1
  shown="$(awk -F '\t' '$1 == "shown" { print $2 }' "$RC_WORK/wayland-results")"
  sandbox="$(awk -F '\t' '$1 == "sandbox" { print $2 }' "$RC_WORK/wayland-results")"
  if [ "$shown" = yes ] && [ "$sandbox" = yes ]; then
    pass start.wayland-window "shown under weston, no --no-sandbox"
  else
    fail start.wayland-window "shown=$shown sandbox=$sandbox: logs/start-wayland-menkar.log"
  fi
fi
