#!/bin/bash
# Runs the UI tests in the newest simulator of a kind (iPhone or iPad), on the build that
# `xcodebuild build-for-testing` left in build/, and keeps their pictures in shots/.
set -euo pipefail
kind=$1
wanted=$kind
if [ "$kind" = iPad ]; then wanted="iPad mini"; fi # the fewest pixels to draw without a graphics chip
id=$(xcrun simctl list devices available -j | jq -r --arg d "$wanted" '[.devices | to_entries | sort_by(.key | capture("iOS-(?<a>[0-9]+)-(?<b>[0-9]+)") // {a:"0",b:"0"} | [(.a|tonumber), (.b|tonumber)]) | reverse | .[] | select(.key | contains("iOS")) | .value[] | select(.name | startswith($d))][0].udid')
xcrun simctl list devices | grep "$id"
rm -rf "$kind.xcresult" "$kind-pictures"
xcrun simctl bootstatus "$id" -b > /dev/null # started and settled before the tests' own clocks run
if [ "$(uname -m)" = x86_64 ]; then # GitHub's Intel Macs draw without a graphics chip: 4 pictures a second will do
  xcrun simctl spawn "$id" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
fi
# The simulator's own services that the app doesn't use: they took 200 to 250 of an Intel Mac's 400 % all through the
# tests, one looking for faces in the photos, one asking for Apple's push service again and again. A look at the
# screen then took 30 s, and tests failed on it by turns.
ps -Ao %cpu,command -r | grep -E "mediaanalysisd|/apsd|photoanalysisd|diagnosticd" | grep -v grep | cut -c1-220 || true
for service in com.apple.mediaanalysisd com.apple.photoanalysisd com.apple.apsd; do
  label=$(xcrun simctl spawn "$id" launchctl list | awk -v s="$service" 'index($3, s) == 1 { print $3; exit }')
  if [ -z "$label" ]; then echo "no $service in the simulator"; continue; fi
  xcrun simctl spawn "$id" launchctl disable "user/$(id -u)/$label" || true
  xcrun simctl spawn "$id" launchctl bootout "user/$(id -u)/$label" || xcrun simctl spawn "$id" launchctl remove "$label" || true
  if xcrun simctl spawn "$id" launchctl list | grep -qF "$label"; then echo "$label goes on"; else echo "$label is stopped"; fi
done
# A simulator that has just started still does work of its own, and the test runner gives up on it:
# "Timed out waiting for AX loaded notification". So the app is opened once first.
app=build/Build/Products/Debug-iphonesimulator/Chromesthesia.app
xcrun simctl install "$id" "$app"
xcrun simctl launch "$id" "$(plutil -extract CFBundleIdentifier raw "$app/Info.plist")"
# Then until the Mac has half its time to spare, or six minutes, which an Intel Mac there nearly always
# needs in full. A simulator that says it has started
# goes on with work of its own, and one look at the screen by the first test then took over 30 s.
for try in {1..24}; do
  busy=$(top -l 2 -s 10 -n 6 -o cpu -stats command,cpu | awk '/^Processes:/ { sample++ } sample == 2')
  spare=$(awk '/^CPU usage:/ { print int($7) }' <<< "$busy")
  echo "$(date +%T) the Mac has ${spare:=0} % to spare: $(awk 'p && NF { printf "%s, ", $0 } /^COMMAND/ { p = 1 }' <<< "$busy" | tr -s ' ')"
  if [ "$spare" -ge 50 ]; then break; fi
  sleep 5
done
use() {
  failed=0
  rm -rf "$kind.xcresult"
  xcodebuild test-without-building -project Chromesthesia.xcodeproj -scheme Chromesthesia -destination "id=$id" -derivedDataPath build -resultBundlePath "$kind.xcresult" -quiet || failed=$?
  # Tests of ours that ran, whatever came of them.
  ran=$(xcrun xcresulttool get test-results tests --path "$kind.xcresult" | jq '[.. | objects | select(.nodeType? == "Test Case" and (.name | startswith("test")))] | length' || echo 0)
}
use
# Once more only when the runner did not start and so no test ran. A test that fails, fails.
if [ "$failed" != 0 ] && [ "${ran:-0}" = 0 ]; then echo "no test ran: once more"; use; fi
# When something failed: did the app crash, or did the system end it or never start it?
if [ "$failed" != 0 ]; then
  find ~/Library/Logs/DiagnosticReports -name '*Chromesthesia*' -mmin -60 -print -exec head -c 20000 {} \; 2>/dev/null || true
  echo "what the simulator says of the app's comings and goings"
  xcrun simctl spawn "$id" log show --last 25m --style compact --predicate '(process == "SpringBoard" OR process == "runningboardd" OR process == "launchd_sim") AND eventMessage CONTAINS "org.omnibrains.chromesthesia" AND NOT eventMessage CONTAINS "uitests"' 2>/dev/null |
    grep -iE "launch|exit|terminat|crash|watchdog|kill|foreground|died|denied|fail" | cut -c1-300 | tail -120 || true
  echo "what the app says itself"
  xcrun simctl spawn "$id" log show --last 45m --style compact --predicate 'subsystem == "org.omnibrains.chromesthesia"' 2>/dev/null | cut -c1-300 | tail -40 || true
fi
xcrun simctl shutdown "$id" || true
xcrun xcresulttool get test-results tests --path "$kind.xcresult" | jq -r '.. | objects | if .nodeType? == "Test Case" then "\(.result): \(.name), \(.duration)" elif .nodeType? == "Failure Message" then "  \(.name)" else empty end' || true
xcrun xcresulttool export attachments --path "$kind.xcresult" --output-path "$kind-pictures"
echo "screen recordings kept: $(find "$kind-pictures" -name '*.mp4' | wc -l)" # none: filming takes the Mac's time from the app
mkdir -p shots
# "1-opens_0_<id>.png" in the manifest becomes iPhone-1-opens.png.
jq -r '.[].attachments[] | [.exportedFileName, .suggestedHumanReadableName] | @tsv' "$kind-pictures/manifest.json" |
  while IFS=$'\t' read -r file name; do
    case $file in *.png) cp "$kind-pictures/$file" "shots/$kind-${name%%_*}.png" ;;
      *) if [ "${name%%_*}" = measured ]; then echo "$kind $(cat "$kind-pictures/$file")"; fi ;; esac
  done
# When a test failed: each of its steps with the time it began, and what was on the screen at the end.
if [ "$failed" != 0 ]; then
  xcrun xcresulttool get test-results tests --path "$kind.xcresult" | jq -r '.. | objects | select(.nodeType? == "Test Case" and .result == "Failed") | .nodeIdentifier' |
    while read -r test; do
      echo "steps of $test"
      xcrun xcresulttool get test-results activities --test-id "$test" --path "$kind.xcresult" |
        jq -r '.. | objects | select(.title? and .startTime?) | "\(.startTime | todate) \(.title)"' | head -200 || true
    done
  last=$(jq -r '[.[].attachments[] | select(.suggestedHumanReadableName | startswith("App UI hierarchy"))] | sort_by(.timestamp) | last | .exportedFileName // empty' "$kind-pictures/manifest.json")
  if [ -n "$last" ]; then head -c 30000 "$kind-pictures/$last"; fi
fi
exit "$failed"
