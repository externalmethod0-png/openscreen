import {
	DEFAULT_ANNOTATION_STYLE,
	type AnnotationRegion,
} from "../components/video-editor/types";

export const GENERATED_SUBTITLE_PREFIX = "subtitle-";
export const SUBTITLE_STYLE_PRESET_IDS = [
	"clean-tutorial",
	"bold-shorts",
	"bottom-minimal",
	"word-highlight",
] as const;
const FALLBACK_SUBTITLE_DURATION_MS = 900;
const MIN_SUBTITLE_DURATION_MS = 220;
const MAX_SUBTITLE_WORDS_PER_CHUNK = 2;
const AUDIO_ANALYSIS_FRAME_MS = 10;
const AUDIO_SMOOTHING_RADIUS = 2;
const AUDIO_BOUNDARY_SEARCH_MS = 420;
const AUDIO_PAUSE_SEARCH_MS = 240;
const AUDIO_MIN_SILENCE_RUN_MS = 30;
const SUBTITLE_MERGE_GAP_MS = 160;
const SUBTITLE_MERGE_MAX_WORDS = 5;
const SUBTITLE_MERGE_MAX_DURATION_MS = 2600;
const SUBTITLE_SHORT_WORD_COUNT = 1;
const SUBTITLE_SHORT_DURATION_MS = 420;
const SUBTITLE_SPLIT_MAX_WORDS = 4;
const SUBTITLE_SPLIT_MAX_CHARS = 28;

export type SubtitleStylePresetId = (typeof SUBTITLE_STYLE_PRESET_IDS)[number];

export interface WhisperSubtitleChunk {
	text: string;
	timestamp: [number, number];
}

export interface SubtitleAudioTimingContext {
	samples: Float32Array;
	sampleRate: number;
}

interface SubtitleAudioTimingAnalysis {
	frameDurationMs: number;
	smoothedEnergy: number[];
	silenceThreshold: number;
	speechMask: boolean[];
}

export interface SubtitleStylePresetDefinition {
	id: SubtitleStylePresetId;
	labelKey: string;
	position: AnnotationRegion["position"];
	size: AnnotationRegion["size"];
	style: AnnotationRegion["style"];
}

export const SUBTITLE_STYLE_PRESETS: readonly SubtitleStylePresetDefinition[] = [
	{
		id: "clean-tutorial",
		labelKey: "subtitles.styles.cleanTutorial",
		position: { x: 10, y: 78 },
		size: { width: 80, height: 14 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#ffffff",
			backgroundColor: "rgba(0, 0, 0, 0.72)",
			fontSize: 28,
			fontFamily: "system-ui, -apple-system, sans-serif",
			fontWeight: "bold",
			textAlign: "center",
		},
	},
	{
		id: "bold-shorts",
		labelKey: "subtitles.styles.boldShorts",
		position: { x: 7, y: 73 },
		size: { width: 86, height: 18 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#ffffff",
			backgroundColor: "rgba(14, 14, 20, 0.9)",
			fontSize: 36,
			fontFamily: "system-ui, -apple-system, sans-serif",
			fontWeight: "bold",
			textAlign: "center",
		},
	},
	{
		id: "bottom-minimal",
		labelKey: "subtitles.styles.bottomMinimal",
		position: { x: 14, y: 84 },
		size: { width: 72, height: 10 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#ffffff",
			backgroundColor: "rgba(0, 0, 0, 0.42)",
			fontSize: 22,
			fontFamily: "system-ui, -apple-system, sans-serif",
			fontWeight: "normal",
			textAlign: "center",
		},
	},
	{
		id: "word-highlight",
		labelKey: "subtitles.styles.wordHighlight",
		position: { x: 8, y: 76 },
		size: { width: 84, height: 16 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#0d0d12",
			backgroundColor: "rgba(255, 226, 116, 0.96)",
			fontSize: 32,
			fontFamily: "system-ui, -apple-system, sans-serif",
			fontWeight: "bold",
			textAlign: "center",
		},
	},
] as const;

