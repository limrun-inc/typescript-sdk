#!/bin/zsh
# Runs every test. Pass a filter to run some, for example: Scripts/test.sh GalleryTests
set -e
cd "${0:A:h:h}"
Scripts/build.sh --tests
.toolchain/usr/bin/swift test --skip-build ${1:+--filter} $1
