$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot

function Run([scriptblock]$cmd) {
    & $cmd
    if ($LASTEXITCODE -ne 0) { throw "Comando falhou: $LASTEXITCODE" }
}

# Detecta o JDK instalado, sem exigir JAVA_HOME quando java.exe aponta para o JDK.
$jdk = $env:JAVA_HOME
if (-not $jdk -or -not (Test-Path (Join-Path $jdk 'bin\jlink.exe'))) {
    $java = (Get-Command java.exe -ErrorAction Stop).Source
    $jdk = Split-Path -Parent (Split-Path -Parent $java)
}
if (-not (Test-Path (Join-Path $jdk 'bin\jlink.exe')) -or -not (Test-Path (Join-Path $jdk 'jmods'))) {
    throw 'JDK 21 completo nao encontrado. Configure JAVA_HOME para o Temurin 21 x64.'
}
$release = Get-Content (Join-Path $jdk 'release') -Raw
if ($release -notmatch '(?m)^JAVA_VERSION="21(?:\.|\")' -or $release -notmatch '(?m)^OS_ARCH="(?:x86_64|amd64)"') {
    throw 'O empacotamento exige JDK 21 x64.'
}
$env:JAVA_HOME = $jdk
Write-Host "JDK: $jdk"

Push-Location (Join-Path $root 'frontend')
try {
    if (Test-Path 'package-lock.json') { Run { npm ci } }
    else { Run { npm install } }
    Run { npm run build }
} finally { Pop-Location }

# Spring serve o React e as APIs na mesma origem, sem Vite em execucao.
$dist = Join-Path $root 'frontend\dist'
if (-not (Test-Path (Join-Path $dist 'index.html'))) { throw 'Build do React ausente.' }
$static = Join-Path $root 'backend\src\main\resources\static'
if (Test-Path $static) { Remove-Item -LiteralPath $static -Recurse -Force }
New-Item -ItemType Directory -Path $static -Force | Out-Null
Copy-Item -Path (Join-Path $dist '*') -Destination $static -Recurse -Force

# Nunca utilizar o banco DEV ou o banco real nos testes Maven.
$testHome = Join-Path ([System.IO.Path]::GetTempPath()) ('SoelBuild-' + [guid]::NewGuid())
$oldHome = $env:SOEL_HOME
$oldTraining = $env:SOEL_TRAINING
$oldStdin = $env:SOEL_DESKTOP_STDIN
$r2 = @(Get-ChildItem Env: | Where-Object { $_.Name -like 'SOEL_R2_*' })
Push-Location (Join-Path $root 'backend')
try {
    $env:SOEL_HOME = $testHome
    $env:SOEL_TRAINING = 'true'
    Remove-Item Env:SOEL_DESKTOP_STDIN -ErrorAction SilentlyContinue
    foreach ($entry in $r2) { Remove-Item "Env:$($entry.Name)" }
    Run { .\mvnw.cmd clean verify }
} finally {
    $env:SOEL_HOME = $oldHome
    $env:SOEL_TRAINING = $oldTraining
    $env:SOEL_DESKTOP_STDIN = $oldStdin
    foreach ($entry in $r2) { Set-Item "Env:$($entry.Name)" $entry.Value }
    Pop-Location
    if (Test-Path $testHome) { Remove-Item -LiteralPath $testHome -Recurse -Force -ErrorAction SilentlyContinue }
}

$resources = Join-Path $root 'desktop\resources'
$backend = Join-Path $resources 'backend'
New-Item -ItemType Directory -Path $backend -Force | Out-Null
$jar = Join-Path $root 'backend\target\soel-1.0.0.jar'
if (-not (Test-Path $jar)) { throw 'JAR nao encontrado.' }
Copy-Item -LiteralPath $jar -Destination (Join-Path $backend 'soel.jar') -Force

# Runtime Java local. Todos os modulos evitam omitir dependencias de JDBC/SSL/POI.
$runtime = Join-Path $resources 'runtime'
if (Test-Path $runtime) { Remove-Item -LiteralPath $runtime -Recurse -Force }
Run { & (Join-Path $jdk 'bin\jlink.exe') --module-path (Join-Path $jdk 'jmods') --add-modules ALL-MODULE-PATH --strip-debug --no-header-files --no-man-pages --output $runtime }
Run { & (Join-Path $runtime 'bin\java.exe') -version }
Write-Host 'Desktop preparado. Entre em desktop e execute npm start.'
