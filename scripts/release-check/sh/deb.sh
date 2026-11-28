# Stage deb: the .deb installed as a user installs it, on stock Ubuntu 24.04's kernel setting.
deb="$RC_PACKAGES/$RC_DEB"

# The image may differ from a stock install; the restriction is what makes the profile matter.
if vm_only deb.sysctl; then
  as_root sysctl -w kernel.apparmor_restrict_unprivileged_userns=1 >/dev/null
  value="$(sysctl -n kernel.apparmor_restrict_unprivileged_userns)"
  if [ "$value" = 1 ]; then pass deb.sysctl "1"; else fail deb.sysctl "read back $value"; fi
fi

if as_root apt-get install -y -q "$deb" >"$RC_WORK/logs/deb-install.log" 2>&1; then
  pass deb.install
else
  fail deb.install "apt-get install failed: logs/deb-install.log"
fi

desktop=/usr/share/applications/menkar.desktop
if [ -f "$desktop" ] && grep -qx 'Exec=/opt/Menkar/menkar %U' "$desktop"; then
  pass deb.desktop-file
else
  fail deb.desktop-file "$desktop missing or its Exec is not the binary"
fi

icon=/usr/share/icons/hicolor/512x512/apps/menkar.png
if [ -s "$icon" ]; then pass deb.icon; else fail deb.icon "$icon missing"; fi

target="$(readlink -f /usr/bin/menkar || true)"
case "$target" in
  /opt/Menkar/*) if [ -x "$target" ]; then pass deb.bin-link "$target"; else fail deb.bin-link "$target is not executable"; fi ;;
  *) fail deb.bin-link "/usr/bin/menkar resolves to '$target', not inside /opt/Menkar" ;;
esac

# Without AppArmor (a dev container) the post-install skips the profile on purpose.
if vm_only deb.apparmor-file; then
  if [ -s /etc/apparmor.d/menkar ]; then pass deb.apparmor-file; else fail deb.apparmor-file "/etc/apparmor.d/menkar missing"; fi
fi
if vm_only deb.apparmor-loaded; then
  if as_root aa-status 2>/dev/null | grep -qx '[[:space:]]*menkar'; then
    pass deb.apparmor-loaded
  else
    fail deb.apparmor-loaded "aa-status does not list menkar"
  fi
fi

mode="$(stat -c %a /opt/Menkar/chrome-sandbox 2>/dev/null || echo missing)"
if [ "$mode" = 755 ]; then pass deb.chrome-sandbox-0755; else fail deb.chrome-sandbox-0755 "mode $mode"; fi

printed="$(as_user menkar --version 2>"$RC_WORK/logs/deb-version.log" | tr -d '\r')"
if [ "$printed" = "$RC_VERSION" ]; then
  pass deb.version "$printed"
else
  fail deb.version "menkar --version printed '$printed', the .deb is $RC_VERSION"
fi
