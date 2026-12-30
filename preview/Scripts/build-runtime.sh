#!/bin/zsh
# Compiles the runtime's modules for WebAssembly into .build/runtime, from the bottom up: see Docs/Architecture.md.
# The objects stay separate: merging them with `wasm-ld -r` makes --gc-sections drop type metadata.
# Usage: Scripts/build-runtime.sh [last module to build]
set -e
cd "${0:A:h:h}"
root=$PWD; out=$root/.build/runtime
sdk=$(echo $root/.toolchain/sdk/*.artifactbundle/*/wasm32-unknown-wasip1)
# What an app has of every language: see Scripts/split-languages.py. An app that names the table itself does not get the
# one in the SDK.
languages=$out/obj/Languages
if [[ ! -e $languages/stamp || $root/Scripts/split-languages.py -nt $languages/stamp ]]; then
  rm -rf $languages $out/languages; mkdir -p $languages/parts; cd $languages/parts
  $root/.toolchain/usr/bin/llvm-ar x $sdk/swift.xctoolchain/usr/lib/swift_static/wasi/lib_FoundationICU.a icu_packaged_data.cpp.obj
  python3 -I $root/Scripts/split-languages.py icu_packaged_data.cpp.obj .
  print '_Alignas(16) const unsigned char icudt76_dat[] = {\n#embed "shared.dat"\n};' > languages.c
  $root/.toolchain/usr/bin/clang -target wasm32-unknown-wasip1 -std=c23 -c languages.c -o ../languages.o
  mv languages $out/languages; cd $languages; rm -r parts; touch stamp
fi
changed=""
imports=()
for module in Graphics Layers Components SwiftUI; do
  # What is newer than the last build of a module, or a module below it that was built again.
  objects=$out/obj/$module
  if [[ ! -e $objects/stamp || -n $(find $root/Runtime/$module $root/Runtime/CHost $root/Scripts/build-runtime.sh -newer $objects/stamp | head -1) ]] changed=1
  # Every file of a module sees the modules below it.
  imports_for_this=($imports); imports+=(-Xfrontend -import-module -Xfrontend $module)
  if [[ -z $changed ]]; then [[ $module == $1 ]] && exit; continue; fi
  rm -rf $objects; mkdir -p $objects; cd $objects
  $root/.toolchain/usr/bin/swiftc -Osize -wmo -num-threads 8 -parse-as-library -module-name $module -swift-version 5 \
    -package-name swiftui-web -suppress-warnings -target wasm32-unknown-wasip1 -sdk $sdk/WASI.sdk \
    -resource-dir $sdk/swift.xctoolchain/usr/lib/swift_static -static-stdlib -module-cache-path $root/.build/mc \
    -I $root/Runtime/CHost -I $out $imports_for_this \
    -emit-module -emit-module-path $out/$module.swiftmodule -c $root/Runtime/$module/**/*.swift
  touch $objects/stamp
  if [[ $module == $1 ]] exit
done
cd $root
Scripts/list-ignored-modifiers.sh > $out/ignored-modifiers.txt
# Packages have types with the same names, which then come first.
grep -rhoE '^(@[A-Za-z]+(\([^)]*\))? )*(public|open) ((final|indirect) )*(class|struct|enum|protocol|typealias|actor) +[A-Za-z0-9_]+' \
  Runtime/SwiftUI --include='*.swift' | awk '{print $NF}' | sort -u > $out/public-types.txt
touch $out/stamp
