import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { app } from "electron";
import type {
	AudioPluginInstance,
	AudioPluginParameterState,
	Vst3PluginDescriptor,
} from "../src/components/video-editor/types";

const execFileAsync = promisify(execFile);
const VST3_EXTENSION = ".vst3";
const VST3_HOST_VENV_NAME = ".venv-vst3host";
const VST3_HOST_SCRIPT_NAME = "vst3_host.py";
const VST3_CACHE_DIRECTORY = path.join(".cache", "vst3-host");
const HOST_MAX_BUFFER_BYTES = 32 * 1024 * 1024;

interface Vst3HostCommandResult {
	stdout: string;
	stderr: string;
	pythonPath: string | null;
	scriptPath: string | null;
}

interface Vst3HostScanResult {
	success: boolean;
	plugins?: Vst3PluginDescriptor[];
	errors?: Array<{ filePath: string; message: string }>;
	message?: string;
	error?: string;
}

interface Vst3HostInspectResult {
	success: boolean;
	plugin?: Vst3PluginDescriptor;
	message?: string;
	error?: string;
}

interface Vst3HostEditorPluginState extends Vst3PluginDescriptor {
	parameters?: AudioPluginParameterState[];
}

interface Vst3HostEditorResult {
	success: boolean;
	plugin?: Vst3HostEditorPluginState;
	message?: string;
	error?: string;
}

interface Vst3HostProcessResult {
	success: boolean;
	path?: string;
	message?: string;
	error?: string;
}

export interface RenderedVst3AudioChainResult {
	success: boolean;
	path?: string;
	cached?: boolean;
	cacheKey?: string;
	usedPlugins?: number;
	message?: string;
	error?: string;
}

function getWorkspaceRoot(): string {
	return process.cwd();
}

function getCandidateVst3Roots(): string[] {
	const commonProgramFiles = process.env.CommonProgramFiles;
	const commonProgramFilesX86 = process.env["CommonProgramFiles(x86)"];
	const userProgramsRoot = path.join(app.getPath("home"), "AppData", "Local", "Programs");

	return [
		commonProgramFiles ? path.join(commonProgramFiles, "VST3") : null,
		commonProgramFilesX86 ? path.join(commonProgramFilesX86, "VST3") : null,
		path.join(userProgramsRoot, "Common", "VST3"),
	].filter((candidate): candidate is string => Boolean(candidate));
}

function getPythonCandidates(): string[] {
	return Array.from(
		new Set(
			[
				process.env.OPENSCREEN_VST3_HOST_PYTHON,
				path.join(getWorkspaceRoot(), VST3_HOST_VENV_NAME, "Scripts", "python.exe"),
				path.join(app.getAppPath(), VST3_HOST_VENV_NAME, "Scripts", "python.exe"),
				path.join(path.dirname(app.getAppPath()), VST3_HOST_VENV_NAME, "Scripts", "python.exe"),
				path.join(process.resourcesPath, VST3_HOST_VENV_NAME, "Scripts", "python.exe"),
			].filter((candidate): candidate is string => Boolean(candidate)),
		),
	);
}

function getScriptCandidates(): string[] {
	return Array.from(
		new Set([
			path.join(getWorkspaceRoot(), "scripts", VST3_HOST_SCRIPT_NAME),
			path.join(app.getAppPath(), "scripts", VST3_HOST_SCRIPT_NAME),
			path.join(path.dirname(app.getAppPath()), "scripts", VST3_HOST_SCRIPT_NAME),
			path.join(process.resourcesPath, "scripts", VST3_HOST_SCRIPT_NAME),
		]),
	);
}

