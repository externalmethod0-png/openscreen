import { interpolateCursorAt } from "@/components/video-editor/videoPlayback/cursorFollowUtils";
import type { CursorTelemetryPoint } from "@/components/video-editor/types";

export const DEFAULT_MOUSE_SPOTLIGHT_ENABLED = false;
const MIN_SPOTLIGHT_RADIUS_PX = 90;
const SPOTLIGHT_RADIUS_RATIO = 0.14;
const SPOTLIGHT_FALLOFF_MULTIPLIER = 1.85;
const SPOTLIGHT_OPACITY = 0.62;

interface RectLike {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface CropRegionLike {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface TransformLike {
	scale: number;
	x: number;
	y: number;
}

export interface MouseSpotlightPoint {
	x: number;
	y: number;
}

export function getMouseSpotlightRadius(stageWidth: number, stageHeight: number): number {
	return Math.max(MIN_SPOTLIGHT_RADIUS_PX, Math.min(stageWidth, stageHeight) * SPOTLIGHT_RADIUS_RATIO);
}

export function resolveMouseSpotlightPoint(
	cursorTelemetry: CursorTelemetryPoint[],
	timeMs: number,
	baseMask: RectLike,
	transform: TransformLike,
	cropRegion?: CropRegionLike,
	contentRect?: RectLike | null,
): MouseSpotlightPoint | null {
	if (cursorTelemetry.length === 0 || baseMask.width <= 0 || baseMask.height <= 0) {
		return null;
	}

	const cursorFocus = interpolateCursorAt(cursorTelemetry, timeMs);
	if (!cursorFocus) {
		return null;
	}

	const crop = cropRegion ?? { x: 0, y: 0, width: 1, height: 1 };
	const relativeCx = (cursorFocus.cx - crop.x) / Math.max(crop.width, 0.0001);
	const relativeCy = (cursorFocus.cy - crop.y) / Math.max(crop.height, 0.0001);

	if (relativeCx < 0 || relativeCx > 1 || relativeCy < 0 || relativeCy > 1) {
		return null;
	}

	const baseRect = contentRect && contentRect.width > 0 && contentRect.height > 0 ? contentRect : baseMask;
	const baseX = baseRect.x + relativeCx * baseRect.width;
	const baseY = baseRect.y + relativeCy * baseRect.height;

	return {
		x: baseX * transform.scale + transform.x,
		y: baseY * transform.scale + transform.y,
	};
}

export function getMouseSpotlightBackground(
	point: MouseSpotlightPoint,
	radiusPx: number,
): string {
	const fadeRadius = radiusPx * SPOTLIGHT_FALLOFF_MULTIPLIER;
	return `radial-gradient(circle ${fadeRadius}px at ${point.x}px ${point.y}px, rgba(0,0,0,0) 0, rgba(0,0,0,0) ${radiusPx}px, rgba(0,0,0,${SPOTLIGHT_OPACITY * 0.45}) ${Math.round(radiusPx * 1.32)}px, rgba(0,0,0,${SPOTLIGHT_OPACITY}) ${Math.round(fadeRadius)}px)`;
}

export function drawMouseSpotlight(
	ctx: CanvasRenderingContext2D,
	canvasWidth: number,
	canvasHeight: number,
	point: MouseSpotlightPoint,
	radiusPx: number,
): void {
	const fadeRadius = radiusPx * SPOTLIGHT_FALLOFF_MULTIPLIER;
	const gradient = ctx.createRadialGradient(
		point.x,
		point.y,
		radiusPx,
		point.x,
		point.y,
		fadeRadius,
	);

	gradient.addColorStop(0, "rgba(0,0,0,0)");
	gradient.addColorStop(Math.min(0.55, radiusPx / Math.max(fadeRadius, 1)), "rgba(0,0,0,0)");
	gradient.addColorStop(0.82, `rgba(0,0,0,${SPOTLIGHT_OPACITY * 0.45})`);
	gradient.addColorStop(1, `rgba(0,0,0,${SPOTLIGHT_OPACITY})`);

	ctx.save();
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, canvasWidth, canvasHeight);
	ctx.restore();
}
