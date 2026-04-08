import { BookmarkPlus, ChevronDown, Keyboard, Languages, MousePointer2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { BsPauseCircle, BsPlayCircle, BsRecordCircle } from "react-icons/bs";
import { FaRegStopCircle } from "react-icons/fa";
import { FaFolderOpen } from "react-icons/fa6";
import { FiMinus, FiX } from "react-icons/fi";
import {
	MdCancel,
	MdMic,
	MdMicOff,
	MdMonitor,
	MdRestartAlt,
	MdVideocam,
	MdVideocamOff,
	MdVideoFile,
	MdVolumeOff,
	MdVolumeUp,
} from "react-icons/md";
import { RxDragHandleDots2 } from "react-icons/rx";
import { useI18n, useScopedT } from "@/contexts/I18nContext";
import { type Locale, SUPPORTED_LOCALES } from "@/i18n/config";
import { getLocaleName } from "@/i18n/loader";
import { isMac as getIsMac } from "@/utils/platformUtils";
import { useAudioLevelMeter } from "../../hooks/useAudioLevelMeter";
import { useCameraDevices } from "../../hooks/useCameraDevices";
import { useMicrophoneDevices } from "../../hooks/useMicrophoneDevices";
import { useScreenRecorder } from "../../hooks/useScreenRecorder";
import {
	loadKeyseePluginPreferences,
	saveKeyseePluginPreferences,
	type KeyseePluginStatus,
} from "../../lib/keyseePlugin";
import {
	hasRecordingPlugin,
	loadEnabledRecordingPlugins,
	saveEnabledRecordingPlugins,
	type RecordingPluginId,
} from "../../lib/recordingPlugins";
import {
	DEFAULT_SESSION_PRESET_ID,
	SESSION_PRESET_DEFINITIONS,
	saveSelectedSessionPresetId,
	type SessionPresetId,
} from "../../lib/sessionPresets";
import { requestCameraAccess } from "../../lib/requestCameraAccess";
import { formatTimePadded } from "../../utils/timeUtils";
import { AudioLevelMeter } from "../ui/audio-level-meter";
import { Tooltip } from "../ui/tooltip";
import styles from "./LaunchWindow.module.css";

const ICON_SIZE = 20;

const ICON_CONFIG = {
	drag: { icon: RxDragHandleDots2, size: ICON_SIZE },
	monitor: { icon: MdMonitor, size: ICON_SIZE },
	volumeOn: { icon: MdVolumeUp, size: ICON_SIZE },
	volumeOff: { icon: MdVolumeOff, size: ICON_SIZE },
	micOn: { icon: MdMic, size: ICON_SIZE },
	micOff: { icon: MdMicOff, size: ICON_SIZE },
	webcamOn: { icon: MdVideocam, size: ICON_SIZE },
	webcamOff: { icon: MdVideocamOff, size: ICON_SIZE },
	pause: { icon: BsPauseCircle, size: ICON_SIZE },
	resume: { icon: BsPlayCircle, size: ICON_SIZE },
	stop: { icon: FaRegStopCircle, size: ICON_SIZE },
	restart: { icon: MdRestartAlt, size: ICON_SIZE },
	cancel: { icon: MdCancel, size: ICON_SIZE },
	record: { icon: BsRecordCircle, size: ICON_SIZE },
	videoFile: { icon: MdVideoFile, size: ICON_SIZE },
	folder: { icon: FaFolderOpen, size: ICON_SIZE },
	minimize: { icon: FiMinus, size: ICON_SIZE },
	close: { icon: FiX, size: ICON_SIZE },
} as const;

type IconName = keyof typeof ICON_CONFIG;

function getIcon(name: IconName, className?: string) {
	const { icon: Icon, size } = ICON_CONFIG[name];
	return <Icon size={size} className={className} />;
}

const hudGroupClasses =
	"flex items-center gap-0.5 bg-white/5 rounded-full transition-colors duration-150 hover:bg-white/[0.08]";

const hudIconBtnClasses =
	"flex items-center justify-center p-2 rounded-full transition-all duration-150 cursor-pointer text-white hover:bg-white/10 hover:scale-[1.08] active:scale-95";

const windowBtnClasses =
	"flex items-center justify-center p-2 rounded-full transition-all duration-150 cursor-pointer opacity-50 hover:opacity-90 hover:bg-white/[0.08]";

export function LaunchWindow() {
	const t = useScopedT("launch");
	const { locale, setLocale } = useI18n();
	const [isMac, setIsMac] = useState(false);
	const [platform, setPlatform] = useState("win32");
	const [enabledPluginIds, setEnabledPluginIds] = useState<RecordingPluginId[]>(() =>
		loadEnabledRecordingPlugins(),
	);
	const [keyseeExecutablePath, setKeyseeExecutablePath] = useState<string | null>(
		() => loadKeyseePluginPreferences().executablePath,
	);
	const [keyseeStatus, setKeyseeStatus] = useState<KeyseePluginStatus | null>(null);
	const [selectedSessionPresetId, setSelectedSessionPresetId] =
		useState<SessionPresetId>(DEFAULT_SESSION_PRESET_ID);
	const webcamPreviewRef = useRef<HTMLVideoElement | null>(null);
	const webcamPreviewStreamRef = useRef<MediaStream | null>(null);
	const [webcamPreviewError, setWebcamPreviewError] = useState<string | null>(null);
	const [webcamPreviewReady, setWebcamPreviewReady] = useState(false);

	useEffect(() => {
		getIsMac().then(setIsMac);
		window.electronAPI
			.getPlatform()
			.then(setPlatform)
			.catch(() => setPlatform("win32"));
	}, []);

	const refreshKeyseeStatus = useCallback(
		async (configuredPath?: string | null) => {
			const status = await window.electronAPI.getKeyseePluginStatus(
				configuredPath ?? keyseeExecutablePath,
			);
			setKeyseeStatus(status);
			return status;
		},
		[keyseeExecutablePath],
	);

	useEffect(() => {
		void refreshKeyseeStatus();
	}, [refreshKeyseeStatus]);

	const persistEnabledPlugins = useCallback((nextPluginIds: readonly RecordingPluginId[]) => {
		const next = saveEnabledRecordingPlugins(nextPluginIds);
		setEnabledPluginIds(next);
		return next;
	}, []);

	const persistKeyseePrefs = useCallback(
		(partial: { enabled?: boolean; executablePath?: string | null }) => {
			const next = saveKeyseePluginPreferences(partial);
			setKeyseeExecutablePath(next.executablePath);
			return next;
		},
		[],
	);

	const isWindows = platform === "win32";
	const isKeyseeReady = Boolean(
		keyseeStatus?.supported && keyseeStatus?.exists && keyseeStatus.resolvedPath,
	);
	const mousePluginEnabled = hasRecordingPlugin(enabledPluginIds, "mouse");
	const webcamPluginEnabled = hasRecordingPlugin(enabledPluginIds, "webcam");
	const keyseeEnabled = hasRecordingPlugin(enabledPluginIds, "keysee");

	const handleLaunchKeysee = useCallback(
		async (showToast: boolean) => {
			const launch = await window.electronAPI.launchKeyseePlugin(keyseeExecutablePath);
			if (!launch.success) {
				if (showToast) {
					toast.error(launch.message || "Failed to launch Keysee");
				}
				return false;
			}

			await refreshKeyseeStatus(launch.path ?? keyseeExecutablePath);
			if (showToast) {
				toast.success("Keysee launched");
			}
			return true;
		},
		[keyseeExecutablePath, refreshKeyseeStatus],
	);

	const handleToggleKeysee = useCallback(async () => {
		if (!isWindows) {
			toast.info(t("plugins.keyseeWindowsOnly"));
			return;
		}

		if (keyseeEnabled) {
			persistKeyseePrefs({ enabled: false });
			persistEnabledPlugins(enabledPluginIds.filter((pluginId) => pluginId !== "keysee"));
			return;
		}

		const status = await refreshKeyseeStatus();
		if (!status.exists) {
			toast.error(status.message || t("plugins.keyseeMissing"));
			return;
		}

		persistKeyseePrefs({ enabled: true });
		persistEnabledPlugins([...enabledPluginIds, "keysee"]);
		toast.success(t("plugins.keyseeEnabled"));
	}, [
		enabledPluginIds,
		isWindows,
		keyseeEnabled,
		persistKeyseePrefs,
		persistEnabledPlugins,
		refreshKeyseeStatus,
		t,
	]);

	const handleToggleMousePlugin = useCallback(() => {
		if (mousePluginEnabled) {
			persistEnabledPlugins(enabledPluginIds.filter((pluginId) => pluginId !== "mouse"));
			return;
		}

		persistEnabledPlugins([...enabledPluginIds, "mouse"]);
	}, [enabledPluginIds, mousePluginEnabled, persistEnabledPlugins]);

	const handleToggleWebcamPlugin = useCallback(async () => {
		if (webcamPluginEnabled) {
			persistEnabledPlugins(enabledPluginIds.filter((pluginId) => pluginId !== "webcam"));
			return;
		}

		const accessResult = await requestCameraAccess();
		if (!accessResult.success) {
			toast.error(t("plugins.webcamPermissionFailed"));
			return;
		}

		if (!accessResult.granted) {
			toast.error(t("plugins.webcamPermissionBlocked"));
			return;
		}

		persistEnabledPlugins([...enabledPluginIds, "webcam"]);
	}, [enabledPluginIds, persistEnabledPlugins, t, webcamPluginEnabled]);

	const handleBeforeRecordingStart = useCallback(async () => {
		if (!keyseeEnabled) {
			return true;
		}
		if (!isWindows) {
			toast.error(t("plugins.keyseeWindowsOnly"));
			return false;
		}

		const status = await refreshKeyseeStatus();
		if (!status.exists) {
			toast.error(status.message || t("plugins.keyseeMissing"));
			return false;
		}

		const launched = await handleLaunchKeysee(false);
		if (!launched) {
			toast.error(t("plugins.keyseeLaunchFailed"));
			return false;
		}

		await new Promise((resolve) => window.setTimeout(resolve, 350));
		return true;
	}, [handleLaunchKeysee, isWindows, keyseeEnabled, refreshKeyseeStatus, t]);

	const {
		recording,
		paused,
		elapsedSeconds,
		toggleRecording,
		togglePaused,
		restartRecording,
		cancelRecording,
		addRecordingMarker,
		recordingMarkers,
		microphoneEnabled,
		setMicrophoneEnabled,
		microphoneDeviceId,
		setMicrophoneDeviceId,
		systemAudioEnabled,
		setSystemAudioEnabled,
		webcamDeviceId,
		setWebcamDeviceId,
	} = useScreenRecorder({
		beforeStartRecording: handleBeforeRecordingStart,
		activePlugins: enabledPluginIds,
		sessionPresetId: selectedSessionPresetId,
	});

	const showMicControls = microphoneEnabled && !recording;
	const showWebcamControls = webcamPluginEnabled && !recording;

	const [isMicHovered, setIsMicHovered] = useState(false);
	const [isMicFocused, setIsMicFocused] = useState(false);
	const micExpanded = isMicHovered || isMicFocused;

	const [isWebcamHovered, setIsWebcamHovered] = useState(false);
	const [isWebcamFocused, setIsWebcamFocused] = useState(false);
	const webcamExpanded = isWebcamHovered || isWebcamFocused;

	const {
		devices: micDevices,
		selectedDeviceId: selectedMicId,
		setSelectedDeviceId: setSelectedMicId,
	} = useMicrophoneDevices(microphoneEnabled);
	const {
		devices: cameraDevices,
		selectedDeviceId: selectedCameraId,
		setSelectedDeviceId: setSelectedCameraId,
		isLoading: isCameraDevicesLoading,
		error: cameraDevicesError,
	} = useCameraDevices(webcamPluginEnabled);

	const selectedMicLabel =
		micDevices.find((d) => d.deviceId === (microphoneDeviceId || selectedMicId))?.label ||
		t("audio.defaultMicrophone");
	const activeCameraId = webcamDeviceId || selectedCameraId;
	const selectedCameraLabel = isCameraDevicesLoading
		? t("webcam.searching")
		: cameraDevicesError
			? t("webcam.unavailable")
			: cameraDevices.length === 0
				? t("webcam.noneFound")
				: cameraDevices.find((d) => d.deviceId === activeCameraId)?.label ||
					t("webcam.defaultCamera");

	const { level } = useAudioLevelMeter({
		enabled: showMicControls,
		deviceId: microphoneDeviceId,
	});
	const appliedLaunchPresetRef = useRef<SessionPresetId | null>(null);

	const applySessionPresetLaunchDefaults = useCallback(
		async (presetId: SessionPresetId) => {
			if (presetId !== "vertical-tutorial") {
				return;
			}

			setMicrophoneEnabled(true);
			setSystemAudioEnabled(true);

			if (!hasRecordingPlugin(enabledPluginIds, "webcam")) {
				const accessResult = await requestCameraAccess().catch(() => ({
					success: false,
					granted: false,
				}));
				if (accessResult.success && accessResult.granted) {
					persistEnabledPlugins([...enabledPluginIds, "webcam"]);
				}
			}
		},
		[enabledPluginIds, persistEnabledPlugins, setMicrophoneEnabled, setSystemAudioEnabled],
	);

	useEffect(() => {
		if (appliedLaunchPresetRef.current === selectedSessionPresetId) {
			return;
		}

		appliedLaunchPresetRef.current = selectedSessionPresetId;
		void applySessionPresetLaunchDefaults(selectedSessionPresetId);
	}, [applySessionPresetLaunchDefaults, selectedSessionPresetId]);

	useEffect(() => {
		if (selectedMicId && selectedMicId !== "default") {
			setMicrophoneDeviceId(selectedMicId);
		}
	}, [selectedMicId, setMicrophoneDeviceId]);

	useEffect(() => {
		if (selectedCameraId) {
			setWebcamDeviceId(selectedCameraId);
		}
	}, [selectedCameraId, setWebcamDeviceId]);

	const stopWebcamPreview = useCallback(() => {
		const previewStream = webcamPreviewStreamRef.current;
		if (previewStream) {
			previewStream.getTracks().forEach((track) => track.stop());
			webcamPreviewStreamRef.current = null;
		}

		const previewVideo = webcamPreviewRef.current;
		if (previewVideo) {
			previewVideo.pause();
			previewVideo.srcObject = null;
		}

		setWebcamPreviewReady(false);
	}, []);

	useEffect(() => {
		if (!showWebcamControls) {
			stopWebcamPreview();
			setWebcamPreviewError(null);
			return;
		}

		if (isCameraDevicesLoading) {
			setWebcamPreviewError(null);
			return;
		}

		if (cameraDevicesError) {
			stopWebcamPreview();
			setWebcamPreviewError(cameraDevicesError);
			return;
		}

		const previewDeviceId = activeCameraId || cameraDevices[0]?.deviceId;
		if (!previewDeviceId) {
			stopWebcamPreview();
			setWebcamPreviewError(null);
			return;
		}

		let cancelled = false;

		const startPreview = async () => {
			stopWebcamPreview();
			setWebcamPreviewError(null);

			try {
				const previewStream = await navigator.mediaDevices.getUserMedia({
					audio: false,
					video: {
						deviceId: { exact: previewDeviceId },
						width: { ideal: 640 },
						height: { ideal: 360 },
						frameRate: { ideal: 30, max: 30 },
					},
				});

				if (cancelled) {
					previewStream.getTracks().forEach((track) => track.stop());
					return;
				}

				webcamPreviewStreamRef.current = previewStream;
				const previewVideo = webcamPreviewRef.current;
				if (previewVideo) {
					previewVideo.srcObject = previewStream;
					void previewVideo.play().catch(() => {
						// The element will retry once the browser considers playback allowed.
					});
				}
			} catch (error) {
				if (cancelled) {
					return;
				}

				stopWebcamPreview();
				setWebcamPreviewError(error instanceof Error ? error.message : t("webcam.unavailable"));
			}
		};

		void startPreview();

		return () => {
			cancelled = true;
			stopWebcamPreview();
		};
	}, [
		activeCameraId,
		cameraDevices,
		cameraDevicesError,
		isCameraDevicesLoading,
		showWebcamControls,
		stopWebcamPreview,
		t,
	]);

	useEffect(() => {
		if (!import.meta.env.DEV) {
			return;
		}

		void requestCameraAccess().catch((error) => {
			console.warn("Failed to trigger camera access request during development:", error);
		});
	}, []);

	const [selectedSource, setSelectedSource] = useState("Screen");
	const [hasSelectedSource, setHasSelectedSource] = useState(false);

	useEffect(() => {
		const checkSelectedSource = async () => {
			if (window.electronAPI) {
				const source = await window.electronAPI.getSelectedSource();
				if (source) {
					setSelectedSource(source.name);
					setHasSelectedSource(true);
				} else {
					setSelectedSource("Screen");
					setHasSelectedSource(false);
				}
			}
		};

		checkSelectedSource();

		const interval = setInterval(checkSelectedSource, 500);
		return () => clearInterval(interval);
	}, []);

	const openSourceSelector = () => {
		if (window.electronAPI) {
			window.electronAPI.openSourceSelector();
		}
	};

	const openVideoFile = async () => {
		const result = await window.electronAPI.openVideoFilePicker();

		if (result.canceled) {
			return;
		}

		if (result.success && result.path) {
			await window.electronAPI.setCurrentVideoPath(result.path);
			await window.electronAPI.switchToEditor();
		}
	};

	const openProjectFile = async () => {
		const result = await window.electronAPI.loadProjectFile();
		if (result.canceled || !result.success) return;
		await window.electronAPI.switchToEditor();
	};

	const sendHudOverlayHide = () => {
		if (window.electronAPI && window.electronAPI.hudOverlayHide) {
			window.electronAPI.hudOverlayHide();
		}
	};
	const sendHudOverlayClose = () => {
		if (window.electronAPI && window.electronAPI.hudOverlayClose) {
			window.electronAPI.hudOverlayClose();
		}
	};

	const toggleMicrophone = () => {
		if (!recording) {
			setMicrophoneEnabled(!microphoneEnabled);
		}
	};

	const handleRecordToggle = useCallback(() => {
		if (!recording) {
			stopWebcamPreview();
		}
		toggleRecording();
	}, [recording, stopWebcamPreview, toggleRecording]);

	const handleAddRecordingMarker = useCallback(() => {
		const marker = addRecordingMarker();
		if (!marker) {
			return;
		}

		toast.success(`Marker added at ${formatTimePadded(Math.floor(marker.timeMs / 1000))}`);
	}, [addRecordingMarker]);

	useEffect(() => {
		if (!recording) {
			return;
		}

		const handleKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if (
				target instanceof HTMLInputElement ||
				target instanceof HTMLTextAreaElement ||
				target instanceof HTMLSelectElement
			) {
				return;
			}

			if (event.repeat) {
				return;
			}

			const normalizedKey = event.key.toLowerCase();
			if (normalizedKey === "m" && !event.ctrlKey && !event.metaKey && !event.altKey) {
				event.preventDefault();
				handleAddRecordingMarker();
				return;
			}

			if (event.key === " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
				event.preventDefault();
				togglePaused();
			}
		};

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [handleAddRecordingMarker, recording, togglePaused]);

	const showSetupControls = !recording;
	const selectedPresetDescriptionKey =
		SESSION_PRESET_DEFINITIONS.find((preset) => preset.id === selectedSessionPresetId)
			?.descriptionKey ?? "presets.verticalTutorial.description";

	return (
		<div className={`w-screen h-screen bg-transparent ${styles.electronDrag}`}>
			{/* Language switcher — top-left, beside traffic lights */}
			<div
				className={`fixed top-2 flex items-center gap-1 px-2 py-1 rounded-md text-white/50 hover:text-white/90 hover:bg-white/10 transition-all duration-150 ${isMac ? "left-[72px]" : "left-2"} ${styles.electronNoDrag}`}
			>
				<Languages size={14} />
				<select
					value={locale}
					onChange={(e) => setLocale(e.target.value as Locale)}
					className="bg-transparent text-[11px] font-medium outline-none cursor-pointer appearance-none pr-1"
					style={{ color: "inherit" }}
				>
					{SUPPORTED_LOCALES.map((loc) => (
						<option key={loc} value={loc} className="bg-[#1c1c24] text-white">
							{getLocaleName(loc)}
						</option>
					))}
				</select>
			</div>

			{/* Device selectors — fixed above HUD bar, viewport-relative, never clipped */}
			{(showMicControls || showWebcamControls) && (
				<div
					className={`fixed bottom-[60px] left-1/2 -translate-x-1/2 flex items-center gap-2 animate-mic-panel-in ${styles.electronNoDrag}`}
				>
					{/* Mic selector */}
					{showMicControls && (
						<div
							className={`flex items-center gap-2 px-3 py-1.5 h-[36px] bg-gradient-to-br from-[rgba(28,28,36,0.97)] to-[rgba(18,18,26,0.96)] backdrop-blur-[24px] border border-white/10 rounded-xl shadow-2xl transition-all duration-300 overflow-hidden ${!micExpanded ? "opacity-60 grayscale-[0.5]" : "opacity-100"}`}
							onMouseEnter={() => setIsMicHovered(true)}
							onMouseLeave={() => setIsMicHovered(false)}
							onFocus={() => setIsMicFocused(true)}
							onBlur={() => setIsMicFocused(false)}
							style={{ width: micExpanded ? "240px" : "140px", transition: "width 300ms ease" }}
						>
							<div className="relative flex-1 min-w-0">
								{!micExpanded && (
									<div className="text-white/60 text-[10px] font-medium truncate">
										{selectedMicLabel}
									</div>
								)}
								<select
									value={microphoneDeviceId || selectedMicId}
									onChange={(e) => {
										setSelectedMicId(e.target.value);
										setMicrophoneDeviceId(e.target.value);
									}}
									className={`w-full appearance-none bg-white/5 text-white text-[11px] rounded-lg pl-2 pr-6 py-1 border border-white/10 outline-none hover:bg-white/10 transition-colors cursor-pointer ${!micExpanded ? "sr-only" : ""}`}
								>
									{micDevices.map((device) => (
										<option key={device.deviceId} value={device.deviceId} className="bg-[#1c1c24]">
											{device.label}
										</option>
									))}
								</select>
								{micExpanded && (
									<ChevronDown
										size={12}
										className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
									/>
								)}
							</div>
							<AudioLevelMeter
								level={level}
								className={`${micExpanded ? "w-16" : "w-8"} h-2 transition-all duration-300`}
							/>
						</div>
					)}

					{/* Webcam selector */}
					{showWebcamControls && (
						<div
							className={`flex items-center gap-2 px-2 py-1.5 h-[64px] bg-gradient-to-br from-[rgba(28,28,36,0.97)] to-[rgba(18,18,26,0.96)] backdrop-blur-[24px] border border-white/10 rounded-2xl shadow-2xl transition-all duration-300 overflow-hidden ${!webcamExpanded ? "opacity-60 grayscale-[0.5]" : "opacity-100"}`}
							onMouseEnter={() => setIsWebcamHovered(true)}
							onMouseLeave={() => setIsWebcamHovered(false)}
							onFocus={() => setIsWebcamFocused(true)}
							onBlur={() => setIsWebcamFocused(false)}
							style={{ width: webcamExpanded ? "332px" : "196px", transition: "width 300ms ease" }}
						>
							<div className="relative h-[48px] w-[86px] shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black/60">
								<video
									ref={webcamPreviewRef}
									className={`h-full w-full object-cover transition-opacity duration-200 ${
										webcamPreviewReady ? "opacity-100" : "opacity-0"
									}`}
									muted
									playsInline
									autoPlay
									onLoadedData={() => setWebcamPreviewReady(true)}
								/>
								<div
									className={`absolute inset-0 flex items-center justify-center px-2 text-center text-[10px] text-white/55 transition-opacity duration-200 ${
										webcamPreviewReady ? "opacity-0 pointer-events-none" : "opacity-100"
									}`}
								>
									{webcamPreviewError
										? t("webcam.unavailable")
										: isCameraDevicesLoading
											? t("webcam.searching")
											: selectedCameraLabel}
								</div>
							</div>
							<div className="relative flex-1 min-w-0">
								<div className="mb-1 text-[9px] uppercase tracking-[0.18em] text-white/35">
									{webcamExpanded ? "Preview + source" : "Camera"}
								</div>
								{!webcamExpanded && (
									<div className="text-white/60 text-[10px] font-medium truncate">
										{selectedCameraLabel}
									</div>
								)}
								{webcamExpanded &&
									(isCameraDevicesLoading ? (
										<span className="text-white/40 text-[10px] italic">
											{t("webcam.searching")}
										</span>
									) : cameraDevicesError ? (
										<span className="text-white/40 text-[10px] italic">
											{t("webcam.unavailable")}
										</span>
									) : cameraDevices.length === 0 ? (
										<span className="text-white/40 text-[10px] italic">
											{t("webcam.noneFound")}
										</span>
									) : (
										<>
											<select
												value={webcamDeviceId || selectedCameraId}
												onChange={(e) => {
													setSelectedCameraId(e.target.value);
													setWebcamDeviceId(e.target.value);
												}}
												className="w-full appearance-none bg-white/5 text-white text-[11px] rounded-lg pl-2 pr-6 py-1 border border-white/10 outline-none hover:bg-white/10 transition-colors cursor-pointer"
											>
												{cameraDevices.map((device) => (
													<option
														key={device.deviceId}
														value={device.deviceId}
														className="bg-[#1c1c24]"
													>
														{device.label}
													</option>
												))}
											</select>
											<ChevronDown
												size={12}
												className="absolute right-1.5 top-1/2 -translate-y-1/2 text-white/40 pointer-events-none"
											/>
										</>
									))}
								{(!webcamExpanded || cameraDevices.length === 0) && (
									<select
										value={webcamDeviceId || selectedCameraId}
										onChange={(e) => {
											setSelectedCameraId(e.target.value);
											setWebcamDeviceId(e.target.value);
										}}
										className="sr-only"
									>
										{cameraDevices.map((device) => (
											<option key={device.deviceId} value={device.deviceId}>
												{device.label}
											</option>
										))}
									</select>
								)}
							</div>
						</div>
					)}
				</div>
			)}

			{/* HUD bar — fixed at bottom center, viewport-relative, never moves */}
			<div
				className={`fixed bottom-4 left-1/2 -translate-x-1/2 flex max-w-[min(calc(100vw-16px),1040px)] items-center gap-1.5 overflow-x-auto overflow-y-hidden whitespace-nowrap px-2 py-1.5 rounded-full shadow-hud-bar bg-gradient-to-br from-[rgba(28,28,36,0.97)] to-[rgba(18,18,26,0.96)] backdrop-blur-[16px] backdrop-saturate-[140%] border border-[rgba(80,80,120,0.25)]`}
			>
				{/* Drag handle */}
				<div className={`flex items-center px-1 ${styles.electronDrag}`}>
					{getIcon("drag", "text-white/30")}
				</div>

				{showSetupControls ? (
					<>
						{/* Source selector */}
						<button
							className={`${hudGroupClasses} p-2 ${styles.electronNoDrag}`}
							onClick={openSourceSelector}
							title={selectedSource}
						>
							{getIcon("monitor", "text-white/80")}
							<span className="text-white/70 text-[11px] max-w-[120px] truncate">
								{selectedSource}
							</span>
						</button>

						<div
							className={`${hudGroupClasses} px-2 ${styles.electronNoDrag}`}
							title={t(selectedPresetDescriptionKey)}
						>
							<span className="text-white/35 text-[10px] uppercase tracking-[0.16em]">
								{t("presets.label")}
							</span>
							<select
								value={selectedSessionPresetId}
								onChange={(event) => {
									const nextPreset = saveSelectedSessionPresetId(
										event.target.value as SessionPresetId,
									);
									setSelectedSessionPresetId(nextPreset);
								}}
								className="bg-transparent text-white/75 text-[11px] font-medium outline-none cursor-pointer pl-1 pr-1 max-w-[146px]"
							>
								{SESSION_PRESET_DEFINITIONS.map((preset) => (
									<option key={preset.id} value={preset.id} className="bg-[#1c1c24] text-white">
										{t(preset.labelKey)}
									</option>
								))}
							</select>
						</div>

						{/* Audio controls group */}
						<div className={`${hudGroupClasses} ${styles.electronNoDrag}`}>
							<button
								className={`${hudIconBtnClasses} ${systemAudioEnabled ? "drop-shadow-[0_0_4px_rgba(74,222,128,0.4)]" : ""}`}
								onClick={() => setSystemAudioEnabled(!systemAudioEnabled)}
								title={
									systemAudioEnabled ? t("audio.disableSystemAudio") : t("audio.enableSystemAudio")
								}
							>
								{systemAudioEnabled
									? getIcon("volumeOn", "text-green-400")
									: getIcon("volumeOff", "text-white/40")}
							</button>
							<button
								className={`${hudIconBtnClasses} ${microphoneEnabled ? "drop-shadow-[0_0_4px_rgba(74,222,128,0.4)]" : ""}`}
								onClick={toggleMicrophone}
								title={
									microphoneEnabled ? t("audio.disableMicrophone") : t("audio.enableMicrophone")
								}
							>
								{microphoneEnabled
									? getIcon("micOn", "text-green-400")
									: getIcon("micOff", "text-white/40")}
							</button>
						</div>

						<div className={`${hudGroupClasses} ${styles.electronNoDrag}`}>
							<Tooltip
								content={mousePluginEnabled ? t("plugins.disableMouse") : t("plugins.enableMouse")}
							>
								<button
									className={`${hudIconBtnClasses} ${mousePluginEnabled ? "drop-shadow-[0_0_4px_rgba(74,222,128,0.4)]" : ""}`}
									onClick={handleToggleMousePlugin}
								>
									<MousePointer2
										size={18}
										className={mousePluginEnabled ? "text-green-400" : "text-white/40"}
									/>
								</button>
							</Tooltip>

							<Tooltip
								content={webcamPluginEnabled ? t("webcam.disableWebcam") : t("webcam.enableWebcam")}
							>
								<button
									className={`${hudIconBtnClasses} ${webcamPluginEnabled ? "drop-shadow-[0_0_4px_rgba(74,222,128,0.4)]" : ""}`}
									onClick={() => void handleToggleWebcamPlugin()}
								>
									{webcamPluginEnabled
										? getIcon("webcamOn", "text-green-400")
										: getIcon("webcamOff", "text-white/40")}
								</button>
							</Tooltip>

							<Tooltip
								content={
									!isWindows
										? t("plugins.keyseeWindowsOnly")
										: keyseeEnabled
											? isKeyseeReady
												? t("plugins.keyseeReady")
												: t("plugins.keyseeMissing")
											: t("plugins.enableKeysee")
								}
							>
								<button
									className={`${hudIconBtnClasses} ${
										keyseeEnabled
											? isKeyseeReady
												? "drop-shadow-[0_0_4px_rgba(74,222,128,0.4)]"
												: "drop-shadow-[0_0_4px_rgba(251,191,36,0.45)]"
											: ""
									}`}
									onClick={() => void handleToggleKeysee()}
								>
									<Keyboard
										size={18}
										className={
											keyseeEnabled
												? isKeyseeReady
													? "text-green-400"
													: "text-amber-400"
												: "text-white/40"
										}
									/>
								</button>
							</Tooltip>
						</div>

						<div className={`${hudGroupClasses} ${styles.electronNoDrag}`}>
							<Tooltip content={t("plugins.launchKeysee")}>
								<button
									className={hudIconBtnClasses}
									onClick={() => void handleLaunchKeysee(true)}
									disabled={!isWindows || !isKeyseeReady}
								>
									{getIcon("resume", isKeyseeReady ? "text-white/60" : "text-white/25")}
								</button>
							</Tooltip>
						</div>
					</>
				) : (
					<div
						className={`${hudGroupClasses} px-3 py-2 ${styles.electronNoDrag}`}
						title={selectedSource}
					>
						{getIcon("monitor", "text-white/70")}
						<span className="text-white/70 text-[11px] max-w-[180px] truncate">
							{selectedSource}
						</span>
					</div>
				)}

				{/* Record/Stop group */}
				<button
					className={`flex items-center gap-0.5 rounded-full p-2 transition-colors duration-150 ${styles.electronNoDrag} ${
						recording
							? paused
								? "bg-amber-500/10 hover:bg-amber-500/15"
								: "animate-record-pulse bg-red-500/10"
							: "bg-white/5 hover:bg-white/[0.08]"
					}`}
					onClick={handleRecordToggle}
					disabled={!hasSelectedSource && !recording}
					style={{ flex: "0 0 auto" }}
				>
					{recording ? (
						<>
							{getIcon("stop", paused ? "text-amber-400" : "text-red-400")}
							<span
								className={`${paused ? "text-amber-400" : "text-red-400"} text-xs font-semibold tabular-nums`}
							>
								{formatTimePadded(elapsedSeconds)}
							</span>
						</>
					) : (
						getIcon("record", hasSelectedSource ? "text-white/80" : "text-white/30")
					)}
				</button>

				{recording && (
					<Tooltip content="Add marker (M)">
						<button
							className={`${hudIconBtnClasses} ${styles.electronNoDrag}`}
							onClick={handleAddRecordingMarker}
						>
							<BookmarkPlus size={18} className="text-white/65" />
						</button>
					</Tooltip>
				)}

				{recording && (
					<Tooltip content={paused ? t("tooltips.resumeRecording") : t("tooltips.pauseRecording")}>
						<button
							className={`${hudIconBtnClasses} ${styles.electronNoDrag}`}
							onClick={togglePaused}
						>
							{getIcon(paused ? "resume" : "pause", paused ? "text-amber-400" : "text-white/60")}
						</button>
					</Tooltip>
				)}

				{/* Restart recording */}
				{recording && (
					<div
						className={`${hudGroupClasses} px-2 py-1.5 text-[10px] text-white/65 ${styles.electronNoDrag}`}
						title="Recording markers"
					>
						<span className="uppercase tracking-[0.16em] text-white/35">Markers</span>
						<span className="font-medium tabular-nums text-white/75">{recordingMarkers.length}</span>
						{recordingMarkers.length > 0 && (
							<span className="text-white/45">
								last {formatTimePadded(Math.floor(recordingMarkers[recordingMarkers.length - 1].timeMs / 1000))}
							</span>
						)}
					</div>
				)}

				{recording && (
					<Tooltip content={t("tooltips.restartRecording")}>
						<button
							className={`${hudIconBtnClasses} ${styles.electronNoDrag}`}
							onClick={restartRecording}
						>
							{getIcon("restart", "text-white/60")}
						</button>
					</Tooltip>
				)}

				{/* Cancel recording */}
				{recording && (
					<Tooltip content={t("tooltips.cancelRecording")}>
						<button
							className={`${hudIconBtnClasses} ${styles.electronNoDrag}`}
							onClick={cancelRecording}
						>
							{getIcon("cancel", "text-white/60")}
						</button>
					</Tooltip>
				)}

				{showSetupControls && (
					<>
						{/* Open video file */}
						<Tooltip content={t("tooltips.openVideoFile")}>
							<button
								className={`${hudIconBtnClasses} ${styles.electronNoDrag}`}
								onClick={openVideoFile}
							>
								{getIcon("videoFile", "text-white/60")}
							</button>
						</Tooltip>

						{/* Open project */}
						<Tooltip content={t("tooltips.openProject")}>
							<button
								className={`${hudIconBtnClasses} ${styles.electronNoDrag}`}
								onClick={openProjectFile}
							>
								{getIcon("folder", "text-white/60")}
							</button>
						</Tooltip>
					</>
				)}

				{/* Window controls */}
				<div className={`flex items-center gap-0.5 ${styles.electronNoDrag}`}>
					<button
						className={windowBtnClasses}
						title={t("tooltips.hideHUD")}
						onClick={sendHudOverlayHide}
					>
						{getIcon("minimize", "text-white")}
					</button>
					<button
						className={windowBtnClasses}
						title={t("tooltips.closeApp")}
						onClick={sendHudOverlayClose}
					>
						{getIcon("close", "text-white")}
					</button>
				</div>
			</div>
		</div>
	);
}
