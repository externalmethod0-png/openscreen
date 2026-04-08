import { describe, expect, it } from "vitest";
import {
	applyTemporalWebcamDenoise,
	clampWebcamNoiseReduction,
	isWebcamNoiseReductionEnabled,
	resolveWebcamNoiseReductionStrength,
} from "./webcamDenoise";

describe("webcamDenoise", () => {
	it("clamps noise reduction into the supported range", () => {
		expect(clampWebcamNoiseReduction(-5)).toBe(0);
		expect(clampWebcamNoiseReduction(42)).toBe(42);
		expect(clampWebcamNoiseReduction(160)).toBe(100);
	});

	it("treats near-zero noise reduction as disabled", () => {
		expect(resolveWebcamNoiseReductionStrength(50)).toBe(0.5);
		expect(isWebcamNoiseReductionEnabled(0)).toBe(false);
		expect(isWebcamNoiseReductionEnabled(2)).toBe(true);
	});

	it("reduces stable pixel noise against history", () => {
		const previous = new Uint8ClampedArray([100, 100, 100, 255]);
		const history = new Float32Array([100, 100, 100, 255]);
		const current = new Uint8ClampedArray([120, 118, 122, 255]);

		const result = applyTemporalWebcamDenoise({
			currentFrame: current,
			previousFrame: previous,
			historyFrame: history,
			strength: 1,
		});

		expect(result.outputFrame[0]).toBeLessThan(current[0] ?? 0);
		expect(result.outputFrame[0]).toBeGreaterThanOrEqual(previous[0] ?? 0);
		expect(result.outputFrame[3]).toBe(255);
	});

	it("preserves motion-heavy pixels to avoid ghosting", () => {
		const previous = new Uint8ClampedArray([20, 20, 20, 255]);
		const history = new Float32Array([20, 20, 20, 255]);
		const current = new Uint8ClampedArray([220, 220, 220, 255]);

		const result = applyTemporalWebcamDenoise({
			currentFrame: current,
			previousFrame: previous,
			historyFrame: history,
			strength: 1,
		});

		expect(result.outputFrame[0]).toBeGreaterThanOrEqual(200);
		expect(result.outputFrame[1]).toBeGreaterThanOrEqual(200);
		expect(result.outputFrame[2]).toBeGreaterThanOrEqual(200);
	});
});
