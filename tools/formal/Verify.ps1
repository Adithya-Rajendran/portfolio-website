# Local Arcadia verification and independent certificate replay.
[CmdletBinding()]
param(
    [string]$Site,
    [string]$Ref,
    [string]$Out,
    [switch]$WorkingTree,
    [switch]$KnownFindings,
    [switch]$Quick,
    [string]$Python = $env:ARCADIA_PYTHON
)
$ErrorActionPreference = 'Stop'
$alone = Test-Path -LiteralPath (Join-Path $PSScriptRoot 'site')
if (-not $Site) { $Site = if ($alone) { Join-Path $PSScriptRoot 'site' } else { Split-Path -Parent (Split-Path -Parent $PSScriptRoot) } }
if (-not $Out) { $Out = Join-Path $PSScriptRoot 'out\recheck' }
$previousSite = $env:ARCADIA_SITE
$previousRef = $env:ARCADIA_REF
$testSite = (Resolve-Path -LiteralPath $Site).Path
$destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Out)
$nodeExe = (Get-Command -Name node -CommandType Application).Source
$commandArguments = @('prove.mjs', '--site', $testSite, '--out', $destination)
if (-not $Quick) {
    if (-not $Python) {
        $dependencies = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $nodeExe))
        $bundled = Join-Path $dependencies 'python\python.exe'
        if (Test-Path -LiteralPath $bundled -PathType Leaf) { $Python = $bundled }
        else { $Python = (Get-Command -Name python -CommandType Application).Source }
    }
    $commandArguments += @('--audit', '--python', $Python)
}
if ($KnownFindings) { $commandArguments += '--baseline' }
Push-Location -LiteralPath $PSScriptRoot
try {
    $env:ARCADIA_SITE = $testSite
    $env:ARCADIA_REF = $null
    if (-not $WorkingTree) {
        if (-not $Ref) { $Ref = if ($alone) { '9210534ad82748bee82dd7596dc4d8fae8bce504' } else { git -C $testSite rev-parse HEAD } }
        if ($Ref -notmatch '^[a-f0-9]{40}$') { throw 'Name a commit with -Ref, or use -WorkingTree.' }
        $env:ARCADIA_REF = $Ref
        $commandArguments += @('--ref', $env:ARCADIA_REF)
    }
    & $nodeExe --test 'test/*.test.mjs'
    $result = $LASTEXITCODE
    if ($result -eq 0) {
        & $nodeExe @commandArguments
        $result = $LASTEXITCODE
    }
}
finally {
    Pop-Location
    $env:ARCADIA_SITE = $previousSite
    $env:ARCADIA_REF = $previousRef
}
exit $result
