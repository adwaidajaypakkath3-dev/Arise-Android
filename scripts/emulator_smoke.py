#!/usr/bin/env python3
"""Install and smoke-test ARISE ONE on the already-booted GitHub Actions emulator."""
from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

APK = Path("app/build/outputs/apk/debug/app-debug.apk")
PACKAGE = "com.arise.fitness"
ACTIVITY = f"{PACKAGE}/.MainActivity"


def run(args: list[str], *, timeout: int = 60, check: bool = True) -> str:
    result = subprocess.run(args, text=True, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, timeout=timeout)
    output = result.stdout.strip()
    if check and result.returncode:
        raise RuntimeError(f"Command failed ({result.returncode}): {' '.join(args)}\n{output}")
    return output


def diagnostics() -> str:
    chunks = []
    for args in (
        ["adb", "devices", "-l"],
        ["adb", "shell", "getprop", "sys.boot_completed"],
        ["adb", "shell", "dumpsys", "activity", "activities"],
        ["adb", "logcat", "-d", "-t", "500"],
    ):
        try:
            chunks.append("$ " + " ".join(args) + "\n" + run(args, timeout=30, check=False))
        except Exception as exc:
            chunks.append(f"$ {' '.join(args)}\n{exc}")
    return "\n\n".join(chunks)


def main() -> int:
    if not APK.is_file():
        raise RuntimeError(f"APK missing: {APK}")

    run(["adb", "wait-for-device"], timeout=120)
    deadline = time.monotonic() + 180
    while time.monotonic() < deadline:
        if run(["adb", "shell", "getprop", "sys.boot_completed"], timeout=15, check=False) == "1":
            break
        time.sleep(3)
    else:
        raise RuntimeError("Android emulator did not finish booting within 180 seconds")

    run(["adb", "install", "-r", str(APK)], timeout=180)
    run(["adb", "logcat", "-c"], timeout=20)
    run(["adb", "shell", "am", "start", "-W", "-n", ACTIVITY], timeout=60)

    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        pid = run(["adb", "shell", "pidof", PACKAGE], timeout=15, check=False)
        if pid:
            break
        time.sleep(2)
    else:
        raise RuntimeError("ARISE ONE process did not remain alive after launch")

    time.sleep(5)
    activity_state = run(["adb", "shell", "dumpsys", "activity", "activities"], timeout=30)
    if PACKAGE not in activity_state:
        raise RuntimeError("ARISE ONE is not present in Android activity state")

    crash_log = run(["adb", "logcat", "-d", "-s", "AndroidRuntime:E"], timeout=30, check=False)
    if "FATAL EXCEPTION" in crash_log and PACKAGE in crash_log:
        raise RuntimeError("ARISE ONE produced a fatal Android runtime exception:\n" + crash_log)

    print(f"PASS: emulator booted, APK installed, {ACTIVITY} launched, process alive, no app fatal exception.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as error:
        print(f"FAIL: {error}", file=sys.stderr)
        print("\n--- Emulator diagnostics ---\n" + diagnostics(), file=sys.stderr)
        sys.exit(1)
