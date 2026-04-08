param(
	[string]$InstallRoot
)

$ErrorActionPreference = "Stop"

$repoRoot = if ($InstallRoot) {
	[System.IO.Path]::GetFullPath($InstallRoot)
} elseif ($env:OPENSCREEN_BACKGROUND_REMOVER_HOME) {
	[System.IO.Path]::GetFullPath($env:OPENSCREEN_BACKGROUND_REMOVER_HOME)
} else {
	Split-Path -Parent $PSScriptRoot
}
$venvPath = Join-Path $repoRoot ".venv-backgroundremover"
$pythonExe = Join-Path $venvPath "Scripts\\python.exe"
$ffmpegToolsRoot = Join-Path $venvPath "ffmpeg-tools"
$ffmpegBinDir = Join-Path $ffmpegToolsRoot "bin"
$ffmpegExe = Join-Path $ffmpegBinDir "ffmpeg.exe"
$ffprobeExe = Join-Path $ffmpegBinDir "ffprobe.exe"
$ffmpegZipPath = Join-Path $ffmpegToolsRoot "ffmpeg-release-essentials.zip"
$ffmpegExtractRoot = Join-Path $ffmpegToolsRoot "extracted"
$ffmpegDownloadUrl = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip"

function Write-ProgressMarker {
	param(
		[int]$Percent,
		[string]$Stage,
		[string]$Message
	)

	Write-Output "::progress::$Percent|$Stage|$Message"
}

Write-ProgressMarker -Percent 2 -Stage "starting" -Message "Starting AI background remover installation"
Write-ProgressMarker -Percent 8 -Stage "prepare" -Message "Preparing runtime directory"

if (-not (Test-Path $venvPath)) {
	Write-ProgressMarker -Percent 16 -Stage "venv" -Message "Creating Python virtual environment"
	python -m venv $venvPath
} else {
	Write-ProgressMarker -Percent 16 -Stage "venv" -Message "Using existing Python virtual environment"
}

New-Item -ItemType Directory -Force -Path $ffmpegToolsRoot | Out-Null
New-Item -ItemType Directory -Force -Path $ffmpegBinDir | Out-Null

Write-ProgressMarker -Percent 28 -Stage "pip" -Message "Upgrading pip, setuptools, and wheel"
& $pythonExe -m pip install --upgrade pip setuptools wheel

Write-ProgressMarker -Percent 52 -Stage "torch" -Message "Installing torch and torchvision with CUDA 11.8"
& $pythonExe -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cu118

Write-ProgressMarker -Percent 72 -Stage "backgroundremover" -Message "Installing backgroundremover and Python dependencies"
& $pythonExe -m pip install "git+https://github.com/nadermx/backgroundremover.git" imageio-ffmpeg

if ((-not (Test-Path $ffmpegExe)) -or (-not (Test-Path $ffprobeExe))) {
	Write-ProgressMarker -Percent 86 -Stage "ffmpeg" -Message "Downloading ffmpeg tools"
	Invoke-WebRequest -Uri $ffmpegDownloadUrl -OutFile $ffmpegZipPath
	Expand-Archive -LiteralPath $ffmpegZipPath -DestinationPath $ffmpegExtractRoot -Force

	$downloadedFfmpeg = Get-ChildItem -Path $ffmpegExtractRoot -Recurse -Filter ffmpeg.exe -File |
		Select-Object -First 1
	$downloadedFfprobe = Get-ChildItem -Path $ffmpegExtractRoot -Recurse -Filter ffprobe.exe -File |
		Select-Object -First 1

	if (-not $downloadedFfmpeg -or -not $downloadedFfprobe) {
		throw "Failed to locate ffmpeg.exe/ffprobe.exe inside the downloaded FFmpeg bundle."
	}

	Copy-Item -LiteralPath $downloadedFfmpeg.FullName -Destination $ffmpegExe -Force
	Copy-Item -LiteralPath $downloadedFfprobe.FullName -Destination $ffprobeExe -Force
} else {
	Write-ProgressMarker -Percent 86 -Stage "ffmpeg" -Message "Using existing ffmpeg tools"
}

Write-ProgressMarker -Percent 96 -Stage "diagnostics" -Message "Running runtime diagnostics"
& $pythonExe (Join-Path $PSScriptRoot "backgroundremover_webcam.py") diagnostics
Write-ProgressMarker -Percent 100 -Stage "complete" -Message "AI background remover runtime installed"
