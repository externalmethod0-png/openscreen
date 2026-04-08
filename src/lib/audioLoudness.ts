import type { AudioTrackId } from "@/components/video-editor/types";
import type { AudioWaveformOverview } from "./audioWaveform";

const AUDIO_GAIN_MIN = 0;
const AUDIO_GAIN_MAX = 2;
const DEFAULT_HEADROOM_PEAK = 0.98;
const ACTIVE_RMS_FLOOR = 0.005;
const ACTIVE_PEAK_FLOOR = 0.01;

interface LoudnessTargetProfile {
	targetRms: number;
	analysisMode: "speech" | "active";
	label: string;
}

export interface AudioLoudnessSuggestion {
	trackId: AudioTrackId;
	analysisMode: "speech" | "active";
	analysisLabel: string;
	measuredRms: number;
	measuredDbfs: number | null;
	targetRms: number;
	targetDbfs: number | null;
	suggestedBaseGain: number;
	gainDelta: number;
	maxSafeGain: number;
	clampedByPeak: boolean;
	clampedByRange: boolean;
	bucketCount: number;
}

function clamp(value: number, min: number, max: number): number {
	if (!Number.isFinite(value)) {
		return min;
	}

	return Math.min(max, Math.max(min, value));
}

function computeMedian(values: readonly number[]): number {
	if (values.length === 0) {
		return 0;
	}

	const sorted = [...values].sort((left, right) => left - right);
	const middleIndex = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? (sorted[middleIndex - 1] + sorted[middleIndex]) / 2
		: sorted[middleIndex];
}

function rmsToDbfs(rms: number): number | null {
	if (!(rms > 0)) {
		return null;
	}

	return 20 * Math.log10(rms);
}

function buildTargetProfile(trackId: AudioTrackId): LoudnessTargetProfile {
	return trackId === "mic"
		? {
				targetRms: 0.12,
				analysisMode: "speech",
				label: "speech-weighted",
			}
		: {
				targetRms: 0.08,
				analysisMode: "active",
				label: "active-program",
			};
}

function buildActiveBucketMask(overview: AudioWaveformOverview): boolean[] {
	const medianRms = computeMedian(overview.rmsEnvelope);
	const rmsThreshold = Math.max(ACTIVE_RMS_FLOOR, medianRms * 0.45);
	const peakThreshold = Math.max(ACTIVE_PEAK_FLOOR, rmsThreshold * 2.5);

	return overview.rmsEnvelope.map(
		(rms, index) =>
			rms >= rmsThreshold || (overview.peakEnvelope[index] ?? 0) >= peakThreshold,
	);
}

function selectMeasuredBuckets(
	overview: AudioWaveformOverview,
	trackId: AudioTrackId,
): { values: number[]; analysisMode: LoudnessTargetProfile["analysisMode"]; label: string } | null {
	if (overview.rmsEnvelope.length === 0) {
		return null;
	}

	const profile = buildTargetProfile(trackId);
	const activeMask = buildActiveBucketMask(overview);
	const speechValues = overview.rmsEnvelope.filter(
		(value, index) => overview.speechActivity[index] && value > 0,
	);
	const activeValues = overview.rmsEnvelope.filter(
		(value, index) => activeMask[index] && value > 0,
	);
	const fallbackValues = overview.rmsEnvelope.filter((value) => value > 0);

	if (profile.analysisMode === "speech" && speechValues.length > 0) {
		return {
			values: speechValues,
			analysisMode: "speech",
			label: profile.label,
		};
	}

	if (activeValues.length > 0) {
		return {
			values: activeValues,
			analysisMode: "active",
			label: profile.analysisMode === "speech" ? "speech-fallback" : profile.label,
		};
	}

	if (fallbackValues.length > 0) {
		return {
			values: fallbackValues,
			analysisMode: "active",
			label: "full-track fallback",
		};
	}

	return null;
}

export function suggestAudioTrackLoudnessLeveling(
	trackId: AudioTrackId,
	currentBaseGain: number,
	overview: AudioWaveformOverview | null | undefined,
): AudioLoudnessSuggestion | null {
	if (!overview || overview.rmsEnvelope.length === 0 || overview.peakEnvelope.length === 0) {
		return null;
	}

	const selectedBuckets = selectMeasuredBuckets(overview, trackId);
	if (!selectedBuckets || selectedBuckets.values.length === 0) {
		return null;
	}

	const profile = buildTargetProfile(trackId);
	const integratedRms = Math.sqrt(
		selectedBuckets.values.reduce((sum, value) => sum + value * value, 0) /
			selectedBuckets.values.length,
	);
	if (!(integratedRms > 0)) {
		return null;
	}

	const rawSuggestedGain = profile.targetRms / integratedRms;
	const maxPeak = Math.max(...overview.peakEnvelope, 0);
	const maxSafeGain = maxPeak > 0 ? DEFAULT_HEADROOM_PEAK / maxPeak : AUDIO_GAIN_MAX;
	const rangeClampedGain = clamp(rawSuggestedGain, AUDIO_GAIN_MIN, AUDIO_GAIN_MAX);
	const peakClampedGain = clamp(
		Math.min(rangeClampedGain, maxSafeGain),
		AUDIO_GAIN_MIN,
		AUDIO_GAIN_MAX,
	);

	return {
		trackId,
		analysisMode: selectedBuckets.analysisMode,
		analysisLabel: selectedBuckets.label,
		measuredRms: integratedRms,
		measuredDbfs: rmsToDbfs(integratedRms),
		targetRms: profile.targetRms,
		targetDbfs: rmsToDbfs(profile.targetRms),
		suggestedBaseGain: peakClampedGain,
		gainDelta: peakClampedGain - currentBaseGain,
		maxSafeGain: clamp(maxSafeGain, AUDIO_GAIN_MIN, AUDIO_GAIN_MAX),
		clampedByPeak: peakClampedGain < rangeClampedGain - 0.0001,
		clampedByRange: Math.abs(rangeClampedGain - rawSuggestedGain) > 0.0001,
		bucketCount: selectedBuckets.values.length,
	};
}
