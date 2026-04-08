import {
	Application,
	BlurFilter,
	Container,
	Graphics,
	Sprite,
	Texture,
	VideoSource,
} from "pixi.js";
import { MotionBlurFilter } from "pixi-filters/motion-blur";
import type React from "react";
import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from "react";
import { getAssetPath } from "@/lib/assetPath";
import {
	calculateRmsLevel,
	resolveAutomationGain,
	resolveDuckTargetGain,
	smoothTowardsTarget,
} from "@/lib/audioMixing";
import { isBackgroundDisabled, NO_BACKGROUND_WALLPAPER } from "@/lib/background";
import {
	getWebcamLayoutCssBoxShadow,
	type Size,
	type StyledRenderRect,
	type WebcamLayoutPreset,
} from "@/lib/compositeLayout";
import {
	getMouseSpotlightBackground,
	getMouseSpotlightRadius,
	resolveMouseSpotlightPoint,
} from "@/lib/mouseSpotlight";
import {
	normalizeScreenPosition,
	resolveScreenFramingTargetPosition,
	smoothScreenFramingPosition,
} from "@/lib/screenFraming";
import { resolveSafeZoneDefinition } from "@/lib/safeZones";
import {
	isWebcamBackgroundBlurEnabled,
	isWebcamBackgroundImageEnabled,
	isWebcamBackgroundVideoEnabled,
	isWebcamCutoutEnabled,
	resolveMediaFileUrl,
	resolveWebcamBackdropBlurStrength,
	resolveWebcamSourceCrop,
} from "@/lib/webcamBackground";
import {
	drawBlurredCanvasSourceRect,
	drawCanvasImageCover,
	drawCanvasSourceRect,
} from "@/lib/webcamCanvas";
import { WebcamCutoutRenderer } from "@/lib/webcamCutoutRenderer";
import {
	isWebcamNoiseReductionEnabled,
	resolveWebcamNoiseReductionStrength,
	WebcamDenoiseRenderer,
} from "@/lib/webcamDenoise";
import { getCssClipPath } from "@/lib/webcamMaskShapes";
import {
	type AspectRatio,
	formatAspectRatioForCSS,
	getNativeAspectRatioValue,
	isPortraitAspectRatio,
} from "@/utils/aspectRatioUtils";
import { AnnotationOverlay } from "./AnnotationOverlay";
import {
	type AnnotationRegion,
	type AudioDuckingSettings,
	type AudioTrackMixSettings,
	type SpeedRegion,
	type ScreenFramingMode,
	type ScreenPosition,
	type TrimRegion,
	ZOOM_DEPTH_SCALES,
	type ZoomDepth,
	type ZoomFocus,
	type ZoomRegion,
} from "./types";
import {
	AUTO_FOLLOW_RAMP_DISTANCE,
	AUTO_FOLLOW_SMOOTHING_FACTOR,
	AUTO_FOLLOW_SMOOTHING_FACTOR_MAX,
	DEFAULT_FOCUS,
	ZOOM_SCALE_DEADZONE,
	ZOOM_TRANSLATION_DEADZONE_PX,
} from "./videoPlayback/constants";
import { adaptiveSmoothFactor, smoothCursorFocus } from "./videoPlayback/cursorFollowUtils";
import { clampFocusToStage as clampFocusToStageUtil } from "./videoPlayback/focusUtils";
import { layoutVideoContent as layoutVideoContentUtil } from "./videoPlayback/layoutUtils";
import { clamp01 } from "./videoPlayback/mathUtils";
import { updateOverlayIndicator } from "./videoPlayback/overlayUtils";
import { createVideoEventHandlers } from "./videoPlayback/videoEventHandlers";
import { findDominantRegion } from "./videoPlayback/zoomRegionUtils";
import {
	applyZoomTransform,
	computeFocusFromTransform,
	computeZoomTransform,
	createMotionBlurState,
	type MotionBlurState,
} from "./videoPlayback/zoomTransform";

interface VideoPlaybackProps {
	videoPath: string;
	webcamVideoPath?: string;
	webcamCutoutBackend?: import("./types").WebcamCutoutBackend;
	webcamAiCutoutVideoPath?: string;
	micAudioPath?: string;
	systemAudioPath?: string;
	webcamLayoutPreset: WebcamLayoutPreset;
	webcamBackgroundMode?: import("./types").WebcamBackgroundMode;
	webcamBackgroundImagePath?: string | null;
	webcamBackgroundVideoPath?: string | null;
	webcamSegmentationModelPath?: string | null;
	webcamMaskShape?: import("./types").WebcamMaskShape;
	webcamPosition?: { cx: number; cy: number } | null;
	webcamContentPosition?: import("./types").WebcamContentPosition;
	webcamScale?: number;
	webcamNoiseReduction?: number;
	webcamCutoutThreshold?: number;
	webcamCutoutFeather?: number;
	webcamCutoutBlurStrength?: number;
	webcamSegmentationQuality?: import("./types").WebcamSegmentationQuality;
	webcamStackPosition?: import("./types").WebcamStackPosition;
	screenFramingMode?: ScreenFramingMode;
	screenPosition?: ScreenPosition | null;
	safeZonePreset?: import("./types").SafeZonePreset;
	onWebcamPositionChange?: (position: { cx: number; cy: number }) => void;
	onWebcamPositionDragEnd?: () => void;
	onScreenFramingModeChange?: (mode: ScreenFramingMode) => void;
	onScreenPositionChange?: (position: ScreenPosition) => void;
	onScreenPositionDragEnd?: () => void;
	onDurationChange: (duration: number) => void;
	onTimeUpdate: (time: number) => void;
	currentTime: number;
	onPlayStateChange: (playing: boolean) => void;
	onError: (error: string) => void;
	wallpaper?: string;
	zoomRegions: ZoomRegion[];
	selectedZoomId: string | null;
	onSelectZoom: (id: string | null) => void;
	onZoomFocusChange: (id: string, focus: ZoomFocus) => void;
	onZoomFocusDragEnd?: () => void;
	isPlaying: boolean;
	showShadow?: boolean;
	shadowIntensity?: number;
	showBlur?: boolean;
	mouseSpotlightEnabled?: boolean;
	motionBlurAmount?: number;
	borderRadius?: number;
	padding?: number;
	cropRegion?: import("./types").CropRegion;
	trimRegions?: TrimRegion[];
	speedRegions?: SpeedRegion[];
	aspectRatio: AspectRatio;
	annotationRegions?: AnnotationRegion[];
	selectedAnnotationId?: string | null;
	onSelectAnnotation?: (id: string | null) => void;
	onAnnotationPositionChange?: (id: string, position: { x: number; y: number }) => void;
	onAnnotationSizeChange?: (id: string, size: { width: number; height: number }) => void;
	cursorTelemetry?: import("./types").CursorTelemetryPoint[];
	micAudioMix?: AudioTrackMixSettings;
	systemAudioMix?: AudioTrackMixSettings;
	audioDucking?: AudioDuckingSettings;
}

export interface VideoPlaybackRef {
	video: HTMLVideoElement | null;
	webcamVideo: HTMLVideoElement | null;
	app: Application | null;
	videoSprite: Sprite | null;
	videoContainer: Container | null;
	containerRef: React.RefObject<HTMLDivElement>;
	play: () => Promise<void>;
	pause: () => void;
}

