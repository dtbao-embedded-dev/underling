@echo off
rem Installs underling's delegation rules into a CLAUDE.md and sets up the plugin (Windows).
rem Every argument is passed to scripts\install.mjs; run with --help for options.
rem With no arguments it opens a menu that shows the detected platform.
setlocal
where node >nul 2>nul
if errorlevel 1 (
  echo error: Node.js 20+ is required ^(node not found on PATH^) 1>&2
  exit /b 1
)
node "%~dp0scripts\install.mjs" %*
exit /b %ERRORLEVEL%
