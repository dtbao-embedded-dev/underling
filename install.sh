#!/usr/bin/env sh
# Installs underling's delegation rules into a CLAUDE.md and sets up the plugin (Linux, macOS, Git Bash).
# Every argument is passed to scripts/install.mjs; run with --help for options.
# With no arguments it opens a menu that shows the detected platform.
set -eu

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if ! command -v node >/dev/null 2>&1; then
  echo "error: Node.js 20+ is required (node not found on PATH)" >&2
  exit 1
fi

exec node "$DIR/scripts/install.mjs" "$@"
