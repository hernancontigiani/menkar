# Stage remove: the package removed as a user removes it; the user's own data stays.
if as_root apt-get remove -y -q menkar >"$RC_WORK/logs/remove.log" 2>&1; then
  pass remove.uninstall
else
  fail remove.uninstall "apt-get remove failed: logs/remove.log"
fi

left=""
for path in /usr/share/applications/menkar.desktop /opt/Menkar /usr/bin/menkar /etc/apparmor.d/menkar; do
  if [ -e "$path" ] || [ -L "$path" ]; then left="$left $path"; fi
done
if [ -z "$left" ]; then pass remove.files-gone; else fail remove.files-gone "still there:$left"; fi

# The after-remove's unload ends in `|| true`, so the kernel's list is what tells.
if vm_only remove.apparmor-unloaded; then
  if as_root aa-status 2>/dev/null | grep -qx '[[:space:]]*menkar'; then
    fail remove.apparmor-unloaded "aa-status still lists menkar"
  else
    pass remove.apparmor-unloaded
  fi
fi

home="$(cat "$RC_WORK/start-home" 2>/dev/null)"
if [ -n "$home" ] && [ -d "$home/.config/menkar" ] && [ -d "$home/.local/share/menkar" ]; then
  pass remove.user-data-kept "$home/.config/menkar, $home/.local/share/menkar"
else
  fail remove.user-data-kept "stage start's ~/.config/menkar or ~/.local/share/menkar is gone (home '$home')"
fi
