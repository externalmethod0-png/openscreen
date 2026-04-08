import { describe, expect, it } from "vitest";
import {
	applySubtitleStylePreset,
	applySubtitleTermReplacements,
	buildSubtitleAnnotations,
	cleanupSubtitlePunctuation,
	getSubtitleStylePresetDefinition,
	isNonSpeechWhisperLabel,
	isGeneratedSubtitleAnnotation,
	mergeShortSubtitleAnnotations,
	parseWhisperCliOutput,
	replaceGeneratedSubtitleAnnotations,
	splitLongSubtitleAnnotations,
} from "./subtitles";

function createSyntheticSpeechSamples(
	durationMs: number,
	sampleRate: number,
	segments: Array<{ startMs: number; endMs: number; amplitude?: number }>,
): Float32Array {
	const totalSamples = Math.max(1, Math.round((durationMs / 1000) * sampleRate));
	const samples = new Float32Array(totalSamples);

	for (const segment of segments) {
		const amplitude = segment.amplitude ?? 0.7;
		const startSample = Math.max(0, Math.round((segment.startMs / 1000) * sampleRate));
		const endSample = Math.min(
			totalSamples,
			Math.round((segment.endMs / 1000) * sampleRate),
		);

		for (let sampleIndex = startSample; sampleIndex < endSample; sampleIndex += 1) {
			samples[sampleIndex] = sampleIndex % 2 === 0 ? amplitude : -amplitude;
		}
	}

	return samples;
}

