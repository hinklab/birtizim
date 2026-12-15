# 1tizim — Play Market uchun imzolangan AAB yig'ish (Play 9, 2026-12-15).
#
#   powershell -ExecutionPolicy Bypass -File apps\mobile\scripts\build-aab.ps1
#
# Oldin bir marta: scripts\make-keystore.ps1 (kalit). Parolni skript so'raydi — faqat shu yig'ish davomida
# muhit o'zgaruvchisida turadi, keyin o'chiriladi; diskka va git'ga yozilmaydi.
# Har yangi yuklashda android\app\build.gradle dagi versionCode bittaga oshiriladi (Play bir xil raqamni qabul qilmaydi).

param(
  [string]$JavaHome = 'D:\android-tools\jdk\jdk-21.0.13.1+2',
  [string]$AndroidSdk = 'D:\android-tools\sdk'
)
$ErrorActionPreference = 'Stop'
$mobile = Resolve-Path (Join-Path $PSScriptRoot '..')
$android = Join-Path $mobile 'android'

$props = Join-Path $android 'keystore.properties'
if (-not (Test-Path $props)) { throw 'android\keystore.properties yo''q — avval scripts\make-keystore.ps1 ni ishga tushiring' }
$storeLine = Get-Content $props | Where-Object { $_ -like 'storeFile=*' } | Select-Object -First 1
$storeFile = ($storeLine -replace '^storeFile=', '')
if (-not $storeFile -or -not (Test-Path $storeFile)) { throw "Kalit fayli topilmadi: $storeFile" }

$version = (Select-String -Path (Join-Path $android 'app\build.gradle') -Pattern 'versionCode\s+(\d+)').Matches[0].Groups[1].Value
Write-Host "Yig'iladi: com.onetizim.app, versionCode $version"

$secure = Read-Host 'Kalit paroli' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:ONETIZIM_KEYSTORE_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
  $env:JAVA_HOME = $JavaHome
  $env:ANDROID_HOME = $AndroidSdk
  $env:Path = "$JavaHome\bin;$env:Path"

  Push-Location $mobile
  try {
    # Capacitor sozlamasini (www.1tzm.com) Android loyihasiga ko'chirish
    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'cap sync xato' }
    Push-Location $android
    try {
      .\gradlew.bat bundleRelease
      if ($LASTEXITCODE -ne 0) { throw 'Gradle yig''ishida xato' }
    } finally { Pop-Location }
  } finally { Pop-Location }
} finally {
  Remove-Item Env:ONETIZIM_KEYSTORE_PASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

$aab = Join-Path $android 'app\build\outputs\bundle\release\app-release.aab'
if (-not (Test-Path $aab)) { throw 'AAB topilmadi' }
$out = Join-Path $mobile "store\1tizim-v$version.aab"
Copy-Item $aab $out -Force
Write-Host ''
Write-Host "Tayyor: $out ($([math]::Round((Get-Item $out).Length / 1MB, 1)) MB)" -ForegroundColor Green
Write-Host 'Play Console -> Testing -> Internal testing -> Create new release -> shu faylni yuklang.'
