#!/usr/bin/env bash
set -euo pipefail
apk=android/app/build/outputs/apk/debug/app-debug.apk
pkg=kr.inha.alrimi.preview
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
echo 'Android startup smoke test passed'
