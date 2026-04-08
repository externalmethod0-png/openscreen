import {
	type CropRegion,
	DEFAULT_CROP_REGION,
	DEFAULT_SCREEN_POSITION,
	type CursorTelemetryPoint,
	type ScreenFramingMode,
	type ScreenPosition,
} from "@/components/video-editor/types";
import {
	adaptiveSmoothFactor,
	interpolateCursorAt,
	smoothCursorFocus,
} from "@/components/video-editor/videoPlayback/cursorFollowUtils";

const SCREEN_FOLLOW_MIN_FACTOR = 0.14;
const SCREEN_FOLLOW_MAX_FACTOR = 0.38;
const SCREEN_FOLLOW_RAMP_DISTANCE = 0.2;

function clamp01(value: number): number {
	if (!Number.isFinite(value)) {
		return 0.5;
	}
	return Math.min(1, Math.max(0, value));
}

export function normalizeScreenPosition(screenPosition?: ScreenPosition | null): ScreenPosition {
	return {
		cx: clamp01(screenPosition?.cx ?? DEFAULT_SCREEN_POSITION.cx),
		cy: clamp01(screenPosition?.cy ?? DEFAULT_SCREEN_POSITION.cy),
	};
}

export function resolveScreenFramingTargetPosition(params: {
	mode?: ScreenFramingMode | null;
	screenPosition?: ScreenPosition | null;
	cursorTelemetry?: CursorTelemetryPoint[];
	timeMs: number;
	cropRegion?: CropRegion;
}): ScreenPosition {
	const {
		mode = "manual",
		screenPosition,
		cursorTelemetry = [],
		timeMs,
		cropRegion = DEFAULT_CROP_REGION,
	} = params;
	const basePosition = normalizeScreenPosition(screenPosition);

	if (mode !== "cursor-follow" || cursorTelemetry.length === 0) {
		return basePosition;
	}

	const cursor = interpolateCursorAt(cursorTelemetry, timeMs);
	if (!cursor) {
		return basePosition;
	}

	const cropWidth = Math.max(cropRegion.width, 0.0001);
	const relativeCx = clamp01((cursor.cx - cropRegion.x) / cropWidth);

	return {
		cx: relativeCx,
		cy: basePosition.cy,
	};
}

export function smoothScreenFramingPosition(
	target: ScreenPosition,
	previous: ScreenPosition,
): ScreenPosition {
	const factor = adaptiveSmoothFactor(
		target,
		previous,
		SCREEN_FOLLOW_MIN_FACTOR,
		SCREEN_FOLLOW_MAX_FACTOR,
		SCREEN_FOLLOW_RAMP_DISTANCE,
	);

	return smoothCursorFocus(target, previous, factor);
}
