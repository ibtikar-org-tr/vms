param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
try {
    $projectRoot = Split-Path -Parent $PSScriptRoot
    $workspaceRoot = Split-Path -Parent $projectRoot
    $nodePath = (Get-Command node.exe -ErrorAction Stop).Source
    & $nodePath (Join-Path $workspaceRoot 'scripts/check-local-setup.mjs')
    if ($LASTEXITCODE -ne 0) { throw 'Local configuration check failed.' }
    $logRoot = Join-Path $projectRoot 'backend/.wrangler/local-bootstrap'
    if (-not (Test-Path -LiteralPath (Join-Path $logRoot 'initialized.json'))) {
        throw 'Local setup is missing. The existing VMS bootstrap must be completed first.'
    }
    $services = @(
        @{ Name='backend'; Port=5931; Folder='backend'; Script='node_modules/wrangler/bin/wrangler.js'; Args=@('dev','--local','--config','wrangler.offline.jsonc','--persist-to','.wrangler/state','--ip','127.0.0.1','--port','5931') },
        @{ Name='frontend'; Port=5930; Folder='frontend'; Script='node_modules/vite/bin/vite.js'; Args=@('--host','127.0.0.1','--port','5930','--strictPort') }
    )
    # Inspect every occupied port before starting anything. Never stop or replace
    # another application's process, or start duplicate servers on repeated clicks.
    foreach ($service in $services) {
        $service.Running = $false
        $expected = (Join-Path $projectRoot $service.Folder).Replace('\','/') + '/'
        $listeners = @(Get-NetTCPConnection -LocalPort $service.Port -State Listen -ErrorAction SilentlyContinue)
        foreach ($listener in $listeners) {
            $ownerProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $($listener.OwningProcess)"
            $commandLine = ([string]$ownerProcess.CommandLine).Replace('\','/')
            if ($commandLine.IndexOf($expected,[StringComparison]::OrdinalIgnoreCase) -lt 0 -or $listener.LocalAddress -ne '127.0.0.1') {
                throw "Port $($service.Port) belongs to another process. It was left untouched."
            }
            $service.Running = $true
        }
    }
    $env:WRANGLER_SEND_METRICS = 'false'
    $env:CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
    $env:WRANGLER_LOG_PATH = Join-Path $logRoot 'launcher-wrangler.log'
    Push-Location (Join-Path $projectRoot 'backend')
    try {
        & $nodePath 'node_modules/wrangler/bin/wrangler.js' d1 execute VMS_LOGS_DB --local --config wrangler.offline.jsonc --persist-to .wrangler/state --file ../database/logs/migrations/2026_11_29_1_auth_protection.sql | Out-Null
        if ($LASTEXITCODE -ne 0) { throw 'Local security migration failed.' }
    } finally { Pop-Location }
    function Start-LocalNode($name, $folder, $script, $extraArgs) {
        $workingFolder = [IO.Path]::GetFullPath((Join-Path $projectRoot $folder))
        $arguments = @('"' + (Join-Path $workingFolder $script) + '"') + $extraArgs
        Start-Process -FilePath $nodePath -ArgumentList $arguments -WorkingDirectory $workingFolder -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logRoot "$name-launcher.log") -RedirectStandardError (Join-Path $logRoot "$name-launcher-error.log") | Out-Null
        Write-Host "Started $name."
    }
    foreach ($service in $services) {
        if (-not $service.Running) { Start-LocalNode $service.Name $service.Folder $service.Script $service.Args }
        else { Write-Host "$($service.Name) is already running." }
    }
    $jobsScript = Join-Path $projectRoot 'scripts/run-operations-local-jobs.mjs'
    $jobsRunning = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Replace('\','/').Replace('/./','/').IndexOf($jobsScript.Replace('\','/'),[StringComparison]::OrdinalIgnoreCase) -ge 0 })
    if (-not $jobsRunning.Count) { Start-LocalNode 'operations-jobs' '.' 'scripts/run-operations-local-jobs.mjs' @() }
    $ready = $false
    for ($attempt=0; $attempt -lt 30; $attempt++) {
        try {
            $ui = Invoke-WebRequest -Uri 'http://127.0.0.1:5930' -UseBasicParsing -TimeoutSec 2
            $apiReady = $false
            try { $api = Invoke-WebRequest -Uri 'http://127.0.0.1:5931/ms/membership-app/api/operations/overview' -UseBasicParsing -TimeoutSec 2; $apiReady = $api.StatusCode -eq 200 }
            catch { if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) { $apiReady = $true } }
            if ($ui.StatusCode -eq 200 -and $apiReady) { $ready = $true; break }
        } catch { }
        Start-Sleep -Milliseconds 500
    }
    if (-not $ready) { throw "Startup is taking longer than expected. Logs: $logRoot" }
    Write-Host 'VMS is ready: http://127.0.0.1:5930'
    if (-not $NoBrowser) { Start-Process 'http://127.0.0.1:5930' }
    exit 0
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
}
