#!/usr/bin/env bash
# Installs the exact production-signed release APK on the Android 15 emulator
# started by reactivecircus/android-emulator-runner, verifies the installed
# package version, launches MainActivity, and checks for crashes/process exit.
# The emulator runner executes each line of its inline `script` separately, so
# this multiline test lives in a script file and is invoked on one line.
set -euo pipefail

: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE must be set}"
: "${RUNNER_TEMP:?RUNNER_TEMP must be set}"

readonly PACKAGE_NAME="com.zingodelivery.customer"
readonly APK="$GITHUB_WORKSPACE/apps/customer-mobile/dist/Zingo-Customer-Android15-Release.apk"
readonly REPORT="$GITHUB_WORKSPACE/apps/customer-mobile/dist/Zingo-Customer-Android15-Verification.txt"
readonly LOGCAT="$GITHUB_WORKSPACE/apps/customer-mobile/dist/android15-emulator-logcat.txt"
readonly INSTALL_LOG="$GITHUB_WORKSPACE/apps/customer-mobile/dist/android15-install.log"

if [ ! -f "$APK" ]; then
  echo "Android 15 emulator install: FAIL (APK not found: $APK)" >> "$REPORT"
  exit 1
fi

crash_dump() {
  local rc=$?
  adb logcat -d -b crash -v time > "$LOGCAT" 2>&1 || true
  adb logcat -d -t 500 -v brief >> "$LOGCAT" 2>&1 || true
  exit "$rc"
}
trap crash_dump EXIT

{
  echo ""
  echo "--- Android 15 emulator install and launch test ---"
  echo "Device: $(adb shell getprop ro.product.model | tr -d '\r')"
  echo "Android: $(adb shell getprop ro.build.version.release | tr -d '\r') (API $(adb shell getprop ro.build.version.sdk | tr -d '\r'))"
  echo "ABI: $(adb shell getprop ro.product.cpu.abi | tr -d '\r')"
} >> "$REPORT"

if ! adb install -r "$APK" > "$INSTALL_LOG" 2>&1; then
  cat "$INSTALL_LOG" >> "$REPORT"
  echo "Android 15 emulator install: FAIL" >> "$REPORT"
  exit 1
fi
cat "$INSTALL_LOG" >> "$REPORT"

if ! adb shell pm list packages "$PACKAGE_NAME" > "$RUNNER_TEMP/packages.txt" 2>&1; then
  cat "$RUNNER_TEMP/packages.txt" >> "$REPORT"
  echo "Android 15 emulator install: FAIL (pm list packages failed)" >> "$REPORT"
  exit 1
fi
if ! grep -q "^package:${PACKAGE_NAME}$" "$RUNNER_TEMP/packages.txt"; then
  cat "$RUNNER_TEMP/packages.txt" >> "$REPORT"
  echo "Android 15 emulator install: FAIL (package not listed)" >> "$REPORT"
  exit 1
fi

adb shell dumpsys package "$PACKAGE_NAME" | tr -d '\r' > "$RUNNER_TEMP/package-dump.txt" 2>&1 || true
grep -E 'versionCode=|versionName=' "$RUNNER_TEMP/package-dump.txt" | head -2 >> "$REPORT" || true
if ! grep -q 'versionCode=2\( \|$\)' "$RUNNER_TEMP/package-dump.txt" || ! grep -q 'versionName=0\.2\.0' "$RUNNER_TEMP/package-dump.txt"; then
  echo "Android 15 emulator install: FAIL (installed version is not 0.2.0 / versionCode 2)" >> "$REPORT"
  exit 1
fi

adb shell wm dismiss-keyguard > /dev/null 2>&1 || true
adb shell input keyevent 82 > /dev/null 2>&1 || true
adb shell am force-stop "$PACKAGE_NAME"

if ! adb shell am start -W -n "$PACKAGE_NAME/.MainActivity" > "$RUNNER_TEMP/launch.txt" 2>&1; then
  cat "$RUNNER_TEMP/launch.txt" >> "$REPORT"
  echo "Android 15 emulator launch: FAIL (am start failed)" >> "$REPORT"
  exit 1
fi
cat "$RUNNER_TEMP/launch.txt" >> "$REPORT"

resumed=0
attempt=0
while [ "$attempt" -lt 30 ]; do
  adb shell dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity' > "$RUNNER_TEMP/resumed.txt" || true
  if grep -q "${PACKAGE_NAME}/.MainActivity" "$RUNNER_TEMP/resumed.txt"; then
    resumed=1
    break
  fi
  attempt=$((attempt + 1))
  sleep 2
done
cat "$RUNNER_TEMP/resumed.txt" >> "$REPORT"
if [ "$resumed" -ne 1 ]; then
  echo "Android 15 emulator launch: FAIL (MainActivity not resumed)" >> "$REPORT"
  exit 1
fi

adb logcat -d -b crash -v brief > "$RUNNER_TEMP/crash.txt" 2>&1 || true
if grep -q "$PACKAGE_NAME" "$RUNNER_TEMP/crash.txt"; then
  cat "$RUNNER_TEMP/crash.txt" >> "$REPORT"
  echo "Android 15 emulator launch: FAIL (crash in logcat)" >> "$REPORT"
  exit 1
fi

pid="$(adb shell pidof "$PACKAGE_NAME" 2>/dev/null | tr -d '\r' || true)"
if [ -z "$pid" ]; then
  echo "Android 15 emulator launch: FAIL (process not running)" >> "$REPORT"
  exit 1
fi

echo "Android 15 emulator install: PASS" >> "$REPORT"
echo "Android 15 emulator launch: PASS (pid $pid, MainActivity resumed)" >> "$REPORT"
