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
sudo apt-get update -qq && sudo apt-get install -y -qq --no-install-recommends pulseaudio pulseaudio-utils ffmpeg > /dev/null
# What the speakers get just now, in dB, and how far it came: silence is -91. The phone's own mixer says it too, by its track.
heard() {
  timeout 3 parec -d nobody.monitor --file-format=wav "$to/heard.wav" || true
  local loud; loud=$(ffmpeg -hide_banner -i "$to/heard.wav" -af volumedetect -f null - 2>&1 | grep -oE 'mean_volume: [-0-9.]+' | grep -oE '[-0-9.]+$')
  echo "$1: the speakers get $loud dB, the phone's volume: $(adb shell cmd media_session volume --stream 3 --get | grep -oE 'volume is .*' || true)"
  pactl list sink-inputs | grep -E 'Sink Input|Sink:|Corked|Mute|Volume: |application.name' || echo "nothing plays into the speakers"
  adb shell dumpsys media.audio_flinger | grep -E 'Output thread|Standby|Signal power|Master (mute|volume)|dB' | head -40 || true
}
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
heard "the test version"
# The version for Google Play has lost all that the shrinker found no use for. Where it was wrong the app ends itself, or stays silent.
[ -f app/build/outputs/apk/release/app-release.apk ] || exit 0
adb uninstall $id > /dev/null; adb install app/build/outputs/apk/release/app-release.apk; adb logcat -c
timeout 60 adb shell am start -W -n $id/.MainActivity; sleep 3
adb shell input tap $((${size%x*} / 2)) $((${size#*x} * 45 / 100)); sleep 5 # Tap to play
adb exec-out screencap -p > "$to/android-release.png"
adb shell pidof $id > /dev/null || { adb logcat -d -t 200 '*:W'; echo "the release version ended itself"; exit 1; }
# Google Play asks for a film of what the app does while another is in front: Play, the home screen, and its card with Stop.
behind() {
  adb shell am force-stop $id; timeout 60 adb shell am start -W -n $id/.MainActivity > /dev/null
  # Android films without sound, so what the speakers get is recorded beside it. The two start within half a second of each other.
  parec -d nobody.monitor --file-format=wav "$to/behind.wav" & local heard=$!
  adb shell screenrecord --time-limit 20 --bit-rate 3000000 /sdcard/behind.mp4 & local film=$!
  sleep 3; adb shell input tap $((${size%x*} * 11 / 100)) $((${size#*x} - 180))
  sleep 5; adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell cmd statusbar expand-notifications
  wait $film; kill $heard; wait $heard || true; adb pull /sdcard/behind.mp4 "$to/behind-silent.film" > /dev/null
  ffmpeg -v error -y -i "$to/behind-silent.film" -i "$to/behind.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 160k "$to/android-plays-behind.mp4"
  # It has to be heard after the home screen came, too: 3 s from the middle, where silence would be -91 dB.
  local loud; loud=$(ffmpeg -hide_banner -ss 12 -t 3 -i "$to/behind.wav" -af volumedetect -f null - 2>&1 | grep -oE 'mean_volume: [-0-9.]+' | grep -oE '[-0-9.]+$')
  echo "behind the home screen: $loud dB"; awk -v l="$loud" 'BEGIN { exit !(l > -50) }'
}
# Once, it was asked before the speakers had begun, and a moment later they were there: so it is asked for up to 10 s.
its=$(adb shell dumpsys package $id | grep -oE 'appId=[0-9]+' | head -1 | cut -d= -f2)
for _ in $(seq 10); do
  adb shell dumpsys audio > "$to/audio.txt"
  grep -E "u/pid:$its/.*state:started" "$to/audio.txt" && {
    heard "the release version"; adb shell cmd media_session volume --stream 3 --set 12 > /dev/null; sleep 1; heard "the release version, louder"
    behind; exit 0
  }
  sleep 1
done
grep -i 'state:' "$to/audio.txt" | tail; echo "the release version ($its) is silent"; exit 1
