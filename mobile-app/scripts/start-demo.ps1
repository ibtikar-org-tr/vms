param([string]$Serial = '', [switch]$UseEmulator)
$ErrorActionPreference = 'Stop'
$appRoot = Split-Path -Parent $PSScriptRoot
$adb = 'D:\Joker\Programming\session\.tools\quran-android\android-sdk\platform-tools\adb.exe'
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $appRoot '..\scripts\open-local.ps1') -NoBrowser
if ($LASTEXITCODE -ne 0) { throw 'The local backend could not be started.' }
if (-not $Serial) {
  $inventory = @(& $adb devices)
  $pendingPhones = @($inventory | Where-Object { $_ -match '^\S+\s+(unauthorized|offline)$' -and $_ -notlike 'emulator-*' })
  if ($pendingPhones.Count) { throw 'A phone is connected but not authorized. Unlock it and accept the USB debugging prompt first.' }
  $devices = @($inventory | Where-Object { $_ -match '^\S+\s+device$' } | ForEach-Object { ($_ -split '\s+')[0] })
  $physical = @($devices | Where-Object { $_ -notlike 'emulator-*' })
  if ($physical.Count -eq 1) { $Serial = $physical[0] }
  elseif ($physical.Count -gt 1) { throw 'Multiple phones are connected. Run with -Serial DEVICE_ID.' }
  elseif ($UseEmulator -and $devices.Count -eq 1) { $Serial = $devices[0] }
  else { throw 'Connect an Android phone by USB with USB debugging enabled, accept its authorization prompt, then run this launcher again.' }
}
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'run-android.ps1') -Serial $Serial
if ($LASTEXITCODE -ne 0) { throw 'Android launch failed.' }
Write-Host 'Ibtikar Android demo is running. Keep the USB connection and local server running.'
