<#
.SYNOPSIS
  Updates the Work OS plugins in an Obsidian vault. Works offline; nothing is sent anywhere.

.DESCRIPTION
  Copies only each plugin's program files (main.js, manifest.json, styles.css) from this update folder into the
  vault you pick. Never touches notes, templates or each person's plugin settings (data.json).
  Files it replaces are kept in <vault>\.obsidian\plugin-backups\<date-time>\ first.
  It also switches off Obsidian's Sync and Publish core plugins in that vault, so notes cannot leave the laptop
  through them.

.EXAMPLE
  .\update-plugins.ps1                         # pick the vault from Obsidian's list
  .\update-plugins.ps1 -Vault "D:\Notes\Work"  # a vault you name
  .\update-plugins.ps1 -DryRun                 # show what would change, change nothing
#>
[CmdletBinding()]
param(
  [string]$Vault,
  [switch]$DryRun,
  [switch]$Force,
  [switch]$Yes
)
$ErrorActionPreference = 'Stop'

$Managed = @('work-os-logger', 'task-hub', 'focus-logger', 'periodic-notes')
$Files = @('main.js', 'manifest.json', 'styles.css')
$Source = Split-Path -Parent $PSScriptRoot
$SrcPlugins = Join-Path $Source '.obsidian\plugins'
$Utf8 = New-Object System.Text.UTF8Encoding $false

function Write-Step([string]$Text, [string]$Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }

function Get-Version([string]$ManifestPath) {
  if (-not (Test-Path -LiteralPath $ManifestPath)) { return $null }
  try { return [string](Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json).version } catch { return $null }
}

function ConvertTo-Ver([string]$Text) {
  $parts = @(($Text -replace '[^\d.].*$', '').Split('.') | Where-Object { $_ -ne '' })
  while ($parts.Count -lt 3) { $parts += '0' }
  return [version]($parts[0..2] -join '.')
}

function Compare-Version([string]$A, [string]$B) { return (ConvertTo-Ver $A).CompareTo((ConvertTo-Ver $B)) }

function Test-SameFile([string]$A, [string]$B) {
  if (-not (Test-Path -LiteralPath $B)) { return $false }
  return (Get-FileHash -LiteralPath $A -Algorithm SHA256).Hash -eq (Get-FileHash -LiteralPath $B -Algorithm SHA256).Hash
}

function Find-Vault {
  $list = Join-Path $env:APPDATA 'obsidian\obsidian.json'
  $found = @()
  if (Test-Path -LiteralPath $list) {
    try {
      $vaults = (Get-Content -LiteralPath $list -Raw -Encoding UTF8 | ConvertFrom-Json).vaults
      foreach ($p in $vaults.PSObject.Properties) {
        $path = [string]$p.Value.path
        if ($path -and (Test-Path -LiteralPath (Join-Path $path '.obsidian\plugins\work-os-logger'))) { $found += $path }
      }
    } catch { Write-Step "Could not read Obsidian's vault list ($list). You can type the path instead." 'Yellow' }
  }
  $found = @($found | Where-Object { (Resolve-Path -LiteralPath $_).Path -ne (Resolve-Path -LiteralPath $Source).Path })

  if ($found.Count -eq 1 -and $Yes) { return $found[0] }
  if ($found.Count -ge 1) {
    Write-Step "`nVaults on this laptop that use Work OS:" 'Cyan'
    for ($i = 0; $i -lt $found.Count; $i++) { Write-Step ("  [{0}] {1}" -f ($i + 1), $found[$i]) 'White' }
    Write-Step "  [P] type another path"
    $pick = Read-Host "`nWhich vault should be updated? (number)"
    if ($pick -match '^\d+$' -and [int]$pick -ge 1 -and [int]$pick -le $found.Count) { return $found[[int]$pick - 1] }
  }
  return (Read-Host "Full path of the vault folder (the one that contains .obsidian)").Trim('"', ' ')
}

# ---------- checks ----------
if (-not (Test-Path -LiteralPath $SrcPlugins)) {
  throw "No plugins found next to this script ($SrcPlugins). Run it from the update folder or the pulled vault."
}
if (-not $Vault) { $Vault = Find-Vault }
if (-not $Vault -or -not (Test-Path -LiteralPath (Join-Path $Vault '.obsidian'))) {
  throw "'$Vault' is not an Obsidian vault (it has no .obsidian folder)."
}
$Vault = (Resolve-Path -LiteralPath $Vault).Path
$DstPlugins = Join-Path $Vault '.obsidian\plugins'
$Stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$Backup = Join-Path $Vault ".obsidian\plugin-backups\$Stamp"

