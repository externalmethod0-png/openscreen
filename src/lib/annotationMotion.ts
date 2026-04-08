import type {
	AnnotationAnimation,
	AnnotationRegion,
} from "@/components/video-editor/types";

export interface AnnotationMotionState {
	opacity: number;
	scale: number;
	translateY: number;
	displayText: string;
	showTypingCaret: boolean;
}

function clamp01(value: number) {
	if (!Number.isFinite(value)) {
		return 0;
	}
	return Math.min(1, Math.max(0, value));
}

function splitTextUnits(text: string): string[] {
	return Array.from(text ?? "");
}

function resolveSafeAnimation(animation?: AnnotationAnimation) {
	return {
		enterPreset: animation?.enterPreset ?? "none",
		exitPreset: animation?.exitPreset ?? "none",
		enterDurationMs: Math.max(0, animation?.enterDurationMs ?? 0),
		exitDurationMs: Math.max(0, animation?.exitDurationMs ?? 0),
	};
}

export function resolveAnnotationMotionState(
	annotation: AnnotationRegion,
	currentTimeMs: number,
	options?: { forceVisible?: boolean },
): AnnotationMotionState {
	const fullText = annotation.textContent ?? annotation.content ?? "";
	const units = splitTextUnits(fullText);
	const safeAnimation = resolveSafeAnimation(annotation.animation);
	const outOfRange = currentTimeMs < annotation.startMs || currentTimeMs > annotation.endMs;

	if (options?.forceVisible && outOfRange) {
		return {
			opacity: 1,
			scale: 1,
			translateY: 0,
			displayText: fullText,
			showTypingCaret: false,
		};
	}

	const enterProgress =
		safeAnimation.enterPreset === "none" || safeAnimation.enterDurationMs === 0
			? 1
			: clamp01((currentTimeMs - annotation.startMs) / safeAnimation.enterDurationMs);
	const exitProgress =
		safeAnimation.exitPreset === "none" || safeAnimation.exitDurationMs === 0
			? 1
			: clamp01((annotation.endMs - currentTimeMs) / safeAnimation.exitDurationMs);
	const containerProgress = clamp01(Math.min(enterProgress, exitProgress));

	let visibleCount = units.length;
	if (safeAnimation.enterPreset === "typewriter" && safeAnimation.enterDurationMs > 0) {
		visibleCount = Math.min(
			visibleCount,
			Math.max(1, Math.ceil(units.length * enterProgress)),
		);
	}
	if (safeAnimation.exitPreset === "keyboard-delete" && safeAnimation.exitDurationMs > 0) {
		visibleCount = Math.min(visibleCount, Math.max(0, Math.ceil(units.length * exitProgress)));
	}

	const inTypingWindow =
		safeAnimation.enterPreset === "typewriter" &&
		currentTimeMs >= annotation.startMs &&
		currentTimeMs <= annotation.startMs + safeAnimation.enterDurationMs &&
		visibleCount < units.length;
	const inDeletingWindow =
		safeAnimation.exitPreset === "keyboard-delete" &&
		currentTimeMs >= annotation.endMs - safeAnimation.exitDurationMs &&
		currentTimeMs <= annotation.endMs &&
		visibleCount < units.length;

	return {
		opacity: 0.15 + containerProgress * 0.85,
		scale: 0.94 + containerProgress * 0.06,
		translateY: (1 - containerProgress) * 18,
		displayText: units.slice(0, visibleCount).join(""),
		showTypingCaret: inTypingWindow || inDeletingWindow,
	};
}
