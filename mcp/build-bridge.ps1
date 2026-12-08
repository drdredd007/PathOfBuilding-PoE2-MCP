$ErrorActionPreference = 'Stop'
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
