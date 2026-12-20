#!/usr/bin/env bash
# Installs the exact production-signed release APK on the emulator started by
# reactivecircus/android-emulator-runner, verifies the installed package
# version, launches MainActivity, and checks for crashes/process exit.
# API_LEVEL selects the Android version under test (default 35 / Android 15).
# The emulator runner executes each line of its inline `script` separately, so
# this multiline test lives in a script file and is invoked on one line.
set -euo pipefail

: "${GITHUB_WORKSPACE:?GITHUB_WORKSPACE must be set}"
: "${RUNNER_TEMP:?RUNNER_TEMP must be set}"

readonly API_LEVEL="${API_LEVEL:-35}"
readonly EXPECTED_VERSION="${EXPECTED_VERSION:-0.3.0}"
readonly EXPECTED_CODE="${EXPECTED_VERSION_CODE:-4}"
readonly PACKAGE_NAME="com.deliveryhobe.rider"
readonly DIST="$GITHUB_WORKSPACE/apps/rider-mobile/dist"
readonly APK="$DIST/ZingoDelivery-Rider-Release.apk"
readonly LOGCAT="$DIST/android-${API_LEVEL}-emulator-logcat.txt"
readonly INSTALL_LOG="$DIST/android-${API_LEVEL}-install.log"
readonly RESULT="$DIST/android-${API_LEVEL}-result.txt"

android_name() {
  case "$1" in
    28) echo "Android 9" ;;
    29) echo "Android 10" ;;
    30) echo "Android 11" ;;
    31) echo "Android 12" ;;
    32) echo "Android 12L" ;;
    33) echo "Android 13" ;;
    34) echo "Android 14" ;;
    35) echo "Android 15" ;;
    36) echo "Android 16" ;;
    *) echo "Android API $1" ;;
  esac
}

readonly ANDROID_NAME="$(android_name "$API_LEVEL")"
: > "$RESULT"

fail() {
  echo "API ${API_LEVEL} (${ANDROID_NAME}) emulator install/launch: FAIL ($1)" >> "$RESULT"
  exit 1
}

if [ ! -f "$APK" ]; then
  fail "APK not found: $APK"
fi

crash_dump() {
  local rc=$?
  adb logcat -d -b crash -v time > "$LOGCAT" 2>&1 || true
  adb logcat -d -t 500 -v brief >> "$LOGCAT" 2>&1 || true
  exit "$rc"
}
trap crash_dump EXIT

{
  echo "API ${API_LEVEL} (${ANDROID_NAME}) emulator install and launch test"
  echo "Device: $(adb shell getprop ro.product.model | tr -d '\r')"
  echo "Android: $(adb shell getprop ro.build.version.release | tr -d '\r') (API $(adb shell getprop ro.build.version.sdk | tr -d '\r'))"
  echo "ABI: $(adb shell getprop ro.product.cpu.abi | tr -d '\r')"
} >> "$RESULT"

if ! adb install -r "$APK" > "$INSTALL_LOG" 2>&1; then
  cat "$INSTALL_LOG" >> "$RESULT"
  fail "adb install failed"
fi
cat "$INSTALL_LOG" >> "$RESULT"

if ! adb shell pm list packages "$PACKAGE_NAME" > "$RUNNER_TEMP/packages.txt" 2>&1; then
  cat "$RUNNER_TEMP/packages.txt" >> "$RESULT"
  fail "pm list packages failed"
fi
if ! grep -q "^package:${PACKAGE_NAME}$" "$RUNNER_TEMP/packages.txt"; then
  cat "$RUNNER_TEMP/packages.txt" >> "$RESULT"
  fail "package not listed"
fi

adb shell dumpsys package "$PACKAGE_NAME" | tr -d '\r' > "$RUNNER_TEMP/package-dump.txt" 2>&1 || true
grep -E 'versionCode=|versionName=' "$RUNNER_TEMP/package-dump.txt" | head -2 >> "$RESULT" || true
if ! grep -Eq "versionCode=${EXPECTED_CODE}([[:space:]]|$)" "$RUNNER_TEMP/package-dump.txt" || ! grep -Fq "versionName=${EXPECTED_VERSION}" "$RUNNER_TEMP/package-dump.txt"; then
  fail "installed version is not ${EXPECTED_VERSION} / versionCode ${EXPECTED_CODE}"
fi

adb shell wm dismiss-keyguard > /dev/null 2>&1 || true
adb shell input keyevent 82 > /dev/null 2>&1 || true
adb shell am force-stop "$PACKAGE_NAME"

if ! adb shell am start -W -n "$PACKAGE_NAME/.MainActivity" > "$RUNNER_TEMP/launch.txt" 2>&1; then
  cat "$RUNNER_TEMP/launch.txt" >> "$RESULT"
  fail "am start failed"
fi
cat "$RUNNER_TEMP/launch.txt" >> "$RESULT"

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
cat "$RUNNER_TEMP/resumed.txt" >> "$RESULT"
if [ "$resumed" -ne 1 ]; then
  fail "MainActivity not resumed"
fi

# Verify the exported dhrider:// deep link is handled by this package.
if ! adb shell cmd package resolve-activity --brief -a android.intent.action.VIEW -d "dhrider://orders/test" > "$RUNNER_TEMP/deeplink.txt" 2>&1; then
  cat "$RUNNER_TEMP/deeplink.txt" >> "$RESULT"
  fail "deep link did not resolve"
fi
if ! grep -Fq "$PACKAGE_NAME" "$RUNNER_TEMP/deeplink.txt"; then
  cat "$RUNNER_TEMP/deeplink.txt" >> "$RESULT"
  fail "deep link did not resolve to $PACKAGE_NAME"
fi
echo "Deep link dhrider://: PASS" >> "$RESULT"

adb logcat -d -b crash -v brief > "$RUNNER_TEMP/crash.txt" 2>&1 || true
if grep -q "$PACKAGE_NAME" "$RUNNER_TEMP/crash.txt"; then
  cat "$RUNNER_TEMP/crash.txt" >> "$RESULT"
  fail "crash in logcat"
fi

pid="$(adb shell pidof "$PACKAGE_NAME" 2>/dev/null | tr -d '\r' || true)"
if [ -z "$pid" ]; then
  # Some Android 9 images ship a restricted toolbox; fall back to ps.
  pid="$(adb shell ps -A 2>/dev/null | awk -v pkg="$PACKAGE_NAME" '$0 ~ pkg && $0 !~ /ps -A/ {print $2; exit}' | tr -d '\r' || true)"
fi
if [ -z "$pid" ]; then
  fail "process not running"
fi

echo "API ${API_LEVEL} (${ANDROID_NAME}) emulator install: PASS" >> "$RESULT"
echo "API ${API_LEVEL} (${ANDROID_NAME}) emulator launch: PASS (pid $pid, MainActivity resumed)" >> "$RESULT"
