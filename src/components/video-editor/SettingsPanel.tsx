import {
	Captions,
	Bug,
	Crop,
	Download,
	Film,
	FolderOpen,
	Image,
	Lock,
	LoaderCircle,
	Sparkles,
	Star,
	Scissors,
	Trash2,
	Unlock,
	X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useScopedT } from "@/contexts/I18nContext";
import type { AudioLoudnessSuggestion } from "@/lib/audioLoudness";
import type {
	BackgroundRemoverDiagnostics,
	BackgroundRemoverInstallProgress,
} from "@/lib/backgroundRemover";
import { CTA_TEMPLATES, type CtaTemplateId } from "@/lib/ctaTemplates";
import { WEBCAM_LAYOUT_PRESETS } from "@/lib/compositeLayout";
import type { ExportFormat, ExportQuality, GifFrameRate, GifSizePreset } from "@/lib/exporter";
import { GIF_FRAME_RATES, GIF_SIZE_PRESETS } from "@/lib/exporter";
import { SUBTITLE_STYLE_PRESETS, type SubtitleStylePresetId } from "@/lib/subtitles";
import {
	SUBTITLE_TIMING_OVERLAY_TEMPLATES,
	type SubtitleTimingOverlayTemplateId,
} from "@/lib/subtitleTimingOverlays";
import { cn } from "@/lib/utils";
import { DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH } from "@/lib/webcamBackground";
import { type AspectRatio, isPortraitAspectRatio } from "@/utils/aspectRatioUtils";
import { getTestId } from "@/utils/getTestId";
import { AnnotationSettingsPanel } from "./AnnotationSettingsPanel";
import { CropControl } from "./CropControl";
import { KeyboardShortcutsHelp } from "./KeyboardShortcutsHelp";
import { SocialPublishPanel } from "./SocialPublishPanel";
import {
	formatPlaybackSpeedLabel,
	MAX_PLAYBACK_SPEED,
	MIN_PLAYBACK_SPEED,
	SPEED_OPTIONS,
} from "./types";
import type {
	AnnotationRegion,
	AnnotationType,
	AudioDuckingSettings,
	AudioTrackId,
	AudioTrackMixSettings,
	CropRegion,
	FigureData,
	PlaybackSpeed,
	SafeZonePreset,
	ScreenFramingMode,
	WebcamBackgroundMode,
	WebcamLayoutPreset,
	WebcamMaskShape,
	WebcamStackPosition,
	ZoomDepth,
	ZoomFocusMode,
} from "./types";

interface SettingsPanelProps {
	selectedZoomDepth?: ZoomDepth | null;
	onZoomDepthChange?: (depth: ZoomDepth) => void;
	selectedZoomFocusMode?: ZoomFocusMode | null;
	onZoomFocusModeChange?: (mode: ZoomFocusMode) => void;
	hasCursorTelemetry?: boolean;
	selectedZoomId?: string | null;
	onZoomDelete?: (id: string) => void;
	selectedTrimId?: string | null;
	onTrimDelete?: (id: string) => void;
	shadowIntensity?: number;
	onShadowChange?: (intensity: number) => void;
	onShadowCommit?: () => void;
	showBlur?: boolean;
	mouseSpotlightEnabled?: boolean;
	onMouseSpotlightEnabledChange?: (enabled: boolean) => void;
	onBlurChange?: (showBlur: boolean) => void;
	motionBlurAmount?: number;
	onMotionBlurChange?: (amount: number) => void;
	onMotionBlurCommit?: () => void;
	borderRadius?: number;
	onBorderRadiusChange?: (radius: number) => void;
	onBorderRadiusCommit?: () => void;
	padding?: number;
	onPaddingChange?: (padding: number) => void;
	onPaddingCommit?: () => void;
	cropRegion?: CropRegion;
	onCropChange?: (region: CropRegion) => void;
	aspectRatio: AspectRatio;
	videoElement?: HTMLVideoElement | null;
	exportQuality?: ExportQuality;
	onExportQualityChange?: (quality: ExportQuality) => void;
	// Export format settings
	exportFormat?: ExportFormat;
	onExportFormatChange?: (format: ExportFormat) => void;
	gifFrameRate?: GifFrameRate;
	onGifFrameRateChange?: (rate: GifFrameRate) => void;
	gifLoop?: boolean;
	onGifLoopChange?: (loop: boolean) => void;
	gifSizePreset?: GifSizePreset;
	onGifSizePresetChange?: (preset: GifSizePreset) => void;
	gifOutputDimensions?: { width: number; height: number };
	onExport?: () => void;
	whisperModelPath?: string | null;
	onSelectWhisperModel?: () => void;
	onGenerateSubtitles?: () => void;
	isGeneratingSubtitles?: boolean;
	generatedSubtitleCount?: number;
	onApplySubtitleStylePreset?: (presetId: SubtitleStylePresetId) => void;
	onMergeSubtitleFragments?: () => void;
	onSplitSubtitleLines?: () => void;
	onReplaceSubtitleTerms?: () => void;
	onCleanupSubtitlePunctuation?: () => void;
	onInsertSubtitleTimingOverlay?: (templateId: SubtitleTimingOverlayTemplateId) => void;
	onInsertCtaTemplate?: (templateId: CtaTemplateId) => void;
	unsavedExport?: { arrayBuffer: ArrayBuffer; fileName: string; format: string } | null;
	onSaveUnsavedExport?: () => void;
	exportedFilePath?: string | null;
	onShowExportedFile?: () => void;
	selectedAnnotationId?: string | null;
	annotationRegions?: AnnotationRegion[];
	onAnnotationContentChange?: (id: string, content: string) => void;
	onAnnotationTypeChange?: (id: string, type: AnnotationType) => void;
	onAnnotationStyleChange?: (id: string, style: Partial<AnnotationRegion["style"]>) => void;
	onAnnotationFigureDataChange?: (id: string, figureData: FigureData) => void;
	onAnnotationDelete?: (id: string) => void;
	selectedSpeedId?: string | null;
	selectedSpeedValue?: PlaybackSpeed | null;
	onSpeedChange?: (speed: PlaybackSpeed) => void;
	onSpeedDelete?: (id: string) => void;
	hasWebcam?: boolean;
	webcamLayoutPreset?: WebcamLayoutPreset;
	onWebcamLayoutPresetChange?: (preset: WebcamLayoutPreset) => void;
	webcamBackgroundMode?: WebcamBackgroundMode;
	webcamCutoutBackend?: import("./types").WebcamCutoutBackend;
	webcamAiCutoutVideoPath?: string | null;
	backgroundRemoverDiagnostics?: BackgroundRemoverDiagnostics | null;
	isLoadingBackgroundRemoverDiagnostics?: boolean;
	backgroundRemoverInstallProgress?: BackgroundRemoverInstallProgress | null;
	isInstallingBackgroundRemover?: boolean;
	isGeneratingWebcamAiCutout?: boolean;
	onRefreshBackgroundRemoverDiagnostics?: () => void;
	onInstallBackgroundRemover?: () => void;
	onGenerateWebcamAiCutout?: () => void;
	onWebcamCutoutBackendChange?: (
		backend: import("./types").WebcamCutoutBackend,
	) => void;
	onWebcamBackgroundModeChange?: (mode: WebcamBackgroundMode) => void;
	webcamBackgroundImagePath?: string | null;
	webcamBackgroundVideoPath?: string | null;
	webcamSegmentationModelPath?: string | null;
	onSelectWebcamBackgroundImage?: () => void;
	onSelectWebcamBackgroundVideo?: () => void;
	onSelectWebcamSegmentationModel?: () => void;
	onClearWebcamBackgroundImage?: () => void;
	onClearWebcamBackgroundVideo?: () => void;
	onClearWebcamSegmentationModel?: () => void;
	webcamMaskShape?: import("./types").WebcamMaskShape;
	onWebcamMaskShapeChange?: (shape: import("./types").WebcamMaskShape) => void;
	webcamContentPosition?: import("./types").WebcamContentPosition;
	onWebcamContentPositionChange?: (position: import("./types").WebcamContentPosition) => void;
	onWebcamContentPositionCommit?: () => void;
	webcamScale?: number;
	onWebcamScaleChange?: (scale: number) => void;
	onWebcamScaleCommit?: () => void;
	webcamNoiseReduction?: number;
	onWebcamNoiseReductionChange?: (value: number) => void;
	onWebcamNoiseReductionCommit?: () => void;
	webcamCutoutThreshold?: number;
	onWebcamCutoutThresholdChange?: (value: number) => void;
	onWebcamCutoutThresholdCommit?: () => void;
	webcamCutoutFeather?: number;
	onWebcamCutoutFeatherChange?: (value: number) => void;
	onWebcamCutoutFeatherCommit?: () => void;
	webcamCutoutBlurStrength?: number;
	onWebcamCutoutBlurStrengthChange?: (value: number) => void;
	onWebcamCutoutBlurStrengthCommit?: () => void;
	webcamSegmentationQuality?: import("./types").WebcamSegmentationQuality;
	onWebcamSegmentationQualityChange?: (
		quality: import("./types").WebcamSegmentationQuality,
	) => void;
	webcamStackPosition?: WebcamStackPosition;
	onWebcamStackPositionChange?: (position: WebcamStackPosition) => void;
	screenFramingMode?: ScreenFramingMode;
	onScreenFramingModeChange?: (mode: ScreenFramingMode) => void;
	safeZonePreset?: SafeZonePreset;
	onSafeZonePresetChange?: (preset: SafeZonePreset) => void;
	hasMicAudio?: boolean;
	hasSystemAudio?: boolean;
	micAudio?: AudioTrackMixSettings;
	systemAudio?: AudioTrackMixSettings;
	micWaveformLoading?: boolean;
	systemWaveformLoading?: boolean;
	micLoudnessSuggestion?: AudioLoudnessSuggestion | null;
	systemLoudnessSuggestion?: AudioLoudnessSuggestion | null;
	selectedAudioTrackId?: AudioTrackId | null;
	selectedTrimDurationMs?: number | null;
	micSilenceRegionCount?: number;
	systemSilenceRegionCount?: number;
	isAnalyzingDeadAir?: boolean;
	onApplyLoudnessLeveling?: (trackId: AudioTrackId) => void;
	onApplyLoudnessLevelingToAll?: () => void;
	onMuteSelection?: () => void;
	onFadeInSelection?: () => void;
	onFadeOutSelection?: () => void;
	onRemoveDeadAir?: () => void;
	trimRegionCount?: number;
	onAutoFadeAroundCuts?: () => void;
	availableVst3Plugins?: import("./types").Vst3PluginDescriptor[];
	selectedAvailableVst3PluginId?: string | null;
	isScanningVst3Plugins?: boolean;
	onSelectedAvailableVst3PluginIdChange?: (pluginId: string | null) => void;
	onRefreshVst3Plugins?: () => void;
	onPickCustomVst3Plugin?: () => void;
	onAddSelectedVst3PluginToMicChain?: () => void;
	onToggleMicPluginChainEnabled?: (enabled: boolean) => void;
	onToggleMicVst3PluginEnabled?: (pluginId: string, enabled: boolean) => void;
	onToggleMicVst3PluginBypass?: (pluginId: string, bypassed: boolean) => void;
	onOpenMicVst3PluginEditor?: (pluginId: string) => void;
	onRemoveMicVst3Plugin?: (pluginId: string) => void;
	isOpeningMicVst3PluginId?: string | null;
	isRenderingMicVst3Audio?: boolean;
	micVst3RenderStatusMessage?: string | null;
	micVst3RenderError?: string | null;
	onAudioTrackEnabledChange?: (trackId: AudioTrackId, enabled: boolean) => void;
	onAudioTrackBaseGainChange?: (trackId: AudioTrackId, gain: number) => void;
	onAudioTrackBaseGainCommit?: () => void;
	onAddAudioAutomationPoint?: (trackId: AudioTrackId) => void;
	audioDucking?: AudioDuckingSettings;
	onAudioDuckingChange?: (patch: Partial<AudioDuckingSettings>, live?: boolean) => void;
	onAudioDuckingCommit?: () => void;
}

export default SettingsPanel;

const ZOOM_DEPTH_OPTIONS: Array<{ depth: ZoomDepth; label: string }> = [
	{ depth: 1, label: "1.25×" },
	{ depth: 2, label: "1.5×" },
	{ depth: 3, label: "1.8×" },
	{ depth: 4, label: "2.2×" },
	{ depth: 5, label: "3.5×" },
	{ depth: 6, label: "5×" },
];

