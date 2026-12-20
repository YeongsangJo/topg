# TOP G 설치 (Windows): 'TOP G Setup.bat'을 더블클릭하면 이 스크립트가 돌아요.
# 하는 일: TOP G 앱을 %LOCALAPPDATA%\Programs\TOP G 에 두기 (두뇌·Python·bash가 앱 안에 다 들어 있음. Docker·WSL·다시 시작 필요 없음)
#          → Obsidian 설치(없을 때만) → TOP G 기억을 Obsidian 보관함으로 등록 → 바로가기 → 열기
# 다시 실행해도 괜찮아요: 기억(vault)·대화(data)·설정(.env)은 그대로 두고 프로그램만 새로 바꿔요. 예전 Docker 판에서 올려도 같아요 (AI 로그인만 한 번 다시).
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
$Utf8 = New-Object System.Text.UTF8Encoding $false            # BOM 없이
function Say($t) { Write-Host "`n$t" -ForegroundColor Cyan }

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

$AppDir = Join-Path $env:LOCALAPPDATA 'Programs\TOP G'
$AppExe = Join-Path $AppDir 'TOP G.exe'
$New = Join-Path $Proj 'windows-app'
if (-not (Test-Path -LiteralPath (Join-Path $New 'runtime\python\python.exe'))) { Write-Host "`nThe download looks damaged. Please download TOP G again." -ForegroundColor Yellow; exit 1 }
if (-not [Environment]::Is64BitOperatingSystem) { Write-Host "`nTOP G needs 64-bit Windows 10 (22H2) or 11." -ForegroundColor Yellow; exit 1 }
$free = (Get-PSDrive ($env:LOCALAPPDATA.Substring(0, 1))).Free
if ($free -and $free -lt 5GB) { Write-Host ("Only {0:N0} GB of disk space is free. 5 GB or more is recommended." -f ($free / 1GB)) -ForegroundColor Yellow }

Say '1/5 Installing the TOP G app (everything it needs is inside; no Docker)'
Get-Process -Name 'TOP G' -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() | Out-Null }   # 다시 설치할 때: 켜져 있는 앱은 닫고 새 판으로
for ($i = 0; $i -lt 24 -and (Get-Process -Name 'TOP G' -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
Get-Process -Name 'TOP G' -ErrorAction SilentlyContinue | Stop-Process -Force   # 안 닫히면 강제로 (두뇌는 앱이 꺼지면 Windows가 같이 끔)
Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($AppDir + '\', [StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force -ErrorAction SilentlyContinue
Get-Process -Name 'whisper-server' -ErrorAction SilentlyContinue | Where-Object { $_.Path -like (Join-Path $env:LOCALAPPDATA 'TOP G\*') } | Stop-Process -Force   # 앱이 켜 둔 받아쓰기 엔진도
Start-Sleep 1
New-Item -ItemType Directory -Force -Path $AppDir, $Dest | Out-Null
foreach ($d in 'vault', 'data', 'trash', 'connect', 'share') { New-Item -ItemType Directory -Force -Path (Join-Path $Dest $d) | Out-Null }
robocopy $New $AppDir /MIR /MT:8 /R:3 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Null
if ($LASTEXITCODE -ge 8) { Write-Host "`nCould not copy the app to $AppDir. Close TOP G, then run setup again." -ForegroundColor Yellow; exit 1 }
Get-ChildItem -LiteralPath $AppDir -File | Unblock-File   # 인터넷에서 받은 표시를 지움 (열 때마다 'PC 보호' 창이 뜨지 않게)
Get-ChildItem -LiteralPath (Join-Path $AppDir 'runtime'), (Join-Path $AppDir 'program') -Recurse -File -Include *.exe, *.dll, *.pyd, *.ps1, *.cmd | Unblock-File

# 예전 Docker 판에서 올리는 PC: 그 판의 컨테이너를 멈춤 (Docker가 켜져 있을 때만. Docker 프로그램 자체는 건드리지 않음)
$OldCompose = Join-Path $Dest 'compose.yaml'
if ((Test-Path -LiteralPath $OldCompose) -and (Select-String -LiteralPath $OldCompose -Pattern 'topg-rise' -Quiet)) {
    $dk = Join-Path $env:ProgramFiles 'Docker\Docker\resources\bin\docker.exe'
    if ((Test-Path $dk) -and (Get-Process 'com.docker.backend' -ErrorAction SilentlyContinue)) {
        $ErrorActionPreference = 'Continue'
        foreach ($c in 'topg', 'topg-desktop', 'topg-gate') { & $dk update --restart=no $c *> $null; & $dk stop -t 2 $c *> $null }
        $ErrorActionPreference = 'Stop'
    }
    Write-Host 'TOP G no longer uses Docker. Your chats and memory stay. Sign in to each AI once more when TOP G opens.'
}

Say '2/5 Obsidian (shows the memory as a graph of linked notes)'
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

Say '3/5 Adding the TOP G memory to Obsidian as a vault'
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

Say '4/5 Settings'
$EnvFile = Join-Path $Dest '.env'
if (-not (Test-Path $EnvFile)) {
    function Busy($p) { [bool](Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue) }
    while (Busy ([int]$Port)) { $Port = [string]([int]$Port + 1) }   # 다른 프로그램이 쓰는 포트면 다음 빈 포트로
    $text = "RISE_PORT=$Port`nRISE_OBSIDIAN_ID=$VaultId`n"
    [IO.File]::WriteAllText($EnvFile, $text, $Utf8)
}

$m = Select-String -Path $EnvFile -Pattern '^RISE_PORT=(\d+)' -ErrorAction SilentlyContinue | Select-Object -First 1
if ($m) { $Port = $m.Matches[0].Groups[1].Value }   # 다시 설치할 때는 처음 고른 포트 그대로
Say '5/5 What the app window and voice typing need (WebView2, Visual C++ runtime)'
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
# 음성 받아쓰기 엔진(whisper.cpp, x64)이 쓰는 Microsoft Visual C++ 런타임 (14.40 이상: 그 아래 판에서는 엔진이 멈춤). 없을 때만 관리자 창이 한 번 뜸.
# [아니요]를 눌러도 설치는 계속: 음성 입력만 안 됨
$vcOk = $true
foreach ($f in 'vcruntime140.dll', 'vcruntime140_1.dll', 'msvcp140.dll') {
    $v = (Get-Item (Join-Path $env:WINDIR "System32\$f") -ErrorAction SilentlyContinue).VersionInfo
    if (-not $v -or $v.FileMajorPart -lt 14 -or ($v.FileMajorPart -eq 14 -and $v.FileMinorPart -lt 40)) { $vcOk = $false }
}
if (-not $vcOk) {
    Write-Host 'Windows may ask for permission once, for the Microsoft Visual C++ runtime (voice typing). You can click No; only voice typing needs it.'
    try {
        $vi = Join-Path $env:TEMP 'vc_redist.exe'
        Invoke-WebRequest 'https://aka.ms/vc14/vc_redist.x64.exe' -OutFile $vi -UseBasicParsing
        Start-Process $vi -ArgumentList '/install', '/quiet', '/norestart' -Verb RunAs -Wait
        Remove-Item $vi -ErrorAction SilentlyContinue
    } catch { Write-Host 'Skipped the Visual C++ runtime. Everything works except voice typing. Run this setup again later to add it.' }
}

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
Start-Process $AppExe
Say 'Setup is done. When the TOP G window opens, follow the first steps. You can close this window.'
