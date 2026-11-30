<#
.SYNOPSIS
  Report the core engine freeze state for the SessionStart hook.

.DESCRIPTION
  Reads .kiro/specs/core-engine/frozen.txt and prints the recorded commit.
  The SHA is verified against the repository, because a marker naming a commit
  that does not exist gives false confidence that the core is pinned.

  Lives in a script rather than inline in the hook JSON so the quoting stays
  readable and the logic can be run by hand.
#>

# Native commands report failure through $LASTEXITCODE, which every git call
# below checks. 'Stop' would be wrong here: Windows PowerShell 5.1 turns any
# stderr line from git (such as an autocrlf warning) into a terminating error,
# which crashed this script exactly when packages/core had drifted.
$ErrorActionPreference = 'Continue'

$repoRoot = Split-Path -Parent $PSScriptRoot
$marker = Join-Path $repoRoot '.kiro/specs/core-engine/frozen.txt'

# Read-only git calls; safecrlf=false silences line-ending warnings that are
# irrelevant to a status report.
function Invoke-Git {
    & git -C $repoRoot -c core.safecrlf=false @args 2>$null
}

if (-not (Test-Path $marker)) {
    Write-Host 'Core Engine: NOT FROZEN (no .kiro/specs/core-engine/frozen.txt)'
    exit 0
}

$sha = (Get-Content $marker -Raw).Trim()

if ([string]::IsNullOrWhiteSpace($sha)) {
    Write-Host 'Core Engine: NOT FROZEN (freeze marker is empty)'
    exit 0
}

# Confirm the recorded commit actually exists in this repository
$type = Invoke-Git cat-file -t $sha

if ($LASTEXITCODE -ne 0 -or $type -ne 'commit') {
    Write-Host "Core Engine: freeze marker names an unknown commit ($sha)"
    exit 0
}

$subject = Invoke-Git log -1 --format=%s $sha
$when = Invoke-Git log -1 --format=%cs $sha

Write-Host "Core Engine: FROZEN @ $sha"
Write-Host "  frozen on $when - $subject"
Write-Host '  packages/core/ is pinned; app work belongs in apps/'

# Flag any drift since the freeze so the pin cannot rot silently. Compares
# the frozen commit against the working tree, so uncommitted edits count.
$changed = Invoke-Git diff --name-only $sha -- 'packages/core'

if ($LASTEXITCODE -ne 0) {
    Write-Host '  WARNING: could not compare packages/core against the frozen commit'
} elseif ($changed) {
    $count = ($changed | Measure-Object).Count
    Write-Host "  WARNING: $count file(s) in packages/core differ from the frozen commit:"
    $changed | ForEach-Object { Write-Host "    $_" }
}
