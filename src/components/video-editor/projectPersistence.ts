import type { ExportFormat, ExportQuality, GifFrameRate, GifSizePreset } from "@/lib/exporter";
import { NO_BACKGROUND_WALLPAPER } from "@/lib/background";
import {
	normalizeAudioDuckingSettings,
	normalizeAudioTrackMixSettings,
} from "@/lib/audioMixing";
import { DEFAULT_MOUSE_SPOTLIGHT_ENABLED } from "@/lib/mouseSpotlight";
import type { ProjectMedia } from "@/lib/recordingSession";
import { normalizeProjectMedia } from "@/lib/recordingSession";
import { ASPECT_RATIOS, type AspectRatio } from "@/utils/aspectRatioUtils";
import {
	type AnnotationRegion,
	type AudioDuckingSettings,
	type AudioTrackMixSettings,
	type CropRegion,
	DEFAULT_AUDIO_DUCKING_SETTINGS,
	DEFAULT_AUDIO_TRACK_MIX_SETTINGS,
	DEFAULT_SAFE_ZONE_PRESET,
	DEFAULT_SCREEN_FRAMING_MODE,
	DEFAULT_SCREEN_POSITION,
	DEFAULT_ANNOTATION_POSITION,
	DEFAULT_ANNOTATION_SIZE,
	DEFAULT_ANNOTATION_ANIMATION,
	DEFAULT_ANNOTATION_STYLE,
	clampPlaybackSpeed,
	DEFAULT_CROP_REGION,
	DEFAULT_FIGURE_DATA,
	DEFAULT_PLAYBACK_SPEED,
	DEFAULT_WEBCAM_BACKGROUND_MODE,
	DEFAULT_WEBCAM_CUTOUT_BACKEND,
	DEFAULT_WEBCAM_CUTOUT_BLUR_STRENGTH,
	DEFAULT_WEBCAM_CUTOUT_FEATHER,
	DEFAULT_WEBCAM_CUTOUT_THRESHOLD,
	DEFAULT_WEBCAM_CONTENT_POSITION,
	DEFAULT_WEBCAM_LAYOUT_PRESET,
	DEFAULT_WEBCAM_MASK_SHAPE,
	DEFAULT_WEBCAM_NOISE_REDUCTION,
	DEFAULT_WEBCAM_POSITION,
	DEFAULT_WEBCAM_SCALE,
	DEFAULT_WEBCAM_SEGMENTATION_QUALITY,
	DEFAULT_WEBCAM_STACK_POSITION,
	DEFAULT_ZOOM_DEPTH,
	clampWebcamCutoutBlurStrength,
	clampWebcamCutoutFeather,
	clampWebcamCutoutThreshold,
	type SpeedRegion,
	type ScreenFramingMode,
	type ScreenPosition,
	type SafeZonePreset,
	type TrimRegion,
	type WebcamBackgroundMode,
	type WebcamContentPosition,
	type WebcamCutoutBackend,
	type WebcamLayoutPreset,
	type WebcamMaskShape,
	type WebcamPosition,
	type WebcamSegmentationQuality,
	type WebcamStackPosition,
	type ZoomRegion,
} from "./types";

const WALLPAPER_COUNT = 18;

export const WALLPAPER_PATHS = Array.from(
	{ length: WALLPAPER_COUNT },
	(_, i) => `/wallpapers/wallpaper${i + 1}.jpg`,
);

export const PROJECT_VERSION = 2;

export interface ProjectEditorState {
	wallpaper: string;
	shadowIntensity: number;
	showBlur: boolean;
	mouseSpotlightEnabled: boolean;
	motionBlurAmount: number;
	borderRadius: number;
	padding: number;
	screenFramingMode: ScreenFramingMode;
	screenPosition: ScreenPosition;
	safeZonePreset: SafeZonePreset;
	cropRegion: CropRegion;
	zoomRegions: ZoomRegion[];
	trimRegions: TrimRegion[];
	speedRegions: SpeedRegion[];
	annotationRegions: AnnotationRegion[];
	aspectRatio: AspectRatio;
	webcamLayoutPreset: WebcamLayoutPreset;
	webcamBackgroundMode: WebcamBackgroundMode;
	webcamCutoutBackend: WebcamCutoutBackend;
	webcamBackgroundImagePath: string | null;
	webcamBackgroundVideoPath: string | null;
	webcamAiCutoutVideoPath: string | null;
	webcamSegmentationModelPath: string | null;
	webcamMaskShape: WebcamMaskShape;
	webcamPosition: WebcamPosition | null;
	webcamContentPosition: WebcamContentPosition;
	webcamScale: number;
	webcamNoiseReduction: number;
	webcamCutoutThreshold: number;
	webcamCutoutFeather: number;
	webcamCutoutBlurStrength: number;
	webcamSegmentationQuality: WebcamSegmentationQuality;
	webcamStackPosition: WebcamStackPosition;
	micAudio: AudioTrackMixSettings;
	systemAudio: AudioTrackMixSettings;
	audioDucking: AudioDuckingSettings;
	exportQuality: ExportQuality;
	exportFormat: ExportFormat;
	gifFrameRate: GifFrameRate;
	gifLoop: boolean;
	gifSizePreset: GifSizePreset;
}

