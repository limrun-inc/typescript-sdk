#!/bin/zsh
# Builds the compiler and, when its sources changed, the SwiftUI runtime.
set -e
cd "${0:A:h:h}"
mkdir -p .build/runtime .build/bin
stamp=.build/runtime/stamp
if [[ ! -f $stamp || -n $(find Runtime Scripts/{build-runtime,list-ignored-modifiers}.sh Scripts/split-languages.py -newer $stamp) ]]; then
  Scripts/build-runtime.sh & runtime=$!
fi
[[ -s .build/runtime/apple-names.txt ]] || Scripts/list-apple-names.sh
.toolchain/usr/bin/swift build -c release --product swiftui-web
ln -sf "$PWD/.build/release/swiftui-web" .build/bin/swiftui-web
if [[ -n $runtime ]]; then wait $runtime; fi
