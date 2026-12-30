#!/bin/zsh
# Usage: lockf -k <folder>/lock install.sh <folder>
# `lim` ships the files around this script. This copies them to a folder that stays between versions, and builds there.
set -e
bundle=${0:A:h:h}; home=$1
# Another command may have built it while this one waited for the lock.
cmp -s $bundle/digest $home/digest && exit
# It says what was built, so it has to go before anything changes and come back when all is done.
rm -f $home/digest
# Files that did not change keep their dates, because the build goes by those.
/usr/bin/rsync -rpc --delete --exclude '/.*' --exclude /digest --exclude /lock $bundle/ $home/
$home/Scripts/setup.sh
$home/Scripts/build.sh
cp $bundle/digest $home/digest
