---
title: Install Menkar
description: Install Menkar on Linux from its .deb or .rpm package, and the agent it runs.
sidebar:
  order: 1
---

Menkar runs on Linux, on 64-bit x86 (amd64). Each release has two packages: a `.deb` for Debian,
Ubuntu and their derivatives, and an `.rpm` for Fedora and other RPM systems. There is no Windows
version.

## Install an agent first

Menkar runs the coding agent you already use; it does not bring one. Install and sign in to at
least one of them, so its command is on your `PATH`:

- Claude Code, the `claude` command, 2.1.267 or later;
- Codex, the `codex` command;
- Cursor's agent, the `cursor-agent` command;
- OpenCode, the `opencode` command.

[Use Claude Code, Codex, Cursor or OpenCode](/menkar/start/agents/) says what each one can do in Menkar.

## Install on Debian or Ubuntu

Paste this in a terminal:

```sh
curl -fsSL https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key | sudo gpg --dearmor --yes -o /usr/share/keyrings/menkar-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/menkar-archive-keyring.gpg] https://dl.cloudsmith.io/public/menkar/menkar-packages/deb/any-distro any-version main" | sudo tee /etc/apt/sources.list.d/menkar.list
sudo apt update && sudo apt install menkar
```

`sudo apt upgrade` then brings each new version. The package also installs an AppArmor profile,
`/etc/apparmor.d/menkar`, which lets Menkar run with Chromium's sandbox on Ubuntu 24.04 and later.

## Install on Fedora

Paste this in a terminal:

```sh
sudo rpm --import https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key
sudo tee /etc/yum.repos.d/menkar.repo > /dev/null <<'EOF'
[menkar]
name=Menkar
baseurl=https://dl.cloudsmith.io/public/menkar/menkar-packages/rpm/any-distro/any-version/$basearch
enabled=1
gpgcheck=1
repo_gpgcheck=1
gpgkey=https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key
EOF
sudo dnf install menkar
```

`sudo dnf upgrade` then brings each new version.

Package repository hosting is graciously provided by [Cloudsmith](https://cloudsmith.com).

## Check the signing key first

This is optional. To see the repository's key before you trust it, run:

```sh
curl -fsSL https://dl.cloudsmith.io/public/menkar/menkar-packages/gpg.32B297F2B56D38CD.key | gpg --show-keys
```

Go on only if it prints the fingerprint `4D80 2D23 F528 B669 95C6  529D 32B2 97F2 B56D 38CD`. On
Fedora, accept dnf's offer to import a key only if it shows that same fingerprint.

## Install without the package repository

Cloudsmith logs the address of each download. To keep your machine from contacting it, install the
package from the latest release instead. A package installed this way gets no updates: install
each new version the same way.

On Debian or Ubuntu:

```sh
cd /tmp
curl -fLO https://github.com/hernancontigiani/menkar/releases/latest/download/menkar_amd64.deb
sudo apt install ./menkar_amd64.deb
```

On Fedora:

```sh
cd /tmp
curl -fLO https://github.com/hernancontigiani/menkar/releases/latest/download/menkar.x86_64.rpm
sudo dnf install ./menkar.x86_64.rpm
```

## Start Menkar

Open **Menkar** from your applications, or run it from a terminal:

```sh
menkar
```

It gives the terminal back at once and keeps running when you close it. To keep it attached and
watch its log, run `menkar --foreground`. To see which build you have:

```sh
menkar --version
```

Then [open your first sessions](/menkar/start/first-sessions/).

## Update or remove Menkar

To update, install the newer package the same way: it replaces the one you have.

To remove it, run the line for your system. Your projects, settings and usage history stay in your
home folder, and so do your agents' sessions.

```sh
sudo apt remove menkar
```

```sh
sudo dnf remove menkar
```
