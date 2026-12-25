#!/bin/bash
# Shows the Mac app's picture on a second screen that second-screen.m pretends to join, and looks at
# both screens (roadmap 2.70). Needs the Debug app in build/; run it from native/apple.
set -euo pipefail
out=${RUNNER_TEMP:-/tmp}
clang -fobjc-arc -framework Foundation -framework CoreGraphics tools/second-screen.m -o "$out/second-screen"
"$out/second-screen" > "$out/screen.txt" 2>&1 &
screen=$!
trap 'kill $screen 2> /dev/null || true; pkill -x Chromesthesia || true' EXIT
for try in {1..20}; do if grep -q '^second screen' "$out/screen.txt"; then break; fi; sleep 1; done
cat "$out/screen.txt"
grep -q '^second screen: made' "$out/screen.txt"
mkdir -p shots
rm -f "$out/show.txt"
open --stdout "$out/show.txt" build/Build/Products/Debug/Chromesthesia.app --args -checkShow YES -hasPlayed YES
bad=0
# The middle colour of a whole picture, red, green and blue: it is made one pixel large.
middle() { sips -s format bmp -z 1 1 "$1" --out "$out/one.bmp" > /dev/null; xxd -p -s "$((16#$(xxd -p -s 10 -l 1 "$out/one.bmp")))" -l 3 "$out/one.bmp" | sed 's/\(..\)\(..\)\(..\)/\3 \2 \1/'; }
look() { # a word the app says, and whether light or black should be on the wall then
  for try in {1..90}; do if grep -q "^show $1:" "$out/show.txt" 2> /dev/null; then break; fi; sleep 1; done
  if ! grep "^show $1:" "$out/show.txt"; then echo "FAIL  the app never said '$1'"; bad=1; return; fi
  screencapture -x "shots/Mac-3-$1-controls.png" "shots/Mac-3-$1-wall.png"
  read -r r g b <<< "$(middle "shots/Mac-3-$1-wall.png")"
  local light=$((16#$r + 16#$g + 16#$b))
  if [ "$2" = light ] && [ "$light" -lt 40 ]; then echo "FAIL  the wall is black: $r $g $b"; bad=1
  elif [ "$2" = black ] && [ "$light" -gt 3 ]; then echo "FAIL  the wall is not black: $r $g $b"; bad=1
  else echo "ok    the wall is $2: $r $g $b"; fi
}
look picture light
look video light
look filter light
look black black
for try in {1..30}; do if grep -q '^show ended:' "$out/show.txt"; then break; fi; sleep 1; done
grep '^show ended:' "$out/show.txt" || bad=1
if grep -q ' WRONG' "$out/show.txt"; then echo "FAIL  the app found something wrong"; bad=1; fi
exit $bad
