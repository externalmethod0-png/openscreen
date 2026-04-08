param(
	[string]$InstallRoot = (Join-Path $env:APPDATA "Openscreen\\backgroundremover-runtime")
)

$ErrorActionPreference = "Stop"

$installerScript = Join-Path $PSScriptRoot "install-backgroundremover-p104.ps1"

if (-not (Test-Path $installerScript)) {
	throw "Unable to locate install-backgroundremover-p104.ps1."
}

New-Item -ItemType Directory -Force -Path $InstallRoot | Out-Null

powershell -ExecutionPolicy Bypass -File $installerScript -InstallRoot $InstallRoot
