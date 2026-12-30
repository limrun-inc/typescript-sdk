#!/bin/zsh
# Formats the code, rewrites Docs/Support.md and Docs/Parity.md, and checks the runtime's layers. CI fails if this changes any file.
set -e
cd "${0:A:h:h}"
.toolchain/usr/bin/swift-format format -i --configuration .swift-format -r \
  Package.swift Sources Runtime Tests Conformance Examples Scripts
Scripts/support-table.py
Scripts/parity.py
Scripts/check-layers.py
