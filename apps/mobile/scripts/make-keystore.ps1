# 1tizim — Play Market yuklash kaliti (upload key) yaratish. Bir marta ishga tushiriladi (Play 5, 2026-12-15).
#
#   powershell -ExecutionPolicy Bypass -File apps\mobile\scripts\make-keystore.ps1
#
# - Kalit REPODAN TASHQARIDA yaratiladi (standart: D:\android-tools\keys\1tizim-upload.jks).
# - Parolni keytool o'zi so'raydi — uni faqat siz terminalda yozasiz; hech qayerga saqlanmaydi.
# - Mavjud kalit hech qachon ustidan yozilmaydi.
# - android\keystore.properties ga faqat kalit yo'li va nomi yoziladi (git'ga tushmaydi).
#
# MUHIM: kalit faylini va parolni ikki joyda zaxiralang (masalan, flesh va parol menejeri).
# Play App Signing yoqilgani uchun yo'qolsa Google orqali tiklash mumkin, lekin bu bir necha kun oladi.

param(
  [string]$KeystorePath = 'D:\android-tools\keys\1tizim-upload.jks',
  [string]$Alias = 'upload',
  [string]$JavaHome = 'D:\android-tools\jdk\jdk-21.0.13.1+2'
)
$ErrorActionPreference = 'Stop'

$keytool = Join-Path $JavaHome 'bin\keytool.exe'
if (-not (Test-Path $keytool)) { throw "keytool topilmadi: $keytool (JavaHome parametrini tekshiring)" }

if (Test-Path $KeystorePath) {
  Write-Host "Kalit allaqachon bor: $KeystorePath — ustidan yozilmaydi." -ForegroundColor Yellow
} else {
  New-Item -ItemType Directory -Force (Split-Path $KeystorePath) | Out-Null
  Write-Host "Kalit yaratiladi: $KeystorePath"
  Write-Host "keytool parolni ikki marta so'raydi (kamida 6 belgi). Parolni yozib qo'ying." -ForegroundColor Cyan
  & $keytool -genkeypair -v -storetype PKCS12 -keystore $KeystorePath -alias $Alias `
    -keyalg RSA -keysize 2048 -validity 10000 `
    -dname 'CN=1tizim, O=Edu Works, L=Tashkent, C=UZ'
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $KeystorePath)) { throw 'Kalit yaratilmadi' }
}

$props = Join-Path $PSScriptRoot '..\android\keystore.properties'
@(
  '# Release imzosi: kalit yo''li va nomi. Parol bu yerda YO''Q (build-aab.ps1 so''raydi). Git''ga tushmaydi.'
  "storeFile=$($KeystorePath -replace '\\', '/')"
  "keyAlias=$Alias"
) | Set-Content -Encoding utf8 $props
Write-Host "Yozildi: android\keystore.properties" -ForegroundColor Green

Write-Host ''
Write-Host 'Kalitning SHA-1 va SHA-256 izi (Firebase va Play Console uchun kerak bo''ladi):'
& $keytool -list -v -keystore $KeystorePath -alias $Alias | Select-String 'SHA1:|SHA256:'
Write-Host ''
Write-Host "Endi kalit faylini zaxiralang: $KeystorePath" -ForegroundColor Yellow
