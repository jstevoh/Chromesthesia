#!/bin/bash
# The release build as an archive, for iPhone and iPad or for the Mac: archive.sh <folder> <build number> <team id> [macOS]
# It needs no key and no certificate. The archive is signed "ad hoc", which keeps what the app
# asks Apple for (iCloud) inside it; the real signature comes with the upload (app-store.mjs).
# The Apple workflow makes one on every pull request, with a made-up team, so that a release
# build that breaks is seen there and not on the day of a release.
set -euo pipefail
cd "$(dirname "$0")"
out=$1 build=$2 team=$3 system=${4:-iOS}
mkdir -p "$out"
if ! xcodebuild archive -project Chromesthesia.xcodeproj -scheme Chromesthesia -configuration Release \
  -destination "generic/platform=$system" -archivePath "$out/Chromesthesia.xcarchive" -derivedDataPath "$out/release" \
  CODE_SIGN_STYLE=Automatic CODE_SIGN_IDENTITY=- AD_HOC_CODE_SIGNING_ALLOWED=YES \
  DEVELOPMENT_TEAM="$team" CURRENT_PROJECT_VERSION="$build" -quiet > "$out/archive.log" 2>&1; then
  grep -E 'error|failed' "$out/archive.log" | head -40 || tail -40 "$out/archive.log"
  exit 1
fi

app="$out/Chromesthesia.xcarchive/Products/Applications/Chromesthesia.app"
inside=$app
if [ "$system" == macOS ]; then inside=$app/Contents; fi
said() { /usr/libexec/PlistBuddy -c "Print :$1" "$inside/Info.plist"; }
asks() { /usr/libexec/PlistBuddy -c "Print :$1" "$out/asks.plist" 2>&1; }
rule() { if [ "$2" == "$3" ]; then echo "ok    $1: $2"; else echo "FAIL  $1: '$2', not '$3'"; bad=1; fi; }
bad=0
# Apple refuses an app without its privacy manifest. What it must say, check:testflight holds against the code.
privacy() { plutil -convert xml1 -o - "$1/PrivacyInfo.xcprivacy"; }
manifest() { if [ -s "$1/PrivacyInfo.xcprivacy" ] && [ "$(privacy "$1")" == "$(privacy App)" ]; then echo 'as in App'; else echo 'missing, or another'; fi; }
codesign -d --entitlements - --xml "$app" > "$out/asks.plist" 2>/dev/null
rule 'app' "$(said CFBundleIdentifier)" org.omnibrains.chromesthesia
rule 'build number' "$(said CFBundleVersion)" "$build"
rule 'no question about encryption' "$(said ITSAppUsesNonExemptEncryption)" false
# The plug-in (roadmap 2.50) is built with every release, and goes into the app with version 1.1: take
# EXCLUDED_SOURCE_FILE_NAMES out of the app's Release settings and turn this rule round.
rule 'plug-ins inside' "$(ls "$inside/PlugIns" 2> /dev/null | tr '\n' ' ')" ''
if [ "$system" == macOS ]; then
  # What the Mac App Store asks for beside that: the sandbox, a category, and both kinds of Mac for macOS 15.
  rule 'for every Mac' "$(lipo -archs "$inside/MacOS/Chromesthesia" | tr ' ' '\n' | sort | xargs)" 'arm64 x86_64'
  rule 'from macOS' "$(said LSMinimumSystemVersion)" 15.0
  rule 'category' "$(said LSApplicationCategoryType)" public.app-category.music
  rule 'sandbox' "$(asks com.apple.security.app-sandbox)" true
  rule 'camera' "$(asks com.apple.security.device.camera)" true
  rule 'files the person picks' "$(asks com.apple.security.files.user-selected.read-write)" true
  rule 'iCloud' "$(asks com.apple.developer.ubiquity-kvstore-identifier)" "$team.org.omnibrains.chromesthesia"
  rule 'privacy manifest' "$(manifest "$inside/Resources")" 'as in App'
  rule 'icon' "$(said CFBundleIconName)" AppIcon
  exit $bad
fi
rule 'plays in the background' "$(said UIBackgroundModes:0)" audio
rule 'for iPhones' "$(lipo -archs "$app/Chromesthesia")" arm64
rule 'iCloud' "$(asks com.apple.developer.ubiquity-kvstore-identifier)" "$team.org.omnibrains.chromesthesia"
rule 'privacy manifest' "$(manifest "$app")" 'as in App'
rule 'a scene for a projector' "$(said UIApplicationSceneManifest:UIApplicationSupportsMultipleScenes)" true
rule 'icon' "$(said CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName)" AppIcon
exit $bad
