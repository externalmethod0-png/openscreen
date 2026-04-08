import type {
	AudioPluginChainSettings,
	AudioPluginInstance,
	AudioPluginParameterState,
	AudioAutomationPoint,
	AudioDuckingSettings,
	AudioTrackMixSettings,
} from "@/components/video-editor/types";
import { DEFAULT_AUDIO_PLUGIN_CHAIN_SETTINGS } from "@/components/video-editor/types";

export const AUDIO_GAIN_MIN = 0;
export const AUDIO_GAIN_MAX = 2;

function clamp(value: number, min: number, max: number) {
	if (Number.isNaN(value)) return min;
	return Math.min(max, Math.max(min, value));
}

export function sortAutomationPoints(points: AudioAutomationPoint[]): AudioAutomationPoint[] {
	return [...points].sort((a, b) => a.timeMs - b.timeMs);
}

export function normalizeAutomationPoints(points: unknown): AudioAutomationPoint[] {
	if (!Array.isArray(points)) {
		return [];
	}

	return sortAutomationPoints(
		points
			.filter((point): point is AudioAutomationPoint => Boolean(point && typeof point === "object"))
			.map((point, index) => ({
				id:
					typeof point.id === "string" && point.id.trim()
						? point.id
						: `audio-point-${index + 1}`,
				timeMs:
					typeof point.timeMs === "number" && Number.isFinite(point.timeMs)
						? Math.max(0, Math.round(point.timeMs))
						: 0,
				gain:
					typeof point.gain === "number" && Number.isFinite(point.gain)
						? clamp(point.gain, AUDIO_GAIN_MIN, AUDIO_GAIN_MAX)
						: 1,
			})),
	);
}

function normalizeAudioPluginInstances(candidate: unknown): AudioPluginInstance[] {
	if (!Array.isArray(candidate)) {
		return [];
	}

	return candidate
		.filter(
			(plugin): plugin is Partial<AudioPluginInstance> =>
				Boolean(plugin && typeof plugin === "object"),
		)
		.map((plugin, index) => {
			const filePath =
				typeof plugin.filePath === "string" && plugin.filePath.trim()
					? plugin.filePath.trim()
					: "";
			const name =
				typeof plugin.name === "string" && plugin.name.trim()
					? plugin.name.trim()
					: filePath
						? filePath.split(/[\\/]/).pop()?.replace(/\.vst3$/i, "") ?? `VST3 ${index + 1}`
						: `VST3 ${index + 1}`;

			return {
				id:
					typeof plugin.id === "string" && plugin.id.trim()
						? plugin.id.trim()
						: `audio-plugin-${index + 1}`,
				format: "vst3" as const,
				name,
				filePath,
				vendor:
					typeof plugin.vendor === "string" && plugin.vendor.trim()
						? plugin.vendor.trim()
						: null,
				version:
					typeof plugin.version === "string" && plugin.version.trim()
						? plugin.version.trim()
						: null,
				enabled: plugin.enabled !== false,
				bypassed: plugin.bypassed === true,
				supportsEditor:
					typeof plugin.supportsEditor === "boolean" ? plugin.supportsEditor : true,
				parameters: normalizeAudioPluginParameters((plugin as { parameters?: unknown }).parameters),
			};
		})
		.filter((plugin) => plugin.filePath.length > 0);
}

function normalizeAudioPluginParameterValue(
	value: unknown,
	type: AudioPluginParameterState["type"],
): AudioPluginParameterState["value"] {
	if (type === "boolean") {
		return value === true;
	}

	if (type === "number") {
		return typeof value === "number" && Number.isFinite(value) ? value : 0;
	}

	return typeof value === "string" ? value : String(value ?? "");
}

function normalizeAudioPluginParameterValues(
	value: unknown,
	type: AudioPluginParameterState["type"],
): AudioPluginParameterState["validValues"] {
	if (!Array.isArray(value)) {
		return null;
	}

	const normalized = value
		.map((item) => normalizeAudioPluginParameterValue(item, type))
		.filter((item, index, items) => items.findIndex((candidate) => candidate === item) === index);
	return normalized.length > 0 ? normalized : null;
}

