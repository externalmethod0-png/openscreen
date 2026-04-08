import { describe, expect, it } from "vitest";
import {
	calculateRmsLevel,
	normalizeAudioDuckingSettings,
	normalizeAudioTrackMixSettings,
	resolveAutomationGain,
	resolveDuckTargetGain,
	smoothTowardsTarget,
} from "./audioMixing";

describe("audio mixing helpers", () => {
	it("sorts and clamps automation points", () => {
		const normalized = normalizeAudioTrackMixSettings({
			enabled: true,
			baseGain: 2.8,
			automationPoints: [
				{ id: "b", timeMs: 1500, gain: -2 },
				{ id: "a", timeMs: 250, gain: 1.3 },
			],
		});

		expect(normalized.baseGain).toBe(2);
		expect(normalized.automationPoints).toEqual([
			{ id: "a", timeMs: 250, gain: 1.3 },
			{ id: "b", timeMs: 1500, gain: 0 },
		]);
		expect(normalized.pluginChain.plugins).toEqual([]);
	});

	it("normalizes persisted vst3 plugin chains", () => {
		const normalized = normalizeAudioTrackMixSettings({
			enabled: true,
			baseGain: 1,
			automationPoints: [],
			pluginChain: {
				enabled: false,
				plugins: [
					{
						id: "plugin-1",
						format: "vst3",
						name: "OTT",
						filePath: "C:\\Program Files\\Common Files\\VST3\\OTT.vst3",
						vendor: "Xfer",
						enabled: true,
						bypassed: false,
					},
					{
						filePath: "C:\\Program Files\\Common Files\\VST3\\Limiter.vst3",
						enabled: false,
						bypassed: true,
					},
				],
			},
		});

		expect(normalized.pluginChain.enabled).toBe(false);
		expect(normalized.pluginChain.plugins).toHaveLength(2);
		expect(normalized.pluginChain.plugins[0]).toMatchObject({
			id: "plugin-1",
			name: "OTT",
			filePath: "C:\\Program Files\\Common Files\\VST3\\OTT.vst3",
			vendor: "Xfer",
			enabled: true,
			bypassed: false,
		});
		expect(normalized.pluginChain.plugins[1]).toMatchObject({
			format: "vst3",
			name: "Limiter",
			filePath: "C:\\Program Files\\Common Files\\VST3\\Limiter.vst3",
			enabled: false,
			bypassed: true,
		});
	});

	it("interpolates automation gain across points", () => {
		const points = [
			{ id: "a", timeMs: 0, gain: 1 },
			{ id: "b", timeMs: 1000, gain: 0.4 },
			{ id: "c", timeMs: 2000, gain: 1.2 },
		];

		expect(resolveAutomationGain(1, points, 0)).toBeCloseTo(1, 3);
		expect(resolveAutomationGain(1, points, 500)).toBeCloseTo(0.7, 3);
		expect(resolveAutomationGain(1, points, 1500)).toBeCloseTo(0.8, 3);
		expect(resolveAutomationGain(1, points, 3000)).toBeCloseTo(1.2, 3);
	});

	it("calculates ducking targets and smoothing", () => {
		const settings = normalizeAudioDuckingSettings({
			enabled: true,
			amount: 0.5,
			threshold: 0.05,
			attackMs: 100,
			releaseMs: 300,
		});

		expect(resolveDuckTargetGain(0.01, settings)).toBe(1);
		expect(resolveDuckTargetGain(0.2, settings)).toBe(0.5);
		expect(smoothTowardsTarget(1, 0.5, 100, settings.attackMs)).toBeLessThan(1);
		expect(smoothTowardsTarget(0.5, 1, 300, settings.releaseMs)).toBeGreaterThan(0.5);
	});

	it("calculates RMS level from audio data", () => {
		const rms = calculateRmsLevel(new Float32Array([1, -1, 1, -1]));
		expect(rms).toBeCloseTo(1, 3);
	});
});
