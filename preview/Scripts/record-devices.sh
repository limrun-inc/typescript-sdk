#!/bin/zsh
# Records where iOS puts the parts of each screen of Devices/, on a phone and a tablet, upright and on its side.
# Usage: Scripts/record-devices.sh <device id> <name>    For example: Scripts/record-devices.sh 1234-... iPad-landscape
# A name that ends in -landscape turns the device.
set -e
cd "${0:A:h:h}"
device=$1 name=$2; id=com.example.swiftuiweb.devices; work=$PWD/.build/record-devices/$name; app=$work/Devices.app
rm -rf $work; mkdir -p $app Devices/Recordings/$name
xcrun swiftc -target arm64-apple-ios26.0-simulator -sdk $(xcrun --sdk iphonesimulator --show-sdk-path) \
  -parse-as-library -swift-version 5 -module-name Devices Devices/Devices/*.swift -o $app/Devices 2>$work/build.txt || { cat $work/build.txt; exit 1 }
side=portrait; [[ $name == *-landscape ]] && side=landscape
tests=$PWD/.build/record-devices/tests-$device
xcodebuild build-for-testing -quiet -project Recorder/Recorder.xcodeproj -scheme Recorder \
  -destination "id=$device" -derivedDataPath $tests
cat > $app/Info.plist <<P
<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>$id</string><key>CFBundleExecutable</key><string>Devices</string>
<key>UILaunchScreen</key><dict/><key>UIDeviceFamily</key><array><integer>1</integer><integer>2</integer></array>
<key>UISupportedInterfaceOrientations</key><array>
<string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationLandscapeLeft</string>
<string>UIInterfaceOrientationLandscapeRight</string></array>
</dict></plist>
P
codesign -s - -f $app 2>/dev/null
xcrun simctl status_bar $device override --time 9:41 --batteryState charged --batteryLevel 100
xcrun simctl install $device $app
TEST_RUNNER_SIDE=$side xcodebuild test-without-building -collect-test-diagnostics never -destination "id=$device" \
  -xctestrun $tests/Build/Products/*.xctestrun(om[1]) -only-testing:RecorderTests/RecorderTests/testTurn > $work/turn.txt 2>&1 \
  || { tail -20 $work/turn.txt; exit 1 }
scale=3; [[ $name == iPad* ]] && scale=2
rm -f Devices/Recordings/$name/*(N)
out=Devices/Recordings/$name/frames.txt
echo "# iOS $(xcrun simctl getenv $device SIMULATOR_RUNTIME_VERSION)" > $out
for screen in $(grep -oE '#Preview\("[a-z]+"' Devices/Devices/DevicesApp.swift | cut -d'"' -f2); do
  xcrun simctl launch --console-pty --terminate-running-process $device $id -screen $screen > $work/$screen.txt 2>&1 & launch=$!
  sleep 6
  xcrun simctl io $device screenshot Devices/Recordings/$name/$screen.png 2>/dev/null
  # Three pixels a point would only make the repository bigger.
  sips --resampleWidth $(( $(sips -g pixelWidth Devices/Recordings/$name/$screen.png | tail -1 | grep -oE '[0-9]+$') / scale )) \
    Devices/Recordings/$name/$screen.png > /dev/null
  xcrun simctl terminate $device $id 2>/dev/null; wait $launch || true
  # The last frame of each part is where it came to rest.
  tr -d '\r' < $work/$screen.txt | grep -oE '(FRAME|VALUE) .*' | grep -v ' more ' \
    | awk -v s=$screen '{ last[$1 " " $2] = $0 } END { for (k in last) { split(last[k], w, " "); w[2] = s "." w[2]; line = w[1]; for (i = 2; i in w; i++) line = line " " w[i]; print line } }' | sort >> $out
done
xcrun simctl uninstall $device $id
wc -l $out
