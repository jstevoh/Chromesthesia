#!/bin/bash
# Films the takes of the App Store's preview video (roadmap 2.06) in an iPhone's simulator, into film/:
#   ./store-film.sh [name of the simulator] [a clip for the camera's shot]
# scripts/native/store-film.mjs then cuts them. Needs a Mac that keeps up: GitHub's does not. The App/StoreFilm.swift
# in the app plays each take; it is played twice, once for the picture and once for the sound.
# TAKES="2" films only those again and keeps the others. MACLOCK=<maclock.mjs> holds a shared Mac's lock while it records.
set -euo pipefail
name=${1:-iPhone 18 Pro Max}
clip=()
if [ -n "${2:-}" ]; then clip=(-storeFilmClip "$(realpath "$2")"); fi
cd "$(dirname "$0")"
app=org.omnibrains.chromesthesia
id=$(xcrun simctl list devices available -j | jq -r --arg d "$name" '[.devices | to_entries[] | select(.key | contains("iOS")) | .value[] | select(.name == $d)] | last | .udid // empty')
if [ -z "$id" ]; then echo "no simulator called $name" >&2; exit 1; fi
xcodebuild build -project Chromesthesia.xcodeproj -scheme Chromesthesia -destination "id=$id" -derivedDataPath build -quiet
was=$(xcrun simctl list devices -j | jq -r --arg id "$id" '.devices[][] | select(.udid == $id) | .state')
xcrun simctl bootstatus "$id" -b > /dev/null
recorder=
holder=
trap 'letgo; if [ -n "$recorder" ]; then kill -INT "$recorder" 2> /dev/null || true; fi; xcrun simctl status_bar "$id" clear || true; if [ "$was" != Booted ]; then xcrun simctl shutdown "$id" || true; fi' EXIT
xcrun simctl status_bar "$id" override --time 9:41 --batteryState discharging --batteryLevel 100 --dataNetwork wifi --wifiBars 3 --cellularMode active --cellularBars 4
xcrun simctl install "$id" build/Build/Products/Debug-iphonesimulator/Chromesthesia.app
if [ -z "${TAKES:-}" ]; then rm -rf film; fi
mkdir -p film

hold() {
  if [ -z "${MACLOCK:-}" ]; then return; fi
  rm -f film/held
  node "$MACLOCK" run --label "chromesthesia preview film" --timeout 120 --max-wait 14400 -- sh -c 'touch film/held; exec sleep 110' &
  holder=$!
  until [ -e film/held ]; do kill -0 $holder || exit 1; sleep 0.2; done
}
letgo() { if [ -n "$holder" ]; then kill $holder 2> /dev/null || true; wait $holder || true; holder=; fi; }
now() { perl -MTime::HiRes=time -e 'printf "%.3f\n", time'; }
# Waits until the file $1 has the words $2, at most $3 seconds.
await() {
  for ((try = 0; try < $3 * 5; try++)); do
    if grep -q "$2" "$1"; then return; fi
    if grep '^store film fails' "$1" >&2; then exit 1; fi
    sleep 0.2
  done
  echo "waited $3 s for '$2' in $1:" >&2; cat "$1" >&2; exit 1
}
play() { # take, its log, more arguments
  local take=$1 log=$2; shift 2
  xcrun simctl terminate "$id" $app 2> /dev/null || true
  : > "$log"
  xcrun simctl launch --terminate-running-process --stdout="$PWD/$log" "$id" $app --first-visit --no-recordings-yet -hasPlayed YES -storeFilm "$take" ${clip[@]+"${clip[@]}"} "$@" > /dev/null
}

play 1 film/warm.log; await film/warm.log '^store film ends' 120 # the first launch is slow, and is not kept
sleep "${SETTLE:-60}" # a simulator that has just started keeps the Mac busy
for take in ${TAKES:-1 2 3}; do
  hold
  xcrun simctl io "$id" recordVideo --codec h264 --force "film/take-$take.mov" 2> film/recorder.log &
  recorder=$!
  await film/recorder.log 'Recording started' 30
  began=$(now)
  play $take "film/take-$take.log"; await "film/take-$take.log" '^store film ends' 90
  kill -INT $recorder; wait $recorder || true
  recorder=
  letgo
  play $take "film/sound-$take.log" -storeFilmSound YES; await "film/sound-$take.log" '^store film sound' 90
  cp "$(sed -n 's/^store film sound //p' "film/sound-$take.log")" "film/take-$take.wav"
  # Where in the film the sound begins.
  sed -n 's/^store film rolls //p' "film/take-$take.log" | awk -v began="$began" '{ printf "%.3f\n", $1 - began }' > "film/take-$take.at"
  echo "take $take: rolls at $(cat "film/take-$take.at") s"
done
xcrun simctl terminate "$id" $app || true
