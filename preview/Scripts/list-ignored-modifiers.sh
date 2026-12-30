#!/bin/zsh
# Prints the modifiers that exist only in Runtime/SwiftUI/Unsupported, which the compiler warns about.
# A modifier with one working overload is left out, because the name alone cannot tell the overloads apart.
set -e
setopt extendedglob
cd "${0:A:h:h}/Runtime/SwiftUI"
names() { grep -hoE '^    (@[a-zA-Z_]+ )*public func [a-zA-Z0-9]+' "$@" | awk '{print $NF}' | sort -u }
comm -23 <(names Unsupported/Unsupported*.swift) <(names **/*.swift~Unsupported/*)
