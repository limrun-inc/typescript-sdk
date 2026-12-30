#!/bin/zsh
# Runs every test. Pass a filter to run some, for example: Scripts/test.sh GalleryTests
set -e
cd "${0:A:h:h}"
Scripts/build.sh
.toolchain/usr/bin/swift test ${1:+--filter} $1