export interface EditorProjectData {
	version: number;
	media?: ProjectMedia;
	editor: ProjectEditorState;
	videoPath?: string;
}

function isFiniteNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function isFileUrl(value: string): boolean {
	return /^file:\/\//i.test(value);
}

function encodePathSegments(pathname: string, keepWindowsDrive = false): string {
	return pathname
		.split("/")
		.map((segment, index) => {
			if (!segment) return "";
			if (keepWindowsDrive && index === 1 && /^[a-zA-Z]:$/.test(segment)) {
				return segment;
			}
			return encodeURIComponent(segment);
		})
		.join("/");
}

export function toFileUrl(filePath: string): string {
	const normalized = filePath.replace(/\\/g, "/");

	// Windows drive path: C:/Users/...
	if (/^[a-zA-Z]:\//.test(normalized)) {
		return `file://${encodePathSegments(`/${normalized}`, true)}`;
	}

	// UNC path: //server/share/...
	if (normalized.startsWith("//")) {
		const [host, ...pathParts] = normalized.replace(/^\/+/, "").split("/");
		const encodedPath = pathParts.map((part) => encodeURIComponent(part)).join("/");
		return encodedPath ? `file://${host}/${encodedPath}` : `file://${host}/`;
	}

	const absolutePath = normalized.startsWith("/") ? normalized : `/${normalized}`;
	return `file://${encodePathSegments(absolutePath)}`;
}

