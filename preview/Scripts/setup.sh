#!/bin/zsh
# Downloads the Swift 6.4.4 toolchain and its WebAssembly SDK from swift.org into .toolchain (1.7 GB, 5.2 GB unpacked). Installs nothing system-wide.
set -e
mkdir -p "${0:A:h:h}/.toolchain/dl"; cd "${0:A:h:h}/.toolchain"
V=swift-6.4.4-RELEASE; B=https://download.swift.org/swift-6.4.4-release
curl -fsSL -o dl/tc.pkg $B/xcode/$V/$V-osx.pkg & a=$!
curl -fsSL -o dl/wasm.tar.gz $B/wasm-sdk/$V/${V}_wasm.artifactbundle.tar.gz & b=$!
wait $a; wait $b
shasum -a 256 -c <<S
8ecb914aee986ea04776d845a1c9409293ff125e212945763bb6890756c005e1  dl/tc.pkg
01e9c7af493f398d545050d5279901fff0fd9f3d0bd2fb345fd5ea862063a734  dl/wasm.tar.gz
S
rm -rf pkg sdk; mkdir sdk
pkgutil --expand-full dl/tc.pkg pkg
tar xzf dl/wasm.tar.gz -C sdk
ln -sfn pkg/$V-osx-package.pkg/Payload/usr usr
rm -r dl
usr/bin/swiftc --version
