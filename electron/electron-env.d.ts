/// <reference types="vite-plugin-electron/electron-env" />

declare namespace NodeJS {
	interface ProcessEnv {
		/**
		 * The built directory structure
		 *
		 * ```tree
		 * ├─┬─┬ dist
		 * │ │ └── index.html
		 * │ │
		 * │ ├─┬ dist-electron
		 * │ │ ├── main.js
		 * │ │ └── preload.js
		 * │
		 * ```
		 */
		APP_ROOT: string;
		/** /dist/ or /public/ */
		VITE_PUBLIC: string;
	}
}

// Used in Renderer process, expose in `preload.ts`
interface Window {
	electronAPI: {
		getSources: (opts: Electron.SourcesOptions) => Promise<ProcessedDesktopSource[]>;
		switchToEditor: () => Promise<void>;
		openSourceSelector: () => Promise<void>;
		selectSource: (source: ProcessedDesktopSource) => Promise<ProcessedDesktopSource | null>;
		getSelectedSource: () => Promise<ProcessedDesktopSource | null>;
		requestCameraAccess: () => Promise<{
			success: boolean;
			granted: boolean;
			status: string;
			error?: string;
		}>;
		getAssetBasePath: () => Promise<string | null>;
		storeRecordedVideo: (
			videoData: ArrayBuffer,
			fileName: string,
		) => Promise<{
			success: boolean;
			path?: string;
			session?: import("../src/lib/recordingSession").RecordingSession;
			message?: string;
			error?: string;
		}>;
		storeRecordedSession: (
			payload: import("../src/lib/recordingSession").StoreRecordedSessionInput,
		) => Promise<{
			success: boolean;
			path?: string;
			session?: import("../src/lib/recordingSession").RecordingSession;
			message?: string;
			error?: string;
		}>;
		getRecordedVideoPath: () => Promise<{
			success: boolean;
			path?: string;
			message?: string;
			error?: string;
		}>;
		setRecordingState: (recording: boolean) => Promise<void>;
		getCursorTelemetry: (videoPath?: string) => Promise<{
			success: boolean;
			samples: CursorTelemetryPoint[];
			message?: string;
			error?: string;
		}>;
		onStopRecordingFromTray: (callback: () => void) => () => void;
		openExternalUrl: (url: string) => Promise<{ success: boolean; error?: string }>;
		saveExportedVideo: (
			videoData: ArrayBuffer,
			fileName: string,
		) => Promise<{ success: boolean; path?: string; message?: string; canceled?: boolean }>;
		openVideoFilePicker: () => Promise<{ success: boolean; path?: string; canceled?: boolean }>;
		setCurrentVideoPath: (path: string) => Promise<{ success: boolean }>;
		setCurrentRecordingSession: (
			session: import("../src/lib/recordingSession").RecordingSession | null,
		) => Promise<{
			success: boolean;
			session?: import("../src/lib/recordingSession").RecordingSession;
		}>;
		getCurrentVideoPath: () => Promise<{ success: boolean; path?: string }>;
		getCurrentRecordingSession: () => Promise<{
			success: boolean;
			session?: import("../src/lib/recordingSession").RecordingSession;
		}>;
		readBinaryFile: (filePath: string) => Promise<{
			success: boolean;
			data?: ArrayBuffer;
			path?: string;
			message?: string;
			error?: string;
		}>;
		clearCurrentVideoPath: () => Promise<{ success: boolean }>;
		saveProjectFile: (
			projectData: unknown,
			suggestedName?: string,
			existingProjectPath?: string,
		) => Promise<{
			success: boolean;
			path?: string;
			message?: string;
			canceled?: boolean;
			error?: string;
		}>;
		loadProjectFile: () => Promise<{
			success: boolean;
			path?: string;
			project?: unknown;
			message?: string;
			canceled?: boolean;
			error?: string;
		}>;
		loadCurrentProjectFile: () => Promise<{
			success: boolean;
			path?: string;
			project?: unknown;
			message?: string;
			canceled?: boolean;
			error?: string;
		}>;
		onMenuLoadProject: (callback: () => void) => () => void;
		onMenuSaveProject: (callback: () => void) => () => void;
		onMenuSaveProjectAs: (callback: () => void) => () => void;
		getPlatform: () => Promise<string>;
		getKeyseePluginStatus: (
			configuredPath?: string | null,
		) => Promise<import("../src/lib/keyseePlugin").KeyseePluginStatus>;
		selectWhisperModelPath: () => Promise<{
			success: boolean;
			path?: string;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		selectWebcamBackgroundImage: () => Promise<{
			success: boolean;
			path?: string;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		selectWebcamBackgroundVideo: () => Promise<{
			success: boolean;
			path?: string;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		selectWebcamSegmentationModel: () => Promise<{
			success: boolean;
			path?: string;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		scanVst3Plugins: () => Promise<{
			success: boolean;
			plugins?: import("../src/components/video-editor/types").Vst3PluginDescriptor[];
			message?: string;
			error?: string;
		}>;
		selectVst3Plugin: () => Promise<{
			success: boolean;
			plugin?: import("../src/components/video-editor/types").Vst3PluginDescriptor;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		showVst3PluginEditor: (
			pluginPath: string,
			parameters: import("../src/components/video-editor/types").AudioPluginParameterState[],
		) => Promise<{
			success: boolean;
			plugin?: import("../src/components/video-editor/types").Vst3PluginDescriptor;
			parameters?: import("../src/components/video-editor/types").AudioPluginParameterState[];
			message?: string;
			error?: string;
		}>;
		renderVst3AudioChain: (
			inputPath: string,
			plugins: import("../src/components/video-editor/types").AudioPluginInstance[],
		) => Promise<import("./vst3").RenderedVst3AudioChainResult>;
		getBackgroundRemoverDiagnostics: () => Promise<
			import("../src/lib/backgroundRemover").BackgroundRemoverDiagnostics
		>;
		installBackgroundRemoverRuntime: () => Promise<
			import("../src/lib/backgroundRemover").BackgroundRemoverInstallResult
		>;
		onBackgroundRemoverInstallProgress: (
			callback: (
				progress: import("../src/lib/backgroundRemover").BackgroundRemoverInstallProgress,
			) => void,
		) => () => void;
		generateBackgroundRemoverWebcamCutout: (inputPath: string) => Promise<{
			success: boolean;
			path?: string;
			message?: string;
			error?: string;
			diagnostics?: import("../src/lib/backgroundRemover").BackgroundRemoverDiagnostics;
		}>;
		transcribeWithLocalWhisper: (
			mediaPath: string,
			modelPath: string,
			language?: string | null,
		) => Promise<{
			success: boolean;
			text?: string;
			chunks?: import("../src/lib/subtitles").WhisperSubtitleChunk[];
			message?: string;
			error?: string;
		}>;
		transcribeAudioWithLocalWhisper: (
			audioData: ArrayBuffer,
			modelPath: string,
			language?: string | null,
		) => Promise<{
			success: boolean;
			text?: string;
			chunks?: import("../src/lib/subtitles").WhisperSubtitleChunk[];
			message?: string;
			error?: string;
		}>;
		selectKeyseeExecutable: () => Promise<{
			success: boolean;
			path?: string;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		launchKeyseePlugin: (
			configuredPath?: string | null,
		) => Promise<{
			success: boolean;
			path?: string;
			autoDetected?: boolean;
			message?: string;
			error?: string;
		}>;
		getSocialPublishingState: () => Promise<
			import("../src/lib/socialPublishing").SocialPublishingState
		>;
		saveSocialProviderConfig: (
			providerId: import("../src/lib/socialPublishing").SocialProviderId,
			config: import("../src/lib/socialPublishing").SocialProviderConfigRecord,
		) => Promise<import("../src/lib/socialPublishing").SocialMutationResult>;
		connectSocialProvider: (
			providerId: import("../src/lib/socialPublishing").SocialProviderId,
		) => Promise<import("../src/lib/socialPublishing").SocialMutationResult>;
		disconnectSocialProvider: (
			providerId: import("../src/lib/socialPublishing").SocialProviderId,
		) => Promise<import("../src/lib/socialPublishing").SocialMutationResult>;
		selectSocialProviderAccount: (
			providerId: import("../src/lib/socialPublishing").SocialProviderId,
			accountId: string,
		) => Promise<import("../src/lib/socialPublishing").SocialMutationResult>;
		publishSocialExport: (
			request: import("../src/lib/socialPublishing").SocialPublishRequest,
		) => Promise<import("../src/lib/socialPublishing").SocialPublishBatchResult>;
		revealInFolder: (
			filePath: string,
		) => Promise<{ success: boolean; error?: string; message?: string }>;
		getShortcuts: () => Promise<Record<string, unknown> | null>;
		saveShortcuts: (shortcuts: unknown) => Promise<{ success: boolean; error?: string }>;
		hudOverlayHide: () => void;
		hudOverlayClose: () => void;
		setMicrophoneExpanded: (expanded: boolean) => void;
		setHasUnsavedChanges: (hasChanges: boolean) => void;
		onRequestSaveBeforeClose: (callback: () => Promise<boolean> | boolean) => () => void;
		setLocale: (locale: string) => Promise<void>;
	};
}

interface ProcessedDesktopSource {
	id: string;
	name: string;
	display_id: string;
	thumbnail: string | null;
	appIcon: string | null;
}

interface CursorTelemetryPoint {
	timeMs: number;
	cx: number;
	cy: number;
}