function normalizeAudioPluginParameters(candidate: unknown): AudioPluginParameterState[] {
	if (!Array.isArray(candidate)) {
		return [];
	}

	return candidate
		.filter(
			(parameter): parameter is Partial<AudioPluginParameterState> =>
				Boolean(parameter && typeof parameter === "object"),
		)
		.map((parameter, index) => {
			const type: AudioPluginParameterState["type"] =
				parameter.type === "boolean" || parameter.type === "string" || parameter.type === "number"
					? parameter.type
					: typeof parameter.value === "boolean"
						? "boolean"
						: typeof parameter.value === "number"
							? "number"
							: "string";

			return {
				id:
					typeof parameter.id === "string" && parameter.id.trim()
						? parameter.id.trim()
						: `audio-plugin-param-${index + 1}`,
				label:
					typeof parameter.label === "string" && parameter.label.trim()
						? parameter.label.trim()
						: typeof parameter.id === "string" && parameter.id.trim()
							? parameter.id.trim()
							: `Parameter ${index + 1}`,
				type,
				value: normalizeAudioPluginParameterValue(parameter.value, type),
				defaultValue:
					parameter.defaultValue === null || parameter.defaultValue === undefined
						? null
						: normalizeAudioPluginParameterValue(parameter.defaultValue, type),
				minValue:
					typeof parameter.minValue === "number" && Number.isFinite(parameter.minValue)
						? parameter.minValue
						: null,
				maxValue:
					typeof parameter.maxValue === "number" && Number.isFinite(parameter.maxValue)
						? parameter.maxValue
						: null,
				stepSize:
					typeof parameter.stepSize === "number" && Number.isFinite(parameter.stepSize)
						? parameter.stepSize
						: null,
				units:
					typeof parameter.units === "string" && parameter.units.trim()
						? parameter.units.trim()
						: null,
				validValues: normalizeAudioPluginParameterValues(parameter.validValues, type),
			};
		});
}

export function normalizeAudioPluginChainSettings(
	candidate: Partial<AudioPluginChainSettings> | undefined,
): AudioPluginChainSettings {
	return {
		enabled: typeof candidate?.enabled === "boolean" ? candidate.enabled : true,
		plugins: normalizeAudioPluginInstances(candidate?.plugins),
	};
}

export function normalizeAudioTrackMixSettings(
	candidate: Partial<AudioTrackMixSettings> | undefined,
): AudioTrackMixSettings {
	return {
		enabled: typeof candidate?.enabled === "boolean" ? candidate.enabled : true,
		baseGain:
			typeof candidate?.baseGain === "number" && Number.isFinite(candidate.baseGain)
				? clamp(candidate.baseGain, AUDIO_GAIN_MIN, AUDIO_GAIN_MAX)
				: 1,
		automationPoints: normalizeAutomationPoints(candidate?.automationPoints),
		pluginChain: normalizeAudioPluginChainSettings(
			candidate?.pluginChain ?? DEFAULT_AUDIO_PLUGIN_CHAIN_SETTINGS,
		),
	};
}

export function normalizeAudioDuckingSettings(
	candidate: Partial<AudioDuckingSettings> | undefined,
): AudioDuckingSettings {
	return {
		enabled: typeof candidate?.enabled === "boolean" ? candidate.enabled : false,
		amount:
			typeof candidate?.amount === "number" && Number.isFinite(candidate.amount)
				? clamp(candidate.amount, 0, 1)
				: 0.6,
		threshold:
			typeof candidate?.threshold === "number" && Number.isFinite(candidate.threshold)
				? clamp(candidate.threshold, 0.001, 1)
				: 0.035,
		attackMs:
			typeof candidate?.attackMs === "number" && Number.isFinite(candidate.attackMs)
				? clamp(candidate.attackMs, 0, 3000)
				: 90,
		releaseMs:
			typeof candidate?.releaseMs === "number" && Number.isFinite(candidate.releaseMs)
				? clamp(candidate.releaseMs, 0, 5000)
				: 260,
	};
}

export function resolveAutomationGain(
	baseGain: number,
	points: AudioAutomationPoint[],
	timeMs: number,
): number {
	const normalizedBase = clamp(baseGain, AUDIO_GAIN_MIN, AUDIO_GAIN_MAX);
	if (points.length === 0) {
		return normalizedBase;
	}

	const sorted = sortAutomationPoints(points);
	if (timeMs <= sorted[0].timeMs) {
		return sorted[0].timeMs === 0 ? sorted[0].gain : normalizedBase;
	}

	for (let index = 0; index < sorted.length - 1; index += 1) {
		const current = sorted[index];
		const next = sorted[index + 1];
		if (timeMs >= current.timeMs && timeMs <= next.timeMs) {
			const span = Math.max(1, next.timeMs - current.timeMs);
			const progress = clamp((timeMs - current.timeMs) / span, 0, 1);
			return current.gain + (next.gain - current.gain) * progress;
		}
	}

	return sorted[sorted.length - 1].gain;
}

export function calculateRmsLevel(timeDomainData: Float32Array): number {
	if (timeDomainData.length === 0) {
		return 0;
	}

	let sum = 0;
	for (let index = 0; index < timeDomainData.length; index += 1) {
		const sample = timeDomainData[index];
		sum += sample * sample;
	}
	return Math.sqrt(sum / timeDomainData.length);
}

export function resolveDuckTargetGain(
	micLevel: number,
	settings: AudioDuckingSettings,
): number {
	if (!settings.enabled) {
		return 1;
	}

	return micLevel >= settings.threshold ? 1 - settings.amount : 1;
}

export function smoothTowardsTarget(
	currentValue: number,
	targetValue: number,
	deltaMs: number,
	timeConstantMs: number,
): number {
	if (timeConstantMs <= 0 || deltaMs <= 0) {
		return targetValue;
	}

	const blend = 1 - Math.exp(-deltaMs / timeConstantMs);
	return currentValue + (targetValue - currentValue) * blend;
}
