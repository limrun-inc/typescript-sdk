#!/bin/zsh
# Downloads the Swift 6.4.4 toolchain and its WebAssembly SDK from swift.org into .toolchain (1.7 GB, 5.2 GB unpacked).
# Installs nothing system-wide, and does nothing when they are there.
# With --check and a folder it only tells whether that folder has them.
set -e
home=${2:-${0:A:h:h}}
mkdir -p "$home/.toolchain"; cd "$home/.toolchain"
V=swift-6.4.4-RELEASE; B=https://download.swift.org/swift-6.4.4-release
usr=pkg/$V-osx-package.pkg/Payload/usr
# The link is made last, so it is only there when everything else is.
[[ $(readlink usr) == $usr && -x usr/bin/swiftc ]] && exit
[[ $1 == --check ]] && exit 1
rm -rf usr pkg sdk dl; mkdir sdk dl
[[ -t 2 ]] && progress=--progress-bar || progress=-sS
curl -fL $progress -o dl/tc.pkg $B/xcode/$V/$V-osx.pkg & a=$!
curl -fsSL -o dl/wasm.tar.gz $B/wasm-sdk/$V/${V}_wasm.artifactbundle.tar.gz & b=$!
# Ctrl-C does not reach what runs in the background, and one download is no use without the other.
trap 'kill $a $b 2>/dev/null || true' EXIT
trap 'exit 130' INT TERM
wait $a; wait $b
trap - EXIT INT TERM
shasum -a 256 -c <<S
8ecb914aee986ea04776d845a1c9409293ff125e212945763bb6890756c005e1  dl/tc.pkg
01e9c7af493f398d545050d5279901fff0fd9f3d0bd2fb345fd5ea862063a734  dl/wasm.tar.gz
S
pkgutil --expand-full dl/tc.pkg pkg
tar xzf dl/wasm.tar.gz -C sdk
rm -r dl
# This compiler cannot read modules that another one built.
rm -rf "$home"/.build/{runtime,mc}
ln -s $usr usr
usr/bin/swiftc --version