describe("subtitle annotation helpers", () => {
	it("creates centered subtitle annotations from whisper chunks", () => {
		const annotations = buildSubtitleAnnotations(
			[
				{ text: " Hello world ", timestamp: [0, 1.2] },
				{ text: "Second line", timestamp: [2, 3.5] },
			],
			5000,
		);

		expect(annotations).toHaveLength(2);
		expect(annotations[0]).toMatchObject({
			id: "subtitle-1",
			content: "Hello world",
			startMs: 0,
			endMs: 1200,
			position: { x: 10, y: 78 },
			size: { width: 80, height: 14 },
		});
		expect(annotations[1].style.backgroundColor).toBe("rgba(0, 0, 0, 0.72)");
	});

	it("splits longer whisper segments into short dynamic 1-2 word subtitles", () => {
		const annotations = buildSubtitleAnnotations(
			[{ text: "Здравствуйте открываем Serum plugin прямо сейчас", timestamp: [0, 3] }],
			4000,
		);

		expect(annotations.length).toBeGreaterThanOrEqual(3);
		expect(annotations.map((annotation) => annotation.content)).toEqual([
			"Здравствуйте открываем",
			"Serum plugin",
			"прямо сейчас",
		]);
		expect(annotations.every((annotation) => annotation.content.split(/\s+/).length <= 2)).toBe(true);
		expect(annotations[0].startMs).toBe(0);
		expect(annotations.at(-1)?.endMs).toBeGreaterThanOrEqual(3000);
	});

	it("snaps subtitle timing toward detected speech and pauses when audio is available", () => {
		const annotations = buildSubtitleAnnotations(
			[{ text: "Hello there friend", timestamp: [0, 3] }],
			3000,
			{
				samples: createSyntheticSpeechSamples(3000, 1000, [
					{ startMs: 400, endMs: 900 },
					{ startMs: 1200, endMs: 1700 },
					{ startMs: 1900, endMs: 2400 },
				]),
				sampleRate: 1000,
			},
		);

		expect(annotations).toHaveLength(2);
		expect(annotations.map((annotation) => annotation.content)).toEqual(["Hello", "there friend"]);
		expect(annotations[0].startMs).toBeGreaterThanOrEqual(350);
		expect(annotations[0].startMs).toBeLessThanOrEqual(460);
		expect(annotations[0].endMs).toBeGreaterThanOrEqual(900);
		expect(annotations[0].endMs).toBeLessThanOrEqual(1220);
		expect(annotations[1].startMs).toBeGreaterThanOrEqual(900);
		expect(annotations[1].startMs).toBeLessThanOrEqual(1220);
		expect(annotations[1].endMs).toBeGreaterThanOrEqual(2350);
		expect(annotations[1].endMs).toBeLessThanOrEqual(2450);
	});

	it("replaces only generated subtitle annotations", () => {
		const manual = {
			id: "annotation-1",
			startMs: 0,
			endMs: 1000,
			type: "text" as const,
			content: "Manual",
			position: { x: 50, y: 50 },
			size: { width: 30, height: 20 },
			style: {
				color: "#fff",
				backgroundColor: "transparent",
				fontSize: 32,
				fontFamily: "Inter",
				fontWeight: "bold" as const,
				fontStyle: "normal" as const,
				textDecoration: "none" as const,
				textAlign: "center" as const,
			},
			zIndex: 1,
		};
		const replaced = replaceGeneratedSubtitleAnnotations(
			[
				manual,
				{
					...manual,
					id: "subtitle-legacy",
					content: "Old generated",
				},
			],
			buildSubtitleAnnotations([{ text: "New generated", timestamp: [1, 2] }], 3000),
		);

		expect(replaced).toHaveLength(2);
		expect(replaced[0].id).toBe("annotation-1");
		expect(isGeneratedSubtitleAnnotation(replaced[1].id)).toBe(true);
		expect(replaced[1].content).toBe("New generated");
	});

	it("parses timestamped Whisper CLI output and ignores runtime logs", () => {
		const parsed = parseWhisperCliOutput(`
[00:00:00.000 --> 00:00:03.200]   First subtitle line.
[00:00:03.200 --> 00:00:06.150]   Second subtitle line.
Using GPU "NVIDIA GeForce GTX 1070", feature level 12.1
Loaded model from "E:\\AI Apps\\WhisperDesktop\\ggml-medium.bin" to VRAM
		`);

		expect(parsed).toEqual([
			{
				text: "First subtitle line.",
				timestamp: [0, 3.2],
			},
			{
				text: "Second subtitle line.",
				timestamp: [3.2, 6.15],
			},
		]);
	});

	it("parses srt output generated by the local whisper runtime", () => {
		const parsed = parseWhisperCliOutput(`
1
00:00:00,000 --> 00:00:03,200
First subtitle line.

2
00:00:03,200 --> 00:00:06,150
Second subtitle
line.
		`);

		expect(parsed).toEqual([
			{
				text: "First subtitle line.",
				timestamp: [0, 3.2],
			},
			{
				text: "Second subtitle line.",
				timestamp: [3.2, 6.15],
			},
		]);
	});

	it("treats wrapped whisper metadata labels as non-speech", () => {
		expect(isNonSpeechWhisperLabel("*Russian*")).toBe(true);
		expect(isNonSpeechWhisperLabel("[static]")).toBe(true);
		expect(isNonSpeechWhisperLabel("*звук сцена*")).toBe(true);
		expect(isNonSpeechWhisperLabel("Actual subtitle line")).toBe(false);
	});

	it("skips wrapped whisper metadata labels when building annotations", () => {
		const annotations = buildSubtitleAnnotations(
			[
				{ text: "*Russian*", timestamp: [0, 1] },
				{ text: "Real subtitle", timestamp: [1, 2] },
			],
			3000,
		);

		expect(annotations).toHaveLength(1);
		expect(annotations[0].content).toBe("Real subtitle");
	});

	it("applies subtitle style presets to generated subtitle annotations", () => {
		const annotations = buildSubtitleAnnotations(
			[{ text: "Preset demo", timestamp: [0, 1.2] }],
			2000,
		);

		const styled = applySubtitleStylePreset(annotations, "bold-shorts");
		const preset = getSubtitleStylePresetDefinition("bold-shorts");

		expect(styled[0].position).toEqual(preset.position);
		expect(styled[0].size).toEqual(preset.size);
		expect(styled[0].style.backgroundColor).toBe(preset.style.backgroundColor);
		expect(styled[0].style.fontSize).toBe(preset.style.fontSize);
	});

	it("merges short adjacent subtitle fragments", () => {
		const merged = mergeShortSubtitleAnnotations([
			{
				id: "subtitle-1",
				startMs: 0,
				endMs: 260,
				type: "text",
				content: "Go",
				textContent: "Go",
				position: { x: 10, y: 78 },
				size: { width: 80, height: 14 },
				style: {
					color: "#fff",
					backgroundColor: "rgba(0,0,0,0.7)",
					fontSize: 28,
					fontFamily: "system-ui",
					fontWeight: "bold",
					fontStyle: "normal",
					textDecoration: "none",
					textAlign: "center",
				},
				zIndex: 10000,
			},
			{
				id: "subtitle-2",
				startMs: 320,
				endMs: 980,
				type: "text",
				content: "now please",
				textContent: "now please",
				position: { x: 10, y: 78 },
				size: { width: 80, height: 14 },
				style: {
					color: "#fff",
					backgroundColor: "rgba(0,0,0,0.7)",
					fontSize: 28,
					fontFamily: "system-ui",
					fontWeight: "bold",
					fontStyle: "normal",
					textDecoration: "none",
					textAlign: "center",
				},
				zIndex: 10001,
			},
		]);

		expect(merged).toHaveLength(1);
		expect(merged[0].content).toBe("Go now please");
		expect(merged[0].startMs).toBe(0);
		expect(merged[0].endMs).toBe(980);
	});

	it("splits long subtitle annotations into balanced chunks", () => {
		const split = splitLongSubtitleAnnotations([
			{
				id: "subtitle-1",
				startMs: 1000,
				endMs: 3200,
				type: "text",
				content: "This is a longer subtitle line for cleanup",
				textContent: "This is a longer subtitle line for cleanup",
				position: { x: 10, y: 78 },
				size: { width: 80, height: 14 },
				style: {
					color: "#fff",
					backgroundColor: "rgba(0,0,0,0.7)",
					fontSize: 28,
					fontFamily: "system-ui",
					fontWeight: "bold",
					fontStyle: "normal",
					textDecoration: "none",
					textAlign: "center",
				},
				zIndex: 10000,
			},
		]);

		expect(split.length).toBeGreaterThan(1);
		expect(split.map((annotation) => annotation.content)).toEqual([
			"This is a",
			"longer subtitle",
			"line for cleanup",
		]);
		expect(split[0].startMs).toBe(1000);
		expect(split.at(-1)?.endMs).toBe(3200);
	});

	it("cleans punctuation and replaces common music-production terms", () => {
		const cleaned = cleanupSubtitlePunctuation([
			{
				id: "subtitle-1",
				startMs: 0,
				endMs: 1200,
				type: "text",
				content: "hello ,  serum vst !",
				textContent: "hello ,  serum vst !",
				position: { x: 10, y: 78 },
				size: { width: 80, height: 14 },
				style: {
					color: "#fff",
					backgroundColor: "rgba(0,0,0,0.7)",
					fontSize: 28,
					fontFamily: "system-ui",
					fontWeight: "bold",
					fontStyle: "normal",
					textDecoration: "none",
					textAlign: "center",
				},
				zIndex: 10000,
			},
		]);
		const replaced = applySubtitleTermReplacements(cleaned);

		expect(cleaned[0].content).toBe("hello, serum vst!");
		expect(replaced[0].content).toBe("hello, Serum VST!");
	});
});
