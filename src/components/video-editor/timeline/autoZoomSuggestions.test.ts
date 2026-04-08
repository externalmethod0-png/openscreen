import { describe, expect, it } from "vitest";
import { generateAutoZoomSuggestions } from "./autoZoomSuggestions";

const TELEMETRY = [
	{ timeMs: 0, cx: 0.2, cy: 0.25 },
	{ timeMs: 300, cx: 0.2, cy: 0.25 },
	{ timeMs: 900, cx: 0.2, cy: 0.25 },
	{ timeMs: 3600, cx: 0.55, cy: 0.45 },
	{ timeMs: 3900, cx: 0.55, cy: 0.45 },
	{ timeMs: 4300, cx: 0.55, cy: 0.45 },
];

describe("autoZoomSuggestions", () => {
	it("creates auto-follow zoom regions from cursor dwell moments", () => {
		const result = generateAutoZoomSuggestions({
			totalMs: 5000,
			cursorTelemetry: TELEMETRY,
			defaultDurationMs: 600,
			focusMode: "auto",
		});

		expect(result.reason).toBeNull();
		expect(result.suggestions).toHaveLength(2);
		expect(result.suggestions[0]).toMatchObject({
			focusMode: "auto",
			startMs: 150,
			endMs: 750,
		});
		expect(result.suggestions[1]).toMatchObject({
			focusMode: "auto",
			startMs: 3650,
			endMs: 4250,
		});
	});

	it("reports missing slots when existing zooms already occupy the dwell range", () => {
		const result = generateAutoZoomSuggestions({
			totalMs: 5000,
			cursorTelemetry: TELEMETRY,
			defaultDurationMs: 600,
			existingZoomRegions: [
				{ startMs: 100, endMs: 800 },
				{ startMs: 3500, endMs: 4300 },
			],
		});

		expect(result).toEqual({
			suggestions: [],
			reason: "no-slots",
		});
	});
});
