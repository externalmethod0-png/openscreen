import { describe, expect, it } from "vitest";
import { detectSilenceRegions } from "./silenceDetection";

describe("silenceDetection", () => {
	it("detects padded silence regions from waveform activity", () => {
		const regions = detectSilenceRegions(
			{
				sourcePath: "mic.wav",
				durationMs: 8000,
				bucketDurationMs: 1000,
				peakEnvelope: [0.01, 0.16, 0.18, 0.01, 0.015, 0.19, 0.17, 0.01],
				rmsEnvelope: [0.004, 0.07, 0.08, 0.004, 0.005, 0.09, 0.08, 0.003],
				speechActivity: [false, true, true, false, false, true, true, false],
			},
			{
				minSilenceMs: 500,
				edgePaddingMs: 120,
				mergeGapMs: 80,
			},
		);

		expect(regions).toEqual([
			expect.objectContaining({ startMs: 120, endMs: 880, durationMs: 760 }),
			expect.objectContaining({ startMs: 3120, endMs: 4880, durationMs: 1760 }),
			expect.objectContaining({ startMs: 7120, endMs: 7880, durationMs: 760 }),
		]);
	});

	it("merges nearby silent pockets and filters short pauses", () => {
		const regions = detectSilenceRegions(
			{
				sourcePath: "mic.wav",
				durationMs: 1600,
				bucketDurationMs: 100,
				peakEnvelope: [0.01, 0.01, 0.05, 0.01, 0.01, 0.01, 0.2, 0.2, 0.01, 0.01, 0.01, 0.2, 0.2, 0.01, 0.01, 0.01],
				rmsEnvelope: [0.002, 0.002, 0.03, 0.002, 0.002, 0.002, 0.09, 0.08, 0.002, 0.002, 0.002, 0.08, 0.07, 0.002, 0.002, 0.002],
				speechActivity: [false, false, true, false, false, false, true, true, false, false, false, true, true, false, false, false],
			},
			{
				minSilenceMs: 180,
				edgePaddingMs: 20,
				mergeGapMs: 120,
			},
		);

		expect(regions).toEqual([
			expect.objectContaining({ startMs: 320, endMs: 580, durationMs: 260 }),
			expect.objectContaining({ startMs: 820, endMs: 1080, durationMs: 260 }),
			expect.objectContaining({ startMs: 1320, endMs: 1580, durationMs: 260 }),
		]);
	});
});
