#!/usr/bin/env bash
set -euo pipefail
apk=android/app/build/outputs/apk/debug/app-debug.apk
pkg=kr.inha.alrimi.school
adb install -r "$apk"
adb logcat -c
adb shell am start -W -n "$pkg/kr.inha.alrimi.MainActivity" | tee /tmp/inha-start.txt
grep -q 'Status: ok' /tmp/inha-start.txt
sleep 10
adb shell pidof "$pkg"
adb shell dumpsys activity activities | grep -F "$pkg/kr.inha.alrimi.MainActivity"
adb logcat -d -b crash | tee /tmp/inha-crashes.txt
if grep -q "Process: $pkg" /tmp/inha-crashes.txt; then exit 1; fi
adb shell dumpsys jobscheduler | grep -F "$pkg" || true
# UI interaction using the actual accessible labels rather than screen-specific coordinates.
tap_label() {
  adb shell uiautomator dump /sdcard/inha-ui.xml >/dev/null
  adb pull /sdcard/inha-ui.xml /tmp/inha-ui.xml >/dev/null
  local xy
  xy=$(python3 - "$1" <<'PY'
import sys,xml.etree.ElementTree as E,re
for n in E.parse('/tmp/inha-ui.xml').iter('node'):
    if sys.argv[1] in (n.get('text'),n.get('content-desc')):
        a=list(map(int,re.findall(r'\d+',n.get('bounds',''))))
        if len(a)==4:
            print((a[0]+a[2])//2,(a[1]+a[3])//2)
            break
else:
    raise SystemExit("Missing UI label: "+sys.argv[1])
PY
) || return 1
  adb shell input tap $xy || return 1
  sleep 2
}
mkdir -p android/test-output
adb exec-out screencap -p > android/test-output/today.png
tap_label "시간표"
adb exec-out screencap -p > android/test-output/week.png
tap_label "다음 주"
adb exec-out screencap -p > android/test-output/next-week.png
tap_label "지난주"

tap_label "설정"
adb exec-out screencap -p > android/test-output/settings.png
tap_label "학교생활"
adb exec-out screencap -p > android/test-output/life.png
tap_label "플래너"
sleep 5
adb exec-out screencap -p > android/test-output/web-dialog.png
# Dismiss first-run version dialog before inspecting the actual legacy home.
# Older WebView may omit HTML controls from UiAutomator's accessibility dump.
# This fallback targets the verified first-run dialog button at the emulator screenshot's relative position.
if ! tap_label "확인"; then
  xy=$(python3 - <<'PY'
import struct
with open('android/test-output/web-dialog.png','rb') as f:
    h=f.read(24)
w,h=struct.unpack('>II',h[16:24])
print(int(w*0.5),int(h*0.83125))
PY
)
  adb shell input tap $xy
  sleep 2
fi
adb exec-out screencap -p > android/test-output/web.png
adb logcat -d -s InhaRoute:I | grep -F "Opened verified tab: todo"
python3 - <<'PY'
from pathlib import Path
assert Path('android/test-output/web-dialog.png').read_bytes()!=Path('android/test-output/web.png').read_bytes(), 'Web dialog did not change after tap'
PY
# The embedded WebView sometimes suppresses native siblings from the UI dump.
# Use the visible native navigation bar from the verified screenshot if needed.
tap_native_nav() {
  local name="$1" index="$2"
  if tap_label "$name"; then return 0; fi
  adb exec-out screencap -p > /tmp/inha-native-nav.png
  local xy
  xy=$(python3 - "$index" <<'PY'
import struct,sys
with open('/tmp/inha-native-nav.png','rb') as f:
    h=f.read(24)
w,h=struct.unpack('>II',h[16:24])
print(int(w*(0.125+0.25*int(sys.argv[1]))),int(h*0.935))
PY
)
  adb shell input tap $xy
  sleep 2
}
tap_native_nav "학교생활" 2
adb exec-out screencap -p > android/test-output/life-return.png
tap_label "학습 기록"
sleep 3
adb exec-out screencap -p > android/test-output/study.png
adb logcat -d -s InhaRoute:I | grep -F "Opened verified tab: timer"
tap_native_nav "오늘" 0
adb shell uiautomator dump /sdcard/inha-ui.xml >/dev/null
adb pull /sdcard/inha-ui.xml /tmp/inha-ui.xml >/dev/null
grep -F "오늘 시간표" /tmp/inha-ui.xml >/dev/null
adb exec-out screencap -p > android/test-output/today-return.png
adb shell pidof "$pkg"
adb logcat -d -b crash | tee /tmp/inha-crashes.txt
if grep -q "Process: $pkg" /tmp/inha-crashes.txt; then exit 1; fi
echo 'Android startup and navigation smoke test passed'
