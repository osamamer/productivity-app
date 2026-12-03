# Builds the unpacked backend, both web bundles, Java 21 and the Firefox add-on.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$desktop = Split-Path -Parent $PSScriptRoot
$root = Split-Path -Parent $desktop
$resources = Join-Path $desktop 'resources'
$jdk = if ($env:DESKTOP_JDK_HOME) { $env:DESKTOP_JDK_HOME } else { $env:JAVA_HOME }
if (!$jdk -or !(Test-Path (Join-Path $jdk 'jmods'))) {
    throw 'A full x64 Java 21 JDK with jmods is required.'
}
$env:JAVA_HOME = $jdk
$cloudOrigin = if ($env:DESKTOP_CLOUD_ORIGIN) { $env:DESKTOP_CLOUD_ORIGIN } else { 'https://claritard.com' }
$cloudWebSocket = $cloudOrigin -replace '^https://', 'wss://'

& mvn -B -ntp -f (Join-Path $root 'backend/pom.xml') -Pdesktop-windows clean package '-DskipTests'
$backendJar = @(Get-ChildItem (Join-Path $root 'backend/target/productivity-app-*.jar'))
if ($backendJar.Count -ne 1) { throw 'Expected exactly one repackaged backend JAR.' }
$backend = Join-Path $resources 'backend'
Remove-Item -LiteralPath $backend -Recurse -Force -ErrorAction SilentlyContinue
[System.IO.Compression.ZipFile]::ExtractToDirectory($backendJar[0].FullName, $backend)

Push-Location (Join-Path $root 'frontend/react')
try {
    & npx --no-install tsc -b
    $env:VITE_API_URL = 'http://127.0.0.1:47830'
    $env:VITE_WS_URL = 'ws://127.0.0.1:47830/ws'
    & npx --no-install vite build --mode production --outDir (Join-Path $resources 'frontend') --emptyOutDir
    $env:VITE_API_URL = $cloudOrigin
    $env:VITE_WS_URL = $cloudWebSocket + '/ws'
    $env:VITE_KEYCLOAK_URL = $cloudOrigin + '/auth'
    & npx --no-install vite build --mode production --outDir (Join-Path $resources 'cloud-frontend') --emptyOutDir
} finally {
    Pop-Location
}
Remove-Item -LiteralPath (Join-Path $resources 'cloud-frontend/audio') -Recurse -Force -ErrorAction SilentlyContinue

$jre = Join-Path $resources 'jre'
Remove-Item -LiteralPath $jre -Recurse -Force -ErrorAction SilentlyContinue
$modules = 'java.base,java.compiler,java.desktop,java.instrument,java.management,java.naming,java.net.http,java.prefs,java.scripting,java.security.jgss,java.security.sasl,java.sql,java.transaction.xa,java.xml,jdk.crypto.ec,jdk.management,jdk.naming.dns,jdk.unsupported,jdk.zipfs'
& (Join-Path $jdk 'bin/jlink.exe') --module-path (Join-Path $jdk 'jmods') --add-modules $modules --strip-debug --no-header-files --no-man-pages '--compress=zip-6' --output $jre

$extensionDir = Join-Path $resources 'firefox-extension'
New-Item -ItemType Directory -Force -Path $extensionDir | Out-Null
$xpi = Join-Path $extensionDir 'claritard-url-gate.xpi'
Remove-Item -LiteralPath $xpi -Force -ErrorAction SilentlyContinue
[System.IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $desktop 'firefox-extension'), $xpi)