export function fromFileUrl(fileUrl: string): string {
	const value = fileUrl.trim();
	if (!isFileUrl(value)) {
		return fileUrl;
	}

	try {
		const url = new URL(value);
		const pathname = decodeURIComponent(url.pathname);

		if (url.host && url.host !== "localhost") {
			return `//${url.host}${pathname}`;
		}

		if (/^\/[a-zA-Z]:/.test(pathname)) {
			return pathname.slice(1);
		}

		return pathname;
	} catch {
		const rawFallbackPath = value.replace(/^file:\/\//i, "");
		let fallbackPath = rawFallbackPath;
		try {
			fallbackPath = decodeURIComponent(rawFallbackPath);
		} catch {
			// Keep raw best-effort path if percent decoding fails.
		}
		return fallbackPath.replace(/^\/([a-zA-Z]:)/, "$1");
	}
}

export function deriveNextId(prefix: string, ids: string[]): number {
	const max = ids.reduce((acc, id) => {
		const match = id.match(new RegExp(`^${prefix}-(\\d+)$`));
		if (!match) return acc;
		const value = Number(match[1]);
		return Number.isFinite(value) ? Math.max(acc, value) : acc;
	}, 0);
	return max + 1;
}

export function validateProjectData(candidate: unknown): candidate is EditorProjectData {
	if (!candidate || typeof candidate !== "object") return false;
	const project = candidate as Partial<EditorProjectData>;
	if (typeof project.version !== "number") return false;
	if (!resolveProjectMedia(project)) return false;
	if (!project.editor || typeof project.editor !== "object") return false;
	return true;
}

export function resolveProjectMedia(
	candidate: Partial<EditorProjectData> | { media?: unknown; videoPath?: unknown },
): ProjectMedia | null {
	const media = normalizeProjectMedia(candidate.media);
	if (media) {
		return media;
	}

	if (typeof candidate.videoPath === "string" && candidate.videoPath.trim()) {
		return { screenVideoPath: candidate.videoPath };
	}

	return null;
}

export function normalizeProjectEditor(editor: Partial<ProjectEditorState>): ProjectEditorState {
	const validAspectRatios = new Set<AspectRatio>(ASPECT_RATIOS);

	const normalizedZoomRegions: ZoomRegion[] = Array.isArray(editor.zoomRegions)
		? editor.zoomRegions
				.filter((region): region is ZoomRegion => Boolean(region && typeof region.id === "string"))
				.map((region) => {
					const rawStart = isFiniteNumber(region.startMs) ? Math.round(region.startMs) : 0;
					const rawEnd = isFiniteNumber(region.endMs) ? Math.round(region.endMs) : rawStart + 1000;
					const startMs = Math.max(0, Math.min(rawStart, rawEnd));
					const endMs = Math.max(startMs + 1, rawEnd);

					return {
						id: region.id,
						startMs,
						endMs,
						depth: [1, 2, 3, 4, 5, 6].includes(region.depth) ? region.depth : DEFAULT_ZOOM_DEPTH,
						focus: {
							cx: clamp(isFiniteNumber(region.focus?.cx) ? region.focus.cx : 0.5, 0, 1),
							cy: clamp(isFiniteNumber(region.focus?.cy) ? region.focus.cy : 0.5, 0, 1),
						},
						focusMode: region.focusMode === "auto" ? "auto" : "manual",
					};
				})
		: [];

	const normalizedTrimRegions: TrimRegion[] = Array.isArray(editor.trimRegions)
		? editor.trimRegions
				.filter((region): region is TrimRegion => Boolean(region && typeof region.id === "string"))
				.map((region) => {
					const rawStart = isFiniteNumber(region.startMs) ? Math.round(region.startMs) : 0;
					const rawEnd = isFiniteNumber(region.endMs) ? Math.round(region.endMs) : rawStart + 1000;
					const startMs = Math.max(0, Math.min(rawStart, rawEnd));
					const endMs = Math.max(startMs + 1, rawEnd);
					return {
						id: region.id,
						startMs,
						endMs,
					};
				})
		: [];

	const normalizedSpeedRegions: SpeedRegion[] = Array.isArray(editor.speedRegions)
		? editor.speedRegions
				.filter((region): region is SpeedRegion => Boolean(region && typeof region.id === "string"))
				.map((region) => {
					const rawStart = isFiniteNumber(region.startMs) ? Math.round(region.startMs) : 0;
					const rawEnd = isFiniteNumber(region.endMs) ? Math.round(region.endMs) : rawStart + 1000;
					const startMs = Math.max(0, Math.min(rawStart, rawEnd));
					const endMs = Math.max(startMs + 1, rawEnd);

					const speed = isFiniteNumber(region.speed)
						? clampPlaybackSpeed(region.speed)
						: DEFAULT_PLAYBACK_SPEED;

					return {
						id: region.id,
						startMs,
						endMs,
						speed,
					};
				})
		: [];

	const normalizedAnnotationRegions: AnnotationRegion[] = Array.isArray(editor.annotationRegions)
		? editor.annotationRegions
				.filter((region): region is AnnotationRegion =>
					Boolean(region && typeof region.id === "string"),
				)
				.map((region, index) => {
					const rawStart = isFiniteNumber(region.startMs) ? Math.round(region.startMs) : 0;
					const rawEnd = isFiniteNumber(region.endMs) ? Math.round(region.endMs) : rawStart + 1000;
					const startMs = Math.max(0, Math.min(rawStart, rawEnd));
					const endMs = Math.max(startMs + 1, rawEnd);

					return {
						id: region.id,
						startMs,
						endMs,
						type: region.type === "image" || region.type === "figure" ? region.type : "text",
						content: typeof region.content === "string" ? region.content : "",
						textContent: typeof region.textContent === "string" ? region.textContent : undefined,
						imageContent: typeof region.imageContent === "string" ? region.imageContent : undefined,
						position: {
							x: clamp(
								isFiniteNumber(region.position?.x)
									? region.position.x
									: DEFAULT_ANNOTATION_POSITION.x,
								0,
								100,
							),
							y: clamp(
								isFiniteNumber(region.position?.y)
									? region.position.y
									: DEFAULT_ANNOTATION_POSITION.y,
								0,
								100,
							),
						},
						size: {
							width: clamp(
								isFiniteNumber(region.size?.width)
									? region.size.width
									: DEFAULT_ANNOTATION_SIZE.width,
								1,
								200,
							),
							height: clamp(
								isFiniteNumber(region.size?.height)
									? region.size.height
									: DEFAULT_ANNOTATION_SIZE.height,
								1,
								200,
							),
						},
						style: {
							...DEFAULT_ANNOTATION_STYLE,
							...(region.style && typeof region.style === "object" ? region.style : {}),
						},
						zIndex: isFiniteNumber(region.zIndex) ? region.zIndex : index + 1,
						figureData: region.figureData
							? {
									...DEFAULT_FIGURE_DATA,
									...region.figureData,
								}
							: undefined,
						...(region.animation && typeof region.animation === "object"
							? {
									animation: {
										enterPreset:
											region.animation.enterPreset === "typewriter"
												? "typewriter"
												: DEFAULT_ANNOTATION_ANIMATION.enterPreset,
										exitPreset:
											region.animation.exitPreset === "keyboard-delete"
												? "keyboard-delete"
												: DEFAULT_ANNOTATION_ANIMATION.exitPreset,
										enterDurationMs: clamp(
											isFiniteNumber(region.animation.enterDurationMs)
												? region.animation.enterDurationMs
												: DEFAULT_ANNOTATION_ANIMATION.enterDurationMs,
											0,
											5000,
										),
										exitDurationMs: clamp(
											isFiniteNumber(region.animation.exitDurationMs)
												? region.animation.exitDurationMs
												: DEFAULT_ANNOTATION_ANIMATION.exitDurationMs,
											0,
											5000,
										),
									},
								}
							: {}),
						...(region.ctaBlock &&
						typeof region.ctaBlock === "object" &&
						(region.ctaBlock.service === "boosty" ||
							region.ctaBlock.service === "telegram" ||
							region.ctaBlock.service === "youtube" ||
							region.ctaBlock.service === "tiktok" ||
							region.ctaBlock.service === "instagram")
							? {
									ctaBlock: {
										service: region.ctaBlock.service,
										eyebrow:
											typeof region.ctaBlock.eyebrow === "string"
												? region.ctaBlock.eyebrow
												: "",
										variant: "social-pill",
									},
								}
							: {}),
					};
				})
		: [];

	const rawCropX = isFiniteNumber(editor.cropRegion?.x)
		? editor.cropRegion.x
		: DEFAULT_CROP_REGION.x;
	const rawCropY = isFiniteNumber(editor.cropRegion?.y)
		? editor.cropRegion.y
		: DEFAULT_CROP_REGION.y;
	const rawCropWidth = isFiniteNumber(editor.cropRegion?.width)
		? editor.cropRegion.width
		: DEFAULT_CROP_REGION.width;
	const rawCropHeight = isFiniteNumber(editor.cropRegion?.height)
		? editor.cropRegion.height
		: DEFAULT_CROP_REGION.height;

	const cropX = clamp(rawCropX, 0, 1);
	const cropY = clamp(rawCropY, 0, 1);
	const cropWidth = clamp(rawCropWidth, 0.01, 1 - cropX);
	const cropHeight = clamp(rawCropHeight, 0.01, 1 - cropY);

	return {
		wallpaper: NO_BACKGROUND_WALLPAPER,
		shadowIntensity: typeof editor.shadowIntensity === "number" ? editor.shadowIntensity : 0,
		showBlur: typeof editor.showBlur === "boolean" ? editor.showBlur : false,
		mouseSpotlightEnabled:
			typeof editor.mouseSpotlightEnabled === "boolean"
				? editor.mouseSpotlightEnabled
				: DEFAULT_MOUSE_SPOTLIGHT_ENABLED,
		motionBlurAmount: isFiniteNumber(editor.motionBlurAmount)
			? clamp(editor.motionBlurAmount, 0, 1)
			: typeof (editor as { motionBlurEnabled?: unknown }).motionBlurEnabled === "boolean"
				? (editor as { motionBlurEnabled?: boolean }).motionBlurEnabled
					? 0.35
					: 0
				: 0,
		borderRadius: typeof editor.borderRadius === "number" ? editor.borderRadius : 0,
		padding: isFiniteNumber(editor.padding) ? clamp(editor.padding, 0, 100) : 0,
		screenFramingMode:
			editor.screenFramingMode === "cursor-follow"
				? "cursor-follow"
				: DEFAULT_SCREEN_FRAMING_MODE,
		screenPosition:
			editor.screenPosition &&
			typeof editor.screenPosition === "object" &&
			isFiniteNumber((editor.screenPosition as ScreenPosition).cx) &&
			isFiniteNumber((editor.screenPosition as ScreenPosition).cy)
				? {
						cx: clamp((editor.screenPosition as ScreenPosition).cx, 0, 1),
						cy: clamp((editor.screenPosition as ScreenPosition).cy, 0, 1),
					}
				: DEFAULT_SCREEN_POSITION,
		safeZonePreset:
			editor.safeZonePreset === "tiktok" ||
			editor.safeZonePreset === "reels" ||
			editor.safeZonePreset === "shorts"
				? editor.safeZonePreset
				: DEFAULT_SAFE_ZONE_PRESET,
		cropRegion: {
			x: cropX,
			y: cropY,
			width: cropWidth,
			height: cropHeight,
		},
		zoomRegions: normalizedZoomRegions,
		trimRegions: normalizedTrimRegions,
		speedRegions: normalizedSpeedRegions,
		annotationRegions: normalizedAnnotationRegions,
		aspectRatio:
			editor.aspectRatio && validAspectRatios.has(editor.aspectRatio)
				? editor.aspectRatio
				: "native",
		webcamLayoutPreset:
			editor.webcamLayoutPreset === "vertical-stack" ||
			editor.webcamLayoutPreset === "picture-in-picture"
				? editor.webcamLayoutPreset
				: DEFAULT_WEBCAM_LAYOUT_PRESET,
		webcamBackgroundMode:
			editor.webcamBackgroundMode === "cutout" ||
			editor.webcamBackgroundMode === "cutout-blur" ||
			editor.webcamBackgroundMode === "cutout-image" ||
			editor.webcamBackgroundMode === "cutout-video"
				? editor.webcamBackgroundMode
				: DEFAULT_WEBCAM_BACKGROUND_MODE,
		webcamCutoutBackend:
			editor.webcamCutoutBackend === "backgroundremover"
				? "backgroundremover"
				: DEFAULT_WEBCAM_CUTOUT_BACKEND,
		webcamBackgroundImagePath:
			typeof (editor as { webcamBackgroundImagePath?: unknown }).webcamBackgroundImagePath ===
				"string" &&
			(editor as { webcamBackgroundImagePath: string }).webcamBackgroundImagePath.trim()
				? (editor as { webcamBackgroundImagePath: string }).webcamBackgroundImagePath.trim()
				: null,
		webcamBackgroundVideoPath:
			typeof (editor as { webcamBackgroundVideoPath?: unknown }).webcamBackgroundVideoPath ===
				"string" &&
			(editor as { webcamBackgroundVideoPath: string }).webcamBackgroundVideoPath.trim()
				? (editor as { webcamBackgroundVideoPath: string }).webcamBackgroundVideoPath.trim()
				: null,
		webcamAiCutoutVideoPath:
			typeof (editor as { webcamAiCutoutVideoPath?: unknown }).webcamAiCutoutVideoPath ===
				"string" &&
			(editor as { webcamAiCutoutVideoPath: string }).webcamAiCutoutVideoPath.trim()
				? (editor as { webcamAiCutoutVideoPath: string }).webcamAiCutoutVideoPath.trim()
				: null,
		webcamSegmentationModelPath:
			typeof (editor as { webcamSegmentationModelPath?: unknown }).webcamSegmentationModelPath ===
				"string" &&
			(editor as { webcamSegmentationModelPath: string }).webcamSegmentationModelPath.trim()
				? (editor as { webcamSegmentationModelPath: string }).webcamSegmentationModelPath.trim()
				: null,
		webcamMaskShape:
			editor.webcamMaskShape === "rectangle" ||
			editor.webcamMaskShape === "circle" ||
			editor.webcamMaskShape === "square" ||
			editor.webcamMaskShape === "rounded"
				? editor.webcamMaskShape
				: DEFAULT_WEBCAM_MASK_SHAPE,
		webcamPosition:
			editor.webcamPosition &&
			typeof editor.webcamPosition === "object" &&
			isFiniteNumber((editor.webcamPosition as WebcamPosition).cx) &&
			isFiniteNumber((editor.webcamPosition as WebcamPosition).cy)
				? {
						cx: clamp((editor.webcamPosition as WebcamPosition).cx, 0, 1),
						cy: clamp((editor.webcamPosition as WebcamPosition).cy, 0, 1),
					}
				: DEFAULT_WEBCAM_POSITION,
		webcamContentPosition:
			editor.webcamContentPosition &&
			typeof editor.webcamContentPosition === "object" &&
			isFiniteNumber((editor.webcamContentPosition as WebcamContentPosition).cx) &&
			isFiniteNumber((editor.webcamContentPosition as WebcamContentPosition).cy)
				? {
						cx: clamp((editor.webcamContentPosition as WebcamContentPosition).cx, 0, 1),
						cy: clamp((editor.webcamContentPosition as WebcamContentPosition).cy, 0, 1),
					}
				: DEFAULT_WEBCAM_CONTENT_POSITION,
		webcamScale: clamp(
			isFiniteNumber((editor as { webcamScale?: unknown }).webcamScale)
				? (editor as { webcamScale: number }).webcamScale
				: DEFAULT_WEBCAM_SCALE,
			1,
			6,
		),
		webcamNoiseReduction: clamp(
			isFiniteNumber((editor as { webcamNoiseReduction?: unknown }).webcamNoiseReduction)
				? (editor as { webcamNoiseReduction: number }).webcamNoiseReduction
				: DEFAULT_WEBCAM_NOISE_REDUCTION,
			0,
			100,
		),
		webcamCutoutThreshold: clampWebcamCutoutThreshold(
			isFiniteNumber((editor as { webcamCutoutThreshold?: unknown }).webcamCutoutThreshold)
				? (editor as { webcamCutoutThreshold: number }).webcamCutoutThreshold
				: DEFAULT_WEBCAM_CUTOUT_THRESHOLD,
		),
		webcamCutoutFeather: clampWebcamCutoutFeather(
			isFiniteNumber((editor as { webcamCutoutFeather?: unknown }).webcamCutoutFeather)
				? (editor as { webcamCutoutFeather: number }).webcamCutoutFeather
				: DEFAULT_WEBCAM_CUTOUT_FEATHER,
		),
		webcamCutoutBlurStrength: clampWebcamCutoutBlurStrength(
			isFiniteNumber(
				(editor as { webcamCutoutBlurStrength?: unknown }).webcamCutoutBlurStrength,
			)
				? (editor as { webcamCutoutBlurStrength: number }).webcamCutoutBlurStrength
				: DEFAULT_WEBCAM_CUTOUT_BLUR_STRENGTH,
		),
		webcamSegmentationQuality:
			editor.webcamSegmentationQuality === "fast" ||
			editor.webcamSegmentationQuality === "high"
				? editor.webcamSegmentationQuality
				: DEFAULT_WEBCAM_SEGMENTATION_QUALITY,
		webcamStackPosition:
			editor.webcamStackPosition === "top" || editor.webcamStackPosition === "bottom"
				? editor.webcamStackPosition
				: DEFAULT_WEBCAM_STACK_POSITION,
		micAudio: normalizeAudioTrackMixSettings(
			(editor as { micAudio?: Partial<AudioTrackMixSettings> }).micAudio ??
				DEFAULT_AUDIO_TRACK_MIX_SETTINGS,
		),
		systemAudio: normalizeAudioTrackMixSettings(
			(editor as { systemAudio?: Partial<AudioTrackMixSettings> }).systemAudio ??
				DEFAULT_AUDIO_TRACK_MIX_SETTINGS,
		),
		audioDucking: normalizeAudioDuckingSettings(
			(editor as { audioDucking?: Partial<AudioDuckingSettings> }).audioDucking ??
				DEFAULT_AUDIO_DUCKING_SETTINGS,
		),
		exportQuality:
			editor.exportQuality === "medium" || editor.exportQuality === "source"
				? editor.exportQuality
				: "good",
		exportFormat: editor.exportFormat === "gif" ? "gif" : "mp4",
		gifFrameRate:
			editor.gifFrameRate === 15 ||
			editor.gifFrameRate === 20 ||
			editor.gifFrameRate === 25 ||
			editor.gifFrameRate === 30
				? editor.gifFrameRate
				: 15,
		gifLoop: typeof editor.gifLoop === "boolean" ? editor.gifLoop : true,
		gifSizePreset:
			editor.gifSizePreset === "medium" ||
			editor.gifSizePreset === "large" ||
			editor.gifSizePreset === "original"
				? editor.gifSizePreset
				: "medium",
	};
}

export function createProjectData(
	media: ProjectMedia,
	editor: ProjectEditorState,
): EditorProjectData {
	return {
		version: PROJECT_VERSION,
		media,
		editor,
	};
}

export function createProjectSnapshot(
	media: ProjectMedia,
	editor: Partial<ProjectEditorState>,
): string {
	return JSON.stringify(createProjectData(media, normalizeProjectEditor(editor)));
}

export function hasProjectUnsavedChanges(
	currentSnapshot: string | null,
	baselineSnapshot: string | null,
): boolean {
	return Boolean(
		currentSnapshot !== null && baselineSnapshot !== null && currentSnapshot !== baselineSnapshot,
	);
}
