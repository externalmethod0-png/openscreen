import {
	DEFAULT_ANNOTATION_STYLE,
	type AnnotationAnimation,
	type AnnotationRegion,
} from "@/components/video-editor/types";
import { isGeneratedSubtitleAnnotation } from "./subtitles";

export const SUBTITLE_TIMING_OVERLAY_TEMPLATE_IDS = ["hook-punch", "title-ribbon"] as const;

const OVERLAY_FALLBACK_DURATION_MS = 1200;
const OVERLAY_MAX_GAP_MS = 320;
const OVERLAY_LOOKAHEAD_SEGMENTS = 4;
const OVERLAY_MIN_SIGNIFICANT_WORDS = 2;
const OVERLAY_MIN_SIGNIFICANT_CHARS = 8;

export type SubtitleTimingOverlayTemplateId = (typeof SUBTITLE_TIMING_OVERLAY_TEMPLATE_IDS)[number];

export interface SubtitleTimingOverlayDraft {
	startMs: number;
	endMs: number;
	type: "text";
	content: string;
	textContent: string;
	position: AnnotationRegion["position"];
	size: AnnotationRegion["size"];
	style: AnnotationRegion["style"];
	animation: AnnotationAnimation;
}

export interface SubtitleTimingOverlayTemplateDefinition {
	id: SubtitleTimingOverlayTemplateId;
	labelKey: string;
	successKey: string;
	position: AnnotationRegion["position"];
	size: AnnotationRegion["size"];
	style: AnnotationRegion["style"];
	animation: AnnotationAnimation;
	minDurationMs: number;
	maxSegments: number;
	maxChars: number;
	maxLineLength: number;
	textTransform: (text: string, maxLineLength: number) => string;
}

function normalizeOverlayText(text: string): string {
	return text
		.replace(/\s+/g, " ")
		.replace(/\s+([,.;:!?])/g, "$1")
		.trim();
}

function countWords(text: string): number {
	return normalizeOverlayText(text).split(/\s+/).filter(Boolean).length;
}

function scoreSubtitleSignificance(annotation: AnnotationRegion): number {
	const text = normalizeOverlayText(annotation.textContent ?? annotation.content);
	return countWords(text) * 10 + text.length;
}

function pickMeaningfulSubtitleAnchorIndex(sortedSubtitles: AnnotationRegion[]): number {
	const lookahead = Math.min(sortedSubtitles.length, OVERLAY_LOOKAHEAD_SEGMENTS);

	for (let index = 0; index < lookahead; index += 1) {
		const text = normalizeOverlayText(
			sortedSubtitles[index]?.textContent ?? sortedSubtitles[index]?.content ?? "",
		);
		if (
			countWords(text) >= OVERLAY_MIN_SIGNIFICANT_WORDS ||
			text.length >= OVERLAY_MIN_SIGNIFICANT_CHARS
		) {
			return index;
		}
	}

	let bestIndex = 0;
	let bestScore = Number.NEGATIVE_INFINITY;
	for (let index = 0; index < lookahead; index += 1) {
		const score = scoreSubtitleSignificance(sortedSubtitles[index]);
		if (score > bestScore) {
			bestScore = score;
			bestIndex = index;
		}
	}

	return bestIndex;
}

function findBestLineBreakIndex(words: string[]): number {
	if (words.length <= 2) {
		return 1;
	}

	const midpoint = words.length / 2;
	let bestIndex = 1;
	let bestScore = Number.POSITIVE_INFINITY;

	for (let index = 1; index < words.length; index += 1) {
		const left = words.slice(0, index).join(" ");
		const right = words.slice(index).join(" ");
		const punctuationBias = /[,:;.!?]$/.test(words[index - 1] ?? "") ? -0.35 : 0;
		const score =
			Math.abs(index - midpoint) + Math.abs(left.length - right.length) / 18 + punctuationBias;

		if (score < bestScore) {
			bestScore = score;
			bestIndex = index;
		}
	}

	return bestIndex;
}

function splitOverlayTextIntoLines(text: string, maxLineLength: number): string[] {
	const normalized = normalizeOverlayText(text);
	if (normalized.length <= maxLineLength) {
		return [normalized];
	}

	const words = normalized.split(/\s+/).filter(Boolean);
	if (words.length <= 1) {
		return [normalized];
	}

	const splitIndex = findBestLineBreakIndex(words);
	return [words.slice(0, splitIndex).join(" "), words.slice(splitIndex).join(" ")].filter(Boolean);
}

function formatHookOverlayText(text: string, maxLineLength: number): string {
	return splitOverlayTextIntoLines(text.toUpperCase(), maxLineLength).join("\n");
}

function formatTitleOverlayText(text: string, maxLineLength: number): string {
	return splitOverlayTextIntoLines(text, maxLineLength).join("\n");
}

