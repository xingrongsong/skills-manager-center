param(
  [string]$Version = "1.0.0",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$releaseRoot = Join-Path $root "release"
$portableDir = Join-Path $releaseRoot "SkillsCenter-win32-x64"
$buildDir = Join-Path $root "build"
$stagerDir = Join-Path $releaseRoot "_stage"
$payloadZip = Join-Path $buildDir "payload.zip"
$launcherSource = Join-Path $PSScriptRoot "launcher.cs"
$launcherOutput = Join-Path $releaseRoot "SkillsCenter-$Version-win-x64.exe"
$launcherResourceScript = Join-Path $buildDir "launcher.rc"
$launcherResource = Join-Path $buildDir "launcher.res"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$rceditCandidates = @(
  (Join-Path $PSScriptRoot "tools\rcedit.exe"),
  (Join-Path $root "node_modules\rcedit\bin\rcedit.exe"),
  "C:\Users\Admin\Desktop\zhuocong001\zhuocong\app\node_modules\electron-winstaller\vendor\rcedit.exe"
)

if (-not $releaseRoot.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Release directory is outside the project workspace."
}
if (Test-Path -LiteralPath $releaseRoot) {
  $resolvedRelease = (Resolve-Path -LiteralPath $releaseRoot).Path
  if (-not $resolvedRelease.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)) {
    throw "Refusing to clean a release directory outside the project workspace."
  }
  Remove-Item -LiteralPath $resolvedRelease -Recurse -Force
}

[System.IO.Directory]::CreateDirectory($releaseRoot) | Out-Null
[System.IO.Directory]::CreateDirectory($buildDir) | Out-Null
[System.IO.Directory]::CreateDirectory($portableDir) | Out-Null

if ($SkipBuild) {
  if (-not (Test-Path -LiteralPath (Join-Path $root "dist\index.html"))) {
    throw "Renderer build not found. Run npm run build before using -SkipBuild."
  }
  Write-Output "[1/6] Using existing renderer build..."
} else {
  Write-Output "[1/6] Building renderer..."
  Push-Location $root
  try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "Vite build failed." }
  } finally {
    Pop-Location
  }
}

Write-Output "[2/6] Generating application icons..."
& (Join-Path $PSScriptRoot "make-icon.ps1") -OutputDirectory $buildDir
$iconPath = Join-Path $buildDir "icon.ico"

Write-Output "[3/6] Copying Electron runtime and production application..."
$electronDist = Join-Path $root "node_modules\electron\dist"
Copy-Item -Path (Join-Path $electronDist "*") -Destination $portableDir -Recurse -Force
$runtimeExe = Join-Path $portableDir "electron.exe"
$brandedExe = Join-Path $portableDir "SkillsCenter.exe"
if (-not (Test-Path -LiteralPath $runtimeExe)) {
  throw "Electron runtime not found at $runtimeExe"
}
Rename-Item -LiteralPath $runtimeExe -NewName "SkillsCenter.exe"

$appDir = Join-Path $portableDir "resources\app"
[System.IO.Directory]::CreateDirectory($appDir) | Out-Null
$productionPackage = @{
  name = "skills-center"
  productName = "Skills Center"
  version = $Version
  private = $true
  description = "本地 Agent Skills 发现、读取与分配管理中心"
  main = "electron/main.cjs"
} | ConvertTo-Json -Depth 5
[System.IO.File]::WriteAllText((Join-Path $appDir "package.json"), $productionPackage, (New-Object System.Text.UTF8Encoding($false)))
Copy-Item -LiteralPath (Join-Path $root "dist") -Destination $appDir -Recurse -Force
Copy-Item -LiteralPath (Join-Path $root "electron") -Destination $appDir -Recurse -Force
$yamlDestination = Join-Path $appDir "node_modules\yaml"
[System.IO.Directory]::CreateDirectory((Split-Path $yamlDestination -Parent)) | Out-Null
Copy-Item -LiteralPath (Join-Path $root "node_modules\yaml") -Destination $yamlDestination -Recurse -Force

