export const RECORDING_PLUGIN_IDS = ["mouse", "webcam", "keysee"] as const;

export type RecordingPluginId = (typeof RECORDING_PLUGIN_IDS)[number];

export interface RecordingPluginDefinition {
	id: RecordingPluginId;
	requiresWindows?: boolean;
}

export const RECORDING_PLUGINS: readonly RecordingPluginDefinition[] = [
	{ id: "mouse" },
	{ id: "webcam" },
	{ id: "keysee", requiresWindows: true },
];

const RECORDING_PLUGIN_PREFS_KEY = "openscreen_recording_plugins";
const LEGACY_KEYSEE_PLUGIN_PREFS_KEY = "openscreen_keysee_plugin";

interface StoredRecordingPluginPreferences {
	enabledIds: RecordingPluginId[];
}

function safeJsonParse(text: string | null): Record<string, unknown> | null {
	if (!text) {
		return null;
	}

	try {
		return JSON.parse(text) as Record<string, unknown>;
	} catch {
		return null;
	}
}

export function normalizeRecordingPluginIds(candidate: unknown): RecordingPluginId[] {
	const rawObject =
		candidate && typeof candidate === "object" ? (candidate as { enabledIds?: unknown }) : null;
	const rawIds = Array.isArray(candidate)
		? candidate
		: rawObject && Array.isArray(rawObject.enabledIds)
			? rawObject.enabledIds
			: [];

	const seen = new Set<RecordingPluginId>();
	const rawIdSet = new Set(
		rawIds.filter((value: unknown): value is RecordingPluginId =>
			typeof value === "string" && RECORDING_PLUGIN_IDS.includes(value as RecordingPluginId),
		),
	);

	return RECORDING_PLUGIN_IDS.filter((pluginId) => {
		if (!rawIdSet.has(pluginId) || seen.has(pluginId)) {
			return false;
		}

		seen.add(pluginId);
		return true;
	});
}

export function hasRecordingPlugin(
	pluginIds: readonly RecordingPluginId[],
	pluginId: RecordingPluginId,
): boolean {
	return pluginIds.includes(pluginId);
}

function loadLegacyEnabledPluginIds(): RecordingPluginId[] {
	try {
		const legacy = safeJsonParse(localStorage.getItem(LEGACY_KEYSEE_PLUGIN_PREFS_KEY));
		return legacy?.enabled === true ? ["keysee"] : [];
	} catch {
		return [];
	}
}

export function loadEnabledRecordingPlugins(): RecordingPluginId[] {
	try {
		const raw = safeJsonParse(localStorage.getItem(RECORDING_PLUGIN_PREFS_KEY));
		const storedIds = normalizeRecordingPluginIds(raw);
		const legacyIds = loadLegacyEnabledPluginIds();
		return normalizeRecordingPluginIds([...storedIds, ...legacyIds]);
	} catch {
		return [];
	}
}

export function saveEnabledRecordingPlugins(
	pluginIds: readonly RecordingPluginId[],
): RecordingPluginId[] {
	const normalized = normalizeRecordingPluginIds(pluginIds);
	const payload: StoredRecordingPluginPreferences = {
		enabledIds: normalized,
	};

	try {
		localStorage.setItem(RECORDING_PLUGIN_PREFS_KEY, JSON.stringify(payload));
	} catch {
		// Ignore persistence failures so recording can still continue.
	}

	return normalized;
}
