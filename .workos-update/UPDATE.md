# Updating the Work OS plugins

The updater copies only the plugins' program files (`main.js`, `manifest.json` and `styles.css` for Work OS Logger, Task Hub, Day Logger and Periodic Notes). It never touches your notes, your templates or your plugin settings (`data.json`). Every file it replaces is saved first in `.obsidian/plugin-backups/<date-time>/`. It runs fully offline.

**Only want Task Hub or Day Logger, in any vault?** Unzip the one you want from `.workos-update/plugins/`. The steps are in `00_Home/Task_Hub_and_Day_Logger.md`.

## Windows: one double-click

1. Get the update, either as the **WorkOS-Update zip** (unzip it anywhere) or by pulling the Work OS repo (see below).
2. Double-click **`Update-Plugins.cmd`**.
3. Pick your vault from the list (it reads Obsidian's own list of vaults on your laptop), or type its path.
4. In Obsidian press **Ctrl+R**.

From a terminal instead:

```powershell
.\.workos-update\update-plugins.ps1                          # choose from the list
.\.workos-update\update-plugins.ps1 -Vault "D:\Notes\Work"   # say which vault
.\.workos-update\update-plugins.ps1 -DryRun                  # only show what would change
```

If company policy blocks scripts, run the commands above in PowerShell after `Set-ExecutionPolicy -Scope Process Bypass`. That only lasts for that one window.

## macOS / Linux

```bash
bash .workos-update/update-plugins.sh                  # choose from the list
bash .workos-update/update-plugins.sh "/path/to/vault"
DRY_RUN=1 bash .workos-update/update-plugins.sh
```

## Getting the update with git

**A. Your vault is a separate folder, and the repo is only where updates come from (recommended).**
Keep a clone of the repo somewhere apart from your notes, for example `C:\Tools\WorkOS`:

```powershell
git clone <company-repo-url> C:\Tools\WorkOS      # first time only
cd C:\Tools\WorkOS; git pull                      # each update
.\.workos-update\Update-Plugins.cmd               # copies the new plugin files into your vault
```

Your notes never go into git, so they cannot be pushed anywhere by mistake.

**B. Your vault itself is a clone of the repo.**
`git pull` already brings in the new plugin files, so just press Ctrl+R in Obsidian. Two cautions:
- Before pulling, commit or stash your own changes (`git stash`, then `git stash pop` after), or the pull may stop on `.obsidian/workspace.json`.
- **Never `git push` from a vault that holds work notes** unless the remote is your company's private server. Better still, remove the remote: `git remote remove origin`.

## Undo an update

Copy the files back from `.obsidian/plugin-backups/<date-time>/<plugin>/` into `.obsidian/plugins/<plugin>/` and press Ctrl+R. To go back to an older version with the updater itself, add `-Force` (Windows) or `FORCE=1` (macOS/Linux).

## For the maintainer: making the zip

```powershell
.\.workos-update\make-update-package.ps1            # writes WorkOS-Update-<versions>.zip next to the vault
```

The zip holds the plugin files and this updater only. It has no notes, no `data.json` and no git history, so it can go on the company drive or a USB stick.

## Privacy: what leaves the laptop

- **Work OS Logger, Task Hub and Day Logger** make no network calls at all. They read and write your vault's files, and Work OS reads the clipboard only when you ask it to (Menu → V).
- **Periodic Notes**: the one image it loaded from the internet (a donation button in its settings) has been removed.
- **Obsidian Sync and Publish** are switched off in the vault by the updater.
- **Obsidian itself** still checks for app updates. Turn that off on each laptop under **Settings → General → Automatic updates**. Avoid **Settings → Community plugins → Browse** on locked-down machines, since it contacts GitHub.