$rcedit = $rceditCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $rcedit) {
  throw "rcedit.exe was not found. Branding the executable requires rcedit."
}

Write-Output "[4/6] Branding executable metadata and icon..."
& $rcedit $brandedExe --set-icon $iconPath --set-file-version "$Version.0" --set-product-version "$Version.0" --set-version-string "FileDescription" "Skills Center - 本地技能管理中心" --set-version-string "ProductName" "Skills Center" --set-version-string "CompanyName" "Skills Center" --set-version-string "OriginalFilename" "SkillsCenter.exe" --set-version-string "InternalName" "SkillsCenter"
if ($LASTEXITCODE -ne 0) { throw "rcedit failed while branding the app executable." }

Write-Output "[5/6] Creating compressed portable payload..."
Add-Type -AssemblyName System.IO.Compression.FileSystem
if (Test-Path -LiteralPath $payloadZip) {
  Remove-Item -LiteralPath $payloadZip -Force
}
[System.IO.Compression.ZipFile]::CreateFromDirectory(
  $portableDir,
  $payloadZip,
  [System.IO.Compression.CompressionLevel]::Optimal,
  $false
)

Write-Output "[6/6] Building single-file launcher executable..."
if (-not (Test-Path -LiteralPath $csc)) {
  throw "C# compiler not found at $csc"
}
$rc = Get-ChildItem (Join-Path ${env:ProgramFiles(x86)} "Windows Kits\10\bin") -Recurse -Filter "rc.exe" -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match "\\x64\\rc\.exe$" } |
  Sort-Object FullName -Descending |
  Select-Object -First 1 -ExpandProperty FullName
if (-not $rc) {
  throw "Windows Resource Compiler (rc.exe) was not found."
}

$versionParts = ($Version -split "\.") + @("0", "0", "0", "0")
$versionTuple = "$($versionParts[0]),$($versionParts[1]),$($versionParts[2]),$($versionParts[3])"
$versionText = "$($versionParts[0]).$($versionParts[1]).$($versionParts[2]).$($versionParts[3])"
$iconRcPath = $iconPath.Replace("\", "/")
$launcherResourceContent = @"
#pragma code_page(65001)
101 ICON "$iconRcPath"
1 VERSIONINFO
FILEVERSION $versionTuple
PRODUCTVERSION $versionTuple
FILEOS 0x40004L
FILETYPE 0x1L
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "080404B0"
    BEGIN
      VALUE "CompanyName", "Skills Center"
      VALUE "FileDescription", "Skills Center 便携版"
      VALUE "FileVersion", "$versionText"
      VALUE "InternalName", "SkillsCenter"
      VALUE "OriginalFilename", "SkillsCenter-$Version-win-x64.exe"
      VALUE "ProductName", "Skills Center"
      VALUE "ProductVersion", "$versionText"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x0804, 1200
  END
END
"@
[System.IO.File]::WriteAllText($launcherResourceScript, $launcherResourceContent, (New-Object System.Text.UTF8Encoding($false)))

Push-Location $root
try {
  & $rc /nologo /fo $launcherResource $launcherResourceScript
  if ($LASTEXITCODE -ne 0) { throw "Failed to compile launcher resources." }
  & $csc /nologo /target:winexe /optimize+ /platform:anycpu /reference:System.Windows.Forms.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/win32res:$launcherResource" "/resource:$payloadZip,payload.zip" "/out:$launcherOutput" $launcherSource
} finally {
  Pop-Location
}
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $launcherOutput)) {
  throw "Failed to compile the single-file launcher."
}

Remove-Item -LiteralPath $payloadZip -Force
$launcher = Get-Item -LiteralPath $launcherOutput
$portableSize = (Get-ChildItem -LiteralPath $portableDir -Recurse -File | Measure-Object Length -Sum).Sum
Write-Output ""
Write-Output "Packaging complete:"
Write-Output "  Single-file portable exe : $launcherOutput ($([Math]::Round($launcher.Length / 1MB, 1)) MB)"
Write-Output "  Unpacked portable folder : $portableDir ($([Math]::Round($portableSize / 1MB, 1)) MB)"
