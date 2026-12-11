# TOP G 설치 (Windows): 'TOP G Setup.bat'을 더블클릭하면 이 스크립트가 돌아요.
# 하는 일: TOP G 파일을 %USERPROFILE%\TOP G 에 두기 → WSL2·Docker Desktop·Obsidian 설치(없을 때만) → TOP G 기억을 Obsidian 보관함으로 등록
#          → TOP G 두뇌 시작 → TOP G 앱 설치 (%LOCALAPPDATA%\Programs\TOP G, 바탕화면·시작 메뉴 바로가기) → 열기
# 다시 실행해도 괜찮아요: 기억(vault)·대화(data)·설정(.env)은 그대로 두고 프로그램만 새로 바꿔요.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # Windows PowerShell의 진행 막대는 내려받기를 몇 배 느리게 함 (큰 파일은 curl이 진행을 보여 줌)
$Proj = Split-Path -Parent $PSScriptRoot                     # 압축을 푼 곳의 TOP G 폴더
$Dest = if ($env:RISE_DIR) { $env:RISE_DIR } else { Join-Path $env:USERPROFILE 'TOP G' }
# 처음 안내에서 TOP G 폴더를 다른 곳으로 옮겼으면 그 자리 (앱 설정의 riseDir): 다시 설치해도 대화·설정을 새 빈 폴더로 바꾸지 않게
if (-not $env:RISE_DIR) {
    try {
        $moved = (Get-Content (Join-Path $env:APPDATA 'TOP G\app.json') -Raw -Encoding UTF8 | ConvertFrom-Json).riseDir
        if ($moved -and (Test-Path -LiteralPath (Join-Path $moved '.env'))) { $Dest = $moved }
    } catch { }
}
$Port = if ($env:RISE_PORT) { $env:RISE_PORT } else { '8765' }
$Utf8 = New-Object System.Text.UTF8Encoding $false            # BOM 없이 (Docker가 .env 첫 줄을 못 읽음)
function Say($t) { Write-Host "`n$t" -ForegroundColor Cyan }
$Arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64') { 'arm64' } else { 'amd64' }   # ARM PC에서 에뮬레이션으로 돌아도 ARM으로

# 예전에 푼 폴더의 'TOP G Setup.bat'을 실행해도 가장 새로 만든 판으로 설치: 이 폴더 옆과 받기 폴더에 풀어 둔 것 중 만든 시각(install\BUILT)이 가장 늦은 것
# (앱의 [설치] 버튼처럼 이미 둔 곳에서 돌 때는 찾지 않음. 찾다가 무슨 일이 있어도 설치는 이 폴더로 계속)
function Built($p) { try { [long]((Get-Content -LiteralPath (Join-Path $p 'install\BUILT') -TotalCount 1 -ErrorAction Stop).Trim()) } catch { [long]0 } }
function Up($p) { if ($p) { Split-Path -Parent $p } else { '' } }
function Bases { $r = Up $Proj; @((Up $r), (Up (Up $r)), (Join-Path $env:USERPROFILE 'Downloads')) | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -Unique }   # 푼 폴더가 있을 만한 곳
$Newer = ''
if ($Proj -ne $Dest -and -not $env:TOPG_PICKED) {
    try {
        $top = Built $Proj
        foreach ($b in (Bases)) {
            $dirs = @(Get-ChildItem -LiteralPath $b -Directory -Filter 'TOP*G-Windows*' -ErrorAction SilentlyContinue)
            $dirs += @($dirs | ForEach-Object { Get-ChildItem -LiteralPath $_.FullName -Directory -Filter 'TOP*G-Windows*' -ErrorAction SilentlyContinue })   # 「압축 풀기」는 zip 이름의 폴더 안에 한 번 더 넣음
            foreach ($d in $dirs) {
                $c = Join-Path $d.FullName 'TOP G'
                if (-not (Test-Path -LiteralPath (Join-Path $c 'install\windows.ps1'))) { continue }
                $n = Built $c
                if ($n -gt $top) { $Newer = $c; $top = $n }
            }
        }
    } catch { $Newer = '' }
}
if ($Newer) {
    Write-Host "`nInstalling the newer download instead: $(Up $Newer)" -ForegroundColor Yellow
    $env:TOPG_PICKED = $Proj   # 넘겨받은 쪽이 다시 찾지 않게 + 이 폴더는 이 창이 쓰는 중이라 휴지통으로 못 옮긴다는 것을 알게
    & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $Newer 'install\windows.ps1')
    exit $LASTEXITCODE
}

