@echo off
rem Double-click to update the Work OS plugins in one of your Obsidian vaults. Works offline.
setlocal
set "PS1=%~dp0update-plugins.ps1"
if not exist "%PS1%" set "PS1=%~dp0.workos-update\update-plugins.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PS1%" %*
echo.
pause
