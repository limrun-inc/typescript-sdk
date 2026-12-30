#!/bin/zsh
# Lists the names of Apple's SwiftUI types and functions from the SDK on this Mac, for better messages in previews.
# Only bare names are read, by this script alone. The list stays in .build and is never committed: see Docs/CleanRoom.md.
cd "${0:A:h:h}"; mkdir -p .build/runtime
frameworks=$(xcrun --sdk iphonesimulator --show-sdk-path 2>/dev/null)/System/Library/Frameworks
cat $frameworks/SwiftUI{,Core}.framework/Modules/*.swiftmodule/arm64-apple-ios-simulator.swiftinterface 2>/dev/null |
  grep -oE '(func|struct|class|enum|protocol|typealias) +[A-Za-z]\w*' | awk '{print $2}' | sort -u > .build/runtime/apple-names.txt
exit 0
