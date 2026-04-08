import {
	normalizeRecordingPluginIds,
	type RecordingPluginId,
} from "./recordingPlugins";
import { normalizeSessionPresetId, type SessionPresetId } from "./sessionPresets";

export interface RecordingMarker {
	id: string;
	timeMs: number;
	label?: string;
}

export interface ProjectMedia {
	screenVideoPath: string;
	webcamVideoPath?: string;
	micAudioPath?: string;
	systemAudioPath?: string;
}

export interface RecordingSession extends ProjectMedia {
	createdAt: number;
	plugins?: RecordingPluginId[];
	presetId?: SessionPresetId;
	markers?: RecordingMarker[];
}

export interface RecordedVideoAssetInput {
	fileName: string;
	videoData: ArrayBuffer;
}

export interface RecordedAudioAssetInput {
	fileName: string;
	audioData: ArrayBuffer;
}

export interface StoreRecordedSessionInput {
	screen: RecordedVideoAssetInput;
	webcam?: RecordedVideoAssetInput;
	mic?: RecordedAudioAssetInput;
	system?: RecordedAudioAssetInput;
	createdAt?: number;
	plugins?: RecordingPluginId[];
	presetId?: SessionPresetId;
	markers?: RecordingMarker[];
}

function normalizePath(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return undefined;
	}

	const trimmed = value.trim();
	return trimmed ? trimmed : undefined;
}

function normalizeRecordingMarkers(candidate: unknown): RecordingMarker[] {
	if (!Array.isArray(candidate)) {
		return [];
	}

	return candidate
		.filter((marker): marker is Partial<RecordingMarker> => Boolean(marker && typeof marker === "object"))
		.map((marker, index) => {
			const normalizedTimeMs =
				typeof marker.timeMs === "number" && Number.isFinite(marker.timeMs)
					? Math.max(0, Math.round(marker.timeMs))
					: 0;
			const normalizedId =
				typeof marker.id === "string" && marker.id.trim()
					? marker.id.trim()
					: `marker-${index + 1}`;
			const normalizedLabel =
				typeof marker.label === "string" && marker.label.trim() ? marker.label.trim() : undefined;

			return {
				id: normalizedId,
				timeMs: normalizedTimeMs,
				...(normalizedLabel ? { label: normalizedLabel } : {}),
			};
		})
		.sort((a, b) => a.timeMs - b.timeMs);
}

export function normalizeProjectMedia(candidate: unknown): ProjectMedia | null {
	if (!candidate || typeof candidate !== "object") {
		return null;
	}

	const raw = candidate as Partial<ProjectMedia>;
	const screenVideoPath = normalizePath(raw.screenVideoPath);

	if (!screenVideoPath) {
		return null;
	}

	const webcamVideoPath = normalizePath(raw.webcamVideoPath);
	const micAudioPath = normalizePath(raw.micAudioPath);
	const systemAudioPath = normalizePath(raw.systemAudioPath);

	return {
		screenVideoPath,
		...(webcamVideoPath ? { webcamVideoPath } : {}),
		...(micAudioPath ? { micAudioPath } : {}),
		...(systemAudioPath ? { systemAudioPath } : {}),
	};
}

export function normalizeRecordingSession(candidate: unknown): RecordingSession | null {
	if (!candidate || typeof candidate !== "object") {
		return null;
	}

	const raw = candidate as Partial<RecordingSession>;
	const media = normalizeProjectMedia(raw);
	if (!media) {
		return null;
	}

	const markers = normalizeRecordingMarkers(raw.markers);

	return {
		...media,
		createdAt:
			typeof raw.createdAt === "number" && Number.isFinite(raw.createdAt)
				? raw.createdAt
				: Date.now(),
		plugins: normalizeRecordingPluginIds(raw.plugins),
		presetId: normalizeSessionPresetId(raw.presetId),
		...(markers.length > 0 ? { markers } : {}),
	};
}
