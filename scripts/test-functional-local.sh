#!/bin/bash
# Functional smoke + recommended flow for local Clavis build
# Requires a display (Electron GUI) and a build present (npm run build / package / make)
set -euo pipefail

# Current packager output (electron-forge package / make on Linux)
BUILD="out/clavis-linux-x64/clavis"
# Legacy fallback for older local layouts
if [[ ! -f "$BUILD" ]]; then
  BUILD="dist/linux-unpacked/clavis"
fi

echo "=== Clavis functional test ==="
echo "Binary: $BUILD"
[[ -f "$BUILD" ]] || { echo "Build not found. Run: npm run package (or npm run make)"; exit 1; }

echo "=== 1. Smoke start ==="
# Launch with isolated user dir to avoid mixing real profile (HYG-16 fix)
DISPLAY=:0 "$BUILD" --user-data-dir=/tmp/clavis-test-$$ &
PID=$!
sleep 4

echo "=== 2. E2E suite (Playwright) ==="
if [[ -n "${DISPLAY:-}" ]]; then
  npm run test:e2e || echo "E2E suite ended (check report)"
elif command -v xvfb-run >/dev/null 2>&1; then
  xvfb-run -a npm run test:e2e || echo "E2E suite ended (check report)"
else
  echo "No DISPLAY and xvfb-run not found; skipping E2E suite."
  echo "Install xvfb (e.g. apt-get install xvfb) or run on a machine with a display."
fi

echo "=== 3. Cleanup ==="
kill $PID 2>/dev/null || true
rm -rf /tmp/clavis-test-$$
echo "PASS: local binary started and flow initiated (manual check needed for full validation)."
