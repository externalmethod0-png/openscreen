import type { AudioAutomationPoint, TrimRegion } from "@/components/video-editor/types";
import { resolveAutomationGain, sortAutomationPoints } from "./audioMixing";

export interface AutoFadeAroundCutsOptions {
	fadeDurationMs?: number;
	pointToleranceMs?: number;
}

export interface AutoFadeAroundCutsResult {
	points: AudioAutomationPoint[];
	addedPoints: number;
	affectedCuts: number;
}

export interface SelectionAudioActionResult {
	points: AudioAutomationPoint[];
	changed: boolean;
}

const DEFAULT_FADE_DURATION_MS = 80;
const DEFAULT_POINT_TOLERANCE_MS = 18;
const SELECTION_STEP_MS = 1;

function createAutomationPoint(timeMs: number, gain: number): AudioAutomationPoint {
	return {
		id: `audio-point-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		timeMs: Math.max(0, Math.round(timeMs)),
		gain: Math.max(0, Math.min(2, gain)),
	};
}

function hasPointNearTime(
	points: readonly AudioAutomationPoint[],
	timeMs: number,
	toleranceMs: number,
): boolean {
	return points.some((point) => Math.abs(point.timeMs - timeMs) <= toleranceMs);
}

function findPointIndexAtTime(points: readonly AudioAutomationPoint[], timeMs: number): number {
	return points.findIndex((point) => point.timeMs === timeMs);
}

function upsertPoint(
	points: AudioAutomationPoint[],
	timeMs: number,
	gain: number,
): void {
	const normalizedTimeMs = Math.max(0, Math.round(timeMs));
	const normalizedGain = Math.max(0, Math.min(2, gain));
	const existingIndex = findPointIndexAtTime(points, normalizedTimeMs);
	if (existingIndex >= 0) {
		points[existingIndex] = {
			...points[existingIndex],
			timeMs: normalizedTimeMs,
			gain: normalizedGain,
		};
		return;
	}

	points.push(createAutomationPoint(normalizedTimeMs, normalizedGain));
}

function pointsEqual(
	left: readonly AudioAutomationPoint[],
	right: readonly AudioAutomationPoint[],
): boolean {
	if (left.length !== right.length) {
		return false;
	}

	for (let index = 0; index < left.length; index += 1) {
		const leftPoint = left[index];
		const rightPoint = right[index];
		if (
			leftPoint.timeMs !== rightPoint.timeMs ||
			Math.abs(leftPoint.gain - rightPoint.gain) > 0.0001
		) {
			return false;
		}
	}

	return true;
}

function createSelectionEnvelopeResult(
	originalPoints: readonly AudioAutomationPoint[],
	nextPoints: AudioAutomationPoint[],
): SelectionAudioActionResult {
	const sortedNextPoints = sortAutomationPoints(nextPoints);
	return {
		points: sortedNextPoints,
		changed: !pointsEqual(sortAutomationPoints([...originalPoints]), sortedNextPoints),
	};
}

export function applyMuteSelection(
	baseGain: number,
	points: readonly AudioAutomationPoint[],
	selection: TrimRegion,
): SelectionAudioActionResult {
	const startMs = Math.max(0, Math.round(selection.startMs));
	const endMs = Math.max(startMs, Math.round(selection.endMs));
	const beforeSelectionMs = Math.max(0, startMs - SELECTION_STEP_MS);
	const afterSelectionMs = endMs + SELECTION_STEP_MS;
	const beforeGain = resolveAutomationGain(baseGain, [...points], beforeSelectionMs);
	const afterGain = resolveAutomationGain(baseGain, [...points], afterSelectionMs);
	const workingPoints = points.filter(
		(point) => point.timeMs < beforeSelectionMs || point.timeMs > afterSelectionMs,
	);

	if (startMs > 0) {
		upsertPoint(workingPoints, beforeSelectionMs, beforeGain);
	}
	upsertPoint(workingPoints, startMs, 0);
	upsertPoint(workingPoints, endMs, 0);
	upsertPoint(workingPoints, afterSelectionMs, afterGain);

	return createSelectionEnvelopeResult(points, workingPoints);
}

export function applyFadeInSelection(
	baseGain: number,
	points: readonly AudioAutomationPoint[],
	selection: TrimRegion,
): SelectionAudioActionResult {
	const startMs = Math.max(0, Math.round(selection.startMs));
	const endMs = Math.max(startMs, Math.round(selection.endMs));
	const beforeSelectionMs = Math.max(0, startMs - SELECTION_STEP_MS);
	const endGain = resolveAutomationGain(baseGain, [...points], endMs + SELECTION_STEP_MS);
	const workingPoints = points.filter(
		(point) => point.timeMs < beforeSelectionMs || point.timeMs > endMs,
	);

	if (startMs > 0) {
		const beforeGain = resolveAutomationGain(baseGain, [...points], beforeSelectionMs);
		upsertPoint(workingPoints, beforeSelectionMs, beforeGain);
	}
	upsertPoint(workingPoints, startMs, 0);
	upsertPoint(workingPoints, endMs, endGain);

	return createSelectionEnvelopeResult(points, workingPoints);
}

export function applyFadeOutSelection(
	baseGain: number,
	points: readonly AudioAutomationPoint[],
	selection: TrimRegion,
): SelectionAudioActionResult {
	const startMs = Math.max(0, Math.round(selection.startMs));
	const endMs = Math.max(startMs, Math.round(selection.endMs));
	const afterSelectionMs = endMs + SELECTION_STEP_MS;
	const startGain = resolveAutomationGain(baseGain, [...points], startMs);
	const afterGain = resolveAutomationGain(baseGain, [...points], afterSelectionMs);
	const workingPoints = points.filter(
		(point) => point.timeMs < startMs || point.timeMs > afterSelectionMs,
	);

	upsertPoint(workingPoints, startMs, startGain);
	upsertPoint(workingPoints, endMs, 0);
	upsertPoint(workingPoints, afterSelectionMs, afterGain);

	return createSelectionEnvelopeResult(points, workingPoints);
}

export function applyAutoFadeAroundCuts(
	baseGain: number,
	points: readonly AudioAutomationPoint[],
	trims: readonly TrimRegion[],
	options: AutoFadeAroundCutsOptions = {},
): AutoFadeAroundCutsResult {
	const fadeDurationMs = Math.max(10, options.fadeDurationMs ?? DEFAULT_FADE_DURATION_MS);
	const pointToleranceMs = Math.max(1, options.pointToleranceMs ?? DEFAULT_POINT_TOLERANCE_MS);
	const sortedTrims = [...trims]
		.filter((trim) => trim.endMs > trim.startMs)
		.sort((left, right) => left.startMs - right.startMs);
	const workingPoints = sortAutomationPoints([...points]);
	let addedPoints = 0;
	let affectedCuts = 0;

	for (const trim of sortedTrims) {
		const fadeOutStartMs = Math.max(0, trim.startMs - fadeDurationMs);
		const fadeInEndMs = trim.endMs + fadeDurationMs;
		const beforeCutGain = resolveAutomationGain(baseGain, workingPoints, fadeOutStartMs);
		const afterCutGain = resolveAutomationGain(baseGain, workingPoints, fadeInEndMs);
		const targetPoints = new Map<number, number>();

		targetPoints.set(Math.round(fadeOutStartMs), beforeCutGain);
		targetPoints.set(Math.round(trim.startMs), 0);
		targetPoints.set(Math.round(trim.endMs), 0);
		targetPoints.set(Math.round(fadeInEndMs), afterCutGain);

		let cutChanged = false;

		for (const [timeMs, gain] of targetPoints) {
			if (hasPointNearTime(workingPoints, timeMs, pointToleranceMs)) {
				continue;
			}

			workingPoints.push(createAutomationPoint(timeMs, gain));
			addedPoints += 1;
			cutChanged = true;
		}

		if (cutChanged) {
			affectedCuts += 1;
			workingPoints.sort((left, right) => left.timeMs - right.timeMs);
		}
	}

	return {
		points: workingPoints,
		addedPoints,
		affectedCuts,
	};
}
