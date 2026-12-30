#!/bin/zsh
# Runs the conformance app on a booted iOS simulator and records its frames.
# Usage: Scripts/record-conformance.sh <device id>
set -e
cd "${0:A:h:h}"
id=com.example.swiftuiweb.conformance; app=.build/conformance-ios/Conformance.app; log=.build/conformance-ios/log.txt
version=$(xcrun simctl getenv $1 SIMULATOR_RUNTIME_VERSION)
rm -rf $app; mkdir -p $app
xcrun swiftc -target arm64-apple-ios26.0-simulator -sdk $(xcrun --sdk iphonesimulator --show-sdk-path) \
  -parse-as-library Conformance/**/*.swift -o $app/Conformance
plutil -create xml1 $app/Info.plist
plutil -insert CFBundleIdentifier -string $id $app/Info.plist
plutil -insert CFBundleExecutable -string Conformance $app/Info.plist
plutil -insert UILaunchScreen -dictionary $app/Info.plist
codesign -s - -f $app 2>/dev/null
xcrun simctl install $1 $app
xcrun simctl launch --console-pty --terminate-running-process $1 $id > $log 2>&1 & launch=$!
for i in {1..60}; do grep -q 'FRAMES DONE' $log 2>/dev/null && break; sleep 0.5; done
xcrun simctl uninstall $1 $id; wait $launch || true
grep -q 'FRAMES DONE' $log || { echo "The app did not finish. See $log."; exit 1 }
tr -d '\r' < $log | grep -oE '(FRAME|VALUE) .*' | sort -u > Conformance/Recordings/iOS-$version.txt
wc -l Conformance/Recordings/iOS-$version.txt
