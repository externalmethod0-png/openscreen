import type { AudioWaveformOverview } from "./audioWaveform";

export interface SilenceRegion {
	startMs: number;
	endMs: number;
	durationMs: number;
	averageRms: number;
	maxPeak: number;
}

export interface SilenceDetectionOptions {
	minSilenceMs?: number;
	edgePaddingMs?: number;
	mergeGapMs?: number;
	maxRegions?: number;
}

const DEFAULT_MIN_SILENCE_MS = 520;
const DEFAULT_EDGE_PADDING_MS = 120;
const DEFAULT_MERGE_GAP_MS = 140;
const DEFAULT_MAX_REGIONS = 120;

function computeMedian(values: number[]): number {
	if (values.length === 0) {
		return 0;
	}

	const sorted = [...values].sort((left, right) => left - right);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? (sorted[middle - 1] + sorted[middle]) / 2
		: sorted[middle];
}

function mergeRegions(regions: SilenceRegion[], mergeGapMs: number): SilenceRegion[] {
	if (regions.length <= 1) {
		return regions;
	}

	const sorted = [...regions].sort((left, right) => left.startMs - right.startMs);
	const merged: SilenceRegion[] = [sorted[0]];

	for (let index = 1; index < sorted.length; index += 1) {
		const current = sorted[index];
		const previous = merged[merged.length - 1];
		if (current.startMs <= previous.endMs + mergeGapMs) {
			previous.endMs = Math.max(previous.endMs, current.endMs);
			previous.durationMs = Math.max(0, previous.endMs - previous.startMs);
			previous.averageRms = Math.max(previous.averageRms, current.averageRms);
			previous.maxPeak = Math.max(previous.maxPeak, current.maxPeak);
			continue;
		}

		merged.push({ ...current });
	}

	return merged;
}

export function detectSilenceRegions(
	waveform: AudioWaveformOverview | null | undefined,
	options: SilenceDetectionOptions = {},
): SilenceRegion[] {
	if (!waveform || waveform.bucketDurationMs <= 0 || waveform.durationMs <= 0) {
		return [];
	}

	const minSilenceMs = Math.max(80, options.minSilenceMs ?? DEFAULT_MIN_SILENCE_MS);
	const edgePaddingMs = Math.max(0, options.edgePaddingMs ?? DEFAULT_EDGE_PADDING_MS);
	const mergeGapMs = Math.max(0, options.mergeGapMs ?? DEFAULT_MERGE_GAP_MS);
	const maxRegions = Math.max(1, options.maxRegions ?? DEFAULT_MAX_REGIONS);
	const bucketDurationMs = waveform.bucketDurationMs;
	const medianRms = computeMedian(waveform.rmsEnvelope);
	const rmsSilenceThreshold = Math.max(0.012, medianRms * 1.25);
	const peakSilenceThreshold = Math.max(0.04, rmsSilenceThreshold * 3.5);

	const regions: SilenceRegion[] = [];
	let regionStartIndex: number | null = null;

	const commitRegion = (endExclusiveIndex: number) => {
		if (regionStartIndex === null) {
			return;
		}

		const rawStartMs = regionStartIndex * bucketDurationMs;
		const rawEndMs = Math.min(waveform.durationMs, endExclusiveIndex * bucketDurationMs);
		const trimmedStartMs = Math.min(rawEndMs, rawStartMs + edgePaddingMs);
		const trimmedEndMs = Math.max(trimmedStartMs, rawEndMs - edgePaddingMs);
		const durationMs = Math.max(0, trimmedEndMs - trimmedStartMs);

		if (durationMs >= minSilenceMs) {
			const sliceRms = waveform.rmsEnvelope.slice(regionStartIndex, endExclusiveIndex);
			const slicePeak = waveform.peakEnvelope.slice(regionStartIndex, endExclusiveIndex);
			regions.push({
				startMs: trimmedStartMs,
				endMs: trimmedEndMs,
				durationMs,
				averageRms:
					sliceRms.reduce((sum, value) => sum + value, 0) / Math.max(1, sliceRms.length),
				maxPeak: Math.max(0, ...slicePeak),
			});
		}

		regionStartIndex = null;
	};

	for (let index = 0; index < waveform.rmsEnvelope.length; index += 1) {
		const isSpeech = waveform.speechActivity[index] ?? false;
		const rms = waveform.rmsEnvelope[index] ?? 0;
		const peak = waveform.peakEnvelope[index] ?? 0;
		const isSilentBucket =
			!isSpeech && rms <= rmsSilenceThreshold && peak <= peakSilenceThreshold;

		if (isSilentBucket) {
			if (regionStartIndex === null) {
				regionStartIndex = index;
			}
			continue;
		}

		commitRegion(index);
	}

	commitRegion(waveform.rmsEnvelope.length);

	return mergeRegions(regions, mergeGapMs).slice(0, maxRegions);
}