const DEFAULT_SUBTITLE_TERM_REPLACEMENTS: Array<[RegExp, string]> = [
	[/\bserum\b/gi, "Serum"],
	[/\bvital\b/gi, "Vital"],
	[/\bvst\b/gi, "VST"],
	[/\bdaw\b/gi, "DAW"],
	[/\blfo\b/gi, "LFO"],
	[/\beq\b/gi, "EQ"],
	[/\btiktok\b/gi, "TikTok"],
	[/\byoutube\b/gi, "YouTube"],
	[/\binstagram\b/gi, "Instagram"],
	[/\bboosty\b/gi, "Boosty"],
	[/\btelegram\b/gi, "Telegram"],
];

const WHISPER_CLI_SEGMENT_PATTERN =
	/^\[(\d{2}:\d{2}:\d{2}\.\d{3}) --> (\d{2}:\d{2}:\d{2}\.\d{3})\]\s*(.+?)\s*$/gm;
const SRT_SEGMENT_PATTERN =
	/(?:^|\n)\d+\s*\n(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})\s*\n([\s\S]*?)(?=\n{2,}(?:\d+\s*\n|$)|$)/g;
const STAR_WRAPPED_LABEL_PATTERN = /^\*\s*([\p{L}\p{M}\p{N}\s-]{1,48})\s*\*$/u;
const BRACKET_WRAPPED_LABEL_PATTERN = /^\[\s*([\p{L}\p{M}\p{N}\s-]{1,48})\s*\]$/u;

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function cleanupSubtitleText(text: string): string {
	return text
		.replace(/\s+/g, " ")
		.replace(/\s+([,.;:!?])/g, "$1")
		.replace(/([,.;:!?])([^\s"'])/g, "$1 $2")
		.replace(/\.{4,}/g, "...")
		.replace(/([!?]){2,}/g, "$1")
		.replace(/,{2,}/g, ",")
		.trim();
}

function countSubtitleWords(text: string): number {
	return cleanupSubtitleText(text)
		.split(/\s+/)
		.filter(Boolean).length;
}

function normalizeGeneratedSubtitleAnnotations(
	annotations: AnnotationRegion[],
): AnnotationRegion[] {
	return [...annotations]
		.sort((left, right) => left.startMs - right.startMs)
		.map((annotation, index) => {
			const normalizedText = cleanupSubtitleText(annotation.textContent ?? annotation.content);

			return {
				...annotation,
				id: `${GENERATED_SUBTITLE_PREFIX}${index + 1}`,
				type: "text",
				content: normalizedText,
				textContent: normalizedText,
				zIndex: 10_000 + index,
				ctaBlock: undefined,
			};
		});
}

function pickSubtitleSplitIndex(words: string[]): number {
	if (words.length <= 2) {
		return 1;
	}

	const midpoint = words.length / 2;
	let bestIndex = Math.ceil(midpoint);
	let bestScore = Number.POSITIVE_INFINITY;

	for (let index = 1; index < words.length; index += 1) {
		const left = words.slice(0, index).join(" ");
		const right = words.slice(index).join(" ");
		const punctuationBias = /[,:;.!?]$/.test(words[index - 1] ?? "") ? -0.35 : 0;
		const score = Math.abs(index - midpoint) + Math.abs(left.length - right.length) / 24 + punctuationBias;
		if (score < bestScore) {
			bestScore = score;
			bestIndex = index;
		}
	}

	return bestIndex;
}

function splitSubtitleTextIntoBalancedLines(text: string): string[] {
	const normalizedText = cleanupSubtitleText(text);
	const words = normalizedText.split(/\s+/).filter(Boolean);
	if (words.length <= SUBTITLE_SPLIT_MAX_WORDS && normalizedText.length <= SUBTITLE_SPLIT_MAX_CHARS) {
		return [normalizedText];
	}

	const parts: string[] = [];
	let remainingWords = [...words];

	while (remainingWords.length > 0) {
		if (
			remainingWords.length <= SUBTITLE_SPLIT_MAX_WORDS &&
			remainingWords.join(" ").length <= SUBTITLE_SPLIT_MAX_CHARS
		) {
			parts.push(remainingWords.join(" "));
			break;
		}

		const splitIndex = pickSubtitleSplitIndex(
			remainingWords.slice(0, Math.min(remainingWords.length, SUBTITLE_SPLIT_MAX_WORDS + 2)),
		);
		parts.push(remainingWords.slice(0, splitIndex).join(" "));
		remainingWords = remainingWords.slice(splitIndex);
	}

	return parts.filter(Boolean);
}

function splitSubtitleTextIntoWordGroups(text: string): string[] {
	const words = text
		.split(/\s+/)
		.map((word) => word.trim())
		.filter(Boolean);

	if (words.length <= MAX_SUBTITLE_WORDS_PER_CHUNK) {
		return words.length > 0 ? [words.join(" ")] : [];
	}

	const groups: string[] = [];
	let index = 0;
	const remainingAfterFirst = words.length - 1;
	if (remainingAfterFirst > 0 && remainingAfterFirst % MAX_SUBTITLE_WORDS_PER_CHUNK === 0) {
		groups.push(words[index] ?? "");
		index += 1;
	}

	while (index < words.length) {
		groups.push(words.slice(index, index + MAX_SUBTITLE_WORDS_PER_CHUNK).join(" "));
		index += MAX_SUBTITLE_WORDS_PER_CHUNK;
	}

	return groups.filter(Boolean);
}

function estimateSubtitleGroupWeight(text: string): number {
	const compactText = text.replace(/\s+/g, "");
	return Math.max(1, compactText.length);
}

function mergeSubtitleGroupsToFitDuration(groups: string[], availableDurationMs: number): string[] {
	const mergedGroups = [...groups];
	while (
		mergedGroups.length > 1 &&
		availableDurationMs > 0 &&
		mergedGroups.length * MIN_SUBTITLE_DURATION_MS > availableDurationMs
	) {
		let bestPairIndex = 0;
		let bestPairWeight = Number.POSITIVE_INFINITY;

		for (let index = 0; index < mergedGroups.length - 1; index += 1) {
			const pairWeight =
				estimateSubtitleGroupWeight(mergedGroups[index]) +
				estimateSubtitleGroupWeight(mergedGroups[index + 1]);
			if (pairWeight < bestPairWeight) {
				bestPairWeight = pairWeight;
				bestPairIndex = index;
			}
		}

		mergedGroups.splice(
			bestPairIndex,
			2,
			`${mergedGroups[bestPairIndex]} ${mergedGroups[bestPairIndex + 1]}`.trim(),
		);
	}

	return mergedGroups.filter(Boolean);
}

function computePercentile(sortedValues: number[], percentile: number): number {
	if (sortedValues.length === 0) {
		return 0;
	}

	const clampedPercentile = clamp(percentile, 0, 1);
	const position = (sortedValues.length - 1) * clampedPercentile;
	const leftIndex = Math.floor(position);
	const rightIndex = Math.min(sortedValues.length - 1, Math.ceil(position));
	const mix = position - leftIndex;
	return sortedValues[leftIndex] * (1 - mix) + sortedValues[rightIndex] * mix;
}

function buildSubtitleAudioTimingAnalysis(
	audioContext?: SubtitleAudioTimingContext | null,
): SubtitleAudioTimingAnalysis | null {
	if (!audioContext || audioContext.samples.length === 0 || audioContext.sampleRate <= 0) {
		return null;
	}

	const frameSize = Math.max(
		32,
		Math.round((audioContext.sampleRate * AUDIO_ANALYSIS_FRAME_MS) / 1000),
	);
	const frameDurationMs = (frameSize / audioContext.sampleRate) * 1000;
	const totalFrames = Math.max(1, Math.ceil(audioContext.samples.length / frameSize));
	const frameEnergy = new Array<number>(totalFrames).fill(0);

	for (let frameIndex = 0; frameIndex < totalFrames; frameIndex += 1) {
		const start = frameIndex * frameSize;
		const end = Math.min(audioContext.samples.length, start + frameSize);
		let sumSquares = 0;

		for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
			const sample = audioContext.samples[sampleIndex] ?? 0;
			sumSquares += sample * sample;
		}

		const sampleCount = Math.max(1, end - start);
		frameEnergy[frameIndex] = Math.sqrt(sumSquares / sampleCount);
	}

	const smoothedEnergy = frameEnergy.map((_, frameIndex) => {
		let energySum = 0;
		let weightSum = 0;

		for (
			let offset = -AUDIO_SMOOTHING_RADIUS;
			offset <= AUDIO_SMOOTHING_RADIUS;
			offset += 1
		) {
			const candidateIndex = frameIndex + offset;
			if (candidateIndex < 0 || candidateIndex >= frameEnergy.length) {
				continue;
			}

			const weight = AUDIO_SMOOTHING_RADIUS + 1 - Math.abs(offset);
			energySum += frameEnergy[candidateIndex] * weight;
			weightSum += weight;
		}

		return weightSum > 0 ? energySum / weightSum : frameEnergy[frameIndex];
	});

	const sortedEnergy = [...smoothedEnergy].sort((left, right) => left - right);
	const noiseFloor = computePercentile(sortedEnergy, 0.18);
	const midEnergy = computePercentile(sortedEnergy, 0.55);
	const peakEnergy = computePercentile(sortedEnergy, 0.9);
	const dynamicRange = Math.max(0.0001, peakEnergy - noiseFloor);
	const silenceThreshold = clamp(noiseFloor + (midEnergy - noiseFloor) * 0.28, 0.0012, 0.05);
	const speechThreshold = Math.max(
		silenceThreshold * 1.18,
		clamp(noiseFloor + dynamicRange * 0.2, 0.002, 0.08),
	);

	return {
		frameDurationMs,
		smoothedEnergy,
		silenceThreshold,
		speechMask: smoothedEnergy.map((energy) => energy >= speechThreshold),
	};
}

function msToFrameIndex(analysis: SubtitleAudioTimingAnalysis, valueMs: number): number {
	return clamp(
		Math.round(valueMs / analysis.frameDurationMs),
		0,
		Math.max(0, analysis.smoothedEnergy.length - 1),
	);
}

function frameIndexToStartMs(analysis: SubtitleAudioTimingAnalysis, frameIndex: number): number {
	return Math.round(frameIndex * analysis.frameDurationMs);
}

function frameIndexToEndMs(analysis: SubtitleAudioTimingAnalysis, frameIndex: number): number {
	return Math.round((frameIndex + 1) * analysis.frameDurationMs);
}

function snapChunkStartToSpeech(
	startMs: number,
	endMs: number,
	analysis: SubtitleAudioTimingAnalysis,
): number {
	const searchWindowMs = Math.max(
		AUDIO_BOUNDARY_SEARCH_MS,
		Math.round((endMs - startMs) * 0.4),
	);
	const searchStart = msToFrameIndex(analysis, startMs);
	const searchEnd = msToFrameIndex(analysis, Math.min(endMs, startMs + searchWindowMs));

	for (let frameIndex = searchStart; frameIndex <= searchEnd; frameIndex += 1) {
		if (!analysis.speechMask[frameIndex]) {
			continue;
		}

		let onsetFrame = frameIndex;
		while (onsetFrame > searchStart && analysis.speechMask[onsetFrame - 1]) {
			onsetFrame -= 1;
		}

		return clamp(frameIndexToStartMs(analysis, onsetFrame), startMs, endMs);
	}

	return startMs;
}

function snapChunkEndToSpeech(
	startMs: number,
	endMs: number,
	analysis: SubtitleAudioTimingAnalysis,
): number {
	const searchWindowMs = Math.max(
		AUDIO_BOUNDARY_SEARCH_MS,
		Math.round((endMs - startMs) * 0.4),
	);
	const searchStart = msToFrameIndex(analysis, Math.max(startMs, endMs - searchWindowMs));
	const searchEnd = msToFrameIndex(analysis, endMs);

	for (let frameIndex = searchEnd; frameIndex >= searchStart; frameIndex -= 1) {
		if (!analysis.speechMask[frameIndex]) {
			continue;
		}

		let offsetFrame = frameIndex;
		while (offsetFrame < searchEnd && analysis.speechMask[offsetFrame + 1]) {
			offsetFrame += 1;
		}

		return clamp(frameIndexToEndMs(analysis, offsetFrame), startMs, endMs);
	}

	return endMs;
}

function snapBoundaryToPause(
	targetMs: number,
	minMs: number,
	maxMs: number,
	analysis: SubtitleAudioTimingAnalysis,
): number {
	if (maxMs <= minMs) {
		return minMs;
	}

	const targetFrame = msToFrameIndex(analysis, targetMs);
	const searchStart = msToFrameIndex(
		analysis,
		Math.max(minMs, targetMs - AUDIO_PAUSE_SEARCH_MS),
	);
	const searchEnd = msToFrameIndex(
		analysis,
		Math.min(maxMs, targetMs + AUDIO_PAUSE_SEARCH_MS),
	);
	const minimumSilentFrames = Math.max(
		2,
		Math.round(AUDIO_MIN_SILENCE_RUN_MS / analysis.frameDurationMs),
	);

	let bestRunCenter: number | null = null;
	let bestRunScore = Number.NEGATIVE_INFINITY;
	let currentRunStart = -1;

	for (let frameIndex = searchStart; frameIndex <= searchEnd + 1; frameIndex += 1) {
		const isSilent =
			frameIndex <= searchEnd &&
			(analysis.smoothedEnergy[frameIndex] ?? 0) <= analysis.silenceThreshold;

		if (isSilent) {
			if (currentRunStart < 0) {
				currentRunStart = frameIndex;
			}
			continue;
		}

		if (currentRunStart < 0) {
			continue;
		}

		const runEnd = frameIndex - 1;
		const runLength = runEnd - currentRunStart + 1;
		if (runLength >= minimumSilentFrames) {
			const runCenter = Math.round((currentRunStart + runEnd) / 2);
			const runScore = runLength * 6 - Math.abs(runCenter - targetFrame);
			if (runScore > bestRunScore) {
				bestRunScore = runScore;
				bestRunCenter = runCenter;
			}
		}

		currentRunStart = -1;
	}

	if (bestRunCenter !== null) {
		return clamp(frameIndexToStartMs(analysis, bestRunCenter), minMs, maxMs);
	}

	let lowestEnergyFrame = targetFrame;
	let lowestEnergyValue = Number.POSITIVE_INFINITY;

	for (let frameIndex = searchStart; frameIndex <= searchEnd; frameIndex += 1) {
		const energy = analysis.smoothedEnergy[frameIndex] ?? Number.POSITIVE_INFINITY;
		if (
			energy < lowestEnergyValue ||
			(energy === lowestEnergyValue &&
				Math.abs(frameIndex - targetFrame) < Math.abs(lowestEnergyFrame - targetFrame))
		) {
			lowestEnergyValue = energy;
			lowestEnergyFrame = frameIndex;
		}
	}

	return clamp(frameIndexToStartMs(analysis, lowestEnergyFrame), minMs, maxMs);
}

function refineChunkBounds(
	startMs: number,
	endMs: number,
	analysis: SubtitleAudioTimingAnalysis | null,
): [number, number] {
	if (!analysis || endMs <= startMs) {
		return [startMs, endMs];
	}

	const refinedStartMs = snapChunkStartToSpeech(startMs, endMs, analysis);
	const refinedEndMs = snapChunkEndToSpeech(refinedStartMs, endMs, analysis);

	if (refinedEndMs <= refinedStartMs) {
		return [startMs, endMs];
	}

	return [refinedStartMs, refinedEndMs];
}

function splitWhisperChunkIntoDynamicChunks(
	chunk: WhisperSubtitleChunk,
	audioAnalysis: SubtitleAudioTimingAnalysis | null,
): WhisperSubtitleChunk[] {
	const text = chunk.text.replace(/\s+/g, " ").trim();
	if (!text || isNonSpeechWhisperLabel(text)) {
		return [];
	}

	const rawStartMs = Math.round(chunk.timestamp[0] * 1000);
	const rawEndMs = Math.round(chunk.timestamp[1] * 1000);
	const fallbackEndMs =
		rawEndMs > rawStartMs ? rawEndMs : rawStartMs + FALLBACK_SUBTITLE_DURATION_MS;
	const [refinedStartMs, refinedEndMs] = refineChunkBounds(
		rawStartMs,
		fallbackEndMs,
		audioAnalysis,
	);
	const availableDurationMs = Math.max(MIN_SUBTITLE_DURATION_MS, refinedEndMs - refinedStartMs);

	const groups = mergeSubtitleGroupsToFitDuration(
		splitSubtitleTextIntoWordGroups(text),
		availableDurationMs,
	);
	if (groups.length <= 1) {
		return [
			{
				text,
				timestamp: [refinedStartMs / 1000, refinedEndMs / 1000],
			},
		];
	}

	const totalWeight = groups.reduce((sum, group) => sum + estimateSubtitleGroupWeight(group), 0);
	let accumulatedWeight = 0;
	let currentStartMs = refinedStartMs;

	return groups.map((group, index) => {
		const isLastGroup = index === groups.length - 1;
		const remainingGroups = groups.length - index - 1;
		const groupWeight = estimateSubtitleGroupWeight(group);
		accumulatedWeight += groupWeight;

		let nextEndMs = refinedEndMs;
		if (!isLastGroup) {
			const weightedTargetMs =
				refinedStartMs + Math.round((availableDurationMs * accumulatedWeight) / totalWeight);
			const minBoundaryMs = currentStartMs + MIN_SUBTITLE_DURATION_MS;
			const maxBoundaryMs =
				refinedEndMs - remainingGroups * MIN_SUBTITLE_DURATION_MS;
			const clampedTargetMs = clamp(weightedTargetMs, minBoundaryMs, maxBoundaryMs);
			nextEndMs = audioAnalysis
				? snapBoundaryToPause(clampedTargetMs, minBoundaryMs, maxBoundaryMs, audioAnalysis)
				: clampedTargetMs;
		}

		const safeEndMs = Math.max(currentStartMs + MIN_SUBTITLE_DURATION_MS, nextEndMs);
		const subtitleChunk: WhisperSubtitleChunk = {
			text: group,
			timestamp: [currentStartMs / 1000, safeEndMs / 1000],
		};
		currentStartMs = safeEndMs;
		return subtitleChunk;
	});
}

function parseWhisperCliTimestamp(timestamp: string): number {
	const match = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/.exec(timestamp.trim());
	if (!match) {
		return 0;
	}

	const [, hours, minutes, seconds, milliseconds] = match;
	return (
		Number.parseInt(hours, 10) * 3600 +
		Number.parseInt(minutes, 10) * 60 +
		Number.parseInt(seconds, 10) +
		Number.parseInt(milliseconds, 10) / 1000
	);
}

function parseSrtTimestamp(timestamp: string): number {
	const match = /^(\d{2}):(\d{2}):(\d{2}),(\d{3})$/.exec(timestamp.trim());
	if (!match) {
		return 0;
	}

	const [, hours, minutes, seconds, milliseconds] = match;
	return (
		Number.parseInt(hours, 10) * 3600 +
		Number.parseInt(minutes, 10) * 60 +
		Number.parseInt(seconds, 10) +
		Number.parseInt(milliseconds, 10) / 1000
	);
}

export function parseWhisperCliOutput(output: string): WhisperSubtitleChunk[] {
	const normalizedOutput = output.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
	const chunks: WhisperSubtitleChunk[] = [];

	for (const match of normalizedOutput.matchAll(WHISPER_CLI_SEGMENT_PATTERN)) {
		const text = match[3]?.replace(/\s+/g, " ").trim();
		if (!text) {
			continue;
		}

		const start = parseWhisperCliTimestamp(match[1]);
		const end = parseWhisperCliTimestamp(match[2]);
		if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
			continue;
		}

		chunks.push({
			text,
			timestamp: [start, end],
		});
	}

	if (chunks.length > 0) {
		return chunks;
	}

	for (const match of normalizedOutput.matchAll(SRT_SEGMENT_PATTERN)) {
		const text = match[3]?.replace(/\s+/g, " ").trim();
		if (!text) {
			continue;
		}

		const start = parseSrtTimestamp(match[1]);
		const end = parseSrtTimestamp(match[2]);
		if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
			continue;
		}

		chunks.push({
			text,
			timestamp: [start, end],
		});
	}

	return chunks;
}

