import type { WebcamLayoutPreset } from "@/lib/compositeLayout";

export type ZoomDepth = 1 | 2 | 3 | 4 | 5 | 6;
export type ZoomFocusMode = "manual" | "auto";
export type { WebcamLayoutPreset };

export const DEFAULT_WEBCAM_LAYOUT_PRESET: WebcamLayoutPreset = "picture-in-picture";

export type WebcamMaskShape = "rectangle" | "circle" | "square" | "rounded";
export type WebcamStackPosition = "top" | "bottom";
export type WebcamBackgroundMode =
	| "original"
	| "cutout"
	| "cutout-blur"
	| "cutout-image"
	| "cutout-video";
export type WebcamCutoutBackend = "mediapipe" | "backgroundremover";
export type WebcamSegmentationQuality = "fast" | "balanced" | "high";

export const DEFAULT_WEBCAM_MASK_SHAPE: WebcamMaskShape = "rectangle";
export const DEFAULT_WEBCAM_STACK_POSITION: WebcamStackPosition = "bottom";
export const DEFAULT_WEBCAM_BACKGROUND_MODE: WebcamBackgroundMode = "original";
export const DEFAULT_WEBCAM_CUTOUT_BACKEND: WebcamCutoutBackend = "mediapipe";
export const DEFAULT_WEBCAM_SEGMENTATION_QUALITY: WebcamSegmentationQuality = "balanced";
export const DEFAULT_WEBCAM_CUTOUT_THRESHOLD = 0.55;
export const DEFAULT_WEBCAM_CUTOUT_FEATHER = 0.18;
export const DEFAULT_WEBCAM_CUTOUT_BLUR_STRENGTH = 0;

export interface WebcamPosition {
	cx: number; // normalized horizontal center (0-1)
	cy: number; // normalized vertical center (0-1)
}

export interface WebcamContentPosition {
	cx: number; // normalized crop anchor inside webcam source (0-1)
	cy: number; // normalized crop anchor inside webcam source (0-1)
}

export const DEFAULT_WEBCAM_POSITION: WebcamPosition | null = null;
export const DEFAULT_WEBCAM_CONTENT_POSITION: WebcamContentPosition = {
	cx: 0.5,
	cy: 0.5,
};
export const DEFAULT_WEBCAM_SCALE = 1;
export const DEFAULT_WEBCAM_NOISE_REDUCTION = 0;

export function clampWebcamCutoutThreshold(value: number): number {
	if (!Number.isFinite(value)) {
		return DEFAULT_WEBCAM_CUTOUT_THRESHOLD;
	}

	return Math.min(0.95, Math.max(0.05, value));
}

export function clampWebcamCutoutFeather(value: number): number {
	if (!Number.isFinite(value)) {
		return DEFAULT_WEBCAM_CUTOUT_FEATHER;
	}

	return Math.min(0.6, Math.max(0, value));
}

export function clampWebcamCutoutBlurStrength(value: number): number {
	if (!Number.isFinite(value)) {
		return DEFAULT_WEBCAM_CUTOUT_BLUR_STRENGTH;
	}

	return Math.min(16, Math.max(0, value));
}

export interface ScreenPosition {
	cx: number; // normalized horizontal framing anchor (0-1)
	cy: number; // normalized vertical framing anchor (0-1)
}

export type ScreenFramingMode = "manual" | "cursor-follow";
export type SafeZonePreset = "off" | "tiktok" | "reels" | "shorts";

export const DEFAULT_SCREEN_POSITION: ScreenPosition = {
	cx: 0.5,
	cy: 0.5,
};

export const DEFAULT_SCREEN_FRAMING_MODE: ScreenFramingMode = "manual";
export const DEFAULT_SAFE_ZONE_PRESET: SafeZonePreset = "off";

export interface ZoomFocus {
	cx: number; // normalized horizontal center (0-1)
	cy: number; // normalized vertical center (0-1)
}

export interface ZoomRegion {
	id: string;
	startMs: number;
	endMs: number;
	depth: ZoomDepth;
	focus: ZoomFocus;
	focusMode?: ZoomFocusMode;
}

