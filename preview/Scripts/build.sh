#!/bin/zsh
# Builds the compiler and, when its sources changed, the SwiftUI runtime.
# With --tests it builds the tests instead of the `swiftui-web` command, which they do not use.
set -e
cd "${0:A:h:h}"
mkdir -p .build/runtime .build/bin
stamp=.build/runtime/stamp
if [[ ! -f $stamp || -n $(find Runtime Scripts/{build-runtime,list-ignored-modifiers}.sh Scripts/split-languages.py -newer $stamp) ]]; then
  # Ctrl-C should stop this too. If the build below fails, nothing may still be writing when the next one starts.
  (trap - INT; exec Scripts/build-runtime.sh) & runtime=$!
  trap 'wait $runtime' EXIT
fi
[[ -s .build/runtime/apple-names.txt ]] || Scripts/list-apple-names.sh
if [[ $1 == --tests ]]; then
  .toolchain/usr/bin/swift build --build-tests
else
  .toolchain/usr/bin/swift build -c release --product swiftui-web
  ln -sf "$PWD/.build/release/swiftui-web" .build/bin/swiftui-web
fi
if [[ -n $runtime ]]; then trap - EXIT; wait $runtime; fi
