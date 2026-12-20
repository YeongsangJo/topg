# Installs TOP G from an unpacked Windows build on a PC without Docker, checks it, closes it, installs over it. ASCII only.
#   powershell -ExecutionPolicy Bypass -File smoke-win.ps1 <unpacked "TOP G-Windows" folder>
param([Parameter(Mandatory)][string]$Unpacked)
$ErrorActionPreference = 'Stop'
$env:TOPG_PICKED = '1'
$env:PYTHONUTF8 = '1'
$home2 = Join-Path $env:USERPROFILE 'TOP G'
$app = Join-Path $env:LOCALAPPDATA 'Programs\TOP G'
function Install { & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Unpacked 'TOP G\install\windows.ps1'); if ($LASTEXITCODE) { throw "setup exit $LASTEXITCODE" } }
function Port { ([uri](Get-Content (Join-Path $env:APPDATA 'TOP G\app.json') -Raw | ConvertFrom-Json).riseURL).Port }
function WaitBrain {
    for ($i = 0; $i -lt 120; $i++) {
        try { if ((Invoke-RestMethod "http://127.0.0.1:$(Port)/api/info" -TimeoutSec 3).native) { Write-Host "brain answered after $i s"; return } } catch { }
        Start-Sleep 1
    }
    Get-Content (Join-Path $home2 'brain.log') -Tail 40 -ErrorAction SilentlyContinue
    Get-Content (Join-Path $env:LOCALAPPDATA 'TOP G\error.log') -Tail 40 -ErrorAction SilentlyContinue
    throw 'the brain did not start'
}
function Ours { @(Get-Process | Where-Object { $_.Path -and $_.Path.StartsWith($app, [StringComparison]::OrdinalIgnoreCase) }) }
function CloseApp {
    (Get-Process 'TOP G').CloseMainWindow() | Out-Null
    for ($i = 0; $i -lt 30 -and (Ours).Count; $i++) { Start-Sleep 1 }
    if ((Ours).Count) { throw "still running after close: $((Ours).Name -join ', ')" }
    Write-Host 'ok   closing the window stops everything'
}
Install; WaitBrain
& "$app\runtime\python\python.exe" (Join-Path $PSScriptRoot 'smoke_win.py') $home2 (Port)
$code = $LASTEXITCODE
CloseApp
Set-Content (Join-Path $home2 'data\keep.txt') 'keep'
Install; WaitBrain
if (-not (Test-Path (Join-Path $home2 'data\keep.txt'))) { throw 'reinstall lost user data' }
Write-Host 'ok   reinstall keeps data'
Stop-Process -Name 'TOP G' -Force; Start-Sleep 4
if ((Ours).Count) { throw "left behind after a crash: $((Ours).Name -join ', ')" }
Write-Host 'ok   a killed app leaves nothing running'
exit $code
