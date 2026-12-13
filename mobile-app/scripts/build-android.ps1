param([switch]$SkipWebBuild)
$ErrorActionPreference = 'Stop'
$appRoot = Split-Path -Parent $PSScriptRoot
$toolRoot = 'D:\Joker\Programming\session\.tools'
$sdk = Join-Path $toolRoot 'quran-android\android-sdk'
$jdk = Get-ChildItem (Join-Path $toolRoot 'ibtikar-mobile') -Directory -Filter 'jdk-21*' | Select-Object -First 1
if (-not $jdk -or -not (Test-Path (Join-Path $sdk 'platforms\android-36\android.jar'))) { throw 'Android SDK 36 and JDK 21 are required.' }
$env:JAVA_HOME = $jdk.FullName
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:PATH = "$env:JAVA_HOME\bin;$sdk\platform-tools;$env:PATH"
Push-Location $appRoot
try {
  if (-not $SkipWebBuild) { & npm.cmd run build; if ($LASTEXITCODE -ne 0) { throw 'Web build failed.' } }
  & npx.cmd cap sync android
  if ($LASTEXITCODE -ne 0) { throw 'Android sync failed.' }
  [IO.File]::WriteAllText((Join-Path $appRoot 'android\local.properties'), "sdk.dir=$($sdk.Replace('\','/'))`n")
  Push-Location (Join-Path $appRoot 'android')
  try {
    & .\gradlew.bat :app:assembleDebug --console=plain --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Android compilation failed.' }
  } finally { Pop-Location }
  $artifacts = Join-Path $appRoot 'artifacts'
  New-Item -ItemType Directory -Force -Path $artifacts | Out-Null
  Copy-Item -LiteralPath (Join-Path $appRoot 'android\app\build\outputs\apk\debug\app-debug.apk') -Destination (Join-Path $artifacts 'ibtikar-local-debug.apk')
  $gradle=Get-Content -Raw -LiteralPath (Join-Path $appRoot 'android\app\build.gradle')
  $version=[regex]::Match($gradle,'\bversionCode\s+(\d+)').Groups[1].Value
  if(-not $version){throw 'Android versionCode is missing.'}
  $versioned=Join-Path $artifacts "ibtikar-v$version.apk"
  Copy-Item -LiteralPath (Join-Path $artifacts 'ibtikar-local-debug.apk') -Destination $versioned
  $hash=(Get-FileHash -LiteralPath $versioned -Algorithm SHA256).Hash.ToLower()
  [IO.File]::WriteAllText("$versioned.sha256","$hash  ibtikar-v$version.apk`n")
  Get-FileHash -LiteralPath (Join-Path $artifacts 'ibtikar-local-debug.apk') -Algorithm SHA256
} finally { Pop-Location }