function getFfmpegCandidates(): string[] {
	return Array.from(
		new Set(
			[
				process.env.OPENSCREEN_FFMPEG_PATH,
				path.join(
					getWorkspaceRoot(),
					".venv-backgroundremover",
					"ffmpeg-tools",
					"bin",
					"ffmpeg.exe",
				),
				path.join(
					app.getAppPath(),
					".venv-backgroundremover",
					"ffmpeg-tools",
					"bin",
					"ffmpeg.exe",
				),
				path.join(
					path.dirname(app.getAppPath()),
					".venv-backgroundremover",
					"ffmpeg-tools",
					"bin",
					"ffmpeg.exe",
				),
				path.join(
					process.resourcesPath,
					".venv-backgroundremover",
					"ffmpeg-tools",
					"bin",
					"ffmpeg.exe",
				),
			].filter((candidate): candidate is string => Boolean(candidate)),
		),
	);
}

async function isFile(filePath: string): Promise<boolean> {
	try {
		return (await fs.stat(filePath)).isFile();
	} catch {
		return false;
	}
}

async function resolveExistingFile(candidates: string[]): Promise<string | null> {
	for (const candidate of candidates) {
		if (await isFile(candidate)) {
			return candidate;
		}
	}

	return null;
}

async function resolvePythonPath(): Promise<string | null> {
	const fileCandidate = await resolveExistingFile(getPythonCandidates());
	if (fileCandidate) {
		return fileCandidate;
	}

	for (const command of ["python", "py"]) {
		try {
			await execFileAsync(command, ["-c", "import sys; print(sys.executable)"], {
				cwd: getWorkspaceRoot(),
				windowsHide: true,
				maxBuffer: HOST_MAX_BUFFER_BYTES,
			});
			return command;
		} catch {
			// Try the next command candidate.
		}
	}

	return null;
}

async function resolveScriptPath(): Promise<string | null> {
	return resolveExistingFile(getScriptCandidates());
}

async function resolveFfmpegPath(): Promise<string | null> {
	const fileCandidate = await resolveExistingFile(getFfmpegCandidates());
	if (fileCandidate) {
		return fileCandidate;
	}

	try {
		await execFileAsync("ffmpeg.exe", ["-version"], {
			cwd: getWorkspaceRoot(),
			windowsHide: true,
			maxBuffer: HOST_MAX_BUFFER_BYTES,
		});
		return "ffmpeg.exe";
	} catch {
		return null;
	}
}

async function runVst3HostCommand(args: string[]): Promise<Vst3HostCommandResult> {
	const [pythonPath, scriptPath] = await Promise.all([resolvePythonPath(), resolveScriptPath()]);
	if (!pythonPath || !scriptPath) {
		throw new Error(
			"VST3 host runtime is not available. Expected scripts/vst3_host.py and a Python environment with pedalboard installed.",
		);
	}

	const result = await execFileAsync(pythonPath, [scriptPath, ...args], {
		cwd: getWorkspaceRoot(),
		windowsHide: true,
		maxBuffer: HOST_MAX_BUFFER_BYTES,
	});

	return {
		stdout: result.stdout,
		stderr: result.stderr,
		pythonPath,
		scriptPath,
	};
}

function parseHostJsonOutput<T>(stdout: string, stderr: string): T {
	const trimmed = stdout.trim();
	if (!trimmed) {
		throw new Error(stderr.trim() || "VST3 host returned no JSON output.");
	}

	try {
		return JSON.parse(trimmed) as T;
	} catch (error) {
		throw new Error(error instanceof Error ? error.message : "VST3 host returned invalid JSON.");
	}
}

function toPluginName(filePath: string): string {
	return path.basename(filePath).replace(/\.vst3$/i, "") || "VST3 Plugin";
}

function normalizeParameterForHost(parameter: AudioPluginParameterState): {
	id: string;
	value: AudioPluginParameterState["value"];
} {
	return {
		id: parameter.id,
		value: parameter.value,
	};
}

function serializePluginChainForHost(
	plugins: AudioPluginInstance[],
): Array<{ filePath: string; parameters: Array<{ id: string; value: AudioPluginParameterState["value"] }> }> {
	return plugins
		.filter((plugin) => plugin.enabled && !plugin.bypassed)
		.map((plugin) => ({
			filePath: plugin.filePath,
			parameters: plugin.parameters.map(normalizeParameterForHost),
		}));
}

