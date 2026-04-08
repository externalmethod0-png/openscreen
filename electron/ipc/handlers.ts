import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
	app,
	BrowserWindow,
	desktopCapturer,
	dialog,
	ipcMain,
	screen,
	shell,
	systemPreferences,
} from "electron";
import {
	normalizeProjectMedia,
	normalizeRecordingSession,
	type ProjectMedia,
	type RecordingSession,
	type StoreRecordedSessionInput,
} from "../../src/lib/recordingSession";
import { normalizeRecordingPluginIds } from "../../src/lib/recordingPlugins";
import { normalizeSessionPresetId } from "../../src/lib/sessionPresets";
import {
	generateBackgroundRemoverCutout,
	getBackgroundRemoverDiagnostics,
	installBackgroundRemoverRuntime,
} from "../backgroundRemover";
import { mainT } from "../i18n";
import { transcribeAudioBufferWithLocalWhisper, transcribeWithLocalWhisper } from "../localWhisper";
import { RECORDINGS_DIR } from "../main";
import {
	connectSocialProvider,
	disconnectSocialProvider,
	getSocialPublishingState,
	publishSocialExport,
	saveSocialProviderConfig,
	selectSocialProviderAccount,
} from "../socialPublishing";
import {
	createVst3PluginDescriptor,
	renderVst3AudioChain,
	scanSystemVst3Plugins,
	showVst3PluginEditor,
} from "../vst3";

const PROJECT_FILE_EXTENSION = "openscreen";
const BACKGROUND_REMOVER_INSTALL_PROGRESS_CHANNEL = "backgroundremover-install-progress";
const SHORTCUTS_FILE = path.join(app.getPath("userData"), "shortcuts.json");
const RECORDING_SESSION_SUFFIX = ".session.json";
const ALLOWED_IMPORT_VIDEO_EXTENSIONS = new Set([".webm", ".mp4", ".mov", ".avi", ".mkv"]);
const ALLOWED_IMPORT_AUDIO_EXTENSIONS = new Set([".webm", ".wav", ".mp3", ".m4a", ".ogg", ".opus"]);
const KEYSEE_EXECUTABLE_NAME = "keysee.exe";
const ALLOWED_VST3_EXTENSIONS = new Set([".vst3"]);

type KeyseeCandidateSource = "configured" | "bundled" | "sidecar" | "installed";

interface KeyseeCandidatePath {
	filePath: string;
	source: KeyseeCandidateSource;
}

/**
 * Paths explicitly approved by the user via file picker dialogs or project loads.
 * These are added at runtime when the user selects files from outside the default directories.
 */
const approvedPaths = new Set<string>();
const ALLOWED_SEGMENTATION_MODEL_EXTENSIONS = new Set([".tflite", ".task"]);

function approveFilePath(filePath: string): void {
	approvedPaths.add(path.resolve(filePath));
}

function getAllowedReadDirs(): string[] {
	const dirs = [RECORDINGS_DIR];

	try {
		if (app.isPackaged) {
			dirs.push(path.join(process.resourcesPath, "assets"));
		} else {
			dirs.push(path.join(app.getAppPath(), "public"));
		}
	} catch {
		// Ignore resolution errors and keep the default recording dir.
	}

	return dirs;
}

function isPathWithinDir(filePath: string, dirPath: string): boolean {
	const resolved = path.resolve(filePath);
	const resolvedDir = path.resolve(dirPath);
	return resolved === resolvedDir || resolved.startsWith(resolvedDir + path.sep);
}

function isPathAllowed(filePath: string): boolean {
	const resolved = path.resolve(filePath);
	if (approvedPaths.has(resolved)) return true;
	return getAllowedReadDirs().some((dir) => isPathWithinDir(resolved, dir));
}

