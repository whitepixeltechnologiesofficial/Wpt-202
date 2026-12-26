#!/usr/bin/env python3
"""
Opens the real app on an Android emulator and uses it like a person: first setup, a focus session,
then the 7:00 alarm with its mission. Run by the "Android Test APK" workflow.
Usage: python3 scripts/smoke/android.py path/to/app.apk package.name
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

APK, APP = sys.argv[1], sys.argv[2]


def adb(*args, check=False):
    done = subprocess.run(["adb", *args], capture_output=True, text=True, timeout=180)
    if check and done.returncode:
        sys.exit(f"adb {' '.join(args)} failed: {done.stdout}{done.stderr}")
    return done.stdout + done.stderr


def screen():
    """Every piece of text on the screen, with the middle of its box."""
    adb("shell", "rm", "-f", "/sdcard/ui.xml")
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    raw = adb("exec-out", "cat", "/sdcard/ui.xml")
    try:
        nodes = ET.fromstring(raw[raw.index("<?xml"):]).iter("node")
    except (ValueError, ET.ParseError):
        return []
    found = []
    for node in nodes:
        words = node.get("text") or node.get("content-desc")
        box = [int(n) for n in re.findall(r"\d+", node.get("bounds", ""))]
        if words and len(box) == 4 and box[2] > box[0] and box[3] > box[1]:
            found.append((words, (box[0] + box[2]) // 2, (box[1] + box[3]) // 2))
    return found


def alive():
    return bool(adb("shell", "pidof", APP).strip())


def fail(why):
    print(f"\nFAILED: {why}")
    print("On screen:", [words for words, _, _ in screen()])
    print("In front:", adb("shell", "dumpsys activity activities | grep -m3 -i resumed"))
    print("--- crash log")
    print(adb("logcat", "-d", "-b", "crash", "-t", "120"))
    print("--- app log")
    print(adb("logcat", "-d", "-t", "200", "ReactNativeJS:V", "AndroidRuntime:E", "AlarmEngine:V", "SessionMonitor:V", "*:S"))
    picture("failed")
    sys.exit(1)


def picture(name):
    with open(f"smoke-{name}.png", "wb") as out:
        out.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=60).stdout)


def wait(pattern, seconds=40):
    end = time.time() + seconds
    while time.time() < end:
        for item in screen():
            if re.fullmatch(pattern, item[0]):
                return item
        time.sleep(1)
    fail(f"'{pattern}' did not appear")


def tap(pattern, seconds=40):
    words, x, y = wait(pattern, seconds)
    adb("shell", "input", "tap", str(x), str(y))
    time.sleep(1.5)
    return words


def step(name):
    if not alive():
        fail(f"the app closed itself at: {name}")
    picture(name.replace(" ", "-"))
    print(f"ok  {name}: {[words for words, _, _ in screen()][:14]}")


adb("root")
time.sleep(4)
adb("wait-for-device")
adb("shell", "settings put global auto_time 0")
adb("shell", "setprop persist.sys.timezone Asia/Kolkata")
adb("install", "-r", APK, check=True)
adb("shell", "pm", "grant", APP, "android.permission.POST_NOTIFICATIONS")
adb("logcat", "-c")
adb("shell", "monkey", "-p", APP, "-c", "android.intent.category.LAUNCHER", "1")

wait("Get started", 120)
step("first screen")
tap("Get started")
tap("Next")
tap("Save")
wait("Start focus")
step("home")

for tab in ("History", "Alarms", "Settings", "Home"):
    tap(tab)
    step(tab)

tap("Start focus")
step("focus setup")
tap("Start")
time.sleep(4)
step("focus running")
services = adb("shell", "dumpsys", "activity", "services", APP)
print("session service in front:", "SessionMonitorService" in services and "isForeground=true" in services)
if "SessionMonitorService" not in services:
    fail("session monitoring did not start")

alarms = adb("shell", "dumpsys", "alarm")
if "expo.modules.alarmengine.RING" not in alarms and "AlarmReceiver" not in alarms:
    fail("the 7:00 alarm is not set in Android")
print("ok  the 7:00 alarm is set in Android")

# Close the app, switch the screen off and let 7:00 come.
adb("shell", "input", "keyevent", "KEYCODE_HOME")
adb("shell", "input", "keyevent", "KEYCODE_SLEEP")
print("clock:", adb("shell", "date $(date -d @$(( $(date +%s) + 86400 )) +%m%d)0659$(date +%Y).40").strip(), adb("shell", "date").strip())
for _ in range(60):
    if "AlarmRingingService" in adb("shell", "dumpsys", "activity", "services", APP):
        break
    time.sleep(2)
else:
    fail("the alarm did not ring at 7:00")
print("ok  the alarm rings, at", adb("shell", "date").strip())
wait("Start mission", 40)
step("alarm over the lock screen")
print("sound is playing:", "USAGE_ALARM" in adb("shell", "dumpsys", "audio"))

tap("Start mission")
first = wait(r"\d+ [+×] \d+( \+ \d+)?", 60)[0]
time.sleep(6)
again = wait(r"\d+ [+×] \d+( \+ \d+)?", 60)[0]
print("activity events:", adb("shell", "logcat -d -b events | grep -E 'wm_(create|relaunch|destroy|restart|finish)' | grep wpt202a | tail -12"))
if first != again:
    fail(f"the sum changed by itself: {first}, then {again}")
print("ok  the sum stays the same")
for problem in range(2):
    sum_text = wait(r"\d+ [+×] \d+( \+ \d+)?", 60)[0]
    answer = str(eval(sum_text.replace("×", "*")))  # digits and signs only, checked by the pattern
    print(f"ok  problem {problem + 1}: {sum_text} = {answer}")
    if problem == 0:
        step("mission")
    for digit in answer:
        tap(f"Number {digit}")  # not the plain digit: the answer box shows that too
    tap("Check")
time.sleep(4)
if "AlarmRingingService" in adb("shell", "dumpsys", "activity", "services", APP):
    fail("the alarm still rings after the mission")
step("after the mission")
print("\nAll steps passed.")
