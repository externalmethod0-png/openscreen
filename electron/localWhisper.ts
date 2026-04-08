import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { app } from "electron";
import {
	isNonSpeechWhisperLabel,
	parseWhisperCliOutput,
	type WhisperSubtitleChunk,
} from "../src/lib/subtitles";

const execFileAsync = promisify(execFile);
const WHISPER_MODEL_EXTENSION = ".bin";
const GGML_MODEL_PATTERN = /^ggml-.*\.bin$/i;
const WHISPER_CLI_EXECUTABLE = "main.exe";
const WHISPER_CLI_LIBRARY = "Whisper.dll";
const DEFAULT_WHISPER_LANGUAGE = "ru";
const MIXED_RU_EN_PROMPT =
	"The spoken audio is a Russian music-production tutorial with occasional English terms and brand names. " +
	"Transcribe the speech in the original spoken language exactly as heard. Do not translate Russian speech into English. " +
	"Keep English music-production terms and product names unchanged: Serum, Vital, VST, preset, patch, wavetable, filter, envelope, LFO, reverb, delay, compressor, synth, plugin, sidechain, mixer, DAW.";

interface LocalWhisperTranscriptionResult {
	text: string;
	chunks: WhisperSubtitleChunk[];
}

interface WhisperExecutionResult {
	stdout: string;
	stderr: string;
	chunks: WhisperSubtitleChunk[];
}

async function isFile(filePath: string): Promise<boolean> {
	try {
		return (await fs.stat(filePath)).isFile();
	} catch {
		return false;
	}
}

function getWhisperCliCandidateDirectories(): string[] {
	const candidates = [
		path.join(process.resourcesPath, "whisper-cli"),
		path.join(process.cwd(), "vendor", "const-whisper-cli", "unpacked"),
		path.join(app.getAppPath(), "vendor", "const-whisper-cli", "unpacked"),
		path.join(path.dirname(app.getAppPath()), "vendor", "const-whisper-cli", "unpacked"),
	];

	return Array.from(new Set(candidates.map((candidate) => path.resolve(candidate))));
}

async function resolveWhisperCliDirectory(): Promise<string> {
	for (const candidate of getWhisperCliCandidateDirectories()) {
		const executablePath = path.join(candidate, WHISPER_CLI_EXECUTABLE);
		const libraryPath = path.join(candidate, WHISPER_CLI_LIBRARY);
		if ((await isFile(executablePath)) && (await isFile(libraryPath))) {
			return candidate;
		}
	}

	throw new Error(
		"Bundled Whisper CLI runtime was not found. Expected main.exe and Whisper.dll in the app resources.",
	);
}

async function resolveWhisperModelPath(inputPath: string): Promise<string> {
	const resolvedPath = path.resolve(inputPath);
	let stats;

	try {
		stats = await fs.stat(resolvedPath);
	} catch {
		throw new Error(`The selected Whisper model path was not found: ${resolvedPath}`);
	}

	if (stats.isFile()) {
		if (path.extname(resolvedPath).toLowerCase() !== WHISPER_MODEL_EXTENSION) {
			throw new Error("Select a Whisper GGML model file ending with .bin.");
		}
		return resolvedPath;
	}

	if (!stats.isDirectory()) {
		throw new Error("The selected Whisper model path is neither a file nor a directory.");
	}

	const entries = await fs.readdir(resolvedPath, { withFileTypes: true });
	const binCandidates = entries
		.filter(
			(entry) =>
				entry.isFile() && path.extname(entry.name).toLowerCase() === WHISPER_MODEL_EXTENSION,
		)
		.map((entry) => path.join(resolvedPath, entry.name))
		.sort((left, right) => left.localeCompare(right));

	if (binCandidates.length === 0) {
		throw new Error(
			"The selected folder does not contain any Whisper GGML model files (.bin).",
		);
	}

	const preferredCandidates = binCandidates.filter((candidate) =>
		GGML_MODEL_PATTERN.test(path.basename(candidate)),
	);
	const effectiveCandidates =
		preferredCandidates.length > 0 ? preferredCandidates : binCandidates;

	if (effectiveCandidates.length > 1) {
		throw new Error(
			`Multiple Whisper model files were found in "${resolvedPath}". Select a specific .bin file.`,
		);
	}

	return effectiveCandidates[0];
}

async function validateMediaPath(mediaPath: string): Promise<string> {
	const resolvedPath = path.resolve(mediaPath);

	try {
		const stats = await fs.stat(resolvedPath);
		if (!stats.isFile()) {
			throw new Error("The selected source media path is not a file.");
		}
		return resolvedPath;
	} catch (error) {
		throw new Error(
			error instanceof Error && error.message
				? error.message
				: `The source media file was not found: ${resolvedPath}`,
		);
	}
}

function normalizeWhisperLanguage(language?: string | null): string {
	const normalizedLanguage = language?.trim().toLowerCase();
	if (!normalizedLanguage || normalizedLanguage === "auto") {
		return DEFAULT_WHISPER_LANGUAGE;
	}
	return normalizedLanguage;
}

function buildWhisperCliArgs(
	modelPath: string,
	mediaPath: string,
	language?: string | null,
	prompt?: string | null,
): string[] {
	const args = [
		"-m",
		modelPath,
		"-f",
		mediaPath,
		"-nc",
		"-osrt",
	];
	// We split subtitles ourselves later; whisper.cpp's max-len causes collapsed/invalid timings on real mic takes.
	args.push("-l", normalizeWhisperLanguage(language));
	const normalizedPrompt = prompt?.trim();
	if (normalizedPrompt) {
		args.push("--prompt", normalizedPrompt);
	}
	return args;
}

