#!/bin/bash
# Builds dist/MyBoard.app from the locally installed Electron (no network download needed).
# A real .app bundle (with its own bundle id, ad-hoc signature) is required on macOS for
# desktop notifications to be permitted.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist"
APP="$OUT/MyBoard.app"
ELECTRON_APP="$ROOT/node_modules/electron/dist/Electron.app"

if [ ! -d "$ELECTRON_APP" ]; then
  echo "Electron binary not found at $ELECTRON_APP — run: node node_modules/electron/install.js"
  exit 1
fi

echo "==> Preparing production dependencies"
PROD="$ROOT/.prod-deps"
rm -rf "$PROD"
mkdir -p "$PROD"
node -e "
const fs = require('fs');
const pkg = JSON.parse(fs.readFileSync('$ROOT/package.json', 'utf8'));
fs.writeFileSync('$PROD/package.json', JSON.stringify({ name: pkg.name, version: pkg.version, private: true, dependencies: pkg.dependencies }, null, 2));
"
(cd "$PROD" && npm install --omit=dev --no-audit --no-fund --silent)

echo "==> Copying Electron.app -> dist/MyBoard.app"
rm -rf "$APP"
mkdir -p "$OUT"
ditto "$ELECTRON_APP" "$APP"
rm -f "$APP/Contents/Resources/default_app.asar"
rm -rf "$APP/Contents/Resources/app"

echo "==> Adding app files"
APP_DIR="$APP/Contents/Resources/app"
mkdir -p "$APP_DIR"
cp "$ROOT/package.json" "$APP_DIR/package.json"
cp -R "$ROOT/src" "$APP_DIR/src"
cp -R "$PROD/node_modules" "$APP_DIR/node_modules"

echo "==> Setting bundle identity"
PLIST="$APP/Contents/Info.plist"
/usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier com.myboard.desktop" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleName MyBoard" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleDisplayName MyBoard" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :CFBundleDisplayName string MyBoard" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString 1.0.0" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :CFBundleShortVersionString string 1.0.0" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion 1.0.0" "$PLIST" 2>/dev/null || /usr/libexec/PlistBuddy -c "Add :CFBundleVersion string 1.0.0" "$PLIST"
/usr/libexec/PlistBuddy -c "Set :LSApplicationCategoryType public.app-category.productivity" "$PLIST" 2>/dev/null || true
# Let the app accept local file/network and show notifications as a regular app
/usr/libexec/PlistBuddy -c "Delete :CFBundleGetInfoString" "$PLIST" 2>/dev/null || true

echo "==> Signing (ad-hoc)"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1

rm -rf "$PROD"
echo "==> Done: $APP"
echo "Run it with:  open \"$APP\""