export function SettingsPanel({
	selectedZoomDepth,
	onZoomDepthChange,
	selectedZoomFocusMode,
	onZoomFocusModeChange,
	hasCursorTelemetry = false,
	selectedZoomId,
	onZoomDelete,
	selectedTrimId,
	onTrimDelete,
	shadowIntensity = 0,
	onShadowChange,
	onShadowCommit,
	showBlur,
	mouseSpotlightEnabled = false,
	onMouseSpotlightEnabledChange,
	onBlurChange,
	motionBlurAmount = 0,
	onMotionBlurChange,
	onMotionBlurCommit,
	borderRadius = 0,
	onBorderRadiusChange,
	onBorderRadiusCommit,
	padding = 50,
	onPaddingChange,
	onPaddingCommit,
	cropRegion,
	onCropChange,
	aspectRatio,
	videoElement,
	exportQuality = "good",
	onExportQualityChange,
	exportFormat = "mp4",
	onExportFormatChange,
	gifFrameRate = 15,
	onGifFrameRateChange,
	gifLoop = true,
	onGifLoopChange,
	gifSizePreset = "medium",
	onGifSizePresetChange,
	gifOutputDimensions = { width: 1280, height: 720 },
	onExport,
	whisperModelPath,
	onSelectWhisperModel,
	onGenerateSubtitles,
	isGeneratingSubtitles = false,
	generatedSubtitleCount = 0,
	onApplySubtitleStylePreset,
	onMergeSubtitleFragments,
	onSplitSubtitleLines,
	onReplaceSubtitleTerms,
	onCleanupSubtitlePunctuation,
	onInsertSubtitleTimingOverlay,
	onInsertCtaTemplate,
	unsavedExport,
	onSaveUnsavedExport,
	exportedFilePath = null,
	onShowExportedFile,
	selectedAnnotationId,
	annotationRegions = [],
	onAnnotationContentChange,
	onAnnotationTypeChange,
	onAnnotationStyleChange,
	onAnnotationFigureDataChange,
	onAnnotationDelete,
	selectedSpeedId,
	selectedSpeedValue,
	onSpeedChange,
	onSpeedDelete,
	hasWebcam = false,
	webcamLayoutPreset = "picture-in-picture",
	onWebcamLayoutPresetChange,
	webcamBackgroundMode = "original",
	webcamCutoutBackend = "mediapipe",
	webcamAiCutoutVideoPath = null,
	backgroundRemoverDiagnostics = null,
	isLoadingBackgroundRemoverDiagnostics = false,
	backgroundRemoverInstallProgress = null,
	isInstallingBackgroundRemover = false,
	isGeneratingWebcamAiCutout = false,
	onRefreshBackgroundRemoverDiagnostics,
	onInstallBackgroundRemover,
	onGenerateWebcamAiCutout,
	onWebcamCutoutBackendChange,
	onWebcamBackgroundModeChange,
	webcamBackgroundImagePath,
	webcamBackgroundVideoPath,
	webcamSegmentationModelPath,
	onSelectWebcamBackgroundImage,
	onSelectWebcamBackgroundVideo,
	onSelectWebcamSegmentationModel,
	onClearWebcamBackgroundImage,
	onClearWebcamBackgroundVideo,
	onClearWebcamSegmentationModel,
	webcamMaskShape = "rectangle",
	onWebcamMaskShapeChange,
	webcamContentPosition = { cx: 0.5, cy: 0.5 },
	onWebcamContentPositionChange,
	onWebcamContentPositionCommit,
	webcamScale = 1,
	onWebcamScaleChange,
	onWebcamScaleCommit,
	webcamNoiseReduction = 0,
	onWebcamNoiseReductionChange,
	onWebcamNoiseReductionCommit,
	webcamCutoutThreshold = 0.55,
	onWebcamCutoutThresholdChange,
	onWebcamCutoutThresholdCommit,
	webcamCutoutFeather = 0.18,
	onWebcamCutoutFeatherChange,
	onWebcamCutoutFeatherCommit,
	webcamCutoutBlurStrength = 0,
	onWebcamCutoutBlurStrengthChange,
	onWebcamCutoutBlurStrengthCommit,
	webcamSegmentationQuality = "balanced",
	onWebcamSegmentationQualityChange,
	webcamStackPosition = "bottom",
	onWebcamStackPositionChange,
	screenFramingMode = "manual",
	onScreenFramingModeChange,
	safeZonePreset = "off",
	onSafeZonePresetChange,
	hasMicAudio = false,
	hasSystemAudio = false,
	micAudio,
	systemAudio,
	micWaveformLoading = false,
	systemWaveformLoading = false,
	micLoudnessSuggestion = null,
	systemLoudnessSuggestion = null,
	selectedAudioTrackId = null,
	selectedTrimDurationMs = null,
	micSilenceRegionCount = 0,
	systemSilenceRegionCount = 0,
	isAnalyzingDeadAir = false,
	onApplyLoudnessLeveling,
	onApplyLoudnessLevelingToAll,
	onMuteSelection,
	onFadeInSelection,
	onFadeOutSelection,
	onRemoveDeadAir,
	trimRegionCount = 0,
	onAutoFadeAroundCuts,
	availableVst3Plugins = [],
	selectedAvailableVst3PluginId = null,
	isScanningVst3Plugins = false,
	onSelectedAvailableVst3PluginIdChange,
	onRefreshVst3Plugins,
	onPickCustomVst3Plugin,
	onAddSelectedVst3PluginToMicChain,
	onToggleMicPluginChainEnabled,
	onToggleMicVst3PluginEnabled,
	onToggleMicVst3PluginBypass,
	onOpenMicVst3PluginEditor,
	onRemoveMicVst3Plugin,
	isOpeningMicVst3PluginId = null,
	isRenderingMicVst3Audio = false,
	micVst3RenderStatusMessage = null,
	micVst3RenderError = null,
	onAudioTrackEnabledChange,
	onAudioTrackBaseGainChange,
	onAudioTrackBaseGainCommit,
	onAddAudioAutomationPoint,
	audioDucking,
	onAudioDuckingChange,
	onAudioDuckingCommit,
}: SettingsPanelProps) {
	const t = useScopedT("settings");
	const [showCropModal, setShowCropModal] = useState(false);
	const cropSnapshotRef = useRef<CropRegion | null>(null);
	const [cropAspectLocked, setCropAspectLocked] = useState(false);
	const [cropAspectRatio, setCropAspectRatio] = useState("");

	const videoWidth = videoElement?.videoWidth || 1920;
	const videoHeight = videoElement?.videoHeight || 1080;
	const whisperModelName =
		whisperModelPath?.split(/[\\/]/).filter(Boolean).pop() || t("subtitles.noModelSelected");
	const webcamBackgroundImageName =
		webcamBackgroundImagePath?.split(/[\\/]/).filter(Boolean).pop() || null;
	const webcamBackgroundVideoName =
		webcamBackgroundVideoPath?.split(/[\\/]/).filter(Boolean).pop() || null;
	const webcamSegmentationModelName =
		webcamSegmentationModelPath?.split(/[\\/]/).filter(Boolean).pop() ||
		DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH.split("/").pop() ||
		t("layout.webcamSegmentationModelBundled");
	const webcamAiCutoutVideoName =
		webcamAiCutoutVideoPath?.split(/[\\/]/).filter(Boolean).pop() || null;
	const unsavedExportFileName = unsavedExport?.fileName?.split(/[\\/]/).filter(Boolean).pop() || null;
	const exportedFileName =
		exportedFilePath?.split(/[\\/]/).filter(Boolean).pop() || null;
	const showBackgroundRemoverInstallAction =
		Boolean(onInstallBackgroundRemover) &&
		(!backgroundRemoverDiagnostics ||
			backgroundRemoverDiagnostics.status === "missing-runtime" ||
			backgroundRemoverDiagnostics.status === "missing-ffmpeg" ||
			backgroundRemoverDiagnostics.status === "error");
	const micAudioState = micAudio ?? {
		enabled: true,
		baseGain: 1,
		automationPoints: [],
		pluginChain: { enabled: true, plugins: [] },
	};
	const systemAudioState = systemAudio ?? {
		enabled: true,
		baseGain: 1,
		automationPoints: [],
		pluginChain: { enabled: true, plugins: [] },
	};
	const duckingState = audioDucking ?? {
		enabled: false,
		amount: 0.6,
		threshold: 0.035,
		attackMs: 90,
		releaseMs: 260,
	};
	const preferredDeadAirSource =
		micSilenceRegionCount > 0 ? "microphone" : systemSilenceRegionCount > 0 ? "system" : null;
	const preferredDeadAirCount =
		preferredDeadAirSource === "microphone" ? micSilenceRegionCount : systemSilenceRegionCount;
	const selectedAudioTrackLabel =
		selectedAudioTrackId === "mic"
			? "Microphone"
			: selectedAudioTrackId === "system"
				? "System Audio"
				: null;
	const selectedTrimDurationLabel =
		typeof selectedTrimDurationMs === "number"
			? `${(selectedTrimDurationMs / 1000).toFixed(selectedTrimDurationMs >= 10000 ? 1 : 2)}s`
			: null;
	const formatDbfsLabel = (value: number | null | undefined) =>
		typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)} dBFS` : "n/a";

	const handleCropNumericChange = useCallback(
		(field: "x" | "y" | "width" | "height", pixelValue: number) => {
			if (!cropRegion || !onCropChange) return;

			const next = { ...cropRegion };
			switch (field) {
				case "x":
					next.x = Math.max(0, Math.min(pixelValue / videoWidth, 1 - next.width));
					break;
				case "y":
					next.y = Math.max(0, Math.min(pixelValue / videoHeight, 1 - next.height));
					break;
				case "width": {
					const newWidth = Math.max(0.05, Math.min(pixelValue / videoWidth, 1 - next.x));
					if (cropAspectLocked && next.width > 0 && next.height > 0) {
						const ratio = next.width / next.height;
						const newHeight = newWidth / ratio;
						if (next.y + newHeight <= 1) {
							next.width = newWidth;
							next.height = newHeight;
						}
					} else {
						next.width = newWidth;
					}
					break;
				}
				case "height": {
					const newHeight = Math.max(0.05, Math.min(pixelValue / videoHeight, 1 - next.y));
					if (cropAspectLocked && next.width > 0 && next.height > 0) {
						const ratio = next.width / next.height;
						const newWidth = newHeight * ratio;
						if (next.x + newWidth <= 1) {
							next.height = newHeight;
							next.width = newWidth;
						}
					} else {
						next.height = newHeight;
					}
					break;
				}
			}

			onCropChange(next);
		},
		[cropRegion, onCropChange, videoWidth, videoHeight, cropAspectLocked],
	);

	const applyCropAspectPreset = useCallback(
		(preset: string) => {
			if (!cropRegion || !onCropChange) return;

			setCropAspectRatio(preset);
			if (preset === "") {
				setCropAspectLocked(false);
				return;
			}

			const [wStr, hStr] = preset.split(":");
			const targetRatio = Number(wStr) / Number(hStr);
			const next = { ...cropRegion };

			const nextHeight = (next.width * videoWidth) / (targetRatio * videoHeight);
			if (next.y + nextHeight <= 1 && nextHeight >= 0.05) {
				next.height = nextHeight;
			} else {
				const nextWidth = (next.height * videoHeight * targetRatio) / videoWidth;
				if (next.x + nextWidth <= 1 && nextWidth >= 0.05) {
					next.width = nextWidth;
				}
			}

			onCropChange(next);
			setCropAspectLocked(true);
		},
		[cropRegion, onCropChange, videoWidth, videoHeight],
	);

	const getCropPixelValue = useCallback(
		(field: "x" | "y" | "width" | "height"): number => {
			if (!cropRegion) return 0;
			switch (field) {
				case "x":
					return Math.round(cropRegion.x * videoWidth);
				case "y":
					return Math.round(cropRegion.y * videoHeight);
				case "width":
					return Math.round(cropRegion.width * videoWidth);
				case "height":
					return Math.round(cropRegion.height * videoHeight);
			}
		},
		[cropRegion, videoWidth, videoHeight],
	);

	const zoomEnabled = Boolean(selectedZoomDepth);
	const trimEnabled = Boolean(selectedTrimId);

	const handleDeleteClick = () => {
		if (selectedZoomId && onZoomDelete) {
			onZoomDelete(selectedZoomId);
		}
	};

	const handleTrimDeleteClick = () => {
		if (selectedTrimId && onTrimDelete) {
			onTrimDelete(selectedTrimId);
		}
	};

	const handleCropToggle = () => {
		if (!showCropModal && cropRegion) {
			cropSnapshotRef.current = { ...cropRegion };
		}
		setShowCropModal(!showCropModal);
	};

	const handleCropCancel = () => {
		if (cropSnapshotRef.current && onCropChange) {
			onCropChange(cropSnapshotRef.current);
		}
		setShowCropModal(false);
	};

	// Find selected annotation
	const selectedAnnotation = selectedAnnotationId
		? annotationRegions.find((a) => a.id === selectedAnnotationId)
		: null;

	const canShowAnnotationSettings = Boolean(
		selectedAnnotation &&
			onAnnotationContentChange &&
			onAnnotationTypeChange &&
			onAnnotationStyleChange &&
			onAnnotationDelete,
	);
	const [panelMode, setPanelMode] = useState<"project" | "annotation">("project");

	useEffect(() => {
		setPanelMode(canShowAnnotationSettings ? "annotation" : "project");
	}, [canShowAnnotationSettings, selectedAnnotationId]);

	if (canShowAnnotationSettings && panelMode === "annotation") {
		return (
			<AnnotationSettingsPanel
				annotation={selectedAnnotation!}
				onContentChange={(content) => onAnnotationContentChange!(selectedAnnotation!.id, content)}
				onTypeChange={(type) => onAnnotationTypeChange!(selectedAnnotation!.id, type)}
				onStyleChange={(style) => onAnnotationStyleChange!(selectedAnnotation!.id, style)}
				onFigureDataChange={
					onAnnotationFigureDataChange
						? (figureData) => onAnnotationFigureDataChange(selectedAnnotation!.id, figureData)
						: undefined
				}
				onDelete={() => onAnnotationDelete!(selectedAnnotation!.id)}
				onBackToProjectSettings={() => setPanelMode("project")}
			/>
		);
	}

	return (
		<div className="flex-[2] min-w-0 min-h-0 bg-[#09090b] border border-white/5 rounded-2xl flex flex-col shadow-xl h-full overflow-hidden">
			<div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 pb-0">
				{canShowAnnotationSettings && selectedAnnotation && (
					<div className="mb-4 rounded-xl border border-[#34B27B]/20 bg-[#34B27B]/8 p-3">
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0">
								<div className="text-xs font-medium text-slate-100">
									{t("annotation.projectSettings")}
								</div>
								<p className="mt-1 text-[10px] leading-4 text-slate-400">
									{t("annotation.selectedHint")}
								</p>
							</div>
							<Button
								type="button"
								variant="outline"
								onClick={() => setPanelMode("annotation")}
								className="h-8 shrink-0 border-[#34B27B]/30 bg-[#34B27B]/10 px-3 text-[10px] text-slate-100 hover:bg-[#34B27B]/20 hover:text-white"
							>
								{t("annotation.editSelected")}
							</Button>
						</div>
					</div>
				)}
				<div className="mb-4">
					<div className="flex items-center justify-between mb-3">
						<span className="text-sm font-medium text-slate-200">{t("zoom.level")}</span>
						<div className="flex items-center gap-2">
							{zoomEnabled && selectedZoomDepth && (
								<span className="text-[10px] uppercase tracking-wider font-medium text-[#34B27B] bg-[#34B27B]/10 px-2 py-0.5 rounded-full">
									{ZOOM_DEPTH_OPTIONS.find((o) => o.depth === selectedZoomDepth)?.label}
								</span>
							)}
							<KeyboardShortcutsHelp />
						</div>
					</div>
					<div className="grid grid-cols-6 gap-1.5">
						{ZOOM_DEPTH_OPTIONS.map((option) => {
							const isActive = selectedZoomDepth === option.depth;
							return (
								<Button
									key={option.depth}
									type="button"
									disabled={!zoomEnabled}
									onClick={() => onZoomDepthChange?.(option.depth)}
									className={cn(
										"h-auto w-full rounded-lg border px-1 py-2 text-center shadow-sm transition-all",
										"duration-200 ease-out",
										zoomEnabled ? "opacity-100 cursor-pointer" : "opacity-40 cursor-not-allowed",
										isActive
											? "border-[#34B27B] bg-[#34B27B] text-white shadow-[#34B27B]/20"
											: "border-white/5 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/10 hover:text-slate-200",
									)}
								>
									<span className="text-xs font-semibold">{option.label}</span>
								</Button>
							);
						})}
					</div>
					{!zoomEnabled && (
						<p className="text-[10px] text-slate-500 mt-2 text-center">{t("zoom.selectRegion")}</p>
					)}
					{zoomEnabled && hasCursorTelemetry && (
						<div className="mt-3">
							<span className="text-sm font-medium text-slate-200 mb-2 block">
								{t("zoom.focusMode.title")}
							</span>
							<div className="grid grid-cols-2 gap-1.5">
								{(["manual", "auto"] as const).map((mode) => {
									const isActive = selectedZoomFocusMode === mode;
									return (
										<Button
											key={mode}
											type="button"
											onClick={() => onZoomFocusModeChange?.(mode)}
											className={cn(
												"h-auto w-full rounded-lg border px-2 py-2 text-center shadow-sm transition-all",
												"duration-200 ease-out cursor-pointer",
												isActive
													? "border-[#34B27B] bg-[#34B27B] text-white shadow-[#34B27B]/20"
													: "border-white/5 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/10 hover:text-slate-200",
											)}
										>
											<span className="text-xs font-semibold capitalize">
												{t(`zoom.focusMode.${mode}`)}
											</span>
										</Button>
									);
								})}
							</div>
							{selectedZoomFocusMode === "auto" && (
								<p className="text-[10px] text-slate-500 mt-1.5">
									{t("zoom.focusMode.autoDescription")}
								</p>
							)}
						</div>
					)}
					{zoomEnabled && (
						<Button
							onClick={handleDeleteClick}
							variant="destructive"
							size="sm"
							className="mt-2 w-full gap-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all h-8 text-xs"
						>
							<Trash2 className="w-3 h-3" />
							{t("zoom.deleteZoom")}
						</Button>
					)}
				</div>

				{trimEnabled && (
					<div className="mb-4">
						<Button
							onClick={handleTrimDeleteClick}
							variant="destructive"
							size="sm"
							className="w-full gap-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all h-8 text-xs"
						>
							<Trash2 className="w-3 h-3" />
							{t("trim.deleteRegion")}
						</Button>
					</div>
				)}

				{hasCursorTelemetry && (
					<div className="mb-4 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-3">
						<div className="flex items-start justify-between gap-3">
							<div>
								<div className="text-sm font-medium text-slate-200">
									{t("cursorSpotlight.title")}
								</div>
								<p className="mt-1 text-[10px] leading-4 text-slate-500">
									{t("cursorSpotlight.description")}
								</p>
							</div>
							<Switch
								checked={mouseSpotlightEnabled}
								onCheckedChange={onMouseSpotlightEnabledChange}
								className="data-[state=checked]:bg-[#34B27B]"
							/>
						</div>
					</div>
				)}

				<div className="mb-4">
					<div className="flex items-center justify-between mb-3">
						<span className="text-sm font-medium text-slate-200">{t("speed.playbackSpeed")}</span>
						{selectedSpeedId && selectedSpeedValue && (
							<span className="text-[10px] uppercase tracking-wider font-medium text-[#d97706] bg-[#d97706]/10 px-2 py-0.5 rounded-full">
								{SPEED_OPTIONS.find((o) => o.speed === selectedSpeedValue)?.label ??
									`${selectedSpeedValue}×`}
							</span>
						)}
					</div>
					<div className="grid grid-cols-7 gap-1.5">
						{SPEED_OPTIONS.map((option) => {
							const isActive = selectedSpeedValue === option.speed;
							return (
								<Button
									key={option.speed}
									type="button"
									disabled={!selectedSpeedId}
									onClick={() => onSpeedChange?.(option.speed)}
									className={cn(
										"h-auto w-full rounded-lg border px-1 py-2 text-center shadow-sm transition-all",
										"duration-200 ease-out",
										selectedSpeedId
											? "opacity-100 cursor-pointer"
											: "opacity-40 cursor-not-allowed",
										isActive
											? "border-[#d97706] bg-[#d97706] text-white shadow-[#d97706]/20"
											: "border-white/5 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/10 hover:text-slate-200",
									)}
								>
									<span className="text-xs font-semibold">{option.label}</span>
								</Button>
							);
						})}
					</div>
					{selectedSpeedId && (
						<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[11px] font-semibold text-slate-200">Custom Speed</div>
									<div className="text-[10px] text-slate-500">
										Apply any speed from {MIN_PLAYBACK_SPEED}x to {MAX_PLAYBACK_SPEED}x.
									</div>
									<div className="mt-1 text-[10px] text-[#d97706]">
										Current:{" "}
										{selectedSpeedValue ? formatPlaybackSpeedLabel(selectedSpeedValue) : "n/a"}
									</div>
								</div>
								<div className="w-[108px] shrink-0">
									<input
										type="number"
										min={MIN_PLAYBACK_SPEED}
										max={MAX_PLAYBACK_SPEED}
										step={0.05}
										value={selectedSpeedValue ?? ""}
										onChange={(event) => {
											const nextValue = Number(event.target.value);
											if (Number.isFinite(nextValue)) {
												onSpeedChange?.(nextValue);
											}
										}}
										className="h-9 w-full rounded-md border border-white/10 bg-white/5 px-2 text-sm font-medium text-slate-100 outline-none focus:border-[#d97706]/50 focus:ring-1 focus:ring-[#d97706]/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
									/>
								</div>
							</div>
						</div>
					)}
					{!selectedSpeedId && (
						<p className="text-[10px] text-slate-500 mt-2 text-center">{t("speed.selectRegion")}</p>
					)}
					{selectedSpeedId && (
						<Button
							onClick={() => selectedSpeedId && onSpeedDelete?.(selectedSpeedId)}
							variant="destructive"
							size="sm"
							className="mt-2 w-full gap-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 hover:border-red-500/30 transition-all h-8 text-xs"
						>
							<Trash2 className="w-3 h-3" />
							{t("speed.deleteRegion")}
						</Button>
					)}
				</div>

				<Accordion
					type="multiple"
					defaultValue={["layout", "effects", "background"]}
					className="space-y-1"
				>
					<AccordionItem value="layout" className="border-white/5 rounded-xl bg-white/[0.02] px-3">
						<AccordionTrigger className="py-2.5 hover:no-underline">
							<div className="flex items-center gap-2">
								<Sparkles className="w-4 h-4 text-[#34B27B]" />
								<span className="text-xs font-medium">{t("layout.title")}</span>
							</div>
						</AccordionTrigger>
						<AccordionContent className="pb-3">
							<div className="p-2 rounded-lg bg-white/5 border border-white/5">
								<div className="text-[10px] font-medium text-slate-300 mb-1.5">
									{t("layout.screenFraming")}
								</div>
								<div className="grid grid-cols-2 gap-1.5">
									{(
										[
											{ value: "manual", labelKey: "layout.screenFramingManual" },
											{
												value: "cursor-follow",
												labelKey: "layout.screenFramingFollowCursor",
											},
										] as Array<{ value: ScreenFramingMode; labelKey: string }>
									).map((mode) => (
										<Button
											key={mode.value}
											type="button"
											onClick={() => onScreenFramingModeChange?.(mode.value)}
											disabled={mode.value === "cursor-follow" && !hasCursorTelemetry}
											className={cn(
												"h-8 rounded-lg border text-xs shadow-sm transition-all",
												screenFramingMode === mode.value
													? "border-[#34B27B] bg-[#34B27B] text-white"
													: "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/20 hover:text-slate-200",
												mode.value === "cursor-follow" && !hasCursorTelemetry
													? "opacity-40 cursor-not-allowed"
													: "",
											)}
										>
											{t(mode.labelKey)}
										</Button>
									))}
								</div>
								<p className="mt-2 text-[10px] leading-4 text-slate-500">
									{t("layout.screenFramingFollowCursorHint")}
								</p>
							</div>
							{isPortraitAspectRatio(aspectRatio) && (
								<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="text-[10px] font-medium text-slate-300 mb-1.5">Safe Zones</div>
									<div className="grid grid-cols-4 gap-1.5">
										{(
											[
												{ value: "off", label: "Off" },
												{ value: "tiktok", label: "TikTok" },
												{ value: "reels", label: "Reels" },
												{ value: "shorts", label: "Shorts" },
											] as Array<{ value: SafeZonePreset; label: string }>
										).map((preset) => (
											<Button
												key={preset.value}
												type="button"
												onClick={() => onSafeZonePresetChange?.(preset.value)}
												className={cn(
													"h-8 rounded-lg border text-xs shadow-sm transition-all",
													safeZonePreset === preset.value
														? "border-[#34B27B] bg-[#34B27B] text-white"
														: "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/20 hover:text-slate-200",
												)}
											>
												{preset.label}
											</Button>
										))}
									</div>
									<p className="mt-2 text-[10px] leading-4 text-slate-500">
										Preview-only guides for vertical platform UI. They are not burned into export.
									</p>
								</div>
							)}
							{hasWebcam && (
								<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="text-[10px] font-medium text-slate-300 mb-1.5">
										{t("layout.preset")}
									</div>
									<Select
										value={webcamLayoutPreset}
										onValueChange={(value: WebcamLayoutPreset) =>
											onWebcamLayoutPresetChange?.(value)
										}
									>
										<SelectTrigger className="h-8 bg-black/20 border-white/10 text-xs">
											<SelectValue placeholder={t("layout.selectPreset")} />
										</SelectTrigger>
										<SelectContent>
											{WEBCAM_LAYOUT_PRESETS.filter(
												(preset) =>
													preset.value === "picture-in-picture" ||
													isPortraitAspectRatio(aspectRatio),
											).map((preset) => (
												<SelectItem key={preset.value} value={preset.value} className="text-xs">
													{preset.value === "picture-in-picture"
														? t("layout.pictureInPicture")
														: t("layout.verticalStack")}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</div>
							)}
							{hasWebcam && (
								<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="text-[10px] font-medium text-slate-300 mb-1.5">
										{t("layout.webcamBackground")}
									</div>
									<div className="grid grid-cols-4 gap-1.5">
										{(
											[
												{ value: "original", labelKey: "layout.webcamBackgroundOriginal" },
												{ value: "cutout", labelKey: "layout.webcamBackgroundCutout" },
												{ value: "cutout-blur", labelKey: "layout.webcamBackgroundBlur" },
												{
													value: "cutout-image",
													labelKey: "layout.webcamBackgroundImage",
												},
												{
													value: "cutout-video",
													labelKey: "layout.webcamBackgroundVideo",
												},
											] as Array<{ value: WebcamBackgroundMode; labelKey: string }>
										).map((mode) => (
											<Button
												key={mode.value}
												type="button"
												onClick={() => onWebcamBackgroundModeChange?.(mode.value)}
												className={cn(
													"h-8 rounded-lg border text-xs shadow-sm transition-all",
													webcamBackgroundMode === mode.value
														? "border-[#34B27B] bg-[#34B27B] text-white"
														: "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/20 hover:text-slate-200",
												)}
											>
												{t(mode.labelKey)}
											</Button>
										))}
									</div>
									<p className="mt-2 text-[10px] leading-4 text-slate-500">
										{t("layout.webcamBackgroundCutoutHint")}
									</p>
									<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
										<div className="flex items-center justify-between gap-2">
											<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
												{t("layout.webcamCutoutBackend")}
											</div>
											<Button
												type="button"
												variant="outline"
												onClick={onRefreshBackgroundRemoverDiagnostics}
												disabled={isLoadingBackgroundRemoverDiagnostics}
												className="h-7 border-white/10 bg-white/5 px-2 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white disabled:opacity-50"
											>
												{isLoadingBackgroundRemoverDiagnostics ? (
													<LoaderCircle className="h-3.5 w-3.5 animate-spin" />
												) : (
													t("layout.aiBackgroundRefresh")
												)}
											</Button>
										</div>
										<div className="mt-2 grid grid-cols-2 gap-2">
											<Button
												type="button"
												variant="outline"
												onClick={() => onWebcamCutoutBackendChange?.("mediapipe")}
												className={cn(
													"h-8 border text-[10px]",
													webcamCutoutBackend === "mediapipe"
														? "border-[#34B27B] bg-[#34B27B] text-white"
														: "border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white",
												)}
											>
												{t("layout.webcamCutoutBackendFast")}
											</Button>
											<Button
												type="button"
												variant="outline"
												onClick={() => onWebcamCutoutBackendChange?.("backgroundremover")}
												className={cn(
													"h-8 border text-[10px]",
													webcamCutoutBackend === "backgroundremover"
														? "border-[#34B27B] bg-[#34B27B] text-white"
														: "border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white",
												)}
											>
												{t("layout.webcamCutoutBackendAi")}
											</Button>
										</div>
										{backgroundRemoverDiagnostics && (
											<div className="mt-3 rounded-md border border-white/5 bg-white/[0.03] px-2.5 py-2">
												<div className="flex items-center justify-between gap-2">
													<div className="text-[10px] font-medium text-slate-200">
														{t("layout.aiBackgroundDiagnostics")}
													</div>
													<span
														className={cn(
															"rounded-full px-2 py-0.5 text-[10px] font-medium",
															backgroundRemoverDiagnostics.status === "ready"
																? "bg-[#34B27B]/15 text-[#6BE09A]"
																: backgroundRemoverDiagnostics.status === "cpu-only"
																	? "bg-amber-500/15 text-amber-300"
																	: "bg-red-500/15 text-red-300",
														)}
													>
														{t(`layout.aiBackgroundStatus.${backgroundRemoverDiagnostics.status}`)}
													</span>
												</div>
												<p className="mt-2 text-[10px] leading-4 text-slate-400">
													{backgroundRemoverDiagnostics.message}
												</p>
												<div className="mt-2 space-y-1 text-[10px] text-slate-500">
													<div>
														{t("layout.aiBackgroundGpu")}:{" "}
														{backgroundRemoverDiagnostics.gpuName ?? t("layout.aiBackgroundNone")}
													</div>
													<div>
														{t("layout.aiBackgroundFfmpeg")}:{" "}
														{backgroundRemoverDiagnostics.ffmpegPath ??
															t("layout.aiBackgroundNone")}
													</div>
													<div>
														{t("layout.aiBackgroundRecommended")}: gb=
														{backgroundRemoverDiagnostics.recommendedGpuBatchSize}, workers=
														{backgroundRemoverDiagnostics.recommendedWorkers}
													</div>
												</div>
											</div>
										)}
										{showBackgroundRemoverInstallAction && (
											<div className="mt-3 rounded-md border border-white/5 bg-white/[0.03] px-2.5 py-2">
												<div className="flex items-center justify-between gap-3">
													<div className="min-w-0">
														<div className="text-[10px] font-medium text-slate-200">
															{t("layout.aiBackgroundInstallTitle")}
														</div>
														<p className="mt-1 text-[10px] leading-4 text-slate-500">
															{t("layout.aiBackgroundInstallHint")}
														</p>
													</div>
													<Button
														type="button"
														variant="outline"
														onClick={onInstallBackgroundRemover}
														disabled={isInstallingBackgroundRemover}
														className="h-8 shrink-0 gap-2 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white disabled:opacity-50"
													>
														{isInstallingBackgroundRemover ? (
															<LoaderCircle className="h-3.5 w-3.5 animate-spin" />
														) : (
															<Download className="h-3.5 w-3.5" />
														)}
														{isInstallingBackgroundRemover
															? t("layout.aiBackgroundInstalling")
															: t("layout.aiBackgroundInstall")}
													</Button>
												</div>
												{backgroundRemoverInstallProgress && (
													<div className="mt-3">
														<div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-slate-400">
															<span>{backgroundRemoverInstallProgress.message}</span>
															<span className="font-mono text-slate-500">
																{backgroundRemoverInstallProgress.percent}%
															</span>
														</div>
														<div className="h-1.5 overflow-hidden rounded-full bg-white/10">
															<div
																className="h-full rounded-full bg-[#34B27B] transition-[width] duration-300"
																style={{
																	width: `${backgroundRemoverInstallProgress.percent}%`,
																}}
															/>
														</div>
													</div>
												)}
											</div>
										)}
										<div className="mt-3 rounded-md border border-white/5 bg-white/[0.03] px-2.5 py-2">
											<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
												{t("layout.aiBackgroundCutoutFile")}
											</div>
											<div
												className="mt-1 truncate text-xs font-medium text-slate-200"
												title={webcamAiCutoutVideoPath ?? ""}
											>
												{webcamAiCutoutVideoName ?? t("layout.aiBackgroundCutoutMissing")}
											</div>
											{webcamAiCutoutVideoPath && (
												<div
													className="mt-1 truncate font-mono text-[10px] text-slate-500"
													title={webcamAiCutoutVideoPath}
												>
													{webcamAiCutoutVideoPath}
												</div>
											)}
											<Button
												type="button"
												variant="outline"
												onClick={onGenerateWebcamAiCutout}
												disabled={
													!hasWebcam || isGeneratingWebcamAiCutout || isInstallingBackgroundRemover
												}
												className="mt-3 h-8 w-full gap-2 border-white/10 bg-white/5 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white disabled:opacity-50"
											>
												{isGeneratingWebcamAiCutout ? (
													<LoaderCircle className="h-3.5 w-3.5 animate-spin" />
												) : (
													<Sparkles className="h-3.5 w-3.5" />
												)}
												{isGeneratingWebcamAiCutout
													? t("layout.aiBackgroundGenerating")
													: t("layout.aiBackgroundGenerate")}
											</Button>
										</div>
									</div>
									{webcamBackgroundMode === "cutout-image" && (
										<div className="mt-2 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
											<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
												{t("layout.webcamBackgroundImageFile")}
											</div>
											<div
												className="mt-1 truncate text-xs font-medium text-slate-200"
												title={webcamBackgroundImagePath ?? ""}
											>
												{webcamBackgroundImageName ?? t("layout.webcamBackgroundImageMissing")}
											</div>
											{webcamBackgroundImagePath && (
												<div
													className="mt-1 truncate font-mono text-[10px] text-slate-500"
													title={webcamBackgroundImagePath}
												>
													{webcamBackgroundImagePath}
												</div>
											)}
											<div className="mt-3 grid grid-cols-2 gap-2">
												<Button
													type="button"
													variant="outline"
													onClick={onSelectWebcamBackgroundImage}
													className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
												>
													<FolderOpen className="w-3.5 h-3.5" />
													{t("layout.webcamBackgroundChooseImage")}
												</Button>
												<Button
													type="button"
													variant="outline"
													onClick={onClearWebcamBackgroundImage}
													disabled={!webcamBackgroundImagePath}
													className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px] disabled:opacity-40"
												>
													<Trash2 className="w-3.5 h-3.5" />
													{t("layout.webcamBackgroundClearImage")}
												</Button>
											</div>
										</div>
									)}
									{webcamBackgroundMode === "cutout-video" && (
										<div className="mt-2 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
											<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
												{t("layout.webcamBackgroundVideoFile")}
											</div>
											<div
												className="mt-1 truncate text-xs font-medium text-slate-200"
												title={webcamBackgroundVideoPath ?? ""}
											>
												{webcamBackgroundVideoName ?? t("layout.webcamBackgroundVideoMissing")}
											</div>
											{webcamBackgroundVideoPath && (
												<div
													className="mt-1 truncate font-mono text-[10px] text-slate-500"
													title={webcamBackgroundVideoPath}
												>
													{webcamBackgroundVideoPath}
												</div>
											)}
											<div className="mt-3 grid grid-cols-2 gap-2">
												<Button
													type="button"
													variant="outline"
													onClick={onSelectWebcamBackgroundVideo}
													className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
												>
													<Film className="w-3.5 h-3.5" />
													{t("layout.webcamBackgroundChooseVideo")}
												</Button>
												<Button
													type="button"
													variant="outline"
													onClick={onClearWebcamBackgroundVideo}
													disabled={!webcamBackgroundVideoPath}
													className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px] disabled:opacity-40"
												>
													<Trash2 className="w-3.5 h-3.5" />
													{t("layout.webcamBackgroundClearVideo")}
												</Button>
											</div>
										</div>
									)}
								</div>
							)}
							{hasWebcam && (
								<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">
											{t("layout.webcamDenoise")}
										</div>
										<span className="text-[10px] text-slate-500 font-mono">
											{Math.round(webcamNoiseReduction)}%
										</span>
									</div>
									<Slider
										value={[webcamNoiseReduction]}
										onValueChange={(values) => onWebcamNoiseReductionChange?.(values[0])}
										onValueCommit={() => onWebcamNoiseReductionCommit?.()}
										min={0}
										max={100}
										step={1}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
									<p className="mt-2 text-[10px] leading-4 text-slate-500">
										{t("layout.webcamDenoiseHint")}
									</p>
								</div>
							)}
							{hasWebcam && webcamBackgroundMode !== "original" && (
								<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="text-[10px] font-medium text-slate-300 mb-2">
										{t("layout.webcamCutoutTuning")}
									</div>
									{webcamCutoutBackend === "mediapipe" && (
										<div className="mb-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
											<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
												{t("layout.webcamSegmentationModel")}
											</div>
											<div
												className="mt-1 truncate text-xs font-medium text-slate-200"
												title={webcamSegmentationModelPath ?? ""}
											>
												{webcamSegmentationModelName}
											</div>
											{webcamSegmentationModelPath ? (
												<div
													className="mt-1 truncate font-mono text-[10px] text-slate-500"
													title={webcamSegmentationModelPath}
												>
													{webcamSegmentationModelPath}
												</div>
											) : (
												<p className="mt-1 text-[10px] leading-4 text-slate-500">
													{t("layout.webcamSegmentationModelBundled")}
												</p>
											)}
											<div className="mt-3 grid grid-cols-2 gap-2">
												<Button
													type="button"
													variant="outline"
													onClick={onSelectWebcamSegmentationModel}
													className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
												>
													<FolderOpen className="w-3.5 h-3.5" />
													{t("layout.webcamSegmentationModelChoose")}
												</Button>
												<Button
													type="button"
													variant="outline"
													onClick={onClearWebcamSegmentationModel}
													disabled={!webcamSegmentationModelPath}
													className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px] disabled:opacity-40"
												>
													<Trash2 className="w-3.5 h-3.5" />
													{t("layout.webcamSegmentationModelReset")}
												</Button>
											</div>
										</div>
									)}
									<div className="grid grid-cols-3 gap-1.5">
										{(
											[
												{ value: "fast", label: t("layout.segmentationFast") },
												{ value: "balanced", label: t("layout.segmentationBalanced") },
												{ value: "high", label: t("layout.segmentationHigh") },
											] as Array<{
												value: import("./types").WebcamSegmentationQuality;
												label: string;
											}>
										).map((quality) => (
											<Button
												key={quality.value}
												type="button"
												onClick={() => onWebcamSegmentationQualityChange?.(quality.value)}
												className={cn(
													"h-8 rounded-lg border text-xs shadow-sm transition-all",
													webcamSegmentationQuality === quality.value
														? "border-[#34B27B] bg-[#34B27B] text-white"
														: "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/20 hover:text-slate-200",
												)}
											>
												{quality.label}
											</Button>
										))}
									</div>
									<div className="mt-3 space-y-3">
										<div>
											<div className="flex items-center justify-between mb-1">
												<div className="text-[10px] font-medium text-slate-300">
													{t("layout.webcamMaskThreshold")}
												</div>
												<span className="text-[10px] text-slate-500 font-mono">
													{Math.round(webcamCutoutThreshold * 100)}%
												</span>
											</div>
											<Slider
												value={[webcamCutoutThreshold]}
												onValueChange={(values) => onWebcamCutoutThresholdChange?.(values[0])}
												onValueCommit={() => onWebcamCutoutThresholdCommit?.()}
												min={0.05}
												max={0.95}
												step={0.01}
												className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
											/>
										</div>
										<div>
											<div className="flex items-center justify-between mb-1">
												<div className="text-[10px] font-medium text-slate-300">
													{t("layout.webcamEdgeFeather")}
												</div>
												<span className="text-[10px] text-slate-500 font-mono">
													{Math.round(webcamCutoutFeather * 100)}%
												</span>
											</div>
											<Slider
												value={[webcamCutoutFeather]}
												onValueChange={(values) => onWebcamCutoutFeatherChange?.(values[0])}
												onValueCommit={() => onWebcamCutoutFeatherCommit?.()}
												min={0}
												max={0.6}
												step={0.01}
												className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
											/>
										</div>
										<div>
											<div className="flex items-center justify-between mb-1">
												<div className="text-[10px] font-medium text-slate-300">
													{t("layout.webcamMaskBlur")}
												</div>
												<span className="text-[10px] text-slate-500 font-mono">
													{webcamCutoutBlurStrength.toFixed(1)}px
												</span>
											</div>
											<Slider
												value={[webcamCutoutBlurStrength]}
												onValueChange={(values) => onWebcamCutoutBlurStrengthChange?.(values[0])}
												onValueCommit={() => onWebcamCutoutBlurStrengthCommit?.()}
												min={0}
												max={16}
												step={0.5}
												className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
											/>
										</div>
									</div>
									<p className="mt-2 text-[10px] leading-4 text-slate-500">
										{t("layout.webcamCutoutTuningHint")}
									</p>
								</div>
							)}
							{hasWebcam && webcamLayoutPreset === "picture-in-picture" && (
								<>
									{webcamBackgroundMode !== "original" && (
										<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
											<div className="text-[10px] font-medium text-slate-300 mb-2">
												{t("layout.webcamSubjectFraming")}
											</div>
											<div className="space-y-3">
												<div>
													<div className="flex items-center justify-between mb-1">
														<div className="text-[10px] font-medium text-slate-300">
															{t("layout.webcamSubjectHorizontal")}
														</div>
														<span className="text-[10px] text-slate-500 font-mono">
															{Math.round(webcamContentPosition.cx * 100)}%
														</span>
													</div>
													<Slider
														value={[webcamContentPosition.cx]}
														onValueChange={(values) =>
															onWebcamContentPositionChange?.({
																cx: values[0],
																cy: webcamContentPosition.cy,
															})
														}
														onValueCommit={() => onWebcamContentPositionCommit?.()}
														min={0}
														max={1}
														step={0.01}
														className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
													/>
												</div>
												<div>
													<div className="flex items-center justify-between mb-1">
														<div className="text-[10px] font-medium text-slate-300">
															{t("layout.webcamSubjectVertical")}
														</div>
														<span className="text-[10px] text-slate-500 font-mono">
															{Math.round(webcamContentPosition.cy * 100)}%
														</span>
													</div>
													<Slider
														value={[webcamContentPosition.cy]}
														onValueChange={(values) =>
															onWebcamContentPositionChange?.({
																cx: webcamContentPosition.cx,
																cy: values[0],
															})
														}
														onValueCommit={() => onWebcamContentPositionCommit?.()}
														min={0}
														max={1}
														step={0.01}
														className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
													/>
												</div>
											</div>
										</div>
									)}
									<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
										<div className="flex items-center justify-between mb-1">
											<div className="text-[10px] font-medium text-slate-300">
												{t("layout.webcamZoom")}
											</div>
											<span className="text-[10px] text-slate-500 font-mono">
												{webcamScale.toFixed(2)}x
											</span>
										</div>
										<Slider
											value={[webcamScale]}
											onValueChange={(values) => onWebcamScaleChange?.(values[0])}
											onValueCommit={() => onWebcamScaleCommit?.()}
											min={1}
											max={6}
											step={0.05}
											className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
										/>
									</div>
									<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
										<div className="text-[10px] font-medium text-slate-300 mb-1.5">
											{t("layout.webcamShape")}
										</div>
										<div className="grid grid-cols-4 gap-1.5">
											{(
												[
													{ value: "rectangle", label: "Rect" },
													{ value: "circle", label: "Circle" },
													{ value: "square", label: "Square" },
													{ value: "rounded", label: "Rounded" },
												] as Array<{ value: WebcamMaskShape; label: string }>
											).map((shape) => (
												<button
													key={shape.value}
													type="button"
													onClick={() => onWebcamMaskShapeChange?.(shape.value)}
													className={cn(
														"h-10 rounded-lg border flex flex-col items-center justify-center gap-0.5 transition-all",
														webcamMaskShape === shape.value
															? "bg-[#34B27B] border-[#34B27B] text-white"
															: "bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20 text-slate-400",
													)}
												>
													<svg
														width="16"
														height="16"
														viewBox="0 0 16 16"
														fill="none"
														xmlns="http://www.w3.org/2000/svg"
													>
														{shape.value === "rectangle" && (
															<rect
																x="1"
																y="3"
																width="14"
																height="10"
																rx="2"
																stroke="currentColor"
																strokeWidth="1.5"
															/>
														)}
														{shape.value === "circle" && (
															<circle
																cx="8"
																cy="8"
																r="6.5"
																stroke="currentColor"
																strokeWidth="1.5"
															/>
														)}
														{shape.value === "square" && (
															<rect
																x="2"
																y="2"
																width="12"
																height="12"
																rx="1"
																stroke="currentColor"
																strokeWidth="1.5"
															/>
														)}
														{shape.value === "rounded" && (
															<rect
																x="1"
																y="3"
																width="14"
																height="10"
																rx="5"
																stroke="currentColor"
																strokeWidth="1.5"
															/>
														)}
													</svg>
													<span className="text-[8px] leading-none">{shape.label}</span>
												</button>
											))}
										</div>
									</div>
								</>
							)}
							{hasWebcam && webcamLayoutPreset === "vertical-stack" && (
								<div className="mt-2 p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="text-[10px] font-medium text-slate-300 mb-1.5">
										{t("layout.webcamPosition")}
									</div>
									<div className="grid grid-cols-2 gap-1.5">
										{(
											[
												{ value: "top", labelKey: "layout.cameraTop" },
												{ value: "bottom", labelKey: "layout.cameraBottom" },
											] as Array<{ value: WebcamStackPosition; labelKey: string }>
										).map((position) => (
											<Button
												key={position.value}
												type="button"
												onClick={() => onWebcamStackPositionChange?.(position.value)}
												className={cn(
													"h-8 rounded-lg border text-xs shadow-sm transition-all",
													webcamStackPosition === position.value
														? "border-[#34B27B] bg-[#34B27B] text-white"
														: "border-white/10 bg-white/5 text-slate-400 hover:bg-white/10 hover:border-white/20 hover:text-slate-200",
												)}
											>
												{t(position.labelKey)}
											</Button>
										))}
									</div>
								</div>
							)}
						</AccordionContent>
					</AccordionItem>

					<AccordionItem value="effects" className="border-white/5 rounded-xl bg-white/[0.02] px-3">
						<AccordionTrigger className="py-2.5 hover:no-underline">
							<div className="flex items-center gap-2">
								<Sparkles className="w-4 h-4 text-[#34B27B]" />
								<span className="text-xs font-medium">{t("effects.title")}</span>
							</div>
						</AccordionTrigger>
						<AccordionContent className="pb-3">
							<div className="grid grid-cols-2 gap-2 mb-3">
								<div className="flex items-center justify-between p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="text-[10px] font-medium text-slate-300">
										{t("effects.blurBg")}
									</div>
									<Switch
										checked={showBlur}
										onCheckedChange={onBlurChange}
										className="data-[state=checked]:bg-[#34B27B] scale-90"
									/>
								</div>
							</div>

							<div className="grid grid-cols-2 gap-2">
								<div className="p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">
											{t("effects.motionBlur")}
										</div>
										<span className="text-[10px] text-slate-500 font-mono">
											{motionBlurAmount === 0 ? t("effects.off") : motionBlurAmount.toFixed(2)}
										</span>
									</div>
									<Slider
										value={[motionBlurAmount]}
										onValueChange={(values) => onMotionBlurChange?.(values[0])}
										onValueCommit={() => onMotionBlurCommit?.()}
										min={0}
										max={1}
										step={0.01}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
								</div>
								<div className="p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">
											{t("effects.shadow")}
										</div>
										<span className="text-[10px] text-slate-500 font-mono">
											{Math.round(shadowIntensity * 100)}%
										</span>
									</div>
									<Slider
										value={[shadowIntensity]}
										onValueChange={(values) => onShadowChange?.(values[0])}
										onValueCommit={() => onShadowCommit?.()}
										min={0}
										max={1}
										step={0.01}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
								</div>
								<div className="p-2 rounded-lg bg-white/5 border border-white/5">
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">
											{t("effects.roundness")}
										</div>
										<span className="text-[10px] text-slate-500 font-mono">{borderRadius}px</span>
									</div>
									<Slider
										value={[borderRadius]}
										onValueChange={(values) => onBorderRadiusChange?.(values[0])}
										onValueCommit={() => onBorderRadiusCommit?.()}
										min={0}
										max={16}
										step={0.5}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
								</div>
								<div
									className={`p-2 rounded-lg bg-white/5 border border-white/5 ${webcamLayoutPreset === "vertical-stack" ? "opacity-40 pointer-events-none" : ""}`}
								>
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">
											{t("effects.padding")}
										</div>
										<span className="text-[10px] text-slate-500 font-mono">
											{webcamLayoutPreset === "vertical-stack" ? "—" : `${padding}%`}
										</span>
									</div>
									<Slider
										value={[webcamLayoutPreset === "vertical-stack" ? 0 : padding]}
										onValueChange={(values) => onPaddingChange?.(values[0])}
										onValueCommit={() => onPaddingCommit?.()}
										min={0}
										max={100}
										step={1}
										disabled={webcamLayoutPreset === "vertical-stack"}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
								</div>
							</div>

							<Button
								onClick={handleCropToggle}
								variant="outline"
								className="w-full mt-2 gap-1.5 bg-white/5 text-slate-200 border-white/10 hover:bg-white/10 hover:border-white/20 hover:text-white text-[10px] h-8 transition-all"
							>
								<Crop className="w-3 h-3" />
								{t("crop.cropVideo")}
							</Button>
						</AccordionContent>
					</AccordionItem>
				</Accordion>

				<Accordion type="multiple" defaultValue={["audio", "subtitles"]} className="mt-4 space-y-1">
					{(hasMicAudio || hasSystemAudio) && (
						<AccordionItem
							value="audio"
							className="border-white/5 rounded-xl bg-white/[0.02] px-3"
						>
							<AccordionTrigger className="py-2.5 hover:no-underline">
								<div className="flex items-center gap-2">
									<Film className="w-4 h-4 text-[#34B27B]" />
									<span className="text-xs font-medium text-slate-200">Audio</span>
								</div>
							</AccordionTrigger>
							<AccordionContent className="pb-3">
								<p className="text-[10px] leading-4 text-slate-500">
							Separate mic and system tracks stay editable here. Add automation points at the
							current playhead, then fine-tune them in the timeline lanes.
								</p>
								<div className="mt-3 space-y-3">
							{[
								{
									id: "mic" as const,
									title: "Microphone",
									available: hasMicAudio,
									state: micAudioState,
								},
								{
									id: "system" as const,
									title: "System Audio",
									available: hasSystemAudio,
									state: systemAudioState,
								},
							]
								.filter((track) => track.available)
								.map((track) => (
									<div
										key={track.id}
										className="rounded-lg border border-white/5 bg-black/20 px-3 py-3"
									>
										<div className="flex items-center justify-between gap-3">
											<div>
												<div className="text-[11px] font-semibold text-slate-200">
													{track.title}
												</div>
												<div className="text-[10px] text-slate-500">
													{track.state.automationPoints.length} automation points
												</div>
											</div>
											<Switch
												checked={track.state.enabled}
												onCheckedChange={(checked) =>
													onAudioTrackEnabledChange?.(track.id, checked)
												}
											/>
										</div>
										<div className="mt-3">
											<div className="flex items-center justify-between mb-1">
												<div className="text-[10px] font-medium text-slate-300">Base Gain</div>
												<span className="text-[10px] text-slate-500 font-mono">
													{track.state.baseGain.toFixed(2)}x
												</span>
											</div>
											<Slider
												value={[track.state.baseGain]}
												onValueChange={(values) =>
													onAudioTrackBaseGainChange?.(track.id, values[0])
												}
												onValueCommit={() => onAudioTrackBaseGainCommit?.()}
												min={0}
												max={2}
												step={0.01}
												className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
											/>
										</div>
										<Button
											type="button"
											variant="outline"
											onClick={() => onAddAudioAutomationPoint?.(track.id)}
											className="mt-3 h-8 w-full border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
										>
											Add automation point at playhead
										</Button>
									</div>
								))}
						</div>

						<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[11px] font-semibold text-slate-200">
										Loudness Leveling
									</div>
									<div className="text-[10px] text-slate-500">
										Estimates integrated level from the separated waveform and updates base
										gain for preview and export together.
									</div>
								</div>
								<Button
									type="button"
									variant="outline"
									onClick={onApplyLoudnessLevelingToAll}
									disabled={
										!onApplyLoudnessLevelingToAll ||
										(!micLoudnessSuggestion && !systemLoudnessSuggestion)
									}
									className="h-8 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white"
								>
									Level both
								</Button>
							</div>
							<div className="mt-3 space-y-2">
								{[
									{
										id: "mic" as const,
										title: "Microphone",
										loading: micWaveformLoading,
										suggestion: micLoudnessSuggestion,
										available: hasMicAudio,
									},
									{
										id: "system" as const,
										title: "System Audio",
										loading: systemWaveformLoading,
										suggestion: systemLoudnessSuggestion,
										available: hasSystemAudio,
									},
								]
									.filter((track) => track.available)
									.map((track) => (
										<div
											key={`${track.id}-loudness`}
											className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-3"
										>
											<div className="flex items-start justify-between gap-3">
												<div className="min-w-0">
													<div className="text-[11px] font-semibold text-slate-200">
														{track.title}
													</div>
													<div className="mt-0.5 text-[10px] text-slate-500">
														{track.loading
															? "Analyzing waveform…"
															: track.suggestion
																? `${formatDbfsLabel(track.suggestion.measuredDbfs)} -> ${formatDbfsLabel(track.suggestion.targetDbfs)}`
																: "Waveform estimate not ready yet"}
													</div>
													{track.suggestion && (
														<div className="mt-1 text-[10px] text-slate-500">
															Mode: {track.suggestion.analysisLabel}. Suggested gain{" "}
															{track.suggestion.suggestedBaseGain.toFixed(2)}x
															{track.suggestion.clampedByPeak
																? " (peak-limited)"
																: track.suggestion.clampedByRange
																	? " (range-limited)"
																	: ""}
														</div>
													)}
												</div>
												<Button
													type="button"
													variant="outline"
													onClick={() => onApplyLoudnessLeveling?.(track.id)}
													disabled={
														!onApplyLoudnessLeveling || track.loading || !track.suggestion
													}
													className="h-8 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white"
												>
													Level
												</Button>
											</div>
										</div>
									))}
							</div>
						</div>

						<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[11px] font-semibold text-slate-200">
										Selection Actions
									</div>
									<div className="text-[10px] text-slate-500">
										Uses the selected trim range as the current selection window for the active
										audio lane.
									</div>
								</div>
								<div className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300">
									{selectedTrimDurationLabel ?? "No selection"}
								</div>
							</div>
							<div className="mt-3 text-[10px] text-slate-500">
								{trimEnabled && selectedAudioTrackLabel
									? `Target: ${selectedAudioTrackLabel}. Actions below only affect that lane.`
									: trimEnabled
										? "Pick the mic or system lane first, then apply the selection action."
										: "Select a trim region in the timeline first to use mute/fade actions."}
							</div>
							<div className="mt-3 grid grid-cols-3 gap-2">
								<Button
									type="button"
									variant="outline"
									onClick={onMuteSelection}
									disabled={!onMuteSelection || !trimEnabled || !selectedAudioTrackLabel}
									className="h-8 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
								>
									Mute
								</Button>
								<Button
									type="button"
									variant="outline"
									onClick={onFadeInSelection}
									disabled={!onFadeInSelection || !trimEnabled || !selectedAudioTrackLabel}
									className="h-8 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
								>
									Fade In
								</Button>
								<Button
									type="button"
									variant="outline"
									onClick={onFadeOutSelection}
									disabled={!onFadeOutSelection || !trimEnabled || !selectedAudioTrackLabel}
									className="h-8 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
								>
									Fade Out
								</Button>
							</div>
						</div>

						<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[11px] font-semibold text-slate-200">
										Speech-driven Auto Ducking
									</div>
									<div className="text-[10px] text-slate-500">
										Ducks system audio under the mic track.
									</div>
								</div>
								<Switch
									checked={duckingState.enabled}
									onCheckedChange={(checked) => onAudioDuckingChange?.({ enabled: checked }, false)}
								/>
							</div>
							<div className="mt-3 space-y-3">
								<div>
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">Duck Amount</div>
										<span className="text-[10px] text-slate-500 font-mono">
											{Math.round(duckingState.amount * 100)}%
										</span>
									</div>
									<Slider
										value={[duckingState.amount * 100]}
										onValueChange={(values) =>
											onAudioDuckingChange?.({ amount: values[0] / 100 }, true)
										}
										onValueCommit={() => onAudioDuckingCommit?.()}
										min={0}
										max={100}
										step={1}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
								</div>
								<div>
									<div className="flex items-center justify-between mb-1">
										<div className="text-[10px] font-medium text-slate-300">Threshold</div>
										<span className="text-[10px] text-slate-500 font-mono">
											{duckingState.threshold.toFixed(3)}
										</span>
									</div>
									<Slider
										value={[duckingState.threshold * 1000]}
										onValueChange={(values) =>
											onAudioDuckingChange?.({ threshold: values[0] / 1000 }, true)
										}
										onValueCommit={() => onAudioDuckingCommit?.()}
										min={5}
										max={200}
										step={1}
										className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
									/>
								</div>
								<div className="grid grid-cols-2 gap-3">
									<div>
										<div className="flex items-center justify-between mb-1">
											<div className="text-[10px] font-medium text-slate-300">Attack</div>
											<span className="text-[10px] text-slate-500 font-mono">
												{Math.round(duckingState.attackMs)}ms
											</span>
										</div>
										<Slider
											value={[duckingState.attackMs]}
											onValueChange={(values) =>
												onAudioDuckingChange?.({ attackMs: values[0] }, true)
											}
											onValueCommit={() => onAudioDuckingCommit?.()}
											min={0}
											max={1000}
											step={10}
											className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
										/>
									</div>
									<div>
										<div className="flex items-center justify-between mb-1">
											<div className="text-[10px] font-medium text-slate-300">Release</div>
											<span className="text-[10px] text-slate-500 font-mono">
												{Math.round(duckingState.releaseMs)}ms
											</span>
										</div>
										<Slider
											value={[duckingState.releaseMs]}
											onValueChange={(values) =>
												onAudioDuckingChange?.({ releaseMs: values[0] }, true)
											}
											onValueCommit={() => onAudioDuckingCommit?.()}
											min={0}
											max={3000}
											step={10}
											className="w-full [&_[role=slider]]:bg-[#34B27B] [&_[role=slider]]:border-[#34B27B] [&_[role=slider]]:h-3 [&_[role=slider]]:w-3"
										/>
									</div>
								</div>
							</div>
						</div>

						<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[11px] font-semibold text-slate-200">
										Dead Air Cleanup
									</div>
									<div className="text-[10px] text-slate-500">
										Detects long pauses from the audio waveform and converts them into trim
										regions.
									</div>
								</div>
								<div className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300">
									{isAnalyzingDeadAir
										? "Analyzing…"
										: preferredDeadAirSource
											? `${preferredDeadAirCount} candidate${preferredDeadAirCount === 1 ? "" : "s"}`
											: "No gaps"}
								</div>
							</div>
							<div className="mt-3 text-[10px] text-slate-500">
								{preferredDeadAirSource
									? `Source: ${preferredDeadAirSource}. Existing trims are preserved and duplicate gaps are skipped.`
									: "Waveform analysis needs a separated mic or system track before dead air can be removed."}
							</div>
							<Button
								type="button"
								onClick={onRemoveDeadAir}
								disabled={!onRemoveDeadAir || isAnalyzingDeadAir || preferredDeadAirCount === 0}
								className="mt-3 h-8 w-full bg-[#34B27B] text-white hover:bg-[#34B27B]/90 text-[10px]"
							>
								{isAnalyzingDeadAir ? (
									<LoaderCircle className="mr-2 h-3.5 w-3.5 animate-spin" />
								) : (
									<Scissors className="mr-2 h-3.5 w-3.5" />
								)}
								Remove dead air
							</Button>
						</div>

						<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
							<div className="flex items-center justify-between gap-3">
								<div>
									<div className="text-[11px] font-semibold text-slate-200">
										Auto Fade Around Cuts
									</div>
									<div className="text-[10px] text-slate-500">
										Adds short fade-out and fade-in automation around each trim boundary so
										audio cuts land cleaner.
									</div>
								</div>
								<div className="rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-slate-300">
									{trimRegionCount} cut{trimRegionCount === 1 ? "" : "s"}
								</div>
							</div>
							<div className="mt-3 text-[10px] text-slate-500">
								Applies to the separated mic and system tracks and skips points that already
								exist near the cut boundaries.
							</div>
							<Button
								type="button"
								onClick={onAutoFadeAroundCuts}
								disabled={!onAutoFadeAroundCuts || trimRegionCount === 0}
								className="mt-3 h-8 w-full border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
								variant="outline"
							>
								<Scissors className="mr-2 h-3.5 w-3.5" />
								Auto fade around cuts
							</Button>
						</div>

								{hasMicAudio && (
									<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-3">
								<div className="flex items-center justify-between gap-3">
									<div>
										<div className="text-[11px] font-semibold text-slate-200">
											Microphone FX Rack (VST3)
										</div>
										<div className="text-[10px] text-slate-500">
											Scan your installed VST3 plugins, attach them to the mic lane, and
											store the chain in the project.
										</div>
									</div>
									<Switch
										checked={micAudioState.pluginChain.enabled}
										onCheckedChange={(checked) => onToggleMicPluginChainEnabled?.(checked)}
									/>
								</div>
								<div className="mt-3 grid grid-cols-2 gap-2">
									<Button
										type="button"
										variant="outline"
										onClick={onRefreshVst3Plugins}
										disabled={isScanningVst3Plugins}
										className="h-8 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
									>
										{isScanningVst3Plugins ? (
											<LoaderCircle className="mr-2 h-3.5 w-3.5 animate-spin" />
										) : (
											<Sparkles className="mr-2 h-3.5 w-3.5" />
										)}
										Rescan VST3
									</Button>
									<Button
										type="button"
										variant="outline"
										onClick={onPickCustomVst3Plugin}
										className="h-8 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white text-[10px]"
									>
										<FolderOpen className="mr-2 h-3.5 w-3.5" />
										Pick .vst3
									</Button>
								</div>
								<div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
									<Select
										value={selectedAvailableVst3PluginId ?? undefined}
										onValueChange={(value) =>
											onSelectedAvailableVst3PluginIdChange?.(value || null)
										}
									>
										<SelectTrigger className="h-8 border-white/10 bg-white/5 text-slate-200 text-[10px]">
											<SelectValue
												placeholder={
													availableVst3Plugins.length > 0
														? "Choose scanned VST3"
														: "No VST3 plugins found yet"
												}
											/>
										</SelectTrigger>
										<SelectContent>
											{availableVst3Plugins.map((plugin) => (
												<SelectItem key={plugin.id} value={plugin.id}>
													{plugin.name}
													{plugin.vendor ? ` • ${plugin.vendor}` : ""}
													{plugin.version ? ` • v${plugin.version}` : ""}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									<Button
										type="button"
										onClick={onAddSelectedVst3PluginToMicChain}
										disabled={availableVst3Plugins.length === 0}
										className="h-8 bg-[#34B27B] text-white hover:bg-[#34B27B]/90 text-[10px]"
									>
										Add to mic
									</Button>
								</div>
								<div className="mt-2 text-[10px] text-slate-500">
									Scanned: {availableVst3Plugins.length} plugin
									{availableVst3Plugins.length === 1 ? "" : "s"}.
								</div>
								{isRenderingMicVst3Audio ? (
									<div className="mt-2 flex items-center gap-2 text-[10px] text-amber-200">
										<LoaderCircle className="h-3.5 w-3.5 animate-spin" />
										<span>
											{micVst3RenderStatusMessage ??
												"Rendering the processed mic FX stem for preview and export."}
										</span>
									</div>
								) : micVst3RenderError ? (
									<div className="mt-2 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-[10px] text-rose-200">
										{micVst3RenderError}
									</div>
								) : micVst3RenderStatusMessage ? (
									<div className="mt-2 rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[10px] text-emerald-200">
										{micVst3RenderStatusMessage}
									</div>
								) : (
									<div className="mt-2 text-[10px] text-slate-500">
										When the rack is active, preview and export use the rendered mic FX
										stem instead of the raw microphone track.
									</div>
								)}
								<div className="mt-3 space-y-2">
									{micAudioState.pluginChain.plugins.length === 0 ? (
										<div className="rounded-lg border border-dashed border-white/10 px-3 py-3 text-[10px] text-slate-500">
											No VST3 plugins in the mic chain yet.
										</div>
									) : (
										micAudioState.pluginChain.plugins.map((plugin) => (
											<div
												key={plugin.id}
												className="rounded-lg border border-white/5 bg-white/[0.03] px-3 py-3"
											>
												<div className="flex items-start justify-between gap-3">
													<div className="min-w-0">
														<div className="text-[11px] font-semibold text-slate-200">
															{plugin.name}
														</div>
														<div className="mt-0.5 text-[10px] text-slate-500">
															{plugin.vendor ?? "VST3"}
															{plugin.version ? ` • v${plugin.version}` : ""}
														</div>
														<div className="mt-1 flex flex-wrap gap-1">
															<div className="rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[9px] text-slate-400">
																{plugin.supportsEditor === false ? "No editor" : "Native UI"}
															</div>
															{plugin.parameters.length > 0 && (
																<div className="rounded-full border border-white/10 bg-black/20 px-2 py-0.5 text-[9px] text-slate-400">
																	{plugin.parameters.length} saved tweak
																	{plugin.parameters.length === 1 ? "" : "s"}
																</div>
															)}
														</div>
														<div
															className="mt-1 truncate font-mono text-[10px] text-slate-500"
															title={plugin.filePath}
														>
															{plugin.filePath}
														</div>
													</div>
													<Button
														type="button"
														variant="ghost"
														onClick={() => onRemoveMicVst3Plugin?.(plugin.id)}
														className="h-7 w-7 shrink-0 p-0 text-slate-500 hover:bg-white/10 hover:text-white"
													>
														<Trash2 className="h-3.5 w-3.5" />
													</Button>
												</div>
												<div className="mt-3 flex flex-wrap items-center gap-2">
													<div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-2 py-1">
														<Switch
															checked={plugin.enabled}
															onCheckedChange={(checked) =>
																onToggleMicVst3PluginEnabled?.(plugin.id, checked)
															}
														/>
														<span className="text-[10px] text-slate-300">Enabled</span>
													</div>
													<Button
														type="button"
														variant="outline"
														onClick={() =>
															onToggleMicVst3PluginBypass?.(plugin.id, !plugin.bypassed)
														}
														className={cn(
															"h-7 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white",
															plugin.bypassed && "border-amber-400/30 text-amber-200",
														)}
													>
														{plugin.bypassed ? "Bypassed" : "Bypass"}
													</Button>
													<Button
														type="button"
														variant="outline"
														onClick={() => onOpenMicVst3PluginEditor?.(plugin.id)}
														disabled={
															!onOpenMicVst3PluginEditor ||
															plugin.supportsEditor === false ||
															isOpeningMicVst3PluginId === plugin.id
														}
														className="h-7 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white"
													>
														{isOpeningMicVst3PluginId === plugin.id ? (
															<LoaderCircle className="mr-2 h-3.5 w-3.5 animate-spin" />
														) : null}
														Open UI
													</Button>
												</div>
											</div>
										))
									)}
								</div>
									</div>
								)}
							</AccordionContent>
						</AccordionItem>
					)}

					<AccordionItem
						value="subtitles"
						className="border-white/5 rounded-xl bg-white/[0.02] px-3"
					>
						<AccordionTrigger className="py-2.5 hover:no-underline">
							<div className="flex items-center gap-2">
								<Captions className="w-4 h-4 text-[#34B27B]" />
								<span className="text-xs font-medium text-slate-200">{t("subtitles.title")}</span>
							</div>
						</AccordionTrigger>
						<AccordionContent className="pb-3">
							<p className="text-[10px] leading-4 text-slate-500">{t("subtitles.description")}</p>
					<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
						<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
							{t("subtitles.modelPath")}
						</div>
						<div
							className="mt-1 truncate text-xs font-medium text-slate-200"
							title={whisperModelPath ?? ""}
						>
							{whisperModelName}
						</div>
						{whisperModelPath && (
							<div
								className="mt-1 truncate font-mono text-[10px] text-slate-500"
								title={whisperModelPath}
							>
								{whisperModelPath}
							</div>
						)}
					</div>
					<div className="mt-3 grid grid-cols-2 gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={onSelectWhisperModel}
							disabled={isGeneratingSubtitles}
							className="gap-2 border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
						>
							<FolderOpen className="w-3.5 h-3.5" />
							{t("subtitles.chooseModel")}
						</Button>
						<Button
							type="button"
							onClick={onGenerateSubtitles}
							disabled={!whisperModelPath || isGeneratingSubtitles}
							className="gap-2 bg-[#34B27B] text-white hover:bg-[#34B27B]/90 h-8 text-[10px]"
						>
							{isGeneratingSubtitles ? (
								<LoaderCircle className="w-3.5 h-3.5 animate-spin" />
							) : (
								<Captions className="w-3.5 h-3.5" />
							)}
							{isGeneratingSubtitles ? t("subtitles.generating") : t("subtitles.generate")}
						</Button>
					</div>
					<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
						<div className="flex items-center justify-between gap-2">
							<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
								{t("subtitles.styleTitle")}
							</div>
							<div className="text-[10px] text-slate-500">
								{generatedSubtitleCount > 0
									? t("subtitles.generatedReady")
									: t("subtitles.noGenerated")}
							</div>
						</div>
						<div className="mt-2 grid grid-cols-2 gap-2">
							{SUBTITLE_STYLE_PRESETS.map((preset) => (
								<Button
									key={preset.id}
									type="button"
									variant="outline"
									onClick={() => onApplySubtitleStylePreset?.(preset.id)}
									disabled={generatedSubtitleCount === 0}
									className="justify-start whitespace-normal border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white min-h-10 h-auto py-2 text-[10px] leading-4 text-left"
								>
									{t(preset.labelKey)}
								</Button>
							))}
						</div>
					</div>
					<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
						<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
							{t("subtitles.cleanupTitle")}
						</div>
						<div className="mt-2 grid grid-cols-2 gap-2">
							<Button
								type="button"
								variant="outline"
								onClick={onMergeSubtitleFragments}
								disabled={generatedSubtitleCount === 0}
								className="justify-start border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
							>
								{t("subtitles.mergeShort")}
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={onSplitSubtitleLines}
								disabled={generatedSubtitleCount === 0}
								className="justify-start border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
							>
								{t("subtitles.splitLong")}
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={onReplaceSubtitleTerms}
								disabled={generatedSubtitleCount === 0}
								className="justify-start border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
							>
								{t("subtitles.replaceTerms")}
							</Button>
							<Button
								type="button"
								variant="outline"
								onClick={onCleanupSubtitlePunctuation}
								disabled={generatedSubtitleCount === 0}
								className="justify-start border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white h-8 text-[10px]"
							>
								{t("subtitles.fixPunctuation")}
							</Button>
						</div>
					</div>
					<div className="mt-3 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
						<div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
							{t("subtitles.overlayTitle")}
						</div>
						<div className="mt-2 grid grid-cols-2 gap-2">
							{SUBTITLE_TIMING_OVERLAY_TEMPLATES.map((template) => (
								<Button
									key={template.id}
									type="button"
									variant="outline"
									onClick={() => onInsertSubtitleTimingOverlay?.(template.id)}
									disabled={generatedSubtitleCount === 0}
									className="justify-start whitespace-normal border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white min-h-10 h-auto py-2 text-[10px] leading-4 text-left"
								>
									{t(template.labelKey)}
								</Button>
							))}
						</div>
					</div>
							<p className="mt-2 text-[10px] leading-4 text-slate-500">{t("subtitles.replaceHint")}</p>
							<p className="mt-2 text-[10px] leading-4 text-slate-500">{t("subtitles.overlayHint")}</p>
						</AccordionContent>
					</AccordionItem>

					<AccordionItem value="cta" className="border-white/5 rounded-xl bg-white/[0.02] px-3">
						<AccordionTrigger className="py-2.5 hover:no-underline">
							<div className="flex items-center gap-2">
								<Star className="w-4 h-4 text-[#34B27B]" />
								<span className="text-xs font-medium text-slate-200">{t("cta.title")}</span>
							</div>
						</AccordionTrigger>
						<AccordionContent className="pb-3">
							<p className="text-[10px] leading-4 text-slate-500">{t("cta.description")}</p>
							<div className="mt-3 grid grid-cols-1 gap-2">
						{CTA_TEMPLATES.map((template) => (
							<Button
								key={template.id}
								type="button"
								variant="outline"
								onClick={() => onInsertCtaTemplate?.(template.id)}
								className="justify-start whitespace-normal border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10 hover:text-white min-h-11 h-auto py-2 text-[10px] leading-4 text-left"
							>
								{t(template.labelKey)}
							</Button>
						))}
							</div>
						</AccordionContent>
					</AccordionItem>
				</Accordion>

				{exportedFilePath && (
					<div className="mb-3 rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-3">
						<div className="flex items-start justify-between gap-3">
							<div className="min-w-0">
								<div className="text-[11px] font-semibold text-emerald-200">
									Last exported file
								</div>
								<div className="mt-1 text-[10px] text-emerald-100/80">
									{exportedFileName ?? "Saved export"}
								</div>
								<div
									className="mt-1 break-all font-mono text-[10px] text-emerald-100/60"
									title={exportedFilePath}
								>
									{exportedFilePath}
								</div>
							</div>
							<Button
								type="button"
								variant="outline"
								onClick={onShowExportedFile}
								disabled={!onShowExportedFile}
								className="h-8 shrink-0 border-emerald-300/20 bg-white/5 px-3 text-[10px] text-emerald-100 hover:border-emerald-200/30 hover:bg-white/10 hover:text-white"
							>
								Show in folder
							</Button>
						</div>
					</div>
				)}

				<SocialPublishPanel exportedFilePath={exportedFilePath} />
			</div>

			{showCropModal && cropRegion && onCropChange && (
				<>
					<div
						className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 animate-in fade-in duration-200"
						onClick={handleCropCancel}
					/>
					<div className="fixed top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 z-[60] bg-[#09090b] rounded-2xl shadow-2xl border border-white/10 p-8 w-[90vw] max-w-5xl max-h-[90vh] overflow-auto animate-in zoom-in-95 duration-200">
						<div className="flex items-center justify-between mb-6">
							<div>
								<span className="text-xl font-bold text-slate-200">{t("crop.cropVideo")}</span>
								<p className="text-sm text-slate-400 mt-2">{t("crop.dragInstruction")}</p>
							</div>
							<Button
								variant="ghost"
								size="icon"
								onClick={handleCropCancel}
								className="hover:bg-white/10 text-slate-400 hover:text-white"
							>
								<X className="w-5 h-5" />
							</Button>
						</div>
						<CropControl
							videoElement={videoElement || null}
							cropRegion={cropRegion}
							onCropChange={onCropChange}
							aspectRatio={aspectRatio}
						/>
						<div className="mt-6 space-y-4">
							<div className="flex flex-wrap items-end gap-3">
								{[
									{ label: "X", field: "x" as const, max: videoWidth },
									{ label: "Y", field: "y" as const, max: videoHeight },
									{ label: "W", field: "width" as const, max: videoWidth },
									{ label: "H", field: "height" as const, max: videoHeight },
								].map(({ label, field, max }) => (
									<div key={field} className="flex flex-col gap-1">
										<label className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
											{label}
										</label>
										<input
											type="number"
											min={0}
											max={max}
											value={getCropPixelValue(field)}
											onChange={(e) => handleCropNumericChange(field, Number(e.target.value))}
											className="w-[90px] h-8 rounded-md border border-white/10 bg-white/5 px-2 text-xs text-slate-200 outline-none focus:border-[#34B27B]/50 focus:ring-1 focus:ring-[#34B27B]/30 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
										/>
									</div>
								))}

								<div className="flex flex-col gap-1">
									<label className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
										{t("crop.ratio")}
									</label>
									<div className="flex items-center gap-1.5">
										<select
											value={cropAspectRatio}
											onChange={(e) => applyCropAspectPreset(e.target.value)}
											className="h-8 rounded-md border border-white/10 bg-[#1a1a1f] px-2 text-xs text-slate-200 outline-none focus:border-[#34B27B]/50 cursor-pointer"
										>
											<option value="" className="bg-[#1a1a1f] text-slate-200">
												{t("crop.free")}
											</option>
											<option value="16:9" className="bg-[#1a1a1f] text-slate-200">
												16:9
											</option>
											<option value="9:16" className="bg-[#1a1a1f] text-slate-200">
												9:16
											</option>
											<option value="4:3" className="bg-[#1a1a1f] text-slate-200">
												4:3
											</option>
											<option value="3:4" className="bg-[#1a1a1f] text-slate-200">
												3:4
											</option>
											<option value="1:1" className="bg-[#1a1a1f] text-slate-200">
												1:1
											</option>
											<option value="21:9" className="bg-[#1a1a1f] text-slate-200">
												21:9
											</option>
										</select>
										<button
											type="button"
											onClick={() => setCropAspectLocked((prev) => !prev)}
											className={cn(
												"h-8 w-8 flex items-center justify-center rounded-md border transition-all",
												cropAspectLocked
													? "border-[#34B27B]/50 bg-[#34B27B]/10 text-[#34B27B]"
													: "border-white/10 bg-white/5 text-slate-400 hover:text-slate-200",
											)}
											title={
												cropAspectLocked ? t("crop.unlockAspectRatio") : t("crop.lockAspectRatio")
											}
										>
											{cropAspectLocked ? (
												<Lock className="w-3.5 h-3.5" />
											) : (
												<Unlock className="w-3.5 h-3.5" />
											)}
										</button>
									</div>
								</div>

								<p className="text-[10px] text-slate-500 self-center ml-2">
									{videoWidth} × {videoHeight}px
								</p>
							</div>

							<div className="flex justify-end">
								<Button
									onClick={() => setShowCropModal(false)}
									size="lg"
									className="bg-[#34B27B] hover:bg-[#34B27B]/90 text-white"
								>
									{t("crop.done")}
								</Button>
							</div>
						</div>
					</div>
				</>
			)}

			<div className="flex-shrink-0 p-4 pt-3 border-t border-white/5 bg-[#09090b]">
				<div className="flex items-center gap-2 mb-3">
					<button
						onClick={() => onExportFormatChange?.("mp4")}
						className={cn(
							"flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border transition-all text-xs font-medium",
							exportFormat === "mp4"
								? "bg-[#34B27B]/10 border-[#34B27B]/50 text-white"
								: "bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200",
						)}
					>
						<Film className="w-3.5 h-3.5" />
						{t("exportFormat.mp4")}
					</button>
					<button
						data-testid={getTestId("gif-format-button")}
						onClick={() => onExportFormatChange?.("gif")}
						className={cn(
							"flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg border transition-all text-xs font-medium",
							exportFormat === "gif"
								? "bg-[#34B27B]/10 border-[#34B27B]/50 text-white"
								: "bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200",
						)}
					>
						<Image className="w-3.5 h-3.5" />
						{t("exportFormat.gif")}
					</button>
				</div>

				{exportFormat === "mp4" && (
					<div className="mb-3 bg-white/5 border border-white/5 p-0.5 w-full grid grid-cols-3 h-7 rounded-lg">
						<button
							onClick={() => onExportQualityChange?.("medium")}
							className={cn(
								"rounded-md transition-all text-[10px] font-medium",
								exportQuality === "medium"
									? "bg-white text-black"
									: "text-slate-400 hover:text-slate-200",
							)}
						>
							{t("exportQuality.low")}
						</button>
						<button
							onClick={() => onExportQualityChange?.("good")}
							className={cn(
								"rounded-md transition-all text-[10px] font-medium",
								exportQuality === "good"
									? "bg-white text-black"
									: "text-slate-400 hover:text-slate-200",
							)}
						>
							{t("exportQuality.medium")}
						</button>
						<button
							onClick={() => onExportQualityChange?.("source")}
							className={cn(
								"rounded-md transition-all text-[10px] font-medium",
								exportQuality === "source"
									? "bg-white text-black"
									: "text-slate-400 hover:text-slate-200",
							)}
						>
							{t("exportQuality.high")}
						</button>
					</div>
				)}

				{exportFormat === "gif" && (
					<div className="mb-3 space-y-2">
						<div className="flex items-center gap-2">
							<div className="flex-1 bg-white/5 border border-white/5 p-0.5 grid grid-cols-4 h-7 rounded-lg">
								{GIF_FRAME_RATES.map((rate) => (
									<button
										key={rate.value}
										onClick={() => onGifFrameRateChange?.(rate.value)}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium",
											gifFrameRate === rate.value
												? "bg-white text-black"
												: "text-slate-400 hover:text-slate-200",
										)}
									>
										{rate.value}
									</button>
								))}
							</div>
							<div className="flex-1 bg-white/5 border border-white/5 p-0.5 grid grid-cols-3 h-7 rounded-lg">
								{Object.entries(GIF_SIZE_PRESETS).map(([key, _preset]) => (
									<button
										key={key}
										data-testid={getTestId(`gif-size-button-${key}`)}
										onClick={() => onGifSizePresetChange?.(key as GifSizePreset)}
										className={cn(
											"rounded-md transition-all text-[10px] font-medium",
											gifSizePreset === key
												? "bg-white text-black"
												: "text-slate-400 hover:text-slate-200",
										)}
									>
										{key === "original" ? "Orig" : key.charAt(0).toUpperCase() + key.slice(1, 3)}
									</button>
								))}
							</div>
						</div>
						<div className="flex items-center justify-between">
							<span className="text-[10px] text-slate-500">
								{gifOutputDimensions.width} × {gifOutputDimensions.height}px
							</span>
							<div className="flex items-center gap-2">
								<span className="text-[10px] text-slate-400">{t("gifSettings.loop")}</span>
								<Switch
									checked={gifLoop}
									onCheckedChange={onGifLoopChange}
									className="data-[state=checked]:bg-[#34B27B] scale-75"
								/>
							</div>
						</div>
					</div>
				)}

				{unsavedExport && (
					<div className="mb-3 rounded-xl border border-indigo-400/20 bg-indigo-500/10 px-3 py-3">
						<div className="text-[11px] font-semibold text-indigo-100">Export is ready to save</div>
						<div className="mt-1 text-[10px] text-indigo-100/70">
							The render finished, but the save dialog was canceled. Pick a location and the
							file will be written without re-exporting.
						</div>
						{unsavedExportFileName && (
							<div className="mt-1 font-mono text-[10px] text-indigo-100/60">
								{unsavedExportFileName}
							</div>
						)}
					</div>
				)}

				{unsavedExport && (
					<Button
						type="button"
						size="lg"
						onClick={onSaveUnsavedExport}
						className="w-full mb-2 py-5 text-sm font-semibold flex items-center justify-center gap-2 bg-indigo-500 text-white rounded-xl shadow-lg shadow-indigo-500/20 hover:bg-indigo-500/90 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200"
					>
						<Download className="w-4 h-4" />
						{t("export.chooseSaveLocation")}
					</Button>
				)}
				<Button
					data-testid={getTestId("export-button")}
					type="button"
					size="lg"
					onClick={onExport}
					className="w-full py-5 text-sm font-semibold flex items-center justify-center gap-2 bg-[#34B27B] text-white rounded-xl shadow-lg shadow-[#34B27B]/20 hover:bg-[#34B27B]/90 hover:scale-[1.02] active:scale-[0.98] transition-all duration-200"
				>
					<Download className="w-4 h-4" />
					{exportFormat === "gif" ? t("export.gifButton") : t("export.videoButton")}
				</Button>

				<div className="flex gap-2 mt-3">
					<button
						type="button"
						onClick={() => {
							window.electronAPI?.openExternalUrl(
								"https://github.com/siddharthvaddem/openscreen/issues/new/choose",
							);
						}}
						className="flex-1 flex items-center justify-center gap-1.5 text-[10px] text-slate-500 hover:text-slate-300 py-1.5 transition-colors"
					>
						<Bug className="w-3 h-3 text-[#34B27B]" />
						{t("links.reportBug")}
					</button>
					<button
						type="button"
						onClick={() => {
							window.electronAPI?.openExternalUrl("https://github.com/siddharthvaddem/openscreen");
						}}
						className="flex-1 flex items-center justify-center gap-1.5 text-[10px] text-slate-500 hover:text-slate-300 py-1.5 transition-colors"
					>
						<Star className="w-3 h-3 text-yellow-400" />
						{t("links.starOnGithub")}
					</button>
				</div>
			</div>
		</div>
	);
}