function summarizeWhisperCliOutput(stdout: string, stderr: string): string {
	const combined = [stdout, stderr]
		.filter(Boolean)
		.join("\n")
		.replace(/\r/g, "\n")
		.split("\n")
		.map((line) => line.trim())
		.filter((line) => line.length > 0);

	if (combined.length === 0) {
		return "";
	}

	return combined.slice(0, 4).join(" ");
}

async function runWhisperCli(
	modelPath: string,
	mediaPath: string,
	cliDirectory: string,
	language?: string | null,
	prompt?: string | null,
): Promise<WhisperExecutionResult> {
	const executablePath = path.join(cliDirectory, WHISPER_CLI_EXECUTABLE);
	const srtPath = path.join(path.dirname(mediaPath), `${path.parse(mediaPath).name}.srt`);

	let stdout = "";
	let stderr = "";

	try {
		await fs.rm(srtPath, { force: true }).catch(() => undefined);
		const result = await execFileAsync(
			executablePath,
			buildWhisperCliArgs(modelPath, mediaPath, language, prompt),
			{
				cwd: cliDirectory,
				windowsHide: true,
				maxBuffer: 16 * 1024 * 1024,
			},
		);
		stdout = result.stdout;
		stderr = result.stderr;
	} catch (error) {
		const stdoutText =
			error && typeof error === "object" && "stdout" in error && typeof error.stdout === "string"
				? error.stdout
				: "";
		const stderrText =
			error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string"
				? error.stderr
				: "";
		const details = summarizeWhisperCliOutput(stdoutText, stderrText);
		throw new Error(
			details || "Whisper CLI failed to transcribe the selected media with the local model.",
		);
	}

	let parsedOutput = "";

	try {
		parsedOutput = await fs.readFile(srtPath, "utf-8");
	} catch {
		parsedOutput = stdout;
	}

	const chunks = parseWhisperCliOutput(parsedOutput);
	if (chunks.length === 0) {
		const details = summarizeWhisperCliOutput(stdout, stderr);
		throw new Error(details || "Whisper did not return any subtitle segments.");
	}

	return { stdout, stderr, chunks };
}

function countSpeechLikeChunks(chunks: WhisperSubtitleChunk[]): number {
	return chunks.filter((chunk) => !isNonSpeechWhisperLabel(chunk.text)).length;
}

async function transcribeWithFallbackStrategy(
	modelPath: string,
	mediaPath: string,
	cliDirectory: string,
	language?: string | null,
): Promise<LocalWhisperTranscriptionResult> {
	const effectiveLanguage = normalizeWhisperLanguage(language);
	const primaryAttempt = await runWhisperCli(
		modelPath,
		mediaPath,
		cliDirectory,
		effectiveLanguage,
		MIXED_RU_EN_PROMPT,
	);
	const primarySpeechChunkCount = countSpeechLikeChunks(primaryAttempt.chunks);

	if (primarySpeechChunkCount > 0) {
		return {
			text: primaryAttempt.chunks.map((chunk) => chunk.text).join(" ").trim(),
			chunks: primaryAttempt.chunks,
		};
	}

	const fallbackAttempt = await runWhisperCli(
		modelPath,
		mediaPath,
		cliDirectory,
		DEFAULT_WHISPER_LANGUAGE,
		MIXED_RU_EN_PROMPT,
	);
	const fallbackSpeechChunkCount = countSpeechLikeChunks(fallbackAttempt.chunks);
	const preferredAttempt =
		fallbackSpeechChunkCount >= primarySpeechChunkCount ? fallbackAttempt : primaryAttempt;

	return {
		text: preferredAttempt.chunks.map((chunk) => chunk.text).join(" ").trim(),
		chunks: preferredAttempt.chunks,
	};
}

export async function transcribeWithLocalWhisper(
	modelPath: string,
	mediaPath: string,
	language?: string | null,
): Promise<LocalWhisperTranscriptionResult> {
	const [resolvedModelPath, resolvedMediaPath, cliDirectory] = await Promise.all([
		resolveWhisperModelPath(modelPath),
		validateMediaPath(mediaPath),
		resolveWhisperCliDirectory(),
	]);

	return await transcribeWithFallbackStrategy(
		resolvedModelPath,
		resolvedMediaPath,
		cliDirectory,
		language,
	);
}

export async function transcribeAudioBufferWithLocalWhisper(
	modelPath: string,
	audioData: ArrayBuffer,
	language?: string | null,
): Promise<LocalWhisperTranscriptionResult> {
	const [resolvedModelPath, cliDirectory] = await Promise.all([
		resolveWhisperModelPath(modelPath),
		resolveWhisperCliDirectory(),
	]);

	const jobDir = path.join(
		app.getPath("temp"),
		"openscreen-whisper",
		`job-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
	);
	const wavPath = path.join(jobDir, "input.wav");

	await fs.mkdir(jobDir, { recursive: true });

	try {
		await fs.writeFile(wavPath, Buffer.from(audioData));
		return await transcribeWithFallbackStrategy(resolvedModelPath, wavPath, cliDirectory, language);
	} finally {
		await fs.rm(jobDir, { recursive: true, force: true }).catch(() => undefined);
	}
}
