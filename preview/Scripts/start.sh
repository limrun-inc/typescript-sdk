#!/bin/zsh
# Does what `lim preview` does, with the code in this folder. Downloads and builds what is missing first, so this one command is enough.
set -e
here="${0:A:h}"
$here/setup.sh
$here/build.sh
exec $here/../.build/bin/swiftui-web "$@"
