param([switch]$Rebuild)
$ErrorActionPreference='Stop'
$appRoot=Split-Path -Parent $PSScriptRoot
$network=Get-NetIPConfiguration | Where-Object {$_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and $_.NetAdapter.HardwareInterface} | Select-Object -First 1
if (-not $network) { throw 'No active physical local network was found.' }
$address=[string]$network.IPv4Address.IPAddress
if ($address -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)') { throw 'A private local IPv4 address is required.' }
$origin="http://${address}:5941"
$artifactRoot=Join-Path $appRoot 'artifacts'
New-Item -ItemType Directory -Force -Path $artifactRoot | Out-Null
$previousOrigin=$null
$configPath=Join-Path $artifactRoot 'wifi-config.json'
if(Test-Path -LiteralPath $configPath){$previousOrigin=(Get-Content -Raw -LiteralPath $configPath | ConvertFrom-Json).origin}
$configJson=@{address=$address;interfaceAlias=$network.InterfaceAlias;origin=$origin;port=5941;gatewayPort=5944} | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $artifactRoot 'wifi-config.json'),$configJson,[Text.UTF8Encoding]::new($false))
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $appRoot '..\scripts\open-local.ps1') -NoBrowser
if ($LASTEXITCODE -ne 0) { throw 'Local backend could not start.' }
Push-Location $appRoot
try {
  $env:MOBILE_API_ORIGIN=$origin
  $env:MOBILE_LOCAL_WIFI='true'
  $built=Join-Path $appRoot 'www\mobile-build.json'
  $needsBuild=$Rebuild -or -not (Test-Path -LiteralPath $built) -or -not (Test-Path -LiteralPath (Join-Path $artifactRoot 'ibtikar-wifi-debug.apk'))
  if (-not $needsBuild) { $needsBuild=(Get-Content -Raw -LiteralPath $built | ConvertFrom-Json).apiOrigin -ne $origin }
  if ($needsBuild) {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'WiFi web build failed.' }
    $security=Join-Path $appRoot 'android\app\src\main\res\xml\network_security_config.xml'
    [xml]$xml=Get-Content -Raw -LiteralPath $security
    $domain=$xml.CreateElement('domain');$domain.InnerText=$address
    $domainConfig=$xml.'network-security-config'.'domain-config'
    if (-not (@($domainConfig.domain) -contains $address)) { $domainConfig.AppendChild($domain) | Out-Null; $xml.Save($security) }
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1 -SkipWebBuild
    if ($LASTEXITCODE -ne 0) { throw 'WiFi Android build failed.' }
    Copy-Item -LiteralPath (Join-Path $artifactRoot 'ibtikar-local-debug.apk') -Destination (Join-Path $artifactRoot 'ibtikar-wifi-debug.apk')
  }
  $listeners=@(Get-NetTCPConnection -LocalPort 5944 -State Listen -ErrorAction SilentlyContinue)
  if ($listeners.Count) {
    $owner=Get-CimInstance Win32_Process -Filter "ProcessId=$($listeners[0].OwningProcess)"
    if (-not $owner.CommandLine -or $owner.CommandLine -notlike '*wifi-gateway.mjs*') { throw 'Gateway port belongs to another application.' }
    if($previousOrigin -ne $origin){Stop-Process -Id $owner.ProcessId; $listeners=@()}
  }
  if(-not $listeners.Count) {
    $node=(Get-Command node.exe).Source
    Start-Process -FilePath $node -ArgumentList @('"'+(Join-Path $PSScriptRoot 'wifi-gateway.mjs')+'"') -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $artifactRoot 'wifi-gateway.log') -RedirectStandardError (Join-Path $artifactRoot 'wifi-gateway-error.log') | Out-Null
  }
  Write-Host "Phone browser: $origin"
  Write-Host "Download Android app: $origin/install/ibtikar-wifi.apk"
  Write-Host 'If Windows access is not enabled yet, open Enable-WiFi-Access.cmd and approve its administrator prompt.'
} finally { Pop-Location }
