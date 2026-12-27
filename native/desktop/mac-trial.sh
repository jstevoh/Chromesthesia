#!/bin/bash
# The desktop plug-in on a real Mac (roadmap 2.75): mac-trial.sh <folder for its files> <folder for pictures>
# It builds all three formats for both kinds of Mac, then has them judged: the plug-in's own tests, Steinberg's of the
# VST3, a small CLAP host, Apple's auval (which a plug-in must pass before Logic opens it), and their windows, opened
# and used the way a host does. The Audio Unit is put in the person's Library for that, and taken out again.
set -euo pipefail
cd "$(dirname "$0")"
if [ -z "${CI:-}" ]; then # the owner's own Mac: other work there goes first, and its disk is small
  if pgrep -lx 'xcodebuild|swift-build|swift-test|ninja|cmake|clang|ld|XCTRunner|xctest|auval'; then echo "FAIL  another build or test is running; wait for it"; exit 1; fi
  free=$(df -g "$HOME" | awk 'NR == 2 { print $4 }')
  [ "$free" -ge 15 ] || { echo "FAIL  $free GB free, 15 are needed"; exit 1; }
fi
mkdir -p "$1" "$2"
out=$(cd "$1" && pwd) shots=$(cd "$2" && pwd) name="Chromesthesia Desktop"
if ! { cmake -S . -B "$out" -DCMAKE_OSX_ARCHITECTURES='x86_64;arm64' && cmake --build "$out" --parallel "$(sysctl -n hw.ncpu)" -- -k; } > "$out/build.log" 2>&1; then
  grep -E -A6 'error:|Undefined symbols|CMake Error' "$out/build.log" | head -150 || tail -60 "$out/build.log"
  exit 1
fi
grep -E -A4 "native/(desktop|core)/.*warning:" "$out/build.log" | head -60 || true
# The system loads nothing without a signature. This one says nobody's name, and needs no key.
for kind in clap vst3 component; do
  codesign --force --sign - "$out/$name.$kind"
  codesign --verify --strict "$out/$name.$kind"
  echo "ok    $kind: $(lipo -archs "$out/$name.$kind/Contents/MacOS/$name"), $(du -sh "$out/$name.$kind" | cut -f1 | tr -d ' ')"
done

home="$HOME/Library/Audio/Plug-Ins/Components/$name.component"
[ ! -e "$home" ] || { echo "FAIL  $home is there already"; exit 1; }
trap 'rm -rf "$home"' EXIT
mkdir -p "$(dirname "$home")"
cp -R "$out/$name.component" "$home"
[ -z "${CI:-}" ] || killall -9 AudioComponentRegistrar 2> /dev/null || true # so that it looks again
isListed=
for try in {1..15}; do # auval -a itself takes 2 s. Not into grep -q: that hangs up at a match, and pipefail calls it a failure
  if [[ "$(auval -a 2> /dev/null || true)" == *'aumu ChrD OmBr'* ]]; then isListed=1; break; fi
  sleep 1
done
[ -n "$isListed" ] || echo "note  macOS doesn't list the Audio Unit, so auval and window-au will fail. AudioComponentRegistrar may not see a Components folder that was made after it began: log out and in, and try again (it ignores a plain killall)"

# try <what> <command>: all at once, each to a file of its own.
names=() ids=()
try() { local what=$1; shift; "$@" > "$out/$what.txt" 2>&1 & names+=("$what"); ids+=($!); }
try auval auval -v aumu ChrD OmBr
try own "$out/chroma-desktop-test"
try clap "$out/chroma-clap-test" "$out/$name.clap/Contents/MacOS/$name"
try vst3 "$out/chroma-vst3-test" "$out/$name.vst3"
try window-vst3 "$out/chroma-window-test" "$out/$name.vst3" "$shots"
try window-au "$out/chroma-window-test" au "$shots"
bad=0
for k in "${!ids[@]}"; do
  if wait "${ids[$k]}"; then echo "ok    ${names[$k]}: $(grep -v '^-*$' "$out/${names[$k]}.txt" | tail -1)"; else bad=1; echo "FAIL  ${names[$k]}"; grep -E -B3 -A6 'FAIL|ERROR' "$out/${names[$k]}.txt" | head -60; tail -25 "$out/${names[$k]}.txt"; fi
done
grep -i warning "$out/auval.txt" || true
exit $bad