Say "1/8 Copying TOP G files to $Dest"
Get-Process -Name 'TOP G' -ErrorAction SilentlyContinue | Stop-Process -Force   # 다시 설치할 때: 켜져 있는 앱은 닫고 새 판으로
New-Item -ItemType Directory -Force -Path $Dest | Out-Null
if ($Proj -ne $Dest) { robocopy $Proj $Dest /E /XD vault data trash connect share windows-app /XF .env /NFL /NDL /NJH /NJS /NP | Out-Null }   # 앱의 [설치] 버튼은 이미 둔 곳에서 돌림
foreach ($d in 'vault', 'data', 'trash', 'connect', 'share') { New-Item -ItemType Directory -Force -Path (Join-Path $Dest $d) | Out-Null }

Say '2/8 Docker Desktop (where the TOP G brain runs)'
$DockerExe = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
$env:Path = (Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin') + ';' + $env:Path
$FreshWsl = $false   # 참이면 끝에서 컴퓨터를 다시 시작하자고 함
# 관리자 허락 창은 한 번만: 관리자가 필요한 일(WSL2·가상 머신 플랫폼·Docker 설치·docker-users 그룹·Visual C++ 런타임)을 먼저 모두 정하고,
# 내려받기는 지금 계정으로 먼저 끝낸 뒤, 관리자 PowerShell 하나에서 차례로 돌림. 그 창에서 [아니요]를 누르거나 관리자가 아닌 계정이면 알려 주고 멈춤
function Q($t) { "'" + ($t -replace "'", "''") + "'" }   # 관리자 스크립트에 넣을 글 (작은따옴표 안)
$AdminSteps = @(); $AdminWhat = @()
# Windows 기능 '가상 머신 플랫폼'이 꺼져 있으면 Docker가 "Virtual Machine Platform is not enabled"에서 멈춤 (wsl --install이 안 켜 주는 PC, Docker가 원래 깔려 있던 PC)
# 관리자 없이 읽히는 곳에서 확인. 못 읽으면 켜진 것으로 봄
$VmpOff = try { $f = Get-CimInstance Win32_OptionalFeature -Filter "Name='VirtualMachinePlatform'" -ErrorAction Stop; [bool]($f -and $f.InstallState -ne 1) } catch { $false }
$VmpOn = "Start-Process dism.exe -ArgumentList '/online','/enable-feature','/featurename:VirtualMachinePlatform','/all','/norestart' -Wait -NoNewWindow"
$NeedDocker = -not (Test-Path $DockerExe)
$inst = Join-Path $env:TEMP 'DockerDesktopInstaller.exe'
if ($NeedDocker) {
    $FreshWsl = $true
    Write-Host 'Downloading Docker Desktop (about 600 MB)...'
    $durl = "https://desktop.docker.com/win/main/$Arch/Docker%20Desktop%20Installer.exe"
    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {   # Windows 10/11에 들어 있는 curl: 빠르고 진행률이 보임
        curl.exe -fL --retry 3 --retry-delay 3 -C - --progress-bar -o $inst $durl   # 끊겨도 이어 받음 (3번까지)
        if ($LASTEXITCODE -ne 0) { Write-Host "`nDocker Desktop download failed. Check the internet connection and run setup again." -ForegroundColor Yellow; exit 1 }
    } else { Invoke-WebRequest $durl -OutFile $inst -UseBasicParsing }
    $AdminSteps += "Start-Process wsl.exe -ArgumentList '--install','--no-distribution' -Wait -NoNewWindow", $VmpOn,
                   "Start-Process $(Q $inst) -ArgumentList 'install','--quiet','--accept-license','--backend=wsl-2' -Wait"
    $AdminWhat += 'WSL2', 'Docker Desktop'
} elseif ($VmpOff) {
    $FreshWsl = $true
    $AdminSteps += $VmpOn
    $AdminWhat += 'the Virtual Machine Platform feature'
}
# 관리자가 아닌 계정: Docker는 설치한 계정만 쓰게 해 두므로 지금 계정도 넣어 줌 (다시 로그인하면 적용). Docker가 원래 깔려 있던 PC도 마찬가지
if (-not (whoami /groups | Select-String 'S-1-5-32-544|docker-users' -Quiet)) {
    $AdminSteps += "Start-Process net.exe -ArgumentList 'localgroup','docker-users',$(Q ('"' + "$env:USERDOMAIN\$env:USERNAME" + '"')),'/add' -Wait -NoNewWindow"
    if ($AdminWhat -notcontains 'Docker Desktop') { $AdminWhat += 'Docker access for this account' }
}
# 음성 받아쓰기 엔진(whisper.cpp, x64)이 쓰는 Microsoft Visual C++ 런타임 (14.40 이상: 그 아래 판에서는 엔진이 멈춤). 엔진이 실제로 읽는 파일의 판을 봄
$vcOk = $true
foreach ($f in 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll') {
    $v = (Get-Item (Join-Path $env:WINDIR "System32\$f") -ErrorAction SilentlyContinue).VersionInfo
    if (-not $v -or $v.FileMajorPart -lt 14 -or ($v.FileMajorPart -eq 14 -and $v.FileMinorPart -lt 40)) { $vcOk = $false }
}
$vi = Join-Path $env:TEMP 'vc_redist.exe'
$vcFailed = $false
if (-not $vcOk) {
    try {
        Invoke-WebRequest 'https://aka.ms/vc14/vc_redist.x64.exe' -OutFile $vi -UseBasicParsing   # ARM PC도 x64 것 (TOP G와 엔진이 x64이고, x64 설치 파일에 ARM용도 들어 있음)
        $AdminSteps += "Start-Process $(Q $vi) -ArgumentList '/install','/quiet','/norestart' -Wait"
        $AdminWhat += 'the Visual C++ runtime'
    } catch { $vcFailed = $true }
}
if ($AdminSteps) {
    Write-Host "`nSetup needs administrator permission once, for: $($AdminWhat -join ', ')." -ForegroundColor Cyan
    Write-Host 'Click [Yes] in the permission window. Everything else runs by itself.'
    $enc = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes("`$ErrorActionPreference = 'Continue'`n" + ($AdminSteps -join "`n")))
    try { Start-Process powershell.exe -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $enc -Verb RunAs -Wait }
    catch { Write-Host "`nSetup needs administrator permission. Run setup again and click [Yes] in the permission window (use an administrator account if this one is not)." -ForegroundColor Yellow; exit 1 }
    Remove-Item $inst, $vi -ErrorAction SilentlyContinue
    if ($NeedDocker -and -not (Test-Path $DockerExe)) {
        Write-Host "`nDocker Desktop did not install. Check that this PC runs Windows 10 (22H2) or 11, install Docker Desktop from https://www.docker.com/products/docker-desktop/ yourself, then run setup again." -ForegroundColor Yellow
        exit 1
    }
}
$ok = $false
$tries = if ($VmpOff) { 0 } else { 100 }   # 기능을 방금 켠 PC는 다시 시작해야 Docker가 켜지므로 열지도 기다리지도 않음
if ($tries) { Start-Process $DockerExe; Write-Host -NoNewline 'Waiting for Docker to start' }
$ErrorActionPreference = 'Continue'   # Windows PowerShell 5.1은 Docker가 아직 꺼져서 내는 오류 줄을 스크립트 오류로 보고 멈춤 → 이 동안만 멈추지 않게
for ($i = 0; $i -lt $tries; $i++) { $global:LASTEXITCODE = 1; docker info *> $null; if ($LASTEXITCODE -eq 0) { $ok = $true; break }; if ($i -eq 30) { try { Start-Process $DockerExe } catch { }; Write-Host "`nPlease click OK in the Docker window." }; Write-Host -NoNewline '.'; Start-Sleep 3 }
$ErrorActionPreference = 'Stop'
Write-Host ''
# 안 켜져도 멈추지 않음: 나머지를 다 설치하고, 두뇌는 TOP G 앱이 열릴 때 Docker를 깨워서 마저 켬 (Docker가 뭔가 물으면 그 창을 앞으로 띄움)

