param([string]$Serial = 'emulator-5580')
$ErrorActionPreference = 'Stop'
$adb = 'D:\Joker\Programming\session\.tools\quran-android\android-sdk\platform-tools\adb.exe'
$appRoot = Split-Path -Parent $PSScriptRoot
$devices = & $adb devices
if (-not ($devices -match "^$([regex]::Escape($Serial))\s+device$")) { throw "Android device $Serial is not ready." }
foreach ($port in @(5930,5931)) {
  & $adb -s $Serial reverse "tcp:$port" "tcp:$port"
  if ($LASTEXITCODE -ne 0) { throw 'Could not connect Android to the local server.' }
}
& $adb -s $Serial install -r (Join-Path $appRoot 'artifacts\ibtikar-local-debug.apk')
if ($LASTEXITCODE -ne 0) { throw 'APK installation failed.' }
& $adb -s $Serial shell am start -W -n 'com.ibtikar.vms.local/.MainActivity'
if ($LASTEXITCODE -ne 0) { throw 'Android launch failed.' }