async function getFileFingerprint(filePath: string): Promise<{
	path: string;
	size: number;
	mtimeMs: number;
}> {
	const resolvedPath = path.resolve(filePath);
	const stats = await fs.stat(resolvedPath);
	return {
		path: resolvedPath,
		size: stats.size,
		mtimeMs: Math.round(stats.mtimeMs),
	};
}

async function computePluginChainCacheKey(
	inputPath: string,
	plugins: AudioPluginInstance[],
): Promise<string> {
	const activeChain = serializePluginChainForHost(plugins);
	const [inputFingerprint, pluginFingerprints] = await Promise.all([
		getFileFingerprint(inputPath),
		Promise.all(
			activeChain.map(async (plugin) => ({
				...(await getFileFingerprint(plugin.filePath)),
				parameters: plugin.parameters,
			})),
		),
	]);

	return createHash("sha256")
		.update(
			JSON.stringify({
				version: 1,
				input: inputFingerprint,
				plugins: pluginFingerprints,
			}),
		)
		.digest("hex");
}

function getCacheRoot(): string {
	return path.join(getWorkspaceRoot(), VST3_CACHE_DIRECTORY);
}

async function createFallbackDescriptor(
	filePath: string,
	discoveredFrom: "system" | "custom",
): Promise<Vst3PluginDescriptor | null> {
	const normalizedPath = path.resolve(filePath);
	if (path.extname(normalizedPath).toLowerCase() !== VST3_EXTENSION) {
		return null;
	}

	try {
		const stats = await fs.stat(normalizedPath);
		if (!stats.isFile() && !stats.isDirectory()) {
			return null;
		}
	} catch {
		return null;
	}

	return {
		id: normalizedPath,
		name: toPluginName(normalizedPath),
		filePath: normalizedPath,
		vendor: null,
		discoveredFrom,
		version: null,
		isEffect: true,
		isInstrument: false,
		supportsEditor: false,
		validationError: null,
	};
}

async function scanDirectoryForVst3Plugins(
	rootPath: string,
	maxDepth: number,
	depth = 0,
): Promise<Vst3PluginDescriptor[]> {
	if (depth > maxDepth) {
		return [];
	}

	let entries;
	try {
		entries = await fs.readdir(rootPath, { withFileTypes: true });
	} catch {
		return [];
	}

	const discovered: Vst3PluginDescriptor[] = [];

	for (const entry of entries) {
		const entryPath = path.join(rootPath, entry.name);
		if (entry.name.toLowerCase().endsWith(VST3_EXTENSION)) {
			const descriptor = await createFallbackDescriptor(entryPath, "system");
			if (descriptor) {
				discovered.push(descriptor);
			}
			continue;
		}

		if (entry.isDirectory()) {
			discovered.push(...(await scanDirectoryForVst3Plugins(entryPath, maxDepth, depth + 1)));
		}
	}

	return discovered;
}

export async function createVst3PluginDescriptor(
	filePath: string,
	discoveredFrom: "system" | "custom",
): Promise<Vst3PluginDescriptor | null> {
	try {
		const { stdout, stderr } = await runVst3HostCommand([
			"inspect",
			"--plugin",
			path.resolve(filePath),
			"--discovered-from",
			discoveredFrom,
		]);
		const result = parseHostJsonOutput<Vst3HostInspectResult>(stdout, stderr);
		if (!result.success || !result.plugin) {
			throw new Error(result.message || result.error || "Failed to inspect VST3 plugin.");
		}

		return result.plugin;
	} catch (error) {
		const fallback = await createFallbackDescriptor(filePath, discoveredFrom);
		if (!fallback) {
			return null;
		}

		return {
			...fallback,
			validationError: error instanceof Error ? error.message : String(error),
		};
	}
}