Say '3/8 Obsidian (shows the memory as a graph of linked notes)'
$ObsExe = Join-Path $env:LOCALAPPDATA 'Programs\Obsidian\Obsidian.exe'
if (-not (Test-Path $ObsExe)) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        winget install -e --id Obsidian.Obsidian --silent --accept-package-agreements --accept-source-agreements | Out-Null
    }
    if (-not (Test-Path $ObsExe)) {
        try {   # 없어도 TOP G는 돌아서, 받지 못하면 건너뜀
            $rel = Invoke-RestMethod 'https://api.github.com/repos/obsidianmd/obsidian-releases/releases/latest' -UseBasicParsing
            $asset = $rel.assets | Where-Object { $_.name -match '^Obsidian-[0-9.]+\.exe$' } | Select-Object -First 1
            $oi = Join-Path $env:TEMP $asset.name
            Invoke-WebRequest $asset.browser_download_url -OutFile $oi -UseBasicParsing
            Start-Process $oi -ArgumentList '/S' -Wait
            Remove-Item $oi -ErrorAction SilentlyContinue
        } catch { Write-Host 'Skipped Obsidian' }
    }
}

Say '4/8 Adding the TOP G memory to Obsidian as a vault'
$Vault = Join-Path $Dest 'vault'
$m = Select-String -LiteralPath (Join-Path $Dest '.env') -Pattern '^RISE_VAULT_DIR=(.+)$' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($m) { $Vault = $m.Matches[0].Groups[1].Value.Trim() }   # 처음 안내에서 고른 Obsidian vault
$ObsCfg = Join-Path $env:APPDATA 'obsidian\obsidian.json'
Get-Process Obsidian -ErrorAction SilentlyContinue | Stop-Process -Force   # 켜져 있으면 목록을 덮어써서 잠깐 끔
New-Item -ItemType Directory -Force -Path (Split-Path $ObsCfg) | Out-Null
$VaultId = ''
try {   # Obsidian 목록 파일이 비었거나 깨져 있어도 설치는 계속
    $cfg = if (Test-Path $ObsCfg) { Get-Content $ObsCfg -Raw -Encoding UTF8 | ConvertFrom-Json } else { [pscustomobject]@{} }
    if (-not $cfg.PSObject.Properties['vaults']) { $cfg | Add-Member vaults ([pscustomobject]@{}) }
    foreach ($p in $cfg.vaults.PSObject.Properties) { if ($p.Value.path -eq $Vault) { $VaultId = $p.Name } }
    if (-not $VaultId) {
        $VaultId = -join ((1..16) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
        $cfg.vaults | Add-Member $VaultId ([pscustomobject]@{ path = $Vault; ts = [DateTimeOffset]::Now.ToUnixTimeMilliseconds(); open = $true })
        [IO.File]::WriteAllText($ObsCfg, ($cfg | ConvertTo-Json -Depth 10), $Utf8)
    }
} catch { $VaultId = ''; Write-Host 'Skipped adding the Obsidian vault (TOP G does it the first time you press its Obsidian button)' }

Say '5/8 Settings'
$EnvFile = Join-Path $Dest '.env'
if (Test-Path $EnvFile) {   # 예전에 설치했으면: 그 뒤에 생긴 설정만 덧붙임
    $old = [IO.File]::ReadAllText($EnvFile)
    $add = ''
    if ($old -notmatch '(?m)^RISE_HOST_OS=') { $add += "RISE_HOST_OS=windows`n" }
    if ($old -notmatch '(?m)^RISE_HOST_VAULT=') { $add += "RISE_HOST_VAULT=$Vault`n" }
    if ($add) { if ($old.Length -gt 0 -and -not $old.EndsWith("`n")) { $add = "`n" + $add }; [IO.File]::AppendAllText($EnvFile, $add, $Utf8) }
} else {
    function Busy($p) { [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue) }
    while (Busy ([int]$Port)) { $Port = [string]([int]$Port + 1) }   # 다른 프로그램이 쓰는 포트면 다음 빈 포트로
    if (Busy 1455) {   # ChatGPT 로그인이 돌아오는 포트를 다른 프로그램이 쓰면 그 포트는 열지 않음
        [IO.File]::WriteAllText((Join-Path $Dest 'compose.override.yaml'), "services:`n  rise:`n    ports: !override`n      - `"127.0.0.1:`${RISE_PORT:-8765}:8765`"`n", $Utf8)
    }
    $tz = 'UTC'
    $map = @{ 'Korea Standard Time' = 'Asia/Seoul'; 'Tokyo Standard Time' = 'Asia/Tokyo'; 'China Standard Time' = 'Asia/Shanghai';
              'Eastern Standard Time' = 'America/New_York'; 'Central Standard Time' = 'America/Chicago'; 'Mountain Standard Time' = 'America/Denver';
              'Pacific Standard Time' = 'America/Los_Angeles'; 'GMT Standard Time' = 'Europe/London'; 'W. Europe Standard Time' = 'Europe/Berlin';
              'US Eastern Standard Time' = 'America/Indiana/Indianapolis'; 'US Mountain Standard Time' = 'America/Phoenix'; 'Alaskan Standard Time' = 'America/Anchorage';
              'Hawaiian Standard Time' = 'Pacific/Honolulu'; 'Romance Standard Time' = 'Europe/Paris'; 'Central Europe Standard Time' = 'Europe/Budapest';
              'Central European Standard Time' = 'Europe/Warsaw'; 'Singapore Standard Time' = 'Asia/Singapore'; 'Taipei Standard Time' = 'Asia/Taipei';
              'SE Asia Standard Time' = 'Asia/Bangkok'; 'India Standard Time' = 'Asia/Kolkata'; 'AUS Eastern Standard Time' = 'Australia/Sydney';
              'Canada Central Standard Time' = 'America/Regina'; 'Atlantic Standard Time' = 'America/Halifax' }
    $wid = (Get-TimeZone).Id
    $iana = $null
    if ([TimeZoneInfo].GetMethod('TryConvertWindowsIdToIanaId', [type[]]@([string], [string].MakeByRefType()))) {
        if ([TimeZoneInfo]::TryConvertWindowsIdToIanaId($wid, [ref]$iana)) { $tz = $iana }
    } elseif ($map.ContainsKey($wid)) { $tz = $map[$wid] }
    $desktop = [Environment]::GetFolderPath('Desktop')
    $text = "RISE_HOME=/rise`nHOST_HOME=/host`nHOST_DESKTOP=$desktop`nRISE_PORT=$Port`nTZ=$tz`nRISE_OBSIDIAN_ID=$VaultId`nRISE_HOST_VAULT=$(Join-Path $Dest vault)`nRISE_HOST_OS=windows`n"
    [IO.File]::WriteAllText($EnvFile, $text, $Utf8)
}

$m = Select-String -Path $EnvFile -Pattern '^RISE_PORT=(\d+)' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($m) { $Port = $m.Matches[0].Groups[1].Value }   # 다시 설치할 때는 처음 고른 포트 그대로
$env:RISE_PORT = $Port

Say '6/8 Starting the TOP G brain (about 10 minutes the first time; keep this window open)'
Push-Location $Dest
$ErrorActionPreference = 'Continue'   # Windows PowerShell은 숨긴 오류 줄도 오류로 보고 멈춤 → 이 두 줄만 멈추지 않게
if ($ok) {
    docker compose --progress quiet up -d --build 2>$null   # 빌드 진행 줄은 숨김
    if ($LASTEXITCODE -ne 0) { docker compose up -d --build }   # 안 되면 그대로 보여 줌 (그래도 안 되면 앱이 다시 시도)
}
$ErrorActionPreference = 'Stop'
Pop-Location
if ($ok) {
    Write-Host -NoNewline 'Waiting for TOP G to be ready'
    for ($i = 0; $i -lt 60; $i++) {
        try { Invoke-WebRequest "http://127.0.0.1:$Port/api/settings" -UseBasicParsing -TimeoutSec 3 | Out-Null; break } catch { Write-Host -NoNewline '.'; Start-Sleep 2 }
    }
    Write-Host ''
} else { Write-Host 'Docker is not running yet. The TOP G app will start the brain when it opens.' }

Say '7/8 What the TOP G app needs (WebView2, Visual C++ runtime)'
$WvKey = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'   # 화면을 그리는 Microsoft Edge WebView2 (Windows 10/11에 보통 있음)
$wv = @("HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$WvKey", "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$WvKey",
        "HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$WvKey") | Where-Object { (Get-ItemProperty $_ -ErrorAction SilentlyContinue).pv -match '^[1-9]' }
if (-not $wv) {
    Write-Host 'Installing the WebView2 runtime...'
    try {
        $wi = Join-Path $env:TEMP 'MicrosoftEdgeWebview2Setup.exe'
        Invoke-WebRequest 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $wi -UseBasicParsing
        Start-Process $wi -ArgumentList '/silent', '/install' -Wait
        Remove-Item $wi -ErrorAction SilentlyContinue
    } catch { Write-Host 'WebView2 download failed. Its install page will open when you open TOP G.' }
}
if ($vcFailed) { Write-Host 'Visual C++ runtime download failed. Everything works except voice typing. Run this setup again later.' }   # 설치는 2단계에서 관리자 일과 함께 함

Say '8/8 TOP G app (Desktop and Start menu shortcuts)'
$AppDir = Join-Path $env:LOCALAPPDATA 'Programs\TOP G'
$AppExe = Join-Path $AppDir 'TOP G.exe'
Get-Process -Name 'TOP G' -ErrorAction SilentlyContinue | Stop-Process -Force
Get-Process -Name 'whisper-server' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like (Join-Path $env:LOCALAPPDATA 'TOP G\*') } | Stop-Process -Force   # 앱이 켜 둔 받아쓰기 엔진도
New-Item -ItemType Directory -Force -Path $AppDir | Out-Null
if (Test-Path (Join-Path $Proj 'windows-app')) { robocopy (Join-Path $Proj 'windows-app') $AppDir /MIR /NFL /NDL /NJH /NJS /NP | Out-Null }   # 앱의 [설치] 버튼으로 돌 때는 앱이 이미 있음
Get-ChildItem $AppDir -Recurse -File | Unblock-File   # 인터넷에서 받은 표시를 지움 (열 때마다 'PC 보호' 창이 뜨지 않게)
# 앱 설정: 두뇌 주소와 TOP G 폴더 (앱이 기억한 언어·테마·창 크기는 그대로)
$CfgDir = Join-Path $env:APPDATA 'TOP G'
$CfgFile = Join-Path $CfgDir 'app.json'
New-Item -ItemType Directory -Force -Path $CfgDir | Out-Null
$appCfg = [pscustomobject]@{}
if (Test-Path $CfgFile) { try { $appCfg = Get-Content $CfgFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { } }
if ($null -eq $appCfg -or $appCfg -is [array]) { $appCfg = [pscustomobject]@{} }   # 파일이 비었거나 깨졌으면 새로
$appCfg | Add-Member -Force -NotePropertyName riseURL -NotePropertyValue "http://127.0.0.1:$Port"
$appCfg | Add-Member -Force -NotePropertyName riseDir -NotePropertyValue $Dest
[IO.File]::WriteAllText($CfgFile, ($appCfg | ConvertTo-Json -Depth 5), $Utf8)
$shell = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'))) {
    $lnk = $shell.CreateShortcut((Join-Path $dir 'TOP G.lnk'))
    $lnk.TargetPath = $AppExe; $lnk.Arguments = ''; $lnk.WorkingDirectory = $AppDir; $lnk.IconLocation = "$AppExe,0"; $lnk.Save()
}
# Slack 로그인이 돌아오는 앱 주소(topg://slack?code=…)를 TOP G 앱으로 (앱이 이 컴퓨터의 두뇌로 넘김. Slack은 127.0.0.1 주소를 받지 않음)
$k = 'HKCU:\Software\Classes\topg'
New-Item -Path "$k\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path $k -Name '(default)' -Value 'URL:TOP G'
New-ItemProperty -Path $k -Name 'URL Protocol' -Value '' -Force | Out-Null
Set-ItemProperty -Path "$k\shell\open\command" -Name '(default)' -Value "`"$AppExe`" `"%1`""
# 설치가 끝났으면 예전에 푼 폴더는 휴지통으로 (다음에 새 zip을 풀 때 섞이지 않게). 지금 설치한 폴더·이 창을 띄운 폴더·더 새 판은 그대로, 안 옮겨지면 그대로 둠
function Recycle($p) {
    Add-Type -AssemblyName Microsoft.VisualBasic
    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
}
if ($Proj -ne $Dest) {
    try {
        $mine = Built $Proj; $gone = 0; $sep = [IO.Path]::DirectorySeparatorChar
        $keep = @($Proj, $env:TOPG_PICKED) | Where-Object { $_ }
        foreach ($b in (Bases)) {
            foreach ($d in @(Get-ChildItem -LiteralPath $b -Directory -Filter 'TOP*G-Windows*' -ErrorAction SilentlyContinue)) {
                if (@($keep | Where-Object { ($_ + $sep).StartsWith($d.FullName + $sep, [StringComparison]::OrdinalIgnoreCase) })) { continue }
                $inner = @($d) + @(Get-ChildItem -LiteralPath $d.FullName -Directory -Filter 'TOP*G-Windows*' -ErrorAction SilentlyContinue)
                $found = @($inner | ForEach-Object { Join-Path $_.FullName 'TOP G' } | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'install\windows.ps1') })
                if (-not $found) { continue }                                         # TOP G를 푼 폴더가 아님
                if (@($found | Where-Object { (Built $_) -gt $mine })) { continue }   # 더 새 판이 들어 있음
                try { Recycle $d.FullName; $gone++ } catch { }
            }
        }
        if ($gone) { Write-Host "Moved ${gone} older unzipped folder(s) to the Recycle Bin." }
    } catch { }
}
if (-not $ok -and $FreshWsl) {
    # WSL2를 처음 켠 컴퓨터는 다시 시작해야 Docker가 켜짐. 다시 켜지면 TOP G가 저절로 열려서 나머지를 마저 함
    $ro = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce'
    if (-not (Test-Path $ro)) { New-Item -Path $ro -Force | Out-Null }
    Set-ItemProperty -Path $ro -Name 'TOP G' -Value "`"$AppExe`""
    Say 'This PC needs a restart. TOP G opens by itself after it starts again.'
    if ((Read-Host 'Restart now? (Y/N)') -match '^[yYㅛ]') { Restart-Computer }   # 열린 프로그램이 저장을 물을 수 있게 (-Force 없이)
    exit 0
}
Start-Process $AppExe
Say 'Setup is done. When the TOP G window opens, follow the first steps. You can close this window.'
