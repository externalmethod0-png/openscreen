import { describe, expect, it } from "vitest";
import {
	applyAutoFadeAroundCuts,
	applyFadeInSelection,
	applyFadeOutSelection,
	applyMuteSelection,
} from "./audioAutomationActions";

describe("audioAutomationActions", () => {
	it("adds fade points around cut regions", () => {
		const result = applyAutoFadeAroundCuts(
			1,
			[],
			[
				{ id: "trim-1", startMs: 1000, endMs: 1600 },
				{ id: "trim-2", startMs: 4000, endMs: 4300 },
			],
			{ fadeDurationMs: 100, pointToleranceMs: 4 },
		);

		expect(result.addedPoints).toBe(8);
		expect(result.affectedCuts).toBe(2);
		expect(result.points.map((point) => ({ timeMs: point.timeMs, gain: point.gain }))).toEqual([
			{ timeMs: 900, gain: 1 },
			{ timeMs: 1000, gain: 0 },
			{ timeMs: 1600, gain: 0 },
			{ timeMs: 1700, gain: 1 },
			{ timeMs: 3900, gain: 1 },
			{ timeMs: 4000, gain: 0 },
			{ timeMs: 4300, gain: 0 },
			{ timeMs: 4400, gain: 1 },
		]);
	});

	it("skips points that already exist near cut boundaries", () => {
		const result = applyAutoFadeAroundCuts(
			1,
			[
				{ id: "p1", timeMs: 900, gain: 1 },
				{ id: "p2", timeMs: 1000, gain: 0 },
				{ id: "p3", timeMs: 1600, gain: 0 },
				{ id: "p4", timeMs: 1700, gain: 1 },
			],
			[{ id: "trim-1", startMs: 1000, endMs: 1600 }],
			{ fadeDurationMs: 100, pointToleranceMs: 6 },
		);

		expect(result.addedPoints).toBe(0);
		expect(result.affectedCuts).toBe(0);
		expect(result.points).toHaveLength(4);
	});

	it("handles cuts at the start of the clip", () => {
		const result = applyAutoFadeAroundCuts(
			1,
			[],
			[{ id: "trim-1", startMs: 0, endMs: 600 }],
			{ fadeDurationMs: 120, pointToleranceMs: 4 },
		);

		expect(result.points.map((point) => ({ timeMs: point.timeMs, gain: point.gain }))).toEqual([
			{ timeMs: 0, gain: 0 },
			{ timeMs: 600, gain: 0 },
			{ timeMs: 720, gain: 1 },
		]);
	});

	it("mutes the selected range and restores gain after it", () => {
		const result = applyMuteSelection(
			1,
			[],
			{ id: "trim-1", startMs: 1000, endMs: 1500 },
		);

		expect(result.changed).toBe(true);
		expect(result.points.map((point) => ({ timeMs: point.timeMs, gain: point.gain }))).toEqual([
			{ timeMs: 999, gain: 1 },
			{ timeMs: 1000, gain: 0 },
			{ timeMs: 1500, gain: 0 },
			{ timeMs: 1501, gain: 1 },
		]);
	});

	it("fades in across the selected range", () => {
		const result = applyFadeInSelection(
			1,
			[],
			{ id: "trim-1", startMs: 1000, endMs: 1600 },
		);

		expect(result.changed).toBe(true);
		expect(result.points.map((point) => ({ timeMs: point.timeMs, gain: point.gain }))).toEqual([
			{ timeMs: 999, gain: 1 },
			{ timeMs: 1000, gain: 0 },
			{ timeMs: 1600, gain: 1 },
		]);
	});

	it("fades out across the selected range and restores after it", () => {
		const result = applyFadeOutSelection(
			1,
			[],
			{ id: "trim-1", startMs: 1000, endMs: 1600 },
		);

		expect(result.changed).toBe(true);
		expect(result.points.map((point) => ({ timeMs: point.timeMs, gain: point.gain }))).toEqual([
			{ timeMs: 1000, gain: 1 },
			{ timeMs: 1600, gain: 0 },
			{ timeMs: 1601, gain: 1 },
		]);
	});

	it("replaces conflicting automation inside the selected range", () => {
		const result = applyMuteSelection(
			1,
			[
				{ id: "p1", timeMs: 999, gain: 1 },
				{ id: "p2", timeMs: 1100, gain: 1.7 },
				{ id: "p3", timeMs: 1300, gain: 0.4 },
				{ id: "p4", timeMs: 1501, gain: 0.9 },
			],
			{ id: "trim-1", startMs: 1000, endMs: 1500 },
		);

		expect(result.points.map((point) => ({ timeMs: point.timeMs, gain: point.gain }))).toEqual([
			{ timeMs: 999, gain: 1 },
			{ timeMs: 1000, gain: 0 },
			{ timeMs: 1500, gain: 0 },
			{ timeMs: 1501, gain: 0.9 },
		]);
	});
});
