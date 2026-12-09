param(
    [Parameter(Position = 0)]
    [ValidateSet("pull", "deploy", "status")]
    [string]$Action = "status",

    [switch]$IncludeLayout,
    [switch]$ReplaceLayout,

    [string]$HerdrHome = (Join-Path $env:USERPROFILE ".config\herdr-app")
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$LayoutName = "anygrid"
$Mods = @("anygrid-picker", "anygrid-head", "anygrid-nav", "anygrid-agents")
$SkipFiles = @("gpui-kit.d.ts", "herdr.d.ts", "jsconfig.json")

function Copy-ModFiles {
    param([string]$SrcDir, [string]$DstDir)
    if (-not (Test-Path $SrcDir)) { throw "Source directory not found: $SrcDir" }
    New-Item -ItemType Directory -Force -Path $DstDir | Out-Null
    Get-ChildItem -Path $SrcDir -File | Where-Object { $SkipFiles -notcontains $_.Name } | ForEach-Object {
        Copy-Item -Path $_.FullName -Destination (Join-Path $DstDir $_.Name) -Force
    }
}

function Find-NodeById {
    param($Node, [string]$Id)
    if ($null -eq $Node) { return $null }
    if ($Node.id -eq $Id) { return $Node }
    if ($Node.PSObject.Properties["children"] -and $Node.children) {
        foreach ($c in $Node.children) {
            $found = Find-NodeById -Node $c -Id $Id
            if ($null -ne $found) { return $found }
        }
    }
    return $null
}

function Normalize-GridNodes {
    param($Node)
    if ($null -eq $Node) { return }
    if ($Node.PSObject.Properties["divider"] -and $null -ne $Node.divider) {
        if (-not $Node.divider.PSObject.Properties["hover"]) {
            $Node.divider | Add-Member -NotePropertyName "hover" -NotePropertyValue "accent"
        }
        if (-not $Node.divider.PSObject.Properties["active"]) {
            $Node.divider | Add-Member -NotePropertyName "active" -NotePropertyValue "accent"
        }
    }
    if ($Node.PSObject.Properties["content"] -and $null -ne $Node.content) {
        if ($Node.content.PSObject.Properties["mod"] -and $Node.content.mod -eq "grid-head") {
            $Node.content.mod = "anygrid-head"
        }
    }
    if ($Node.PSObject.Properties["children"] -and $Node.children) {
        foreach ($c in $Node.children) { Normalize-GridNodes -Node $c }
    }
}

function Get-SanitizedLayoutJson {
    param([string]$LiveLayoutPath)
    $tree = Get-Content -Raw -Encoding UTF8 $LiveLayoutPath | ConvertFrom-Json
    foreach ($personalKey in @("theme", "ui_font")) {
        if ($tree.PSObject.Properties[$personalKey]) {
            $tree.PSObject.Properties.Remove($personalKey)
        }
    }
    $stack = Find-NodeById -Node $tree -Id "grids"
    if ($null -ne $stack) {
        $single = $stack.children | Where-Object { $_.id -eq "single" } | Select-Object -First 1
        $firstGrid = $stack.children | Where-Object { $_.id -ne "single" } | Select-Object -First 1
        $divider = if ($firstGrid -and $firstGrid.PSObject.Properties["divider"]) {
            $firstGrid.divider
        } else {
            [ordered]@{ width = 1; color = "border"; hover = "accent"; active = "accent" }
        }
        $cleanG1 = [ordered]@{
            id = "g1"
            type = "row"
            divider = $divider
            children = @(
                [ordered]@{
                    id = "col-empty"
                    type = "block"
                    size = [ordered]@{ weight = 1 }
                    min = 260
                    content = [ordered]@{
                        mod = "anygrid-head"
                        props = [ordered]@{
                            empty = $true
                            headless = $true
                            cell = "col-empty"
                        }
                    }
                }
            )
        }
        $newChildren = @($cleanG1)
        if ($null -ne $single) { $newChildren += $single }
        $stack.children = $newChildren
    }
    return ($tree | ConvertTo-Json -Depth 32) + "`n"
}

switch ($Action) {
    "pull" {
        foreach ($m in $Mods) {
            Copy-ModFiles -SrcDir (Join-Path $HerdrHome "mods\$m") -DstDir (Join-Path $RepoRoot "mods\$m")
        }
        $liveLayout = Join-Path $HerdrHome "layouts\$LayoutName.json"
        $repoLayoutDir = Join-Path $RepoRoot "layouts"
        New-Item -ItemType Directory -Force -Path $repoLayoutDir | Out-Null
        $sanitized = Get-SanitizedLayoutJson -LiveLayoutPath $liveLayout
        [System.IO.File]::WriteAllText((Join-Path $repoLayoutDir "$LayoutName.json"), $sanitized, (New-Object System.Text.UTF8Encoding($false)))
        Write-Host "Pulled mods and sanitized layouts/$LayoutName.json from $HerdrHome"
    }

    "deploy" {
        foreach ($m in $Mods) {
            Copy-ModFiles -SrcDir (Join-Path $RepoRoot "mods\$m") -DstDir (Join-Path $HerdrHome "mods\$m")
        }
        $repoLayout = Join-Path $RepoRoot "layouts\$LayoutName.json"
        $liveLayoutDir = Join-Path $HerdrHome "layouts"
        $livePath = Join-Path $liveLayoutDir "$LayoutName.json"
        if ($ReplaceLayout) {
            New-Item -ItemType Directory -Force -Path $liveLayoutDir | Out-Null
            Copy-Item -Path $repoLayout -Destination $livePath -Force
            Write-Host "Deployed mods and replaced layouts/$LayoutName.json"
        } elseif ($IncludeLayout) {
            New-Item -ItemType Directory -Force -Path $liveLayoutDir | Out-Null
            $repoTree = Get-Content -Raw -Encoding UTF8 $repoLayout | ConvertFrom-Json
            $sourceLive = if (Test-Path $livePath) { $livePath } else { Join-Path $HerdrHome "layouts\grid.json" }
            if (Test-Path $sourceLive) {
                $liveTree = Get-Content -Raw -Encoding UTF8 $sourceLive | ConvertFrom-Json
                $liveStack = Find-NodeById -Node $liveTree -Id "grids"
                $repoStack = Find-NodeById -Node $repoTree -Id "grids"
                if ($null -ne $liveStack -and $null -ne $repoStack) {
                    $liveGrids = @($liveStack.children | Where-Object { $_.id -ne "single" })
                    foreach ($g in $liveGrids) { Normalize-GridNodes -Node $g }
                    $repoSingle = $repoStack.children | Where-Object { $_.id -eq "single" } | Select-Object -First 1
                    $merged = @()
                    $merged += $liveGrids
                    if ($null -ne $repoSingle) { $merged += $repoSingle }
                    if ($merged.Count -gt 0) { $repoStack.children = $merged }
                }
            }
            $json = ($repoTree | ConvertTo-Json -Depth 32) + "`n"
            [System.IO.File]::WriteAllText($livePath, $json, (New-Object System.Text.UTF8Encoding($false)))
            Write-Host "Deployed mods and merged layouts/$LayoutName.json (live grids preserved)"
        } else {
            Write-Host "Deployed mods to $HerdrHome (layout untouched; pass -IncludeLayout to merge layout)"
        }
    }

    "status" {
        Write-Host "Repo:      $RepoRoot"
        Write-Host "HerdrHome: $HerdrHome"
        foreach ($m in $Mods) {
            $src = Join-Path $RepoRoot "mods\$m"
            $dst = Join-Path $HerdrHome "mods\$m"
            $diffs = @()
            if (Test-Path $src) {
                Get-ChildItem -Path $src -File | Where-Object { $SkipFiles -notcontains $_.Name } | ForEach-Object {
                    $other = Join-Path $dst $_.Name
                    if (-not (Test-Path $other)) {
                        $diffs += "missing in live: $($_.Name)"
                    } elseif ((Get-FileHash $_.FullName).Hash -ne (Get-FileHash $other).Hash) {
                        $diffs += "modified: $($_.Name)"
                    }
                }
            }
            if ($diffs.Count -eq 0) {
                Write-Host "  [OK]   mods/$m"
            } else {
                Write-Host "  [DIFF] mods/$m -> $($diffs -join ', ')"
            }
        }
    }
}
