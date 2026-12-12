# The .dmg, as a real build gave it

Written by `node scripts/check-package-mac.mjs --record package-listing` in the `package` job of
run 48996300403 (pull request #80, `fix/package-contents`, the bundle's build number 642, on
`macos-26`), artifact `macos-dmg`, on 2026-12-12: `Menkar_1.0.1_arm64.dmg`, mounted read only. Copied
as the run wrote it. It replaces the recording of the first .dmg, whose `app.asar` held the whole
repository and whose oldest macOS was 13.0.

- `files.txt`: `stat -f '%Sp %z %N%SY'` over every entry of Menkar.app, from inside it.
- `asar.txt`: the files of `Contents/Resources/app.asar`, read from the archive's header
  (`asarEntries`, as the .deb's check reads them).
- `info-plist.txt`: `plutil -convert json` of `Contents/Info.plist`, its JSON kept on one line as plutil wrote it.
- `codesign-verify.txt`: `codesign --verify --deep --strict --verbose=2` of the app, then its exit code.
- `binaries.txt`: each Mach-O file as `== <path>`, its `lipo -archs`, and `codesign -dv`'s Identifier,
  CodeDirectory and Signature lines.

Record again from a real build when the package changes, never by hand.
