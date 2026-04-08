import {
	clampFocusToDepth,
	DEFAULT_ZOOM_DEPTH,
	type CursorTelemetryPoint,
	type ZoomFocusMode,
	type ZoomRegion,
} from "../types";
import { detectZoomDwellCandidates, normalizeCursorTelemetry } from "./zoomSuggestionUtils";

export const DEFAULT_SUGGESTION_SPACING_MS = 1800;

export type AutoZoomSuggestionFailureReason =
	| "no-telemetry"
	| "no-usable-telemetry"
	| "no-dwell"
	| "no-slots";

export interface AutoZoomSuggestion {
	startMs: number;
	endMs: number;
	depth: typeof DEFAULT_ZOOM_DEPTH;
	focus: ZoomRegion["focus"];
	focusMode: ZoomFocusMode;
}

export interface GenerateAutoZoomSuggestionsOptions {
	totalMs: number;
	cursorTelemetry: CursorTelemetryPoint[];
	existingZoomRegions?: Pick<ZoomRegion, "startMs" | "endMs">[];
	defaultDurationMs: number;
	focusMode?: ZoomFocusMode;
	spacingMs?: number;
}

export interface GenerateAutoZoomSuggestionsResult {
	suggestions: AutoZoomSuggestion[];
	reason: AutoZoomSuggestionFailureReason | null;
}

export function generateAutoZoomSuggestions({
	totalMs,
	cursorTelemetry,
	existingZoomRegions = [],
	defaultDurationMs,
	focusMode = "manual",
	spacingMs = DEFAULT_SUGGESTION_SPACING_MS,
}: GenerateAutoZoomSuggestionsOptions): GenerateAutoZoomSuggestionsResult {
	if (totalMs <= 0 || defaultDurationMs <= 0 || cursorTelemetry.length < 2) {
		return { suggestions: [], reason: "no-telemetry" };
	}

	const normalizedSamples = normalizeCursorTelemetry(cursorTelemetry, totalMs);
	if (normalizedSamples.length < 2) {
		return { suggestions: [], reason: "no-usable-telemetry" };
	}

	const dwellCandidates = detectZoomDwellCandidates(normalizedSamples);
	if (dwellCandidates.length === 0) {
		return { suggestions: [], reason: "no-dwell" };
	}

	const reservedSpans = [...existingZoomRegions]
		.map((region) => ({ start: region.startMs, end: region.endMs }))
		.sort((a, b) => a.start - b.start);
	const sortedCandidates = [...dwellCandidates].sort((a, b) => b.strength - a.strength);
	const acceptedCenters: number[] = [];
	const suggestions: AutoZoomSuggestion[] = [];

	for (const candidate of sortedCandidates) {
		const tooCloseToAccepted = acceptedCenters.some(
			(center) => Math.abs(center - candidate.centerTimeMs) < spacingMs,
		);
		if (tooCloseToAccepted) {
			continue;
		}

		const centeredStart = Math.round(candidate.centerTimeMs - defaultDurationMs / 2);
		const startMs = Math.max(0, Math.min(centeredStart, totalMs - defaultDurationMs));
		const endMs = startMs + defaultDurationMs;
		const overlapsExisting = reservedSpans.some(
			(span) => endMs > span.start && startMs < span.end,
		);

		if (overlapsExisting) {
			continue;
		}

		reservedSpans.push({ start: startMs, end: endMs });
		acceptedCenters.push(candidate.centerTimeMs);
		suggestions.push({
			startMs,
			endMs,
			depth: DEFAULT_ZOOM_DEPTH,
			focus: clampFocusToDepth(candidate.focus, DEFAULT_ZOOM_DEPTH),
			focusMode,
		});
	}

	return suggestions.length > 0
		? { suggestions, reason: null }
		: { suggestions: [], reason: "no-slots" };
}
