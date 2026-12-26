#!/usr/bin/env bash
# Opens the real app on an iPhone simulator and reads the first screen. Run by "iPhone Build Check".
# Usage: scripts/smoke/iphone.sh path/to/App.app bundle.id
set -euo pipefail
APP="$1"; ID="$2"
DEVICE=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
found = [(runtime, d["udid"], d["name"]) for runtime, devices in json.load(sys.stdin)["devices"].items()
         if "iOS-26" in runtime for d in devices if d["name"].startswith("iPhone")]
print(sorted(found)[-1][1])')
xcrun simctl boot "$DEVICE"
xcrun simctl bootstatus "$DEVICE" -b
xcrun simctl install "$DEVICE" "$APP"
xcrun simctl launch "$DEVICE" "$ID"
cat > /tmp/read.swift <<'S'
import AppKit
import Vision
let image = NSImage(contentsOfFile: CommandLine.arguments[1])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let request = VNRecognizeTextRequest()
try VNImageRequestHandler(cgImage: image).perform([request])
for line in request.results ?? [] { print(line.topCandidates(1).first?.string ?? "") }
S
for try in $(seq 1 12); do
  sleep 10
  xcrun simctl io "$DEVICE" screenshot smoke-iphone.png >/dev/null 2>&1
  swift /tmp/read.swift smoke-iphone.png > /tmp/words.txt || true
  if grep -q "Get started" /tmp/words.txt; then
    echo "ok  the app opened. On screen:"; cat /tmp/words.txt
    xcrun simctl spawn "$DEVICE" launchctl list | grep -q "$ID" && echo "ok  still running"
    exit 0
  fi
done
echo "FAILED: the first screen did not appear. On screen:"; cat /tmp/words.txt
ls -t ~/Library/Logs/DiagnosticReports/*.ips 2>/dev/null | head -1 | xargs -I{} head -c 6000 {} || true
xcrun simctl spawn "$DEVICE" log show --last 4m --predicate "eventMessage CONTAINS[c] 'error' AND process CONTAINS 'WPT202'" 2>/dev/null | tail -40 || true
exit 1
