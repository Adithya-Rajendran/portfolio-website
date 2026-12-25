# Creates and starts the Docker container in which this kit runs, with its own Node, Python and Git.
[CmdletBinding()]
param(
    [string]$Name = 'arcadia-formal',
    [string]$Image = 'blender-win:5.3.1',
    [string]$NodeVolume = 'blender-work',
    [string]$NodeHome = 'C:\work\arcadia-toolchain\node',
    [string]$GitFrom = 'blender',
    [string]$PythonHome,
    [string[]]$Mount = @(),
    [switch]$Recreate
)
$ErrorActionPreference = 'Stop'
$kit = Split-Path -Parent $PSScriptRoot
$root = if (Test-Path -LiteralPath (Join-Path $kit 'site')) { $kit } else { Split-Path -Parent (Split-Path -Parent $kit) }
$versions = 'node --version & git --version & python --version'
function Assert-Exit([string]$Step) { if ($LASTEXITCODE -ne 0) { throw "$Step failed with exit code $LASTEXITCODE." } }

$known = @(docker ps --all --format '{{.Names}}')
Assert-Exit 'docker ps'
if ($known -contains $Name) {
    if (-not $Recreate) {
        $folder = docker inspect --format '{{.Config.WorkingDir}}' $Name
        Assert-Exit "Reading $Name"
        if ($folder -ne $kit) { throw "The container $Name belongs to $folder. Choose another name with -Name, or replace the container with -Recreate." }
        docker start $Name | Out-Null
        Assert-Exit "Starting $Name (a mounted folder may be gone, then use -Recreate)"
        docker exec $Name cmd /c $versions
        return
    }
    docker rm --force $Name | Out-Null
    Assert-Exit "Removing $Name"
}
if ($known -notcontains $GitFrom) { throw "There is no container $GitFrom to copy Git from. Choose another with -GitFrom." }
if (-not $PythonHome) {
    $PythonHome = Get-AppxPackage OpenAI.CodexPrimaryRuntime* | Sort-Object { [version]$_.Version } -Descending |
        ForEach-Object { Join-Path $_.InstallLocation 'dependencies\python' } |
        Where-Object { Test-Path -LiteralPath (Join-Path $_ 'python312.dll') } | Select-Object -First 1
}

$windows = 'C:\Windows'
$path = @($NodeHome, 'C:\python312', 'C:\Program Files\Git\cmd', "$windows\system32", $windows, "$windows\System32\Wbem",
    "$windows\System32\WindowsPowerShell\v1.0") -join ';'
$options = @('--name', $Name, '--isolation', 'process', '--network', 'none', '--workdir', $kit,
    '--mount', "type=volume,source=$NodeVolume,target=C:\work,readonly", '--env', "Path=$path",
    '--env', 'ARCADIA_PYTHON=C:\python312\python.exe',
    '--env', 'GIT_CONFIG_COUNT=1', '--env', 'GIT_CONFIG_KEY_0=safe.directory', '--env', 'GIT_CONFIG_VALUE_0=*')
foreach ($folder in @($root) + $Mount) {
    $full = (Resolve-Path -LiteralPath $folder).ProviderPath
    $options += @('--mount', "type=bind,source=$full,target=$full")
}
docker run --detach @options $Image powershell -NoProfile -Command 'while ($true) { Start-Sleep -Seconds 3600 }' | Out-Null
Assert-Exit "Creating $Name"

cmd /c "docker cp `"${GitFrom}:C:\Program Files\Git`" - | docker cp - `"${Name}:C:\Program Files`""
Assert-Exit "Copying Git from $GitFrom"

if ($PythonHome) {
    $stage = Join-Path $kit ('out\python-' + [guid]::NewGuid().ToString('N'))
    $skip = 'Lib\site-packages', 'tcl', 'Scripts', 'include', 'libs' | ForEach-Object { Join-Path $PythonHome $_ }
    try {
        robocopy $PythonHome $stage /E /XD @skip __pycache__ /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Copying Python from $PythonHome failed with exit code $LASTEXITCODE." }
        docker exec $Name robocopy $stage C:\python312 /E /NFL /NDL /NJH /NJS /NP | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Copying Python into $Name failed with exit code $LASTEXITCODE." }
    }
    finally { if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force } }
}
else { Write-Warning 'No Python 3.12 found. The proofs run without it, and the audit needs -PythonHome.' }
docker exec $Name cmd /c $versions
