# Enlaza las skills de .kiro/skills con .claude/skills para que Claude Code las descubra.
# Usa junctions de directorio (no requiere admin ni modo desarrollador).
# Ejecutar desde la raiz del repo:  powershell -ExecutionPolicy Bypass -File scripts\link-claude-skills.ps1

$root = Split-Path -Parent $PSScriptRoot
$source = Join-Path $root ".kiro\skills"
$dest = Join-Path $root ".claude\skills"

if (-not (Test-Path $source)) { Write-Error "No existe $source"; exit 1 }
New-Item -ItemType Directory -Force -Path $dest | Out-Null

Get-ChildItem -Path $source -Directory | ForEach-Object {
    $link = Join-Path $dest $_.Name
    if (Test-Path $link) {
        Write-Output "Ya existe: $($_.Name)"
    } else {
        New-Item -ItemType Junction -Path $link -Target $_.FullName | Out-Null
        Write-Output "Enlazado: $($_.Name)"
    }
}