export function isNonSpeechWhisperLabel(text: string): boolean {
	const trimmed = text.replace(/\s+/g, " ").trim();
	if (!trimmed) {
		return true;
	}

	const wrappedMatch =
		STAR_WRAPPED_LABEL_PATTERN.exec(trimmed) ?? BRACKET_WRAPPED_LABEL_PATTERN.exec(trimmed);
	if (!wrappedMatch) {
		return false;
	}

	const inner = wrappedMatch[1]?.trim();
	if (!inner) {
		return true;
	}

	const words = inner.split(/\s+/).filter(Boolean);
	return words.length > 0 && words.length <= 3;
}

export function isGeneratedSubtitleAnnotation(annotationId: string): boolean {
	return annotationId.startsWith(GENERATED_SUBTITLE_PREFIX);
}

export function getSubtitleStylePresetDefinition(
	presetId: SubtitleStylePresetId,
): SubtitleStylePresetDefinition {
	return (
		SUBTITLE_STYLE_PRESETS.find((preset) => preset.id === presetId) ?? SUBTITLE_STYLE_PRESETS[0]
	);
}

export function applySubtitleStylePreset(
	annotations: AnnotationRegion[],
	presetId: SubtitleStylePresetId,
): AnnotationRegion[] {
	const preset = getSubtitleStylePresetDefinition(presetId);

	return normalizeGeneratedSubtitleAnnotations(
		annotations.map((annotation) => ({
			...annotation,
			position: { ...preset.position },
			size: { ...preset.size },
			style: { ...preset.style },
		})),
	);
}

