#!/bin/bash
# The release build for iPhone and iPad, as an archive: archive.sh <folder> <build number> <team id>
# It needs no key and no certificate. The archive is signed "ad hoc", which keeps what the app
# asks Apple for (iCloud) inside it; the real signature comes with the upload (app-store.mjs).
# The Apple workflow makes one on every pull request, with a made-up team, so that a release
# build that breaks is seen there and not on the day of a release.
set -euo pipefail
cd "$(dirname "$0")"
out=$1 build=$2 team=$3
mkdir -p "$out"
if ! xcodebuild archive -project Chromesthesia.xcodeproj -scheme Chromesthesia -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$out/Chromesthesia.xcarchive" -derivedDataPath "$out/release" \
  CODE_SIGN_STYLE=Automatic CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES \
  DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build" -quiet > "$out/archive.log" 2>&1; then
  grep -E 'error|failed' "$out/archive.log" | head -40 || tail -40 "$out/archive.log"
  exit 1
fi

app="$out/Chromesthesia.xcarchive/Products/Applications/Chromesthesia.app"
said() { /usr/libexec/PlistBuddy -c "Print :$1" "$app/Info.plist"; }
rule() { if [ "$2" == "$3" ]; then echo "ok    $1: $2"; else echo "FAIL  $1: '$2', not '$3'"; bad=1; fi; }
bad=0
codesign -d --entitlements - --xml "$app" > "$out/asks.plist" 2>/dev/null
rule 'app' "$(said CFBundleIdentifier)" org.omnibrains.chromesthesia
rule 'build number' "$(said CFBundleVersion)" "$build"
rule 'no question about encryption' "$(said ITSAppUsesNonExemptEncryption)" false
rule 'plays in the background' "$(said UIBackgroundModes:0)" audio
rule 'for iPhones' "$(lipo -archs "$app/Chromesthesia")" arm64
rule 'iCloud' "$(/usr/libexec/PlistBuddy -c 'Print :com.apple.developer.ubiquity-kvstore-identifier' "$out/asks.plist" 2>&1)" "$team.org.omnibrains.chromesthesia"
# Apple refuses an app without its privacy manifest. What it must say, check:testflight holds against the code.
privacy() { plutil -convert xml1 -o - "$1/PrivacyInfo.xcprivacy"; }
if [ -s "$app/PrivacyInfo.xcprivacy" ] && [ "$(privacy "$app")" == "$(privacy App)" ]; then told='as in App'; else told='missing, or another'; fi
rule 'privacy manifest' "$told" 'as in App'
rule 'icon' "$(said CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName)" AppIcon
# The plug-in (roadmap 2.50) is built with every release, and goes into the app with version 1.1: take
# EXCLUDED_SOURCE_FILE_NAMES out of the app's Release settings and turn this rule round.
rule 'plug-ins inside' "$(ls "$app/PlugIns" 2> /dev/null | tr '\n' ' ')" ''
exit $bad
