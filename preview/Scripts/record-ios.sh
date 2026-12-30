#!/bin/zsh
# Plays scenarios on iOS and records what it shows, for the examples that changed since the last time.
# Usage: Scripts/record-ios.sh [example | example/scenario ...]    What you name is recorded even if nothing changed.
# It uses simulators of its own, named swiftui-web-1 to 5, which it makes on first use and shuts down at the end.
set -e
cd "${0:A:h:h}"
runtime=com.apple.CoreSimulator.SimRuntime.iOS-26-4
work=$PWD/.build/record-ios; plan=$work/plan.txt; bundle=com.example.swiftuiweb
rm -rf $work/apps $work/log*(N) $work/plan*(N) $work/films*(N); mkdir -p $work/apps; : > $plan
sdk=$(xcrun --sdk iphonesimulator --show-sdk-path)

fingerprint() { # the same as Example.fingerprint() in Tests/BrowserTests/Support/Recordings.swift
  (cd Examples/$1/$1; find . -type f ! -name .DS_Store | sed 's|^\./||' | LC_ALL=C sort | tr '\n' '\0' | xargs -0 cat
   cat $PWD/../Scenarios/$2.scenario) | shasum -a 256 | cut -d' ' -f1
}

typeset -A prints
names=($@); [[ -n $names ]] || names=(Examples/*(/:t))
for example in ${(u)names%%/*}; do
  todo=()
  for scenario in Examples/$example/Scenarios/*.scenario(:t:r); do
    # Checks and videos of drags alone need nothing from iOS. See Scenario.needsIOS.
    grep -qE '^ *(snapshot |film [a-z0-9-]+: (tap|submit))' Examples/$example/Scenarios/$scenario.scenario || continue
    if [[ $# -gt 0 ]] && (( ! ${@[(Ie)$example]} && ! ${@[(Ie)$example/$scenario]} )); then continue; fi
    prints[$example/$scenario]=$(fingerprint $example $scenario)
    old=$(cat Examples/$example/Recordings/$scenario/ios-source.txt 2>/dev/null || true)
    if [[ $# -gt 0 || $old != $prints[$example/$scenario] ]]; then todo+=$scenario; fi
  done
  if (( ! $#todo )); then continue; fi
  echo "Building $example"
  app=$work/apps/$example.app; mkdir -p $app
  project=(Examples/$example/$example/*.xcodeproj(N))
  if (( $#project )); then
    # Xcode builds what comes as a project, with its packages, strings and other files. It writes into the project's
    # folder, so it gets a copy.
    rm -rf $work/$example; cp -R ${project:h} $work/$example
    xcodebuild -quiet -project $work/$example/${project:t} -scheme $example -configuration Debug -derivedDataPath $work/derived-$example \
      -destination "generic/platform=iOS Simulator" ARCHS=arm64 build
    rm -r $app; cp -R $work/derived-$example/Build/Products/Debug-iphonesimulator/$example.app $app
    plutil -remove CFBundleIdentifier $app/Info.plist
  else
    plist=$app/Info.plist; plutil -create xml1 $plist
    catalogs=(Examples/$example/$example/**/*.xcassets(N)); symbols=()
    if (( $#catalogs )); then
      # Asked for the Swift names of colors and images, actool writes nothing else, so it runs twice.
      symbols=$work/apps/$example-symbols.swift
      flags=(--platform iphonesimulator --minimum-deployment-target 26.0 --target-device iphone
        --bundle-identifier $bundle.$example --accent-color AccentColor --output-partial-info-plist $plist)
      xcrun actool $catalogs $flags --compile $app --generate-swift-asset-symbols $symbols \
        --generate-swift-asset-symbol-extensions YES > $work/actool.txt
      xcrun actool $catalogs $flags --compile $app >> $work/actool.txt
      [[ -f $app/Assets.car ]] || { cat $work/actool.txt; exit 1 }
    fi
    shaders=(Examples/$example/$example/**/*.metal(N))
    if (( $#shaders )); then
      # Without it: xcodebuild -downloadComponent MetalToolchain
      xcrun -sdk iphonesimulator metal -mios-simulator-version-min=26.0 $shaders -o $app/default.metallib
    fi
    xcrun swiftc -target arm64-apple-ios26.0-simulator -sdk $sdk -parse-as-library -swift-version 5 \
      -module-name $example Examples/$example/$example/**/*.swift(.) $symbols -o $app/$example
    plutil -insert CFBundleExecutable -string $example $plist
    plutil -insert CFBundleName -string $example $plist
    plutil -insert CFBundleShortVersionString -string 1.0 $plist
    plutil -insert CFBundleVersion -string 1 $plist
    plutil -insert UILaunchScreen -dictionary $plist
  fi
  for scenario in $todo; do
    # An app of its own for every scenario, so none sees what another saved.
    id=$bundle.$example.$scenario; copy=$work/apps/$example-$scenario.app
    cp -R $app $copy; plutil -insert CFBundleIdentifier -string $id $copy/Info.plist
    codesign -s - -f $copy 2>/dev/null
    out=$PWD/Examples/$example/Recordings/$scenario
    printf '%s\t%s\t%s\n' $id $PWD/Examples/$example/Scenarios/$scenario.scenario $out >> $plan
  done
  rm -r $app
done
if [[ ! -s $plan ]]; then echo "Every iOS recording is up to date."; exit 0; fi

# Up to five simulators share the scenarios.
count=$(( ($(wc -l < $plan) + 2) / 3 )); (( count > 5 )) && count=5
devices=()
for i in {1..$count}; do
  device=$(xcrun simctl list devices | grep -E "^ +swiftui-web-$i \(" | grep -oE '[0-9A-F-]{36}' | head -1 || true)
  devices+=${device:-$(xcrun simctl create swiftui-web-$i "iPhone 17 Pro" $runtime)}
done
trap 'for device in $devices; do xcrun simctl shutdown $device 2>/dev/null; done' EXIT
xcodebuild build-for-testing -quiet -project Recorder/Recorder.xcodeproj -scheme Recorder \
  -destination "generic/platform=iOS Simulator" -derivedDataPath $work/derived & build=$!
[[ -x .build/release/slow-video ]] || .toolchain/usr/bin/swift build -c release --product slow-video
film() { # device number. Records the screen in slow motion whenever Recorder/Tests asks for it.
  folder=$work/films-$1; slow=com.apple.UIKit.SimulatorSlowMotionAnimationState
  set_slow() { xcrun simctl spawn $devices[$1] notifyutil -s $slow $2 -p $slow }
  n=0
  while sleep 0.05 && kill -0 $$ 2>/dev/null; do
    [[ -f $folder/request ]] || continue
    result=$(cat $folder/request); rm $folder/request; n=$((n + 1)); raw=$folder/$n.mp4
    set_slow $1 1
    xcrun simctl io $devices[$1] recordVideo --codec h264 $raw 2> $folder/log.txt & recorder=$!
    until grep -q 'Recording started' $folder/log.txt; do sleep 0.02; done
    touch $folder/ready
    until [[ -f $folder/done ]]; do sleep 0.05; done
    kill -INT $recorder; wait $recorder || true
    set_slow $1 0
    mkdir -p ${result:h}; rm $folder/done $folder/ready
    .build/release/slow-video $raw $result || echo "FAILED video $result"
  done
}
play() { # device number
  xcrun simctl bootstatus $devices[$1] -b > /dev/null
  xcrun simctl status_bar $devices[$1] override --time 9:41 --batteryState charged --batteryLevel 100
  mkdir -p $work/films-$1; film $1 >> $work/log-films-$1.txt 2>&1 & filming=$!
  awk -v n=$count -v i=$1 'NR % n == i % n' $plan > $work/plan-$1.txt
  cut -f1 $work/plan-$1.txt | while read id; do
    copy=$work/apps/${${id#$bundle.}/./-}.app
    xcrun simctl install $devices[$1] $copy
  done
  while kill -0 $build 2>/dev/null; do sleep 0.2; done
  # Without the limit a stuck simulator would hold up everything after it.
  TEST_RUNNER_FILMS=$work/films-$1 TEST_RUNNER_PLAN=$work/plan-$1.txt timeout $((60 + 90 * $(wc -l < $work/plan-$1.txt))) \
    xcodebuild test-without-building -collect-test-diagnostics never -destination "id=$devices[$1]" \
    -xctestrun $work/derived/Build/Products/*.xctestrun(om[1]) > $work/log-$1.txt 2>&1 || true
  cut -f1 $work/plan-$1.txt | while read id; do xcrun simctl uninstall $devices[$1] $id; done
  while [[ -f $work/films-$1/ready ]]; do sleep 0.1; done; sleep 2; kill $filming 2>/dev/null || true
}
players=(); for i in {1..$count}; do { trap - EXIT; set +e; play $i } & players+=$!; done
wait $build
# One simulator that fails must not end the others.
for player in $players; do wait $player || true; done
cat $work/log-*.txt > $work/log.txt
while IFS=$'\t' read -r id scenario out; do
  name=${scenario:h:h:t}/${scenario:t:r}
  if grep -qF "RECORDED $out" $work/log.txt && ! grep -qF "FAILED video $out/" $work/log-films-*.txt; then
    mkdir -p $out; echo $prints[$name] > $out/ios-source.txt; echo "Recorded $name"
  else
    failed=1; echo "Failed $name"
  fi
done < $plan
if [[ -n $failed ]]; then grep -hE '^FAILED|error:' $work/log.txt | sort -u | head -20; grep -h FAILED $work/log-films-*.txt; echo "See $work/log.txt"; exit 1; fi
