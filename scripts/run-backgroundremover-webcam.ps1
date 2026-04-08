param(
	[Parameter(Mandatory = $true)]
	[string]$InputPath,
	[Parameter(Mandatory = $true)]
	[string]$OutputPath,
	[string]$Model = "u2net_human_seg",
	[int]$GpuBatchSize = -1,
	[int]$Workers = -1
)

$ErrorActionPreference = "Stop"

$runtimeRoot = if ($env:OPENSCREEN_BACKGROUND_REMOVER_HOME) {
	$env:OPENSCREEN_BACKGROUND_REMOVER_HOME
} else {
	Join-Path $env:APPDATA "Openscreen\\backgroundremover-runtime"
}
$pythonExe = Join-Path $runtimeRoot ".venv-backgroundremover\\Scripts\\python.exe"
$scriptPath = Join-Path $PSScriptRoot "backgroundremover_webcam.py"

if (-not (Test-Path $pythonExe)) {
	throw "backgroundremover venv is missing. Run scripts/install-backgroundremover-runtime.ps1 first."
}

$arguments = @(
	$scriptPath,
	"process",
	"--input",
	$InputPath,
	"--output",
	$OutputPath,
	"--model",
	$Model
)

if ($GpuBatchSize -ge 0) {
	$arguments += @("--gpu-batch-size", "$GpuBatchSize")
}

if ($Workers -ge 0) {
	$arguments += @("--workers", "$Workers")
}

& $pythonExe @arguments
