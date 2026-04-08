import type {
	WebcamBackgroundMode,
	WebcamContentPosition,
	WebcamLayoutPreset,
	WebcamSegmentationQuality,
} from "@/components/video-editor/types";

export const DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH =
	"models/mediapipe/selfie_segmenter_landscape.tflite";
export const DEFAULT_WEBCAM_SEGMENTATION_WASM_PATH = "mediapipe/wasm";
export const MAX_WEBCAM_SCALE = 6;

export function isWebcamCutoutEnabled(mode?: WebcamBackgroundMode | null): boolean {
	return (
		mode === "cutout" ||
		mode === "cutout-blur" ||
		mode === "cutout-image" ||
		mode === "cutout-video"
	);
}

export function isWebcamBackgroundBlurEnabled(mode?: WebcamBackgroundMode | null): boolean {
	return mode === "cutout-blur";
}

export function isWebcamBackgroundImageEnabled(mode?: WebcamBackgroundMode | null): boolean {
	return mode === "cutout-image";
}

export function isWebcamBackgroundVideoEnabled(mode?: WebcamBackgroundMode | null): boolean {
	return mode === "cutout-video";
}

export function resolveWebcamSegmentationScale(
	quality: WebcamSegmentationQuality = "balanced",
): number {
	switch (quality) {
		case "fast":
			return 0.75;
		case "high":
			return 1.25;
		default:
			return 1;
	}
}

export function resolveWebcamBackdropBlurStrength(maskBlurStrength = 0): number {
	return Math.max(12, Math.round(Math.max(0, maskBlurStrength) * 4));
}

export function resolveWebcamZoom(
	layoutPreset: WebcamLayoutPreset = "picture-in-picture",
	webcamScale = 1,
): number {
	if (layoutPreset !== "picture-in-picture") {
		return 1;
	}

	return Math.min(MAX_WEBCAM_SCALE, Math.max(1, webcamScale));
}

export function resolveWebcamSourceCrop(params: {
	sourceWidth: number;
	sourceHeight: number;
	targetWidth?: number;
	targetHeight?: number;
	layoutPreset?: WebcamLayoutPreset;
	webcamScale?: number;
	contentPosition?: WebcamContentPosition | null;
}) {
	const {
		sourceWidth,
		sourceHeight,
		targetWidth,
		targetHeight,
		contentPosition,
	} = params;
	const sourceAspect = sourceWidth / Math.max(1, sourceHeight);
	const targetAspect =
		targetWidth && targetHeight && targetWidth > 0 && targetHeight > 0
			? targetWidth / targetHeight
			: sourceAspect;

	let baseCropWidth = sourceWidth;
	let baseCropHeight = sourceHeight;

	if (sourceAspect > targetAspect) {
		baseCropWidth = sourceHeight * targetAspect;
	} else if (sourceAspect < targetAspect) {
		baseCropHeight = sourceWidth / targetAspect;
	}

	const cropWidth = Math.max(1, baseCropWidth);
	const cropHeight = Math.max(1, baseCropHeight);
	const anchorX = clamp01(contentPosition?.cx ?? 0.5);
	const anchorY = clamp01(contentPosition?.cy ?? 0.5);

	return {
		x: Math.max(0, (sourceWidth - cropWidth) * anchorX),
		y: Math.max(0, (sourceHeight - cropHeight) * anchorY),
		width: cropWidth,
		height: cropHeight,
	};
}

export function resolveMediaFileUrl(filePath?: string | null): string | null {
	if (typeof filePath !== "string") {
		return null;
	}

	const trimmed = filePath.trim();
	if (!trimmed) {
		return null;
	}

	if (
		trimmed.startsWith("data:") ||
		trimmed.startsWith("http://") ||
		trimmed.startsWith("https://") ||
		trimmed.startsWith("file://")
	) {
		return trimmed;
	}

	const normalized = trimmed.replace(/\\/g, "/");
	if (/^[a-zA-Z]:\//.test(normalized)) {
		return `file:///${encodeURI(normalized)}`;
	}

	if (normalized.startsWith("//")) {
		return `file:${encodeURI(normalized)}`;
	}

	return normalized;
}

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}
