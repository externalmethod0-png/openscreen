param()

$ErrorActionPreference = "Stop"

$runtimeRoot = if ($env:OPENSCREEN_BACKGROUND_REMOVER_HOME) {
	$env:OPENSCREEN_BACKGROUND_REMOVER_HOME
} else {
	Join-Path $env:APPDATA "Openscreen\\backgroundremover-runtime"
}
$pythonExe = Join-Path $runtimeRoot ".venv-backgroundremover\\Scripts\\python.exe"

if (-not (Test-Path $pythonExe)) {
	throw "backgroundremover venv is missing. Run scripts/install-backgroundremover-runtime.ps1 first."
}

& $pythonExe (Join-Path $PSScriptRoot "backgroundremover_webcam.py") diagnostics
