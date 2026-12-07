param([Parameter(Mandatory)][string]$PoBRoot)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $PoBRoot).Path
if (!(Test-Path -LiteralPath (Join-Path $root 'Path of Building-PoE2.exe'))) { throw 'Expected an extracted Windows PoE2 portable release.' }
$repo = Split-Path $PSScriptRoot
$release = ([xml][IO.File]::ReadAllText((Join-Path $root 'manifest.xml'))).PoBVersion.Version.number
$sourceRelease = ([xml][IO.File]::ReadAllText((Join-Path $repo 'manifest.xml'))).PoBVersion.Version.number
if ($release -ne $sourceRelease) { throw "Portable version $release differs from checkout version $sourceRelease." }
$launchSource = [IO.File]::ReadAllText((Join-Path $repo 'src\Launch.lua')).Replace("`r`n", "`n").TrimEnd()
$installedLaunch = [IO.File]::ReadAllText((Join-Path $root 'Launch.lua')).Replace("`r`n", "`n").TrimEnd()
$marker = '-- PoB2 MCP portable entry'
$stockLaunch = $launchSource.Substring(0, $launchSource.LastIndexOf($marker)).TrimEnd()
if ($installedLaunch -cne $stockLaunch -and $installedLaunch -cne $launchSource) {
    throw 'Launch.lua differs from the compatible upstream and fork versions. Merge the local changes before installing.'
}
Push-Location $PSScriptRoot
try {
    npm.cmd ci --no-audit --no-fund
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'MCP bundle failed' }
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    & $compiler /nologo /target:exe /platform:x64 /out:dist/BatchHost.exe BatchHost.cs
    if ($LASTEXITCODE) { throw 'BatchHost compilation failed' }
} finally { Pop-Location }
$dest = Join-Path $root 'MCP'
[IO.Directory]::CreateDirectory($dest) | Out-Null
Copy-Item -LiteralPath (Join-Path $repo 'src\HeadlessWrapper.lua') -Destination $dest
foreach ($file in 'Batch.lua','BuildAccess.lua','Live.lua','Attach.lua') {
    Copy-Item -LiteralPath (Join-Path $repo "src\MCP\$file") -Destination $dest
}
foreach ($file in 'BatchHost.exe','server.cjs') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "dist\$file") -Destination $dest
}
Copy-Item -LiteralPath (Join-Path $repo 'src\LaunchMCP.lua') -Destination $root
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'PoB MCP.cmd') -Destination $root
Copy-Item -LiteralPath (Join-Path $repo 'src\Launch.lua') -Destination $root
Write-Output "PoB MCP installed in $root"
