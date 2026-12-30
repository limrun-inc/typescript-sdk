#!/bin/zsh
# Makes what the web build shows now the new recordings, after you have looked at what changed.
# Usage: Scripts/accept.sh [--worse] [example | example/scenario ...]
# What got further from iOS is not accepted, unless --worse says that it must be.
set -e
cd "${0:A:h:h}"
mode=better; if [[ $1 == --worse ]]; then mode=worse; shift; fi
Scripts/build.sh --tests
EXAMPLES="$*" ACCEPT=$mode .toolchain/usr/bin/swift test --skip-build --filter ScenarioTests
git status --short Examples | grep Recordings || echo "No recording changed."
