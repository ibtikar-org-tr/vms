$ErrorActionPreference='Stop'
$appRoot=Split-Path -Parent $PSScriptRoot
$path=Join-Path $appRoot 'artifacts\remote-session.json'
if(-not(Test-Path -LiteralPath $path)){Write-Host 'No temporary internet session exists.';exit}
$session=Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
$expected=@{tunnelPid='D:\Joker\Programming\session\.tools\ibtikar-mobile\cloudflared.exe';gatewayPid=(Join-Path $PSScriptRoot 'remote-gateway.mjs')}
foreach($key in $expected.Keys){
  $processId=$session.$key
  if(-not $processId){continue}
  $process=Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
  if($process -and $process.CommandLine -and $process.CommandLine.Contains($expected[$key])){Stop-Process -Id $process.ProcessId}
}
Write-Host 'Temporary internet access stopped. Local development servers were left running.'
