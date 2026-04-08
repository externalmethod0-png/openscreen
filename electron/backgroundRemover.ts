import { execFile, spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import { app } from "electron";
import {
	parseBackgroundRemoverInstallProgressLine,
	type BackgroundRemoverDiagnostics,
	type BackgroundRemoverInstallProgress,
	type BackgroundRemoverInstallResult,
} from "../src/lib/backgroundRemover";

const execFileAsync = promisify(execFile);
const BACKGROUND_REMOVER_VENV_NAME = ".venv-backgroundremover";
const BACKGROUND_REMOVER_SCRIPT_NAME = "backgroundremover_webcam.py";
const BACKGROUND_REMOVER_INSTALL_SCRIPT_NAME = "install-backgroundremover-runtime.ps1";
const BACKGROUND_REMOVER_RUNTIME_DIR_NAME = "backgroundremover-runtime";

interface BackgroundRemoverProcessResult {
	success: boolean;
	path?: string;
	message?: string;
	error?: string;
	diagnostics?: BackgroundRemoverDiagnostics;
}

async function isFile(filePath: string): Promise<boolean> {
	try {
		return (await fs.stat(filePath)).isFile();
	} catch {
		return false;
	}
}

function getBackgroundRemoverRuntimeRoot(): string {
	if (process.env.OPENSCREEN_BACKGROUND_REMOVER_HOME) {
		return process.env.OPENSCREEN_BACKGROUND_REMOVER_HOME;
	}

	try {
		return path.join(app.getPath("userData"), BACKGROUND_REMOVER_RUNTIME_DIR_NAME);
	} catch {
		return path.join(process.cwd(), BACKGROUND_REMOVER_RUNTIME_DIR_NAME);
	}
}

function getBackgroundRemoverEnv(): NodeJS.ProcessEnv {
	return {
		...process.env,
		OPENSCREEN_BACKGROUND_REMOVER_HOME: getBackgroundRemoverRuntimeRoot(),
	};
}

function getPythonCandidates(): string[] {
	const runtimeRootCandidates: string[] = [];

	if (process.env.OPENSCREEN_BACKGROUND_REMOVER_HOME) {
		runtimeRootCandidates.push(process.env.OPENSCREEN_BACKGROUND_REMOVER_HOME);
	}

	try {
		runtimeRootCandidates.push(getBackgroundRemoverRuntimeRoot());
	} catch {
		// Ignore userData resolution failures and fall back to workspace/app paths.
	}

	return Array.from(
		new Set([
			...runtimeRootCandidates.map((root) =>
				path.join(root, BACKGROUND_REMOVER_VENV_NAME, "Scripts", "python.exe"),
			),
			path.join(process.cwd(), BACKGROUND_REMOVER_VENV_NAME, "Scripts", "python.exe"),
			path.join(app.getAppPath(), BACKGROUND_REMOVER_VENV_NAME, "Scripts", "python.exe"),
			path.join(path.dirname(app.getAppPath()), BACKGROUND_REMOVER_VENV_NAME, "Scripts", "python.exe"),
			path.join(process.resourcesPath, BACKGROUND_REMOVER_VENV_NAME, "Scripts", "python.exe"),
		]),
	);
}

function getScriptCandidates(): string[] {
	return Array.from(
		new Set([
			path.join(process.cwd(), "scripts", BACKGROUND_REMOVER_SCRIPT_NAME),
			path.join(app.getAppPath(), "scripts", BACKGROUND_REMOVER_SCRIPT_NAME),
			path.join(path.dirname(app.getAppPath()), "scripts", BACKGROUND_REMOVER_SCRIPT_NAME),
			path.join(process.resourcesPath, "scripts", BACKGROUND_REMOVER_SCRIPT_NAME),
		]),
	);
}

function getInstallScriptCandidates(): string[] {
	return Array.from(
		new Set([
			path.join(process.cwd(), "scripts", BACKGROUND_REMOVER_INSTALL_SCRIPT_NAME),
			path.join(app.getAppPath(), "scripts", BACKGROUND_REMOVER_INSTALL_SCRIPT_NAME),
			path.join(path.dirname(app.getAppPath()), "scripts", BACKGROUND_REMOVER_INSTALL_SCRIPT_NAME),
			path.join(process.resourcesPath, "scripts", BACKGROUND_REMOVER_INSTALL_SCRIPT_NAME),
		]),
	);
}

async function resolvePythonPath(): Promise<string | null> {
	for (const candidate of getPythonCandidates()) {
		if (await isFile(candidate)) {
			return candidate;
		}
	}

	return null;
}

async function resolveScriptPath(): Promise<string | null> {
	for (const candidate of getScriptCandidates()) {
		if (await isFile(candidate)) {
			return candidate;
		}
	}

	return null;
}

async function resolveInstallScriptPath(): Promise<string | null> {
	for (const candidate of getInstallScriptCandidates()) {
		if (await isFile(candidate)) {
			return candidate;
		}
	}

	return null;
}

async function runBackgroundRemoverCommand(
	args: string[],
): Promise<{ stdout: string; stderr: string; pythonPath: string | null; scriptPath: string | null }> {
	const [pythonPath, scriptPath] = await Promise.all([resolvePythonPath(), resolveScriptPath()]);
	if (!pythonPath || !scriptPath) {
		throw new Error(
			"backgroundremover runtime is not installed. Run install-backgroundremover-p104.ps1 or install-backgroundremover-runtime.ps1 first.",
		);
	}

	const result = await execFileAsync(pythonPath, [scriptPath, ...args], {
		cwd: process.cwd(),
		env: getBackgroundRemoverEnv(),
		windowsHide: true,
		maxBuffer: 32 * 1024 * 1024,
	});

	return {
		stdout: result.stdout,
		stderr: result.stderr,
		pythonPath,
		scriptPath,
	};
}

function parseJsonOutput<T>(stdout: string, stderr: string): T {
	const trimmed = stdout.trim();
	if (!trimmed) {
		throw new Error(stderr.trim() || "backgroundremover wrapper returned no JSON output.");
	}

	try {
		return JSON.parse(trimmed) as T;
	} catch (error) {
		throw new Error(
			error instanceof Error
				? error.message
				: "backgroundremover wrapper returned invalid JSON output.",
		);
	}
}

function isReadyBackgroundRemoverStatus(status: BackgroundRemoverDiagnostics["status"]): boolean {
	return status === "ready" || status === "cpu-only";
}

export async function installBackgroundRemoverRuntime(
	onProgress?: (progress: BackgroundRemoverInstallProgress) => void,
): Promise<BackgroundRemoverInstallResult> {
	if (process.platform !== "win32") {
		return {
			success: false,
			message: "AI background remover installation is currently supported on Windows only.",
		};
	}

	const scriptPath = await resolveInstallScriptPath();
	if (!scriptPath) {
		return {
			success: false,
			message: "Unable to locate install-backgroundremover-runtime.ps1.",
		};
	}

	const installRoot = getBackgroundRemoverRuntimeRoot();
	const powershellPath = process.env.SystemRoot
		? path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
		: "powershell.exe";

	onProgress?.({
		stage: "starting",
		percent: 0,
		message: "Starting AI background remover installation",
	});

	try {
		await fs.mkdir(installRoot, { recursive: true });

		await new Promise<void>((resolve, reject) => {
			const child = spawn(
				powershellPath,
				["-ExecutionPolicy", "Bypass", "-File", scriptPath, "-InstallRoot", installRoot],
				{
					cwd: process.cwd(),
					env: getBackgroundRemoverEnv(),
					windowsHide: true,
				},
			);

			const outputLines: string[] = [];
			const handleLine = (line: string) => {
				const progress = parseBackgroundRemoverInstallProgressLine(line);
				if (progress) {
					onProgress?.(progress);
					return;
				}

				const trimmed = line.trim();
				if (trimmed) {
					outputLines.push(trimmed);
				}
			};

			createInterface({ input: child.stdout }).on("line", handleLine);
			createInterface({ input: child.stderr }).on("line", handleLine);

			child.on("error", reject);
			child.on("close", (code) => {
				if (code === 0) {
					resolve();
					return;
				}

				reject(
					new Error(
						outputLines.join("\n") ||
							`install-backgroundremover-runtime.ps1 exited with code ${code ?? "unknown"}.`,
					),
				);
			});
		});

		const diagnostics = await getBackgroundRemoverDiagnostics();
		if (!isReadyBackgroundRemoverStatus(diagnostics.status)) {
			return {
				success: false,
				message: diagnostics.message,
				error: diagnostics.error ?? diagnostics.message,
				diagnostics,
			};
		}

		onProgress?.({
			stage: "complete",
			percent: 100,
			message: "AI background remover runtime installed",
		});

		return {
			success: true,
			message: `AI background remover installed to ${installRoot}.`,
			diagnostics,
		};
	} catch (error) {
		return {
			success: false,
			message:
				error instanceof Error
					? error.message
					: "Failed to install the AI background remover runtime.",
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export async function getBackgroundRemoverDiagnostics(): Promise<BackgroundRemoverDiagnostics> {
	try {
		const { stdout, stderr, pythonPath, scriptPath } = await runBackgroundRemoverCommand([
			"diagnostics",
		]);
		const diagnostics = parseJsonOutput<BackgroundRemoverDiagnostics>(stdout, stderr);
		return {
			...diagnostics,
			pythonPath: diagnostics.pythonPath ?? pythonPath,
			scriptPath: diagnostics.scriptPath ?? scriptPath,
		};
	} catch (error) {
		return {
			status: "missing-runtime",
			pythonPath: null,
			scriptPath: null,
			ffmpegPath: null,
			torchVersion: null,
			backgroundRemoverInstalled: false,
			cudaAvailable: false,
			gpuName: null,
			gpuMemoryMiB: null,
			recommendedGpuBatchSize: 1,
			recommendedWorkers: 1,
			message:
				error instanceof Error
					? error.message
					: "backgroundremover runtime is not available.",
			error: error instanceof Error ? error.message : String(error),
		};
	}
}

export async function generateBackgroundRemoverCutout(params: {
	inputPath: string;
	outputPath: string;
	model?: string;
	gpuBatchSize?: number;
	workers?: number;
}): Promise<BackgroundRemoverProcessResult> {
	try {
		const args = [
			"process",
			"--input",
			path.resolve(params.inputPath),
			"--output",
			path.resolve(params.outputPath),
			"--model",
			params.model ?? "u2net_human_seg",
		];

		if (typeof params.gpuBatchSize === "number") {
			args.push("--gpu-batch-size", String(params.gpuBatchSize));
		}

		if (typeof params.workers === "number") {
			args.push("--workers", String(params.workers));
		}

		const { stdout, stderr } = await runBackgroundRemoverCommand(args);
		return parseJsonOutput<BackgroundRemoverProcessResult>(stdout, stderr);
	} catch (error) {
		return {
			success: false,
			message:
				error instanceof Error
					? error.message
					: "Failed to generate a backgroundremover webcam cutout.",
			error: error instanceof Error ? error.message : String(error),
		};
	}
}
