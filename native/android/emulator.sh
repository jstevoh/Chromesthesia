#!/usr/bin/env bash
# Runs the app's tests in an emulator and takes a picture of the app as it plays. For GitHub's Linux machines, whose
# owner has accepted Google's licenses: one that asks stops this.  ./emulator.sh <folder for the pictures>
set -euo pipefail
to=$1; mkdir -p "$to"
sdk=$ANDROID_HOME; tools=$sdk/cmdline-tools/latest/bin; image="system-images;android-36;google_apis;x86_64"; id=org.omnibrains.chromesthesia
# Google's two tools look for the phone in different places unless they are told.
export ANDROID_USER_HOME=$HOME/.android ANDROID_AVD_HOME=$HOME/.android/avd; mkdir -p "$ANDROID_AVD_HOME"
sudo chmod 666 /dev/kvm # or every step of the phone's processor is played by hand
"$tools/sdkmanager" --install emulator platform-tools "$image" < /dev/null > /dev/null
echo no | "$tools/avdmanager" create avd --force -n phone -k "$image" -d pixel_7 > /dev/null
# The machine has no speakers, and the emulator's own ways round that don't keep the time: with -no-audio the app played 11 s of sound
# in 5, with "-audio none" 11.6 in 4, and a recording could not keep up. PulseAudio's null sink takes sound as fast as speakers do.
sudo apt-get update -qq && sudo apt-get install -y -qq --no-install-recommends pulseaudio > /dev/null
pulseaudio --start --exit-idle-time=-1
pactl load-module module-null-sink sink_name=nobody rate=48000 > /dev/null; pactl set-default-sink nobody
"$sdk/emulator/emulator" -avd phone -no-window -audio pa -camera-back emulated -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 3072 > "$to/emulator.log" 2>&1 &
phone=$!
trap 'adb emu kill > /dev/null 2>&1 || true; tail -5 "$to/emulator.log"' EXIT
export PATH="$sdk/platform-tools:$PATH"
sleep 5; kill -0 $phone # it says at once when it can't start
timeout 300 adb wait-for-device shell 'while [ -z "$(getprop sys.boot_completed)" ]; do sleep 1; done'
echo "booted after $SECONDS s"
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
adb logcat -c
echo "installed after $SECONDS s"
# Of a test that hangs, too, what the phone wrote is worth more than the rest of the job's hour.
timeout 600 adb shell am instrument -w -r $id.test/androidx.test.runner.AndroidJUnitRunner | tee "$to/tests.txt" | grep -vE '^INSTRUMENTATION_STATUS: (id|current|numtests)=' || true
if ! grep -qE '^(OK|FAILURES|Tests run)' "$to/tests.txt"; then # it hangs or has ended itself: where, in the C and C++ below Java too
  adb root > /dev/null; sleep 3; adb wait-for-device
  for its in $(adb shell pidof $id || true); do timeout 60 adb shell debuggerd -b "$its" | grep -vE '^$|BuildId.*(libc\.so|libart\.so)' | cut -c1-170 | head -400 || true; done
fi
adb logcat -d -s System.out:I film:I | grep -v $'\tat ' | tail -40
adb pull /sdcard/Android/data/$id/files/together.mp4 "$to/android-film-file.mp4" > /dev/null || true
grep -q '^OK (' "$to/tests.txt" || { adb logcat -d -t 300 '*:W'; adb logcat -d | grep -iE 'camera|CXCP|System.out' | tail -150; exit 1; }
adb pull /sdcard/Android/data/$id/files/film.png "$to/android-film.png" > /dev/null
timeout 60 adb shell am start -W -n $id/.MainActivity
sleep 3; adb exec-out screencap -p > "$to/android-open.png"
size=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1)
adb shell input tap $((${size%x*} * 11 / 100)) $((${size#*x} - 180)) # Play, at the left end of the bar
sleep 3; adb exec-out screencap -p > "$to/android-playing.png"
# The version for Google Play has lost all that the shrinker found no use for. Where it was wrong the app ends itself, or stays silent.
[ -f app/build/outputs/apk/release/app-release.apk ] || exit 0
adb uninstall $id > /dev/null; adb install app/build/outputs/apk/release/app-release.apk; adb logcat -c
timeout 60 adb shell am start -W -n $id/.MainActivity; sleep 3
adb shell input tap $((${size%x*} / 2)) $((${size#*x} * 45 / 100)); sleep 5 # Tap to play
adb exec-out screencap -p > "$to/android-release.png"
adb shell pidof $id > /dev/null || { adb logcat -d -t 200 '*:W'; echo "the release version ended itself"; exit 1; }
# What the phone's own mixer adds up, second by second, in dB: Android keeps no line for a second of silence. That a player has "started"
# says only that it was asked to. (The machine's speakers can't be asked: the emulator plays nothing into PulseAudio, it only takes its time.)
power() { # of the first output, the phone's speakers; without the times in front and the sums behind
  adb shell dumpsys media.audio_flinger | awk '/Signal power history/ { within = /resolution: 1000/ && !seen; if (within) seen = 1; next } within' | sed -E 's/\] *sum\(.*//; s/^.*[0-9]{2}:[0-9]{2}:[0-9.]+: *//'
}
heard() {
  local before after last; before=$(power); sleep 4; after=$(power)
  last=$(echo "$after" | grep -oE -- '-?[0-9]+\.[0-9]+' | tail -1 || true)
  echo "$1: the last second was ${last:-silent} dB; $(echo "$after" | tail -1 | cut -c1-200)"
  [ "$before" != "$after" ] && awk -v l="${last:--99}" 'BEGIN { exit !(l > -60) }' || { echo "$1: nothing is heard"; exit 1; }
}
# Google Play asks for a film of what the app does while another is in front: Play, the home screen, and its card with Stop.
behind() {
  adb shell am force-stop $id; timeout 60 adb shell am start -W -n $id/.MainActivity > /dev/null
  adb shell screenrecord --time-limit 20 --bit-rate 3000000 /sdcard/behind.mp4 & local film=$!
  sleep 3; adb shell input tap $((${size%x*} * 11 / 100)) $((${size#*x} - 180))
  sleep 5; adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell cmd statusbar expand-notifications; sleep 1; heard "behind the home screen"
  wait $film; adb pull /sdcard/behind.mp4 "$to/android-plays-behind.mp4" > /dev/null
}
# Once, it was asked before the speakers had begun, and a moment later they were there: so it is asked for up to 10 s.
its=$(adb shell dumpsys package $id | grep -oE 'appId=[0-9]+' | head -1 | cut -d= -f2)
for _ in $(seq 10); do
  adb shell dumpsys audio > "$to/audio.txt"
  grep -E "u/pid:$its/.*state:started" "$to/audio.txt" && { heard "the release version"; behind; exit 0; }
  sleep 1
done
grep -i 'state:' "$to/audio.txt" | tail; echo "the release version ($its) is silent"; exit 1
