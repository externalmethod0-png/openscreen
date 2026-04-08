import { describe, expect, it } from "vitest";
import type { AnnotationRegion } from "@/components/video-editor/types";
import { resolveAnnotationMotionState } from "./annotationMotion";

const baseAnnotation: AnnotationRegion = {
	id: "annotation-1",
	startMs: 1000,
	endMs: 5000,
	type: "text",
	content: "Boosty extras",
	textContent: "Boosty extras",
	position: { x: 50, y: 20 },
	size: { width: 60, height: 16 },
	style: {
		color: "#ffffff",
		backgroundColor: "transparent",
		fontSize: 24,
		fontFamily: "system-ui",
		fontWeight: "bold",
		fontStyle: "normal",
		textDecoration: "none",
		textAlign: "left",
	},
	zIndex: 1,
	animation: {
		enterPreset: "typewriter",
		exitPreset: "keyboard-delete",
		enterDurationMs: 800,
		exitDurationMs: 500,
	},
};

describe("annotation motion", () => {
	it("reveals text progressively during the typewriter intro", () => {
		const motion = resolveAnnotationMotionState(baseAnnotation, 1200);

		expect(motion.displayText.length).toBeGreaterThan(0);
		expect(motion.displayText.length).toBeLessThan(baseAnnotation.content.length);
		expect(motion.showTypingCaret).toBe(true);
	});

	it("deletes text progressively during the exit animation", () => {
		const motion = resolveAnnotationMotionState(baseAnnotation, 4700);

		expect(motion.displayText.length).toBeLessThan(baseAnnotation.content.length);
		expect(motion.showTypingCaret).toBe(true);
	});

	it("shows the full text when forced visible outside the active range", () => {
		const motion = resolveAnnotationMotionState(baseAnnotation, 0, { forceVisible: true });

		expect(motion.displayText).toBe(baseAnnotation.content);
		expect(motion.opacity).toBe(1);
	});
});
