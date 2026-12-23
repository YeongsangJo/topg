# The one-line install as people run it: an ordinary Windows account without administrator rights, Developer Mode off.
# The GitHub machine's own account is an administrator, so smoke-win.ps1 cannot see problems that only ordinary accounts have. ASCII only.
#   powershell -ExecutionPolicy Bypass -File install-user-win.ps1 <TOP-G-Windows.zip>
param([Parameter(Mandatory)][string]$Zip)
$ErrorActionPreference = 'Stop'
$dir = 'C:\topg-user'
New-Item -ItemType Directory -Force -Path $dir | Out-Null
Copy-Item -LiteralPath $Zip (Join-Path $dir 'TOP-G-Windows.zip')
Copy-Item (Join-Path $PSScriptRoot '..\..\install\install.ps1') $dir
& icacls $dir /grant '*S-1-5-32-545:(OI)(CI)M' | Out-Null
$k = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'   # Developer Mode lets everyone create links: off, as on a normal PC
New-Item -Path $k -Force -ErrorAction SilentlyContinue | Out-Null
Set-ItemProperty -Path $k -Name AllowDevelopmentWithoutDevLicense -Value 0 -Type DWord

$pw = ConvertTo-SecureString ('Tg1!' + [guid]::NewGuid().ToString('N').Substring(0, 20)) -AsPlainText -Force
New-LocalUser -Name 'topguser' -Password $pw | Out-Null
Add-LocalGroupMember -SID 'S-1-5-32-545' -Member 'topguser' -ErrorAction SilentlyContinue

@'
$ErrorActionPreference = 'Stop'
$env:USERPROFILE = [Environment]::GetFolderPath('UserProfile'); $env:APPDATA = [Environment]::GetFolderPath('ApplicationData')
$env:LOCALAPPDATA = [Environment]::GetFolderPath('LocalApplicationData'); $env:TEMP = $env:TMP = Join-Path $env:LOCALAPPDATA 'Temp'
New-Item -ItemType Directory -Force -Path $env:TEMP | Out-Null
$me = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if ($me.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { Write-Host 'FAIL this account is an administrator'; exit 2 }
Write-Host "account: $($me.Identity.Name), home: $env:USERPROFILE"
$env:TOPG_ZIP_URL = 'http://127.0.0.1:8899/TOP-G-Windows.zip'
Get-Content 'C:\topg-user\install.ps1' -Raw | Invoke-Expression
$app = Join-Path $env:LOCALAPPDATA 'Programs\TOP G'
foreach ($f in 'TOP G.exe', 'runtime\python\python.exe', 'runtime\git\bin\bash.exe', 'program\brain\topg\app.py') {
    if (-not (Test-Path -LiteralPath (Join-Path $app $f))) { Write-Host "FAIL not installed: $f"; exit 3 }
}
if (-not (Test-Path -LiteralPath (Join-Path $env:APPDATA 'TOP G\app.json'))) { Write-Host 'FAIL setup did not finish'; exit 4 }
Write-Host 'ok   an ordinary account can install TOP G with the one line'
exit 0
'@ | Set-Content (Join-Path $dir 'run.ps1') -Encoding ASCII

# over http, as for real: curl copies a file:// address so slowly that 20 minutes were not enough
$web = Start-Process python -ArgumentList '-m', 'http.server', '8899', '--bind', '127.0.0.1', '--directory', $dir -WindowStyle Hidden -PassThru
$t0 = Get-Date
$p = Start-Process powershell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$dir\run.ps1" -Credential (New-Object PSCredential 'topguser', $pw) `
    -LoadUserProfile -WorkingDirectory $dir -RedirectStandardOutput "$dir\out.txt" -RedirectStandardError "$dir\err.txt" -PassThru
$null = $p.Handle   # keeps ExitCode readable
$ended = $p.WaitForExit(35 * 60 * 1000)
Write-Host "took $([int]((Get-Date) - $t0).TotalSeconds) s"
Stop-Process -Id $web.Id -Force -ErrorAction SilentlyContinue
$out = Get-Content "$dir\out.txt" -Raw
Write-Host $out
Get-Content "$dir\err.txt" -Tail 30 | Where-Object { $_ -notmatch '#|%' }
Get-Process -Name 'TOP G' -ErrorAction SilentlyContinue | Stop-Process -Force
if (-not $ended) { throw 'setup did not end within 35 minutes' }
if ($out -match 'Unpacking another way') { throw 'tar could not unpack the zip as an ordinary user' }
if ($out -notmatch 'ok   an ordinary account can install') { throw "setup failed (exit $($p.ExitCode))" }
exit 0