export function cleanupSubtitlePunctuation(
	annotations: AnnotationRegion[],
): AnnotationRegion[] {
	return normalizeGeneratedSubtitleAnnotations(
		annotations.map((annotation) => {
			const normalizedText = cleanupSubtitleText(annotation.textContent ?? annotation.content);
			return {
				...annotation,
				content: normalizedText,
				textContent: normalizedText,
			};
		}),
	);
}

export function applySubtitleTermReplacements(
	annotations: AnnotationRegion[],
): AnnotationRegion[] {
	return normalizeGeneratedSubtitleAnnotations(
		annotations.map((annotation) => {
			let nextText = annotation.textContent ?? annotation.content;
			for (const [pattern, replacement] of DEFAULT_SUBTITLE_TERM_REPLACEMENTS) {
				nextText = nextText.replace(pattern, replacement);
			}
			nextText = cleanupSubtitleText(nextText);
			return {
				...annotation,
				content: nextText,
				textContent: nextText,
			};
		}),
	);
}

export function mergeShortSubtitleAnnotations(
	annotations: AnnotationRegion[],
): AnnotationRegion[] {
	const sorted = normalizeGeneratedSubtitleAnnotations(annotations);
	const merged: AnnotationRegion[] = [];

	for (let index = 0; index < sorted.length; index += 1) {
		let current = { ...sorted[index] };

		while (index + 1 < sorted.length) {
			const next = sorted[index + 1];
			const currentDuration = current.endMs - current.startMs;
			const nextDuration = next.endMs - next.startMs;
			const gapMs = Math.max(0, next.startMs - current.endMs);
			const combinedText = cleanupSubtitleText(
				`${current.textContent ?? current.content} ${next.textContent ?? next.content}`,
			);
			const combinedWordCount = countSubtitleWords(combinedText);
			const shouldMerge =
				gapMs <= SUBTITLE_MERGE_GAP_MS &&
				(currentDuration <= SUBTITLE_SHORT_DURATION_MS ||
					nextDuration <= SUBTITLE_SHORT_DURATION_MS ||
					countSubtitleWords(current.textContent ?? current.content) <= SUBTITLE_SHORT_WORD_COUNT ||
					countSubtitleWords(next.textContent ?? next.content) <= SUBTITLE_SHORT_WORD_COUNT) &&
				combinedWordCount <= SUBTITLE_MERGE_MAX_WORDS &&
				next.endMs - current.startMs <= SUBTITLE_MERGE_MAX_DURATION_MS;

			if (!shouldMerge) {
				break;
			}

			current = {
				...current,
				endMs: next.endMs,
				content: combinedText,
				textContent: combinedText,
			};
			index += 1;
		}

		merged.push(current);
	}

	return normalizeGeneratedSubtitleAnnotations(merged);
}

