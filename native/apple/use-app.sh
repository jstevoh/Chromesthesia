#!/bin/bash
# Runs the UI tests in the newest simulator of a kind (iPhone or iPad), on the build that
# `xcodebuild build-for-testing` left in build/, and keeps their pictures in shots/. With a second word only that class of tests.
set -euo pipefail
kind=$1
only=UITests${2:+/$2}
# REPEAT=10 runs them that many times, each with the app started anew; one that fails fails all.
wanted=$kind
if [ "$kind" = iPad ]; then wanted="iPad mini"; fi # the fewest pixels to draw without a graphics chip
id=$(xcrun simctl list devices available -j | jq -r --arg d "$wanted" '[.devices | to_entries | sort_by(.key | capture("iOS-(?<a>[0-9]+)-(?<b>[0-9]+)") // {a:"0",b:"0"} | [(.a|tonumber), (.b|tonumber)]) | reverse | .[] | select(.key | contains("iOS")) | .value[] | select(.name | startswith($d))][0].udid')
xcrun simctl list devices | grep "$id"
rm -rf "$kind.xcresult" "$kind-pictures"
xcrun simctl bootstatus "$id" -b > /dev/null # started and settled before the tests' own clocks run
if [ "$(uname -m)" = x86_64 ]; then # GitHub's Intel Macs draw without a graphics chip: 4 pictures a second will do
  xcrun simctl spawn "$id" defaults write com.apple.Accessibility ReduceMotionEnabled -bool true
fi
./quiet-simulator.sh "$id"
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
# A test has eight minutes; the longest takes about four and a half. On 2026-12-26 the iPhone stood still in one test
# until the step's hour was over: no log, no reason, and the tests after it never ran. Past its time a test fails,
# the next one starts, and Xcode writes down what every program was doing (printed at the end).
# What the Mac was busy with, every 15 s, for a test that failed. ps reads what the system counts anyway.
while sleep 15; do echo "$(date -u +%FT%T) load $(sysctl -n vm.loadavg) $(ps -Aro pcpu=,comm= | head -5 | awk '{ n = split($0, part, "/"); print $1, part[n] }' | tr '\n' ',')"; done > "$kind-busy.txt" 2> /dev/null &
watching=$!
trap 'kill $watching 2>/dev/null || true' EXIT
use() {
  failed=0
  rm -rf "$kind.xcresult"
  xcodebuild test-without-building -project Chromesthesia.xcodeproj -scheme Chromesthesia -destination "id=$id" -derivedDataPath build -resultBundlePath "$kind.xcresult" -only-testing:"$only" ${REPEAT:+-test-iterations "$REPEAT"} -test-timeouts-enabled YES -default-test-execution-time-allowance 480 -maximum-test-execution-time-allowance 480 -quiet || failed=$?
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
xcrun simctl spawn "$id" log show --last 70m --style compact --predicate 'subsystem == "org.omnibrains.chromesthesia" AND category == "touch"' 2>/dev/null | cut -c1-700 > "$kind-touches.txt" || true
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
        jq -r '.. | objects | select(.title? and .startTime?) | "\(.startTime | todate) \(.title)"' > "$kind-steps.txt" || true
      # Not its hundreds of looks at the screen, which once pushed the tap that failed out of these 200 lines.
      grep -vE 'Z (Find|Checking|Capturing|Requesting|Debug description|Wait for|Ignoring|kXCT)' "$kind-steps.txt" | tail -200 || true
      read -r from to < <(awk '{ at = substr($1, 1, 19) } !from || at < from { from = at } at > to { to = at } END { print from, to }' "$kind-steps.txt") || true
      echo "touches the app got in $test, $from to $to"
      awk -v from="$from" -v to="$to" '{ at = $1 "T" substr($2, 1, 8) } at >= from && at <= to' "$kind-touches.txt" || true
      echo "what the Mac was busy with"
      awk -v from="$from" -v to="$to" '{ at = substr($1, 1, 19) } at >= from && at <= to' "$kind-busy.txt" || true
    done
  last=$(jq -r '[.[].attachments[] | select(.suggestedHumanReadableName | startswith("App UI hierarchy"))] | sort_by(.timestamp) | last | .exportedFileName // empty' "$kind-pictures/manifest.json")
  if [ -n "$last" ]; then head -c 30000 "$kind-pictures/$last"; fi
  jq -r '.[].attachments[] | select(.suggestedHumanReadableName | test("spindump"; "i")) | .exportedFileName' "$kind-pictures/manifest.json" |
    while read -r dump; do
      echo "what the app was doing as a test ran out of time"
      { gunzip -cf "$kind-pictures/$dump" 2>/dev/null || cat "$kind-pictures/$dump"; } | awk '/^Process: / { app = /Chromesthesia \[/ } app' | cut -c1-220 | head -400 || true
    done
fi
exit "$failed"
