import { describe, expect, it } from "vitest";
import { buildAudioWaveformOverview } from "./audioWaveform";

describe("audioWaveform", () => {
	it("builds peak and rms envelopes across buckets", () => {
		const samples = new Float32Array([
			0,
			0.25,
			0.5,
			0.75,
			1,
			0.75,
			0.5,
			0.25,
			0,
			0.1,
			0.2,
			0.3,
		]);

		const waveform = buildAudioWaveformOverview("mic.webm", samples, 1200, 3);

		expect(waveform.bucketDurationMs).toBe(400);
		expect(waveform.peakEnvelope[0]).toBeCloseTo(0.75, 4);
		expect(waveform.peakEnvelope[1]).toBeCloseTo(1, 4);
		expect(waveform.peakEnvelope[2]).toBeCloseTo(0.3, 4);
		expect(waveform.rmsEnvelope[0]).toBeGreaterThan(0.3);
		expect(waveform.rmsEnvelope[1]).toBeGreaterThan(waveform.rmsEnvelope[2]);
	});

	it("derives stable speech activity from rms peaks", () => {
		const samples = new Float32Array([
			0,
			0,
			0,
			0,
			0.8,
			0.9,
			0.85,
			0.8,
			0,
			0,
			0,
			0,
			0.7,
			0.75,
			0.7,
			0.65,
		]);

		const waveform = buildAudioWaveformOverview("mic.webm", samples, 1600, 4);

		expect(waveform.speechActivity).toEqual([false, true, true, true]);
	});
});
