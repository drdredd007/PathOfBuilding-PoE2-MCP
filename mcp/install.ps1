param([Parameter(Mandatory)][string]$PoBRoot)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $PoBRoot).Path
if (!(Test-Path -LiteralPath (Join-Path $root 'Path of Building-PoE2.exe'))) { throw 'Expected an extracted Windows PoE2 portable release.' }
$repo = Split-Path $PSScriptRoot
$release = ([xml][IO.File]::ReadAllText((Join-Path $root 'manifest.xml'))).PoBVersion.Version.number
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::OpenRead((Join-Path $PSScriptRoot 'web\downloads\pob2-agent-linux-x64.zip'))
function Read-EngineText([string]$name) {
    $reader = [IO.StreamReader]::new($archive.GetEntry("engine/$name").Open())
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
}
try {
    $sourceRelease = ([xml](Read-EngineText 'manifest.xml')).PoBVersion.Version.number
    $packagedLaunch = Read-EngineText 'Launch.lua'
    $headlessWrapper = Read-EngineText 'MCP/HeadlessWrapper.lua'
    $simpleGraphic = Read-EngineText '_SimpleGraphic.def.lua'
} finally { $archive.Dispose() }
if ($release -ne $sourceRelease) { throw "Portable version $release differs from packaged version $sourceRelease." }
$launchSource = $packagedLaunch.Replace("`r`n", "`n").TrimEnd()
$installedLaunch = [IO.File]::ReadAllText((Join-Path $root 'Launch.lua')).Replace("`r`n", "`n").TrimEnd()
$marker = '-- PoB2 MCP portable entry'
$stockLaunch = $launchSource.Substring(0, $launchSource.LastIndexOf($marker)).TrimEnd()
if ($installedLaunch -cne $stockLaunch -and $installedLaunch -cne $launchSource) {
    throw 'Launch.lua differs from the compatible upstream and fork versions. Merge the local changes before installing.'
}
& (Join-Path $PSScriptRoot 'build-bridge.ps1')
$dest = Join-Path $root 'MCP'
[IO.Directory]::CreateDirectory($dest) | Out-Null
[IO.File]::WriteAllText((Join-Path $dest 'HeadlessWrapper.lua'), $headlessWrapper)
[IO.File]::WriteAllText((Join-Path $root '_SimpleGraphic.def.lua'), $simpleGraphic)
foreach ($file in 'Batch.lua','BuildAccess.lua','Live.lua','Attach.lua') {
    Copy-Item -LiteralPath (Join-Path $repo "src\MCP\$file") -Destination $dest
}
foreach ($file in 'BatchHost.exe','server.cjs') {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot "dist\$file") -Destination $dest
}
Copy-Item -LiteralPath (Join-Path $repo 'src\LaunchMCP.lua') -Destination $root
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'PoB MCP.cmd') -Destination $root
[IO.File]::WriteAllText((Join-Path $root 'Launch.lua'), $packagedLaunch)
# Use the fork's update feed on existing official portable installations as well.
$manifestPath = Join-Path $root 'manifest.xml'
$manifest = [xml][IO.File]::ReadAllText($manifestPath)
$manifest.PoBVersion.Version.SetAttribute('branch', 'dev')
$forkManifest = [xml][IO.File]::ReadAllText((Join-Path $repo 'manifest.xml'))
foreach ($source in $manifest.PoBVersion.Source) {
    $own = $forkManifest.PoBVersion.Source | Where-Object { $_.part -eq $source.part }
    $source.SetAttribute('url', $own.url)
}
$manifest.Save($manifestPath)
Write-Output "PoB MCP installed in $root"
