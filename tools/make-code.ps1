# ============================================================================
#  LazyPoe2 - donor code generator (AUTHOR'S TOOL)
#  Reads the secret key from src-tauri\supporter.key (never published).
#  Usage:  tools\make-code.ps1 "name or e-mail used for the donation"
# ============================================================================
param([string]$NameOrEmail)

$keyFile = Join-Path $PSScriptRoot '..\src-tauri\supporter.key'
if (-not (Test-Path $keyFile)) { Write-Host "Key not found: $keyFile"; exit 1 }
$SecretKey = (Get-Content $keyFile -Raw).Trim()
$Alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

if (-not $NameOrEmail) { $NameOrEmail = Read-Host "Name or e-mail used for the donation" }
if ([string]::IsNullOrWhiteSpace($NameOrEmail)) { Write-Host "Nothing entered."; exit 1 }

$normalized = [regex]::Replace($NameOrEmail.Trim().ToLowerInvariant(), '\s+', ' ')
$hmac = New-Object System.Security.Cryptography.HMACSHA256 (, [Convert]::FromBase64String($SecretKey))
$mac = $hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("LazyPoe2-supporter-v1:" + $normalized))

$sb = New-Object System.Text.StringBuilder
$buffer = 0; $bits = 0
for ($i = 0; $i -lt 10; $i++) {
    $buffer = (($buffer -shl 8) -bor $mac[$i]) -band 0xFFFF
    $bits += 8
    while ($bits -ge 5) {
        [void]$sb.Append($Alphabet[($buffer -shr ($bits - 5)) -band 31])
        $bits -= 5
    }
}
$c = $sb.ToString()
$code = '{0}-{1}-{2}-{3}' -f $c.Substring(0, 4), $c.Substring(4, 4), $c.Substring(8, 4), $c.Substring(12, 4)

Write-Host ""
Write-Host "  Donor: $normalized"
Write-Host "  Code : $code" -ForegroundColor Green
try { Set-Clipboard -Value $code; Write-Host "  (copied to the clipboard)" -ForegroundColor DarkGray } catch { }
Write-Host ""
