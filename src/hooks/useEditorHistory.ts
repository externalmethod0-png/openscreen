import { useCallback, useRef, useState } from "react";
import type {
	AnnotationRegion,
	AudioDuckingSettings,
	AudioTrackMixSettings,
	CropRegion,
	SafeZonePreset,
	SpeedRegion,
	ScreenFramingMode,
	ScreenPosition,
	TrimRegion,
	WebcamBackgroundMode,
	WebcamContentPosition,
	WebcamLayoutPreset,
	WebcamMaskShape,
	WebcamPosition,
	WebcamSegmentationQuality,
	WebcamStackPosition,
	ZoomRegion,
} from "@/components/video-editor/types";
import {
	DEFAULT_CROP_REGION,
	DEFAULT_AUDIO_DUCKING_SETTINGS,
	DEFAULT_AUDIO_TRACK_MIX_SETTINGS,
	DEFAULT_SCREEN_FRAMING_MODE,
	DEFAULT_SAFE_ZONE_PRESET,
	DEFAULT_SCREEN_POSITION,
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
} from "@/components/video-editor/types";
import { DEFAULT_MOUSE_SPOTLIGHT_ENABLED } from "@/lib/mouseSpotlight";
import { NO_BACKGROUND_WALLPAPER } from "@/lib/background";
import type { AspectRatio } from "@/utils/aspectRatioUtils";

// Undoable state — selection IDs are intentionally excluded (undoing a
// selection change would feel surprising to the user).
export interface EditorState {
	zoomRegions: ZoomRegion[];
	trimRegions: TrimRegion[];
	speedRegions: SpeedRegion[];
	annotationRegions: AnnotationRegion[];
	cropRegion: CropRegion;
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
	aspectRatio: AspectRatio;
	webcamLayoutPreset: WebcamLayoutPreset;
	webcamBackgroundMode: WebcamBackgroundMode;
	webcamCutoutBackend: import("@/components/video-editor/types").WebcamCutoutBackend;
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
}

export const INITIAL_EDITOR_STATE: EditorState = {
	zoomRegions: [],
	trimRegions: [],
	speedRegions: [],
	annotationRegions: [],
	cropRegion: DEFAULT_CROP_REGION,
	wallpaper: NO_BACKGROUND_WALLPAPER,
	shadowIntensity: 0,
	showBlur: false,
	mouseSpotlightEnabled: DEFAULT_MOUSE_SPOTLIGHT_ENABLED,
	motionBlurAmount: 0,
	borderRadius: 0,
	padding: 0,
	screenFramingMode: DEFAULT_SCREEN_FRAMING_MODE,
	screenPosition: DEFAULT_SCREEN_POSITION,
	safeZonePreset: DEFAULT_SAFE_ZONE_PRESET,
	aspectRatio: "native",
	webcamLayoutPreset: DEFAULT_WEBCAM_LAYOUT_PRESET,
	webcamBackgroundMode: DEFAULT_WEBCAM_BACKGROUND_MODE,
	webcamCutoutBackend: DEFAULT_WEBCAM_CUTOUT_BACKEND,
	webcamBackgroundImagePath: null,
	webcamBackgroundVideoPath: null,
	webcamAiCutoutVideoPath: null,
	webcamSegmentationModelPath: null,
	webcamMaskShape: DEFAULT_WEBCAM_MASK_SHAPE,
	webcamPosition: DEFAULT_WEBCAM_POSITION,
	webcamContentPosition: DEFAULT_WEBCAM_CONTENT_POSITION,
	webcamScale: DEFAULT_WEBCAM_SCALE,
	webcamNoiseReduction: DEFAULT_WEBCAM_NOISE_REDUCTION,
	webcamCutoutThreshold: DEFAULT_WEBCAM_CUTOUT_THRESHOLD,
	webcamCutoutFeather: DEFAULT_WEBCAM_CUTOUT_FEATHER,
	webcamCutoutBlurStrength: DEFAULT_WEBCAM_CUTOUT_BLUR_STRENGTH,
	webcamSegmentationQuality: DEFAULT_WEBCAM_SEGMENTATION_QUALITY,
	webcamStackPosition: DEFAULT_WEBCAM_STACK_POSITION,
	micAudio: {
		...DEFAULT_AUDIO_TRACK_MIX_SETTINGS,
		automationPoints: [],
		pluginChain: {
			...DEFAULT_AUDIO_TRACK_MIX_SETTINGS.pluginChain,
			plugins: [],
		},
	},
	systemAudio: {
		...DEFAULT_AUDIO_TRACK_MIX_SETTINGS,
		automationPoints: [],
		pluginChain: {
			...DEFAULT_AUDIO_TRACK_MIX_SETTINGS.pluginChain,
			plugins: [],
		},
	},
	audioDucking: { ...DEFAULT_AUDIO_DUCKING_SETTINGS },
};

type StateUpdate = Partial<EditorState> | ((prev: EditorState) => Partial<EditorState>);

interface History {
	past: EditorState[];
	present: EditorState;
	future: EditorState[];
}

const MAX_HISTORY = 80;

function resolve(present: EditorState, update: StateUpdate): EditorState {
	const partial = typeof update === "function" ? update(present) : update;
	return { ...present, ...partial };
}

function withCheckpoint(history: History, newPresent: EditorState): History {
	return {
		past: [...history.past.slice(-(MAX_HISTORY - 1)), history.present],
		present: newPresent,
		future: [],
	};
}

export function useEditorHistory(initial: EditorState = INITIAL_EDITOR_STATE) {
	const [history, setHistory] = useState<History>({ past: [], present: initial, future: [] });

	// Tracks whether a live-update series (e.g. slider drag) is in progress.
	// The first updateState call saves the pre-interaction state as a checkpoint.
	const dirtyRef = useRef(false);

	const pushState = useCallback((update: StateUpdate) => {
		setHistory((prev) => withCheckpoint(prev, resolve(prev.present, update)));
		dirtyRef.current = false;
	}, []);

	const updateState = useCallback((update: StateUpdate) => {
		const isFirst = !dirtyRef.current;
		dirtyRef.current = true;
		setHistory((prev) => {
			const next = resolve(prev.present, update);
			return isFirst ? withCheckpoint(prev, next) : { ...prev, present: next };
		});
	}, []);

	const commitState = useCallback(() => {
		dirtyRef.current = false;
	}, []);

	const resetState = useCallback((nextState: EditorState) => {
		dirtyRef.current = false;
		setHistory({ past: [], present: nextState, future: [] });
	}, []);

	const undo = useCallback(() => {
		setHistory((prev) => {
			if (!prev.past.length) return prev;
			const previous = prev.past[prev.past.length - 1];
			return {
				past: prev.past.slice(0, -1),
				present: previous,
				future: [prev.present, ...prev.future],
			};
		});
		dirtyRef.current = false;
	}, []);

	const redo = useCallback(() => {
		setHistory((prev) => {
			if (!prev.future.length) return prev;
			const [next, ...remainingFuture] = prev.future;
			return { past: [...prev.past, prev.present], present: next, future: remainingFuture };
		});
		dirtyRef.current = false;
	}, []);

	return {
		state: history.present,
		pushState,
		updateState,
		commitState,
		resetState,
		undo,
		redo,
		canUndo: history.past.length > 0,
		canRedo: history.future.length > 0,
	};
}
