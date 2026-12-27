#!/bin/bash
# Stops what a simulator does for itself while an app is tested in it: ./quiet-simulator.sh <its id>
set -euo pipefail
id=$1
# The simulator's own services that the app doesn't use: they and the log they filled took 200 to 250 of an Intel
# Mac's 400 % all through the tests, one looking for faces in the photos, one asking for Apple's push service again
# and again. A look at the screen then took 30 s, and tests failed on it by turns.
running() { xcrun simctl spawn "$id" launchctl list | awk '$3 ~ /^com\.apple\.(mediaanalysisd|photoanalysisd|apsd)/ { print $3 }'; }
for service in $(running); do
  xcrun simctl spawn "$id" launchctl disable "user/$(id -u)/$service" || true
  xcrun simctl spawn "$id" launchctl bootout "user/$(id -u)/$service" || xcrun simctl spawn "$id" launchctl remove "$service" || true
done
echo "services that would not stop: $(running | xargs)"
