import type { Span } from "dnd-timeline";
import { FolderOpen, Languages, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { toast } from "sonner";
import { useI18n, useScopedT } from "@/contexts/I18nContext";
import { useShortcuts } from "@/contexts/ShortcutsContext";
import { useAudioWaveform } from "@/hooks/useAudioWaveform";
import { INITIAL_EDITOR_STATE, useEditorHistory } from "@/hooks/useEditorHistory";
import { type Locale, SUPPORTED_LOCALES } from "@/i18n/config";
import { getLocaleName } from "@/i18n/loader";
import {
	applyAutoFadeAroundCuts,
	applyFadeInSelection,
	applyFadeOutSelection,
	applyMuteSelection,
} from "@/lib/audioAutomationActions";
import { suggestAudioTrackLoudnessLeveling } from "@/lib/audioLoudness";
import { normalizeAudioDuckingSettings } from "@/lib/audioMixing";
import { extractWhisperAudioWav } from "@/lib/audioExtraction";
import type {
	BackgroundRemoverDiagnostics,
	BackgroundRemoverInstallProgress,
} from "@/lib/backgroundRemover";
import {
	calculateOutputDimensions,
	type ExportFormat,
	type ExportProgress,
	type ExportQuality,
	type ExportSettings,
	GIF_SIZE_PRESETS,
	GifExporter,
	type GifFrameRate,
	type GifSizePreset,
	VideoExporter,
} from "@/lib/exporter";
import { computeFrameStepTime } from "@/lib/frameStep";
import { hasRecordingPlugin } from "@/lib/recordingPlugins";
import type { ProjectMedia, RecordingSession } from "@/lib/recordingSession";
import { getCtaTemplateDefinition, type CtaTemplateId } from "@/lib/ctaTemplates";
import { buildSessionPresetEditorDefaults } from "@/lib/sessionPresets";
import { detectSilenceRegions } from "@/lib/silenceDetection";
import { matchesShortcut } from "@/lib/shortcuts";
import {
	applySubtitleStylePreset,
	applySubtitleTermReplacements,
	buildSubtitleAnnotations,
	cleanupSubtitlePunctuation,
	isGeneratedSubtitleAnnotation,
	isNonSpeechWhisperLabel,
	mergeShortSubtitleAnnotations,
	replaceGeneratedSubtitleAnnotations,
	splitLongSubtitleAnnotations,
	type SubtitleStylePresetId,
} from "@/lib/subtitles";
import {
	buildSubtitleTimingOverlayDraft,
	getSubtitleTimingOverlayTemplateDefinition,
	type SubtitleTimingOverlayTemplateId,
} from "@/lib/subtitleTimingOverlays";
import { loadUserPreferences, saveUserPreferences } from "@/lib/userPreferences";
import {
	createAudioPluginInstanceFromVst3Descriptor,
	mergeVst3PluginDescriptors,
} from "@/lib/vst3";
import { NO_BACKGROUND_WALLPAPER } from "@/lib/background";
import {
	getAspectRatioValue,
	getNativeAspectRatioValue,
	isPortraitAspectRatio,
} from "@/utils/aspectRatioUtils";
import { ExportDialog } from "./ExportDialog";
import PlaybackControls from "./PlaybackControls";
import {
	createProjectData,
	createProjectSnapshot,
	deriveNextId,
	fromFileUrl,
	hasProjectUnsavedChanges,
	normalizeProjectEditor,
	resolveProjectMedia,
	toFileUrl,
	validateProjectData,
} from "./projectPersistence";
import { SettingsPanel } from "./SettingsPanel";
import TimelineEditor from "./timeline/TimelineEditor";
import { generateAutoZoomSuggestions } from "./timeline/autoZoomSuggestions";
import {
	type AnnotationRegion,
	type AudioAutomationPoint,
	type AudioTrackId,
	type CursorTelemetryPoint,
	clampPlaybackSpeed,
	clampFocusToDepth,
	DEFAULT_ANNOTATION_POSITION,
	DEFAULT_ANNOTATION_SIZE,
	DEFAULT_ANNOTATION_STYLE,
	DEFAULT_FIGURE_DATA,
	DEFAULT_PLAYBACK_SPEED,
	DEFAULT_ZOOM_DEPTH,
	type FigureData,
	type PlaybackSpeed,
	type SpeedRegion,
	type TrimRegion,
	type Vst3PluginDescriptor,
	type ZoomDepth,
	type ZoomFocus,
	type ZoomFocusMode,
	type ZoomRegion,
} from "./types";
import VideoPlayback, { VideoPlaybackRef } from "./VideoPlayback";

export default function VideoEditor() {
	const {
		state: editorState,
		pushState,
		updateState,
		commitState,
		resetState,
		undo,
		redo,
	} = useEditorHistory(INITIAL_EDITOR_STATE);

	const {
		zoomRegions,
		trimRegions,
		speedRegions,
		annotationRegions,
		cropRegion,
		shadowIntensity,
		showBlur,
		mouseSpotlightEnabled,
		motionBlurAmount,
		borderRadius,
		padding,
		screenFramingMode,
		screenPosition,
		safeZonePreset,
		aspectRatio,
		webcamLayoutPreset,
		webcamBackgroundMode,
		webcamCutoutBackend,
		webcamBackgroundImagePath,
		webcamBackgroundVideoPath,
		webcamAiCutoutVideoPath,
		webcamSegmentationModelPath,
		webcamMaskShape,
		webcamPosition,
		webcamContentPosition,
		webcamScale,
		webcamNoiseReduction,
		webcamCutoutThreshold,
		webcamCutoutFeather,
		webcamCutoutBlurStrength,
		webcamSegmentationQuality,
		webcamStackPosition,
		micAudio,
		systemAudio,
		audioDucking,
	} = editorState;
	const effectiveWallpaper = NO_BACKGROUND_WALLPAPER;

	// ── Non-undoable state
	const [videoPath, setVideoPath] = useState<string | null>(null);
	const [videoSourcePath, setVideoSourcePath] = useState<string | null>(null);
	const [webcamVideoPath, setWebcamVideoPath] = useState<string | null>(null);
	const [webcamVideoSourcePath, setWebcamVideoSourcePath] = useState<string | null>(null);
	const [micAudioPath, setMicAudioPath] = useState<string | null>(null);
	const [micAudioSourcePath, setMicAudioSourcePath] = useState<string | null>(null);
	const [systemAudioPath, setSystemAudioPath] = useState<string | null>(null);
	const [systemAudioSourcePath, setSystemAudioSourcePath] = useState<string | null>(null);
	const [currentProjectPath, setCurrentProjectPath] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [isPlaying, setIsPlaying] = useState(false);
	const [currentTime, setCurrentTime] = useState(0);
	const [duration, setDuration] = useState(0);
	const currentTimeRef = useRef(currentTime);
	currentTimeRef.current = currentTime;
	const durationRef = useRef(duration);
	durationRef.current = duration;
	const [cursorTelemetry, setCursorTelemetry] = useState<CursorTelemetryPoint[]>([]);
	const [selectedZoomId, setSelectedZoomId] = useState<string | null>(null);
	const [selectedTrimId, setSelectedTrimId] = useState<string | null>(null);
	const [selectedSpeedId, setSelectedSpeedId] = useState<string | null>(null);
	const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
	const [selectedAudioTrackId, setSelectedAudioTrackId] = useState<AudioTrackId | null>(null);
	const [isExporting, setIsExporting] = useState(false);
	const [exportProgress, setExportProgress] = useState<ExportProgress | null>(null);
	const [exportError, setExportError] = useState<string | null>(null);
	const [showExportDialog, setShowExportDialog] = useState(false);
	const [exportQuality, setExportQuality] = useState<ExportQuality>("good");
	const [exportFormat, setExportFormat] = useState<ExportFormat>("mp4");
	const [gifFrameRate, setGifFrameRate] = useState<GifFrameRate>(15);
	const [gifLoop, setGifLoop] = useState(true);
	const [gifSizePreset, setGifSizePreset] = useState<GifSizePreset>("medium");
	const [whisperModelPath, setWhisperModelPath] = useState<string | null>(null);
	const [isGeneratingSubtitles, setIsGeneratingSubtitles] = useState(false);
	const [backgroundRemoverDiagnostics, setBackgroundRemoverDiagnostics] =
		useState<BackgroundRemoverDiagnostics | null>(null);
	const [isLoadingBackgroundRemoverDiagnostics, setIsLoadingBackgroundRemoverDiagnostics] =
		useState(false);
	const [backgroundRemoverInstallProgress, setBackgroundRemoverInstallProgress] =
		useState<BackgroundRemoverInstallProgress | null>(null);
	const micWaveformState = useAudioWaveform(micAudioSourcePath);
	const systemWaveformState = useAudioWaveform(systemAudioSourcePath);
	const micSilenceRegions = useMemo(
		() => detectSilenceRegions(micWaveformState.data),
		[micWaveformState.data],
	);
	const systemSilenceRegions = useMemo(
		() => detectSilenceRegions(systemWaveformState.data),
		[systemWaveformState.data],
	);
	const micLoudnessSuggestion = useMemo(
		() => suggestAudioTrackLoudnessLeveling("mic", micAudio.baseGain, micWaveformState.data),
		[micAudio.baseGain, micWaveformState.data],
	);
	const systemLoudnessSuggestion = useMemo(
		() =>
			suggestAudioTrackLoudnessLeveling(
				"system",
				systemAudio.baseGain,
				systemWaveformState.data,
			),
		[systemAudio.baseGain, systemWaveformState.data],
	);
	const [availableVst3Plugins, setAvailableVst3Plugins] = useState<Vst3PluginDescriptor[]>([]);
	const [selectedAvailableVst3PluginId, setSelectedAvailableVst3PluginId] = useState<string | null>(
		null,
	);
	const [isScanningVst3Plugins, setIsScanningVst3Plugins] = useState(false);
	const [renderedMicVst3AudioSourcePath, setRenderedMicVst3AudioSourcePath] = useState<
		string | null
	>(null);
	const [isRenderingMicVst3Audio, setIsRenderingMicVst3Audio] = useState(false);
	const [micVst3RenderStatusMessage, setMicVst3RenderStatusMessage] = useState<string | null>(
		null,
	);
	const [micVst3RenderError, setMicVst3RenderError] = useState<string | null>(null);
	const [openingMicVst3PluginId, setOpeningMicVst3PluginId] = useState<string | null>(null);
	const [isInstallingBackgroundRemover, setIsInstallingBackgroundRemover] = useState(false);
	const [isGeneratingWebcamAiCutout, setIsGeneratingWebcamAiCutout] = useState(false);
	const [exportedFilePath, setExportedFilePath] = useState<string | null>(null);
	const [lastSavedSnapshot, setLastSavedSnapshot] = useState<string | null>(null);
	const [unsavedExport, setUnsavedExport] = useState<{
		arrayBuffer: ArrayBuffer;
		fileName: string;
		format: string;
	} | null>(null);
	const [isFullscreen, setIsFullscreen] = useState(false);

	const playerContainerRef = useRef<HTMLDivElement>(null);
	const videoPlaybackRef = useRef<VideoPlaybackRef>(null);

	const nextZoomIdRef = useRef(1);
	const nextTrimIdRef = useRef(1);
	const nextSpeedIdRef = useRef(1);

	const { shortcuts, isMac } = useShortcuts();
	const t = useScopedT("editor");
	const ts = useScopedT("settings");
	const { locale, setLocale } = useI18n();

	const nextAnnotationIdRef = useRef(1);
	const nextAnnotationZIndexRef = useRef(1);
	const exporterRef = useRef<VideoExporter | null>(null);
	const micVst3RenderGenerationRef = useRef(0);
	const micVst3RenderSignatureRef = useRef("");
	const micVst3RenderPromiseRef = useRef<Promise<string | null> | null>(null);

	const currentProjectMedia = useMemo<ProjectMedia | null>(() => {
		const screenVideoPath = videoSourcePath ?? (videoPath ? fromFileUrl(videoPath) : null);
		if (!screenVideoPath) {
			return null;
		}

		const webcamSourcePath =
			webcamVideoSourcePath ?? (webcamVideoPath ? fromFileUrl(webcamVideoPath) : null);
		const micSourcePath = micAudioSourcePath ?? (micAudioPath ? fromFileUrl(micAudioPath) : null);
		const systemSourcePath =
			systemAudioSourcePath ?? (systemAudioPath ? fromFileUrl(systemAudioPath) : null);
		return {
			screenVideoPath,
			...(webcamSourcePath ? { webcamVideoPath: webcamSourcePath } : {}),
			...(micSourcePath ? { micAudioPath: micSourcePath } : {}),
			...(systemSourcePath ? { systemAudioPath: systemSourcePath } : {}),
		};
	}, [
		videoPath,
		videoSourcePath,
		webcamVideoPath,
		webcamVideoSourcePath,
		micAudioPath,
		micAudioSourcePath,
		systemAudioPath,
		systemAudioSourcePath,
	]);
	const activeMicVst3Plugins = useMemo(
		() =>
			micAudio.pluginChain.enabled
				? micAudio.pluginChain.plugins.filter((plugin) => plugin.enabled && !plugin.bypassed)
				: [],
		[micAudio.pluginChain.enabled, micAudio.pluginChain.plugins],
	);
	const micVst3InputSourcePath = useMemo(
		() => micAudioSourcePath ?? (micAudioPath ? fromFileUrl(micAudioPath) : null),
		[micAudioPath, micAudioSourcePath],
	);
	const micVst3RenderSignature = useMemo(() => {
		if (!micVst3InputSourcePath || activeMicVst3Plugins.length === 0) {
			return "";
		}

		return JSON.stringify({
			input: micVst3InputSourcePath,
			plugins: activeMicVst3Plugins.map((plugin) => ({
				filePath: plugin.filePath,
				parameters: plugin.parameters.map(({ id, value }) => ({ id, value })),
			})),
		});
	}, [activeMicVst3Plugins, micVst3InputSourcePath]);
	const effectiveMicAudioPath = useMemo(() => {
		if (activeMicVst3Plugins.length > 0 && renderedMicVst3AudioSourcePath) {
			return toFileUrl(renderedMicVst3AudioSourcePath);
		}

		return micAudioPath;
	}, [activeMicVst3Plugins.length, renderedMicVst3AudioSourcePath, micAudioPath]);

	const generatedSubtitleCount = useMemo(
		() =>
			annotationRegions.filter((annotation) => isGeneratedSubtitleAnnotation(annotation.id)).length,
		[annotationRegions],
	);
	const selectedTrimRegion = useMemo(
		() => trimRegions.find((region) => region.id === selectedTrimId) ?? null,
		[trimRegions, selectedTrimId],
	);

	const shouldUseAiWebcamCutout =
		webcamBackgroundMode !== "original" &&
		webcamCutoutBackend === "backgroundremover" &&
		Boolean(webcamAiCutoutVideoPath);
	const effectiveWebcamSourcePath =
		shouldUseAiWebcamCutout && webcamAiCutoutVideoPath
			? webcamAiCutoutVideoPath
			: webcamVideoSourcePath;
	const effectiveWebcamVideoPath =
		effectiveWebcamSourcePath ? toFileUrl(effectiveWebcamSourcePath) : null;
	const exportWebcamVideoPath = shouldUseAiWebcamCutout
		? webcamVideoPath
		: effectiveWebcamVideoPath;
	const exportWebcamAiCutoutVideoPath = shouldUseAiWebcamCutout
		? effectiveWebcamVideoPath
		: null;

	const loadCursorTelemetryForSource = useCallback(async (sourcePath?: string | null) => {
		if (!sourcePath) {
			return [];
		}

		try {
			const result = await window.electronAPI.getCursorTelemetry(sourcePath);
			return result.success ? result.samples : [];
		} catch (telemetryError) {
			console.warn("Unable to load cursor telemetry:", telemetryError);
			return [];
		}
	}, []);

	const buildInitialSessionEditorState = useCallback(
		(session: RecordingSession, telemetry: CursorTelemetryPoint[]) => {
			const basePresetState = {
				...INITIAL_EDITOR_STATE,
				...buildSessionPresetEditorDefaults(session.presetId),
			};

			if (!hasRecordingPlugin(session.plugins ?? [], "mouse") || telemetry.length < 2) {
				return hasRecordingPlugin(session.plugins ?? [], "mouse")
					? {
							...basePresetState,
							mouseSpotlightEnabled: true,
						}
					: basePresetState;
			}

			const mousePluginState = {
				...basePresetState,
				mouseSpotlightEnabled: true,
			};

			const totalMs = Math.max(0, telemetry[telemetry.length - 1]?.timeMs ?? 0);
			if (totalMs <= 0) {
				return mousePluginState;
			}

			const defaultDurationMs = Math.min(Math.max(1000, Math.round(totalMs * 0.05)), totalMs);
			const { suggestions } = generateAutoZoomSuggestions({
				totalMs,
				cursorTelemetry: telemetry,
				defaultDurationMs,
				focusMode: "auto",
			});

			if (suggestions.length === 0) {
				return mousePluginState;
			}

			return {
				...mousePluginState,
				zoomRegions: suggestions.map((suggestion, index) => ({
					id: `zoom-${index + 1}`,
					startMs: suggestion.startMs,
					endMs: suggestion.endMs,
					depth: suggestion.depth,
					focus: suggestion.focus,
					focusMode: suggestion.focusMode,
				})),
			};
		},
		[],
	);

	const applyLoadedProject = useCallback(
		async (candidate: unknown, path?: string | null) => {
			if (!validateProjectData(candidate)) {
				return false;
			}

			const project = candidate;
			const media = resolveProjectMedia(project);
			if (!media) {
				return false;
			}
			const sourcePath = fromFileUrl(media.screenVideoPath);
			const webcamSourcePath = media.webcamVideoPath ? fromFileUrl(media.webcamVideoPath) : null;
			const micSourcePath = media.micAudioPath ? fromFileUrl(media.micAudioPath) : null;
			const systemSourcePath = media.systemAudioPath ? fromFileUrl(media.systemAudioPath) : null;
			const normalizedEditor = normalizeProjectEditor(project.editor);

			try {
				videoPlaybackRef.current?.pause();
			} catch {
				// no-op
			}
			setIsPlaying(false);
			setCurrentTime(0);
			setDuration(0);

			setError(null);
			setVideoSourcePath(sourcePath);
			setVideoPath(toFileUrl(sourcePath));
			setWebcamVideoSourcePath(webcamSourcePath);
			setWebcamVideoPath(webcamSourcePath ? toFileUrl(webcamSourcePath) : null);
			setMicAudioSourcePath(micSourcePath);
			setMicAudioPath(micSourcePath ? toFileUrl(micSourcePath) : null);
			setSystemAudioSourcePath(systemSourcePath);
			setSystemAudioPath(systemSourcePath ? toFileUrl(systemSourcePath) : null);
			setCurrentProjectPath(path ?? null);

			resetState({
				wallpaper: NO_BACKGROUND_WALLPAPER,
				shadowIntensity: normalizedEditor.shadowIntensity,
				showBlur: normalizedEditor.showBlur,
				mouseSpotlightEnabled: normalizedEditor.mouseSpotlightEnabled,
				motionBlurAmount: normalizedEditor.motionBlurAmount,
				borderRadius: normalizedEditor.borderRadius,
				padding: normalizedEditor.padding,
				screenFramingMode: normalizedEditor.screenFramingMode,
				screenPosition: normalizedEditor.screenPosition,
				safeZonePreset: normalizedEditor.safeZonePreset,
				cropRegion: normalizedEditor.cropRegion,
				zoomRegions: normalizedEditor.zoomRegions,
				trimRegions: normalizedEditor.trimRegions,
				speedRegions: normalizedEditor.speedRegions,
				annotationRegions: normalizedEditor.annotationRegions,
				aspectRatio: normalizedEditor.aspectRatio,
				webcamLayoutPreset: normalizedEditor.webcamLayoutPreset,
				webcamBackgroundMode: normalizedEditor.webcamBackgroundMode,
				webcamCutoutBackend: normalizedEditor.webcamCutoutBackend,
				webcamBackgroundImagePath: normalizedEditor.webcamBackgroundImagePath,
				webcamBackgroundVideoPath: normalizedEditor.webcamBackgroundVideoPath,
				webcamAiCutoutVideoPath: normalizedEditor.webcamAiCutoutVideoPath,
				webcamSegmentationModelPath: normalizedEditor.webcamSegmentationModelPath,
				webcamMaskShape: normalizedEditor.webcamMaskShape,
				webcamPosition: normalizedEditor.webcamPosition,
				webcamContentPosition: normalizedEditor.webcamContentPosition,
				webcamScale: normalizedEditor.webcamScale,
				webcamNoiseReduction: normalizedEditor.webcamNoiseReduction,
				webcamCutoutThreshold: normalizedEditor.webcamCutoutThreshold,
				webcamCutoutFeather: normalizedEditor.webcamCutoutFeather,
				webcamCutoutBlurStrength: normalizedEditor.webcamCutoutBlurStrength,
				webcamSegmentationQuality: normalizedEditor.webcamSegmentationQuality,
				webcamStackPosition: normalizedEditor.webcamStackPosition,
				micAudio: normalizedEditor.micAudio,
				systemAudio: normalizedEditor.systemAudio,
				audioDucking: normalizedEditor.audioDucking,
			});
			setExportQuality(normalizedEditor.exportQuality);
			setExportFormat(normalizedEditor.exportFormat);
			setGifFrameRate(normalizedEditor.gifFrameRate);
			setGifLoop(normalizedEditor.gifLoop);
			setGifSizePreset(normalizedEditor.gifSizePreset);

			setSelectedZoomId(null);
			setSelectedTrimId(null);
			setSelectedSpeedId(null);
			setSelectedAnnotationId(null);
			setSelectedAudioTrackId(null);

			nextZoomIdRef.current = deriveNextId(
				"zoom",
				normalizedEditor.zoomRegions.map((region) => region.id),
			);
			nextTrimIdRef.current = deriveNextId(
				"trim",
				normalizedEditor.trimRegions.map((region) => region.id),
			);
			nextSpeedIdRef.current = deriveNextId(
				"speed",
				normalizedEditor.speedRegions.map((region) => region.id),
			);
			nextAnnotationIdRef.current = deriveNextId(
				"annotation",
				normalizedEditor.annotationRegions.map((region) => region.id),
			);
			nextAnnotationZIndexRef.current =
				normalizedEditor.annotationRegions.reduce(
					(max, region) => Math.max(max, region.zIndex),
					0,
				) + 1;

			setLastSavedSnapshot(
				createProjectSnapshot(
					{
						screenVideoPath: sourcePath,
						...(webcamSourcePath ? { webcamVideoPath: webcamSourcePath } : {}),
						...(micSourcePath ? { micAudioPath: micSourcePath } : {}),
						...(systemSourcePath ? { systemAudioPath: systemSourcePath } : {}),
					},
					normalizedEditor,
				),
			);
			return true;
		},
		[resetState],
	);

	const currentProjectSnapshot = useMemo(() => {
		if (!currentProjectMedia) {
			return null;
		}
		return createProjectSnapshot(currentProjectMedia, {
			wallpaper: effectiveWallpaper,
			shadowIntensity,
			showBlur,
			mouseSpotlightEnabled,
			motionBlurAmount,
			borderRadius,
			padding,
			safeZonePreset,
			screenFramingMode,
			screenPosition,
			cropRegion,
			zoomRegions,
			trimRegions,
			speedRegions,
			annotationRegions,
			aspectRatio,
			webcamLayoutPreset,
			webcamBackgroundMode,
			webcamCutoutBackend,
			webcamBackgroundImagePath,
			webcamBackgroundVideoPath,
			webcamAiCutoutVideoPath,
			webcamSegmentationModelPath,
			webcamMaskShape,
			webcamPosition,
			webcamContentPosition,
			webcamScale,
			webcamNoiseReduction,
			webcamCutoutThreshold,
			webcamCutoutFeather,
			webcamCutoutBlurStrength,
			webcamSegmentationQuality,
			webcamStackPosition,
			micAudio,
			systemAudio,
			audioDucking,
			exportQuality,
			exportFormat,
			gifFrameRate,
			gifLoop,
			gifSizePreset,
		});
	}, [
		currentProjectMedia,
		shadowIntensity,
		showBlur,
		mouseSpotlightEnabled,
		motionBlurAmount,
		borderRadius,
		padding,
		screenFramingMode,
		screenPosition,
		safeZonePreset,
		cropRegion,
		zoomRegions,
		trimRegions,
		speedRegions,
		annotationRegions,
		aspectRatio,
		webcamLayoutPreset,
		webcamBackgroundMode,
		webcamCutoutBackend,
		webcamBackgroundImagePath,
		webcamBackgroundVideoPath,
		webcamAiCutoutVideoPath,
		webcamSegmentationModelPath,
		webcamMaskShape,
		webcamPosition,
		webcamContentPosition,
		webcamScale,
		webcamNoiseReduction,
		webcamCutoutThreshold,
		webcamCutoutFeather,
		webcamCutoutBlurStrength,
		webcamSegmentationQuality,
		webcamStackPosition,
		micAudio,
		systemAudio,
		audioDucking,
		exportQuality,
		exportFormat,
		gifFrameRate,
		gifLoop,
		gifSizePreset,
	]);

	const hasUnsavedChanges = hasProjectUnsavedChanges(currentProjectSnapshot, lastSavedSnapshot);

	useEffect(() => {
		if (!webcamVideoSourcePath) {
			setBackgroundRemoverDiagnostics(null);
			return;
		}

		let cancelled = false;
		setIsLoadingBackgroundRemoverDiagnostics(true);
		void window.electronAPI
			.getBackgroundRemoverDiagnostics()
			.then((diagnostics) => {
				if (!cancelled) {
					setBackgroundRemoverDiagnostics(diagnostics);
				}
			})
			.catch((diagnosticsError) => {
				if (!cancelled) {
					console.warn("Unable to load backgroundremover diagnostics:", diagnosticsError);
				}
			})
			.finally(() => {
				if (!cancelled) {
					setIsLoadingBackgroundRemoverDiagnostics(false);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [webcamVideoSourcePath]);

	useEffect(() => {
		return window.electronAPI.onBackgroundRemoverInstallProgress((progress) => {
			setBackgroundRemoverInstallProgress(progress);
		});
	}, []);

	useEffect(() => {
		async function loadInitialData() {
			try {
				const currentProjectResult = await window.electronAPI.loadCurrentProjectFile();
				if (currentProjectResult.success && currentProjectResult.project) {
					const restored = await applyLoadedProject(
						currentProjectResult.project,
						currentProjectResult.path ?? null,
					);
					if (restored) {
						return;
					}
				}

				const currentSessionResult = await window.electronAPI.getCurrentRecordingSession();
				if (currentSessionResult.success && currentSessionResult.session) {
					const session = currentSessionResult.session;
					const sourcePath = fromFileUrl(session.screenVideoPath);
					const webcamSourcePath = session.webcamVideoPath
						? fromFileUrl(session.webcamVideoPath)
						: null;
					const micSourcePath = session.micAudioPath ? fromFileUrl(session.micAudioPath) : null;
					const systemSourcePath = session.systemAudioPath
						? fromFileUrl(session.systemAudioPath)
						: null;
					const initialCursorTelemetry = await loadCursorTelemetryForSource(sourcePath);
					const initialEditorState = buildInitialSessionEditorState(
						session,
						initialCursorTelemetry,
					);
					setVideoSourcePath(sourcePath);
					setVideoPath(toFileUrl(sourcePath));
					setWebcamVideoSourcePath(webcamSourcePath);
					setWebcamVideoPath(webcamSourcePath ? toFileUrl(webcamSourcePath) : null);
					setMicAudioSourcePath(micSourcePath);
					setMicAudioPath(micSourcePath ? toFileUrl(micSourcePath) : null);
					setSystemAudioSourcePath(systemSourcePath);
					setSystemAudioPath(systemSourcePath ? toFileUrl(systemSourcePath) : null);
					setCursorTelemetry(initialCursorTelemetry);
					setCurrentProjectPath(null);
					resetState(initialEditorState);
					setSelectedZoomId(null);
					setSelectedTrimId(null);
					setSelectedSpeedId(null);
					setSelectedAnnotationId(null);
					setSelectedAudioTrackId(null);
					nextZoomIdRef.current = deriveNextId(
						"zoom",
						initialEditorState.zoomRegions.map((region) => region.id),
					);
					nextTrimIdRef.current = deriveNextId(
						"trim",
						initialEditorState.trimRegions.map((region) => region.id),
					);
					nextSpeedIdRef.current = deriveNextId(
						"speed",
						initialEditorState.speedRegions.map((region) => region.id),
					);
					nextAnnotationIdRef.current = deriveNextId(
						"annotation",
						initialEditorState.annotationRegions.map((region) => region.id),
					);
					nextAnnotationZIndexRef.current =
						initialEditorState.annotationRegions.reduce(
							(max, region) => Math.max(max, region.zIndex),
							0,
						) + 1;
					setLastSavedSnapshot(
						createProjectSnapshot(
							{
								screenVideoPath: sourcePath,
								...(webcamSourcePath ? { webcamVideoPath: webcamSourcePath } : {}),
								...(micSourcePath ? { micAudioPath: micSourcePath } : {}),
								...(systemSourcePath ? { systemAudioPath: systemSourcePath } : {}),
							},
							initialEditorState,
						),
					);
					return;
				}

				const result = await window.electronAPI.getCurrentVideoPath();
				if (result.success && result.path) {
					const sourcePath = fromFileUrl(result.path);
					setVideoSourcePath(sourcePath);
					setVideoPath(toFileUrl(sourcePath));
					setWebcamVideoSourcePath(null);
					setWebcamVideoPath(null);
					setMicAudioSourcePath(null);
					setMicAudioPath(null);
					setSystemAudioSourcePath(null);
					setSystemAudioPath(null);
					setCursorTelemetry([]);
					setCurrentProjectPath(null);
					resetState(INITIAL_EDITOR_STATE);
					setLastSavedSnapshot(
						createProjectSnapshot({ screenVideoPath: sourcePath }, INITIAL_EDITOR_STATE),
					);
				} else {
					setError("No video to load. Please record or select a video.");
				}
			} catch (err) {
				setError("Error loading video: " + String(err));
			} finally {
				setLoading(false);
			}
		}

		loadInitialData();
	}, [
		applyLoadedProject,
		buildInitialSessionEditorState,
		loadCursorTelemetryForSource,
		resetState,
	]);

	// Track whether user preferences have been loaded to avoid
	// overwriting saved prefs with defaults on the first render
	const [prefsHydrated, setPrefsHydrated] = useState(false);

	// Load persisted user preferences on mount (intentionally runs once)
	useEffect(() => {
		const prefs = loadUserPreferences();
		updateState({
			padding: prefs.padding,
			aspectRatio: prefs.aspectRatio,
		});
		setExportQuality(prefs.exportQuality);
		setExportFormat(prefs.exportFormat);
		setWhisperModelPath(prefs.whisperModelPath);
		setPrefsHydrated(true);
	}, [updateState]);

	// Auto-save user preferences when settings change
	useEffect(() => {
		if (!prefsHydrated) return;
		saveUserPreferences({
			padding,
			aspectRatio,
			exportQuality,
			exportFormat,
			whisperModelPath,
		});
	}, [prefsHydrated, padding, aspectRatio, exportQuality, exportFormat, whisperModelPath]);

	const saveProject = useCallback(
		async (forceSaveAs: boolean) => {
			if (!videoPath) {
				toast.error(t("errors.noVideoLoaded"));
				return false;
			}

			if (!currentProjectMedia) {
				toast.error(t("errors.unableToDetermineSourcePath"));
				return false;
			}

			const projectData = createProjectData(currentProjectMedia, {
				wallpaper: effectiveWallpaper,
				shadowIntensity,
				showBlur,
				mouseSpotlightEnabled,
				motionBlurAmount,
				borderRadius,
				padding,
				screenFramingMode,
				screenPosition,
				safeZonePreset,
				cropRegion,
				zoomRegions,
				trimRegions,
				speedRegions,
				annotationRegions,
				aspectRatio,
				webcamLayoutPreset,
				webcamBackgroundMode,
				webcamCutoutBackend,
				webcamBackgroundImagePath,
				webcamBackgroundVideoPath,
				webcamAiCutoutVideoPath,
				webcamSegmentationModelPath,
				webcamMaskShape,
				webcamPosition,
				webcamContentPosition,
				webcamScale,
				webcamNoiseReduction,
				webcamCutoutThreshold,
				webcamCutoutFeather,
				webcamCutoutBlurStrength,
				webcamSegmentationQuality,
				webcamStackPosition,
				micAudio,
				systemAudio,
				audioDucking,
				exportQuality,
				exportFormat,
				gifFrameRate,
				gifLoop,
				gifSizePreset,
			});

			const fileNameBase =
				currentProjectMedia.screenVideoPath
					.split(/[\\/]/)
					.pop()
					?.replace(/\.[^.]+$/, "") || `project-${Date.now()}`;
			const projectSnapshot = JSON.stringify(projectData);
			const result = await window.electronAPI.saveProjectFile(
				projectData,
				fileNameBase,
				forceSaveAs ? undefined : (currentProjectPath ?? undefined),
			);

			if (result.canceled) {
				toast.info(t("project.saveCanceled"));
				return false;
			}

			if (!result.success) {
				toast.error(result.message || t("project.failedToSave"));
				return false;
			}

			if (result.path) {
				setCurrentProjectPath(result.path);
			}
			setLastSavedSnapshot(projectSnapshot);

			toast.success(t("project.savedTo", { path: result.path ?? "" }));
			return true;
		},
		[
			currentProjectMedia,
			currentProjectPath,
			shadowIntensity,
			showBlur,
			mouseSpotlightEnabled,
			motionBlurAmount,
			borderRadius,
			padding,
			screenFramingMode,
			screenPosition,
			cropRegion,
			zoomRegions,
			trimRegions,
			speedRegions,
			annotationRegions,
			aspectRatio,
			webcamLayoutPreset,
			webcamBackgroundMode,
			webcamCutoutBackend,
			webcamBackgroundImagePath,
			webcamBackgroundVideoPath,
			webcamAiCutoutVideoPath,
			webcamSegmentationModelPath,
			webcamMaskShape,
			webcamPosition,
			webcamContentPosition,
			webcamScale,
			webcamNoiseReduction,
			webcamCutoutThreshold,
			webcamCutoutFeather,
			webcamCutoutBlurStrength,
			webcamSegmentationQuality,
			webcamStackPosition,
			micAudio,
			systemAudio,
			audioDucking,
			exportQuality,
			exportFormat,
			gifFrameRate,
			gifLoop,
			gifSizePreset,
			safeZonePreset,
			videoPath,
			t,
		],
	);

	useEffect(() => {
		window.electronAPI.setHasUnsavedChanges(hasUnsavedChanges);
	}, [hasUnsavedChanges]);

	useEffect(() => {
		const cleanup = window.electronAPI.onRequestSaveBeforeClose(async () => {
			return saveProject(false);
		});
		return () => cleanup();
	}, [saveProject]);

	const handleSaveProject = useCallback(async () => {
		await saveProject(false);
	}, [saveProject]);

	const handleSaveProjectAs = useCallback(async () => {
		await saveProject(true);
	}, [saveProject]);

	const handleLoadProject = useCallback(async () => {
		const result = await window.electronAPI.loadProjectFile();

		if (result.canceled) {
			return;
		}

		if (!result.success) {
			toast.error(result.message || "Failed to load project");
			return;
		}

		const restored = await applyLoadedProject(result.project, result.path ?? null);
		if (!restored) {
			toast.error("Invalid project file format");
			return;
		}

		toast.success(`Project loaded from ${result.path}`);
	}, [applyLoadedProject]);

	useEffect(() => {
		const removeLoadListener = window.electronAPI.onMenuLoadProject(handleLoadProject);
		const removeSaveListener = window.electronAPI.onMenuSaveProject(handleSaveProject);
		const removeSaveAsListener = window.electronAPI.onMenuSaveProjectAs(handleSaveProjectAs);

		return () => {
			removeLoadListener?.();
			removeSaveListener?.();
			removeSaveAsListener?.();
		};
	}, [handleLoadProject, handleSaveProject, handleSaveProjectAs]);

	useEffect(() => {
		let mounted = true;

		async function loadCursorTelemetry() {
			const sourcePath = currentProjectMedia?.screenVideoPath ?? null;

			if (!sourcePath) {
				if (mounted) {
					setCursorTelemetry([]);
				}
				return;
			}

			const telemetry = await loadCursorTelemetryForSource(sourcePath);
			if (mounted) {
				setCursorTelemetry(telemetry);
			}
		}

		loadCursorTelemetry();

		return () => {
			mounted = false;
		};
	}, [currentProjectMedia, loadCursorTelemetryForSource]);

	const updateAudioTrackState = useCallback(
		(trackId: AudioTrackId, updater: (previous: typeof micAudio) => typeof micAudio) => {
			updateState((previous) => ({
				...(trackId === "mic"
					? { micAudio: updater(previous.micAudio) }
					: { systemAudio: updater(previous.systemAudio) }),
			}));
		},
		[updateState],
	);

	const pushAudioTrackState = useCallback(
		(trackId: AudioTrackId, updater: (previous: typeof micAudio) => typeof micAudio) => {
			pushState((previous) => ({
				...(trackId === "mic"
					? { micAudio: updater(previous.micAudio) }
					: { systemAudio: updater(previous.systemAudio) }),
			}));
		},
		[pushState],
	);

	const handleAudioTrackEnabledChange = useCallback(
		(trackId: AudioTrackId, enabled: boolean) => {
			pushAudioTrackState(trackId, (previous) => ({
				...previous,
				enabled,
			}));
			setSelectedAudioTrackId(trackId);
		},
		[pushAudioTrackState],
	);

	const handleAudioTrackBaseGainChange = useCallback(
		(trackId: AudioTrackId, baseGain: number) => {
			updateAudioTrackState(trackId, (previous) => ({
				...previous,
				baseGain,
			}));
			setSelectedAudioTrackId(trackId);
		},
		[updateAudioTrackState],
	);

	const handleAudioTrackAddAutomationPoint = useCallback(
		(trackId: AudioTrackId) => {
			const timeMs = Math.max(0, Math.round(currentTimeRef.current * 1000));
			pushAudioTrackState(trackId, (previous) => ({
				...previous,
				automationPoints: [
					...previous.automationPoints,
					{
						id: `${trackId}-point-${Date.now()}`,
						timeMs,
						gain: previous.baseGain,
					},
				].sort((a, b) => a.timeMs - b.timeMs),
			}));
			setSelectedAudioTrackId(trackId);
		},
		[pushAudioTrackState],
	);

	const handleAudioAutomationPointAdd = useCallback(
		(trackId: AudioTrackId, timeMs: number, gain: number) => {
			pushAudioTrackState(trackId, (previous) => ({
				...previous,
				automationPoints: [
					...previous.automationPoints,
					{
						id: `${trackId}-point-${Date.now()}`,
						timeMs: Math.max(0, Math.round(timeMs)),
						gain: Math.max(0, Math.min(2, gain)),
					},
				].sort((a, b) => a.timeMs - b.timeMs),
			}));
			setSelectedAudioTrackId(trackId);
		},
		[pushAudioTrackState],
	);

	const handleAudioAutomationPointChange = useCallback(
		(trackId: AudioTrackId, pointId: string, patch: Partial<AudioAutomationPoint>) => {
			updateAudioTrackState(trackId, (previous) => ({
				...previous,
				automationPoints: previous.automationPoints
					.map((point) =>
						point.id === pointId
							? {
									...point,
									...(typeof patch.timeMs === "number"
										? { timeMs: Math.max(0, patch.timeMs) }
										: {}),
									...(typeof patch.gain === "number" ? { gain: patch.gain } : {}),
								}
							: point,
					)
					.sort((a, b) => a.timeMs - b.timeMs),
			}));
			setSelectedAudioTrackId(trackId);
		},
		[updateAudioTrackState],
	);

	const handleAudioAutomationPointDelete = useCallback(
		(trackId: AudioTrackId, pointId: string) => {
			pushAudioTrackState(trackId, (previous) => ({
				...previous,
				automationPoints: previous.automationPoints.filter((point) => point.id !== pointId),
			}));
			setSelectedAudioTrackId(trackId);
		},
		[pushAudioTrackState],
	);

	const handleAudioDuckingChange = useCallback(
		(patch: Partial<typeof audioDucking>, live = true) => {
			const apply = live ? updateState : pushState;
			apply((previous) => ({
				audioDucking: normalizeAudioDuckingSettings({
					...previous.audioDucking,
					...patch,
				}),
			}));
		},
		[pushState, updateState],
	);

	const handleRemoveDeadAir = useCallback(() => {
		const preferredTrackId: AudioTrackId | null =
			micSilenceRegions.length > 0
				? "mic"
				: systemSilenceRegions.length > 0
					? "system"
					: null;
		const candidateRegions =
			preferredTrackId === "mic"
				? micSilenceRegions
				: preferredTrackId === "system"
					? systemSilenceRegions
					: [];

		if (candidateRegions.length === 0) {
			toast.info("No dead air candidates detected yet.");
			return;
		}

		const existingRegions = [...trimRegions].sort((left, right) => left.startMs - right.startMs);
		const overlapPaddingMs = 80;
		const newRegions: TrimRegion[] = [];

		for (const candidate of candidateRegions) {
			const overlapsExisting = existingRegions.some(
				(region) =>
					candidate.startMs < region.endMs + overlapPaddingMs &&
					region.startMs < candidate.endMs + overlapPaddingMs,
			);
			if (overlapsExisting) {
				continue;
			}

			const trimRegion: TrimRegion = {
				id: `trim-${nextTrimIdRef.current++}`,
				startMs: Math.round(candidate.startMs),
				endMs: Math.round(candidate.endMs),
			};
			existingRegions.push(trimRegion);
			newRegions.push(trimRegion);
		}

		if (newRegions.length === 0) {
			toast.info("Dead air trims are already present for the detected gaps.");
			return;
		}

		pushState((previous) => ({
			trimRegions: [...previous.trimRegions, ...newRegions].sort((left, right) => left.startMs - right.startMs),
		}));
		setSelectedTrimId(newRegions[0]?.id ?? null);
		setSelectedZoomId(null);
		setSelectedAnnotationId(null);
		setSelectedAudioTrackId(preferredTrackId);
		toast.success(
			`Added ${newRegions.length} dead air trim${newRegions.length === 1 ? "" : "s"} from the ${
				preferredTrackId === "mic" ? "microphone" : "system"
			} lane.`,
		);
	}, [micSilenceRegions, pushState, systemSilenceRegions, trimRegions]);

	const handleAutoFadeAroundCuts = useCallback(() => {
		if (trimRegions.length === 0) {
			toast.info("Add trim regions before applying auto fades.");
			return;
		}

		const hasMicTrack = Boolean(micAudioSourcePath || micAudioPath);
		const hasSystemTrack = Boolean(systemAudioSourcePath || systemAudioPath);
		const nextMic = hasMicTrack
			? applyAutoFadeAroundCuts(micAudio.baseGain, micAudio.automationPoints, trimRegions)
			: null;
		const nextSystem = hasSystemTrack
			? applyAutoFadeAroundCuts(systemAudio.baseGain, systemAudio.automationPoints, trimRegions)
			: null;
		const addedPoints = (nextMic?.addedPoints ?? 0) + (nextSystem?.addedPoints ?? 0);
		const affectedCuts = Math.max(nextMic?.affectedCuts ?? 0, nextSystem?.affectedCuts ?? 0);

		if (addedPoints === 0) {
			toast.info("Auto fades already exist around the current cuts.");
			return;
		}

		pushState((previous) => ({
			...(nextMic
				? {
						micAudio: {
							...previous.micAudio,
							automationPoints: nextMic.points,
						},
					}
				: {}),
			...(nextSystem
				? {
						systemAudio: {
							...previous.systemAudio,
							automationPoints: nextSystem.points,
						},
					}
				: {}),
		}));
		setSelectedAudioTrackId(hasMicTrack ? "mic" : hasSystemTrack ? "system" : null);
		toast.success(
			`Added ${addedPoints} automation point${addedPoints === 1 ? "" : "s"} across ${affectedCuts} cut${affectedCuts === 1 ? "" : "s"}.`,
		);
	}, [
		micAudio,
		micAudioPath,
		micAudioSourcePath,
		pushState,
		systemAudio,
		systemAudioPath,
		systemAudioSourcePath,
		trimRegions,
	]);

	const handleSelectionAudioAction = useCallback(
		(action: "mute" | "fade-in" | "fade-out") => {
			if (!selectedTrimRegion) {
				toast.info("Select a trim region first.");
				return;
			}

			const hasMicTrack = Boolean(micAudioSourcePath || micAudioPath);
			const hasSystemTrack = Boolean(systemAudioSourcePath || systemAudioPath);
			const targetTrackId: AudioTrackId | null =
				selectedAudioTrackId ??
				(hasMicTrack && !hasSystemTrack
					? "mic"
					: !hasMicTrack && hasSystemTrack
						? "system"
						: null);

			if (!targetTrackId) {
				toast.info("Select the mic or system lane first.");
				return;
			}

			const currentTrack = targetTrackId === "mic" ? micAudio : systemAudio;
			const result =
				action === "mute"
					? applyMuteSelection(
							currentTrack.baseGain,
							currentTrack.automationPoints,
							selectedTrimRegion,
						)
					: action === "fade-in"
						? applyFadeInSelection(
								currentTrack.baseGain,
								currentTrack.automationPoints,
								selectedTrimRegion,
							)
						: applyFadeOutSelection(
								currentTrack.baseGain,
								currentTrack.automationPoints,
								selectedTrimRegion,
							);

			if (!result.changed) {
				toast.info("That selection action is already applied to the active lane.");
				return;
			}

			pushState((previous) => ({
				...(targetTrackId === "mic"
					? {
							micAudio: {
								...previous.micAudio,
								automationPoints: result.points,
							},
						}
					: {
							systemAudio: {
								...previous.systemAudio,
								automationPoints: result.points,
							},
						}),
			}));
			setSelectedAudioTrackId(targetTrackId);
			toast.success(
				`Applied ${
					action === "mute" ? "mute" : action === "fade-in" ? "fade in" : "fade out"
				} to the selected ${targetTrackId === "mic" ? "mic" : "system"} range.`,
			);
		},
		[
			micAudio,
			micAudioPath,
			micAudioSourcePath,
			pushState,
			selectedAudioTrackId,
			selectedTrimRegion,
			systemAudio,
			systemAudioPath,
			systemAudioSourcePath,
		],
	);

	const handleMuteSelection = useCallback(() => {
		handleSelectionAudioAction("mute");
	}, [handleSelectionAudioAction]);

	const handleFadeInSelection = useCallback(() => {
		handleSelectionAudioAction("fade-in");
	}, [handleSelectionAudioAction]);

	const handleFadeOutSelection = useCallback(() => {
		handleSelectionAudioAction("fade-out");
	}, [handleSelectionAudioAction]);

	const handleApplyLoudnessLeveling = useCallback(
		(trackId: AudioTrackId) => {
			const suggestion = trackId === "mic" ? micLoudnessSuggestion : systemLoudnessSuggestion;
			if (!suggestion) {
				toast.info(
					`No ${trackId === "mic" ? "microphone" : "system"} loudness estimate is ready yet.`,
				);
				return;
			}

			const currentBaseGain = trackId === "mic" ? micAudio.baseGain : systemAudio.baseGain;
			if (Math.abs(suggestion.suggestedBaseGain - currentBaseGain) < 0.01) {
				toast.info(
					`${trackId === "mic" ? "Microphone" : "System audio"} is already close to the target level.`,
				);
				return;
			}

			pushAudioTrackState(trackId, (previous) => ({
				...previous,
				baseGain: suggestion.suggestedBaseGain,
			}));
			setSelectedAudioTrackId(trackId);
			toast.success(
				`${trackId === "mic" ? "Microphone" : "System audio"} leveled to ${suggestion.targetDbfs?.toFixed(1) ?? "target"} dBFS.`,
			);
		},
		[
			micAudio.baseGain,
			micLoudnessSuggestion,
			pushAudioTrackState,
			systemAudio.baseGain,
			systemLoudnessSuggestion,
		],
	);

	const handleApplyLoudnessLevelingToAll = useCallback(() => {
		const nextMicGain = micLoudnessSuggestion?.suggestedBaseGain ?? micAudio.baseGain;
		const nextSystemGain = systemLoudnessSuggestion?.suggestedBaseGain ?? systemAudio.baseGain;
		const micChanged = micLoudnessSuggestion
			? Math.abs(nextMicGain - micAudio.baseGain) >= 0.01
			: false;
		const systemChanged = systemLoudnessSuggestion
			? Math.abs(nextSystemGain - systemAudio.baseGain) >= 0.01
			: false;

		if (!micChanged && !systemChanged) {
			toast.info("The available tracks are already close to their loudness targets.");
			return;
		}

		pushState((previous) => ({
			...(micChanged
				? {
						micAudio: {
							...previous.micAudio,
							baseGain: nextMicGain,
						},
					}
				: {}),
			...(systemChanged
				? {
						systemAudio: {
							...previous.systemAudio,
							baseGain: nextSystemGain,
						},
					}
				: {}),
		}));
		setSelectedAudioTrackId(micChanged ? "mic" : systemChanged ? "system" : null);
		toast.success(
			`Leveled ${micChanged && systemChanged ? "microphone and system audio" : micChanged ? "microphone" : "system audio"} from waveform analysis.`,
		);
	}, [
		micAudio.baseGain,
		micLoudnessSuggestion,
		pushState,
		systemAudio.baseGain,
		systemLoudnessSuggestion,
	]);

	const refreshVst3Plugins = useCallback(async () => {
		setIsScanningVst3Plugins(true);
		try {
			const result = await window.electronAPI.scanVst3Plugins();
			if (!result.success) {
				throw new Error(result.message || result.error || "Failed to scan VST3 plugins.");
			}

			setAvailableVst3Plugins(result.plugins ?? []);
			setSelectedAvailableVst3PluginId((previous) => {
				if (previous && (result.plugins ?? []).some((plugin) => plugin.id === previous)) {
					return previous;
				}
				return result.plugins?.[0]?.id ?? null;
			});
		} catch (scanError) {
			console.error("Failed to scan VST3 plugins:", scanError);
			toast.error(
				scanError instanceof Error ? scanError.message : "Failed to scan VST3 plugins.",
			);
		} finally {
			setIsScanningVst3Plugins(false);
		}
	}, []);

	useEffect(() => {
		void refreshVst3Plugins();
	}, [refreshVst3Plugins]);

	const ensureRenderedMicVst3Audio = useCallback(async () => {
		if (!micVst3InputSourcePath || !micVst3RenderSignature || activeMicVst3Plugins.length === 0) {
			micVst3RenderGenerationRef.current += 1;
			micVst3RenderSignatureRef.current = "";
			micVst3RenderPromiseRef.current = null;
			setRenderedMicVst3AudioSourcePath(null);
			setIsRenderingMicVst3Audio(false);
			setMicVst3RenderError(null);
			setMicVst3RenderStatusMessage(null);
			return null;
		}

		if (
			micVst3RenderPromiseRef.current &&
			micVst3RenderSignatureRef.current === micVst3RenderSignature
		) {
			return await micVst3RenderPromiseRef.current;
		}

		const generation = micVst3RenderGenerationRef.current + 1;
		micVst3RenderGenerationRef.current = generation;
		micVst3RenderSignatureRef.current = micVst3RenderSignature;
		setIsRenderingMicVst3Audio(true);
		setMicVst3RenderError(null);
		setMicVst3RenderStatusMessage(
			`Rendering mic FX stem (${activeMicVst3Plugins.length} plugin${activeMicVst3Plugins.length === 1 ? "" : "s"})...`,
		);

		const renderPromise = (async () => {
			const result = await window.electronAPI.renderVst3AudioChain(
				micVst3InputSourcePath,
				activeMicVst3Plugins,
			);
			if (!result.success || !result.path) {
				throw new Error(result.message || result.error || "Failed to render the mic FX stem.");
			}

			const isCurrentGeneration =
				micVst3RenderGenerationRef.current === generation &&
				micVst3RenderSignatureRef.current === micVst3RenderSignature;
			if (!isCurrentGeneration) {
				return result.path;
			}

			setRenderedMicVst3AudioSourcePath(result.path);
			setMicVst3RenderError(null);
			setMicVst3RenderStatusMessage(
				`Mic FX stem ready${result.cached ? " (cached)" : ""} with ${result.usedPlugins ?? activeMicVst3Plugins.length} plugin${(result.usedPlugins ?? activeMicVst3Plugins.length) === 1 ? "" : "s"}.`,
			);
			return result.path;
		})();

		micVst3RenderPromiseRef.current = renderPromise;

		try {
			return await renderPromise;
		} catch (error) {
			const errorMessage =
				error instanceof Error ? error.message : "Failed to render the mic FX stem.";
			const isCurrentGeneration =
				micVst3RenderGenerationRef.current === generation &&
				micVst3RenderSignatureRef.current === micVst3RenderSignature;
			if (isCurrentGeneration) {
				setRenderedMicVst3AudioSourcePath(null);
				setMicVst3RenderError(errorMessage);
				setMicVst3RenderStatusMessage(null);
			}
			throw error;
		} finally {
			if (micVst3RenderPromiseRef.current === renderPromise) {
				micVst3RenderPromiseRef.current = null;
			}

			if (
				micVst3RenderGenerationRef.current === generation &&
				micVst3RenderSignatureRef.current === micVst3RenderSignature
			) {
				setIsRenderingMicVst3Audio(false);
			}
		}
	}, [activeMicVst3Plugins, micVst3InputSourcePath, micVst3RenderSignature]);

	useEffect(() => {
		if (!micVst3RenderSignature) {
			micVst3RenderGenerationRef.current += 1;
			micVst3RenderSignatureRef.current = "";
			micVst3RenderPromiseRef.current = null;
			setRenderedMicVst3AudioSourcePath(null);
			setIsRenderingMicVst3Audio(false);
			setMicVst3RenderError(null);
			setMicVst3RenderStatusMessage(null);
			return;
		}

		void ensureRenderedMicVst3Audio().catch((error) => {
			console.error("Failed to render mic VST3 chain:", error);
		});
	}, [ensureRenderedMicVst3Audio, micVst3RenderSignature]);

	const addVst3PluginToMicChain = useCallback(
		(plugin: Vst3PluginDescriptor) => {
			if (micAudio.pluginChain.plugins.some((item) => item.filePath === plugin.filePath)) {
				setSelectedAudioTrackId("mic");
				toast.message(`${plugin.name} is already in the mic VST3 rack.`);
				return;
			}

			pushAudioTrackState("mic", (previous) => {
				return {
					...previous,
					pluginChain: {
						...previous.pluginChain,
						plugins: [
							...previous.pluginChain.plugins,
							createAudioPluginInstanceFromVst3Descriptor(plugin),
						],
					},
				};
			});
			setSelectedAudioTrackId("mic");
			toast.success(`Added ${plugin.name} to the mic VST3 rack.`);
		},
		[micAudio.pluginChain.plugins, pushAudioTrackState],
	);

	const handleAddSelectedVst3PluginToMicChain = useCallback(() => {
		if (!selectedAvailableVst3PluginId) {
			toast.error("Select a scanned VST3 plugin first.");
			return;
		}

		const plugin = availableVst3Plugins.find(
			(candidate) => candidate.id === selectedAvailableVst3PluginId,
		);
		if (!plugin) {
			toast.error("The selected VST3 plugin is no longer available.");
			return;
		}

		addVst3PluginToMicChain(plugin);
	}, [addVst3PluginToMicChain, availableVst3Plugins, selectedAvailableVst3PluginId]);

	const handlePickCustomVst3Plugin = useCallback(async () => {
		try {
			const result = await window.electronAPI.selectVst3Plugin();
			if (result.canceled) {
				return;
			}
			if (!result.success || !result.plugin) {
				throw new Error(result.message || result.error || "Failed to pick a VST3 plugin.");
			}

			setAvailableVst3Plugins((previous) =>
				mergeVst3PluginDescriptors(previous, [result.plugin as Vst3PluginDescriptor]),
			);
			setSelectedAvailableVst3PluginId(result.plugin.id);
			addVst3PluginToMicChain(result.plugin);
		} catch (pickError) {
			console.error("Failed to pick a VST3 plugin:", pickError);
			toast.error(
				pickError instanceof Error ? pickError.message : "Failed to pick a VST3 plugin.",
			);
		}
	}, [addVst3PluginToMicChain]);

	const handleMicPluginChainEnabledChange = useCallback(
		(enabled: boolean) => {
			pushAudioTrackState("mic", (previous) => ({
				...previous,
				pluginChain: {
					...previous.pluginChain,
					enabled,
				},
			}));
			setSelectedAudioTrackId("mic");
		},
		[pushAudioTrackState],
	);

	const handleMicVst3PluginEnabledChange = useCallback(
		(pluginId: string, enabled: boolean) => {
			pushAudioTrackState("mic", (previous) => ({
				...previous,
				pluginChain: {
					...previous.pluginChain,
					plugins: previous.pluginChain.plugins.map((plugin) =>
						plugin.id === pluginId ? { ...plugin, enabled } : plugin,
					),
				},
			}));
			setSelectedAudioTrackId("mic");
		},
		[pushAudioTrackState],
	);

	const handleMicVst3PluginBypassChange = useCallback(
		(pluginId: string, bypassed: boolean) => {
			pushAudioTrackState("mic", (previous) => ({
				...previous,
				pluginChain: {
					...previous.pluginChain,
					plugins: previous.pluginChain.plugins.map((plugin) =>
						plugin.id === pluginId ? { ...plugin, bypassed } : plugin,
					),
				},
			}));
			setSelectedAudioTrackId("mic");
		},
		[pushAudioTrackState],
	);

	const handleRemoveMicVst3Plugin = useCallback(
		(pluginId: string) => {
			pushAudioTrackState("mic", (previous) => ({
				...previous,
				pluginChain: {
					...previous.pluginChain,
					plugins: previous.pluginChain.plugins.filter((plugin) => plugin.id !== pluginId),
				},
			}));
			setSelectedAudioTrackId("mic");
		},
		[pushAudioTrackState],
	);

	const handleOpenMicVst3PluginEditor = useCallback(
		async (pluginId: string) => {
			const plugin = micAudio.pluginChain.plugins.find((candidate) => candidate.id === pluginId);
			if (!plugin) {
				toast.error("The selected VST3 plugin is no longer available.");
				return;
			}
			if (plugin.supportsEditor === false) {
				toast.error(`${plugin.name} does not expose a native editor window.`);
				return;
			}

			setOpeningMicVst3PluginId(pluginId);
			try {
				const result = await window.electronAPI.showVst3PluginEditor(
					plugin.filePath,
					plugin.parameters,
				);
				if (!result.success || !result.plugin) {
					throw new Error(
						result.message || result.error || "Failed to open the VST3 plugin editor.",
					);
				}

				const nextParameters = result.parameters ?? plugin.parameters;
				const hasParameterChanges =
					JSON.stringify(plugin.parameters) !== JSON.stringify(nextParameters);
				const hasMetadataChanges =
					(result.plugin.vendor ?? null) !== (plugin.vendor ?? null) ||
					(result.plugin.version ?? null) !== (plugin.version ?? null) ||
					(result.plugin.supportsEditor ?? true) !== (plugin.supportsEditor ?? true);

				if (!hasParameterChanges && !hasMetadataChanges) {
					toast.message(`Closed ${plugin.name}. No parameter changes detected.`);
					return;
				}

				pushAudioTrackState("mic", (previous) => ({
					...previous,
					pluginChain: {
						...previous.pluginChain,
						plugins: previous.pluginChain.plugins.map((candidate) =>
							candidate.id === pluginId
								? {
										...candidate,
										vendor: result.plugin?.vendor ?? candidate.vendor,
										version: result.plugin?.version ?? candidate.version ?? null,
										supportsEditor:
											result.plugin?.supportsEditor ?? candidate.supportsEditor ?? true,
										parameters: nextParameters,
									}
								: candidate,
						),
					},
				}));
				setSelectedAudioTrackId("mic");
				toast.success(`Saved ${plugin.name} settings to the mic FX rack.`);
			} catch (error) {
				console.error("Failed to open the VST3 plugin editor:", error);
				toast.error(
					error instanceof Error ? error.message : "Failed to open the VST3 plugin editor.",
				);
			} finally {
				setOpeningMicVst3PluginId(null);
			}
		},
		[micAudio.pluginChain.plugins, pushAudioTrackState],
	);

	function togglePlayPause() {
		const playback = videoPlaybackRef.current;
		const video = playback?.video;
		if (!playback || !video) return;

		if (isPlaying) {
			playback.pause();
		} else {
			playback.play().catch((err) => console.error("Video play failed:", err));
		}
	}

	const toggleFullscreen = useCallback(() => {
		setIsFullscreen((prev) => !prev);
	}, []);

	useEffect(() => {
		if (!isFullscreen) return;
		const handleKeyDown = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setIsFullscreen(false);
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [isFullscreen]);

	function handleSeek(time: number) {
		const video = videoPlaybackRef.current?.video;
		if (!video) return;
		video.currentTime = time;
		const webcamVideo = videoPlaybackRef.current?.webcamVideo;
		if (webcamVideo && Math.abs(webcamVideo.currentTime - time) > 0.01) {
			webcamVideo.currentTime = time;
		}
	}

	const handleSelectZoom = useCallback((id: string | null) => {
		setSelectedZoomId(id);
		if (id) setSelectedTrimId(null);
	}, []);

	const handleSelectTrim = useCallback((id: string | null) => {
		setSelectedTrimId(id);
		if (id) {
			setSelectedZoomId(null);
			setSelectedAnnotationId(null);
		}
	}, []);

	const handleSelectAnnotation = useCallback((id: string | null) => {
		setSelectedAnnotationId(id);
		if (id) {
			setSelectedZoomId(null);
			setSelectedTrimId(null);
		}
	}, []);

	const handleZoomAdded = useCallback(
		(span: Span) => {
			const id = `zoom-${nextZoomIdRef.current++}`;
			const newRegion: ZoomRegion = {
				id,
				startMs: Math.round(span.start),
				endMs: Math.round(span.end),
				depth: DEFAULT_ZOOM_DEPTH,
				focus: { cx: 0.5, cy: 0.5 },
			};
			pushState((prev) => ({ zoomRegions: [...prev.zoomRegions, newRegion] }));
			setSelectedZoomId(id);
			setSelectedTrimId(null);
			setSelectedAnnotationId(null);
		},
		[pushState],
	);

	const handleZoomSuggested = useCallback(
		(span: Span, focus: ZoomFocus) => {
			const id = `zoom-${nextZoomIdRef.current++}`;
			const newRegion: ZoomRegion = {
				id,
				startMs: Math.round(span.start),
				endMs: Math.round(span.end),
				depth: DEFAULT_ZOOM_DEPTH,
				focus: clampFocusToDepth(focus, DEFAULT_ZOOM_DEPTH),
			};
			pushState((prev) => ({ zoomRegions: [...prev.zoomRegions, newRegion] }));
			setSelectedZoomId(id);
			setSelectedTrimId(null);
			setSelectedAnnotationId(null);
		},
		[pushState],
	);

	const handleTrimAdded = useCallback(
		(span: Span) => {
			const id = `trim-${nextTrimIdRef.current++}`;
			const newRegion: TrimRegion = {
				id,
				startMs: Math.round(span.start),
				endMs: Math.round(span.end),
			};
			pushState((prev) => ({ trimRegions: [...prev.trimRegions, newRegion] }));
			setSelectedTrimId(id);
			setSelectedZoomId(null);
			setSelectedAnnotationId(null);
		},
		[pushState],
	);

	const handleZoomSpanChange = useCallback(
		(id: string, span: Span) => {
			pushState((prev) => ({
				zoomRegions: prev.zoomRegions.map((region) =>
					region.id === id
						? { ...region, startMs: Math.round(span.start), endMs: Math.round(span.end) }
						: region,
				),
			}));
		},
		[pushState],
	);

	const handleTrimSpanChange = useCallback(
		(id: string, span: Span) => {
			pushState((prev) => ({
				trimRegions: prev.trimRegions.map((region) =>
					region.id === id
						? { ...region, startMs: Math.round(span.start), endMs: Math.round(span.end) }
						: region,
				),
			}));
		},
		[pushState],
	);

	// Focus drag: updateState for live preview, commitState on pointer-up
	const handleZoomFocusChange = useCallback(
		(id: string, focus: ZoomFocus) => {
			updateState((prev) => ({
				zoomRegions: prev.zoomRegions.map((region) =>
					region.id === id ? { ...region, focus: clampFocusToDepth(focus, region.depth) } : region,
				),
			}));
		},
		[updateState],
	);

	const handleZoomDepthChange = useCallback(
		(depth: ZoomDepth) => {
			if (!selectedZoomId) return;
			pushState((prev) => ({
				zoomRegions: prev.zoomRegions.map((region) =>
					region.id === selectedZoomId
						? { ...region, depth, focus: clampFocusToDepth(region.focus, depth) }
						: region,
				),
			}));
		},
		[selectedZoomId, pushState],
	);

	const handleZoomFocusModeChange = useCallback(
		(focusMode: ZoomFocusMode) => {
			if (!selectedZoomId) return;
			pushState((prev) => ({
				zoomRegions: prev.zoomRegions.map((region) =>
					region.id === selectedZoomId ? { ...region, focusMode } : region,
				),
			}));
		},
		[selectedZoomId, pushState],
	);

	const handleZoomDelete = useCallback(
		(id: string) => {
			pushState((prev) => ({ zoomRegions: prev.zoomRegions.filter((r) => r.id !== id) }));
			if (selectedZoomId === id) {
				setSelectedZoomId(null);
			}
		},
		[selectedZoomId, pushState],
	);

	const handleTrimDelete = useCallback(
		(id: string) => {
			pushState((prev) => ({ trimRegions: prev.trimRegions.filter((r) => r.id !== id) }));
			if (selectedTrimId === id) {
				setSelectedTrimId(null);
			}
		},
		[selectedTrimId, pushState],
	);

	const handleSelectSpeed = useCallback((id: string | null) => {
		setSelectedSpeedId(id);
		if (id) {
			setSelectedZoomId(null);
			setSelectedTrimId(null);
			setSelectedAnnotationId(null);
		}
	}, []);

	const handleSpeedAdded = useCallback(
		(span: Span) => {
			const id = `speed-${nextSpeedIdRef.current++}`;
			const newRegion: SpeedRegion = {
				id,
				startMs: Math.round(span.start),
				endMs: Math.round(span.end),
				speed: DEFAULT_PLAYBACK_SPEED,
			};
			pushState((prev) => ({ speedRegions: [...prev.speedRegions, newRegion] }));
			setSelectedSpeedId(id);
			setSelectedZoomId(null);
			setSelectedTrimId(null);
			setSelectedAnnotationId(null);
		},
		[pushState],
	);

	const handleSpeedSpanChange = useCallback(
		(id: string, span: Span) => {
			pushState((prev) => ({
				speedRegions: prev.speedRegions.map((region) =>
					region.id === id
						? {
								...region,
								startMs: Math.round(span.start),
								endMs: Math.round(span.end),
							}
						: region,
				),
			}));
		},
		[pushState],
	);

	const handleSpeedDelete = useCallback(
		(id: string) => {
			pushState((prev) => ({
				speedRegions: prev.speedRegions.filter((region) => region.id !== id),
			}));
			if (selectedSpeedId === id) {
				setSelectedSpeedId(null);
			}
		},
		[selectedSpeedId, pushState],
	);

	const handleSpeedChange = useCallback(
		(speed: PlaybackSpeed) => {
			if (!selectedSpeedId) return;
			const normalizedSpeed = clampPlaybackSpeed(speed);
			pushState((prev) => ({
				speedRegions: prev.speedRegions.map((region) =>
					region.id === selectedSpeedId ? { ...region, speed: normalizedSpeed } : region,
				),
			}));
		},
		[selectedSpeedId, pushState],
	);

	const handleAnnotationAdded = useCallback(
		(span: Span) => {
			const id = `annotation-${nextAnnotationIdRef.current++}`;
			const zIndex = nextAnnotationZIndexRef.current++;
			const newRegion: AnnotationRegion = {
				id,
				startMs: Math.round(span.start),
				endMs: Math.round(span.end),
				type: "text",
				content: "Enter text...",
				position: { ...DEFAULT_ANNOTATION_POSITION },
				size: { ...DEFAULT_ANNOTATION_SIZE },
				style: { ...DEFAULT_ANNOTATION_STYLE },
				zIndex,
			};
			pushState((prev) => ({ annotationRegions: [...prev.annotationRegions, newRegion] }));
			setSelectedAnnotationId(id);
			setSelectedZoomId(null);
			setSelectedTrimId(null);
		},
		[pushState],
	);

	const handleAnnotationSpanChange = useCallback(
		(id: string, span: Span) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) =>
					region.id === id
						? { ...region, startMs: Math.round(span.start), endMs: Math.round(span.end) }
						: region,
				),
			}));
		},
		[pushState],
	);

	const handleAnnotationDelete = useCallback(
		(id: string) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.filter((r) => r.id !== id),
			}));
			if (selectedAnnotationId === id) {
				setSelectedAnnotationId(null);
			}
		},
		[selectedAnnotationId, pushState],
	);

	const handleAnnotationContentChange = useCallback(
		(id: string, content: string) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) => {
					if (region.id !== id) return region;
					if (region.type === "text") {
						return { ...region, content, textContent: content };
					} else if (region.type === "image") {
						return { ...region, content, imageContent: content };
					}
					return { ...region, content };
				}),
			}));
		},
		[pushState],
	);

	const handleAnnotationTypeChange = useCallback(
		(id: string, type: AnnotationRegion["type"]) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) => {
					if (region.id !== id) return region;
					const updatedRegion = { ...region, type };
					if (type === "text") {
						updatedRegion.content = region.textContent || "Enter text...";
					} else if (type === "image") {
						updatedRegion.content = region.imageContent || "";
						updatedRegion.ctaBlock = undefined;
					} else if (type === "figure") {
						updatedRegion.content = "";
						updatedRegion.ctaBlock = undefined;
						if (!region.figureData) {
							updatedRegion.figureData = { ...DEFAULT_FIGURE_DATA };
						}
					}
					return updatedRegion;
				}),
			}));
		},
		[pushState],
	);

	const handleAnnotationStyleChange = useCallback(
		(id: string, style: Partial<AnnotationRegion["style"]>) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) =>
					region.id === id ? { ...region, style: { ...region.style, ...style } } : region,
				),
			}));
		},
		[pushState],
	);

	const handleAnnotationFigureDataChange = useCallback(
		(id: string, figureData: FigureData) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) =>
					region.id === id ? { ...region, figureData } : region,
				),
			}));
		},
		[pushState],
	);

	const handleAnnotationPositionChange = useCallback(
		(id: string, position: { x: number; y: number }) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) =>
					region.id === id ? { ...region, position } : region,
				),
			}));
		},
		[pushState],
	);

	const handleAnnotationSizeChange = useCallback(
		(id: string, size: { width: number; height: number }) => {
			pushState((prev) => ({
				annotationRegions: prev.annotationRegions.map((region) =>
					region.id === id ? { ...region, size } : region,
				),
			}));
		},
		[pushState],
	);

	const handleInsertCtaTemplate = useCallback(
		(templateId: CtaTemplateId) => {
			const template = getCtaTemplateDefinition(templateId);
			const startMs = Math.max(0, Math.round(currentTimeRef.current * 1000));
			const roughDurationMs =
				(durationRef.current > 0 ? Math.round(durationRef.current * 1000) : 0) || 0;
			const endMs =
				roughDurationMs > 0
					? Math.min(roughDurationMs, startMs + template.durationMs)
					: startMs + template.durationMs;
			const id = `annotation-${nextAnnotationIdRef.current++}`;
			const zIndex = nextAnnotationZIndexRef.current++;
			const newRegion: AnnotationRegion = {
				id,
				startMs,
				endMs: Math.max(startMs + 800, endMs),
				type: "text",
				content: template.content,
				textContent: template.content,
				position: { ...template.position },
				size: { ...template.size },
				style: { ...template.style },
				zIndex,
				animation: { ...template.animation },
				ctaBlock: { ...template.ctaBlock },
			};

			pushState((prev) => ({ annotationRegions: [...prev.annotationRegions, newRegion] }));
			setSelectedAnnotationId(id);
			setSelectedZoomId(null);
			setSelectedTrimId(null);
			setSelectedSpeedId(null);
			setSelectedAudioTrackId(null);
			toast.success(ts("cta.inserted"));
		},
		[pushState, ts],
	);

	const handleSelectWhisperModel = useCallback(async () => {
		const result = await window.electronAPI.selectWhisperModelPath();
		if (result.canceled) {
			return;
		}

		if (!result.success || !result.path) {
			toast.error(result.message || "Failed to select a Whisper model file.");
			return;
		}

		setWhisperModelPath(result.path);
		toast.success(`Whisper model selected: ${result.path.split(/[\\/]/).pop() || result.path}`);
	}, []);

	const handleRefreshBackgroundRemoverDiagnostics = useCallback(async () => {
		setIsLoadingBackgroundRemoverDiagnostics(true);
		try {
			const diagnostics = await window.electronAPI.getBackgroundRemoverDiagnostics();
			setBackgroundRemoverDiagnostics(diagnostics);
		} catch (diagnosticsError) {
			console.warn("Unable to refresh backgroundremover diagnostics:", diagnosticsError);
		} finally {
			setIsLoadingBackgroundRemoverDiagnostics(false);
		}
	}, []);

	const handleInstallBackgroundRemover = useCallback(async () => {
		setIsInstallingBackgroundRemover(true);
		setBackgroundRemoverInstallProgress({
			stage: "starting",
			percent: 0,
			message: "Starting AI background remover installation",
		});

		try {
			const result = await window.electronAPI.installBackgroundRemoverRuntime();
			if (result.diagnostics) {
				setBackgroundRemoverDiagnostics(result.diagnostics);
			} else {
				const diagnostics = await window.electronAPI.getBackgroundRemoverDiagnostics();
				setBackgroundRemoverDiagnostics(diagnostics);
			}

			if (!result.success) {
				toast.error(result.message || "Failed to install AI background remover.");
				return;
			}

			setBackgroundRemoverInstallProgress({
				stage: "complete",
				percent: 100,
				message: result.message,
			});
			toast.success(result.message);
		} catch (installError) {
			console.error("Failed to install AI background remover:", installError);
			toast.error("Failed to install AI background remover.");
		} finally {
			setIsInstallingBackgroundRemover(false);
		}
	}, []);

	const handleGenerateWebcamAiCutout = useCallback(async () => {
		if (!webcamVideoSourcePath) {
			toast.error("No webcam recording is available for AI background removal.");
			return;
		}

		if (isInstallingBackgroundRemover) {
			toast.info("Wait for the AI background remover installation to finish first.");
			return;
		}

		if (
			backgroundRemoverDiagnostics &&
			backgroundRemoverDiagnostics.status !== "ready" &&
			backgroundRemoverDiagnostics.status !== "cpu-only"
		) {
			toast.error(
				backgroundRemoverDiagnostics.message ||
					"Install the AI background remover runtime before generating a cutout.",
			);
			return;
		}

		setIsGeneratingWebcamAiCutout(true);
		try {
			const result =
				await window.electronAPI.generateBackgroundRemoverWebcamCutout(webcamVideoSourcePath);

			if (result.diagnostics) {
				setBackgroundRemoverDiagnostics(result.diagnostics);
			}

			if (!result.success || !result.path) {
				toast.error(result.message || "Failed to generate AI webcam cutout.");
				return;
			}

			pushState({
				webcamCutoutBackend: "backgroundremover",
				webcamAiCutoutVideoPath: result.path,
			});
			toast.success(
				`AI webcam cutout ready: ${result.path.split(/[\\/]/).pop() || result.path}`,
			);
		} catch (generationError) {
			console.error("Failed to generate AI webcam cutout:", generationError);
			toast.error("Failed to generate AI webcam cutout.");
		} finally {
			setIsGeneratingWebcamAiCutout(false);
		}
	}, [
		backgroundRemoverDiagnostics,
		isInstallingBackgroundRemover,
		pushState,
		webcamVideoSourcePath,
	]);

	const handleSelectWebcamBackgroundImage = useCallback(async () => {
		const result = await window.electronAPI.selectWebcamBackgroundImage();
		if (result.canceled) {
			return;
		}

		if (!result.success || !result.path) {
			toast.error(result.message || "Failed to select a webcam background image.");
			return;
		}

		pushState({
			webcamBackgroundMode: "cutout-image",
			webcamBackgroundImagePath: result.path,
		});
		toast.success(
			`Webcam background image selected: ${result.path.split(/[\\/]/).pop() || result.path}`,
		);
	}, [pushState]);

	const handleSelectWebcamBackgroundVideo = useCallback(async () => {
		const result = await window.electronAPI.selectWebcamBackgroundVideo();
		if (result.canceled) {
			return;
		}

		if (!result.success || !result.path) {
			toast.error(result.message || "Failed to select a webcam background video.");
			return;
		}

		pushState({
			webcamBackgroundMode: "cutout-video",
			webcamBackgroundVideoPath: result.path,
		});
		toast.success(
			`Webcam background video selected: ${result.path.split(/[\\/]/).pop() || result.path}`,
		);
	}, [pushState]);

	const handleSelectWebcamSegmentationModel = useCallback(async () => {
		const result = await window.electronAPI.selectWebcamSegmentationModel();
		if (result.canceled) {
			return;
		}

		if (!result.success || !result.path) {
			toast.error(result.message || "Failed to select a webcam segmentation model.");
			return;
		}

		pushState({
			webcamSegmentationModelPath: result.path,
		});
		toast.success(
			`Webcam segmentation model selected: ${result.path.split(/[\\/]/).pop() || result.path}`,
		);
	}, [pushState]);

	const handleGenerateSubtitles = useCallback(async () => {
		const sourcePath =
			currentProjectMedia?.micAudioPath ??
			micAudioSourcePath ??
			currentProjectMedia?.screenVideoPath ??
			videoSourcePath;
		if (!sourcePath) {
			toast.error("No media loaded.");
			return;
		}

		if (!whisperModelPath) {
			toast.error("Select a local Whisper model file first.");
			return;
		}

		setIsGeneratingSubtitles(true);

		try {
			await new Promise((resolve) => window.setTimeout(resolve, 0));
			const extractedAudio = await extractWhisperAudioWav(sourcePath);
			const result = await window.electronAPI.transcribeAudioWithLocalWhisper(
				extractedAudio.wavData,
				whisperModelPath,
			);

			if (!result.success) {
				toast.error(result.message || "Failed to generate subtitles.");
				return;
			}

			const durationMs = Math.max(
				Math.round(duration * 1000),
				...(result.chunks ?? []).map((chunk) => Math.round(chunk.timestamp[1] * 1000)),
			);
			const chunks = result.chunks ?? [];
			const generatedSubtitles = buildSubtitleAnnotations(chunks, durationMs, {
				samples: extractedAudio.samples,
				sampleRate: extractedAudio.sampleRate,
			});
			if (generatedSubtitles.length === 0) {
				const hasOnlyMetaLabels =
					chunks.length > 0 && chunks.every((chunk) => isNonSpeechWhisperLabel(chunk.text));
				toast.error(
					hasOnlyMetaLabels
						? "Whisper detected only non-speech labels like “Russian” or “static”. This clip likely has no clean voice track."
						: "Whisper did not return any subtitle segments.",
				);
				return;
			}

			pushState((prev) => ({
				annotationRegions: replaceGeneratedSubtitleAnnotations(
					prev.annotationRegions,
					generatedSubtitles,
				),
			}));

			nextAnnotationZIndexRef.current =
				Math.max(
					0,
					...replaceGeneratedSubtitleAnnotations(annotationRegions, generatedSubtitles).map(
						(region) => region.zIndex,
					),
				) + 1;

			setSelectedAnnotationId(null);
			toast.success(`Generated ${generatedSubtitles.length} subtitle blocks.`);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "Failed to generate subtitles.");
		} finally {
			setIsGeneratingSubtitles(false);
		}
	}, [
		annotationRegions,
		currentProjectMedia,
		duration,
		micAudioSourcePath,
		pushState,
		videoSourcePath,
		whisperModelPath,
	]);

	const updateGeneratedSubtitles = useCallback(
		(transform: (subtitles: AnnotationRegion[]) => AnnotationRegion[], successMessage: string) => {
			const currentGenerated = annotationRegions
				.filter((annotation) => isGeneratedSubtitleAnnotation(annotation.id))
				.sort((left, right) => left.startMs - right.startMs);

			if (currentGenerated.length === 0) {
				toast.info(ts("subtitles.noGenerated"));
				return;
			}

			const nextGenerated = transform(currentGenerated);
			if (JSON.stringify(nextGenerated) === JSON.stringify(currentGenerated)) {
				toast.info(ts("subtitles.noChanges"));
				return;
			}

			const nextAnnotationRegions = replaceGeneratedSubtitleAnnotations(
				annotationRegions,
				nextGenerated,
			);
			pushState({
				annotationRegions: nextAnnotationRegions,
			});
			nextAnnotationZIndexRef.current =
				Math.max(0, ...nextAnnotationRegions.map((annotation) => annotation.zIndex)) + 1;
			setSelectedAnnotationId(null);
			toast.success(successMessage);
		},
		[annotationRegions, pushState, ts],
	);

	const handleApplySubtitleStylePreset = useCallback(
		(presetId: SubtitleStylePresetId) => {
			updateGeneratedSubtitles(
				(subtitles) => applySubtitleStylePreset(subtitles, presetId),
				ts("subtitles.styleApplied"),
			);
		},
		[ts, updateGeneratedSubtitles],
	);

	const handleMergeSubtitleFragments = useCallback(() => {
		updateGeneratedSubtitles(mergeShortSubtitleAnnotations, ts("subtitles.cleanupMerged"));
	}, [ts, updateGeneratedSubtitles]);

	const handleSplitSubtitleLines = useCallback(() => {
		updateGeneratedSubtitles(splitLongSubtitleAnnotations, ts("subtitles.cleanupSplit"));
	}, [ts, updateGeneratedSubtitles]);

	const handleReplaceSubtitleTerms = useCallback(() => {
		updateGeneratedSubtitles(applySubtitleTermReplacements, ts("subtitles.cleanupReplaced"));
	}, [ts, updateGeneratedSubtitles]);

	const handleCleanupSubtitlePunctuation = useCallback(() => {
		updateGeneratedSubtitles(cleanupSubtitlePunctuation, ts("subtitles.cleanupPunctuation"));
	}, [ts, updateGeneratedSubtitles]);

	const handleInsertSubtitleTimingOverlay = useCallback(
		(templateId: SubtitleTimingOverlayTemplateId) => {
			const overlayDraft = buildSubtitleTimingOverlayDraft(annotationRegions, templateId);
			if (!overlayDraft) {
				toast.info(ts("subtitles.overlayUnavailable"));
				return;
			}

			const template = getSubtitleTimingOverlayTemplateDefinition(templateId);
			const id = `annotation-${nextAnnotationIdRef.current++}`;
			const zIndex = nextAnnotationZIndexRef.current++;
			const newRegion: AnnotationRegion = {
				id,
				zIndex,
				...overlayDraft,
			};

			pushState((prev) => ({
				annotationRegions: [...prev.annotationRegions, newRegion],
			}));
			setSelectedAnnotationId(id);
			setSelectedZoomId(null);
			setSelectedTrimId(null);
			setSelectedSpeedId(null);
			setSelectedAudioTrackId(null);
			toast.success(ts(template.successKey));
		},
		[annotationRegions, pushState, ts],
	);

	useEffect(() => {
		const handleKeyDown = (e: KeyboardEvent) => {
			const mod = e.ctrlKey || e.metaKey;
			const key = e.key.toLowerCase();

			if (mod && key === "z" && !e.shiftKey) {
				e.preventDefault();
				e.stopPropagation();
				undo();
				return;
			}
			if (mod && (key === "y" || (key === "z" && e.shiftKey))) {
				e.preventDefault();
				e.stopPropagation();
				redo();
				return;
			}

			// Frame-step navigation (arrow keys, no modifiers)
			if (
				(e.key === "ArrowLeft" || e.key === "ArrowRight") &&
				!e.ctrlKey &&
				!e.metaKey &&
				!e.shiftKey &&
				!e.altKey
			) {
				const target = e.target;
				if (
					target instanceof HTMLInputElement ||
					target instanceof HTMLTextAreaElement ||
					target instanceof HTMLSelectElement ||
					(target instanceof HTMLElement &&
						(target.isContentEditable ||
							target.closest('[role="separator"], [role="slider"], [role="spinbutton"]')))
				) {
					return;
				}
				e.preventDefault();
				const video = videoPlaybackRef.current?.video;
				if (!video) {
					return;
				}
				const direction = e.key === "ArrowLeft" ? "backward" : "forward";
				const newTime = computeFrameStepTime(
					video.currentTime,
					Number.isFinite(video.duration) ? video.duration : durationRef.current,
					direction,
				);
				video.currentTime = newTime;
				return;
			}

			const isInput =
				e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

			if (e.key === "Tab" && !isInput) {
				e.preventDefault();
			}

			if (matchesShortcut(e, shortcuts.playPause, isMac)) {
				// Allow space only in inputs/textareas
				if (isInput) {
					return;
				}
				e.preventDefault();
				const playback = videoPlaybackRef.current;
				if (playback?.video) {
					playback.video.paused ? playback.play().catch(console.error) : playback.pause();
				}
			}
		};

		window.addEventListener("keydown", handleKeyDown, { capture: true });
		return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
	}, [undo, redo, shortcuts, isMac]);

	useEffect(() => {
		if (selectedZoomId && !zoomRegions.some((region) => region.id === selectedZoomId)) {
			setSelectedZoomId(null);
		}
	}, [selectedZoomId, zoomRegions]);

	useEffect(() => {
		if (selectedTrimId && !trimRegions.some((region) => region.id === selectedTrimId)) {
			setSelectedTrimId(null);
		}
	}, [selectedTrimId, trimRegions]);

	useEffect(() => {
		if (
			selectedAnnotationId &&
			!annotationRegions.some((region) => region.id === selectedAnnotationId)
		) {
			setSelectedAnnotationId(null);
		}
	}, [selectedAnnotationId, annotationRegions]);

	useEffect(() => {
		if (selectedSpeedId && !speedRegions.some((region) => region.id === selectedSpeedId)) {
			setSelectedSpeedId(null);
		}
	}, [selectedSpeedId, speedRegions]);

	const handleShowExportedFile = useCallback(async (filePath: string) => {
		try {
			const result = await window.electronAPI.revealInFolder(filePath);
			if (!result.success) {
				const errorMessage = result.error || result.message || "Failed to reveal item in folder.";
				console.error("Failed to reveal in folder:", errorMessage);
				toast.error(errorMessage);
			}
		} catch (error) {
			const errorMessage = String(error);
			console.error("Error calling revealInFolder IPC:", errorMessage);
			toast.error(`Error revealing in folder: ${errorMessage}`);
		}
	}, []);

	const handleExportSaved = useCallback(
		(formatLabel: "GIF" | "Video", filePath: string) => {
			setExportedFilePath(filePath);
			toast.success(`${formatLabel} exported successfully`, {
				description: filePath,
				action: {
					label: "Show in Folder",
					onClick: () => {
						void handleShowExportedFile(filePath);
					},
				},
			});
		},
		[handleShowExportedFile],
	);

	const handleSaveUnsavedExport = useCallback(async () => {
		if (!unsavedExport) return;
		try {
			const saveResult = await window.electronAPI.saveExportedVideo(
				unsavedExport.arrayBuffer,
				unsavedExport.fileName,
			);
			if (saveResult.canceled) {
				toast.info("Save dialog canceled. The finished export is still available below.");
			} else if (saveResult.success && saveResult.path) {
				setUnsavedExport(null);
				handleExportSaved(unsavedExport.format === "gif" ? "GIF" : "Video", saveResult.path);
			} else {
				toast.error(saveResult.message || "Failed to save export");
			}
		} catch (error) {
			console.error("Error saving unsaved export:", error);
			toast.error("Failed to save exported video");
		}
	}, [unsavedExport, handleExportSaved]);

	const handleExport = useCallback(
		async (settings: ExportSettings) => {
			if (!videoPath) {
				toast.error("No video loaded");
				return;
			}

			if (
				webcamCutoutBackend === "backgroundremover" &&
				webcamBackgroundMode !== "original" &&
				webcamVideoSourcePath &&
				!webcamAiCutoutVideoPath
			) {
				toast.error("Generate the AI webcam cutout before exporting with BackgroundRemover.");
				return;
			}

			const video = videoPlaybackRef.current?.video;
			if (!video) {
				toast.error("Video not ready");
				return;
			}

			let exportMicAudioPath = effectiveMicAudioPath;
			if (micVst3RenderSignature) {
				try {
					const renderedMicPath = await ensureRenderedMicVst3Audio();
					if (!renderedMicPath) {
						throw new Error("The mic FX stem could not be prepared for export.");
					}
					exportMicAudioPath = toFileUrl(renderedMicPath);
				} catch (error) {
					console.error("Failed to prepare the mic FX stem for export:", error);
					toast.error(
						error instanceof Error
							? error.message
							: "Failed to prepare the mic FX stem for export.",
					);
					return;
				}
			}

			setIsExporting(true);
			setExportProgress(null);
			setExportError(null);
			setExportedFilePath(null);

			try {
				const wasPlaying = isPlaying;
				if (wasPlaying) {
					videoPlaybackRef.current?.pause();
				}

				const sourceWidth = video.videoWidth || 1920;
				const sourceHeight = video.videoHeight || 1080;
				const aspectRatioValue =
					aspectRatio === "native"
						? getNativeAspectRatioValue(sourceWidth, sourceHeight, cropRegion)
						: getAspectRatioValue(aspectRatio);

				// Get preview CONTAINER dimensions for scaling
				const playbackRef = videoPlaybackRef.current;
				const containerElement = playbackRef?.containerRef?.current;
				const previewWidth = containerElement?.clientWidth || 1920;
				const previewHeight = containerElement?.clientHeight || 1080;

				if (settings.format === "gif" && settings.gifConfig) {
					// GIF Export
					const gifExporter = new GifExporter({
						videoUrl: videoPath,
						webcamVideoUrl: exportWebcamVideoPath || undefined,
						webcamAiCutoutVideoUrl: exportWebcamAiCutoutVideoPath || undefined,
						width: settings.gifConfig.width,
						height: settings.gifConfig.height,
						frameRate: settings.gifConfig.frameRate,
						loop: settings.gifConfig.loop,
						sizePreset: settings.gifConfig.sizePreset,
						wallpaper: effectiveWallpaper,
						zoomRegions,
						trimRegions,
						speedRegions,
						showShadow: shadowIntensity > 0,
						shadowIntensity,
						showBlur,
						mouseSpotlightEnabled,
						motionBlurAmount,
						borderRadius,
						padding,
						screenFramingMode,
						screenPosition,
						videoPadding: padding,
						cropRegion,
						annotationRegions,
						webcamLayoutPreset,
						webcamBackgroundMode,
						webcamBackgroundImagePath,
						webcamBackgroundVideoPath,
						webcamSegmentationModelPath,
						webcamMaskShape,
						webcamPosition,
						webcamContentPosition,
						webcamScale,
						webcamNoiseReduction,
						webcamCutoutThreshold,
						webcamCutoutFeather,
						webcamCutoutBlurStrength,
						webcamSegmentationQuality,
						webcamStackPosition,
						previewWidth,
						previewHeight,
						cursorTelemetry,
						onProgress: (progress: ExportProgress) => {
							setExportProgress(progress);
						},
					});

					exporterRef.current = gifExporter as unknown as VideoExporter;
					const result = await gifExporter.export();

					if (result.success && result.blob) {
						const arrayBuffer = await result.blob.arrayBuffer();
						const timestamp = Date.now();
						const fileName = `export-${timestamp}.gif`;

						const saveResult = await window.electronAPI.saveExportedVideo(arrayBuffer, fileName);

						if (saveResult.canceled) {
							setUnsavedExport({ arrayBuffer, fileName, format: "gif" });
							toast.info("Save dialog canceled. The finished GIF is still available below.");
						} else if (saveResult.success && saveResult.path) {
							setUnsavedExport(null);
							handleExportSaved("GIF", saveResult.path);
						} else {
							setExportError(saveResult.message || "Failed to save GIF");
							toast.error(saveResult.message || "Failed to save GIF");
						}
					} else {
						setExportError(result.error || "GIF export failed");
						toast.error(result.error || "GIF export failed");
					}
				} else {
					// MP4 Export
					const quality = settings.quality || exportQuality;
					let exportWidth: number;
					let exportHeight: number;
					let bitrate: number;

					if (quality === "source") {
						// Use source resolution
						exportWidth = sourceWidth;
						exportHeight = sourceHeight;

						if (aspectRatioValue === 1) {
							// Square (1:1): use smaller dimension to avoid codec limits
							const baseDimension = Math.floor(Math.min(sourceWidth, sourceHeight) / 2) * 2;
							exportWidth = baseDimension;
							exportHeight = baseDimension;
						} else if (aspectRatioValue > 1) {
							// Landscape: find largest even dimensions that exactly match aspect ratio
							const baseWidth = Math.floor(sourceWidth / 2) * 2;
							let found = false;
							for (let w = baseWidth; w >= 100 && !found; w -= 2) {
								const h = Math.round(w / aspectRatioValue);
								if (h % 2 === 0 && Math.abs(w / h - aspectRatioValue) < 0.0001) {
									exportWidth = w;
									exportHeight = h;
									found = true;
								}
							}
							if (!found) {
								exportWidth = baseWidth;
								exportHeight = Math.floor(baseWidth / aspectRatioValue / 2) * 2;
							}
						} else {
							// Portrait: find largest even dimensions that exactly match aspect ratio
							const baseHeight = Math.floor(sourceHeight / 2) * 2;
							let found = false;
							for (let h = baseHeight; h >= 100 && !found; h -= 2) {
								const w = Math.round(h * aspectRatioValue);
								if (w % 2 === 0 && Math.abs(w / h - aspectRatioValue) < 0.0001) {
									exportWidth = w;
									exportHeight = h;
									found = true;
								}
							}
							if (!found) {
								exportHeight = baseHeight;
								exportWidth = Math.floor((baseHeight * aspectRatioValue) / 2) * 2;
							}
						}

						// Calculate visually lossless bitrate matching screen recording optimization
						const totalPixels = exportWidth * exportHeight;
						bitrate = 30_000_000;
						if (totalPixels > 1920 * 1080 && totalPixels <= 2560 * 1440) {
							bitrate = 50_000_000;
						} else if (totalPixels > 2560 * 1440) {
							bitrate = 80_000_000;
						}
					} else {
						// Use quality-based target resolution
						const targetHeight = quality === "medium" ? 720 : 1080;

						// Calculate dimensions maintaining aspect ratio
						exportHeight = Math.floor(targetHeight / 2) * 2;
						exportWidth = Math.floor((exportHeight * aspectRatioValue) / 2) * 2;

						// Adjust bitrate for lower resolutions
						const totalPixels = exportWidth * exportHeight;
						if (totalPixels <= 1280 * 720) {
							bitrate = 10_000_000;
						} else if (totalPixels <= 1920 * 1080) {
							bitrate = 20_000_000;
						} else {
							bitrate = 30_000_000;
						}
					}

					const exporter = new VideoExporter({
						videoUrl: videoPath,
						webcamVideoUrl: exportWebcamVideoPath || undefined,
						webcamAiCutoutVideoUrl: exportWebcamAiCutoutVideoPath || undefined,
						micAudioUrl: exportMicAudioPath || undefined,
						systemAudioUrl: systemAudioPath || undefined,
						width: exportWidth,
						height: exportHeight,
						frameRate: 60,
						bitrate,
						codec: "avc1.640033",
						wallpaper: effectiveWallpaper,
						zoomRegions,
						trimRegions,
						speedRegions,
						showShadow: shadowIntensity > 0,
						shadowIntensity,
						showBlur,
						mouseSpotlightEnabled,
						motionBlurAmount,
						borderRadius,
						padding,
						safeZonePreset,
						screenFramingMode,
						screenPosition,
						cropRegion,
						annotationRegions,
						webcamLayoutPreset,
						webcamBackgroundMode,
						webcamBackgroundImagePath,
						webcamBackgroundVideoPath,
						webcamSegmentationModelPath,
						webcamMaskShape,
						webcamPosition,
						webcamContentPosition,
						webcamScale,
						webcamNoiseReduction,
						webcamCutoutThreshold,
						webcamCutoutFeather,
						webcamCutoutBlurStrength,
						webcamSegmentationQuality,
						webcamStackPosition,
						micAudio,
						systemAudio,
						audioDucking,
						previewWidth,
						previewHeight,
						cursorTelemetry,
						onProgress: (progress: ExportProgress) => {
							setExportProgress(progress);
						},
					});

					exporterRef.current = exporter;
					const result = await exporter.export();

					if (result.success && result.blob) {
						const arrayBuffer = await result.blob.arrayBuffer();
						const timestamp = Date.now();
						const fileName = `export-${timestamp}.mp4`;

						const saveResult = await window.electronAPI.saveExportedVideo(arrayBuffer, fileName);

						if (saveResult.canceled) {
							setUnsavedExport({ arrayBuffer, fileName, format: "mp4" });
							toast.info("Save dialog canceled. The finished video is still available below.");
						} else if (saveResult.success && saveResult.path) {
							setUnsavedExport(null);
							handleExportSaved("Video", saveResult.path);
						} else {
							setExportError(saveResult.message || "Failed to save video");
							toast.error(saveResult.message || "Failed to save video");
						}
					} else {
						setExportError(result.error || "Export failed");
						toast.error(result.error || "Export failed");
					}
				}

				if (wasPlaying) {
					videoPlaybackRef.current?.play();
				}
			} catch (error) {
				console.error("Export error:", error);
				const errorMessage = error instanceof Error ? error.message : "Unknown error";
				setExportError(errorMessage);
				toast.error(`Export failed: ${errorMessage}`);
			} finally {
				setIsExporting(false);
				exporterRef.current = null;
				// Reset dialog state to ensure it can be opened again on next export
				// This fixes the bug where second export doesn't show save dialog
				setShowExportDialog(false);
				setExportProgress(null);
			}
		},
		[
			videoPath,
			effectiveWebcamVideoPath,
			exportWebcamVideoPath,
			exportWebcamAiCutoutVideoPath,
			webcamAiCutoutVideoPath,
			webcamCutoutBackend,
			webcamVideoSourcePath,
			webcamVideoPath,
			effectiveMicAudioPath,
			systemAudioPath,
			zoomRegions,
			trimRegions,
			speedRegions,
			shadowIntensity,
			showBlur,
			mouseSpotlightEnabled,
			motionBlurAmount,
			borderRadius,
			padding,
			screenFramingMode,
			screenPosition,
			cropRegion,
			annotationRegions,
			isPlaying,
			aspectRatio,
			webcamLayoutPreset,
			webcamBackgroundMode,
			webcamBackgroundImagePath,
			webcamBackgroundVideoPath,
			webcamSegmentationModelPath,
			webcamMaskShape,
			webcamPosition,
			webcamContentPosition,
			webcamScale,
			webcamNoiseReduction,
			webcamCutoutThreshold,
			webcamCutoutFeather,
			webcamCutoutBlurStrength,
			webcamSegmentationQuality,
			webcamStackPosition,
			ensureRenderedMicVst3Audio,
			micVst3RenderSignature,
			micAudio,
			systemAudio,
			audioDucking,
			exportQuality,
			handleExportSaved,
			cursorTelemetry,
		],
	);

	const handleOpenExportDialog = useCallback(() => {
		if (!videoPath) {
			toast.error("No video loaded");
			return;
		}

		const video = videoPlaybackRef.current?.video;
		if (!video) {
			toast.error("Video not ready");
			return;
		}

		// Build export settings from current state
		const sourceWidth = video.videoWidth || 1920;
		const sourceHeight = video.videoHeight || 1080;
		const aspectRatioValue =
			aspectRatio === "native"
				? getNativeAspectRatioValue(sourceWidth, sourceHeight, cropRegion)
				: getAspectRatioValue(aspectRatio);
		const gifDimensions = calculateOutputDimensions(
			sourceWidth,
			sourceHeight,
			gifSizePreset,
			GIF_SIZE_PRESETS,
			aspectRatioValue,
		);

		const settings: ExportSettings = {
			format: exportFormat,
			quality: exportFormat === "mp4" ? exportQuality : undefined,
			gifConfig:
				exportFormat === "gif"
					? {
							frameRate: gifFrameRate,
							loop: gifLoop,
							sizePreset: gifSizePreset,
							width: gifDimensions.width,
							height: gifDimensions.height,
						}
					: undefined,
		};

		setShowExportDialog(true);
		setExportError(null);
		setExportedFilePath(null);

		// Start export immediately
		handleExport(settings);
	}, [
		videoPath,
		exportFormat,
		exportQuality,
		gifFrameRate,
		gifLoop,
		gifSizePreset,
		aspectRatio,
		cropRegion,
		handleExport,
	]);

	const handleCancelExport = useCallback(() => {
		if (exporterRef.current) {
			exporterRef.current.cancel();
			toast.info("Export canceled");
			setShowExportDialog(false);
			setIsExporting(false);
			setExportProgress(null);
			setExportError(null);
			setExportedFilePath(null);
		}
	}, []);

	if (loading) {
		return (
			<div className="flex items-center justify-center h-screen bg-background">
				<div className="text-foreground">Loading video...</div>
			</div>
		);
	}
	if (error) {
		return (
			<div className="flex items-center justify-center h-screen bg-background">
				<div className="flex flex-col items-center gap-3">
					<div className="text-destructive">{error}</div>
					<button
						type="button"
						onClick={handleLoadProject}
						className="px-3 py-1.5 rounded-md bg-[#34B27B] text-white text-sm hover:bg-[#34B27B]/90"
					>
						Load Project File
					</button>
				</div>
			</div>
		);
	}

	return (
		<div className="flex flex-col h-screen bg-[#09090b] text-slate-200 overflow-hidden selection:bg-[#34B27B]/30">
			<div
				className="h-10 flex-shrink-0 bg-[#09090b]/80 backdrop-blur-md border-b border-white/5 flex items-center justify-between px-6 z-50"
				style={{ WebkitAppRegion: "drag" } as React.CSSProperties}
			>
				<div
					className="flex-1 flex items-center gap-1"
					style={{ WebkitAppRegion: "no-drag" } as React.CSSProperties}
				>
					<div
						className={`flex items-center gap-1 px-2 py-1 rounded-md text-white/50 hover:text-white/90 hover:bg-white/10 transition-all duration-150 ${isMac ? "ml-14" : "ml-2"}`}
					>
						<Languages size={14} />
						<select
							value={locale}
							onChange={(e) => setLocale(e.target.value as Locale)}
							className="bg-transparent text-[11px] font-medium outline-none cursor-pointer appearance-none pr-1"
							style={{ color: "inherit" }}
						>
							{SUPPORTED_LOCALES.map((loc) => (
								<option key={loc} value={loc} className="bg-[#09090b] text-white">
									{getLocaleName(loc)}
								</option>
							))}
						</select>
					</div>
					<button
						type="button"
						onClick={handleLoadProject}
						className="flex items-center gap-1 px-2 py-1 rounded-md text-white/50 hover:text-white/90 hover:bg-white/10 transition-all duration-150 text-[11px] font-medium"
					>
						<FolderOpen size={14} />
						{ts("project.load")}
					</button>
					<button
						type="button"
						onClick={handleSaveProject}
						className="flex items-center gap-1 px-2 py-1 rounded-md text-white/50 hover:text-white/90 hover:bg-white/10 transition-all duration-150 text-[11px] font-medium"
					>
						<Save size={14} />
						{ts("project.save")}
					</button>
				</div>
			</div>

			<div className="flex-1 p-5 gap-4 flex min-h-0 relative">
				{/* Left Column - Video & Timeline */}
				<div className="flex-[7] flex flex-col gap-3 min-w-0 h-full">
					<PanelGroup direction="vertical" className="gap-3">
						{/* Top section: video preview and controls */}
						<Panel defaultSize={70} maxSize={70} minSize={40}>
							<div
								ref={playerContainerRef}
								className={
									isFullscreen
										? "fixed inset-0 z-[99999] w-full h-full flex flex-col items-center justify-center bg-[#09090b]"
										: "w-full h-full flex flex-col items-center justify-center bg-black/40 rounded-2xl border border-white/5 shadow-2xl overflow-hidden relative"
								}
							>
								{/* Video preview */}
								<div className="w-full flex justify-center items-center flex-auto mt-1.5">
									<div
										className="relative flex justify-center items-center w-auto h-full max-w-full box-border"
										style={{
											aspectRatio:
												aspectRatio === "native"
													? getNativeAspectRatioValue(
															videoPlaybackRef.current?.video?.videoWidth || 1920,
															videoPlaybackRef.current?.video?.videoHeight || 1080,
															cropRegion,
														)
													: getAspectRatioValue(aspectRatio),
										}}
									>
										<VideoPlayback
											key={`${videoPath || "no-video"}:${webcamVideoPath || "no-webcam"}:${webcamAiCutoutVideoPath || "no-ai-webcam"}:${webcamCutoutBackend}:${effectiveMicAudioPath || "no-mic"}:${systemAudioPath || "no-system"}`}
											aspectRatio={aspectRatio}
											ref={videoPlaybackRef}
											videoPath={videoPath || ""}
											webcamVideoPath={webcamVideoPath || undefined}
											webcamCutoutBackend={webcamCutoutBackend}
											webcamAiCutoutVideoPath={webcamAiCutoutVideoPath || undefined}
											micAudioPath={effectiveMicAudioPath || undefined}
											systemAudioPath={systemAudioPath || undefined}
											webcamLayoutPreset={webcamLayoutPreset}
											webcamBackgroundMode={webcamBackgroundMode}
											webcamBackgroundImagePath={webcamBackgroundImagePath}
											webcamBackgroundVideoPath={webcamBackgroundVideoPath}
											webcamSegmentationModelPath={webcamSegmentationModelPath}
											webcamMaskShape={webcamMaskShape}
											webcamPosition={webcamPosition}
											webcamContentPosition={webcamContentPosition}
											webcamScale={webcamScale}
											webcamNoiseReduction={webcamNoiseReduction}
											webcamCutoutThreshold={webcamCutoutThreshold}
											webcamCutoutFeather={webcamCutoutFeather}
											webcamCutoutBlurStrength={webcamCutoutBlurStrength}
											webcamSegmentationQuality={webcamSegmentationQuality}
											webcamStackPosition={webcamStackPosition}
											screenFramingMode={screenFramingMode}
											screenPosition={screenPosition}
											safeZonePreset={safeZonePreset}
											onWebcamPositionChange={(pos) => updateState({ webcamPosition: pos })}
											onWebcamPositionDragEnd={commitState}
											onScreenFramingModeChange={(mode) => pushState({ screenFramingMode: mode })}
											onScreenPositionChange={(pos) => updateState({ screenPosition: pos })}
											onScreenPositionDragEnd={commitState}
											onDurationChange={setDuration}
											onTimeUpdate={setCurrentTime}
											currentTime={currentTime}
											onPlayStateChange={setIsPlaying}
											onError={setError}
											wallpaper={effectiveWallpaper}
											zoomRegions={zoomRegions}
											selectedZoomId={selectedZoomId}
											onSelectZoom={handleSelectZoom}
											onZoomFocusChange={handleZoomFocusChange}
											onZoomFocusDragEnd={commitState}
											isPlaying={isPlaying}
											showShadow={shadowIntensity > 0}
											shadowIntensity={shadowIntensity}
											showBlur={showBlur}
											mouseSpotlightEnabled={mouseSpotlightEnabled}
											motionBlurAmount={motionBlurAmount}
											borderRadius={borderRadius}
											padding={padding}
											cropRegion={cropRegion}
											trimRegions={trimRegions}
											speedRegions={speedRegions}
											annotationRegions={annotationRegions}
											selectedAnnotationId={selectedAnnotationId}
											onSelectAnnotation={handleSelectAnnotation}
											onAnnotationPositionChange={handleAnnotationPositionChange}
											onAnnotationSizeChange={handleAnnotationSizeChange}
											cursorTelemetry={cursorTelemetry}
											micAudioMix={micAudio}
											systemAudioMix={systemAudio}
											audioDucking={audioDucking}
										/>
									</div>
								</div>
								{/* Playback controls */}
								<div className="w-full flex justify-center items-center h-12 flex-shrink-0 px-3 py-1.5 my-1.5">
									<div className="w-full max-w-[700px]">
										<PlaybackControls
											isPlaying={isPlaying}
											currentTime={currentTime}
											duration={duration}
											isFullscreen={isFullscreen}
											onToggleFullscreen={toggleFullscreen}
											onTogglePlayPause={togglePlayPause}
											onSeek={handleSeek}
										/>
									</div>
								</div>
							</div>
						</Panel>

						<PanelResizeHandle className="bg-[#09090b]/80 hover:bg-[#09090b] transition-colors rounded-full flex items-center justify-center">
							<div className="w-8 h-1 bg-white/20 rounded-full"></div>
						</PanelResizeHandle>

						{/* Timeline section */}
						<Panel defaultSize={30} maxSize={60} minSize={30}>
							<div className="h-full bg-[#09090b] rounded-2xl border border-white/5 shadow-lg overflow-hidden flex flex-col">
								<TimelineEditor
									videoDuration={duration}
									currentTime={currentTime}
									onSeek={handleSeek}
									cursorTelemetry={cursorTelemetry}
									zoomRegions={zoomRegions}
									onZoomAdded={handleZoomAdded}
									onZoomSuggested={handleZoomSuggested}
									onZoomSpanChange={handleZoomSpanChange}
									onZoomDelete={handleZoomDelete}
									selectedZoomId={selectedZoomId}
									onSelectZoom={handleSelectZoom}
									trimRegions={trimRegions}
									onTrimAdded={handleTrimAdded}
									onTrimSpanChange={handleTrimSpanChange}
									onTrimDelete={handleTrimDelete}
									selectedTrimId={selectedTrimId}
									onSelectTrim={handleSelectTrim}
									speedRegions={speedRegions}
									onSpeedAdded={handleSpeedAdded}
									onSpeedSpanChange={handleSpeedSpanChange}
									onSpeedDelete={handleSpeedDelete}
									selectedSpeedId={selectedSpeedId}
									onSelectSpeed={handleSelectSpeed}
									micAutomationPoints={micAudio.automationPoints}
									systemAutomationPoints={systemAudio.automationPoints}
									micWaveform={micWaveformState.data}
									systemWaveform={systemWaveformState.data}
									micWaveformLoading={micWaveformState.loading}
									systemWaveformLoading={systemWaveformState.loading}
									micSilenceRegions={micSilenceRegions}
									systemSilenceRegions={systemSilenceRegions}
									hasMicAudio={Boolean(micAudioPath)}
									hasSystemAudio={Boolean(systemAudioPath)}
									selectedAudioTrackId={selectedAudioTrackId}
									onSelectAudioTrack={setSelectedAudioTrackId}
									onAudioAutomationPointChange={handleAudioAutomationPointChange}
									onAudioAutomationPointAdd={handleAudioAutomationPointAdd}
									onAudioAutomationPointDelete={handleAudioAutomationPointDelete}
									annotationRegions={annotationRegions}
									onAnnotationAdded={handleAnnotationAdded}
									onAnnotationSpanChange={handleAnnotationSpanChange}
									onAnnotationDelete={handleAnnotationDelete}
									selectedAnnotationId={selectedAnnotationId}
									onSelectAnnotation={handleSelectAnnotation}
									aspectRatio={aspectRatio}
									onAspectRatioChange={(ar) =>
										pushState({
											aspectRatio: ar,
											webcamLayoutPreset:
												!isPortraitAspectRatio(ar) && webcamLayoutPreset === "vertical-stack"
													? "picture-in-picture"
													: webcamLayoutPreset,
										})
									}
								/>
							</div>
						</Panel>
					</PanelGroup>
				</div>

				{/* Right section: settings panel */}
				<div className="flex-[3] min-w-[280px] max-w-[420px] h-full min-h-0">
					<SettingsPanel
						selectedZoomDepth={
							selectedZoomId ? zoomRegions.find((z) => z.id === selectedZoomId)?.depth : null
						}
						onZoomDepthChange={(depth) => selectedZoomId && handleZoomDepthChange(depth)}
						selectedZoomFocusMode={
							selectedZoomId
								? (zoomRegions.find((z) => z.id === selectedZoomId)?.focusMode ?? "manual")
								: null
						}
						onZoomFocusModeChange={(mode) => selectedZoomId && handleZoomFocusModeChange(mode)}
						hasCursorTelemetry={cursorTelemetry.length > 0}
						selectedZoomId={selectedZoomId}
						onZoomDelete={handleZoomDelete}
						selectedTrimId={selectedTrimId}
						onTrimDelete={handleTrimDelete}
						shadowIntensity={shadowIntensity}
						onShadowChange={(v) => updateState({ shadowIntensity: v })}
						onShadowCommit={commitState}
						showBlur={showBlur}
						mouseSpotlightEnabled={mouseSpotlightEnabled}
						onMouseSpotlightEnabledChange={(enabled) =>
							pushState({ mouseSpotlightEnabled: enabled })
						}
						onBlurChange={(v) => pushState({ showBlur: v })}
						motionBlurAmount={motionBlurAmount}
						onMotionBlurChange={(v) => updateState({ motionBlurAmount: v })}
						onMotionBlurCommit={commitState}
						borderRadius={borderRadius}
						onBorderRadiusChange={(v) => updateState({ borderRadius: v })}
						onBorderRadiusCommit={commitState}
						padding={padding}
						onPaddingChange={(v) => updateState({ padding: v })}
						onPaddingCommit={commitState}
						cropRegion={cropRegion}
						onCropChange={(r) => pushState({ cropRegion: r })}
						aspectRatio={aspectRatio}
						hasWebcam={Boolean(webcamVideoPath)}
						webcamLayoutPreset={webcamLayoutPreset}
						onWebcamLayoutPresetChange={(preset) => pushState({ webcamLayoutPreset: preset })}
						webcamBackgroundMode={webcamBackgroundMode}
						webcamCutoutBackend={webcamCutoutBackend}
						webcamAiCutoutVideoPath={webcamAiCutoutVideoPath}
						backgroundRemoverDiagnostics={backgroundRemoverDiagnostics}
						isLoadingBackgroundRemoverDiagnostics={isLoadingBackgroundRemoverDiagnostics}
						backgroundRemoverInstallProgress={backgroundRemoverInstallProgress}
						isInstallingBackgroundRemover={isInstallingBackgroundRemover}
						isGeneratingWebcamAiCutout={isGeneratingWebcamAiCutout}
						onRefreshBackgroundRemoverDiagnostics={handleRefreshBackgroundRemoverDiagnostics}
						onInstallBackgroundRemover={handleInstallBackgroundRemover}
						onGenerateWebcamAiCutout={handleGenerateWebcamAiCutout}
						onWebcamCutoutBackendChange={(backend) => {
							pushState({ webcamCutoutBackend: backend });
							if (
								backend === "backgroundremover" &&
								!webcamAiCutoutVideoPath &&
								webcamVideoSourcePath &&
								(backgroundRemoverDiagnostics?.status === "ready" ||
									backgroundRemoverDiagnostics?.status === "cpu-only")
							) {
								void handleGenerateWebcamAiCutout();
							}
						}}
						onWebcamBackgroundModeChange={(mode) => {
							if (mode === "cutout-image" && !webcamBackgroundImagePath) {
								void handleSelectWebcamBackgroundImage();
								return;
							}
							if (mode === "cutout-video" && !webcamBackgroundVideoPath) {
								void handleSelectWebcamBackgroundVideo();
								return;
							}
							pushState({ webcamBackgroundMode: mode });
						}}
						webcamBackgroundImagePath={webcamBackgroundImagePath}
						webcamBackgroundVideoPath={webcamBackgroundVideoPath}
						webcamSegmentationModelPath={webcamSegmentationModelPath}
						onSelectWebcamBackgroundImage={handleSelectWebcamBackgroundImage}
						onSelectWebcamBackgroundVideo={handleSelectWebcamBackgroundVideo}
						onSelectWebcamSegmentationModel={handleSelectWebcamSegmentationModel}
						onClearWebcamBackgroundImage={() => pushState({ webcamBackgroundImagePath: null })}
						onClearWebcamBackgroundVideo={() => pushState({ webcamBackgroundVideoPath: null })}
						onClearWebcamSegmentationModel={() =>
							pushState({ webcamSegmentationModelPath: null })
						}
						webcamMaskShape={webcamMaskShape}
						onWebcamMaskShapeChange={(shape) => pushState({ webcamMaskShape: shape })}
						webcamContentPosition={webcamContentPosition}
						onWebcamContentPositionChange={(position) =>
							updateState({ webcamContentPosition: position })
						}
						onWebcamContentPositionCommit={commitState}
						webcamScale={webcamScale}
						onWebcamScaleChange={(scale) => updateState({ webcamScale: scale })}
						onWebcamScaleCommit={commitState}
						webcamNoiseReduction={webcamNoiseReduction}
						onWebcamNoiseReductionChange={(value) => updateState({ webcamNoiseReduction: value })}
						onWebcamNoiseReductionCommit={commitState}
						webcamCutoutThreshold={webcamCutoutThreshold}
						onWebcamCutoutThresholdChange={(value) => updateState({ webcamCutoutThreshold: value })}
						onWebcamCutoutThresholdCommit={commitState}
						webcamCutoutFeather={webcamCutoutFeather}
						onWebcamCutoutFeatherChange={(value) => updateState({ webcamCutoutFeather: value })}
						onWebcamCutoutFeatherCommit={commitState}
						webcamCutoutBlurStrength={webcamCutoutBlurStrength}
						onWebcamCutoutBlurStrengthChange={(value) =>
							updateState({ webcamCutoutBlurStrength: value })
						}
						onWebcamCutoutBlurStrengthCommit={commitState}
						webcamSegmentationQuality={webcamSegmentationQuality}
						onWebcamSegmentationQualityChange={(quality) =>
							pushState({ webcamSegmentationQuality: quality })
						}
						webcamStackPosition={webcamStackPosition}
						onWebcamStackPositionChange={(position) => pushState({ webcamStackPosition: position })}
						screenFramingMode={screenFramingMode}
						onScreenFramingModeChange={(mode) => pushState({ screenFramingMode: mode })}
						safeZonePreset={safeZonePreset}
						onSafeZonePresetChange={(preset) => pushState({ safeZonePreset: preset })}
						hasMicAudio={Boolean(micAudioPath)}
						hasSystemAudio={Boolean(systemAudioPath)}
						micAudio={micAudio}
						systemAudio={systemAudio}
						micWaveformLoading={micWaveformState.loading}
						systemWaveformLoading={systemWaveformState.loading}
						micLoudnessSuggestion={micLoudnessSuggestion}
						systemLoudnessSuggestion={systemLoudnessSuggestion}
						selectedAudioTrackId={selectedAudioTrackId}
						selectedTrimDurationMs={
							selectedTrimRegion
								? Math.max(0, selectedTrimRegion.endMs - selectedTrimRegion.startMs)
								: null
						}
						micSilenceRegionCount={micSilenceRegions.length}
						systemSilenceRegionCount={systemSilenceRegions.length}
						onApplyLoudnessLeveling={handleApplyLoudnessLeveling}
						onApplyLoudnessLevelingToAll={handleApplyLoudnessLevelingToAll}
						isAnalyzingDeadAir={micWaveformState.loading || systemWaveformState.loading}
						onMuteSelection={handleMuteSelection}
						onFadeInSelection={handleFadeInSelection}
						onFadeOutSelection={handleFadeOutSelection}
						onRemoveDeadAir={handleRemoveDeadAir}
						trimRegionCount={trimRegions.length}
						onAutoFadeAroundCuts={handleAutoFadeAroundCuts}
						availableVst3Plugins={availableVst3Plugins}
						selectedAvailableVst3PluginId={selectedAvailableVst3PluginId}
						isScanningVst3Plugins={isScanningVst3Plugins}
						onSelectedAvailableVst3PluginIdChange={setSelectedAvailableVst3PluginId}
						onRefreshVst3Plugins={refreshVst3Plugins}
						onPickCustomVst3Plugin={handlePickCustomVst3Plugin}
						onAddSelectedVst3PluginToMicChain={handleAddSelectedVst3PluginToMicChain}
						onToggleMicPluginChainEnabled={handleMicPluginChainEnabledChange}
						onToggleMicVst3PluginEnabled={handleMicVst3PluginEnabledChange}
						onToggleMicVst3PluginBypass={handleMicVst3PluginBypassChange}
						onOpenMicVst3PluginEditor={handleOpenMicVst3PluginEditor}
						onRemoveMicVst3Plugin={handleRemoveMicVst3Plugin}
						isOpeningMicVst3PluginId={openingMicVst3PluginId}
						isRenderingMicVst3Audio={isRenderingMicVst3Audio}
						micVst3RenderStatusMessage={micVst3RenderStatusMessage}
						micVst3RenderError={micVst3RenderError}
						onAudioTrackEnabledChange={handleAudioTrackEnabledChange}
						onAudioTrackBaseGainChange={handleAudioTrackBaseGainChange}
						onAudioTrackBaseGainCommit={commitState}
						onAddAudioAutomationPoint={handleAudioTrackAddAutomationPoint}
						audioDucking={audioDucking}
						onAudioDuckingChange={handleAudioDuckingChange}
						onAudioDuckingCommit={commitState}
						videoElement={videoPlaybackRef.current?.video || null}
						exportQuality={exportQuality}
						onExportQualityChange={setExportQuality}
						exportFormat={exportFormat}
						onExportFormatChange={setExportFormat}
						gifFrameRate={gifFrameRate}
						onGifFrameRateChange={setGifFrameRate}
						gifLoop={gifLoop}
						onGifLoopChange={setGifLoop}
						gifSizePreset={gifSizePreset}
						onGifSizePresetChange={setGifSizePreset}
						gifOutputDimensions={calculateOutputDimensions(
							videoPlaybackRef.current?.video?.videoWidth || 1920,
							videoPlaybackRef.current?.video?.videoHeight || 1080,
							gifSizePreset,
							GIF_SIZE_PRESETS,
							aspectRatio === "native"
								? getNativeAspectRatioValue(
										videoPlaybackRef.current?.video?.videoWidth || 1920,
										videoPlaybackRef.current?.video?.videoHeight || 1080,
										cropRegion,
									)
								: getAspectRatioValue(aspectRatio),
						)}
						onExport={handleOpenExportDialog}
						whisperModelPath={whisperModelPath}
						onSelectWhisperModel={handleSelectWhisperModel}
						onGenerateSubtitles={handleGenerateSubtitles}
						isGeneratingSubtitles={isGeneratingSubtitles}
						generatedSubtitleCount={generatedSubtitleCount}
						onApplySubtitleStylePreset={handleApplySubtitleStylePreset}
						onMergeSubtitleFragments={handleMergeSubtitleFragments}
						onSplitSubtitleLines={handleSplitSubtitleLines}
						onReplaceSubtitleTerms={handleReplaceSubtitleTerms}
						onCleanupSubtitlePunctuation={handleCleanupSubtitlePunctuation}
						onInsertSubtitleTimingOverlay={handleInsertSubtitleTimingOverlay}
						onInsertCtaTemplate={handleInsertCtaTemplate}
						selectedAnnotationId={selectedAnnotationId}
						annotationRegions={annotationRegions}
						onAnnotationContentChange={handleAnnotationContentChange}
						onAnnotationTypeChange={handleAnnotationTypeChange}
						onAnnotationStyleChange={handleAnnotationStyleChange}
						onAnnotationFigureDataChange={handleAnnotationFigureDataChange}
						onAnnotationDelete={handleAnnotationDelete}
						selectedSpeedId={selectedSpeedId}
						selectedSpeedValue={
							selectedSpeedId
								? (speedRegions.find((r) => r.id === selectedSpeedId)?.speed ?? null)
								: null
						}
						onSpeedChange={handleSpeedChange}
						onSpeedDelete={handleSpeedDelete}
						unsavedExport={unsavedExport}
						onSaveUnsavedExport={handleSaveUnsavedExport}
						exportedFilePath={exportedFilePath}
						onShowExportedFile={
							exportedFilePath ? () => void handleShowExportedFile(exportedFilePath) : undefined
						}
					/>
				</div>
			</div>

			<ExportDialog
				isOpen={showExportDialog}
				onClose={() => setShowExportDialog(false)}
				progress={exportProgress}
				isExporting={isExporting}
				error={exportError}
				onCancel={handleCancelExport}
				exportFormat={exportFormat}
				exportedFilePath={exportedFilePath || undefined}
				onShowInFolder={
					exportedFilePath ? () => void handleShowExportedFile(exportedFilePath) : undefined
				}
			/>
		</div>
	);
}
