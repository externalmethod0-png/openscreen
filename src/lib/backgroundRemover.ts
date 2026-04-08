export type BackgroundRemoverStatus =
	| "ready"
	| "cpu-only"
	| "missing-runtime"
	| "missing-ffmpeg"
	| "error";

export type BackgroundRemoverInstallStage =
	| "starting"
	| "prepare"
	| "venv"
	| "pip"
	| "torch"
	| "backgroundremover"
	| "ffmpeg"
	| "diagnostics"
	| "complete";

export interface BackgroundRemoverDiagnostics {
	status: BackgroundRemoverStatus;
	pythonPath: string | null;
	scriptPath: string | null;
	ffmpegPath: string | null;
	torchVersion: string | null;
	backgroundRemoverInstalled: boolean;
	cudaAvailable: boolean;
	gpuName: string | null;
	gpuMemoryMiB: number | null;
	recommendedGpuBatchSize: number;
	recommendedWorkers: number;
	message: string;
	error?: string | null;
}

export interface BackgroundRemoverInstallProgress {
	stage: BackgroundRemoverInstallStage;
	percent: number;
	message: string;
}

export interface BackgroundRemoverInstallResult {
	success: boolean;
	message: string;
	error?: string;
	diagnostics?: BackgroundRemoverDiagnostics;
}

const INSTALL_PROGRESS_PREFIX = "::progress::";
const INSTALL_PROGRESS_STAGES = new Set<BackgroundRemoverInstallStage>([
	"starting",
	"prepare",
	"venv",
	"pip",
	"torch",
	"backgroundremover",
	"ffmpeg",
	"diagnostics",
	"complete",
]);

export function parseBackgroundRemoverInstallProgressLine(
	line: string,
): BackgroundRemoverInstallProgress | null {
	const trimmed = line.trim();
	if (!trimmed.startsWith(INSTALL_PROGRESS_PREFIX)) {
		return null;
	}

	const payload = trimmed.slice(INSTALL_PROGRESS_PREFIX.length);
	const [percentPart, stagePart, ...messageParts] = payload.split("|");
	const percent = Number.parseInt(percentPart ?? "", 10);
	if (!Number.isFinite(percent)) {
		return null;
	}

	const stage = (stagePart ?? "").trim();
	if (!INSTALL_PROGRESS_STAGES.has(stage as BackgroundRemoverInstallStage)) {
		return null;
	}

	const message = messageParts.join("|").trim();
	if (!message) {
		return null;
	}

	return {
		stage: stage as BackgroundRemoverInstallStage,
		percent: Math.max(0, Math.min(100, percent)),
		message,
	};
}
