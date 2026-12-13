$ErrorActionPreference='Stop'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent()
if (-not ([Security.Principal.WindowsPrincipal]::new($identity)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Start-Process -FilePath powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',('"'+$PSCommandPath+'"'))
  exit
}
$appRoot=Split-Path -Parent $PSScriptRoot
$config=Get-Content -Raw -LiteralPath (Join-Path $appRoot 'artifacts\wifi-config.json') | ConvertFrom-Json
$address=[string]$config.address
if ($address -notmatch '^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d') { throw 'Invalid private LAN address.' }
if ([int]$config.port -ne 5941 -or [int]$config.gatewayPort -ne 5944) { throw 'Unexpected gateway port.' }
$ruleName='IbtikarLocalWifi5941'
$existing=@(& netsh interface portproxy show v4tov4 | Where-Object { $_ -match "^\s*$([regex]::Escape($address))\s+5941\s+" })
if ($existing.Count -and $existing[0] -notmatch '\s127\.0\.0\.1\s+5944\s*$') { throw 'The LAN port already forwards another service.' }
Start-Service iphlpsvc
& netsh interface portproxy add v4tov4 "listenaddress=$address" listenport=5941 connectaddress=127.0.0.1 connectport=5944 protocol=tcp
if ($LASTEXITCODE -ne 0) { throw 'Windows forwarding setup failed.' }
$rule=Get-NetFirewallRule -Name $ruleName -ErrorAction SilentlyContinue
if ($rule) {
  Set-NetFirewallRule -Name $ruleName -Enabled True -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5941 -LocalAddress $address -RemoteAddress LocalSubnet -InterfaceAlias $config.interfaceAlias -Profile Any | Out-Null
} else {
  New-NetFirewallRule -Name $ruleName -DisplayName 'Ibtikar local WiFi demo (LAN only)' -Direction Inbound -Action Allow -Protocol TCP -LocalPort 5941 -LocalAddress $address -RemoteAddress LocalSubnet -InterfaceAlias $config.interfaceAlias -Profile Any | Out-Null
}
@{enabledAt=(Get-Date).ToString('o');address=$address;port=5941;rule=$ruleName} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $appRoot 'artifacts\wifi-access-enabled.json') -Encoding UTF8
