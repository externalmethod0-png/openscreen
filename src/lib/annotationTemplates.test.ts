import { describe, expect, it } from "vitest";
import {
	buildAnnotationTemplateDraft,
	getAnnotationTemplateDefinition,
} from "./annotationTemplates";

describe("annotation template helpers", () => {
	it("builds a template draft with the template defaults", () => {
		const draft = buildAnnotationTemplateDraft("quick-tip", 1200, 6000);
		const template = getAnnotationTemplateDefinition("quick-tip");

		expect(draft.startMs).toBe(1200);
		expect(draft.endMs).toBe(4400);
		expect(draft.content).toBe(template.content);
		expect(draft.textContent).toBe(template.content);
		expect(draft.position).toEqual(template.position);
		expect(draft.size).toEqual(template.size);
		expect(draft.style.backgroundColor).toBe(template.style.backgroundColor);
		expect(draft.animation.enterPreset).toBe("typewriter");
	});

	it("clamps the template duration to the available media duration", () => {
		const draft = buildAnnotationTemplateDraft("lesson-title", 2600, 3200);

		expect(draft.startMs).toBe(2600);
		expect(draft.endMs).toBe(3400);
	});

	it("falls back to the first template when the id is unknown", () => {
		const template = getAnnotationTemplateDefinition("missing-template" as never);

		expect(template.id).toBe("lesson-title");
	});
});
