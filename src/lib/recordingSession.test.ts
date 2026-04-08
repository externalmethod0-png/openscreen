import { describe, expect, it } from "vitest";
import { normalizeRecordingSession } from "./recordingSession";

describe("recordingSession plugin metadata", () => {
	it("normalizes supported plugin ids and removes invalid entries", () => {
		const session = normalizeRecordingSession({
			screenVideoPath: "/tmp/screen.webm",
			createdAt: 123,
			plugins: ["keysee", "mouse", "mouse", "invalid", "webcam"],
			presetId: "vertical-tutorial",
			markers: [
				{ id: "m-2", timeMs: 5000, label: "Hook" },
				{ id: "m-1", timeMs: 1200 },
			],
		});

		expect(session).toEqual({
			screenVideoPath: "/tmp/screen.webm",
			createdAt: 123,
			plugins: ["mouse", "webcam", "keysee"],
			presetId: "vertical-tutorial",
			markers: [
				{ id: "m-1", timeMs: 1200 },
				{ id: "m-2", timeMs: 5000, label: "Hook" },
			],
		});
	});

	it("falls back to the default preset when the stored preset id is invalid", () => {
		const session = normalizeRecordingSession({
			screenVideoPath: "/tmp/screen.webm",
			createdAt: 123,
			presetId: "invalid",
		});

		expect(session?.presetId).toBe("vertical-tutorial");
	});
});