function hasAllowedImportVideoExtension(filePath: string): boolean {
	return ALLOWED_IMPORT_VIDEO_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

function isKeyseeExecutablePath(filePath?: string | null): filePath is string {
	if (typeof filePath !== "string") {
		return false;
	}

	const trimmed = filePath.trim();
	if (!trimmed || path.extname(trimmed).toLowerCase() !== ".exe") {
		return false;
	}

	return path.basename(trimmed).toLowerCase() === KEYSEE_EXECUTABLE_NAME;
}

async function fileExists(filePath: string): Promise<boolean> {
	try {
		const stats = await fs.stat(filePath);
		return stats.isFile();
	} catch {
		return false;
	}
}

async function approveReadableSegmentationModelPath(
	filePath?: string | null,
): Promise<string | null> {
	const normalizedPath = normalizeVideoSourcePath(filePath);
	if (!normalizedPath) {
		return null;
	}

	if (!ALLOWED_SEGMENTATION_MODEL_EXTENSIONS.has(path.extname(normalizedPath).toLowerCase())) {
		return null;
	}

	if (!(await fileExists(normalizedPath))) {
		return null;
	}

	approveFilePath(normalizedPath);
	return normalizedPath;
}

function getKeyseeCandidatePaths(configuredPath?: string | null): KeyseeCandidatePath[] {
	if (process.platform !== "win32") {
		return [];
	}

	const candidates: Array<KeyseeCandidatePath | null> = [
		configuredPath ? { filePath: configuredPath, source: "configured" } : null,
		{
			filePath: path.join(process.resourcesPath, "plugins", "keysee", "Keysee.exe"),
			source: "bundled",
		},
		{
			filePath: path.join(process.cwd(), "resources", "plugins", "keysee", "Keysee.exe"),
			source: "bundled",
		},
		{
			filePath: path.join(app.getAppPath(), "resources", "plugins", "keysee", "Keysee.exe"),
			source: "bundled",
		},
		{
			filePath: path.join(path.dirname(app.getAppPath()), "resources", "plugins", "keysee", "Keysee.exe"),
			source: "bundled",
		},
		{
			filePath: path.join(path.dirname(app.getPath("exe")), "Keysee.exe"),
			source: "sidecar",
		},
		process.env.LOCALAPPDATA
			? {
					filePath: path.join(process.env.LOCALAPPDATA, "Programs", "Keysee", "Keysee.exe"),
					source: "installed",
				}
			: null,
		process.env.PROGRAMFILES
			? {
					filePath: path.join(process.env.PROGRAMFILES, "Keysee", "Keysee.exe"),
					source: "installed",
				}
			: null,
		process.env["PROGRAMFILES(X86)"]
			? {
					filePath: path.join(process.env["PROGRAMFILES(X86)"], "Keysee", "Keysee.exe"),
					source: "installed",
				}
			: null,
	];

	const unique = new Set<string>();
	const result: KeyseeCandidatePath[] = [];
	for (const candidate of candidates) {
		if (!candidate || !isKeyseeExecutablePath(candidate.filePath)) {
			continue;
		}
		const normalizedPath = path.normalize(candidate.filePath);
		if (unique.has(normalizedPath)) {
			continue;
		}
		unique.add(normalizedPath);
		result.push({
			filePath: normalizedPath,
			source: candidate.source,
		});
	}
	return result;
}

async function resolveKeyseeExecutable(configuredPath?: string | null) {
	if (process.platform !== "win32") {
		return {
			supported: false,
			configuredPath: configuredPath ?? null,
			resolvedPath: null,
			exists: false,
			autoDetected: false,
			bundled: false,
			source: null,
			message: "Keysee integration is currently supported on Windows only.",
		};
	}

	const candidates = getKeyseeCandidatePaths(configuredPath);

	for (const candidate of candidates) {
		if (await fileExists(candidate.filePath)) {
			return {
				supported: true,
				configuredPath: configuredPath ?? null,
				resolvedPath: candidate.filePath,
				exists: true,
				autoDetected:
					candidate.source !== "configured",
				bundled: candidate.source === "bundled",
				source: candidate.source,
			};
		}
	}

	return {
		supported: true,
		configuredPath: configuredPath ?? null,
		resolvedPath: null,
		exists: false,
		autoDetected: false,
		bundled: false,
		source: null,
		message: isKeyseeExecutablePath(configuredPath)
			? "Configured Keysee.exe was not found."
			: "Keysee runtime was not found. The bundled plugin files or a standard Keysee installation are missing.",
	};
}

async function approveReadableVideoPath(
	filePath?: string | null,
	trustedDirs?: string[],
): Promise<string | null> {
	return approveReadableMediaPath(filePath, "video", trustedDirs);
}

async function approveReadableAudioPath(
	filePath?: string | null,
	trustedDirs?: string[],
): Promise<string | null> {
	return approveReadableMediaPath(filePath, "audio", trustedDirs);
}

async function approveReadableMediaPath(
	filePath: string | null | undefined,
	kind: "video" | "audio",
	trustedDirs?: string[],
): Promise<string | null> {
	const normalizedPath = normalizeVideoSourcePath(filePath);
	if (!normalizedPath) {
		return null;
	}

	if (isPathAllowed(normalizedPath)) {
		return normalizedPath;
	}

	const hasAllowedExtension =
		kind === "video"
			? hasAllowedImportVideoExtension(normalizedPath)
			: ALLOWED_IMPORT_AUDIO_EXTENSIONS.has(path.extname(normalizedPath).toLowerCase());
	if (!hasAllowedExtension) {
		return null;
	}

	// When called with trustedDirs (e.g. from project load), only auto-approve
	// paths within those directories. This prevents malicious project files from
	// approving reads to arbitrary filesystem locations.
	if (trustedDirs) {
		const resolved = path.resolve(normalizedPath);
		const withinTrusted = trustedDirs.some((dir) => isPathWithinDir(resolved, dir));
		if (!withinTrusted) {
			return null;
		}
	}

	try {
		const stats = await fs.stat(normalizedPath);
		if (!stats.isFile()) {
			return null;
		}
	} catch {
		return null;
	}

	approveFilePath(normalizedPath);
	return normalizedPath;
}

function resolveRecordingOutputPath(fileName: string): string {
	const trimmed = fileName.trim();
	if (!trimmed) {
		throw new Error("Invalid recording file name");
	}

	const parsedPath = path.parse(trimmed);
	const hasTraversalSegments = trimmed.split(/[\\/]+/).some((segment) => segment === "..");
	const isNestedPath =
		parsedPath.dir !== "" ||
		path.isAbsolute(trimmed) ||
		trimmed.includes("/") ||
		trimmed.includes("\\");
	if (hasTraversalSegments || isNestedPath || parsedPath.base !== trimmed) {
		throw new Error("Recording file name must not contain path segments");
	}

	return path.join(RECORDINGS_DIR, parsedPath.base);
}

function resolveBackgroundRemoverOutputPath(inputPath: string): string {
	const parsed = path.parse(inputPath);
	return path.join(RECORDINGS_DIR, `${parsed.name}.ai-cutout.webm`);
}

async function getApprovedProjectSession(
	project: unknown,
	projectFilePath?: string,
): Promise<RecordingSession | null> {
	if (!project || typeof project !== "object") {
		return null;
	}

	const rawProject = project as { media?: unknown; videoPath?: unknown };
	const media: ProjectMedia | null =
		normalizeProjectMedia(rawProject.media) ??
		(typeof rawProject.videoPath === "string"
			? {
					screenVideoPath: normalizeVideoSourcePath(rawProject.videoPath) ?? rawProject.videoPath,
				}
			: null);

	if (!media) {
		return null;
	}

	// Only auto-approve media paths within the project's directory or RECORDINGS_DIR.
	// This prevents crafted project files from approving reads to arbitrary locations.
	const trustedDirs = [RECORDINGS_DIR];
	if (projectFilePath) {
		trustedDirs.push(path.dirname(path.resolve(projectFilePath)));
	}

	const screenVideoPath = await approveReadableVideoPath(media.screenVideoPath, trustedDirs);
	if (!screenVideoPath) {
		throw new Error("Project references an invalid or unsupported screen video path");
	}

	const webcamVideoPath = media.webcamVideoPath
		? await approveReadableVideoPath(media.webcamVideoPath, trustedDirs)
		: undefined;
	if (media.webcamVideoPath && !webcamVideoPath) {
		throw new Error("Project references an invalid or unsupported webcam video path");
	}

	const micAudioPath = media.micAudioPath
		? await approveReadableAudioPath(media.micAudioPath, trustedDirs)
		: undefined;
	if (media.micAudioPath && !micAudioPath) {
		throw new Error("Project references an invalid or unsupported microphone audio path");
	}

	const systemAudioPath = media.systemAudioPath
		? await approveReadableAudioPath(media.systemAudioPath, trustedDirs)
		: undefined;
	if (media.systemAudioPath && !systemAudioPath) {
		throw new Error("Project references an invalid or unsupported system audio path");
	}

	const rawEditor =
		"editor" in project && project.editor && typeof project.editor === "object"
			? (project.editor as { webcamSegmentationModelPath?: unknown })
			: null;
	if (typeof rawEditor?.webcamSegmentationModelPath === "string") {
		await approveReadableSegmentationModelPath(rawEditor.webcamSegmentationModelPath);
	}

	return {
		screenVideoPath,
		...(webcamVideoPath ? { webcamVideoPath } : {}),
		...(micAudioPath ? { micAudioPath } : {}),
		...(systemAudioPath ? { systemAudioPath } : {}),
		createdAt: Date.now(),
	};
}

type SelectedSource = {
	name: string;
	[key: string]: unknown;
};

let selectedSource: SelectedSource | null = null;
let currentProjectPath: string | null = null;
let currentRecordingSession: RecordingSession | null = null;

async function ensureSelectedSource(): Promise<SelectedSource | null> {
	if (selectedSource) {
		return selectedSource;
	}

	try {
		const primaryDisplay = screen.getPrimaryDisplay();
		const sources = await desktopCapturer.getSources({
			types: ["screen"],
			thumbnailSize: { width: 1, height: 1 },
			fetchWindowIcons: false,
		});
		const preferredSource =
			sources.find((source) => Number(source.display_id) === primaryDisplay.id) ??
			sources.find((source) => source.id.startsWith("screen:")) ??
			sources[0];

		if (!preferredSource) {
			return null;
		}

		selectedSource = {
			id: preferredSource.id,
			name: preferredSource.name,
			display_id: preferredSource.display_id,
			thumbnail: null,
			appIcon: null,
		};
		return selectedSource;
	} catch (error) {
		console.warn("Unable to auto-select a default screen source:", error);
		return null;
	}
}

function normalizePath(filePath: string) {
	return path.resolve(filePath);
}

function normalizeVideoSourcePath(videoPath?: string | null): string | null {
	if (typeof videoPath !== "string") {
		return null;
	}

	const trimmed = videoPath.trim();
	if (!trimmed) {
		return null;
	}

	if (/^file:\/\//i.test(trimmed)) {
		try {
			return fileURLToPath(trimmed);
		} catch {
			// Fall through and keep best-effort string path below.
		}
	}

	return trimmed;
}

function isTrustedProjectPath(filePath?: string | null) {
	if (!filePath || !currentProjectPath) {
		return false;
	}
	return normalizePath(filePath) === normalizePath(currentProjectPath);
}

function setCurrentRecordingSessionState(session: RecordingSession | null) {
	currentRecordingSession = session;
}

function getSessionManifestPathForVideo(videoPath: string) {
	const parsed = path.parse(videoPath);
	const baseName = parsed.name.endsWith("-webcam")
		? parsed.name.slice(0, -"-webcam".length)
		: parsed.name;
	return path.join(parsed.dir, `${baseName}${RECORDING_SESSION_SUFFIX}`);
}

async function loadRecordedSessionForVideoPath(
	videoPath: string,
): Promise<RecordingSession | null> {
	const normalizedVideoPath = normalizeVideoSourcePath(videoPath);
	if (!normalizedVideoPath) {
		return null;
	}

	try {
		const manifestPath = getSessionManifestPathForVideo(normalizedVideoPath);
		const content = await fs.readFile(manifestPath, "utf-8");
		const session = normalizeRecordingSession(JSON.parse(content));
		if (!session) {
			return null;
		}

		const normalizedSession: RecordingSession = {
			...session,
			screenVideoPath: normalizeVideoSourcePath(session.screenVideoPath) ?? session.screenVideoPath,
			...(session.webcamVideoPath
				? {
						webcamVideoPath:
							normalizeVideoSourcePath(session.webcamVideoPath) ?? session.webcamVideoPath,
					}
				: {}),
			...(session.micAudioPath
				? {
						micAudioPath:
							normalizeVideoSourcePath(session.micAudioPath) ?? session.micAudioPath,
					}
				: {}),
			...(session.systemAudioPath
				? {
						systemAudioPath:
							normalizeVideoSourcePath(session.systemAudioPath) ?? session.systemAudioPath,
					}
				: {}),
		};

		const targetPath = normalizePath(normalizedVideoPath);
		const screenMatches = normalizePath(normalizedSession.screenVideoPath) === targetPath;
		const webcamMatches = normalizedSession.webcamVideoPath
			? normalizePath(normalizedSession.webcamVideoPath) === targetPath
			: false;

		return screenMatches || webcamMatches ? normalizedSession : null;
	} catch {
		return null;
	}
}

async function storeRecordedSessionFiles(payload: StoreRecordedSessionInput) {
	const createdAt =
		typeof payload.createdAt === "number" && Number.isFinite(payload.createdAt)
			? payload.createdAt
			: Date.now();
	const plugins = normalizeRecordingPluginIds(payload.plugins);
	const presetId = normalizeSessionPresetId(payload.presetId);
	const markers =
		Array.isArray(payload.markers) && payload.markers.length > 0 ? payload.markers : undefined;
	const screenVideoPath = resolveRecordingOutputPath(payload.screen.fileName);
	await fs.writeFile(screenVideoPath, Buffer.from(payload.screen.videoData));

	let webcamVideoPath: string | undefined;
	if (payload.webcam) {
		webcamVideoPath = resolveRecordingOutputPath(payload.webcam.fileName);
		await fs.writeFile(webcamVideoPath, Buffer.from(payload.webcam.videoData));
	}

	let micAudioPath: string | undefined;
	if (payload.mic) {
		micAudioPath = resolveRecordingOutputPath(payload.mic.fileName);
		await fs.writeFile(micAudioPath, Buffer.from(payload.mic.audioData));
	}

	let systemAudioPath: string | undefined;
	if (payload.system) {
		systemAudioPath = resolveRecordingOutputPath(payload.system.fileName);
		await fs.writeFile(systemAudioPath, Buffer.from(payload.system.audioData));
	}

	const session: RecordingSession = {
		screenVideoPath,
		...(webcamVideoPath ? { webcamVideoPath } : {}),
		...(micAudioPath ? { micAudioPath } : {}),
		...(systemAudioPath ? { systemAudioPath } : {}),
		createdAt,
		plugins,
		presetId,
		...(markers ? { markers } : {}),
	};
	setCurrentRecordingSessionState(session);
	currentProjectPath = null;

	const telemetryPath = `${screenVideoPath}.cursor.json`;
	if (pendingCursorSamples.length > 0) {
		await fs.writeFile(
			telemetryPath,
			JSON.stringify({ version: CURSOR_TELEMETRY_VERSION, samples: pendingCursorSamples }, null, 2),
			"utf-8",
		);
	}
	pendingCursorSamples = [];

	const sessionManifestPath = path.join(
		RECORDINGS_DIR,
		`${path.parse(payload.screen.fileName).name}${RECORDING_SESSION_SUFFIX}`,
	);
	await fs.writeFile(sessionManifestPath, JSON.stringify(session, null, 2), "utf-8");

	return {
		success: true,
		path: screenVideoPath,
		session,
		message: "Recording session stored successfully",
	};
}

const CURSOR_TELEMETRY_VERSION = 1;
const CURSOR_SAMPLE_INTERVAL_MS = 100;
const MAX_CURSOR_SAMPLES = 60 * 60 * 10; // 1 hour @ 10Hz

interface CursorTelemetryPoint {
	timeMs: number;
	cx: number;
	cy: number;
}

let cursorCaptureInterval: NodeJS.Timeout | null = null;
let cursorCaptureStartTimeMs = 0;
let activeCursorSamples: CursorTelemetryPoint[] = [];
let pendingCursorSamples: CursorTelemetryPoint[] = [];

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function stopCursorCapture() {
	if (cursorCaptureInterval) {
		clearInterval(cursorCaptureInterval);
		cursorCaptureInterval = null;
	}
}

function sampleCursorPoint() {
	const cursor = screen.getCursorScreenPoint();
	const sourceDisplayId = Number(selectedSource?.display_id);
	const sourceDisplay = Number.isFinite(sourceDisplayId)
		? (screen.getAllDisplays().find((display) => display.id === sourceDisplayId) ?? null)
		: null;
	const display = sourceDisplay ?? screen.getDisplayNearestPoint(cursor);
	const bounds = display.bounds;
	const width = Math.max(1, bounds.width);
	const height = Math.max(1, bounds.height);

	const cx = clamp((cursor.x - bounds.x) / width, 0, 1);
	const cy = clamp((cursor.y - bounds.y) / height, 0, 1);

	activeCursorSamples.push({
		timeMs: Math.max(0, Date.now() - cursorCaptureStartTimeMs),
		cx,
		cy,
	});

	if (activeCursorSamples.length > MAX_CURSOR_SAMPLES) {
		activeCursorSamples.shift();
	}
}

export function registerIpcHandlers(
	createEditorWindow: () => void,
	createSourceSelectorWindow: () => BrowserWindow,
	getMainWindow: () => BrowserWindow | null,
	getSourceSelectorWindow: () => BrowserWindow | null,
	onRecordingStateChange?: (recording: boolean, sourceName: string) => void,
) {
	ipcMain.handle("get-sources", async (_, opts) => {
		const sources = await desktopCapturer.getSources(opts);
		return sources.map((source) => ({
			id: source.id,
			name: source.name,
			display_id: source.display_id,
			thumbnail: source.thumbnail ? source.thumbnail.toDataURL() : null,
			appIcon: source.appIcon ? source.appIcon.toDataURL() : null,
		}));
	});

	ipcMain.handle("select-source", (_, source: SelectedSource) => {
		selectedSource = source;
		const sourceSelectorWin = getSourceSelectorWindow();
		if (sourceSelectorWin) {
			sourceSelectorWin.close();
		}
		return selectedSource;
	});

	ipcMain.handle("get-selected-source", async () => {
		return await ensureSelectedSource();
	});

	ipcMain.handle("request-camera-access", async () => {
		if (process.platform !== "darwin") {
			return { success: true, granted: true, status: "granted" };
		}

		try {
			const status = systemPreferences.getMediaAccessStatus("camera");
			if (status === "granted") {
				return { success: true, granted: true, status };
			}

			if (status === "not-determined") {
				const granted = await systemPreferences.askForMediaAccess("camera");
				return {
					success: true,
					granted,
					status: granted ? "granted" : systemPreferences.getMediaAccessStatus("camera"),
				};
			}

			return { success: true, granted: false, status };
		} catch (error) {
			console.error("Failed to request camera access:", error);
			return {
				success: false,
				granted: false,
				status: "unknown",
				error: String(error),
			};
		}
	});

	ipcMain.handle("open-source-selector", () => {
		const sourceSelectorWin = getSourceSelectorWindow();
		if (sourceSelectorWin) {
			sourceSelectorWin.focus();
			return;
		}
		createSourceSelectorWindow();
	});

	ipcMain.handle("switch-to-editor", () => {
		const mainWin = getMainWindow();
		if (mainWin) {
			mainWin.close();
		}
		createEditorWindow();
	});

	ipcMain.handle("store-recorded-session", async (_, payload: StoreRecordedSessionInput) => {
		try {
			return await storeRecordedSessionFiles(payload);
		} catch (error) {
			console.error("Failed to store recording session:", error);
			return {
				success: false,
				message: "Failed to store recording session",
				error: String(error),
			};
		}
	});

	ipcMain.handle("store-recorded-video", async (_, videoData: ArrayBuffer, fileName: string) => {
		try {
			return await storeRecordedSessionFiles({
				screen: { videoData, fileName },
				createdAt: Date.now(),
			});
		} catch (error) {
			console.error("Failed to store recorded video:", error);
			return {
				success: false,
				message: "Failed to store recorded video",
				error: String(error),
			};
		}
	});

	ipcMain.handle("get-recorded-video-path", async () => {
		try {
			if (currentRecordingSession?.screenVideoPath) {
				return { success: true, path: currentRecordingSession.screenVideoPath };
			}

			const files = await fs.readdir(RECORDINGS_DIR);
			const videoFiles = files.filter(
				(file) => file.endsWith(".webm") && !file.endsWith("-webcam.webm"),
			);

			if (videoFiles.length === 0) {
				return { success: false, message: "No recorded video found" };
			}

			const latestVideo = videoFiles.sort().reverse()[0];
			const videoPath = path.join(RECORDINGS_DIR, latestVideo);

			return { success: true, path: videoPath };
		} catch (error) {
			console.error("Failed to get video path:", error);
			return { success: false, message: "Failed to get video path", error: String(error) };
		}
	});

	ipcMain.handle("read-binary-file", async (_, inputPath: string) => {
		try {
			const normalizedPath = normalizeVideoSourcePath(inputPath);
			if (!normalizedPath) {
				return { success: false, message: "Invalid file path" };
			}

			if (!isPathAllowed(normalizedPath)) {
				console.warn(
					"[read-binary-file] Rejected path outside allowed directories:",
					normalizedPath,
				);
				return { success: false, message: "Access denied: path outside allowed directories" };
			}

			const data = await fs.readFile(normalizedPath);
			return {
				success: true,
				data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
				path: normalizedPath,
			};
		} catch (error) {
			console.error("Failed to read binary file:", error);
			return {
				success: false,
				message: "Failed to read binary file",
				error: String(error),
			};
		}
	});

	ipcMain.handle("set-recording-state", (_, recording: boolean) => {
		if (recording) {
			stopCursorCapture();
			activeCursorSamples = [];
			pendingCursorSamples = [];
			cursorCaptureStartTimeMs = Date.now();
			sampleCursorPoint();
			cursorCaptureInterval = setInterval(sampleCursorPoint, CURSOR_SAMPLE_INTERVAL_MS);
		} else {
			stopCursorCapture();
			pendingCursorSamples = [...activeCursorSamples];
			activeCursorSamples = [];
		}

		const source = selectedSource || { name: "Screen" };
		if (onRecordingStateChange) {
			onRecordingStateChange(recording, source.name);
		}
	});

	ipcMain.handle("get-cursor-telemetry", async (_, videoPath?: string) => {
		const targetVideoPath = normalizeVideoSourcePath(
			videoPath ?? currentRecordingSession?.screenVideoPath,
		);
		if (!targetVideoPath) {
			return { success: true, samples: [] };
		}

		if (!isPathAllowed(targetVideoPath)) {
			console.warn(
				"[get-cursor-telemetry] Rejected path outside allowed directories:",
				targetVideoPath,
			);
			return { success: true, samples: [] };
		}

		const telemetryPath = `${targetVideoPath}.cursor.json`;
		try {
			const content = await fs.readFile(telemetryPath, "utf-8");
			const parsed = JSON.parse(content);
			const rawSamples = Array.isArray(parsed)
				? parsed
				: Array.isArray(parsed?.samples)
					? parsed.samples
					: [];

			const samples: CursorTelemetryPoint[] = rawSamples
				.filter((sample: unknown) => Boolean(sample && typeof sample === "object"))
				.map((sample: unknown) => {
					const point = sample as Partial<CursorTelemetryPoint>;
					return {
						timeMs:
							typeof point.timeMs === "number" && Number.isFinite(point.timeMs)
								? Math.max(0, point.timeMs)
								: 0,
						cx:
							typeof point.cx === "number" && Number.isFinite(point.cx)
								? clamp(point.cx, 0, 1)
								: 0.5,
						cy:
							typeof point.cy === "number" && Number.isFinite(point.cy)
								? clamp(point.cy, 0, 1)
								: 0.5,
					};
				})
				.sort((a: CursorTelemetryPoint, b: CursorTelemetryPoint) => a.timeMs - b.timeMs);

			return { success: true, samples };
		} catch (error) {
			const nodeError = error as NodeJS.ErrnoException;
			if (nodeError.code === "ENOENT") {
				return { success: true, samples: [] };
			}
			console.error("Failed to load cursor telemetry:", error);
			return {
				success: false,
				message: "Failed to load cursor telemetry",
				error: String(error),
				samples: [],
			};
		}
	});

	ipcMain.handle("open-external-url", async (_, url: string) => {
		try {
			await shell.openExternal(url);
			return { success: true };
		} catch (error) {
			console.error("Failed to open URL:", error);
			return { success: false, error: String(error) };
		}
	});

	// Return base path for assets so renderer can resolve file:// paths in production
	ipcMain.handle("get-asset-base-path", () => {
		try {
			if (app.isPackaged) {
				const assetPath = path.join(process.resourcesPath, "assets");
				return pathToFileURL(`${assetPath}${path.sep}`).toString();
			}
			const assetPath = path.join(app.getAppPath(), "public", "assets");
			return pathToFileURL(`${assetPath}${path.sep}`).toString();
		} catch (err) {
			console.error("Failed to resolve asset base path:", err);
			return null;
		}
	});

	ipcMain.handle("save-exported-video", async (_, videoData: ArrayBuffer, fileName: string) => {
		try {
			// Determine file type from extension
			const isGif = fileName.toLowerCase().endsWith(".gif");
			const filters = isGif
				? [{ name: mainT("dialogs", "fileDialogs.gifImage"), extensions: ["gif"] }]
				: [{ name: mainT("dialogs", "fileDialogs.mp4Video"), extensions: ["mp4"] }];

			const result = await dialog.showSaveDialog({
				title: isGif
					? mainT("dialogs", "fileDialogs.saveGif")
					: mainT("dialogs", "fileDialogs.saveVideo"),
				defaultPath: path.join(app.getPath("downloads"), fileName),
				filters,
				properties: ["createDirectory", "showOverwriteConfirmation"],
			});

			if (result.canceled || !result.filePath) {
				return {
					success: false,
					canceled: true,
					message: "Export canceled",
				};
			}

			await fs.writeFile(result.filePath, Buffer.from(videoData));
			approveFilePath(result.filePath);

			return {
				success: true,
				path: result.filePath,
				message: "Video exported successfully",
			};
		} catch (error) {
			console.error("Failed to save exported video:", error);
			return {
				success: false,
				message: "Failed to save exported video",
				error: String(error),
			};
		}
	});

	ipcMain.handle("open-video-file-picker", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: mainT("dialogs", "fileDialogs.selectVideo"),
				defaultPath: RECORDINGS_DIR,
				filters: [
					{
						name: mainT("dialogs", "fileDialogs.videoFiles"),
						extensions: ["webm", "mp4", "mov", "avi", "mkv"],
					},
					{ name: mainT("dialogs", "fileDialogs.allFiles"), extensions: ["*"] },
				],
				properties: ["openFile"],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			const approvedPath = await approveReadableVideoPath(result.filePaths[0]);
			if (!approvedPath) {
				return {
					success: false,
					message: "Selected file is not a supported video",
				};
			}
			currentProjectPath = null;
			return {
				success: true,
				path: approvedPath,
			};
		} catch (error) {
			console.error("Failed to open file picker:", error);
			return {
				success: false,
				message: "Failed to open file picker",
				error: String(error),
			};
		}
	});

	ipcMain.handle("reveal-in-folder", async (_, filePath: string) => {
		try {
			// shell.showItemInFolder doesn't return a value, it throws on error
			shell.showItemInFolder(filePath);
			return { success: true };
		} catch (error) {
			console.error(`Error revealing item in folder: ${filePath}`, error);
			// Fallback to open the directory if revealing the item fails
			// This might happen if the file was moved or deleted after export,
			// or if the path is somehow invalid for showItemInFolder
			try {
				const openPathResult = await shell.openPath(path.dirname(filePath));
				if (openPathResult) {
					// openPath returned an error message
					return { success: false, error: openPathResult };
				}
				return { success: true, message: "Could not reveal item, but opened directory." };
			} catch (openError) {
				console.error(`Error opening directory: ${path.dirname(filePath)}`, openError);
				return { success: false, error: String(error) };
			}
		}
	});

	ipcMain.handle("get-social-publishing-state", async () => {
		return await getSocialPublishingState();
	});

	ipcMain.handle(
		"save-social-provider-config",
		async (
			_,
			providerId: import("../../src/lib/socialPublishing").SocialProviderId,
			config: import("../../src/lib/socialPublishing").SocialProviderConfigRecord,
		) => {
			return await saveSocialProviderConfig(providerId, config);
		},
	);

	ipcMain.handle(
		"connect-social-provider",
		async (_, providerId: import("../../src/lib/socialPublishing").SocialProviderId) => {
			return await connectSocialProvider(providerId);
		},
	);

	ipcMain.handle(
		"disconnect-social-provider",
		async (_, providerId: import("../../src/lib/socialPublishing").SocialProviderId) => {
			return await disconnectSocialProvider(providerId);
		},
	);

	ipcMain.handle(
		"select-social-provider-account",
		async (
			_,
			providerId: import("../../src/lib/socialPublishing").SocialProviderId,
			accountId: string,
		) => {
			return await selectSocialProviderAccount(providerId, accountId);
		},
	);

	ipcMain.handle(
		"publish-social-export",
		async (_, request: import("../../src/lib/socialPublishing").SocialPublishRequest) => {
			const approvedPath = await approveReadableVideoPath(request.filePath);
			if (!approvedPath || path.extname(approvedPath).toLowerCase() !== ".mp4") {
				return {
					success: false,
					results: request.providers.map((providerId) => ({
						providerId,
						success: false,
						stage: "failed" as const,
						attemptCount: 0,
						retryable: false,
						error: "Social publishing is limited to approved MP4 exports.",
						logs: [],
					})),
				};
			}

			return await publishSocialExport({
				...request,
				filePath: approvedPath,
			});
		},
	);

	ipcMain.handle(
		"save-project-file",
		async (_, projectData: unknown, suggestedName?: string, existingProjectPath?: string) => {
			try {
				const trustedExistingProjectPath = isTrustedProjectPath(existingProjectPath)
					? existingProjectPath
					: null;

				if (trustedExistingProjectPath) {
					await fs.writeFile(
						trustedExistingProjectPath,
						JSON.stringify(projectData, null, 2),
						"utf-8",
					);
					currentProjectPath = trustedExistingProjectPath;
					return {
						success: true,
						path: trustedExistingProjectPath,
						message: "Project saved successfully",
					};
				}

				const safeName = (suggestedName || `project-${Date.now()}`).replace(/[^a-zA-Z0-9-_]/g, "_");
				const defaultName = safeName.endsWith(`.${PROJECT_FILE_EXTENSION}`)
					? safeName
					: `${safeName}.${PROJECT_FILE_EXTENSION}`;

				const result = await dialog.showSaveDialog({
					title: mainT("dialogs", "fileDialogs.saveProject"),
					defaultPath: path.join(RECORDINGS_DIR, defaultName),
					filters: [
						{
							name: mainT("dialogs", "fileDialogs.openscreenProject"),
							extensions: [PROJECT_FILE_EXTENSION],
						},
						{ name: "JSON", extensions: ["json"] },
					],
					properties: ["createDirectory", "showOverwriteConfirmation"],
				});

				if (result.canceled || !result.filePath) {
					return {
						success: false,
						canceled: true,
						message: "Save project canceled",
					};
				}

				await fs.writeFile(result.filePath, JSON.stringify(projectData, null, 2), "utf-8");
				currentProjectPath = result.filePath;

				return {
					success: true,
					path: result.filePath,
					message: "Project saved successfully",
				};
			} catch (error) {
				console.error("Failed to save project file:", error);
				return {
					success: false,
					message: "Failed to save project file",
					error: String(error),
				};
			}
		},
	);

	ipcMain.handle("load-project-file", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: mainT("dialogs", "fileDialogs.openProject"),
				defaultPath: RECORDINGS_DIR,
				filters: [
					{
						name: mainT("dialogs", "fileDialogs.openscreenProject"),
						extensions: [PROJECT_FILE_EXTENSION],
					},
					{ name: "JSON", extensions: ["json"] },
					{ name: mainT("dialogs", "fileDialogs.allFiles"), extensions: ["*"] },
				],
				properties: ["openFile"],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true, message: "Open project canceled" };
			}

			const filePath = result.filePaths[0];
			const content = await fs.readFile(filePath, "utf-8");
			const project = JSON.parse(content);
			const session = await getApprovedProjectSession(project, filePath);
			currentProjectPath = filePath;
			setCurrentRecordingSessionState(session);

			return {
				success: true,
				path: filePath,
				project,
			};
		} catch (error) {
			console.error("Failed to load project file:", error);
			return {
				success: false,
				message: "Failed to load project file",
				error: String(error),
			};
		}
	});

	ipcMain.handle("load-current-project-file", async () => {
		try {
			if (!currentProjectPath) {
				return { success: false, message: "No active project" };
			}

			const content = await fs.readFile(currentProjectPath, "utf-8");
			const project = JSON.parse(content);
			const session = await getApprovedProjectSession(project, currentProjectPath);
			setCurrentRecordingSessionState(session);
			return {
				success: true,
				path: currentProjectPath,
				project,
			};
		} catch (error) {
			console.error("Failed to load current project file:", error);
			return {
				success: false,
				message: "Failed to load current project file",
				error: String(error),
			};
		}
	});
	ipcMain.handle("set-current-recording-session", (_, session: RecordingSession | null) => {
		const normalized = normalizeRecordingSession(session);
		setCurrentRecordingSessionState(normalized);
		currentProjectPath = null;
		return { success: true, session: normalized ?? undefined };
	});

	ipcMain.handle("get-current-recording-session", () => {
		return currentRecordingSession
			? { success: true, session: currentRecordingSession }
			: { success: false };
	});

	ipcMain.handle("set-current-video-path", async (_, path: string) => {
		const normalizedPath = normalizeVideoSourcePath(path);
		if (!normalizedPath || !isPathAllowed(normalizedPath)) {
			return { success: false, message: "Video path has not been approved" };
		}

		const restoredSession = await loadRecordedSessionForVideoPath(normalizedPath);
		if (restoredSession) {
			// Approve all media paths from the restored session so they can be read later
			approveFilePath(restoredSession.screenVideoPath);
			if (restoredSession.webcamVideoPath) {
				approveFilePath(restoredSession.webcamVideoPath);
			}
			if (restoredSession.micAudioPath) {
				approveFilePath(restoredSession.micAudioPath);
			}
			if (restoredSession.systemAudioPath) {
				approveFilePath(restoredSession.systemAudioPath);
			}
			setCurrentRecordingSessionState(restoredSession);
		} else {
			setCurrentRecordingSessionState({
				screenVideoPath: normalizedPath,
				createdAt: Date.now(),
			});
		}
		currentProjectPath = null;
		return { success: true };
	});

	ipcMain.handle("get-current-video-path", () => {
		return currentRecordingSession?.screenVideoPath
			? { success: true, path: currentRecordingSession.screenVideoPath }
			: { success: false };
	});

	ipcMain.handle("clear-current-video-path", () => {
		setCurrentRecordingSessionState(null);
		return { success: true };
	});

	ipcMain.handle("get-platform", () => {
		return process.platform;
	});

	ipcMain.handle("get-keysee-plugin-status", async (_, configuredPath?: string | null) => {
		return await resolveKeyseeExecutable(configuredPath);
	});

	ipcMain.handle("select-keysee-executable", async () => {
		if (process.platform !== "win32") {
			return {
				success: false,
				canceled: false,
				message: "Keysee integration is currently supported on Windows only.",
			};
		}

		try {
			const result = await dialog.showOpenDialog({
				title: "Select Keysee.exe",
				properties: ["openFile"],
				filters: [{ name: "Keysee executable", extensions: ["exe"] }],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			const selectedPath = result.filePaths[0];
			if (!isKeyseeExecutablePath(selectedPath)) {
				return {
					success: false,
					canceled: false,
					message: "Please select the app executable named Keysee.exe, not the installer.",
				};
			}

			return { success: true, path: selectedPath };
		} catch (error) {
			console.error("Failed to select Keysee executable:", error);
			return {
				success: false,
				canceled: false,
				message: "Failed to open the Keysee file picker.",
				error: String(error),
			};
		}
	});

	ipcMain.handle("select-whisper-model-path", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: "Select Whisper Model",
				properties: ["openFile"],
				filters: [
					{ name: "Whisper GGML model", extensions: ["bin"] },
					{ name: "All files", extensions: ["*"] },
				],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			return { success: true, path: path.resolve(result.filePaths[0]) };
		} catch (error) {
			console.error("Failed to select Whisper model path:", error);
			return {
				success: false,
				canceled: false,
				message: "Failed to open the Whisper model picker.",
				error: String(error),
			};
		}
	});

	ipcMain.handle("select-webcam-background-image", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: "Select Webcam Background Image",
				properties: ["openFile"],
				filters: [
					{ name: "Image files", extensions: ["png", "jpg", "jpeg", "webp", "gif"] },
					{ name: "All files", extensions: ["*"] },
				],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			const selectedPath = path.resolve(result.filePaths[0]);
			approveFilePath(selectedPath);
			return { success: true, path: selectedPath };
		} catch (error) {
			console.error("Failed to select webcam background image:", error);
			return {
				success: false,
				canceled: false,
				message: "Failed to open the webcam background image picker.",
				error: String(error),
			};
		}
	});

	ipcMain.handle("select-webcam-background-video", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: "Select Webcam Background Video",
				properties: ["openFile"],
				filters: [
					{ name: "Video files", extensions: ["mp4", "webm", "mov", "m4v"] },
					{ name: "All files", extensions: ["*"] },
				],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			const selectedPath = path.resolve(result.filePaths[0]);
			approveFilePath(selectedPath);
			return { success: true, path: selectedPath };
		} catch (error) {
			console.error("Failed to select webcam background video:", error);
			return {
				success: false,
				canceled: false,
				message: "Failed to open the webcam background video picker.",
				error: String(error),
			};
		}
	});

	ipcMain.handle("select-webcam-segmentation-model", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: "Select Webcam Segmentation Model",
				properties: ["openFile"],
				filters: [
					{ name: "Segmentation model", extensions: ["tflite", "task"] },
					{ name: "All files", extensions: ["*"] },
				],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			const selectedPath = path.resolve(result.filePaths[0]);
			approveFilePath(selectedPath);
			return { success: true, path: selectedPath };
		} catch (error) {
			console.error("Failed to select webcam segmentation model:", error);
			return {
				success: false,
				canceled: false,
				message: "Failed to open the webcam segmentation model picker.",
				error: String(error),
			};
		}
	});

	ipcMain.handle("scan-vst3-plugins", async () => {
		try {
			return {
				success: true,
				plugins: await scanSystemVst3Plugins(),
			};
		} catch (error) {
			console.error("Failed to scan VST3 plugins:", error);
			return {
				success: false,
				message: "Failed to scan VST3 plugins",
				error: String(error),
			};
		}
	});

	ipcMain.handle("select-vst3-plugin", async () => {
		try {
			const result = await dialog.showOpenDialog({
				title: "Select VST3 Plugin",
				properties: ["openFile", "openDirectory"],
				filters: [{ name: "VST3 plugin", extensions: ["vst3"] }],
			});

			if (result.canceled || result.filePaths.length === 0) {
				return { success: false, canceled: true };
			}

			const selectedPath = path.resolve(result.filePaths[0]);
			if (!ALLOWED_VST3_EXTENSIONS.has(path.extname(selectedPath).toLowerCase())) {
				return {
					success: false,
					canceled: false,
					message: "Selected path is not a .vst3 plugin",
				};
			}

			const plugin = await createVst3PluginDescriptor(selectedPath, "custom");
			if (!plugin) {
				return {
					success: false,
					canceled: false,
					message: "The selected VST3 plugin could not be read",
				};
			}

			approveFilePath(selectedPath);
			return {
				success: true,
				plugin,
			};
		} catch (error) {
			console.error("Failed to select VST3 plugin:", error);
			return {
				success: false,
				canceled: false,
				message: "Failed to open the VST3 plugin picker.",
				error: String(error),
			};
		}
	});

	ipcMain.handle(
		"show-vst3-plugin-editor",
		async (_, pluginPath: string, parameters: unknown[]) => {
			try {
				const selectedPath = path.resolve(pluginPath);
				if (!ALLOWED_VST3_EXTENSIONS.has(path.extname(selectedPath).toLowerCase())) {
					return {
						success: false,
						message: "Selected path is not a .vst3 plugin",
					};
				}

				const result = await showVst3PluginEditor(
					selectedPath,
					Array.isArray(parameters)
						? (parameters as import("../../src/components/video-editor/types").AudioPluginParameterState[])
						: [],
				);
				approveFilePath(selectedPath);
				return {
					success: true,
					plugin: result.plugin,
					parameters: result.parameters,
				};
			} catch (error) {
				console.error("Failed to open the VST3 plugin editor:", error);
				return {
					success: false,
					message: "Failed to open the VST3 plugin editor.",
					error: String(error),
				};
			}
		},
	);

	ipcMain.handle(
		"render-vst3-audio-chain",
		async (_, inputPath: string, plugins: unknown[]) => {
			try {
				const approvedInputPath = await approveReadableAudioPath(inputPath);
				if (!approvedInputPath) {
					return {
						success: false,
						message: "The microphone audio source is not available for VST3 rendering.",
					};
				}

				const result = await renderVst3AudioChain(
					approvedInputPath,
					Array.isArray(plugins)
						? (plugins as import("../../src/components/video-editor/types").AudioPluginInstance[])
						: [],
				);
				if (result.success && result.path) {
					approveFilePath(result.path);
				}
				return result;
			} catch (error) {
				console.error("Failed to render the VST3 audio chain:", error);
				return {
					success: false,
					message: "Failed to render the VST3 audio chain.",
					error: String(error),
				};
			}
		},
	);

	ipcMain.handle("get-backgroundremover-diagnostics", async () => {
		return await getBackgroundRemoverDiagnostics();
	});

	ipcMain.handle("install-backgroundremover-runtime", async (event) => {
		const sender = event.sender;
		return await installBackgroundRemoverRuntime((progress) => {
			if (!sender.isDestroyed()) {
				sender.send(BACKGROUND_REMOVER_INSTALL_PROGRESS_CHANNEL, progress);
			}
		});
	});

	ipcMain.handle("generate-backgroundremover-webcam-cutout", async (_, inputPath: string) => {
		try {
			const approvedPath = await approveReadableVideoPath(inputPath);
			if (!approvedPath) {
				return {
					success: false,
					message: "The selected webcam source is not available for AI cutout processing.",
				};
			}

			const outputPath = resolveBackgroundRemoverOutputPath(approvedPath);
			const diagnostics = await getBackgroundRemoverDiagnostics();
			const result = await generateBackgroundRemoverCutout({
				inputPath: approvedPath,
				outputPath,
				model: "u2net_human_seg",
				gpuBatchSize: diagnostics.recommendedGpuBatchSize,
				workers: diagnostics.recommendedWorkers,
			});

			if (!result.success || !result.path) {
				return {
					success: false,
					message: result.message || "Failed to generate the AI webcam cutout.",
					error: result.error,
					diagnostics: result.diagnostics ?? diagnostics,
				};
			}

			approveFilePath(result.path);
			return {
				success: true,
				path: result.path,
				message: "AI webcam cutout generated successfully.",
				diagnostics: result.diagnostics ?? diagnostics,
			};
		} catch (error) {
			console.error("Failed to generate backgroundremover webcam cutout:", error);
			return {
				success: false,
				message: "Failed to generate the AI webcam cutout.",
				error: String(error),
			};
		}
	});

	ipcMain.handle(
		"transcribe-with-local-whisper",
		async (_, mediaPath: string, modelPath: string, language?: string | null) => {
			try {
				const approvedMediaPath = await approveReadableVideoPath(mediaPath);
				if (!approvedMediaPath) {
					return {
						success: false,
						message: "The selected video path is not available for local Whisper transcription.",
					};
				}

				if (typeof modelPath !== "string" || !modelPath.trim()) {
					return {
						success: false,
						message: "A local Whisper model file must be selected first.",
					};
				}

				const output = await transcribeWithLocalWhisper(modelPath, approvedMediaPath, language);

				return {
					success: true,
					text: output.text,
					chunks: output.chunks ?? [],
				};
			} catch (error) {
				console.error("Failed to transcribe with local Whisper:", error);
				return {
					success: false,
					message:
						error instanceof Error ? error.message : "Failed to transcribe with local Whisper.",
					error: String(error),
				};
			}
		},
	);

	ipcMain.handle(
		"transcribe-audio-with-local-whisper",
		async (_, audioData: ArrayBuffer, modelPath: string, language?: string | null) => {
			try {
				if (!(audioData instanceof ArrayBuffer) || audioData.byteLength === 0) {
					return {
						success: false,
						message: "No decoded audio was provided for local Whisper transcription.",
					};
				}

				if (typeof modelPath !== "string" || !modelPath.trim()) {
					return {
						success: false,
						message: "A local Whisper model file must be selected first.",
					};
				}

				const output = await transcribeAudioBufferWithLocalWhisper(
					modelPath,
					audioData,
					language,
				);

				return {
					success: true,
					text: output.text,
					chunks: output.chunks ?? [],
				};
			} catch (error) {
				console.error("Failed to transcribe audio with local Whisper:", error);
				return {
					success: false,
					message:
						error instanceof Error
							? error.message
							: "Failed to transcribe decoded audio with local Whisper.",
					error: String(error),
				};
			}
		},
	);

	ipcMain.handle("launch-keysee-plugin", async (_, configuredPath?: string | null) => {
		try {
			const resolved = await resolveKeyseeExecutable(configuredPath);
			if (!resolved.supported || !resolved.resolvedPath) {
				return {
					success: false,
					message: resolved.message ?? "Keysee.exe is not available.",
				};
			}

			const launchError = await shell.openPath(resolved.resolvedPath);
			if (launchError) {
				return {
					success: false,
					message: launchError,
				};
			}

			return {
				success: true,
				path: resolved.resolvedPath,
				autoDetected: resolved.autoDetected,
			};
		} catch (error) {
			console.error("Failed to launch Keysee:", error);
			return {
				success: false,
				message: "Failed to launch Keysee.",
				error: String(error),
			};
		}
	});

	ipcMain.handle("get-shortcuts", async () => {
		try {
			const data = await fs.readFile(SHORTCUTS_FILE, "utf-8");
			return JSON.parse(data);
		} catch {
			return null;
		}
	});

	ipcMain.handle("save-shortcuts", async (_, shortcuts: unknown) => {
		try {
			await fs.writeFile(SHORTCUTS_FILE, JSON.stringify(shortcuts, null, 2), "utf-8");
			return { success: true };
		} catch (error) {
			console.error("Failed to save shortcuts:", error);
			return { success: false, error: String(error) };
		}
	});
}
