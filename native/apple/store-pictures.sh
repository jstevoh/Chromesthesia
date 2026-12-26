#!/bin/bash
# Takes the App Store's pictures (roadmap 2.06) of one device into store/, as they are on its screen:
#   ./store-pictures.sh iPhone-large | iPhone-medium | iPad | Mac [build]
# With `build` it only builds the app for it, which has to come first.
# scripts/native/store-pictures.mjs then puts each under its caption, at the size Apple asks for.
# The Mac's should come from a Mac with a Retina screen: GitHub's has none, and its pictures are only a draft.
set -euo pipefail
cd "$(dirname "$0")"
device=$1
only=${2:-}
mkdir -p store
if [ "$only" = build ]; then
  # The Mac's is signed, by nobody, or the system would not run the plug-in for picture 9.
  if [ "$device" = Mac ]; then what=(build -destination "platform=macOS,arch=$(uname -m)" CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=-); else what=(build-for-testing -destination 'generic/platform=iOS Simulator' ARCHS="$(uname -m)"); fi
  exec xcodebuild "${what[@]}" -project Chromesthesia.xcodeproj -scheme Chromesthesia -derivedDataPath build -quiet
fi
if [ "$device" = Mac ]; then
  for scene in 1 3 4 5 6 7 8; do
    said=$(mktemp)
    open -n --stdout "$said" build/Build/Products/Debug/Chromesthesia.app --args --first-visit --no-recordings-yet -hasPlayed YES -storeScene $scene
    for try in {1..240}; do if grep -q '^store scene' "$said"; then break; fi; sleep 1; done
    cat "$said"
    screencapture -x -o -l"$(sed -n 's/^store scene .* in window //p' "$said")" "store/Mac-$scene.png"
    pkill -f "Debug/Chromesthesia.app/Contents/MacOS/Chromesthesia" # only the copy built here
    sleep 2
  done
  # 9, the plug-in in a window of its own, as plug-in.sh opens it.
  app="$PWD/build/Build/Products/Debug/Chromesthesia.app"
  /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
  pluginkit -a "$app/Contents/PlugIns/ChromesthesiaPlugIn.appex"
  trap 'pluginkit -r "$app/Contents/PlugIns/ChromesthesiaPlugIn.appex"' EXIT
  for try in {1..30}; do if auval -a 2> /dev/null | grep -q 'aumu Chrm OmBr'; then break; fi; sleep 1; done
  swiftc -swift-version 6 plug-in-host.swift -o build/plug-in-host
  build/plug-in-host store Mac-9
else
  case $device in
    iPhone-large) name="iPhone 17 Pro Max" ;; # 1320 x 2868
    iPhone-medium) name="iPhone 17 Pro" ;; # 1206 x 2622
    iPad) name="iPad Pro 13-inch" ;; # 2752 x 2064
    *) echo "which device?" >&2; exit 2 ;;
  esac
  id=$(xcrun simctl list devices available -j | jq -r --arg d "$name" '[.devices | to_entries | map(select(.key | contains("iOS"))) | sort_by(.key | capture("iOS-(?<a>[0-9]+)-(?<b>[0-9]+)") | [(.a|tonumber), (.b|tonumber)]) | reverse | .[].value[] | select(.name == $d or (.name | startswith($d + " (")))][0].udid // empty')
  if [ -z "$id" ]; then echo "no simulator called $name" >&2; exit 1; fi
  xcrun simctl bootstatus "$id" -b > /dev/null
  ./quiet-simulator.sh "$id"
  # As Apple's own pictures have it.
  xcrun simctl status_bar "$id" override --time 9:41 --batteryState discharging --batteryLevel 100 --dataNetwork wifi --wifiBars 3 --cellularMode active --cellularBars 4
  rm -rf "$device.xcresult" "$device-store"
  failed=0
  # What the app is busy with, once a minute: the last few are printed if a picture doesn't come.
  rm -rf "$device-busy"; mkdir "$device-busy"
  while sleep 60; do
    app=$(pgrep -n -f 'Chromesthesia.app/Chromesthesia' || true)
    if [ -n "$app" ]; then sample "$app" 2 -mayDie -file "$device-busy/$(date +%H%M%S).txt" > /dev/null 2>&1 || true; fi
  done &
  watching=$!
  TEST_RUNNER_STORE_PICTURES=1 xcodebuild test-without-building -project Chromesthesia.xcodeproj -scheme Chromesthesia -destination "id=$id" -derivedDataPath build -resultBundlePath "$device.xcresult" -only-testing:UITests/StorePictures -quiet || failed=$?
  kill "$watching" || true
  xcrun simctl shutdown "$id" || true
  xcrun xcresulttool export attachments --path "$device.xcresult" --output-path "$device-store"
  jq -r '.[].attachments[] | [.exportedFileName, .suggestedHumanReadableName] | @tsv' "$device-store/manifest.json" |
    while IFS=$'\t' read -r file name; do case ${name%%_*} in [1-8]) cp "$device-store/$file" "store/$device-${name%%_*}.${file##*.}" ;; esac; done
  if [ "$failed" != 0 ]; then
    xcrun xcresulttool get test-results tests --path "$device.xcresult" | jq -r '.. | objects | select(.nodeType? == "Failure Message") | .name' || true
    for busy in $(find "$device-busy" -name '*.txt' | sort | tail -3); do echo "at $(basename "$busy" .txt)"; sed -n '/^Call graph/,/^Total number/p' "$busy" | head -90 | cut -c1-240; done
    # The screen as it was then, in the job's log: scripts/native/pictures.mjs reads it back.
    last=$(jq -r '[.[].attachments[] | select(.exportedFileName | endswith(".jpeg"))] | sort_by(.timestamp) | last | .exportedFileName // empty' "$device-store/manifest.json")
    if [ -n "$last" ]; then mkdir -p shots; sips -s format png "$device-store/$last" --out "shots/$device-failed.png" > /dev/null; ./print-pictures.sh; fi
    exit "$failed"
  fi
fi
for picture in store/"$device"-*; do echo "$picture: $(sips -g pixelWidth -g pixelHeight "$picture" | awk '/pixel/ { print $2 }' | xargs)"; done
wanted=7; if [ "$device" = Mac ]; then wanted=8; fi
if [ "$(find store -name "$device-*" | wc -l)" -ne "$wanted" ]; then echo "not all $wanted pictures came" >&2; exit 1; fi