export async function scanSystemVst3Plugins(): Promise<Vst3PluginDescriptor[]> {
	try {
		const roots = getCandidateVst3Roots();
		const args = ["scan", ...roots.flatMap((root) => ["--root", root])];
		const { stdout, stderr } = await runVst3HostCommand(args);
		const result = parseHostJsonOutput<Vst3HostScanResult>(stdout, stderr);
		if (!result.success) {
			throw new Error(result.message || result.error || "Failed to scan VST3 plugins.");
		}

		return [...(result.plugins ?? [])].sort((left, right) => left.name.localeCompare(right.name));
	} catch (error) {
		const roots = getCandidateVst3Roots();
		const found = await Promise.all(roots.map((root) => scanDirectoryForVst3Plugins(root, 4)));
		const unique = new Map<string, Vst3PluginDescriptor>();

		for (const descriptors of found) {
			for (const descriptor of descriptors) {
				unique.set(descriptor.filePath, {
					...descriptor,
					validationError: error instanceof Error ? error.message : String(error),
				});
			}
		}

		return [...unique.values()].sort((left, right) => left.name.localeCompare(right.name));
	}
}

export async function showVst3PluginEditor(
	filePath: string,
	parameters: AudioPluginParameterState[],
): Promise<{
	plugin: Vst3PluginDescriptor;
	parameters: AudioPluginParameterState[];
}> {
	const { stdout, stderr } = await runVst3HostCommand([
		"show-editor",
		"--plugin",
		path.resolve(filePath),
		"--state-json",
		JSON.stringify(parameters.map(normalizeParameterForHost)),
	]);
	const result = parseHostJsonOutput<Vst3HostEditorResult>(stdout, stderr);
	if (!result.success || !result.plugin) {
		throw new Error(result.message || result.error || "Failed to open the VST3 plugin editor.");
	}

	return {
		plugin: {
			id: result.plugin.id,
			name: result.plugin.name,
			filePath: result.plugin.filePath,
			vendor: result.plugin.vendor,
			discoveredFrom: result.plugin.discoveredFrom,
			version: result.plugin.version ?? null,
			isEffect: result.plugin.isEffect,
			isInstrument: result.plugin.isInstrument,
			supportsEditor: result.plugin.supportsEditor,
			validationError: result.plugin.validationError ?? null,
		},
		parameters: result.plugin.parameters ?? [],
	};
}

export async function renderVst3AudioChain(
	inputPath: string,
	plugins: AudioPluginInstance[],
): Promise<RenderedVst3AudioChainResult> {
	const activePlugins = plugins.filter((plugin) => plugin.enabled && !plugin.bypassed);
	if (activePlugins.length === 0) {
		return {
			success: true,
			path: path.resolve(inputPath),
			cached: true,
			cacheKey: undefined,
			usedPlugins: 0,
		};
	}

	const cacheKey = await computePluginChainCacheKey(inputPath, activePlugins);
	const cacheRoot = getCacheRoot();
	const outputPath = path.join(cacheRoot, `${cacheKey}.wav`);

	if (await isFile(outputPath)) {
		return {
			success: true,
			path: outputPath,
			cached: true,
			cacheKey,
			usedPlugins: activePlugins.length,
		};
	}

	const ffmpegPath = await resolveFfmpegPath();
	if (!ffmpegPath) {
		throw new Error(
			"FFmpeg is required to render VST3 audio chains, but no ffmpeg executable was found.",
		);
	}

	await fs.mkdir(cacheRoot, { recursive: true });

	const { stdout, stderr } = await runVst3HostCommand([
		"process",
		"--input",
		path.resolve(inputPath),
		"--output",
		outputPath,
		"--ffmpeg",
		ffmpegPath,
		"--chain-json",
		JSON.stringify(serializePluginChainForHost(activePlugins)),
	]);
	const result = parseHostJsonOutput<Vst3HostProcessResult>(stdout, stderr);
	if (!result.success || !result.path) {
		throw new Error(result.message || result.error || "Failed to render the VST3 audio chain.");
	}

	return {
		success: true,
		path: result.path,
		cached: false,
		cacheKey,
		usedPlugins: activePlugins.length,
	};
}