export function splitLongSubtitleAnnotations(
	annotations: AnnotationRegion[],
): AnnotationRegion[] {
	const splitAnnotations: AnnotationRegion[] = [];

	for (const annotation of normalizeGeneratedSubtitleAnnotations(annotations)) {
		const text = cleanupSubtitleText(annotation.textContent ?? annotation.content);
		const parts = splitSubtitleTextIntoBalancedLines(text);
		const durationMs = annotation.endMs - annotation.startMs;

		if (parts.length <= 1 || durationMs < MIN_SUBTITLE_DURATION_MS * parts.length) {
			splitAnnotations.push({
				...annotation,
				content: text,
				textContent: text,
			});
			continue;
		}

		const totalWeight = parts.reduce((sum, part) => sum + Math.max(1, part.length), 0);
		let currentStartMs = annotation.startMs;

		parts.forEach((part, index) => {
			const remainingParts = parts.length - index - 1;
			const isLastPart = remainingParts === 0;
			const partWeight = Math.max(1, part.length);
			const provisionalDuration = Math.round((durationMs * partWeight) / totalWeight);
			const maxEndMs = annotation.endMs - remainingParts * MIN_SUBTITLE_DURATION_MS;
			const endMs = isLastPart
				? annotation.endMs
				: clamp(
						currentStartMs + Math.max(MIN_SUBTITLE_DURATION_MS, provisionalDuration),
						currentStartMs + MIN_SUBTITLE_DURATION_MS,
						maxEndMs,
					);

			splitAnnotations.push({
				...annotation,
				startMs: currentStartMs,
				endMs,
				content: part,
				textContent: part,
			});
			currentStartMs = endMs;
		});
	}

	return normalizeGeneratedSubtitleAnnotations(splitAnnotations);
}

