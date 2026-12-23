# TOP G one-line install for Windows. Paste in PowerShell:
#   irm https://raw.githubusercontent.com/YeongsangJo/topg/main/install/install.ps1 | iex
# Downloads the latest TOP-G-Windows.zip from this repository's GitHub Releases into a temporary folder, unzips it and runs
# the setup inside (install\windows.ps1), the same as unzipping and double-clicking TOP G Setup.bat. Deletes the temporary
# folder afterwards. ASCII only: Windows PowerShell 5.1 may read a downloaded script in the wrong encoding.
# Under iex, 'exit' would close the user's PowerShell window, so everything runs in a script block and ends with 'return'.
& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'   # the Windows PowerShell progress bar slows downloads a lot
    $Repo = if ($env:TOPG_REPO) { $env:TOPG_REPO } else { 'YeongsangJo/topg' }
    $Url = if ($env:TOPG_ZIP_URL) { $env:TOPG_ZIP_URL } else { "https://github.com/$Repo/releases/latest/download/TOP-G-Windows.zip" }

    if ($env:OS -ne 'Windows_NT') { Write-Host 'This installer is for Windows. On a Mac, use the Terminal line from the README.' -ForegroundColor Yellow; return }
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch { }   # Windows PowerShell 5.1: GitHub needs TLS 1.2

    $Tmp = Join-Path ([IO.Path]::GetTempPath()) ('topg-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory -Path $Tmp | Out-Null
    try {
        Write-Host "`nDownloading TOP G" -ForegroundColor Cyan
        $Zip = Join-Path $Tmp 'TOP-G-Windows.zip'
        $curl = Get-Command curl.exe -ErrorAction SilentlyContinue   # curl ships with Windows 10/11: fast, shows progress
        if ($curl) {
            & $curl.Source -fL --retry 3 --retry-delay 3 --progress-bar -o $Zip $Url
            if ($LASTEXITCODE -ne 0) { Write-Host "`nDownload failed. Check the internet connection and paste the line again." -ForegroundColor Yellow; return }
        } else {
            try { Invoke-WebRequest $Url -OutFile $Zip -UseBasicParsing } catch { Write-Host "`nDownload failed. Check the internet connection and paste the line again." -ForegroundColor Yellow; return }
        }
        Write-Host 'Unpacking...'
        $tar = Join-Path $env:SystemRoot 'System32\tar.exe'   # in Windows 10/11; far faster than .NET for many files
        $Out = Join-Path $Tmp 'a'; New-Item -ItemType Directory -Path $Out | Out-Null
        $done = $false
        if (Test-Path $tar) { & $tar -xf $Zip -C $Out; $done = $LASTEXITCODE -eq 0 }
        if (-not $done) {   # tar stops at a file this account may not create (a link, without administrator rights): unpack once more with .NET
            Write-Host 'Unpacking another way. This takes a few minutes...'
            Remove-Item -LiteralPath $Out -Recurse -Force -ErrorAction SilentlyContinue
            $Out = Join-Path $Tmp 'b'
            try { Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($Zip, $Out) } catch { Write-Host "`nCould not unpack the download: $($_.Exception.Message)`nPlease paste the line again." -ForegroundColor Yellow; return }
        }
        Remove-Item -LiteralPath $Zip -Force
        $Setup = Get-ChildItem -LiteralPath $Out -Recurse -Filter 'windows.ps1' -ErrorAction SilentlyContinue |
            Where-Object { $_.Directory.Name -eq 'install' -and $_.Directory.Parent.Name -eq 'TOP G' } | Select-Object -First 1
        if (-not $Setup) { Write-Host "`nThe download looks damaged. Please paste the line again." -ForegroundColor Yellow; return }
        # remove the 'downloaded from the internet' mark so setup does not warn on every file
        Unblock-File -LiteralPath $Setup.FullName -ErrorAction SilentlyContinue
        $env:TOPG_PICKED = '1'   # this download is the newest: do not look for older unzipped copies
        & powershell -NoProfile -ExecutionPolicy Bypass -File $Setup.FullName
    } finally {
        Remove-Item -LiteralPath $Tmp -Recurse -Force -ErrorAction SilentlyContinue   # setup has already copied everything to %USERPROFILE%\TOP G
        Remove-Item Env:\TOPG_PICKED -ErrorAction SilentlyContinue
    }
}
