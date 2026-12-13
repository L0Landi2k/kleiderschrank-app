# Startet die wöchentliche Blog-Aufgabe (marketing/redaktion/WOCHENAUFGABE.md) mit Claude Code im Hintergrund.
# Eingerichtet in der Windows-Aufgabenplanung auf dem 24/7-Rechner „KI-Zentrale“: sonntags 10:00.
# Voraussetzungen: git, gh (angemeldet als L0Landi2k), Node 22, Claude Code (angemeldet), Umgebungsvariable GEMINI_API_KEY (Benutzer).
param([string]$Repo = "$env:USERPROFILE\Tuckly\kleiderschrank-app")
$ErrorActionPreference = 'Stop'
$log = Join-Path (Split-Path $Repo) 'wochenaufgabe-logs'
New-Item -ItemType Directory -Force -Path $log | Out-Null
$stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
Start-Transcript -Path (Join-Path $log "$stamp.txt") | Out-Null
try {
  Set-Location $Repo
  git checkout main; git pull --ff-only
  if (-not (Test-Path 'tools\blog\node_modules')) { Push-Location tools\blog; npm ci --no-audit --no-fund; Pop-Location }
  $auftrag = Get-Content -Raw -Encoding UTF8 'marketing\redaktion\WOCHENAUFGABE.md'
  $auftrag = "Heute ist $(Get-Date -Format 'dddd, dd.MM.yyyy'). Führe diesen Auftrag vollständig und selbstständig aus:`n`n$auftrag"
  $tools = 'Read,Write,Edit,Glob,Grep,WebSearch,WebFetch,Bash(git:*),Bash(gh pr:*),Bash(node:*),Bash(npm:*)'
  $auftrag | claude -p --allowedTools $tools --max-turns 200
} finally {
  Stop-Transcript | Out-Null
}
