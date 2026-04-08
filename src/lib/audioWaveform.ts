import { extractWhisperAudioPcm } from "./audioExtraction";

const DEFAULT_MAX_BUCKETS = 1800;

export interface AudioWaveformOverview {
	sourcePath: string;
	durationMs: number;
	bucketDurationMs: number;
	peakEnvelope: number[];
	rmsEnvelope: number[];
	speechActivity: boolean[];
}

function computeMedian(values: number[]): number {
	if (values.length === 0) {
		return 0;
	}

	const sorted = [...values].sort((left, right) => left - right);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function smoothSpeechActivity(activity: boolean[]): boolean[] {
	if (activity.length < 3) {
		return activity.slice();
	}

	const smoothed = activity.slice();

	for (let index = 1; index < smoothed.length - 1; index += 1) {
		if (!smoothed[index] && smoothed[index - 1] && smoothed[index + 1]) {
			smoothed[index] = true;
		}
	}

	for (let index = 1; index < smoothed.length - 1; index += 1) {
		if (smoothed[index] && !smoothed[index - 1] && !smoothed[index + 1]) {
			smoothed[index] = false;
		}
	}

	return smoothed;
}

export function buildAudioWaveformOverview(
	sourcePath: string,
	samples: Float32Array,
	durationMs: number,
	maxBuckets = DEFAULT_MAX_BUCKETS,
): AudioWaveformOverview {
	if (samples.length === 0 || durationMs <= 0) {
		return {
			sourcePath,
			durationMs: Math.max(0, durationMs),
			bucketDurationMs: Math.max(1, durationMs || 1),
			peakEnvelope: [],
			rmsEnvelope: [],
			speechActivity: [],
		};
	}

	const bucketCount = Math.max(1, Math.min(maxBuckets, samples.length));
	const bucketSize = Math.max(1, Math.ceil(samples.length / bucketCount));
	const peakEnvelope: number[] = [];
	const rmsEnvelope: number[] = [];

	for (let bucketIndex = 0; bucketIndex < bucketCount; bucketIndex += 1) {
		const start = bucketIndex * bucketSize;
		const end = Math.min(samples.length, start + bucketSize);
		let peak = 0;
		let sumSquares = 0;

		for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
			const amplitude = Math.abs(samples[sampleIndex]);
			if (amplitude > peak) {
				peak = amplitude;
			}
			sumSquares += amplitude * amplitude;
		}

		const sampleCount = Math.max(1, end - start);
		peakEnvelope.push(Math.min(1, peak));
		rmsEnvelope.push(Math.min(1, Math.sqrt(sumSquares / sampleCount)));
	}

	const medianRms = computeMedian(rmsEnvelope);
	const averageRms =
		rmsEnvelope.reduce((sum, value) => sum + value, 0) / Math.max(1, rmsEnvelope.length);
	const speechThreshold = Math.max(0.012, medianRms * 1.9, averageRms * 0.8);
	const speechActivity = smoothSpeechActivity(
		rmsEnvelope.map((rms, index) => rms >= speechThreshold || peakEnvelope[index] >= speechThreshold * 2),
	);

	return {
		sourcePath,
		durationMs,
		bucketDurationMs: Math.max(1, Math.ceil(durationMs / bucketCount)),
		peakEnvelope,
		rmsEnvelope,
		speechActivity,
	};
}

const waveformCache = new Map<string, Promise<AudioWaveformOverview>>();

async function loadAudioWaveformOverviewUncached(sourcePath: string): Promise<AudioWaveformOverview> {
	const { samples, durationMs } = await extractWhisperAudioPcm(sourcePath);
	return buildAudioWaveformOverview(sourcePath, samples, durationMs);
}

export function loadAudioWaveformOverview(sourcePath: string): Promise<AudioWaveformOverview> {
	const normalizedPath = sourcePath.trim();
	if (!normalizedPath) {
		return Promise.resolve({
			sourcePath: normalizedPath,
			durationMs: 0,
			bucketDurationMs: 1,
			peakEnvelope: [],
			rmsEnvelope: [],
			speechActivity: [],
		});
	}

	const cached = waveformCache.get(normalizedPath);
	if (cached) {
		return cached;
	}

	const pending = loadAudioWaveformOverviewUncached(normalizedPath).catch((error) => {
		waveformCache.delete(normalizedPath);
		throw error;
	});
	waveformCache.set(normalizedPath, pending);
	return pending;
}

export function clearAudioWaveformCache(sourcePath?: string): void {
	if (typeof sourcePath === "string" && sourcePath.trim()) {
		waveformCache.delete(sourcePath.trim());
		return;
	}

	waveformCache.clear();
}
