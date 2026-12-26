<#
.SYNOPSIS
  For the person who maintains Work OS: builds one zip with just the plugin program files and the updater,
  to share on the company drive, a USB stick or internal chat. No notes, no settings (data.json), no git history.

.EXAMPLE
  .\make-update-package.ps1               # writes WorkOS-Update-<versions>.zip next to the vault
  .\make-update-package.ps1 -Out D:\Share
#>
[CmdletBinding()]
param([string]$Out)
$ErrorActionPreference = 'Stop'

$Vault = Split-Path -Parent $PSScriptRoot
$Managed = @('work-os-logger', 'task-hub', 'focus-logger', 'periodic-notes')
$Files = @('main.js', 'manifest.json', 'styles.css', 'README.md', 'LICENSE')
if (-not $Out) { $Out = Split-Path -Parent $Vault }

$versions = @()
$stage = Join-Path ([IO.Path]::GetTempPath()) ("workos-pkg-" + [guid]::NewGuid().ToString('N'))
$root = Join-Path $stage 'WorkOS-Update'
try {
  foreach ($id in $Managed) {
    $src = Join-Path $Vault ".obsidian\plugins\$id"
    if (-not (Test-Path -LiteralPath (Join-Path $src 'manifest.json'))) { continue }
    $dst = Join-Path $root ".obsidian\plugins\$id"
    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    foreach ($f in $Files) {
      $p = Join-Path $src $f
      if (Test-Path -LiteralPath $p) { Copy-Item -LiteralPath $p -Destination $dst }
    }
    $v = (Get-Content -LiteralPath (Join-Path $src 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
    $versions += "$id-$v"
  }
  $tools = Join-Path $root '.workos-update'
  New-Item -ItemType Directory -Force -Path $tools | Out-Null
  foreach ($f in @('update-plugins.ps1', 'update-plugins.sh', 'Update-Plugins.cmd', 'UPDATE.md')) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $tools
  }
  # the double-click file also sits at the top of the zip, so people find it at once
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Update-Plugins.cmd') -Destination $root
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'UPDATE.md') -Destination (Join-Path $root 'READ-ME-FIRST.md')

  $zip = Join-Path $Out ("WorkOS-Update-" + ($versions -join '_') + ".zip")
  if (Test-Path -LiteralPath $zip) { Remove-Item -LiteralPath $zip -Force }
  Compress-Archive -Path $root -DestinationPath $zip
  Write-Host "Package ready: $zip" -ForegroundColor Green
  Write-Host ("Contains: " + ($versions -join ', '))
} finally {
  if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
