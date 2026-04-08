const KEYSEE_PLUGIN_PREFS_KEY = "openscreen_keysee_plugin";

export interface KeyseePluginPreferences {
	enabled: boolean;
	executablePath: string | null;
}

export interface KeyseePluginStatus {
	supported: boolean;
	configuredPath: string | null;
	resolvedPath: string | null;
	exists: boolean;
	autoDetected: boolean;
	bundled: boolean;
	source: "configured" | "bundled" | "sidecar" | "installed" | null;
	message?: string;
}

const DEFAULT_KEYSEE_PLUGIN_PREFS: KeyseePluginPreferences = {
	enabled: false,
	executablePath: null,
};

function safeJsonParse(text: string | null): Record<string, unknown> | null {
	if (!text) return null;
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

export function loadKeyseePluginPreferences(): KeyseePluginPreferences {
	let raw: Record<string, unknown> | null = null;
	try {
		raw = safeJsonParse(localStorage.getItem(KEYSEE_PLUGIN_PREFS_KEY));
	} catch {
		return { ...DEFAULT_KEYSEE_PLUGIN_PREFS };
	}

	if (!raw || typeof raw !== "object") {
		return { ...DEFAULT_KEYSEE_PLUGIN_PREFS };
	}

	return {
		enabled: raw.enabled === true,
		executablePath:
			typeof raw.executablePath === "string" && raw.executablePath.trim()
				? raw.executablePath.trim()
				: null,
	};
}

export function saveKeyseePluginPreferences(
	partial: Partial<KeyseePluginPreferences>,
): KeyseePluginPreferences {
	const merged = {
		...loadKeyseePluginPreferences(),
		...partial,
	};

	try {
		localStorage.setItem(KEYSEE_PLUGIN_PREFS_KEY, JSON.stringify(merged));
	} catch {
		// Ignore persistence failures so recording can still continue.
	}

	return merged;
}
