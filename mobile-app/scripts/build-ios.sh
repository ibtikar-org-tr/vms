#!/bin/bash
set -euo pipefail
APP_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODE="${1:---simulator}"
if [ "$(uname -s)" != "Darwin" ]; then
  echo "Native iOS compilation requires macOS and Xcode 26 or later. This host cannot produce an iOS app." >&2
  exit 69
fi
command -v xcodebuild >/dev/null || { echo "Install Xcode and select its command-line tools first." >&2; exit 69; }
command -v node >/dev/null || { echo "Install Node.js 22 or later first." >&2; exit 69; }
XCODE_MAJOR="$(xcodebuild -version | head -1 | awk '{print $2}' | cut -d. -f1)"
[ "$XCODE_MAJOR" -ge 26 ] || { echo "Xcode 26 or later is required." >&2; exit 69; }
case "$MODE" in --simulator|--run|--unsigned-device|--archive) ;; *) echo "Use --simulator, --run, --unsigned-device or --archive." >&2;exit 64;; esac
cd "$APP_ROOT"
if [ ! -d node_modules ]; then npm ci --no-audit --no-fund; fi
if [ -f ../frontend/package.json ] && [ "${IOS_USE_BUNDLED_WEB:-false}" != "true" ]; then
  if [ ! -d ../frontend/node_modules ]; then (cd ../frontend && npm ci --no-audit --no-fund); fi
  npm run build
fi
[ -f www/index.html ] || { echo "Bundled web assets are missing. Run the web build or use the complete handoff archive." >&2; exit 66; }
npx cap sync ios
node scripts/prepare-ios.mjs
node scripts/validate-ios.mjs
mkdir -p artifacts/ios
OUT="$APP_ROOT/artifacts/ios"
PROJECT="$APP_ROOT/ios/App/App.xcodeproj"
xcodebuild -resolvePackageDependencies -project "$PROJECT" -scheme App -clonedSourcePackagesDirPath "$OUT/SourcePackages"
if [ "$MODE" = "--archive" ]; then
  [[ "${APPLE_TEAM_ID:-}" =~ ^[A-Za-z0-9]{10}$ ]] || { echo "A valid APPLE_TEAM_ID and configured signing identity are required for an installable device archive." >&2;exit 78; }
  xcodebuild -project "$PROJECT" -scheme App -configuration Release -destination 'generic/platform=iOS' -archivePath "$OUT/Ibtikar.xcarchive" -clonedSourcePackagesDirPath "$OUT/SourcePackages" DEVELOPMENT_TEAM="$APPLE_TEAM_ID" archive
  node scripts/ios-export-options.mjs "$OUT/ExportOptions.plist"
  xcodebuild -exportArchive -archivePath "$OUT/Ibtikar.xcarchive" -exportPath "$OUT/export" -exportOptionsPlist "$OUT/ExportOptions.plist"
  echo "Signed archive and exported IPA are in $OUT/export"
  exit 0
fi
if [ "$MODE" = "--unsigned-device" ]; then SDK=iphoneos;DEST='generic/platform=iOS';LABEL=unsigned-device;else SDK=iphonesimulator;DEST='generic/platform=iOS Simulator';LABEL=simulator;fi
xcodebuild -project "$PROJECT" -scheme App -configuration Debug -sdk "$SDK" -destination "$DEST" -derivedDataPath "$OUT/DerivedData-$LABEL" -clonedSourcePackagesDirPath "$OUT/SourcePackages" CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO build
APP="$OUT/DerivedData-$LABEL/Build/Products/Debug-$SDK/App.app"
[ -d "$APP" ] || { echo "Xcode did not produce App.app." >&2;exit 1; }
ditto -c -k --sequesterRsrc --keepParent "$APP" "$OUT/ibtikar-ios-$LABEL.zip"
echo "Built: $OUT/ibtikar-ios-$LABEL.zip"
if [ "$MODE" = "--unsigned-device" ]; then echo "Unsigned output cannot be installed on a normal iPhone without signing.";fi
if [ "$MODE" = "--run" ]; then
  UDID="${IOS_SIMULATOR_UDID:-$(xcrun simctl list devices available --json | node scripts/select-ios-simulator.mjs)}"
  xcrun simctl boot "$UDID" 2>/dev/null || true
  xcrun simctl bootstatus "$UDID" -b
  xcrun simctl install "$UDID" "$APP"
  xcrun simctl launch "$UDID" com.ibtikar.vms.local
  open -a Simulator --args -CurrentDeviceUDID "$UDID"
  xcrun simctl io "$UDID" screenshot "$OUT/ios-simulator.png"
fi