export interface CursorTelemetryPoint {
	timeMs: number;
	cx: number;
	cy: number;
}

export interface TrimRegion {
	id: string;
	startMs: number;
	endMs: number;
}

export type AnnotationType = "text" | "image" | "figure";
export type AnnotationEnterAnimationPreset = "none" | "typewriter";
export type AnnotationExitAnimationPreset = "none" | "keyboard-delete";
export type CtaService = "boosty" | "telegram" | "youtube" | "tiktok" | "instagram";

export interface AnnotationAnimation {
	enterPreset: AnnotationEnterAnimationPreset;
	exitPreset: AnnotationExitAnimationPreset;
	enterDurationMs: number;
	exitDurationMs: number;
}

export interface CtaBlockConfig {
	service: CtaService;
	eyebrow: string;
	variant: "social-pill";
}

export type ArrowDirection =
	| "up"
	| "down"
	| "left"
	| "right"
	| "up-right"
	| "up-left"
	| "down-right"
	| "down-left";

export interface FigureData {
	arrowDirection: ArrowDirection;
	color: string;
	strokeWidth: number;
}

export interface AnnotationPosition {
	x: number;
	y: number;
}

export interface AnnotationSize {
	width: number;
	height: number;
}

export interface AnnotationTextStyle {
	color: string;
	backgroundColor: string;
	fontSize: number; // pixels
	fontFamily: string;
	fontWeight: "normal" | "bold";
	fontStyle: "normal" | "italic";
	textDecoration: "none" | "underline";
	textAlign: "left" | "center" | "right";
}

export interface AnnotationRegion {
	id: string;
	startMs: number;
	endMs: number;
	type: AnnotationType;
	content: string; // Legacy - still used for current type
	textContent?: string; // Separate storage for text
	imageContent?: string; // Separate storage for image data URL
	position: AnnotationPosition;
	size: AnnotationSize;
	style: AnnotationTextStyle;
	zIndex: number;
	figureData?: FigureData;
	animation?: AnnotationAnimation;
	ctaBlock?: CtaBlockConfig;
}

export const DEFAULT_ANNOTATION_POSITION: AnnotationPosition = {
	x: 50,
	y: 50,
};

export const DEFAULT_ANNOTATION_SIZE: AnnotationSize = {
	width: 30,
	height: 20,
};

export const DEFAULT_ANNOTATION_STYLE: AnnotationTextStyle = {
	color: "#ffffff",
	backgroundColor: "transparent",
	fontSize: 32,
	fontFamily: "Inter",
	fontWeight: "bold",
	fontStyle: "normal",
	textDecoration: "none",
	textAlign: "center",
};

export const DEFAULT_ANNOTATION_ANIMATION: AnnotationAnimation = {
	enterPreset: "none",
	exitPreset: "none",
	enterDurationMs: 0,
	exitDurationMs: 0,
};

export const DEFAULT_FIGURE_DATA: FigureData = {
	arrowDirection: "right",
	color: "#34B27B",
	strokeWidth: 4,
};

export interface CropRegion {
	x: number;
	y: number;
	width: number;
	height: number;
}

export const DEFAULT_CROP_REGION: CropRegion = {
	x: 0,
	y: 0,
	width: 1,
	height: 1,
};

export type PlaybackSpeed = number;

export const MIN_PLAYBACK_SPEED = 0.25;
export const MAX_PLAYBACK_SPEED = 100;

export interface SpeedRegion {
	id: string;
	startMs: number;
	endMs: number;
	speed: PlaybackSpeed;
}

export type AudioTrackId = "mic" | "system";

export interface AudioAutomationPoint {
	id: string;
	timeMs: number;
	gain: number;
}

export type AudioPluginFormat = "vst3";
export type AudioPluginDiscoverySource = "system" | "custom";
export type AudioPluginParameterValue = number | boolean | string;

