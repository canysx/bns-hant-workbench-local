#!/bin/sh
cd "$(dirname "$0")" || exit 1
if command -v python3 >/dev/null 2>&1; then
    python3 tools/start_local.py
else
    echo 'Python 3 is required on macOS. Install Python 3, then open this launcher again.'
fi
printf '\nPress Enter to close. '
read -r unused
