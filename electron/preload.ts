import { contextBridge, ipcRenderer } from "electron";
import type { RecordingSession, StoreRecordedSessionInput } from "../src/lib/recordingSession";

contextBridge.exposeInMainWorld("electronAPI", {
	hudOverlayHide: () => {
		ipcRenderer.send("hud-overlay-hide");
	},
	hudOverlayClose: () => {
		ipcRenderer.send("hud-overlay-close");
	},
	getAssetBasePath: async () => {
		// ask main process for the correct base path (production vs dev)
		return await ipcRenderer.invoke("get-asset-base-path");
	},
	getSources: async (opts: Electron.SourcesOptions) => {
		return await ipcRenderer.invoke("get-sources", opts);
	},
	switchToEditor: () => {
		return ipcRenderer.invoke("switch-to-editor");
	},
	openSourceSelector: () => {
		return ipcRenderer.invoke("open-source-selector");
	},
	selectSource: (source: ProcessedDesktopSource) => {
		return ipcRenderer.invoke("select-source", source);
	},
	getSelectedSource: () => {
		return ipcRenderer.invoke("get-selected-source");
	},
	requestCameraAccess: () => {
		return ipcRenderer.invoke("request-camera-access");
	},

	storeRecordedVideo: (videoData: ArrayBuffer, fileName: string) => {
		return ipcRenderer.invoke("store-recorded-video", videoData, fileName);
	},
	storeRecordedSession: (payload: StoreRecordedSessionInput) => {
		return ipcRenderer.invoke("store-recorded-session", payload);
	},

	getRecordedVideoPath: () => {
		return ipcRenderer.invoke("get-recorded-video-path");
	},
	setRecordingState: (recording: boolean) => {
		return ipcRenderer.invoke("set-recording-state", recording);
	},
	getCursorTelemetry: (videoPath?: string) => {
		return ipcRenderer.invoke("get-cursor-telemetry", videoPath);
	},
	onStopRecordingFromTray: (callback: () => void) => {
		const listener = () => callback();
		ipcRenderer.on("stop-recording-from-tray", listener);
		return () => ipcRenderer.removeListener("stop-recording-from-tray", listener);
	},
	openExternalUrl: (url: string) => {
		return ipcRenderer.invoke("open-external-url", url);
	},
	saveExportedVideo: (videoData: ArrayBuffer, fileName: string) => {
		return ipcRenderer.invoke("save-exported-video", videoData, fileName);
	},
	openVideoFilePicker: () => {
		return ipcRenderer.invoke("open-video-file-picker");
	},
	setCurrentVideoPath: (path: string) => {
		return ipcRenderer.invoke("set-current-video-path", path);
	},
	setCurrentRecordingSession: (session: RecordingSession | null) => {
		return ipcRenderer.invoke("set-current-recording-session", session);
	},
	getCurrentVideoPath: () => {
		return ipcRenderer.invoke("get-current-video-path");
	},
	getCurrentRecordingSession: () => {
		return ipcRenderer.invoke("get-current-recording-session");
	},
	readBinaryFile: (filePath: string) => {
		return ipcRenderer.invoke("read-binary-file", filePath);
	},
	clearCurrentVideoPath: () => {
		return ipcRenderer.invoke("clear-current-video-path");
	},
	saveProjectFile: (projectData: unknown, suggestedName?: string, existingProjectPath?: string) => {
		return ipcRenderer.invoke("save-project-file", projectData, suggestedName, existingProjectPath);
	},
	loadProjectFile: () => {
		return ipcRenderer.invoke("load-project-file");
	},
	loadCurrentProjectFile: () => {
		return ipcRenderer.invoke("load-current-project-file");
	},
	onMenuLoadProject: (callback: () => void) => {
		const listener = () => callback();
		ipcRenderer.on("menu-load-project", listener);
		return () => ipcRenderer.removeListener("menu-load-project", listener);
	},
	onMenuSaveProject: (callback: () => void) => {
		const listener = () => callback();
		ipcRenderer.on("menu-save-project", listener);
		return () => ipcRenderer.removeListener("menu-save-project", listener);
	},
	onMenuSaveProjectAs: (callback: () => void) => {
		const listener = () => callback();
		ipcRenderer.on("menu-save-project-as", listener);
		return () => ipcRenderer.removeListener("menu-save-project-as", listener);
	},
	getPlatform: () => {
		return ipcRenderer.invoke("get-platform");
	},
	getKeyseePluginStatus: (configuredPath?: string | null) => {
		return ipcRenderer.invoke("get-keysee-plugin-status", configuredPath);
	},
	selectWhisperModelPath: () => {
		return ipcRenderer.invoke("select-whisper-model-path");
	},
	selectWebcamBackgroundImage: () => {
		return ipcRenderer.invoke("select-webcam-background-image");
	},
	selectWebcamBackgroundVideo: () => {
		return ipcRenderer.invoke("select-webcam-background-video");
	},
	selectWebcamSegmentationModel: () => {
		return ipcRenderer.invoke("select-webcam-segmentation-model");
	},
	scanVst3Plugins: () => {
		return ipcRenderer.invoke("scan-vst3-plugins");
	},
	selectVst3Plugin: () => {
		return ipcRenderer.invoke("select-vst3-plugin");
	},
	showVst3PluginEditor: (
		pluginPath: string,
		parameters: import("../src/components/video-editor/types").AudioPluginParameterState[],
	) => {
		return ipcRenderer.invoke("show-vst3-plugin-editor", pluginPath, parameters);
	},
	renderVst3AudioChain: (
		inputPath: string,
		plugins: import("../src/components/video-editor/types").AudioPluginInstance[],
	) => {
		return ipcRenderer.invoke("render-vst3-audio-chain", inputPath, plugins);
	},
	getBackgroundRemoverDiagnostics: () => {
		return ipcRenderer.invoke("get-backgroundremover-diagnostics");
	},
	installBackgroundRemoverRuntime: () => {
		return ipcRenderer.invoke("install-backgroundremover-runtime");
	},
	onBackgroundRemoverInstallProgress: (
		callback: (progress: import("../src/lib/backgroundRemover").BackgroundRemoverInstallProgress) => void,
	) => {
		const listener = (
			_: Electron.IpcRendererEvent,
			progress: import("../src/lib/backgroundRemover").BackgroundRemoverInstallProgress,
		) => callback(progress);
		ipcRenderer.on("backgroundremover-install-progress", listener);
		return () => ipcRenderer.removeListener("backgroundremover-install-progress", listener);
	},
	generateBackgroundRemoverWebcamCutout: (inputPath: string) => {
		return ipcRenderer.invoke("generate-backgroundremover-webcam-cutout", inputPath);
	},
	transcribeWithLocalWhisper: (
		mediaPath: string,
		modelPath: string,
		language?: string | null,
	) => {
		return ipcRenderer.invoke("transcribe-with-local-whisper", mediaPath, modelPath, language);
	},
	transcribeAudioWithLocalWhisper: (
		audioData: ArrayBuffer,
		modelPath: string,
		language?: string | null,
	) => {
		return ipcRenderer.invoke(
			"transcribe-audio-with-local-whisper",
			audioData,
			modelPath,
			language,
		);
	},
	selectKeyseeExecutable: () => {
		return ipcRenderer.invoke("select-keysee-executable");
	},
	launchKeyseePlugin: (configuredPath?: string | null) => {
		return ipcRenderer.invoke("launch-keysee-plugin", configuredPath);
	},
	revealInFolder: (filePath: string) => {
		return ipcRenderer.invoke("reveal-in-folder", filePath);
	},
	getSocialPublishingState: () => {
		return ipcRenderer.invoke("get-social-publishing-state");
	},
	saveSocialProviderConfig: (
		providerId: import("../src/lib/socialPublishing").SocialProviderId,
		config: import("../src/lib/socialPublishing").SocialProviderConfigRecord,
	) => {
		return ipcRenderer.invoke("save-social-provider-config", providerId, config);
	},
	connectSocialProvider: (
		providerId: import("../src/lib/socialPublishing").SocialProviderId,
	) => {
		return ipcRenderer.invoke("connect-social-provider", providerId);
	},
	disconnectSocialProvider: (
		providerId: import("../src/lib/socialPublishing").SocialProviderId,
	) => {
		return ipcRenderer.invoke("disconnect-social-provider", providerId);
	},
	selectSocialProviderAccount: (
		providerId: import("../src/lib/socialPublishing").SocialProviderId,
		accountId: string,
	) => {
		return ipcRenderer.invoke("select-social-provider-account", providerId, accountId);
	},
	publishSocialExport: (request: import("../src/lib/socialPublishing").SocialPublishRequest) => {
		return ipcRenderer.invoke("publish-social-export", request);
	},
	getShortcuts: () => {
		return ipcRenderer.invoke("get-shortcuts");
	},
	saveShortcuts: (shortcuts: unknown) => {
		return ipcRenderer.invoke("save-shortcuts", shortcuts);
	},
	setLocale: (locale: string) => {
		return ipcRenderer.invoke("set-locale", locale);
	},
	setMicrophoneExpanded: (expanded: boolean) => {
		ipcRenderer.send("hud:setMicrophoneExpanded", expanded);
	},
	setHasUnsavedChanges: (hasChanges: boolean) => {
		ipcRenderer.send("set-has-unsaved-changes", hasChanges);
	},
	onRequestSaveBeforeClose: (callback: () => Promise<boolean> | boolean) => {
		const listener = async () => {
			try {
				const shouldClose = await callback();
				ipcRenderer.send("save-before-close-done", shouldClose);
			} catch {
				ipcRenderer.send("save-before-close-done", false);
			}
		};
		ipcRenderer.on("request-save-before-close", listener);
		return () => ipcRenderer.removeListener("request-save-before-close", listener);
	},
});