export interface AudioPluginParameterState {
	id: string;
	label: string;
	type: "number" | "boolean" | "string";
	value: AudioPluginParameterValue;
	defaultValue: AudioPluginParameterValue | null;
	minValue: number | null;
	maxValue: number | null;
	stepSize: number | null;
	units: string | null;
	validValues: AudioPluginParameterValue[] | null;
}

export interface Vst3PluginDescriptor {
	id: string;
	name: string;
	filePath: string;
	vendor: string | null;
	discoveredFrom: AudioPluginDiscoverySource;
	version?: string | null;
	isEffect?: boolean;
	isInstrument?: boolean;
	supportsEditor?: boolean;
	validationError?: string | null;
}

export interface AudioPluginInstance {
	id: string;
	format: AudioPluginFormat;
	name: string;
	filePath: string;
	vendor: string | null;
	version?: string | null;
	enabled: boolean;
	bypassed: boolean;
	supportsEditor?: boolean;
	parameters: AudioPluginParameterState[];
}

export interface AudioPluginChainSettings {
	enabled: boolean;
	plugins: AudioPluginInstance[];
}

export const DEFAULT_AUDIO_PLUGIN_CHAIN_SETTINGS: AudioPluginChainSettings = {
	enabled: true,
	plugins: [],
};

export interface AudioTrackMixSettings {
	enabled: boolean;
	baseGain: number;
	automationPoints: AudioAutomationPoint[];
	pluginChain: AudioPluginChainSettings;
}

export interface AudioDuckingSettings {
	enabled: boolean;
	amount: number;
	threshold: number;
	attackMs: number;
	releaseMs: number;
}

export const DEFAULT_AUDIO_TRACK_MIX_SETTINGS: AudioTrackMixSettings = {
	enabled: true,
	baseGain: 1,
	automationPoints: [],
	pluginChain: DEFAULT_AUDIO_PLUGIN_CHAIN_SETTINGS,
};

export const DEFAULT_AUDIO_DUCKING_SETTINGS: AudioDuckingSettings = {
	enabled: false,
	amount: 0.6,
	threshold: 0.035,
	attackMs: 90,
	releaseMs: 260,
};

export const SPEED_OPTIONS: Array<{ speed: PlaybackSpeed; label: string }> = [
	{ speed: 0.25, label: "0.25×" },
	{ speed: 0.5, label: "0.5×" },
	{ speed: 0.75, label: "0.75×" },
	{ speed: 1.25, label: "1.25×" },
	{ speed: 1.5, label: "1.5×" },
	{ speed: 1.75, label: "1.75×" },
	{ speed: 2, label: "2×" },
];

export const DEFAULT_PLAYBACK_SPEED: PlaybackSpeed = 1.5;

export function clampPlaybackSpeed(value: number): PlaybackSpeed {
	if (!Number.isFinite(value)) {
		return DEFAULT_PLAYBACK_SPEED;
	}

	return Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, value));
}

export function formatPlaybackSpeedLabel(speed: number): string {
	const normalizedSpeed = clampPlaybackSpeed(speed);
	const precision =
		normalizedSpeed >= 10 ? 0 : normalizedSpeed >= 1 ? 2 : normalizedSpeed >= 0.5 ? 2 : 3;
	const formatted = normalizedSpeed.toFixed(precision).replace(/\.?0+$/, "");
	return `${formatted}x`;
}

export const ZOOM_DEPTH_SCALES: Record<ZoomDepth, number> = {
	1: 1.25,
	2: 1.5,
	3: 1.8,
	4: 2.2,
	5: 3.5,
	6: 5.0,
};

export const DEFAULT_ZOOM_DEPTH: ZoomDepth = 3;

export function clampFocusToDepth(focus: ZoomFocus, _depth: ZoomDepth): ZoomFocus {
	return {
		cx: clamp(focus.cx, 0, 1),
		cy: clamp(focus.cy, 0, 1),
	};
}

function clamp(value: number, min: number, max: number) {
	if (Number.isNaN(value)) return (min + max) / 2;
	return Math.min(max, Math.max(min, value));
}
