# 生成本机开发用的自签名证书（PEM 格式）。
#
# 为什么需要它：Service Worker 和「装成 App」都要求「安全上下文」。
# http://localhost 算安全上下文，但 http://192.168.x.x 不算 —— 手机连局域网
# 打开时就装不了 App。换成 https:// 之后局域网地址也算，装 App 才能用。
#
# 用法（在项目根目录）：
#   pwsh -File scripts\make-cert.ps1            生成证书，并写进「受信任的根」（会弹一次确认）
#   pwsh -File scripts\make-cert.ps1 -NoTrust   只生成，不动证书存储
#   pwsh -File scripts\make-cert.ps1 -Force     强制重新生成（换了网络、IP 变了要跑一次）
#
# 生成物都在 .certs/（已写进 .gitignore，含私钥，不要提交）：
#   hujian-cert.pem   证书
#   hujian-key.pem    私钥
#   san.txt           生成时覆盖的地址，用来判断要不要重建

param(
  [switch]$Force,
  [switch]$NoTrust
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$dir = Join-Path $root '.certs'
$certPath = Join-Path $dir 'hujian-cert.pem'
$keyPath = Join-Path $dir 'hujian-key.pem'
$sanPath = Join-Path $dir 'san.txt'

New-Item -ItemType Directory -Force -Path $dir | Out-Null

# 当前机器的局域网 IPv4（排除回环和 169.254 自动地址）
$ips = [System.Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces() |
  Where-Object { $_.OperationalStatus -eq 'Up' -and $_.NetworkInterfaceType -ne 'Loopback' } |
  ForEach-Object { $_.GetIPProperties().UnicastAddresses } |
  Where-Object { $_.Address.AddressFamily -eq 'InterNetwork' } |
  ForEach-Object { $_.Address.ToString() } |
  Where-Object { $_ -notlike '169.254.*' } |
  Sort-Object -Unique

$sanLine = 'localhost,127.0.0.1' + $(if ($ips) { ',' + ($ips -join ',') } else { '' })
$extText = '2.5.29.17={text}DNS=localhost&IPAddress=127.0.0.1' + $(if ($ips) { ($ips | ForEach-Object { "&IPAddress=$_" }) -join '' } else { '' })

$reuse = (-not $Force) -and (Test-Path $certPath) -and (Test-Path $keyPath) -and (Test-Path $sanPath) -and ((Get-Content $sanPath -Raw).Trim() -eq $sanLine)
if ($reuse) {
  Write-Host ''
  Write-Host '  证书已存在，覆盖的地址没变，直接复用：' -ForegroundColor Green
  Write-Host "  $certPath"
  Write-Host ''
  Write-Host '  要强制重建：pwsh -File scripts\make-cert.ps1 -Force'
  Write-Host ''
  exit 0
}

Write-Host ''
Write-Host '  正在生成证书，覆盖地址：' -ForegroundColor Cyan
Write-Host "  $sanLine"
Write-Host ''

# 先清掉上一次生成、可能残留的同名证书，免得证书存储里堆一串
Get-ChildItem 'Cert:\CurrentUser\My' |
  Where-Object { $_.FriendlyName -eq 'hujian-local' } |
  ForEach-Object { Remove-Item $_.PSPath -Force }

$cert = New-SelfSignedCertificate `
  -Subject 'CN=hujian-local' `
  -TextExtension @($extText) `
  -CertStoreLocation 'Cert:\CurrentUser\My' `
  -NotAfter (Get-Date).AddYears(2) `
  -KeyAlgorithm RSA `
  -KeyLength 2048 `
  -FriendlyName 'hujian-local'

$rsa = [System.Security.Cryptography.X509Certificates.RSACertificateExtensions]::GetRSAPrivateKey($cert)
if (-not $rsa) { throw '拿不到私钥，证书没生成成功' }

$utf8 = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($keyPath, $rsa.ExportPkcs8PrivateKeyPem(), $utf8)

$b64 = [Convert]::ToBase64String($cert.RawData, [System.Base64FormattingOptions]::InsertLineBreaks)
$certPem = "-----BEGIN CERTIFICATE-----`r`n$b64`r`n-----END CERTIFICATE-----`r`n"
[System.IO.File]::WriteAllText($certPath, $certPem, $utf8)
[System.IO.File]::WriteAllText($sanPath, $sanLine, $utf8)

if ($NoTrust) {
  Write-Host '  已生成，但没写进证书存储（-NoTrust）。浏览器会提示「不安全」，' -ForegroundColor Yellow
  Write-Host '  点「继续前往」也能用，但 Service Worker 不会生效，App 装不上。' -ForegroundColor Yellow
} else {
  $store = New-Object System.Security.Cryptography.X509Certificates.X509Store('Root', 'CurrentUser')
  $store.Open([System.Security.Cryptography.X509Certificates.OpenFlags]::ReadWrite)
  $store.Add($cert)
  $store.Close()
  Write-Host '  已写进「当前用户的受信任根证书」，本机浏览器会直接认。' -ForegroundColor Green
}

Write-Host ''
Write-Host '  下一步：' -ForegroundColor Cyan
Write-Host '    1) 启动 https 服务：pwsh -File scripts\start-https.ps1'
Write-Host '       或双击 启动-HTTPS.cmd'
Write-Host '    2) 电脑上打开 https://127.0.0.1:4174，或手机打开 https://<局域网IP>:4174'
Write-Host ''
Write-Host '  换网络后 IP 变了，重跑本脚本（不加 -Force 也会自动重建）。'
Write-Host ''
