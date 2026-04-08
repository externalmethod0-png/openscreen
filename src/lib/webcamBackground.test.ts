import { describe, expect, it } from "vitest";
import {
	isWebcamBackgroundBlurEnabled,
	isWebcamBackgroundImageEnabled,
	isWebcamBackgroundVideoEnabled,
	isWebcamCutoutEnabled,
	resolveMediaFileUrl,
	resolveWebcamBackdropBlurStrength,
	resolveWebcamSegmentationScale,
	resolveWebcamSourceCrop,
	resolveWebcamZoom,
} from "./webcamBackground";

describe("webcamBackground", () => {
	it("keeps zoom disabled outside picture-in-picture mode", () => {
		expect(resolveWebcamZoom("vertical-stack", 4)).toBe(1);
		expect(resolveWebcamZoom("picture-in-picture", 4)).toBe(4);
	});

	it("matches object-cover cropping for square picture-in-picture targets", () => {
		const crop = resolveWebcamSourceCrop({
			sourceWidth: 1920,
			sourceHeight: 1080,
			targetWidth: 200,
			targetHeight: 200,
			layoutPreset: "picture-in-picture",
			webcamScale: 1,
		});

		expect(Math.round(crop.width)).toBe(1080);
		expect(Math.round(crop.height)).toBe(1080);
		expect(Math.round(crop.x)).toBe(420);
		expect(Math.round(crop.y)).toBe(0);
	});

	it("applies zoom relative to the cover crop instead of the full source frame", () => {
		const baseCrop = resolveWebcamSourceCrop({
			sourceWidth: 1920,
			sourceHeight: 1080,
			targetWidth: 200,
			targetHeight: 200,
			layoutPreset: "picture-in-picture",
			webcamScale: 1,
		});
		const zoomedCrop = resolveWebcamSourceCrop({
			sourceWidth: 1920,
			sourceHeight: 1080,
			targetWidth: 200,
			targetHeight: 200,
			layoutPreset: "picture-in-picture",
			webcamScale: 2,
		});

		expect(zoomedCrop).toEqual(baseCrop);
	});

	it("allows moving the webcam crop toward the left edge", () => {
		const crop = resolveWebcamSourceCrop({
			sourceWidth: 1920,
			sourceHeight: 1080,
			targetWidth: 200,
			targetHeight: 200,
			contentPosition: { cx: 0, cy: 0.5 },
		});

		expect(Math.round(crop.x)).toBe(0);
		expect(Math.round(crop.y)).toBe(0);
	});

	it("detects image-backed cutout mode", () => {
		expect(isWebcamBackgroundImageEnabled("cutout-image")).toBe(true);
		expect(isWebcamBackgroundImageEnabled("cutout")).toBe(false);
	});

	it("detects blur-backed cutout mode", () => {
		expect(isWebcamCutoutEnabled("cutout-blur")).toBe(true);
		expect(isWebcamBackgroundBlurEnabled("cutout-blur")).toBe(true);
		expect(isWebcamBackgroundBlurEnabled("cutout-image")).toBe(false);
	});

	it("detects video-backed cutout mode", () => {
		expect(isWebcamBackgroundVideoEnabled("cutout-video")).toBe(true);
		expect(isWebcamBackgroundVideoEnabled("cutout-image")).toBe(false);
	});

	it("maps segmentation quality presets to processing scale", () => {
		expect(resolveWebcamSegmentationScale("fast")).toBe(0.75);
		expect(resolveWebcamSegmentationScale("balanced")).toBe(1);
		expect(resolveWebcamSegmentationScale("high")).toBe(1.25);
	});

	it("resolves local windows file paths into file urls", () => {
		expect(resolveMediaFileUrl("C:\\Users\\exist\\Pictures\\bg test.png")).toBe(
			"file:///C:/Users/exist/Pictures/bg%20test.png",
		);
	});

	it("derives a stable blur backdrop strength from matte blur settings", () => {
		expect(resolveWebcamBackdropBlurStrength(0)).toBe(12);
		expect(resolveWebcamBackdropBlurStrength(2)).toBe(12);
		expect(resolveWebcamBackdropBlurStrength(4)).toBe(16);
	});
});
