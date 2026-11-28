# Stage depends: the .deb in a stock Ubuntu 24.04. A missing Depends never fails an install; it fails
# the first start, so the libraries every ELF file loads are what is checked.
deb="$RC_PACKAGES/$RC_DEB"
if { apt-get update -q && apt-get install -y -q "$deb"; } >"$RC_WORK/logs/depends-install.log" 2>&1; then
  pass depends.install
else
  fail depends.install "apt-get install failed: logs/depends/depends-install.log"
fi

# ELF by its magic number, so node-pty's macOS and Windows prebuilds are left out.
elves=0
: >"$RC_WORK/logs/depends-ldd.log"
while IFS= read -r -d '' file; do
  [ "$(head -c 4 "$file" | od -An -tx1 | tr -d ' \n')" = 7f454c46 ] || continue
  elves=$((elves + 1))
  ldd "$file" 2>&1 | grep 'not found' | sed "s|^|$file: |" >>"$RC_WORK/logs/depends-ldd.log"
done < <(find /opt/Menkar -type f -print0)
if [ "$elves" -eq 0 ]; then
  fail depends.ldd "no ELF file under /opt/Menkar"
elif [ -s "$RC_WORK/logs/depends-ldd.log" ]; then
  fail depends.ldd "$(sort -u "$RC_WORK/logs/depends-ldd.log" | sed 's/^.*: *//' | sort -u | tr '\n' ';')"
else
  pass depends.ldd "$elves ELF files, no library not found"
fi

useradd -m -s /bin/bash tester
printed="$(runuser -u tester -- menkar --version 2>"$RC_WORK/logs/depends-version.log" | tr -d '\r')"
if [ "$printed" = "$RC_VERSION" ]; then
  pass depends.version "$printed"
else
  fail depends.version "menkar --version printed '$printed', the .deb is $RC_VERSION"
fi