const VideoPlayback = forwardRef<VideoPlaybackRef, VideoPlaybackProps>(
	(
		{
			videoPath,
			webcamVideoPath,
			webcamCutoutBackend = "mediapipe",
			webcamAiCutoutVideoPath,
			micAudioPath,
			systemAudioPath,
			webcamLayoutPreset,
			webcamBackgroundMode = "original",
			webcamBackgroundImagePath = null,
			webcamBackgroundVideoPath = null,
			webcamSegmentationModelPath = null,
			webcamMaskShape,
			webcamPosition,
			webcamContentPosition = { cx: 0.5, cy: 0.5 },
			webcamScale = 1,
			webcamNoiseReduction = 0,
			webcamCutoutThreshold = 0.55,
			webcamCutoutFeather = 0.18,
			webcamCutoutBlurStrength = 0,
			webcamSegmentationQuality = "balanced",
			webcamStackPosition = "bottom",
			screenFramingMode = "manual",
			screenPosition,
			safeZonePreset = "off",
			onWebcamPositionChange,
			onWebcamPositionDragEnd,
			onScreenFramingModeChange,
			onScreenPositionChange,
			onScreenPositionDragEnd,
			onDurationChange,
			onTimeUpdate,
			currentTime,
			onPlayStateChange,
			onError,
			wallpaper,
			zoomRegions,
			selectedZoomId,
			onSelectZoom,
			onZoomFocusChange,
			onZoomFocusDragEnd,
			isPlaying,
			showShadow,
			shadowIntensity = 0,
			showBlur,
			mouseSpotlightEnabled = false,
			motionBlurAmount = 0,
			borderRadius = 0,
			padding = 50,
			cropRegion,
			trimRegions = [],
			speedRegions = [],
			aspectRatio,
			annotationRegions = [],
			selectedAnnotationId,
			onSelectAnnotation,
			onAnnotationPositionChange,
			onAnnotationSizeChange,
			cursorTelemetry = [],
			micAudioMix = {
				enabled: true,
				baseGain: 1,
				automationPoints: [],
				pluginChain: { enabled: true, plugins: [] },
			},
			systemAudioMix = {
				enabled: true,
				baseGain: 1,
				automationPoints: [],
				pluginChain: { enabled: true, plugins: [] },
			},
			audioDucking = {
				enabled: false,
				amount: 0.6,
				threshold: 0.035,
				attackMs: 90,
				releaseMs: 260,
			},
		},
		ref,
	) => {
		const videoRef = useRef<HTMLVideoElement | null>(null);
		const webcamVideoRef = useRef<HTMLVideoElement | null>(null);
		const webcamOriginalVideoRef = useRef<HTMLVideoElement | null>(null);
		const webcamBackgroundVideoRef = useRef<HTMLVideoElement | null>(null);
		const micAudioRef = useRef<HTMLAudioElement | null>(null);
		const systemAudioRef = useRef<HTMLAudioElement | null>(null);
		const webcamCanvasRef = useRef<HTMLCanvasElement | null>(null);
		const containerRef = useRef<HTMLDivElement | null>(null);
		const appRef = useRef<Application | null>(null);
		const videoSpriteRef = useRef<Sprite | null>(null);
		const videoContainerRef = useRef<Container | null>(null);
		const cameraContainerRef = useRef<Container | null>(null);
		const timeUpdateAnimationRef = useRef<number | null>(null);
		const [pixiReady, setPixiReady] = useState(false);
		const [videoReady, setVideoReady] = useState(false);
		const spotlightRef = useRef<HTMLDivElement | null>(null);
		const overlayRef = useRef<HTMLDivElement | null>(null);
		const focusIndicatorRef = useRef<HTMLDivElement | null>(null);
		const [webcamLayout, setWebcamLayout] = useState<StyledRenderRect | null>(null);
		const [webcamDimensions, setWebcamDimensions] = useState<Size | null>(null);
		const currentTimeRef = useRef(0);
		const zoomRegionsRef = useRef<ZoomRegion[]>([]);
		const cursorTelemetryRef = useRef<import("./types").CursorTelemetryPoint[]>([]);
		const screenPositionRef = useRef<ScreenPosition>(normalizeScreenPosition(screenPosition));
		const screenFramingModeRef = useRef<ScreenFramingMode>(screenFramingMode);
		const effectiveScreenPositionRef = useRef<ScreenPosition>(
			normalizeScreenPosition(screenPosition),
		);
		const screenFollowPositionRef = useRef<ScreenPosition | null>(null);
		const selectedZoomIdRef = useRef<string | null>(null);
		const animationStateRef = useRef({
			scale: 1,
			focusX: DEFAULT_FOCUS.cx,
			focusY: DEFAULT_FOCUS.cy,
			progress: 0,
			x: 0,
			y: 0,
			appliedScale: 1,
		});
		const blurFilterRef = useRef<BlurFilter | null>(null);
		const motionBlurFilterRef = useRef<MotionBlurFilter | null>(null);
		const isDraggingFocusRef = useRef(false);
		const isDraggingWebcamRef = useRef(false);
		const isDraggingScreenRef = useRef(false);
		const webcamDragOffsetRef = useRef({ dx: 0, dy: 0 });
		const screenPanDragRef = useRef({ startClientX: 0, startCx: 0.5, startCy: 0.5, overflowX: 0 });
		const stageSizeRef = useRef({ width: 0, height: 0 });
		const videoSizeRef = useRef({ width: 0, height: 0 });
		const baseScaleRef = useRef(1);
		const baseOffsetRef = useRef({ x: 0, y: 0 });
		const baseMaskRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
		const cropBoundsRef = useRef({ startX: 0, endX: 0, startY: 0, endY: 0 });
		const maskGraphicsRef = useRef<Graphics | null>(null);
		const isPlayingRef = useRef(isPlaying);
		const isSeekingRef = useRef(false);
		const allowPlaybackRef = useRef(false);
		const lockedVideoDimensionsRef = useRef<{ width: number; height: number } | null>(null);
		const layoutVideoContentRef = useRef<(() => void) | null>(null);
		const trimRegionsRef = useRef<TrimRegion[]>([]);
		const speedRegionsRef = useRef<SpeedRegion[]>([]);
		const motionBlurAmountRef = useRef(motionBlurAmount);
		const motionBlurStateRef = useRef<MotionBlurState>(createMotionBlurState());
		const onTimeUpdateRef = useRef(onTimeUpdate);
		const onPlayStateChangeRef = useRef(onPlayStateChange);
		const videoReadyRafRef = useRef<number | null>(null);
		const audioContextRef = useRef<AudioContext | null>(null);
		const micGainNodeRef = useRef<GainNode | null>(null);
		const systemGainNodeRef = useRef<GainNode | null>(null);
		const micAnalyserRef = useRef<AnalyserNode | null>(null);
		const duckingGainRef = useRef(1);
		const lastAudioMixUpdateRef = useRef<number | null>(null);
		const audioMixAnimationRef = useRef<number | null>(null);
		const webcamCutoutRendererRef = useRef<WebcamCutoutRenderer | null>(null);
		const webcamDenoiseRendererRef = useRef<WebcamDenoiseRenderer | null>(null);
		const webcamDenoiseCanvasRef = useRef<HTMLCanvasElement | null>(null);
		const webcamCutoutCompositeCanvasRef = useRef<HTMLCanvasElement | null>(null);
		const webcamBackgroundImageRef = useRef<HTMLImageElement | null>(null);
		const webcamCutoutAnimationRef = useRef<number | null>(null);
		const webcamCutoutRenderPendingRef = useRef(false);
		const webcamCutoutRenderInFlightRef = useRef(false);
		const renderWebcamCutoutRef = useRef<(() => Promise<void>) | null>(null);
		const smoothedAutoFocusRef = useRef<ZoomFocus | null>(null);
		const prevTargetProgressRef = useRef(0);
		const contentRectRef = useRef<{ x: number; y: number; width: number; height: number } | null>(
			null,
		);
		const [screenPanLayout, setScreenPanLayout] = useState<{
			rect: { x: number; y: number; width: number; height: number };
			overflowX: number;
			overflowY: number;
		} | null>(null);

		const clampFocusToStage = useCallback((focus: ZoomFocus, depth: ZoomDepth) => {
			return clampFocusToStageUtil(focus, depth, stageSizeRef.current);
		}, []);

		const updateOverlayForRegion = useCallback(
			(region: ZoomRegion | null, focusOverride?: ZoomFocus) => {
				const overlayEl = overlayRef.current;
				const indicatorEl = focusIndicatorRef.current;

				if (!overlayEl || !indicatorEl) {
					return;
				}

				// Update stage size from overlay dimensions
				const stageWidth = overlayEl.clientWidth;
				const stageHeight = overlayEl.clientHeight;
				if (stageWidth && stageHeight) {
					stageSizeRef.current = { width: stageWidth, height: stageHeight };
				}

				updateOverlayIndicator({
					overlayEl,
					indicatorEl,
					region,
					focusOverride,
					videoSize: videoSizeRef.current,
					baseScale: baseScaleRef.current,
					isPlaying: isPlayingRef.current,
				});
			},
			[],
		);

		const updateMouseSpotlight = useCallback(
			(transformOverride?: { scale: number; x: number; y: number }) => {
				const spotlightEl = spotlightRef.current;
				if (!spotlightEl) {
					return;
				}

				if (!mouseSpotlightEnabled || cursorTelemetryRef.current.length === 0) {
					spotlightEl.style.display = "none";
					spotlightEl.style.background = "";
					return;
				}

				const stageWidth = spotlightEl.clientWidth;
				const stageHeight = spotlightEl.clientHeight;
				if (!stageWidth || !stageHeight) {
					spotlightEl.style.display = "none";
					spotlightEl.style.background = "";
					return;
				}

				const point = resolveMouseSpotlightPoint(
					cursorTelemetryRef.current,
					currentTimeRef.current,
					baseMaskRef.current,
					transformOverride ?? {
						scale: animationStateRef.current.appliedScale,
						x: animationStateRef.current.x,
						y: animationStateRef.current.y,
					},
					cropRegion,
					contentRectRef.current,
				);

				if (!point) {
					spotlightEl.style.display = "none";
					spotlightEl.style.background = "";
					return;
				}

				spotlightEl.style.display = "block";
				spotlightEl.style.background = getMouseSpotlightBackground(
					point,
					getMouseSpotlightRadius(stageWidth, stageHeight),
				);
			},
			[cropRegion, mouseSpotlightEnabled],
		);

		const resolveEffectiveScreenPosition = useCallback(
			(timeMs: number, applySmoothing: boolean): ScreenPosition => {
				const basePosition = normalizeScreenPosition(screenPositionRef.current);

				if (screenFramingModeRef.current !== "cursor-follow") {
					screenFollowPositionRef.current = null;
					effectiveScreenPositionRef.current = basePosition;
					return basePosition;
				}

				const targetPosition = resolveScreenFramingTargetPosition({
					mode: screenFramingModeRef.current,
					screenPosition: basePosition,
					cursorTelemetry: cursorTelemetryRef.current,
					timeMs,
					cropRegion,
				});

				if (!applySmoothing) {
					screenFollowPositionRef.current = targetPosition;
					effectiveScreenPositionRef.current = targetPosition;
					return targetPosition;
				}

				const previousPosition =
					screenFollowPositionRef.current ?? effectiveScreenPositionRef.current ?? basePosition;
				const smoothedPosition = smoothScreenFramingPosition(targetPosition, previousPosition);
				screenFollowPositionRef.current = smoothedPosition;
				effectiveScreenPositionRef.current = smoothedPosition;
				return smoothedPosition;
			},
			[cropRegion],
		);

		const layoutVideoContent = useCallback(() => {
			const container = containerRef.current;
			const app = appRef.current;
			const videoSprite = videoSpriteRef.current;
			const maskGraphics = maskGraphicsRef.current;
			const videoElement = videoRef.current;
			const cameraContainer = cameraContainerRef.current;

			if (
				!container ||
				!app ||
				!videoSprite ||
				!maskGraphics ||
				!videoElement ||
				!cameraContainer
			) {
				return;
			}

			// Lock video dimensions on first layout to prevent resize issues
			if (
				!lockedVideoDimensionsRef.current &&
				videoElement.videoWidth > 0 &&
				videoElement.videoHeight > 0
			) {
				lockedVideoDimensionsRef.current = {
					width: videoElement.videoWidth,
					height: videoElement.videoHeight,
				};
			}

			const effectiveScreenPosition = resolveEffectiveScreenPosition(
				currentTimeRef.current,
				isPlayingRef.current,
			);
			const safeZoneDefinition = resolveSafeZoneDefinition(safeZonePreset);
			const nativeAspectIsPortrait =
				(lockedVideoDimensionsRef.current?.height ?? 0) >
				(lockedVideoDimensionsRef.current?.width ?? 0);
			const safeAreaInsets =
				safeZoneDefinition &&
				(aspectRatio === "native" ? nativeAspectIsPortrait : isPortraitAspectRatio(aspectRatio))
					? safeZoneDefinition.insets
					: null;

			const result = layoutVideoContentUtil({
				container,
				app,
				videoSprite,
				maskGraphics,
				videoElement,
				cropRegion,
				lockedVideoDimensions: lockedVideoDimensionsRef.current,
				borderRadius,
				padding,
				webcamDimensions,
				webcamLayoutPreset,
				webcamPosition,
				webcamScale,
				webcamStackPosition,
				webcamMaskShape,
				screenPosition: effectiveScreenPosition,
				screenFillMode: isBackgroundDisabled(wallpaper) ? "cover" : "contain",
				safeAreaInsets,
			});

			if (result) {
				stageSizeRef.current = result.stageSize;
				videoSizeRef.current = result.videoSize;
				baseScaleRef.current = result.baseScale;
				baseOffsetRef.current = result.baseOffset;
				baseMaskRef.current = result.maskRect;
				contentRectRef.current = result.contentRect;
				cropBoundsRef.current = result.cropBounds;
				setWebcamLayout(result.webcamRect);
				setScreenPanLayout(result.screenPan);

				// Reset camera container to identity
				cameraContainer.scale.set(1);
				cameraContainer.position.set(0, 0);

				const selectedId = selectedZoomIdRef.current;
				const activeRegion = selectedId
					? (zoomRegionsRef.current.find((region) => region.id === selectedId) ?? null)
					: null;

				updateOverlayForRegion(activeRegion);
				updateMouseSpotlight();
			}
		}, [
			updateOverlayForRegion,
			updateMouseSpotlight,
			cropRegion,
			borderRadius,
			padding,
			webcamDimensions,
			webcamLayoutPreset,
			webcamPosition,
			webcamStackPosition,
			webcamMaskShape,
			webcamScale,
			resolveEffectiveScreenPosition,
			safeZonePreset,
			aspectRatio,
		]);

		useEffect(() => {
			layoutVideoContentRef.current = layoutVideoContent;
		}, [layoutVideoContent]);

		const selectedZoom = useMemo(() => {
			if (!selectedZoomId) return null;
			return zoomRegions.find((region) => region.id === selectedZoomId) ?? null;
		}, [zoomRegions, selectedZoomId]);

		useImperativeHandle(ref, () => ({
			video: videoRef.current,
			webcamVideo: webcamVideoRef.current,
			app: appRef.current,
			videoSprite: videoSpriteRef.current,
			videoContainer: videoContainerRef.current,
			containerRef,
			play: async () => {
				const vid = videoRef.current;
				if (!vid) return;
				try {
					allowPlaybackRef.current = true;
					await vid.play();
				} catch (error) {
					allowPlaybackRef.current = false;
					throw error;
				}
			},
			pause: () => {
				const video = videoRef.current;
				allowPlaybackRef.current = false;
				if (!video) {
					return;
				}
				video.pause();
			},
		}));

		const ensurePreviewAudioGraph = useCallback(async () => {
			if (!micAudioPath && !systemAudioPath) {
				return null;
			}

			const existingContext = audioContextRef.current;
			if (existingContext) {
				if (existingContext.state === "suspended") {
					await existingContext.resume().catch(() => undefined);
				}
				return existingContext;
			}

			const context = new AudioContext();
			audioContextRef.current = context;

			if (micAudioRef.current) {
				const micSource = context.createMediaElementSource(micAudioRef.current);
				const micGainNode = context.createGain();
				const micAnalyser = context.createAnalyser();
				micAnalyser.fftSize = 1024;
				micSource.connect(micGainNode);
				micGainNode.connect(micAnalyser);
				micAnalyser.connect(context.destination);
				micGainNodeRef.current = micGainNode;
				micAnalyserRef.current = micAnalyser;
			}

			if (systemAudioRef.current) {
				const systemSource = context.createMediaElementSource(systemAudioRef.current);
				const systemGainNode = context.createGain();
				systemSource.connect(systemGainNode);
				systemGainNode.connect(context.destination);
				systemGainNodeRef.current = systemGainNode;
			}

			return context;
		}, [micAudioPath, systemAudioPath]);

		const syncTrackToPrimaryVideo = useCallback(
			(track: HTMLMediaElement | null) => {
				const primaryVideo = videoRef.current;
				if (!track || !primaryVideo) {
					return;
				}

				const pitchTrack = track as HTMLMediaElement & {
					preservesPitch?: boolean;
					mozPreservesPitch?: boolean;
					webkitPreservesPitch?: boolean;
				};
				pitchTrack.preservesPitch = true;
				pitchTrack.mozPreservesPitch = true;
				pitchTrack.webkitPreservesPitch = true;
				track.playbackRate = primaryVideo.playbackRate;

				const driftThreshold = primaryVideo.paused || primaryVideo.ended ? 0.01 : 0.04;
				if (Math.abs(track.currentTime - primaryVideo.currentTime) > driftThreshold) {
					track.currentTime = primaryVideo.currentTime;
				}

				if (primaryVideo.paused || primaryVideo.ended) {
					track.pause();
					return;
				}

				if (track.paused) {
					void track.play().catch(() => undefined);
				}
			},
			[],
		);

		const updatePreviewAudioMix = useCallback(() => {
			const now =
				typeof performance !== "undefined" && typeof performance.now === "function"
					? performance.now()
					: Date.now();
			const previousUpdateAt = lastAudioMixUpdateRef.current ?? now;
			const deltaMs = Math.max(0, now - previousUpdateAt);
			lastAudioMixUpdateRef.current = now;

			const timeMs = Math.max(0, Math.round(currentTimeRef.current));
			const micGainBase = micAudioMix.enabled
				? resolveAutomationGain(
						micAudioMix.baseGain,
						micAudioMix.automationPoints,
						timeMs,
					)
				: 0;
			const systemGainBase = systemAudioMix.enabled
				? resolveAutomationGain(
						systemAudioMix.baseGain,
						systemAudioMix.automationPoints,
						timeMs,
					)
				: 0;

			let micLevel = 0;
			if (micAnalyserRef.current) {
				const analyser = micAnalyserRef.current;
				const buffer = new Float32Array(analyser.fftSize);
				analyser.getFloatTimeDomainData(buffer);
				micLevel = calculateRmsLevel(buffer);
			}

			const duckTarget = resolveDuckTargetGain(micLevel, audioDucking);
			const currentDuckGain = duckingGainRef.current;
			duckingGainRef.current = smoothTowardsTarget(
				currentDuckGain,
				duckTarget,
				deltaMs,
				duckTarget < currentDuckGain ? audioDucking.attackMs : audioDucking.releaseMs,
			);

			if (micGainNodeRef.current) {
				micGainNodeRef.current.gain.value = micGainBase;
			}
			if (systemGainNodeRef.current) {
				systemGainNodeRef.current.gain.value = systemGainBase * duckingGainRef.current;
			}
		}, [audioDucking, micAudioMix, systemAudioMix]);

		const updateFocusFromClientPoint = (clientX: number, clientY: number) => {
			const overlayEl = overlayRef.current;
			if (!overlayEl) return;

			const regionId = selectedZoomIdRef.current;
			if (!regionId) return;

			const region = zoomRegionsRef.current.find((r) => r.id === regionId);
			if (!region) return;

			const rect = overlayEl.getBoundingClientRect();
			const stageWidth = rect.width;
			const stageHeight = rect.height;

			if (!stageWidth || !stageHeight) {
				return;
			}

			stageSizeRef.current = { width: stageWidth, height: stageHeight };

			const localX = clientX - rect.left;
			const localY = clientY - rect.top;

			const unclampedFocus: ZoomFocus = {
				cx: clamp01(localX / stageWidth),
				cy: clamp01(localY / stageHeight),
			};
			const clampedFocus = clampFocusToStage(unclampedFocus, region.depth);

			onZoomFocusChange(region.id, clampedFocus);
			updateOverlayForRegion({ ...region, focus: clampedFocus }, clampedFocus);
		};

		const handleOverlayPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
			if (isPlayingRef.current) return;
			const regionId = selectedZoomIdRef.current;
			if (!regionId) return;
			const region = zoomRegionsRef.current.find((r) => r.id === regionId);
			if (!region) return;
			if (region.focusMode === "auto") return;
			onSelectZoom(region.id);
			event.preventDefault();
			isDraggingFocusRef.current = true;
			event.currentTarget.setPointerCapture(event.pointerId);
			updateFocusFromClientPoint(event.clientX, event.clientY);
		};

		const handleOverlayPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
			if (!isDraggingFocusRef.current) return;
			event.preventDefault();
			updateFocusFromClientPoint(event.clientX, event.clientY);
		};

		const endFocusDrag = (event: React.PointerEvent<HTMLDivElement>) => {
			if (!isDraggingFocusRef.current) return;
			isDraggingFocusRef.current = false;
			try {
				event.currentTarget.releasePointerCapture(event.pointerId);
			} catch {
				// Pointer may already be released.
			}
			onZoomFocusDragEnd?.();
		};

		const handleOverlayPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
			endFocusDrag(event);
		};

		const handleOverlayPointerLeave = (event: React.PointerEvent<HTMLDivElement>) => {
			endFocusDrag(event);
		};

		// ── Webcam PiP drag handlers ──

		const handleWebcamPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
			if (isPlayingRef.current) return;
			if (webcamLayoutPreset !== "picture-in-picture") return;
			event.preventDefault();
			event.stopPropagation();
			isDraggingWebcamRef.current = true;
			event.currentTarget.setPointerCapture(event.pointerId);

			const webcamEl = event.currentTarget;
			const webcamRect = webcamEl.getBoundingClientRect();
			webcamDragOffsetRef.current = {
				dx: event.clientX - (webcamRect.left + webcamRect.width / 2),
				dy: event.clientY - (webcamRect.top + webcamRect.height / 2),
			};
		};

		const handleWebcamPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
			if (!isDraggingWebcamRef.current) return;
			event.preventDefault();
			event.stopPropagation();

			const containerEl = containerRef.current;
			if (!containerEl || !onWebcamPositionChange) return;

			const containerRect = containerEl.getBoundingClientRect();
			const cx = clamp01(
				(event.clientX - webcamDragOffsetRef.current.dx - containerRect.left) / containerRect.width,
			);
			const cy = clamp01(
				(event.clientY - webcamDragOffsetRef.current.dy - containerRect.top) / containerRect.height,
			);
			onWebcamPositionChange({ cx, cy });
		};

		const handleWebcamPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
			if (!isDraggingWebcamRef.current) return;
			isDraggingWebcamRef.current = false;
			try {
				event.currentTarget.releasePointerCapture(event.pointerId);
			} catch {
				// Pointer may already be released.
			}
			onWebcamPositionDragEnd?.();
		};

		const handleScreenPanPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
			if (isPlayingRef.current || !screenPanLayout || !onScreenPositionChange) return;
			event.preventDefault();
			event.stopPropagation();
			const startingPosition =
				effectiveScreenPositionRef.current ?? normalizeScreenPosition(screenPositionRef.current);
			if (screenFramingModeRef.current !== "manual") {
				onScreenFramingModeChange?.("manual");
				screenFramingModeRef.current = "manual";
				screenFollowPositionRef.current = null;
				screenPositionRef.current = startingPosition;
				onScreenPositionChange(startingPosition);
			}
			isDraggingScreenRef.current = true;
			event.currentTarget.setPointerCapture(event.pointerId);
			screenPanDragRef.current = {
				startClientX: event.clientX,
				startCx: startingPosition.cx,
				startCy: startingPosition.cy,
				overflowX: screenPanLayout.overflowX,
			};
		};

		const handleScreenPanPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
			if (!isDraggingScreenRef.current || !onScreenPositionChange) return;
			event.preventDefault();
			event.stopPropagation();
			const { startClientX, startCx, startCy, overflowX } = screenPanDragRef.current;
			if (overflowX <= 0.5) return;
			const deltaX = event.clientX - startClientX;
			const nextCx = clamp01(startCx - deltaX / overflowX);
			onScreenPositionChange({
				cx: nextCx,
				cy: startCy,
			});
		};

		const handleScreenPanPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
			if (!isDraggingScreenRef.current) return;
			isDraggingScreenRef.current = false;
			try {
				event.currentTarget.releasePointerCapture(event.pointerId);
			} catch {
				// Pointer may already be released.
			}
			onScreenPositionDragEnd?.();
		};

		useEffect(() => {
			zoomRegionsRef.current = zoomRegions;
		}, [zoomRegions]);

		useEffect(() => {
			cursorTelemetryRef.current = cursorTelemetry;
			if (pixiReady && videoReady && screenFramingModeRef.current === "cursor-follow") {
				layoutVideoContentRef.current?.();
			}
		}, [cursorTelemetry, pixiReady, videoReady]);

		useEffect(() => {
			currentTimeRef.current = currentTime * 1000;
			if (pixiReady && videoReady && screenFramingModeRef.current === "cursor-follow") {
				layoutVideoContentRef.current?.();
			}
			updateMouseSpotlight();
		}, [currentTime, pixiReady, videoReady, updateMouseSpotlight]);

		useEffect(() => {
			screenPositionRef.current = normalizeScreenPosition(screenPosition);
			if (screenFramingMode !== "cursor-follow") {
				effectiveScreenPositionRef.current = screenPositionRef.current;
			}
			if (pixiReady && videoReady) {
				layoutVideoContentRef.current?.();
			}
		}, [screenPosition, screenFramingMode, pixiReady, videoReady]);

		useEffect(() => {
			screenFramingModeRef.current = screenFramingMode;
			if (screenFramingMode !== "cursor-follow") {
				screenFollowPositionRef.current = null;
				effectiveScreenPositionRef.current = screenPositionRef.current;
			}
			if (pixiReady && videoReady) {
				layoutVideoContentRef.current?.();
			}
		}, [screenFramingMode, pixiReady, videoReady]);

		useEffect(() => {
			selectedZoomIdRef.current = selectedZoomId;
		}, [selectedZoomId]);

		useEffect(() => {
			isPlayingRef.current = isPlaying;
		}, [isPlaying]);

		useEffect(() => {
			trimRegionsRef.current = trimRegions;
		}, [trimRegions]);

		useEffect(() => {
			speedRegionsRef.current = speedRegions;
		}, [speedRegions]);

		useEffect(() => {
			motionBlurAmountRef.current = motionBlurAmount;
		}, [motionBlurAmount]);

		useEffect(() => {
			onTimeUpdateRef.current = onTimeUpdate;
		}, [onTimeUpdate]);

		useEffect(() => {
			onPlayStateChangeRef.current = onPlayStateChange;
		}, [onPlayStateChange]);

		useEffect(() => {
			if (!pixiReady || !videoReady) return;

			const app = appRef.current;
			const cameraContainer = cameraContainerRef.current;
			const video = videoRef.current;

			if (!app || !cameraContainer || !video) return;

			const tickerWasStarted = app.ticker?.started || false;
			if (tickerWasStarted && app.ticker) {
				app.ticker.stop();
			}

			const wasPlaying = !video.paused;
			if (wasPlaying) {
				video.pause();
			}

			animationStateRef.current = {
				scale: 1,
				focusX: DEFAULT_FOCUS.cx,
				focusY: DEFAULT_FOCUS.cy,
				progress: 0,
				x: 0,
				y: 0,
				appliedScale: 1,
			};

			// Reset motion blur state for clean transitions
			motionBlurStateRef.current = createMotionBlurState();

			if (blurFilterRef.current) {
				blurFilterRef.current.blur = 0;
			}

			requestAnimationFrame(() => {
				const container = cameraContainerRef.current;
				const videoStage = videoContainerRef.current;
				const sprite = videoSpriteRef.current;
				const currentApp = appRef.current;
				if (!container || !videoStage || !sprite || !currentApp) {
					return;
				}

				container.scale.set(1);
				container.position.set(0, 0);
				videoStage.scale.set(1);
				videoStage.position.set(0, 0);
				sprite.scale.set(1);
				sprite.position.set(0, 0);

				layoutVideoContent();

				applyZoomTransform({
					cameraContainer: container,
					blurFilter: blurFilterRef.current,
					stageSize: stageSizeRef.current,
					baseMask: baseMaskRef.current,
					zoomScale: 1,
					focusX: DEFAULT_FOCUS.cx,
					focusY: DEFAULT_FOCUS.cy,
					motionIntensity: 0,
					isPlaying: false,
					motionBlurAmount: motionBlurAmountRef.current,
				});

				requestAnimationFrame(() => {
					const finalApp = appRef.current;
					if (wasPlaying && video) {
						video.play().catch(() => {
							// Ignore autoplay restoration failures.
						});
					}
					if (tickerWasStarted && finalApp?.ticker) {
						finalApp.ticker.start();
					}
				});
			});
		}, [pixiReady, videoReady, layoutVideoContent]);

		useEffect(() => {
			if (!pixiReady || !videoReady) return;
			const container = containerRef.current;
			if (!container) return;

			if (typeof ResizeObserver === "undefined") {
				return;
			}

			const observer = new ResizeObserver(() => {
				layoutVideoContent();
			});

			observer.observe(container);
			return () => {
				observer.disconnect();
			};
		}, [pixiReady, videoReady, layoutVideoContent]);

		useEffect(() => {
			if (!pixiReady || !videoReady) return;
			updateOverlayForRegion(selectedZoom);
		}, [selectedZoom, pixiReady, videoReady, updateOverlayForRegion]);

		useEffect(() => {
			if (!pixiReady || !videoReady) return;
			updateMouseSpotlight();
		}, [pixiReady, videoReady, updateMouseSpotlight, cursorTelemetry, mouseSpotlightEnabled]);

		useEffect(() => {
			const overlayEl = overlayRef.current;
			if (!overlayEl) return;
			if (!selectedZoom) {
				overlayEl.style.cursor = "default";
				overlayEl.style.pointerEvents = "none";
				return;
			}
			overlayEl.style.cursor = isPlaying ? "not-allowed" : "grab";
			overlayEl.style.pointerEvents = isPlaying ? "none" : "auto";
		}, [selectedZoom, isPlaying]);

		useEffect(() => {
			const container = containerRef.current;
			if (!container) return;

			let mounted = true;
			let app: Application | null = null;

			(async () => {
				app = new Application();

				await app.init({
					width: container.clientWidth,
					height: container.clientHeight,
					backgroundAlpha: 0,
					antialias: true,
					resolution: window.devicePixelRatio || 1,
					autoDensity: true,
				});

				app.ticker.maxFPS = 60;

				if (!mounted) {
					app.destroy(true, { children: true, texture: true, textureSource: true });
					return;
				}

				appRef.current = app;
				container.appendChild(app.canvas);

				// Camera container - this will be scaled/positioned for zoom
				const cameraContainer = new Container();
				cameraContainerRef.current = cameraContainer;
				app.stage.addChild(cameraContainer);

				// Video container - holds the masked video sprite
				const videoContainer = new Container();
				videoContainerRef.current = videoContainer;
				cameraContainer.addChild(videoContainer);

				setPixiReady(true);
			})();

			return () => {
				mounted = false;
				setPixiReady(false);
				if (app && app.renderer) {
					app.destroy(true, { children: true, texture: true, textureSource: true });
				}
				appRef.current = null;
				cameraContainerRef.current = null;
				videoContainerRef.current = null;
				videoSpriteRef.current = null;
			};
		}, []);

		useEffect(() => {
			if (!videoPath) {
				setVideoReady(false);
				return;
			}

			const video = videoRef.current;
			if (!video) return;
			video.pause();
			video.currentTime = 0;
			allowPlaybackRef.current = false;
			lockedVideoDimensionsRef.current = null;
			setVideoReady(false);
			if (videoReadyRafRef.current) {
				cancelAnimationFrame(videoReadyRafRef.current);
				videoReadyRafRef.current = null;
			}
		}, [videoPath]);

		useEffect(() => {
			if (!pixiReady || !videoReady) return;

			const video = videoRef.current;
			const app = appRef.current;
			const videoContainer = videoContainerRef.current;

			if (!video || !app || !videoContainer) return;
			if (video.videoWidth === 0 || video.videoHeight === 0) return;

			const source = VideoSource.from(video);
			if ("autoPlay" in source) {
				(source as { autoPlay?: boolean }).autoPlay = false;
			}
			if ("autoUpdate" in source) {
				(source as { autoUpdate?: boolean }).autoUpdate = true;
			}
			const videoTexture = Texture.from(source);

			const videoSprite = new Sprite(videoTexture);
			videoSpriteRef.current = videoSprite;

			const maskGraphics = new Graphics();
			videoContainer.addChild(videoSprite);
			videoContainer.addChild(maskGraphics);
			videoContainer.mask = maskGraphics;
			maskGraphicsRef.current = maskGraphics;

			animationStateRef.current = {
				scale: 1,
				focusX: DEFAULT_FOCUS.cx,
				focusY: DEFAULT_FOCUS.cy,
				progress: 0,
				x: 0,
				y: 0,
				appliedScale: 1,
			};

			const blurFilter = new BlurFilter();
			blurFilter.quality = 3;
			blurFilter.resolution = app.renderer.resolution;
			blurFilter.blur = 0;
			const motionBlurFilter = new MotionBlurFilter([0, 0], 5, 0);
			videoContainer.filters = [blurFilter, motionBlurFilter];
			blurFilterRef.current = blurFilter;
			motionBlurFilterRef.current = motionBlurFilter;

			layoutVideoContentRef.current?.();
			video.pause();

			const { handlePlay, handlePause, handleSeeked, handleSeeking } = createVideoEventHandlers({
				video,
				isSeekingRef,
				isPlayingRef,
				allowPlaybackRef,
				currentTimeRef,
				timeUpdateAnimationRef,
				onPlayStateChange: (playing) => onPlayStateChangeRef.current(playing),
				onTimeUpdate: (time) => onTimeUpdateRef.current(time),
				trimRegionsRef,
				speedRegionsRef,
			});

			video.addEventListener("play", handlePlay);
			video.addEventListener("pause", handlePause);
			video.addEventListener("ended", handlePause);
			video.addEventListener("seeked", handleSeeked);
			video.addEventListener("seeking", handleSeeking);

			return () => {
				video.removeEventListener("play", handlePlay);
				video.removeEventListener("pause", handlePause);
				video.removeEventListener("ended", handlePause);
				video.removeEventListener("seeked", handleSeeked);
				video.removeEventListener("seeking", handleSeeking);

				if (timeUpdateAnimationRef.current) {
					cancelAnimationFrame(timeUpdateAnimationRef.current);
				}

				if (videoSprite) {
					videoContainer.removeChild(videoSprite);
					videoSprite.destroy();
				}
				if (maskGraphics) {
					videoContainer.removeChild(maskGraphics);
					maskGraphics.destroy();
				}
				videoContainer.mask = null;
				maskGraphicsRef.current = null;
				if (blurFilterRef.current) {
					videoContainer.filters = [];
					blurFilterRef.current.destroy();
					blurFilterRef.current = null;
				}
				if (motionBlurFilterRef.current) {
					motionBlurFilterRef.current.destroy();
					motionBlurFilterRef.current = null;
				}
				videoTexture.destroy(true);

				videoSpriteRef.current = null;
			};
		}, [pixiReady, videoReady]);

		useEffect(() => {
			if (!pixiReady || !videoReady) return;

			const app = appRef.current;
			const videoSprite = videoSpriteRef.current;
			const videoContainer = videoContainerRef.current;
			if (!app || !videoSprite || !videoContainer) return;

			const applyTransformFn = (
				transform: { scale: number; x: number; y: number },
				targetFocus: ZoomFocus,
				motionIntensity: number,
				motionVector: { x: number; y: number },
			) => {
				const cameraContainer = cameraContainerRef.current;
				if (!cameraContainer) return;

				const state = animationStateRef.current;

				const appliedTransform = applyZoomTransform({
					cameraContainer,
					blurFilter: blurFilterRef.current,
					motionBlurFilter: motionBlurFilterRef.current,
					stageSize: stageSizeRef.current,
					baseMask: baseMaskRef.current,
					zoomScale: state.scale,
					zoomProgress: state.progress,
					focusX: targetFocus.cx,
					focusY: targetFocus.cy,
					motionIntensity,
					motionVector,
					isPlaying: isPlayingRef.current,
					motionBlurAmount: motionBlurAmountRef.current,
					transformOverride: transform,
					motionBlurState: motionBlurStateRef.current,
					frameTimeMs: performance.now(),
				});

				state.x = appliedTransform.x;
				state.y = appliedTransform.y;
				state.appliedScale = appliedTransform.scale;
				updateMouseSpotlight(appliedTransform);
			};

			const ticker = () => {
				const bm = baseMaskRef.current;
				const ss = stageSizeRef.current;
				const viewportRatio =
					bm.width > 0 && bm.height > 0
						? { widthRatio: ss.width / bm.width, heightRatio: ss.height / bm.height }
						: undefined;
				const { region, strength, blendedScale, transition } = findDominantRegion(
					zoomRegionsRef.current,
					currentTimeRef.current,
					{ connectZooms: true, cursorTelemetry: cursorTelemetryRef.current, viewportRatio },
				);

				const defaultFocus = DEFAULT_FOCUS;
				let targetScaleFactor = 1;
				let targetFocus = defaultFocus;
				let targetProgress = 0;

				// If a zoom is selected but video is not playing, show default unzoomed view
				const selectedId = selectedZoomIdRef.current;
				const hasSelectedZoom = selectedId !== null;
				const shouldShowUnzoomedView = hasSelectedZoom && !isPlayingRef.current;

				if (region && strength > 0 && !shouldShowUnzoomedView) {
					const zoomScale = blendedScale ?? ZOOM_DEPTH_SCALES[region.depth];
					const regionFocus = region.focus;

					targetScaleFactor = zoomScale;
					targetFocus = regionFocus;
					targetProgress = strength;

					// Apply adaptive smoothing for auto-follow mode
					if (region.focusMode === "auto" && !transition) {
						const raw = targetFocus;
						const isZoomingIn =
							targetProgress < 0.999 && targetProgress >= prevTargetProgressRef.current;
						if (targetProgress >= 0.999) {
							// Full zoom: adaptive smoothing — moves faster when far, decelerates when close
							const prev = smoothedAutoFocusRef.current ?? raw;
							const factor = adaptiveSmoothFactor(
								raw,
								prev,
								AUTO_FOLLOW_SMOOTHING_FACTOR,
								AUTO_FOLLOW_SMOOTHING_FACTOR_MAX,
								AUTO_FOLLOW_RAMP_DISTANCE,
							);
							const smoothed = smoothCursorFocus(raw, prev, factor);
							smoothedAutoFocusRef.current = smoothed;
							targetFocus = smoothed;
						} else if (isZoomingIn) {
							// Zoom-in: track cursor directly so zoom always aims at current cursor
							// position; keep ref in sync to avoid snap when full-zoom begins
							smoothedAutoFocusRef.current = raw;
						} else {
							// Zoom-out: keep smoothing for continuity — avoids snap at zoom-out start
							const prev = smoothedAutoFocusRef.current ?? raw;
							const factor = adaptiveSmoothFactor(
								raw,
								prev,
								AUTO_FOLLOW_SMOOTHING_FACTOR,
								AUTO_FOLLOW_SMOOTHING_FACTOR_MAX,
								AUTO_FOLLOW_RAMP_DISTANCE,
							);
							const smoothed = smoothCursorFocus(raw, prev, factor);
							smoothedAutoFocusRef.current = smoothed;
							targetFocus = smoothed;
						}
					} else if (region.focusMode !== "auto") {
						smoothedAutoFocusRef.current = null;
					}
					prevTargetProgressRef.current = targetProgress;

					// Handle connected zoom transitions (pan between adjacent zoom regions)
					if (transition) {
						const startTransform = computeZoomTransform({
							stageSize: stageSizeRef.current,
							baseMask: baseMaskRef.current,
							zoomScale: transition.startScale,
							zoomProgress: 1,
							focusX: transition.startFocus.cx,
							focusY: transition.startFocus.cy,
						});
						const endTransform = computeZoomTransform({
							stageSize: stageSizeRef.current,
							baseMask: baseMaskRef.current,
							zoomScale: transition.endScale,
							zoomProgress: 1,
							focusX: transition.endFocus.cx,
							focusY: transition.endFocus.cy,
						});

						const interpolatedTransform = {
							scale:
								startTransform.scale +
								(endTransform.scale - startTransform.scale) * transition.progress,
							x: startTransform.x + (endTransform.x - startTransform.x) * transition.progress,
							y: startTransform.y + (endTransform.y - startTransform.y) * transition.progress,
						};

						targetScaleFactor = interpolatedTransform.scale;
						targetFocus = computeFocusFromTransform({
							stageSize: stageSizeRef.current,
							baseMask: baseMaskRef.current,
							zoomScale: interpolatedTransform.scale,
							x: interpolatedTransform.x,
							y: interpolatedTransform.y,
						});
						targetProgress = 1;
					}
				}

				const state = animationStateRef.current;
				const prevScale = state.appliedScale;
				const prevX = state.x;
				const prevY = state.y;

				state.scale = targetScaleFactor;
				state.focusX = targetFocus.cx;
				state.focusY = targetFocus.cy;
				state.progress = targetProgress;

				const projectedTransform = computeZoomTransform({
					stageSize: stageSizeRef.current,
					baseMask: baseMaskRef.current,
					zoomScale: state.scale,
					zoomProgress: state.progress,
					focusX: state.focusX,
					focusY: state.focusY,
				});

				const appliedScale =
					Math.abs(projectedTransform.scale - prevScale) < ZOOM_SCALE_DEADZONE
						? projectedTransform.scale
						: projectedTransform.scale;
				const appliedX =
					Math.abs(projectedTransform.x - prevX) < ZOOM_TRANSLATION_DEADZONE_PX
						? projectedTransform.x
						: projectedTransform.x;
				const appliedY =
					Math.abs(projectedTransform.y - prevY) < ZOOM_TRANSLATION_DEADZONE_PX
						? projectedTransform.y
						: projectedTransform.y;

				const motionIntensity = Math.max(
					Math.abs(appliedScale - prevScale),
					Math.abs(appliedX - prevX) / Math.max(1, stageSizeRef.current.width),
					Math.abs(appliedY - prevY) / Math.max(1, stageSizeRef.current.height),
				);

				const motionVector = {
					x: appliedX - prevX,
					y: appliedY - prevY,
				};

				applyTransformFn(
					{ scale: appliedScale, x: appliedX, y: appliedY },
					targetFocus,
					motionIntensity,
					motionVector,
				);
			};

			app.ticker.add(ticker);
			return () => {
				if (app && app.ticker) {
					app.ticker.remove(ticker);
				}
			};
		}, [pixiReady, videoReady, updateMouseSpotlight]);

		const handleLoadedMetadata = (e: React.SyntheticEvent<HTMLVideoElement, Event>) => {
			const video = e.currentTarget;
			onDurationChange(video.duration);
			video.currentTime = 0;
			video.pause();
			allowPlaybackRef.current = false;
			currentTimeRef.current = 0;

			if (videoReadyRafRef.current) {
				cancelAnimationFrame(videoReadyRafRef.current);
				videoReadyRafRef.current = null;
			}

			const waitForRenderableFrame = () => {
				const hasDimensions = video.videoWidth > 0 && video.videoHeight > 0;
				const hasData = video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
				if (hasDimensions && hasData) {
					videoReadyRafRef.current = null;
					setVideoReady(true);
					return;
				}
				videoReadyRafRef.current = requestAnimationFrame(waitForRenderableFrame);
			};

			videoReadyRafRef.current = requestAnimationFrame(waitForRenderableFrame);
		};

		const [resolvedWallpaper, setResolvedWallpaper] = useState<string | null>(null);
		const webcamCssBoxShadow = useMemo(
			() => getWebcamLayoutCssBoxShadow(webcamLayoutPreset),
			[webcamLayoutPreset],
		);
		const aiCutoutVideoEnabled =
			webcamBackgroundMode !== "original" &&
			webcamCutoutBackend === "backgroundremover" &&
			Boolean(webcamAiCutoutVideoPath);
		const effectiveWebcamVideoPath =
			aiCutoutVideoEnabled && webcamAiCutoutVideoPath
				? webcamAiCutoutVideoPath
				: webcamVideoPath;

		useEffect(() => {
			const webcamVideo = webcamVideoRef.current;
			if (!webcamVideo || !effectiveWebcamVideoPath) {
				setWebcamDimensions(null);
				return;
			}

			const handleLoadedMetadata = () => {
				if (webcamVideo.videoWidth > 0 && webcamVideo.videoHeight > 0) {
					setWebcamDimensions({
						width: webcamVideo.videoWidth,
						height: webcamVideo.videoHeight,
					});
				}
			};

			webcamVideo.addEventListener("loadedmetadata", handleLoadedMetadata);
			handleLoadedMetadata();
			return () => {
				webcamVideo.removeEventListener("loadedmetadata", handleLoadedMetadata);
			};
		}, [effectiveWebcamVideoPath]);

		const syncWebcamToPrimaryVideo = useCallback(() => {
			const webcamVideo = webcamVideoRef.current;
			const primaryVideo = videoRef.current;
			if (!webcamVideo || !primaryVideo || !effectiveWebcamVideoPath) {
				return;
			}

			webcamVideo.playbackRate = primaryVideo.playbackRate;

			const driftThreshold = primaryVideo.paused || primaryVideo.ended ? 0.01 : 0.04;
			if (Math.abs(webcamVideo.currentTime - primaryVideo.currentTime) > driftThreshold) {
				webcamVideo.currentTime = primaryVideo.currentTime;
			}

			if (primaryVideo.paused || primaryVideo.ended) {
				webcamVideo.pause();
				return;
			}

			if (webcamVideo.paused) {
				webcamVideo.play().catch(() => {
					// Ignore webcam autoplay restoration failures.
				});
			}
		}, [effectiveWebcamVideoPath]);

		useEffect(() => {
			if (!effectiveWebcamVideoPath) {
				return;
			}

			syncWebcamToPrimaryVideo();
		}, [
			currentTime,
			isPlaying,
			speedRegions,
			syncWebcamToPrimaryVideo,
			effectiveWebcamVideoPath,
		]);

		useEffect(() => {
			if (!isPlaying || !effectiveWebcamVideoPath) {
				return;
			}

			let animationFrameId: number | null = null;

			const tick = () => {
				syncWebcamToPrimaryVideo();
				animationFrameId = requestAnimationFrame(tick);
			};

			tick();

			return () => {
				if (animationFrameId !== null) {
					cancelAnimationFrame(animationFrameId);
				}
			};
		}, [isPlaying, syncWebcamToPrimaryVideo, effectiveWebcamVideoPath]);

		useEffect(() => {
			const webcamVideo = webcamVideoRef.current;
			if (!webcamVideo || !effectiveWebcamVideoPath) {
				return;
			}

			webcamVideo.pause();
			webcamVideo.currentTime = 0;
		}, [effectiveWebcamVideoPath]);

		useEffect(() => {
			if (!aiCutoutVideoEnabled || !webcamVideoPath) {
				return;
			}

			const originalWebcamVideo = webcamOriginalVideoRef.current;
			if (!originalWebcamVideo) {
				return;
			}

			syncTrackToPrimaryVideo(originalWebcamVideo);
		}, [
			aiCutoutVideoEnabled,
			currentTime,
			isPlaying,
			speedRegions,
			syncTrackToPrimaryVideo,
			webcamVideoPath,
		]);

		useEffect(() => {
			const originalWebcamVideo = webcamOriginalVideoRef.current;
			if (!originalWebcamVideo) {
				return;
			}

			originalWebcamVideo.pause();
			originalWebcamVideo.currentTime = 0;
		}, [aiCutoutVideoEnabled, webcamVideoPath]);

		useEffect(() => {
			const webcamBackgroundVideo = webcamBackgroundVideoRef.current;
			if (
				!webcamBackgroundVideo ||
				!webcamBackgroundVideoPath ||
				!isWebcamBackgroundVideoEnabled(webcamBackgroundMode)
			) {
				return;
			}

			syncTrackToPrimaryVideo(webcamBackgroundVideo);
		}, [
			currentTime,
			isPlaying,
			speedRegions,
			syncTrackToPrimaryVideo,
			webcamBackgroundMode,
			webcamBackgroundVideoPath,
		]);

		useEffect(() => {
			if (
				!isPlaying ||
				!webcamBackgroundVideoPath ||
				!isWebcamBackgroundVideoEnabled(webcamBackgroundMode)
			) {
				return;
			}

			let animationFrameId: number | null = null;

			const tick = () => {
				syncTrackToPrimaryVideo(webcamBackgroundVideoRef.current);
				animationFrameId = requestAnimationFrame(tick);
			};

			tick();

			return () => {
				if (animationFrameId !== null) {
					cancelAnimationFrame(animationFrameId);
				}
			};
		}, [
			isPlaying,
			syncTrackToPrimaryVideo,
			webcamBackgroundMode,
			webcamBackgroundVideoPath,
		]);

		useEffect(() => {
			const webcamBackgroundVideo = webcamBackgroundVideoRef.current;
			if (!webcamBackgroundVideo) {
				return;
			}

			webcamBackgroundVideo.pause();
			webcamBackgroundVideo.currentTime = 0;
		}, [webcamBackgroundVideoPath]);

		useEffect(() => {
			lastAudioMixUpdateRef.current = null;
			duckingGainRef.current = 1;
			updatePreviewAudioMix();
		}, [micAudioMix, systemAudioMix, audioDucking, updatePreviewAudioMix]);

		useEffect(() => {
			const micAudio = micAudioRef.current;
			const systemAudio = systemAudioRef.current;

			if (micAudio) {
				syncTrackToPrimaryVideo(micAudio);
			}
			if (systemAudio) {
				syncTrackToPrimaryVideo(systemAudio);
			}
			updatePreviewAudioMix();
		}, [
			currentTime,
			isPlaying,
			speedRegions,
			micAudioPath,
			systemAudioPath,
			syncTrackToPrimaryVideo,
			updatePreviewAudioMix,
		]);

		useEffect(() => {
			if (!isPlaying || (!micAudioPath && !systemAudioPath)) {
				if (audioMixAnimationRef.current !== null) {
					cancelAnimationFrame(audioMixAnimationRef.current);
					audioMixAnimationRef.current = null;
				}
				return;
			}

			let cancelled = false;

			const tick = async () => {
				if (cancelled) {
					return;
				}
				await ensurePreviewAudioGraph();
				syncTrackToPrimaryVideo(micAudioRef.current);
				syncTrackToPrimaryVideo(systemAudioRef.current);
				updatePreviewAudioMix();
				audioMixAnimationRef.current = requestAnimationFrame(() => {
					void tick();
				});
			};

			void tick();

			return () => {
				cancelled = true;
				if (audioMixAnimationRef.current !== null) {
					cancelAnimationFrame(audioMixAnimationRef.current);
					audioMixAnimationRef.current = null;
				}
			};
		}, [
			ensurePreviewAudioGraph,
			isPlaying,
			micAudioPath,
			systemAudioPath,
			syncTrackToPrimaryVideo,
			updatePreviewAudioMix,
		]);

		useEffect(() => {
			const micAudio = micAudioRef.current;
			const systemAudio = systemAudioRef.current;
			if (micAudio) {
				micAudio.pause();
				micAudio.currentTime = 0;
			}
			if (systemAudio) {
				systemAudio.pause();
				systemAudio.currentTime = 0;
			}
			duckingGainRef.current = 1;
			lastAudioMixUpdateRef.current = null;
		}, [micAudioPath, systemAudioPath]);

		useEffect(() => {
			if (micAudioPath || systemAudioPath) {
				return;
			}
			const context = audioContextRef.current;
			audioContextRef.current = null;
			micGainNodeRef.current = null;
			systemGainNodeRef.current = null;
			micAnalyserRef.current = null;
			if (context) {
				void context.close().catch(() => undefined);
			}
		}, [micAudioPath, systemAudioPath]);

		const webcamCutoutEnabled = isWebcamCutoutEnabled(webcamBackgroundMode);
		const webcamBackgroundBlurEnabled = isWebcamBackgroundBlurEnabled(webcamBackgroundMode);
		const webcamBackgroundImageEnabled = isWebcamBackgroundImageEnabled(webcamBackgroundMode);
		const webcamBackgroundVideoEnabled = isWebcamBackgroundVideoEnabled(webcamBackgroundMode);
		const webcamNoiseReductionEnabled =
			!aiCutoutVideoEnabled && isWebcamNoiseReductionEnabled(webcamNoiseReduction);
		const webcamNoiseReductionStrength = resolveWebcamNoiseReductionStrength(webcamNoiseReduction);
		const webcamProcessingEnabled =
			webcamNoiseReductionEnabled ||
			(webcamCutoutEnabled &&
				(!aiCutoutVideoEnabled ||
					webcamBackgroundBlurEnabled ||
					webcamBackgroundImageEnabled ||
					webcamBackgroundVideoEnabled));

		const renderWebcamCutout = useCallback(async () => {
			if (!webcamProcessingEnabled) {
				return;
			}

			const webcamVideo = webcamVideoRef.current;
			const originalBackdropVideo = webcamOriginalVideoRef.current ?? webcamVideoRef.current;
			const webcamCanvas = webcamCanvasRef.current;
			const layout = webcamLayout;
			if (!webcamVideo || !webcamCanvas || !layout || !webcamVideoPath) {
				return;
			}

			if (webcamVideo.readyState < 2 || webcamVideo.videoWidth <= 0 || webcamVideo.videoHeight <= 0) {
				return;
			}
			if (
				aiCutoutVideoEnabled &&
				webcamBackgroundBlurEnabled &&
				(!originalBackdropVideo ||
					originalBackdropVideo.readyState < 2 ||
					originalBackdropVideo.videoWidth <= 0 ||
					originalBackdropVideo.videoHeight <= 0)
			) {
				return;
			}

			if (webcamCutoutRenderInFlightRef.current) {
				webcamCutoutRenderPendingRef.current = true;
				return;
			}

			webcamCutoutRenderInFlightRef.current = true;
			try {
				const dpr = window.devicePixelRatio || 1;
				const targetWidth = Math.max(1, Math.round(layout.width * dpr));
				const targetHeight = Math.max(1, Math.round(layout.height * dpr));

				if (webcamCanvas.width !== targetWidth) {
					webcamCanvas.width = targetWidth;
				}
				if (webcamCanvas.height !== targetHeight) {
					webcamCanvas.height = targetHeight;
				}

				const sourceCrop = resolveWebcamSourceCrop({
					sourceWidth: webcamVideo.videoWidth,
					sourceHeight: webcamVideo.videoHeight,
					targetWidth,
					targetHeight,
					layoutPreset: webcamLayoutPreset,
					webcamScale,
					contentPosition: webcamContentPosition,
				});

				const timestampMs = Math.max(0, Math.round(webcamVideo.currentTime * 1000));
				let processedSource: CanvasImageSource = webcamVideo;
				let processedSourceCrop:
					| {
							x: number;
							y: number;
							width: number;
							height: number;
					  }
					| undefined = sourceCrop;

				if (webcamNoiseReductionEnabled) {
					const denoiseCanvas =
						webcamDenoiseCanvasRef.current ??
						(webcamDenoiseCanvasRef.current = document.createElement("canvas"));
					if (denoiseCanvas.width !== targetWidth) {
						denoiseCanvas.width = targetWidth;
					}
					if (denoiseCanvas.height !== targetHeight) {
						denoiseCanvas.height = targetHeight;
					}

					const denoiseRenderer =
						webcamDenoiseRendererRef.current ??
						(webcamDenoiseRendererRef.current = new WebcamDenoiseRenderer());
					await denoiseRenderer.render({
						source: webcamVideo,
						targetCanvas: denoiseCanvas,
						timestampMs,
						sourceCrop,
						noiseReduction: webcamNoiseReductionStrength * 100,
					});
					processedSource = denoiseCanvas;
					processedSourceCrop = undefined;
				}

				if (webcamCutoutEnabled) {
					if (aiCutoutVideoEnabled) {
						const ctx = webcamCanvas.getContext("2d");
						if (!ctx) {
							return;
						}
						ctx.imageSmoothingEnabled = true;
						ctx.imageSmoothingQuality = "high";
						ctx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);

						if (webcamBackgroundImageEnabled || webcamBackgroundVideoEnabled) {
							drawCanvasImageCover({
								ctx,
								image: webcamBackgroundVideoEnabled
									? webcamBackgroundVideoRef.current
									: webcamBackgroundImageRef.current,
								x: 0,
								y: 0,
								width: targetWidth,
								height: targetHeight,
							});
						} else if (webcamBackgroundBlurEnabled) {
							drawBlurredCanvasSourceRect({
								ctx,
								source: originalBackdropVideo,
								sourceCrop,
								x: 0,
								y: 0,
								width: targetWidth,
								height: targetHeight,
								blurPx: resolveWebcamBackdropBlurStrength(webcamCutoutBlurStrength),
							});
						}

						drawCanvasSourceRect({
							ctx,
							source: processedSource,
							sourceCrop: processedSourceCrop,
							x: 0,
							y: 0,
							width: targetWidth,
							height: targetHeight,
						});
						return;
					}

					const renderer =
						webcamCutoutRendererRef.current ??
						(webcamCutoutRendererRef.current = new WebcamCutoutRenderer());
					const cutoutCanvas =
						webcamBackgroundBlurEnabled ||
						webcamBackgroundImageEnabled ||
						webcamBackgroundVideoEnabled
							? webcamCutoutCompositeCanvasRef.current ??
								(webcamCutoutCompositeCanvasRef.current = document.createElement("canvas"))
							: webcamCanvas;
					if (cutoutCanvas.width !== targetWidth) {
						cutoutCanvas.width = targetWidth;
					}
					if (cutoutCanvas.height !== targetHeight) {
						cutoutCanvas.height = targetHeight;
					}

					await renderer.render({
						source: processedSource,
						targetCanvas: cutoutCanvas,
						timestampMs,
						segmentationModelPath: webcamSegmentationModelPath,
						sourceCrop: processedSourceCrop,
						threshold: webcamCutoutThreshold,
						feather: webcamCutoutFeather,
						blurStrength: webcamCutoutBlurStrength,
						segmentationQuality: webcamSegmentationQuality,
					});

					if (webcamBackgroundImageEnabled || webcamBackgroundVideoEnabled) {
						const ctx = webcamCanvas.getContext("2d");
						if (!ctx) {
							return;
						}
						ctx.imageSmoothingEnabled = true;
						ctx.imageSmoothingQuality = "high";
						ctx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);
						drawCanvasImageCover({
							ctx,
							image: webcamBackgroundVideoEnabled
								? webcamBackgroundVideoRef.current
								: webcamBackgroundImageRef.current,
							x: 0,
							y: 0,
							width: targetWidth,
							height: targetHeight,
						});
						ctx.drawImage(cutoutCanvas, 0, 0, targetWidth, targetHeight);
					} else if (webcamBackgroundBlurEnabled) {
						const ctx = webcamCanvas.getContext("2d");
						if (!ctx) {
							return;
						}
						ctx.imageSmoothingEnabled = true;
						ctx.imageSmoothingQuality = "high";
						ctx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);
						drawBlurredCanvasSourceRect({
							ctx,
							source: processedSource,
							sourceCrop: processedSourceCrop,
							x: 0,
							y: 0,
							width: targetWidth,
							height: targetHeight,
							blurPx: resolveWebcamBackdropBlurStrength(webcamCutoutBlurStrength),
						});
						ctx.drawImage(cutoutCanvas, 0, 0, targetWidth, targetHeight);
					}
				} else {
					const ctx = webcamCanvas.getContext("2d");
					if (!ctx) {
						return;
					}
					ctx.imageSmoothingEnabled = true;
					ctx.imageSmoothingQuality = "high";
					ctx.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);
					drawCanvasSourceRect({
						ctx,
						source: processedSource,
						sourceCrop: processedSourceCrop,
						x: 0,
						y: 0,
						width: targetWidth,
						height: targetHeight,
					});
				}
			} finally {
				webcamCutoutRenderInFlightRef.current = false;
				if (webcamCutoutRenderPendingRef.current) {
					webcamCutoutRenderPendingRef.current = false;
					queueMicrotask(() => {
						void renderWebcamCutout();
					});
				}
			}
		}, [
			webcamCutoutEnabled,
			aiCutoutVideoEnabled,
			webcamBackgroundImageEnabled,
			webcamBackgroundVideoEnabled,
			webcamLayout,
			webcamLayoutPreset,
			webcamNoiseReductionEnabled,
			webcamNoiseReductionStrength,
			webcamProcessingEnabled,
			webcamBackgroundBlurEnabled,
			webcamContentPosition,
			webcamScale,
			webcamSegmentationModelPath,
			webcamCutoutThreshold,
			webcamCutoutFeather,
			webcamCutoutBlurStrength,
			webcamSegmentationQuality,
			effectiveWebcamVideoPath,
			webcamVideoPath,
		]);

		useEffect(() => {
			renderWebcamCutoutRef.current = renderWebcamCutout;
		}, [renderWebcamCutout]);

		useEffect(() => {
			if (!webcamBackgroundImageEnabled) {
				webcamBackgroundImageRef.current = null;
				void renderWebcamCutoutRef.current?.();
				return;
			}

			webcamBackgroundImageRef.current = null;
			const imageUrl = resolveMediaFileUrl(webcamBackgroundImagePath);
			if (!imageUrl) {
				void renderWebcamCutoutRef.current?.();
				return;
			}

			let cancelled = false;
			const image = new Image();
			image.onload = () => {
				if (cancelled) {
					return;
				}
				webcamBackgroundImageRef.current = image;
				void renderWebcamCutoutRef.current?.();
			};
			image.onerror = () => {
				if (!cancelled) {
					console.warn("Failed to load webcam background image:", imageUrl);
				}
			};
			image.src = imageUrl;

			return () => {
				cancelled = true;
			};
		}, [webcamBackgroundImageEnabled, webcamBackgroundImagePath]);

		useEffect(() => {
			if (!webcamProcessingEnabled || !webcamVideoPath) {
				const webcamCanvas = webcamCanvasRef.current;
				if (webcamCanvas) {
					const ctx = webcamCanvas.getContext("2d");
					ctx?.clearRect(0, 0, webcamCanvas.width, webcamCanvas.height);
				}
				return;
			}

			void renderWebcamCutout();
		}, [currentTime, renderWebcamCutout, webcamProcessingEnabled, webcamVideoPath, webcamLayout]);

		useEffect(() => {
			if (!webcamProcessingEnabled || !isPlaying || !webcamVideoPath) {
				if (webcamCutoutAnimationRef.current !== null) {
					cancelAnimationFrame(webcamCutoutAnimationRef.current);
					webcamCutoutAnimationRef.current = null;
				}
				return;
			}

			const tick = () => {
				void renderWebcamCutout();
				webcamCutoutAnimationRef.current = requestAnimationFrame(tick);
			};

			webcamCutoutAnimationRef.current = requestAnimationFrame(tick);

			return () => {
				if (webcamCutoutAnimationRef.current !== null) {
					cancelAnimationFrame(webcamCutoutAnimationRef.current);
					webcamCutoutAnimationRef.current = null;
				}
			};
		}, [isPlaying, renderWebcamCutout, webcamProcessingEnabled, effectiveWebcamVideoPath]);

		useEffect(() => {
			webcamDenoiseRendererRef.current?.reset();
			webcamCutoutRendererRef.current?.dispose();
			webcamCutoutRendererRef.current = null;
		}, [
			webcamNoiseReductionEnabled,
			webcamNoiseReductionStrength,
			webcamCutoutEnabled,
			aiCutoutVideoEnabled,
			effectiveWebcamVideoPath,
			webcamSegmentationModelPath,
		]);

		useEffect(() => {
			let mounted = true;
			(async () => {
				try {
					if (!wallpaper || isBackgroundDisabled(wallpaper)) {
						if (mounted) setResolvedWallpaper(NO_BACKGROUND_WALLPAPER);
						return;
					}

					if (
						wallpaper.startsWith("#") ||
						wallpaper.startsWith("linear-gradient") ||
						wallpaper.startsWith("radial-gradient")
					) {
						if (mounted) setResolvedWallpaper(wallpaper);
						return;
					}

					// If it's a data URL (custom uploaded image), use as-is
					if (wallpaper.startsWith("data:")) {
						if (mounted) setResolvedWallpaper(wallpaper);
						return;
					}

					// If it's an absolute web/http or file path, use as-is
					if (
						wallpaper.startsWith("http") ||
						wallpaper.startsWith("file://") ||
						wallpaper.startsWith("/")
					) {
						// If it's an absolute server path (starts with '/'), resolve via getAssetPath as well
						if (wallpaper.startsWith("/")) {
							const rel = wallpaper.replace(/^\//, "");
							const p = await getAssetPath(rel);
							if (mounted) setResolvedWallpaper(p);
							return;
						}
						if (mounted) setResolvedWallpaper(wallpaper);
						return;
					}
					const p = await getAssetPath(wallpaper.replace(/^\//, ""));
					if (mounted) setResolvedWallpaper(p);
				} catch (_err) {
					if (mounted) {
						setResolvedWallpaper(
							wallpaper && !isBackgroundDisabled(wallpaper)
								? wallpaper
								: NO_BACKGROUND_WALLPAPER,
						);
					}
				}
			})();
			return () => {
				mounted = false;
			};
		}, [wallpaper]);

		useEffect(() => {
			return () => {
				if (videoReadyRafRef.current) {
					cancelAnimationFrame(videoReadyRafRef.current);
					videoReadyRafRef.current = null;
				}
				if (webcamCutoutAnimationRef.current !== null) {
					cancelAnimationFrame(webcamCutoutAnimationRef.current);
					webcamCutoutAnimationRef.current = null;
				}
				webcamCutoutRendererRef.current?.dispose();
				webcamCutoutRendererRef.current = null;
				webcamDenoiseRendererRef.current?.dispose();
				webcamDenoiseRendererRef.current = null;
				webcamDenoiseCanvasRef.current = null;
				webcamCutoutCompositeCanvasRef.current = null;
				webcamBackgroundImageRef.current = null;
				if (audioMixAnimationRef.current !== null) {
					cancelAnimationFrame(audioMixAnimationRef.current);
					audioMixAnimationRef.current = null;
				}
				const audioContext = audioContextRef.current;
				audioContextRef.current = null;
				micGainNodeRef.current = null;
				systemGainNodeRef.current = null;
				micAnalyserRef.current = null;
				if (audioContext) {
					void audioContext.close().catch(() => undefined);
				}
			};
		}, []);

		const backgroundDisabled = isBackgroundDisabled(resolvedWallpaper);
		const safeZoneDefinition = resolveSafeZoneDefinition(safeZonePreset);
		const nativeAspectIsPortrait =
			(lockedVideoDimensionsRef.current?.height ?? 0) > (lockedVideoDimensionsRef.current?.width ?? 0);
		const showSafeZones =
			Boolean(safeZoneDefinition) &&
			(aspectRatio === "native" ? nativeAspectIsPortrait : isPortraitAspectRatio(aspectRatio));
		const isImageUrl = Boolean(
			resolvedWallpaper &&
				!backgroundDisabled &&
				(resolvedWallpaper.startsWith("file://") ||
					resolvedWallpaper.startsWith("http") ||
					resolvedWallpaper.startsWith("/") ||
					resolvedWallpaper.startsWith("data:")),
		);
		const backgroundStyle = isImageUrl
			? { backgroundImage: `url(${resolvedWallpaper || ""})` }
			: backgroundDisabled
				? {}
				: { background: resolvedWallpaper || "" };

		return (
			<div
				className="relative rounded-sm overflow-hidden"
				style={{
					width: "100%",
					aspectRatio: formatAspectRatioForCSS(
						aspectRatio,
						aspectRatio === "native"
							? getNativeAspectRatioValue(
									lockedVideoDimensionsRef.current?.width || 1920,
									lockedVideoDimensionsRef.current?.height || 1080,
									cropRegion,
								)
							: undefined,
					),
				}}
			>
				{/* Background layer - always render as DOM element with blur */}
				{!backgroundDisabled && (
					<div
						className="absolute inset-0 bg-cover bg-center"
						style={{
							...backgroundStyle,
							filter: showBlur ? "blur(2px)" : "none",
						}}
					/>
				)}
				<div
					ref={containerRef}
					className="absolute inset-0"
					style={{
						filter:
							showShadow && shadowIntensity > 0
								? `drop-shadow(0 ${shadowIntensity * 12}px ${shadowIntensity * 48}px rgba(0,0,0,${shadowIntensity * 0.7})) drop-shadow(0 ${shadowIntensity * 4}px ${shadowIntensity * 16}px rgba(0,0,0,${shadowIntensity * 0.5})) drop-shadow(0 ${shadowIntensity * 2}px ${shadowIntensity * 8}px rgba(0,0,0,${shadowIntensity * 0.3}))`
								: "none",
					}}
				/>
				{pixiReady && videoReady && (
					<div
						ref={spotlightRef}
						className="absolute inset-0"
						style={{ display: "none", pointerEvents: "none", zIndex: 18 }}
					/>
				)}
				{webcamVideoPath &&
					(() => {
						const clipPath = getCssClipPath(webcamLayout?.maskShape ?? "rectangle");
						const useClipPath = !!clipPath;
						return (
							<div
								className="absolute"
								style={{
									left: webcamLayout?.x ?? 0,
									top: webcamLayout?.y ?? 0,
									width: webcamLayout?.width ?? 0,
									height: webcamLayout?.height ?? 0,
									zIndex: 20,
									opacity: webcamLayout ? 1 : 0,
									filter:
										useClipPath && webcamCssBoxShadow !== "none"
											? `drop-shadow(${webcamCssBoxShadow})`
											: undefined,
								}}
								onPointerDown={handleWebcamPointerDown}
								onPointerMove={handleWebcamPointerMove}
								onPointerUp={handleWebcamPointerUp}
								onPointerLeave={handleWebcamPointerUp}
							>
								<video
									ref={webcamVideoRef}
									src={effectiveWebcamVideoPath}
									className="w-full h-full object-cover pointer-events-none"
									style={{
										borderRadius: useClipPath ? 0 : (webcamLayout?.borderRadius ?? 0),
										clipPath: clipPath ?? undefined,
										boxShadow: useClipPath ? "none" : webcamCssBoxShadow,
										backgroundColor: "transparent",
										opacity: webcamProcessingEnabled ? 0 : 1,
									}}
									muted
									preload="metadata"
									playsInline
								/>
								{aiCutoutVideoEnabled && (
									<video
										ref={webcamOriginalVideoRef}
										src={webcamVideoPath}
										className="hidden"
										muted
										preload="metadata"
										playsInline
									/>
								)}
								{webcamProcessingEnabled && (
									<canvas
										ref={webcamCanvasRef}
										className="absolute inset-0 pointer-events-none"
										style={{
											width: "100%",
											height: "100%",
											borderRadius: useClipPath ? 0 : (webcamLayout?.borderRadius ?? 0),
											clipPath: clipPath ?? undefined,
											boxShadow: useClipPath ? "none" : webcamCssBoxShadow,
											backgroundColor: "transparent",
										}}
									/>
								)}
							</div>
						);
					})()}
				{screenPanLayout && (
					<div
						className="absolute"
						style={{
							left: screenPanLayout.rect.x,
							top: screenPanLayout.rect.y,
							width: screenPanLayout.rect.width,
							height: screenPanLayout.rect.height,
							zIndex: 15,
							cursor: isDraggingScreenRef.current ? "grabbing" : "grab",
						}}
						onPointerDown={handleScreenPanPointerDown}
						onPointerMove={handleScreenPanPointerMove}
						onPointerUp={handleScreenPanPointerUp}
						onPointerLeave={handleScreenPanPointerUp}
					/>
				)}
				{/* Only render overlay after PIXI and video are fully initialized */}
				{pixiReady && videoReady && (
					<div
						ref={overlayRef}
						className="absolute inset-0 select-none"
						style={{ pointerEvents: "none", zIndex: 30 }}
						onPointerDown={handleOverlayPointerDown}
						onPointerMove={handleOverlayPointerMove}
						onPointerUp={handleOverlayPointerUp}
						onPointerLeave={handleOverlayPointerLeave}
					>
						<div
							ref={focusIndicatorRef}
							className="absolute rounded-md border border-[#34B27B]/80 bg-[#34B27B]/20 shadow-[0_0_0_1px_rgba(52,178,123,0.35)]"
							style={{ display: "none", pointerEvents: "none" }}
						/>
						{showSafeZones && safeZoneDefinition && (
							<SafeZoneOverlay
								label={safeZoneDefinition.label}
								insets={safeZoneDefinition.insets}
							/>
						)}
						{(() => {
							const filtered = (annotationRegions || []).filter((annotation) => {
								if (typeof annotation.startMs !== "number" || typeof annotation.endMs !== "number")
									return false;

								if (annotation.id === selectedAnnotationId) return true;

								const timeMs = Math.round(currentTime * 1000);
								return timeMs >= annotation.startMs && timeMs <= annotation.endMs;
							});

							// Sort by z-index (lowest to highest) so higher z-index renders on top
							const sorted = [...filtered].sort((a, b) => a.zIndex - b.zIndex);

							// Handle click-through cycling: when clicking same annotation, cycle to next
							const handleAnnotationClick = (clickedId: string) => {
								if (!onSelectAnnotation) return;

								// If clicking on already selected annotation and there are multiple overlapping
								if (clickedId === selectedAnnotationId && sorted.length > 1) {
									// Find current index and cycle to next
									const currentIndex = sorted.findIndex((a) => a.id === clickedId);
									const nextIndex = (currentIndex + 1) % sorted.length;
									onSelectAnnotation(sorted[nextIndex].id);
								} else {
									// First click or clicking different annotation
									onSelectAnnotation(clickedId);
								}
							};

							return sorted.map((annotation) => (
								<AnnotationOverlay
									key={annotation.id}
									annotation={annotation}
									isSelected={annotation.id === selectedAnnotationId}
									containerWidth={overlayRef.current?.clientWidth || 800}
									containerHeight={overlayRef.current?.clientHeight || 600}
									currentTimeMs={Math.round(currentTime * 1000)}
									onPositionChange={(id, position) => onAnnotationPositionChange?.(id, position)}
									onSizeChange={(id, size) => onAnnotationSizeChange?.(id, size)}
									onClick={handleAnnotationClick}
									zIndex={annotation.zIndex}
									isSelectedBoost={annotation.id === selectedAnnotationId}
								/>
							));
						})()}
					</div>
				)}
				{micAudioPath && (
					<audio
						ref={micAudioRef}
						src={micAudioPath}
						className="hidden"
						preload="metadata"
						playsInline
					/>
				)}
				{systemAudioPath && (
					<audio
						ref={systemAudioRef}
						src={systemAudioPath}
						className="hidden"
						preload="metadata"
						playsInline
					/>
				)}
				{webcamBackgroundVideoEnabled && webcamBackgroundVideoPath && (
					<video
						ref={webcamBackgroundVideoRef}
						src={resolveMediaFileUrl(webcamBackgroundVideoPath) || undefined}
						className="hidden"
						preload="auto"
						playsInline
						muted
						onLoadedData={() => {
							void renderWebcamCutoutRef.current?.();
						}}
					/>
				)}
				<video
					ref={videoRef}
					src={videoPath}
					className="hidden"
					preload="metadata"
					playsInline
					muted={Boolean(micAudioPath || systemAudioPath)}
					onLoadedMetadata={handleLoadedMetadata}
					onDurationChange={(e) => {
						onDurationChange(e.currentTarget.duration);
					}}
					onError={() => onError("Failed to load video")}
				/>
			</div>
		);
	},
);

VideoPlayback.displayName = "VideoPlayback";

export default VideoPlayback;

function SafeZoneOverlay({
	label,
	insets,
}: {
	label: string;
	insets: { top: number; right: number; bottom: number; left: number };
}) {
	const safeWidth = Math.max(0, 1 - insets.left - insets.right);
	const safeHeight = Math.max(0, 1 - insets.top - insets.bottom);

	return (
		<div className="absolute inset-0 pointer-events-none z-[24]">
			{insets.top > 0 && (
				<div
					className="absolute left-0 right-0 top-0 bg-black/25 border-b border-dashed border-white/10"
					style={{ height: `${insets.top * 100}%` }}
				/>
			)}
			{insets.bottom > 0 && (
				<div
					className="absolute left-0 right-0 bottom-0 bg-black/25 border-t border-dashed border-white/10"
					style={{ height: `${insets.bottom * 100}%` }}
				/>
			)}
			{insets.left > 0 && (
				<div
					className="absolute left-0 top-0 bottom-0 bg-black/20 border-r border-dashed border-white/10"
					style={{ width: `${insets.left * 100}%` }}
				/>
			)}
			{insets.right > 0 && (
				<div
					className="absolute right-0 top-0 bottom-0 bg-black/20 border-l border-dashed border-white/10"
					style={{ width: `${insets.right * 100}%` }}
				/>
			)}
			<div
				className="absolute rounded-xl border border-dashed border-white/45 shadow-[0_0_0_1px_rgba(0,0,0,0.25)]"
				style={{
					left: `${insets.left * 100}%`,
					top: `${insets.top * 100}%`,
					width: `${safeWidth * 100}%`,
					height: `${safeHeight * 100}%`,
				}}
			>
				<div className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-1 text-[10px] font-medium uppercase tracking-[0.18em] text-white/85">
					{label} safe zone
				</div>
			</div>
		</div>
	);
}
