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
# The plug-in (roadmap 2.50). Apple refuses an app whose plug-in has another version, or no privacy manifest of its own.
rule 'plug-ins inside' "$(ls "$inside/PlugIns" 2> /dev/null | xargs)" ChromesthesiaPlugIn.appex
plug=$inside/PlugIns/ChromesthesiaPlugIn.appex
if [ "$system" == macOS ]; then plug=$plug/Contents; fi
tells() { /usr/libexec/PlistBuddy -c "Print :$1" "$plug/Info.plist" 2>&1; }
rule 'plug-in' "$(tells CFBundleIdentifier)" org.omnibrains.chromesthesia.plugin
rule "plug-in's version" "$(tells CFBundleShortVersionString), $(tells CFBundleVersion)" "$(said CFBundleShortVersionString), $build"
rule 'plug-in for a host' "$(tells NSExtension:NSExtensionPointIdentifier)" com.apple.AudioUnit-UI
rule "plug-in's name in a song" "$(tells NSExtension:NSExtensionAttributes:AudioComponents:0:type) $(tells NSExtension:NSExtensionAttributes:AudioComponents:0:subtype) $(tells NSExtension:NSExtensionAttributes:AudioComponents:0:manufacturer)" 'aumu Chrm OmBr'
# The engine's asserts would end the app, or the host the plug-in plays in; Package.swift takes them out of a release.
rule "files with the engine's asserts in them" "$(grep -rlF '!full()' "$app" | wc -l | xargs)" 0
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
  codesign -d --entitlements - --xml "$inside/PlugIns/ChromesthesiaPlugIn.appex" > "$out/asks.plist" 2>/dev/null
  rule "plug-in's sandbox" "$(asks com.apple.security.app-sandbox)" true
  rule 'plug-in for every Mac' "$(lipo -archs "$plug/MacOS/ChromesthesiaPlugIn" | tr ' ' '\n' | sort | xargs)" 'arm64 x86_64'
  rule "plug-in's privacy manifest" "$(manifest "$plug/Resources")" 'as in App'
  exit $bad
fi
rule 'plays in the background' "$(said UIBackgroundModes:0)" audio
rule 'for iPhones' "$(lipo -archs "$app/Chromesthesia")" arm64
rule 'iCloud' "$(asks com.apple.developer.ubiquity-kvstore-identifier)" "$team.org.omnibrains.chromesthesia"
rule 'privacy manifest' "$(manifest "$app")" 'as in App'
rule "plug-in's privacy manifest" "$(manifest "$plug")" 'as in App'
rule 'plug-in for iPhones' "$(lipo -archs "$plug/ChromesthesiaPlugIn")" arm64
rule 'a scene for a projector' "$(said UIApplicationSceneManifest:UIApplicationSupportsMultipleScenes)" true
rule 'icon' "$(said CFBundleIcons:CFBundlePrimaryIcon:CFBundleIconName)" AppIcon
exit $bad
