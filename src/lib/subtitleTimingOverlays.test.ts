import { describe, expect, it } from "vitest";
import type { AnnotationRegion } from "@/components/video-editor/types";
import {
	buildSubtitleTimingOverlayDraft,
	getSubtitleTimingOverlayTemplateDefinition,
} from "./subtitleTimingOverlays";

function createGeneratedSubtitle(
	id: string,
	text: string,
	startMs: number,
	endMs: number,
): AnnotationRegion {
	return {
		id,
		startMs,
		endMs,
		type: "text",
		content: text,
		textContent: text,
		position: { x: 10, y: 78 },
		size: { width: 80, height: 14 },
		style: {
			color: "#ffffff",
			backgroundColor: "rgba(0, 0, 0, 0.72)",
			fontSize: 28,
			fontFamily: "system-ui, -apple-system, sans-serif",
			fontWeight: "bold",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "center",
		},
		zIndex: 10_000,
	};
}

describe("subtitle timing overlay helpers", () => {
	it("builds a hook overlay from the first meaningful subtitle timing span", () => {
		const overlay = buildSubtitleTimingOverlayDraft(
			[
				createGeneratedSubtitle("subtitle-1", "So", 0, 220),
				createGeneratedSubtitle("subtitle-2", "watch this filter move", 220, 980),
				createGeneratedSubtitle("subtitle-3", "when the envelope hits", 1020, 1820),
			],
			"hook-punch",
		);

		expect(overlay).not.toBeNull();
		expect(overlay?.startMs).toBe(220);
		expect(overlay?.endMs).toBe(1820);
		expect(overlay?.textContent).toContain("WATCH THIS FILTER MOVE");
		expect(overlay?.textContent).toContain("WHEN THE ENVELOPE HITS");
		expect(overlay?.textContent).toContain("\n");
		expect(overlay?.style.fontFamily).toBe("Impact, Arial Black, sans-serif");
	});

	it("builds a ribbon title overlay with the template styling", () => {
		const overlay = buildSubtitleTimingOverlayDraft(
			[
				createGeneratedSubtitle("subtitle-1", "Build a clean trance lead", 0, 760),
				createGeneratedSubtitle("subtitle-2", "with just two macros", 800, 1540),
			],
			"title-ribbon",
		);
		const template = getSubtitleTimingOverlayTemplateDefinition("title-ribbon");

		expect(overlay).not.toBeNull();
		expect(overlay?.startMs).toBe(0);
		expect(overlay?.endMs).toBe(1540);
		expect(overlay?.style.backgroundColor).toBe(template.style.backgroundColor);
		expect(overlay?.position).toEqual(template.position);
		expect(overlay?.size).toEqual(template.size);
		expect(overlay?.textContent).toContain("Build a clean trance");
	});

	it("returns null when there are no generated subtitles to anchor against", () => {
		const overlay = buildSubtitleTimingOverlayDraft(
			[
				{
					...createGeneratedSubtitle("annotation-1", "Manual note", 0, 1200),
					id: "annotation-1",
				},
			],
			"hook-punch",
		);

		expect(overlay).toBeNull();
	});
});
