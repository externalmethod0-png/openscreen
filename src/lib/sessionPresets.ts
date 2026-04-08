import type { EditorState } from "../hooks/useEditorHistory";
import { NO_BACKGROUND_WALLPAPER } from "./background";
import {
	DEFAULT_SCREEN_FRAMING_MODE,
	DEFAULT_SCREEN_POSITION,
	DEFAULT_WEBCAM_BACKGROUND_MODE,
	DEFAULT_WEBCAM_LAYOUT_PRESET,
	DEFAULT_WEBCAM_MASK_SHAPE,
	DEFAULT_WEBCAM_POSITION,
} from "../components/video-editor/types";

export const SESSION_PRESET_IDS = ["vertical-tutorial", "horizontal-studio"] as const;

export type SessionPresetId = (typeof SESSION_PRESET_IDS)[number];

export interface SessionPresetDefinition {
	id: SessionPresetId;
	labelKey: string;
	descriptionKey: string;
	editorDefaults: Partial<EditorState>;
}

const SESSION_PRESET_STORAGE_KEY = "openscreen_session_preset";

export const DEFAULT_SESSION_PRESET_ID: SessionPresetId = "vertical-tutorial";

export const SESSION_PRESET_DEFINITIONS: readonly SessionPresetDefinition[] = [
	{
		id: "vertical-tutorial",
		labelKey: "presets.verticalTutorial.label",
		descriptionKey: "presets.verticalTutorial.description",
		editorDefaults: {
			aspectRatio: "9:16",
			padding: 0,
			wallpaper: NO_BACKGROUND_WALLPAPER,
			shadowIntensity: 0,
			showBlur: false,
			borderRadius: 0,
			screenFramingMode: DEFAULT_SCREEN_FRAMING_MODE,
			screenPosition: DEFAULT_SCREEN_POSITION,
			webcamLayoutPreset: "picture-in-picture",
			webcamBackgroundMode: DEFAULT_WEBCAM_BACKGROUND_MODE,
			webcamMaskShape: DEFAULT_WEBCAM_MASK_SHAPE,
			webcamPosition: DEFAULT_WEBCAM_POSITION,
		},
	},
	{
		id: "horizontal-studio",
		labelKey: "presets.horizontalStudio.label",
		descriptionKey: "presets.horizontalStudio.description",
		editorDefaults: {
			aspectRatio: "native",
			padding: 0,
			wallpaper: NO_BACKGROUND_WALLPAPER,
			shadowIntensity: 0,
			showBlur: false,
			borderRadius: 0,
			screenFramingMode: DEFAULT_SCREEN_FRAMING_MODE,
			screenPosition: DEFAULT_SCREEN_POSITION,
			webcamLayoutPreset: DEFAULT_WEBCAM_LAYOUT_PRESET,
			webcamBackgroundMode: DEFAULT_WEBCAM_BACKGROUND_MODE,
			webcamMaskShape: DEFAULT_WEBCAM_MASK_SHAPE,
			webcamPosition: DEFAULT_WEBCAM_POSITION,
		},
	},
] as const;

export function normalizeSessionPresetId(candidate: unknown): SessionPresetId {
	return typeof candidate === "string" &&
		SESSION_PRESET_IDS.includes(candidate as SessionPresetId)
		? (candidate as SessionPresetId)
		: DEFAULT_SESSION_PRESET_ID;
}

export function getSessionPresetDefinition(presetId?: SessionPresetId | null): SessionPresetDefinition {
	const normalizedId = normalizeSessionPresetId(presetId);
	return (
		SESSION_PRESET_DEFINITIONS.find((definition) => definition.id === normalizedId) ??
		SESSION_PRESET_DEFINITIONS[0]
	);
}

export function loadSelectedSessionPresetId(): SessionPresetId {
	try {
		return normalizeSessionPresetId(localStorage.getItem(SESSION_PRESET_STORAGE_KEY));
	} catch {
		return DEFAULT_SESSION_PRESET_ID;
	}
}

export function saveSelectedSessionPresetId(presetId: SessionPresetId): SessionPresetId {
	const normalizedId = normalizeSessionPresetId(presetId);
	try {
		localStorage.setItem(SESSION_PRESET_STORAGE_KEY, normalizedId);
	} catch {
		// Ignore persistence failures so recording can still continue.
	}
	return normalizedId;
}

export function buildSessionPresetEditorDefaults(
	presetId?: SessionPresetId | null,
): Partial<EditorState> {
	return {
		...getSessionPresetDefinition(presetId).editorDefaults,
	};
}
