import { describe, expect, it } from "vitest";
import {
	applyAlphaMaskToRgbaBuffer,
	blurAlphaMask,
	buildAlphaMaskFromCategoryMask,
	buildAlphaMaskFromConfidenceMask,
	confidenceToAlpha,
} from "./webcamCutoutMask";

describe("webcamCutoutMask", () => {
	it("maps confidence values into a soft alpha ramp", () => {
		expect(confidenceToAlpha(0.1)).toBe(0);
		expect(confidenceToAlpha(0.95)).toBe(255);
		expect(confidenceToAlpha(0.55)).toBeGreaterThan(100);
		expect(confidenceToAlpha(0.55)).toBeLessThan(200);
	});

	it("upsamples category masks into output alpha", () => {
		const alpha = buildAlphaMaskFromCategoryMask({
			maskValues: new Uint8Array([
				0, 1,
				1, 0,
			]),
			maskWidth: 2,
			maskHeight: 2,
			outputWidth: 4,
			outputHeight: 4,
		});

		expect(alpha[0]).toBe(0);
		expect(alpha[3]).toBe(255);
		expect(alpha[12]).toBe(255);
		expect(alpha[15]).toBe(0);
	});

	it("builds a soft alpha mask from confidence values", () => {
		const alpha = buildAlphaMaskFromConfidenceMask({
			maskValues: new Float32Array([0.1, 0.9]),
			maskWidth: 2,
			maskHeight: 1,
			outputWidth: 2,
			outputHeight: 1,
		});

		expect(alpha[0]).toBe(0);
		expect(alpha[1]).toBe(255);
	});

	it("applies alpha mask to rgba buffers", () => {
		const output = applyAlphaMaskToRgbaBuffer(
			new Uint8ClampedArray([
				10, 20, 30, 255,
				40, 50, 60, 255,
			]),
			new Uint8ClampedArray([255, 0]),
		);

		expect(Array.from(output)).toEqual([
			10, 20, 30, 255,
			40, 50, 60, 0,
		]);
	});

	it("softens a hard alpha edge when blur strength is applied", () => {
		const blurred = blurAlphaMask(
			new Uint8ClampedArray([
				0, 0, 255, 255,
			]),
			4,
			1,
			1,
		);

		expect(blurred[1]).toBeGreaterThan(0);
		expect(blurred[1]).toBeLessThan(255);
		expect(blurred[2]).toBeGreaterThan(0);
	});
});