export const SUBTITLE_TIMING_OVERLAY_TEMPLATES: readonly SubtitleTimingOverlayTemplateDefinition[] =
	[
		{
			id: "hook-punch",
			labelKey: "subtitles.overlays.hookPunch",
			successKey: "subtitles.hookInserted",
			position: { x: 8, y: 8 },
			size: { width: 84, height: 20 },
			style: {
				...DEFAULT_ANNOTATION_STYLE,
				color: "#fff4b8",
				backgroundColor: "rgba(12, 13, 18, 0.88)",
				fontSize: 34,
				fontFamily: "Impact, Arial Black, sans-serif",
				fontWeight: "bold",
				textAlign: "center",
			},
			animation: {
				enterPreset: "typewriter",
				exitPreset: "keyboard-delete",
				enterDurationMs: 360,
				exitDurationMs: 280,
			},
			minDurationMs: 1400,
			maxSegments: 3,
			maxChars: 58,
			maxLineLength: 24,
			textTransform: formatHookOverlayText,
		},
		{
			id: "title-ribbon",
			labelKey: "subtitles.overlays.titleRibbon",
			successKey: "subtitles.titleInserted",
			position: { x: 8, y: 10 },
			size: { width: 54, height: 12 },
			style: {
				...DEFAULT_ANNOTATION_STYLE,
				color: "#ffffff",
				backgroundColor: "rgba(52, 178, 123, 0.92)",
				fontSize: 24,
				fontFamily: "system-ui, -apple-system, sans-serif",
				fontWeight: "bold",
				textAlign: "left",
			},
			animation: {
				enterPreset: "typewriter",
				exitPreset: "keyboard-delete",
				enterDurationMs: 280,
				exitDurationMs: 220,
			},
			minDurationMs: 1200,
			maxSegments: 2,
			maxChars: 52,
			maxLineLength: 22,
			textTransform: formatTitleOverlayText,
		},
	] as const;

export function getSubtitleTimingOverlayTemplateDefinition(
	templateId: SubtitleTimingOverlayTemplateId,
): SubtitleTimingOverlayTemplateDefinition {
	return (
		SUBTITLE_TIMING_OVERLAY_TEMPLATES.find((template) => template.id === templateId) ??
		SUBTITLE_TIMING_OVERLAY_TEMPLATES[0]
	);
}

function collectOverlayAnchorSubtitles(
	sortedSubtitles: AnnotationRegion[],
	template: SubtitleTimingOverlayTemplateDefinition,
): AnnotationRegion[] {
	if (sortedSubtitles.length === 0) {
		return [];
	}

	const anchorIndex = pickMeaningfulSubtitleAnchorIndex(sortedSubtitles);
	const selected: AnnotationRegion[] = [];

	for (let index = anchorIndex; index < sortedSubtitles.length; index += 1) {
		const candidate = sortedSubtitles[index];
		const previous = selected.length > 0 ? selected[selected.length - 1] : null;
		const candidateText = normalizeOverlayText(candidate.textContent ?? candidate.content);
		if (!candidateText) {
			continue;
		}

		if (
			previous &&
			candidate.startMs - previous.endMs > OVERLAY_MAX_GAP_MS &&
			selected.length > 0
		) {
			break;
		}

		const combinedText = normalizeOverlayText(
			[...selected, candidate]
				.map((annotation) => annotation.textContent ?? annotation.content)
				.join(" "),
		);
		if (selected.length >= template.maxSegments || combinedText.length > template.maxChars) {
			break;
		}

		selected.push(candidate);

		const lastSelected = selected[selected.length - 1] ?? candidate;
		const currentDuration = lastSelected.endMs - selected[0].startMs;
		if (currentDuration >= template.minDurationMs) {
			break;
		}
	}

	return selected;
}

export function buildSubtitleTimingOverlayDraft(
	annotations: AnnotationRegion[],
	templateId: SubtitleTimingOverlayTemplateId,
): SubtitleTimingOverlayDraft | null {
	const template = getSubtitleTimingOverlayTemplateDefinition(templateId);
	const sortedSubtitles = annotations
		.filter((annotation) => isGeneratedSubtitleAnnotation(annotation.id))
		.sort((left, right) => left.startMs - right.startMs);
	const anchorSubtitles = collectOverlayAnchorSubtitles(sortedSubtitles, template);

	if (anchorSubtitles.length === 0) {
		return null;
	}

	const combinedText = normalizeOverlayText(
		anchorSubtitles.map((annotation) => annotation.textContent ?? annotation.content).join(" "),
	);
	if (!combinedText) {
		return null;
	}

	const startMs = anchorSubtitles[0].startMs;
	const endMs = Math.max(
		startMs + OVERLAY_FALLBACK_DURATION_MS,
		anchorSubtitles[anchorSubtitles.length - 1]?.endMs ?? startMs + OVERLAY_FALLBACK_DURATION_MS,
	);
	const textContent = template.textTransform(combinedText, template.maxLineLength);

	return {
		startMs,
		endMs,
		type: "text",
		content: textContent,
		textContent,
		position: { ...template.position },
		size: { ...template.size },
		style: { ...template.style },
		animation: { ...template.animation },
	};
}
