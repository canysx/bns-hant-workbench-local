#!/bin/sh
cd "$(dirname "$0")" || exit 1
exec python3 tools/start_local.py
