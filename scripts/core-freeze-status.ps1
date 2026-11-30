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

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
$marker = Join-Path $repoRoot '.kiro/specs/core-engine/frozen.txt'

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
$type = & git -C $repoRoot cat-file -t $sha 2>$null

if ($LASTEXITCODE -ne 0 -or $type -ne 'commit') {
    Write-Host "Core Engine: freeze marker names an unknown commit ($sha)"
    exit 0
}

$subject = & git -C $repoRoot log -1 --format=%s $sha 2>$null
$when = & git -C $repoRoot log -1 --format=%cs $sha 2>$null

Write-Host "Core Engine: FROZEN @ $sha"
Write-Host "  frozen on $when - $subject"
Write-Host '  packages/core/ is pinned; app work belongs in apps/'

# Flag any drift since the freeze so the pin cannot rot silently
$changed = & git -C $repoRoot diff --name-only "$sha" -- 'packages/core' 2>$null

if ($LASTEXITCODE -eq 0 -and $changed) {
    $count = ($changed | Measure-Object).Count
    Write-Host "  WARNING: $count file(s) in packages/core differ from the frozen commit:"
    $changed | ForEach-Object { Write-Host "    $_" }
}
