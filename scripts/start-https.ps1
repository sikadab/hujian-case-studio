# 启动 https 版服务。
#
# 为什么要有这个：Service Worker 和「装成 App」都要求安全上下文。
# http://localhost 算，http://192.168.x.x 不算；换成 https 之后局域网地址也算，
# 手机连同一个 WiFi 打开就能装成 App。
#
# 证书没有时会先调 make-cert.ps1 生成一次（需要 PowerShell 7）。

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$certPath = Join-Path $root '.certs\hujian-cert.pem'
$keyPath = Join-Path $root '.certs\hujian-key.pem'

if (-not (Test-Path $certPath) -or -not (Test-Path $keyPath)) {
  Write-Host ''
  Write-Host '  还没有证书，先生成一次。' -ForegroundColor Cyan
  & (Join-Path $PSScriptRoot 'make-cert.ps1')
}

Set-Location $root
$env:HJ_HTTPS = '1'
node server.mjs
