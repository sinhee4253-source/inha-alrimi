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
)
  adb shell input tap $xy
  sleep 2
}
mkdir -p android/test-output
adb exec-out screencap -p > android/test-output/today.png
tap_label "시간표"
adb exec-out screencap -p > android/test-output/week.png
tap_label "설정"
adb exec-out screencap -p > android/test-output/settings.png
tap_label "학교생활"
sleep 5
adb exec-out screencap -p > android/test-output/web-dialog.png
# Dismiss first-run version dialog before inspecting the actual legacy home.
tap_label "확인"
adb exec-out screencap -p > android/test-output/web.png
tap_label "‹  학교 화면으로 돌아가기"
adb shell pidof "$pkg"
adb logcat -d -b crash | tee /tmp/inha-crashes.txt
if grep -q "Process: $pkg" /tmp/inha-crashes.txt; then exit 1; fi
echo 'Android startup and navigation smoke test passed'
