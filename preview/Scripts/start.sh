#!/bin/zsh
# Shows an app in the browser. Downloads and builds what is missing first, so this one command is enough.
set -e
here="${0:A:h}"
[[ -x $here/../.toolchain/usr/bin/swiftc ]] || $here/setup.sh
$here/build.sh
exec $here/../.build/bin/swiftui-web serve "$@" --open
