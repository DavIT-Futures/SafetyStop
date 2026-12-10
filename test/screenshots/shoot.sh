#!/usr/bin/env bash
# Runs inside the Android emulator job (workflow "Screenshots"): installs the
# app, starts it once (database and migrations), loads the sample
# logbook (build/seed.db) and takes screenshots of the main screens in PL and EN.
set -uo pipefail
PKG=com.davitfutures.safetystop
OUT=build/shots
mkdir -p "$OUT"
log() { echo "::group::$*"; }
endlog() { echo "::endgroup::"; }

adb root; sleep 3; adb wait-for-device
# No "isn't responding" dialogs from the slow emulator over the screenshots.
adb shell settings put global hide_error_dialogs 1
adb shell settings put global anr_show_background 0
adb shell settings put secure anr_show_background 0
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
adb install -r -g build/SafetyStop.apk || { echo "install failed"; exit 1; }
for p in POST_NOTIFICATIONS ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION BLUETOOTH_SCAN BLUETOOTH_CONNECT READ_MEDIA_IMAGES; do
  adb shell pm grant $PKG android.permission.$p 2>/dev/null || true
done

# Clean status bar (demo mode): fixed clock, full battery and signal.
adb shell settings put global sysui_demo_allowed 1
demo() { adb shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
demo enter
demo clock -e hhmm 1041
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4
demo network -e mobile show -e datatype none -e level 4
demo notifications -e visible false

calm() { adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null 2>&1; }
snap() { calm; sleep 1; adb exec-out screencap -p > "$OUT/$1.png"; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml "$OUT/$1.xml" >/dev/null 2>&1; }
launch() { adb shell am start -W -n $PKG/.MainActivity >/dev/null; }
stop() { adb shell am force-stop $PKG; }

# Let the system settle after boot (the launcher is slow at first).
sleep 60
# The phone is on the boat at Marsa Alam (map centre, distances to sites).
adb emu geo fix 34.86 25.31 || true
log "First launches (background update)"
launch; sleep 25; snap boot-1; stop
launch; sleep 15; snap boot-2; stop
endlog

log "Sample logbook"
adb shell pidof $PKG || echo "app not running"
adb shell find /data/data/$PKG /data/user/0/$PKG -maxdepth 3 2>/dev/null | head -50
adb logcat -d -b crash | tail -60
adb shell getprop ro.product.cpu.abilist
DBFILE=$(adb shell find /data/data/$PKG -name safetystop.db 2>/dev/null | tr -d '\r' | head -1)
DB=${DBFILE%/safetystop.db}
[ -n "$DBFILE" ] || DB=/data/data/$PKG/files/SQLite
echo "DB dir: $DB"
adb shell mkdir -p $DB
adb shell ls -la $DB
adb push build/seed.db /data/local/tmp/seed.db
adb shell "cp /data/local/tmp/seed.db $DB/safetystop.db && rm -f $DB/safetystop.db-wal $DB/safetystop.db-shm && O=\$(stat -c %u:%g /data/data/$PKG); chown \$O $DB $DB/safetystop.db && chmod 660 $DB/safetystop.db && restorecon -R /data/data/$PKG"
adb shell ls -laZ $DB
endlog

# open <name> <deep link> [seconds]: cold start on a screen, then a screenshot.
open() {
  stop
  adb shell am start -W -a android.intent.action.VIEW -d "$2" $PKG >/dev/null
  sleep "${3:-8}"
  snap "$LANGDIR/$1"
}
# tap <text>: taps the first element with that exact text (from a UI dump).
tap() {
  adb shell uiautomator dump /sdcard/tap.xml >/dev/null 2>&1
  local b
  b=$(adb exec-out cat /sdcard/tap.xml | tr '>' '\n' | grep -F "text=\"$1\"" | head -1 | grep -o 'bounds="[^"]*"' | grep -o '[0-9]\+' | tr '\n' ' ')
  if [ -z "$b" ]; then echo "tap: no '$1'"; return 1; fi
  set -- $b
  adb shell input tap $(( ($1 + $3) / 2 )) $(( ($2 + $4) / 2 ))
  sleep "${TAP_WAIT:-3}"
}
swipe() { adb shell input swipe 540 1900 540 ${1:-700} 600; sleep 2; }

shots() {
  LANGDIR=$1
  mkdir -p "$OUT/$LANGDIR"
  open start 'safetystop:///' 12
  swipe; snap "$LANGDIR/start-2"
  swipe; snap "$LANGDIR/start-3"
  open logbook 'safetystop:///logbook'
  open dive 'safetystop:///dive/28'
  swipe 1000; snap "$LANGDIR/dive-2"
  open profile 'safetystop:///profile?id=28'
  open profile-fast 'safetystop:///profile?id=9'
  open sites 'safetystop:///sites'
  open dive-map 'safetystop:///dive-map' 15
  open world 'safetystop:///world' 10
  swipe; snap "$LANGDIR/world-2"
  open stats 'safetystop:///stats'
  swipe; snap "$LANGDIR/stats-2"
  open dive-card 'safetystop:///dive-card?id=28' 10
  open sync 'safetystop:///sync'
  open more 'safetystop:///more'
  open settings 'safetystop:///settings'
  open about 'safetystop:///about'
  open import 'safetystop:///import'
  open divecloud 'safetystop:///divecloud'
  open cloud 'safetystop:///cloud'
  open duplicates 'safetystop:///duplicates' 10
  open groups 'safetystop:///groups'
  open changelog 'safetystop:///changelog'
  open computers 'safetystop:///computers'
  # Sites: the map with every dive site of the world (offline database).
  open sites-map 'safetystop:///sites' 6
  tap "$ALL" || true
  TAP_WAIT=12 tap "$MAP" || true
  snap "$LANGDIR/sites-map"
}

log "Polish"
adb shell cmd locale set-app-locales $PKG --locales pl-PL || true
ALL=Wszystkie MAP=Mapa shots pl
endlog
log "English"
adb shell cmd locale set-app-locales $PKG --locales en-US || true
ALL=All MAP=Map shots en
endlog

adb logcat -d > "$OUT/logcat.txt" || true
grep -E "ReactNativeJS|AndroidRuntime|FATAL" "$OUT/logcat.txt" | tail -200 > "$OUT/js-errors.txt" || true
ls -R "$OUT"
