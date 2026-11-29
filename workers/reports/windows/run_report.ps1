# Windows PC runner (main sender). GitHub Actions runs 15 min later as backup.
# Usage (Task Scheduler):  powershell -ExecutionPolicy Bypass -File run_report.ps1 staff india
param([string]$Mode = "preview", [string]$Office = "india")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
# keys are stored once with:  setx ZOHO_CLIENT_ID "..."  (same for ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN, KIRO_API_KEY)
git pull --rebase --quiet
python src\run.py $Mode --office $Office *>> logs\run.log
git add state
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m "state: $Mode $Office (PC)" --quiet; git push --quiet }
