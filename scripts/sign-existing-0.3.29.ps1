# Sign the already-built 0.3.29 installer; no compilation or publication.
# Run personally in a fresh PowerShell console. Never enable transcription.
$ErrorActionPreference = 'Stop'
$root = 'C:\Apps\OverlayPoe2'
$setup = Join-Path $root 'src-tauri\target\release\bundle\nsis\LazyPoe2_0.3.29_x64-setup.exe'
$keyPath = Join-Path $env:USERPROFILE '.tauri\lazypoe2-updater.key'
$expected = '0F182E2F995C2A0F7B9F301F814681A389857056E8630B9323CC9CD2010E14F6'
if ((Get-FileHash -LiteralPath $setup).Hash -ne $expected) { throw 'Installer hash changed; stop for review.' }
if (-not (Test-Path -LiteralPath $keyPath)) { throw 'Configured signing key is missing.' }
Write-Host 'Local signature only. Enter the known updater-key password; no guessing. Cancel with Ctrl+C.'
$secure = Read-Host 'Updater key password (masked)' -AsSecureString
if ($secure.Length -eq 0) { $secure.Dispose(); throw 'No password supplied. Stopped without trying an empty password.' }
$ptr = [IntPtr]::Zero
$child = $null
try {
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $start = New-Object Diagnostics.ProcessStartInfo
    $start.FileName = (Get-Command node.exe).Source
    $start.Arguments = '"' + (Join-Path $root 'node_modules\@tauri-apps\cli\tauri.js') + '" signer sign --private-key-path "' + $keyPath + '" --app-version 0.3.29 "' + $setup + '"'
    $start.WorkingDirectory = $root
    $start.UseShellExecute = $false
    $start.CreateNoWindow = $true
    $start.RedirectStandardOutput = $true
    $start.RedirectStandardError = $true
    # Password exists only in this child's environment, never command-line/history/file.
    $start.EnvironmentVariables.Remove('TAURI_SIGNING_PRIVATE_KEY')
    $start.EnvironmentVariables['TAURI_SIGNING_PRIVATE_KEY_PASSWORD'] = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    $child = New-Object Diagnostics.Process
    $child.StartInfo = $start
    [void]$child.Start()
    $start.EnvironmentVariables.Remove('TAURI_SIGNING_PRIVATE_KEY_PASSWORD')
    $stdoutTask = $child.StandardOutput.ReadToEndAsync()
    $stderrTask = $child.StandardError.ReadToEndAsync()
    if (-not $child.WaitForExit(120000)) { $child.Kill(); throw 'Signing timed out; no retry performed.' }
    # Do not print or persist signer output, even on error.
    if ($child.ExitCode -ne 0) { throw 'Signing failed. No retry performed; consult the maintainer without sharing secrets.' }
    if (-not (Test-Path -LiteralPath "$setup.sig")) { throw 'Signature file missing.' }
    if ((Get-FileHash -LiteralPath $setup).Hash -ne $expected) { throw 'Installer changed during signing.' }
    $signature = [IO.File]::ReadAllText("$setup.sig").Trim()
    if (-not $signature) { throw 'Empty signature; metadata not created.' }
    $metadata = @{
        version = '0.3.29'
        notes = [IO.File]::ReadAllText((Join-Path $root 'RELEASE-NOTES.md')).Trim()
        pub_date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
        platforms = @{ 'windows-x86_64' = @{ signature = $signature; url = 'https://github.com/andyanthoine/LazyPoe2/releases/download/v0.3.29/LazyPoe2_0.3.29_x64-setup.exe' } }
    } | ConvertTo-Json -Depth 5
    # Candidate manifest only. Never overwrite an old latest.json automatically.
    [IO.File]::WriteAllText((Join-Path (Split-Path $setup) 'latest-0.3.29.candidate.json'), $metadata, (New-Object Text.UTF8Encoding $false))
    Write-Host 'Signature and latest-0.3.29.candidate.json created locally. Manager must verify them before publication.'
} finally {
    if ($ptr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
    $secure.Dispose()
    if ($child) { if (-not $child.HasExited) { $child.Kill() }; $child.Dispose() }
}
