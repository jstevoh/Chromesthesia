#!/bin/bash
# The plug-in in a real Mac's list of plug-ins (roadmap 2.50): plug-in.sh <folder for its files> <folder for pictures>
# It builds the Mac app with the plug-in inside, has the system find it, runs Apple's own test of it (auval), which a
# plug-in must pass before Logic will open it, and then a small host that plays it and opens its window.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p "$1" "$2"
out=$(cd "$1" && pwd) shots=$(cd "$2" && pwd)
# The system runs no plug-in that has no signature. This one says nobody's name, and needs no key.
if ! xcodebuild build -project Chromesthesia.xcodeproj -scheme Chromesthesia -destination "platform=macOS,arch=$(uname -m)" -derivedDataPath build \
  CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- -quiet > "$out/plug-in.log" 2>&1; then
  grep -E 'error|failed' "$out/plug-in.log" | head -40 || tail -40 "$out/plug-in.log"
  exit 1
fi
app="$PWD/build/Build/Products/Debug/Chromesthesia.app"
inside="$app/Contents/PlugIns/ChromesthesiaPlugIn.appex"
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f "$app"
pluginkit -a "$inside"
trap 'pluginkit -r "$inside"' EXIT
for try in {1..30}; do if auval -a 2> /dev/null | grep -q 'aumu Chrm OmBr'; then break; fi; sleep 1; done
auval -a 2> /dev/null | grep 'aumu Chrm OmBr' || { echo "FAIL  the system doesn't list it"; pluginkit -m -p com.apple.AudioUnit-UI -v; exit 1; }

# Why the plug-in fell over, if it did: the Mac writes that down a few seconds later.
fallen() {
  sleep 8
  for report in ~/Library/Logs/DiagnosticReports/ChromesthesiaPlugIn*.ips; do
    [ -e "$report" ] || continue
    echo "FAIL  the plug-in fell over: $(basename "$report")"
    tail -n +2 "$report" | jq -r '.exception, .termination, .asi, .faultingThread, .lastExceptionBacktrace, (.usedImages as $i | .threads[.faultingThread].frames[:30][] | "\($i[.imageIndex].name) \(.symbol // .imageOffset) \(.sourceFile // ""):\(.sourceLine // "")")' | head -120
    log show --last 5m --style compact --predicate "processID == $(tail -n +2 "$report" | jq .pid)" 2> /dev/null | grep -E 'xception|atal error| E  ' | cut -c1-1500 | head -20 || true
    rm "$report"
    bad=1
  done
}
swiftc -swift-version 6 plug-in-host.swift -o "$out/host" &
host=$!
if auval -v aumu Chrm OmBr > "$out/auval.txt" 2>&1; then echo "ok    Apple's test: $(grep -c PASS "$out/auval.txt") parts pass"
else echo "FAIL  Apple's test"; grep -B 25 -A 4 -E 'FAIL|ERROR' "$out/auval.txt" | head -110 || true; bad=1; fi
fallen # its test may pass on a second go at a plug-in that fell over
grep -i warning "$out/auval.txt" || true
wait $host
"$out/host" "$shots" || bad=1
fallen
exit ${bad:-0}
