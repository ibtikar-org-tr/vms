param([switch]$Rebuild)
$ErrorActionPreference='Stop'
$appRoot=Split-Path -Parent $PSScriptRoot
$artifacts=Join-Path $appRoot 'artifacts'
$cloudflared='D:\Joker\Programming\session\.tools\ibtikar-mobile\cloudflared.exe'
if(-not(Test-Path -LiteralPath $cloudflared)){throw 'The official cloudflared executable is not installed.'}
New-Item -ItemType Directory -Force -Path $artifacts | Out-Null
function Write-Json($path,$value){[IO.File]::WriteAllText($path,($value | ConvertTo-Json),[Text.UTF8Encoding]::new($false))}
function Owned-Process($processId,$expected){
  if(-not $processId){return $null}
  $process=Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
  if($process -and $process.CommandLine -and $process.CommandLine.Contains($expected)){return $process}
  return $null
}
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $appRoot '..\scripts\open-local.ps1') -NoBrowser
if($LASTEXITCODE -ne 0){throw 'Local synthetic-data servers could not start.'}
$sessionPath=Join-Path $artifacts 'remote-session.json'
$old=$null
if(Test-Path -LiteralPath $sessionPath){$old=Get-Content -Raw -LiteralPath $sessionPath | ConvertFrom-Json}
$tunnel=if($old){Owned-Process $old.tunnelPid $cloudflared}else{$null}
$origin=if($tunnel){$old.origin}else{$null}
if(-not $tunnel){
  $config=Join-Path $artifacts 'remote-tunnel.yml'
  [IO.File]::WriteAllText($config,"url: http://127.0.0.1:5945`n",[Text.UTF8Encoding]::new($false))
  $log=Join-Path $artifacts 'remote-tunnel.log'
  $tunnel=Start-Process -FilePath $cloudflared -ArgumentList @('tunnel','--config',('"'+$config+'"'),'--url','http://127.0.0.1:5945','--protocol','http2','--no-autoupdate','--metrics','127.0.0.1:5946') -WindowStyle Hidden -PassThru -RedirectStandardError $log -RedirectStandardOutput (Join-Path $artifacts 'remote-tunnel-output.log')
  $deadline=(Get-Date).AddSeconds(60)
  while((Get-Date) -lt $deadline){
    if($tunnel.HasExited){throw "The temporary tunnel failed. See $log"}
    $logText=Get-Content -Raw -LiteralPath $log -ErrorAction SilentlyContinue
    if([string]::IsNullOrEmpty($logText)){Start-Sleep -Milliseconds 500;continue}
    $match=[regex]::Match($logText,'https://[a-z0-9-]+\.trycloudflare\.com')
    if($match.Success){$origin=$match.Value;break}
    Start-Sleep -Milliseconds 500
  }
  if(-not $origin){throw 'The temporary tunnel did not return a public address.'}
}
$session=@{origin=$origin;tunnelPid=$tunnel.ProcessId;gatewayPid=$null;gatewayPort=5945;startedAt=(Get-Date).ToString('o')}
if(-not $session.tunnelPid){$session.tunnelPid=$tunnel.Id}
$listener=Get-NetTCPConnection -LocalPort 5945 -State Listen -ErrorAction SilentlyContinue
if($listener){
  $owner=Owned-Process $listener.OwningProcess (Join-Path $PSScriptRoot 'remote-gateway.mjs')
  if(-not $owner){throw 'Remote gateway port is owned by another application.'}
  if($old.origin -ne $origin){Stop-Process -Id $owner.ProcessId;$listener=$null}else{$session.gatewayPid=$owner.ProcessId}
}
Write-Json $sessionPath $session
if(-not $listener){
  $node=(Get-Command node.exe).Source
  $gateway=Start-Process -FilePath $node -ArgumentList @(('"'+(Join-Path $PSScriptRoot 'remote-gateway.mjs')+'"')) -WorkingDirectory $appRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $artifacts 'remote-gateway.log') -RedirectStandardError (Join-Path $artifacts 'remote-gateway-error.log')
  $session.gatewayPid=$gateway.Id
  Write-Json $sessionPath $session
}
Push-Location $appRoot
try{
  $built=Join-Path $appRoot 'www\mobile-build.json'
  $needsBuild=$Rebuild -or -not(Test-Path -LiteralPath $built)
  if(-not $needsBuild){$manifest=Get-Content -Raw -LiteralPath $built | ConvertFrom-Json;$needsBuild=$manifest.apiOrigin -ne $origin -or $manifest.mode -ne 'temporary-tunnel'}
  $gradlePath=Join-Path $appRoot 'android\app\build.gradle'
  $gradle=Get-Content -Raw -LiteralPath $gradlePath
  $version=[int]([regex]::Match($gradle,'\bversionCode\s+(\d+)').Groups[1].Value)
  if(-not(Test-Path -LiteralPath (Join-Path $artifacts "ibtikar-v$version.apk"))){$needsBuild=$true}
  if($needsBuild){
    $version++
    $gradle=[regex]::Replace($gradle,'\bversionCode\s+\d+',"versionCode $version")
    $gradle=[regex]::Replace($gradle,'\bversionName\s+"[^"]+"',('versionName "1.0.'+($version-1)+'"'))
    [IO.File]::WriteAllText($gradlePath,$gradle,[Text.UTF8Encoding]::new($false))
    $env:MOBILE_API_ORIGIN=$origin;$env:MOBILE_ALLOW_REMOTE='true';$env:MOBILE_TEMPORARY_TUNNEL='true';$env:MOBILE_LOCAL_WIFI='false'
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/build-android.ps1
    if($LASTEXITCODE -ne 0){throw 'Temporary Android build failed.'}
  }
  $session.versionCode=$version;$session.apkPath=Join-Path $artifacts "ibtikar-v$version.apk";$session.downloadUrl="$origin/install/ibtikar-v$version.apk"
  Write-Json $sessionPath $session
  Write-Host 'Temporary internet demo is ready while this PC and its tunnel remain running.'
  Write-Host "Download: $($session.downloadUrl)"
  Write-Host "APK: $($session.apkPath)"
  Write-Host 'The random address changes after the tunnel stops; a new address requires sharing the rebuilt APK.'
}finally{Pop-Location}