Write-Step "`nUpdating: $Vault" 'Cyan'
Write-Step "From:     $Source"
if ($DryRun) { Write-Step "Dry run: nothing will be changed." 'Yellow' }
if ($Vault -eq (Resolve-Path -LiteralPath $Source).Path) {
  Write-Step "`nThis vault is the update folder itself (you pulled into it), so its plugin files are already the new ones." 'Green'
}

# ---------- plugins ----------
$changed = 0
$installed = @()
foreach ($id in $Managed) {
  $src = Join-Path $SrcPlugins $id
  if (-not (Test-Path -LiteralPath (Join-Path $src 'manifest.json'))) { continue }
  $dst = Join-Path $DstPlugins $id
  $newV = Get-Version (Join-Path $src 'manifest.json')
  $oldV = Get-Version (Join-Path $dst 'manifest.json')

  if ($oldV -and $newV -and (Compare-Version $oldV $newV) -gt 0 -and -not $Force) {
    Write-Step ("  {0}: vault has {1}, newer than {2} here. Skipped (use -Force to go back)." -f $id, $oldV, $newV) 'Yellow'
    continue
  }
  $todo = @($Files | Where-Object { (Test-Path -LiteralPath (Join-Path $src $_)) -and -not (Test-SameFile (Join-Path $src $_) (Join-Path $dst $_)) })
  if ($todo.Count -eq 0) { Write-Step ("  {0} {1}: up to date" -f $id, $newV) 'DarkGray'; continue }

  $label = if ($oldV) { "$oldV -> $newV" } else { "new, $newV" }
  if (-not $oldV) { $installed += $id }
  Write-Step ("  {0}: {1} ({2})" -f $id, $label, ($todo -join ', ')) 'Green'
  if ($DryRun) { $changed++; continue }
  New-Item -ItemType Directory -Force -Path $dst | Out-Null
  foreach ($f in $todo) {
    $old = Join-Path $dst $f
    if (Test-Path -LiteralPath $old) {
      New-Item -ItemType Directory -Force -Path (Join-Path $Backup $id) | Out-Null
      Copy-Item -LiteralPath $old -Destination (Join-Path $Backup "$id\$f") -Force
    }
    Copy-Item -LiteralPath (Join-Path $src $f) -Destination $old -Force
  }
  $changed++
}

# ---------- turn on plugins installed just now (one you switched off yourself stays off) ----------
$cpPath = Join-Path $Vault '.obsidian\community-plugins.json'
$enabled = @()
# read as plain text: Windows PowerShell 5.1 mangles one-line JSON arrays when it converts them
if (Test-Path -LiteralPath $cpPath) {
  $enabled = @([regex]::Matches((Get-Content -LiteralPath $cpPath -Raw -Encoding UTF8), '"([^"\\]+)"') | ForEach-Object { $_.Groups[1].Value })
}
$missing = @($installed | Where-Object { $enabled -notcontains $_ })
if ($missing.Count -gt 0) {
  Write-Step ("  Turning on: {0}" -f ($missing -join ', ')) 'Green'
  $json = "[`n" + ((@($enabled + $missing) | ForEach-Object { '  "' + $_ + '"' }) -join ",`n") + "`n]"
  if (-not $DryRun) { [IO.File]::WriteAllText($cpPath, $json, $Utf8) }
}

# ---------- privacy: no Sync or Publish ----------
$corePath = Join-Path $Vault '.obsidian\core-plugins.json'
if (Test-Path -LiteralPath $corePath) {
  $text = Get-Content -LiteralPath $corePath -Raw -Encoding UTF8
  $fixed = [regex]::Replace($text, '"(sync|publish)"\s*:\s*true', '"$1": false')
  if ($fixed -ne $text) {
    Write-Step "  Switched off Obsidian Sync / Publish in this vault (keeps notes on this laptop)." 'Green'
    if (-not $DryRun) { [IO.File]::WriteAllText($corePath, $fixed, $Utf8) }
  }
}

# ---------- done ----------
if ($changed -eq 0 -and $missing.Count -eq 0) {
  Write-Step "`nEverything is already up to date." 'Green'
} elseif ($DryRun) {
  Write-Step "`nDry run finished. Run again without -DryRun to apply." 'Yellow'
} else {
  if (Test-Path -LiteralPath $Backup) { Write-Step "`nOld files kept in: $Backup" }
  Write-Step "Done. In Obsidian press Ctrl+R (or close and reopen it) to load the new version." 'Green'
}