export function buildSubtitleAnnotations(
	chunks: WhisperSubtitleChunk[],
	totalDurationMs: number,
	audioContext?: SubtitleAudioTimingContext,
): AnnotationRegion[] {
	const audioAnalysis = buildSubtitleAudioTimingAnalysis(audioContext);

	return chunks
		.flatMap((chunk) => splitWhisperChunkIntoDynamicChunks(chunk, audioAnalysis))
		.map((chunk, index) => {
			const text = chunk.text.replace(/\s+/g, " ").trim();
			if (!text || isNonSpeechWhisperLabel(text)) {
				return null;
			}

			const startMs = Math.max(0, Math.round(chunk.timestamp[0] * 1000));
			const rawEndMs = Math.round(chunk.timestamp[1] * 1000);
			const boundedEndMs =
				rawEndMs > startMs ? rawEndMs : startMs + FALLBACK_SUBTITLE_DURATION_MS;
			const endMs = clamp(
				Math.max(startMs + MIN_SUBTITLE_DURATION_MS, boundedEndMs),
				startMs + MIN_SUBTITLE_DURATION_MS,
				Math.max(startMs + MIN_SUBTITLE_DURATION_MS, totalDurationMs || boundedEndMs),
			);

			const subtitleAnnotation: AnnotationRegion = {
				id: `${GENERATED_SUBTITLE_PREFIX}${index + 1}`,
				startMs,
				endMs,
				type: "text",
				content: text,
				textContent: text,
				position: { x: 10, y: 78 },
				size: { width: 80, height: 14 },
				style: {
					...DEFAULT_ANNOTATION_STYLE,
					color: "#ffffff",
					backgroundColor: "rgba(0, 0, 0, 0.72)",
					fontSize: 28,
					fontFamily: "system-ui, -apple-system, sans-serif",
					fontWeight: "bold",
					textAlign: "center",
				},
				zIndex: 10_000 + index,
			};

			return subtitleAnnotation;
		})
		.filter((annotation): annotation is AnnotationRegion => annotation !== null);
}

export function replaceGeneratedSubtitleAnnotations(
	existingAnnotations: AnnotationRegion[],
	nextSubtitles: AnnotationRegion[],
): AnnotationRegion[] {
	return [
		...existingAnnotations.filter((annotation) => !isGeneratedSubtitleAnnotation(annotation.id)),
		...nextSubtitles,
	];
}
