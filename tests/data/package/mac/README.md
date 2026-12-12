# The .dmg, as a real build gave it

Written by `node scripts/check-package-mac.mjs --record package-listing` in the `package` job of the
probe run 48990564331 (commit 1470aacd, on `macos-26`), artifact `macos-dmg`, on 2026-12-12:
`Menkar_1.0.1_arm64.dmg`, mounted read only. Copied as the run wrote it; only `info-plist` was named
`.json` then, and is `.txt` now so that the formatter leaves its one line alone.

- `files.txt`: `stat -f '%Sp %z %N%SY'` over every entry of Menkar.app, from inside it.
- `asar.txt`: `npx @electron/asar list` of `Contents/Resources/app.asar`, folders included. The check
  now reads the archive's header itself (`asarEntries`, as the .deb's check does), which lists its files
  alone; a new recording holds those.
- `info-plist.txt`: `plutil -convert json` of `Contents/Info.plist`, its JSON kept on one line as plutil wrote it.
- `codesign-verify.txt`: `codesign --verify --deep --strict --verbose=2` of the app, then its exit code.
- `binaries.txt`: each Mach-O file as `== <path>`, its `lipo -archs`, and `codesign -dv`'s Identifier,
  CodeDirectory and Signature lines.

Record again from a real build when the package changes, never by hand.
