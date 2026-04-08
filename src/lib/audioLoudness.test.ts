import { describe, expect, it } from "vitest";
import type { AudioWaveformOverview } from "./audioWaveform";
import { suggestAudioTrackLoudnessLeveling } from "./audioLoudness";

function buildOverview(
	patch: Partial<AudioWaveformOverview>,
): AudioWaveformOverview {
	return {
		sourcePath: "test.wav",
		durationMs: 4000,
		bucketDurationMs: 250,
		peakEnvelope: [0.1, 0.2, 0.3, 0.2],
		rmsEnvelope: [0.02, 0.05, 0.08, 0.04],
		speechActivity: [false, true, true, false],
		...patch,
	};
}

describe("audio loudness leveling", () => {
	it("uses speech-weighted buckets for microphone leveling", () => {
		const suggestion = suggestAudioTrackLoudnessLeveling(
			"mic",
			1,
			buildOverview({
				rmsEnvelope: [0.003, 0.06, 0.09, 0.004],
				peakEnvelope: [0.02, 0.12, 0.18, 0.03],
				speechActivity: [false, true, true, false],
			}),
		);

		expect(suggestion).not.toBeNull();
		expect(suggestion?.analysisMode).toBe("speech");
		expect(suggestion?.bucketCount).toBe(2);
		expect(suggestion?.suggestedBaseGain).toBeCloseTo(1.57, 2);
	});

	it("ignores silent buckets for system audio leveling", () => {
		const suggestion = suggestAudioTrackLoudnessLeveling(
			"system",
			1,
			buildOverview({
				rmsEnvelope: [0.001, 0.001, 0.05, 0.05],
				peakEnvelope: [0.01, 0.01, 0.16, 0.16],
				speechActivity: [false, false, false, false],
			}),
		);

		expect(suggestion).not.toBeNull();
		expect(suggestion?.analysisMode).toBe("active");
		expect(suggestion?.bucketCount).toBe(2);
		expect(suggestion?.suggestedBaseGain).toBeCloseTo(1.6, 2);
	});

	it("caps suggested gain by peak headroom", () => {
		const suggestion = suggestAudioTrackLoudnessLeveling(
			"mic",
			1,
			buildOverview({
				rmsEnvelope: [0.1, 0.1, 0.1, 0.1],
				peakEnvelope: [0.95, 0.95, 0.95, 0.95],
				speechActivity: [true, true, true, true],
			}),
		);

		expect(suggestion).not.toBeNull();
		expect(suggestion?.clampedByPeak).toBe(true);
		expect(suggestion?.suggestedBaseGain).toBeCloseTo(0.98 / 0.95, 3);
	});

	it("returns null when waveform data is unavailable", () => {
		expect(suggestAudioTrackLoudnessLeveling("mic", 1, null)).toBeNull();
		expect(
			suggestAudioTrackLoudnessLeveling(
				"system",
				1,
				buildOverview({
					peakEnvelope: [],
					rmsEnvelope: [],
					speechActivity: [],
				}),
			),
		).toBeNull();
	});
});
