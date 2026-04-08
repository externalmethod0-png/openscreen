import {
	DEFAULT_ANNOTATION_STYLE,
	type AnnotationAnimation,
	type AnnotationRegion,
} from "@/components/video-editor/types";

export const ANNOTATION_TEMPLATE_IDS = [
	"lesson-title",
	"quick-tip",
	"breakdown-card",
	"section-stamp",
] as const;

const TEMPLATE_MIN_DURATION_MS = 800;

const TYPEWRITER_TEMPLATE_ANIMATION: AnnotationAnimation = {
	enterPreset: "typewriter",
	exitPreset: "keyboard-delete",
	enterDurationMs: 520,
	exitDurationMs: 320,
};

export type AnnotationTemplateId = (typeof ANNOTATION_TEMPLATE_IDS)[number];

export interface AnnotationTemplateDraft {
	startMs: number;
	endMs: number;
	type: "text";
	content: string;
	textContent: string;
	position: AnnotationRegion["position"];
	size: AnnotationRegion["size"];
	style: AnnotationRegion["style"];
	animation: AnnotationAnimation;
}

export interface AnnotationTemplateDefinition {
	id: AnnotationTemplateId;
	labelKey: string;
	durationMs: number;
	content: string;
	position: AnnotationRegion["position"];
	size: AnnotationRegion["size"];
	style: AnnotationRegion["style"];
	animation: AnnotationAnimation;
}

export const ANNOTATION_TEMPLATES: readonly AnnotationTemplateDefinition[] = [
	{
		id: "lesson-title",
		labelKey: "templates.items.lessonTitle",
		durationMs: 3400,
		content: "Build This Patch",
		position: { x: 8, y: 10 },
		size: { width: 62, height: 16 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#f8f6ed",
			backgroundColor: "rgba(11, 14, 20, 0.86)",
			fontSize: 28,
			fontFamily: "Georgia, serif",
			fontWeight: "bold",
			textAlign: "left",
		},
		animation: { ...TYPEWRITER_TEMPLATE_ANIMATION },
	},
	{
		id: "quick-tip",
		labelKey: "templates.items.quickTip",
		durationMs: 3200,
		content: "Quick tip:\nKeep release under 120ms",
		position: { x: 8, y: 18 },
		size: { width: 52, height: 16 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#0b0d12",
			backgroundColor: "rgba(255, 226, 116, 0.96)",
			fontSize: 22,
			fontFamily: "Trebuchet MS, sans-serif",
			fontWeight: "bold",
			textAlign: "left",
		},
		animation: {
			...TYPEWRITER_TEMPLATE_ANIMATION,
			enterDurationMs: 420,
			exitDurationMs: 260,
		},
	},
	{
		id: "breakdown-card",
		labelKey: "templates.items.breakdownCard",
		durationMs: 3800,
		content: "Patch Breakdown\nMacro 1: Width\nMacro 2: Drive",
		position: { x: 8, y: 66 },
		size: { width: 46, height: 18 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#ffffff",
			backgroundColor: "rgba(12, 18, 16, 0.88)",
			fontSize: 21,
			fontFamily: "system-ui, -apple-system, sans-serif",
			fontWeight: "bold",
			textAlign: "left",
		},
		animation: { ...TYPEWRITER_TEMPLATE_ANIMATION },
	},
	{
		id: "section-stamp",
		labelKey: "templates.items.sectionStamp",
		durationMs: 2400,
		content: "FILTER MOVE",
		position: { x: 66, y: 10 },
		size: { width: 26, height: 9 },
		style: {
			...DEFAULT_ANNOTATION_STYLE,
			color: "#ffffff",
			backgroundColor: "rgba(52, 178, 123, 0.92)",
			fontSize: 18,
			fontFamily: "Verdana, sans-serif",
			fontWeight: "bold",
			textAlign: "center",
		},
		animation: {
			...TYPEWRITER_TEMPLATE_ANIMATION,
			enterDurationMs: 300,
			exitDurationMs: 220,
		},
	},
] as const;

export function getAnnotationTemplateDefinition(
	templateId: AnnotationTemplateId,
): AnnotationTemplateDefinition {
	return (
		ANNOTATION_TEMPLATES.find((template) => template.id === templateId) ?? ANNOTATION_TEMPLATES[0]
	);
}

export function buildAnnotationTemplateDraft(
	templateId: AnnotationTemplateId,
	startMs: number,
	totalDurationMs: number,
): AnnotationTemplateDraft {
	const template = getAnnotationTemplateDefinition(templateId);
	const safeStartMs = Math.max(0, Math.round(startMs));
	const safeTotalDurationMs = Math.max(0, Math.round(totalDurationMs));
	const boundedEndMs =
		safeTotalDurationMs > 0
			? Math.min(safeTotalDurationMs, safeStartMs + template.durationMs)
			: safeStartMs + template.durationMs;

	return {
		startMs: safeStartMs,
		endMs: Math.max(safeStartMs + TEMPLATE_MIN_DURATION_MS, boundedEndMs),
		type: "text",
		content: template.content,
		textContent: template.content,
		position: { ...template.position },
		size: { ...template.size },
		style: { ...template.style },
		animation: { ...template.animation },
	};
}
