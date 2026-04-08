/// <reference types="vite/client" />
/// <reference types="../electron/electron-env" />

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
		storeRecordedVideo: (
			videoData: ArrayBuffer,
			fileName: string,
		) => Promise<{
			success: boolean;
			path?: string;
			session?: import("./lib/recordingSession").RecordingSession;
			message?: string;
			error?: string;
		}>;
		storeRecordedSession: (
			payload: import("./lib/recordingSession").StoreRecordedSessionInput,
		) => Promise<{
			success: boolean;
			path?: string;
			session?: import("./lib/recordingSession").RecordingSession;
			message?: string;
			error?: string;
		}>;
		getRecordedVideoPath: () => Promise<{
			success: boolean;
			path?: string;
			message?: string;
			error?: string;
		}>;
		getAssetBasePath: () => Promise<string | null>;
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
		) => Promise<{
			success: boolean;
			path?: string;
			message?: string;
			canceled?: boolean;
		}>;
		openVideoFilePicker: () => Promise<{ success: boolean; path?: string; canceled?: boolean }>;
		setCurrentVideoPath: (path: string) => Promise<{ success: boolean }>;
		setCurrentRecordingSession: (
			session: import("./lib/recordingSession").RecordingSession | null,
		) => Promise<{
			success: boolean;
			session?: import("./lib/recordingSession").RecordingSession;
		}>;
		getCurrentVideoPath: () => Promise<{ success: boolean; path?: string }>;
		getCurrentRecordingSession: () => Promise<{
			success: boolean;
			session?: import("./lib/recordingSession").RecordingSession;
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
		) => Promise<import("./lib/keyseePlugin").KeyseePluginStatus>;
		selectWhisperModelPath: () => Promise<{
			success: boolean;
			path?: string;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		scanVst3Plugins: () => Promise<{
			success: boolean;
			plugins?: import("./components/video-editor/types").Vst3PluginDescriptor[];
			message?: string;
			error?: string;
		}>;
		selectVst3Plugin: () => Promise<{
			success: boolean;
			plugin?: import("./components/video-editor/types").Vst3PluginDescriptor;
			canceled?: boolean;
			message?: string;
			error?: string;
		}>;
		showVst3PluginEditor: (
			pluginPath: string,
			parameters: import("./components/video-editor/types").AudioPluginParameterState[],
		) => Promise<{
			success: boolean;
			plugin?: import("./components/video-editor/types").Vst3PluginDescriptor;
			parameters?: import("./components/video-editor/types").AudioPluginParameterState[];
			message?: string;
			error?: string;
		}>;
		renderVst3AudioChain: (
			inputPath: string,
			plugins: import("./components/video-editor/types").AudioPluginInstance[],
		) => Promise<import("../electron/vst3").RenderedVst3AudioChainResult>;
		transcribeWithLocalWhisper: (
			mediaPath: string,
			modelPath: string,
			language?: string | null,
		) => Promise<{
			success: boolean;
			text?: string;
			chunks?: import("./lib/subtitles").WhisperSubtitleChunk[];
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
			chunks?: import("./lib/subtitles").WhisperSubtitleChunk[];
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
		getSocialPublishingState: () => Promise<import("./lib/socialPublishing").SocialPublishingState>;
		saveSocialProviderConfig: (
			providerId: import("./lib/socialPublishing").SocialProviderId,
			config: import("./lib/socialPublishing").SocialProviderConfigRecord,
		) => Promise<import("./lib/socialPublishing").SocialMutationResult>;
		connectSocialProvider: (
			providerId: import("./lib/socialPublishing").SocialProviderId,
		) => Promise<import("./lib/socialPublishing").SocialMutationResult>;
		disconnectSocialProvider: (
			providerId: import("./lib/socialPublishing").SocialProviderId,
		) => Promise<import("./lib/socialPublishing").SocialMutationResult>;
		selectSocialProviderAccount: (
			providerId: import("./lib/socialPublishing").SocialProviderId,
			accountId: string,
		) => Promise<import("./lib/socialPublishing").SocialMutationResult>;
		publishSocialExport: (
			request: import("./lib/socialPublishing").SocialPublishRequest,
		) => Promise<import("./lib/socialPublishing").SocialPublishBatchResult>;
		setMicrophoneExpanded: (expanded: boolean) => void;
		setHasUnsavedChanges: (hasChanges: boolean) => void;
		onRequestSaveBeforeClose: (callback: () => Promise<boolean> | boolean) => () => void;
		setLocale: (locale: string) => Promise<void>;
	};
}
