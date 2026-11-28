# Stage rpm: the .rpm installed, started and removed in Fedora, unconfined as a Fedora host is.
rpm_file="$RC_PACKAGES/$RC_RPM"
if dnf install -y -q "$rpm_file" >"$RC_WORK/logs/rpm-install.log" 2>&1; then
  pass rpm.install
else
  fail rpm.install "dnf install failed: logs/rpm/rpm-install.log"
fi

got="$(rpm -q --qf '%{VERSION}-%{RELEASE}' menkar 2>&1)"
if [ "$got" = "$RC_VERSION" ]; then pass rpm.version "$got"; else fail rpm.version "rpm -q says '$got', the .rpm is $RC_VERSION"; fi

target="$(readlink -f /usr/bin/menkar || true)"
case "$target" in
  /opt/Menkar/*) pass rpm.bin-link "$target" ;;
  *) fail rpm.bin-link "/usr/bin/menkar resolves to '$target', not inside /opt/Menkar" ;;
esac

mode="$(stat -c %a /opt/Menkar/chrome-sandbox 2>/dev/null || echo missing)"
if [ "$mode" = 755 ]; then pass rpm.chrome-sandbox-0755; else fail rpm.chrome-sandbox-0755 "mode $mode"; fi

dnf install -y -q xorg-x11-server-Xvfb xorg-x11-xauth >"$RC_WORK/logs/rpm-xvfb.log" 2>&1
useradd -m -s /bin/bash tester
home="$(runuser -u tester -- mktemp -d /tmp/menkar-rpm-XXXXXX)"
runuser -u tester -- env HOME="$home" XDG_CACHE_HOME="$home/.cache" XDG_CONFIG_HOME="$home/.config" \
  XDG_DATA_HOME="$home/.local/share" xvfb-run -a /opt/Menkar/menkar \
  >"$RC_WORK/logs/rpm-start.log" 2>&1 &
log="$home/.cache/menkar/menkar.log"
end=$((SECONDS + 60))
until grep -q 'first_window_shown=' "$log" 2>/dev/null || [ "$SECONDS" -ge "$end" ]; do sleep 0.5; done
if grep -q 'first_window_shown=' "$log" 2>/dev/null; then
  pass rpm.window-shown
else
  fail rpm.window-shown "no first_window_shown= within 60 s: logs/rpm/rpm-menkar.log"
fi
main=""
flags=""
# By command line, which anyone may read: root in a container lacks the capability to read another
# user's /proc/<pid>/exe.
for dir in /proc/[0-9]*; do
  cmd="$(tr '\0' ' ' <"$dir/cmdline" 2>/dev/null)"
  case "$cmd" in /opt/Menkar/menkar*) ;; *) continue ;; esac
  flags="$flags $cmd"
  parent="$(sed -n 's/^PPid:[[:space:]]*//p' "$dir/status" 2>/dev/null)"
  case "$(tr '\0' ' ' <"/proc/$parent/cmdline" 2>/dev/null)" in
    /opt/Menkar/menkar*) ;;
    *) main="${dir#/proc/}" ;;
  esac
done
case "$flags" in
  *--no-sandbox*) fail rpm.no-no-sandbox "a Menkar process runs with --no-sandbox" ;;
  " ") fail rpm.no-no-sandbox "no Menkar process found" ;;
  "") fail rpm.no-no-sandbox "no Menkar process found" ;;
  *) pass rpm.no-no-sandbox ;;
esac
if [ -n "$main" ]; then
  kill -TERM "$main"
  end=$((SECONDS + 10))
  while [ -d "/proc/$main" ] && [ "$SECONDS" -lt "$end" ]; do sleep 0.2; done
  [ -d "/proc/$main" ] && kill -KILL "$main"
fi
cp "$log" "$RC_WORK/logs/rpm-menkar.log" 2>/dev/null

dnf remove -y -q menkar >"$RC_WORK/logs/rpm-remove.log" 2>&1
if [ ! -e /opt/Menkar ] && [ ! -e /usr/bin/menkar ] && [ ! -L /usr/bin/menkar ]; then
  pass rpm.remove
else
  fail rpm.remove "/opt/Menkar or /usr/bin/menkar is still there after dnf remove"
fi
