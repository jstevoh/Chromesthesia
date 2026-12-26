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
  if [ "$device" = Mac ]; then what=(build -destination 'generic/platform=macOS' CODE_SIGNING_ALLOWED=NO); else what=(build-for-testing -destination 'generic/platform=iOS Simulator' ARCHS="$(uname -m)"); fi
  exec xcodebuild "${what[@]}" -project Chromesthesia.xcodeproj -scheme Chromesthesia -derivedDataPath build -quiet
fi
if [ "$device" = Mac ]; then
  for scene in 1 3 4 5 6 7 8; do
    said=$(mktemp)
    open -n --stdout "$said" build/Build/Products/Debug/Chromesthesia.app --args --first-visit --no-recordings-yet -hasPlayed YES -storeScene $scene
    for try in {1..120}; do if grep -q '^store scene' "$said"; then break; fi; sleep 1; done
    cat "$said"
    screencapture -x -o -l"$(sed -n 's/^store scene .* in window //p' "$said")" "store/Mac-$scene.png"
    pkill -f "Debug/Chromesthesia.app/Contents/MacOS/Chromesthesia" # only the copy built here
    sleep 2
  done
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
  TEST_RUNNER_STORE_PICTURES=1 xcodebuild test-without-building -project Chromesthesia.xcodeproj -scheme Chromesthesia -destination "id=$id" -derivedDataPath build -resultBundlePath "$device.xcresult" -only-testing:UITests/StorePictures -quiet || failed=$?
  xcrun simctl shutdown "$id" || true
  xcrun xcresulttool export attachments --path "$device.xcresult" --output-path "$device-store"
  jq -r '.[].attachments[] | [.exportedFileName, .suggestedHumanReadableName] | @tsv' "$device-store/manifest.json" |
    while IFS=$'\t' read -r file name; do case ${name%%_*} in [1-8]) cp "$device-store/$file" "store/$device-${name%%_*}.${file##*.}" ;; esac; done
  if [ "$failed" != 0 ]; then exit "$failed"; fi
fi
for picture in store/"$device"-*; do echo "$picture: $(sips -g pixelWidth -g pixelHeight "$picture" | awk '/pixel/ { print $2 }' | xargs)"; done
if [ "$(find store -name "$device-*" | wc -l)" -ne 7 ]; then echo "not all seven pictures came" >&2; exit 1; fi
