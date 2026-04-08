import type {
	AnnotationAnimation,
	AnnotationRegion,
	CtaBlockConfig,
	CtaService,
} from "@/components/video-editor/types";

export const CTA_TEMPLATE_IDS = [
	"boosty",
	"telegram",
	"youtube",
	"tiktok",
	"instagram",
] as const;

export type CtaTemplateId = (typeof CTA_TEMPLATE_IDS)[number];

export interface CtaTemplateDefinition {
	id: CtaTemplateId;
	labelKey: string;
	durationMs: number;
	content: string;
	position: AnnotationRegion["position"];
	size: AnnotationRegion["size"];
	style: AnnotationRegion["style"];
	animation: AnnotationAnimation;
	ctaBlock: CtaBlockConfig;
}

export interface CtaServiceAppearance {
	service: CtaService;
	displayName: string;
	panelColor: string;
	panelBorderColor: string;
	panelGlowColor: string;
	badgeColor: string;
	badgeTextColor: string;
	logoPlateColor: string;
	textColor: string;
	logoDataUrl: string;
}

const CTA_FONT = "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
const CTA_ANIMATION: AnnotationAnimation = {
	enterPreset: "typewriter",
	exitPreset: "keyboard-delete",
	enterDurationMs: 720,
	exitDurationMs: 520,
};

function svgDataUrl(svg: string) {
	return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const CTA_SERVICE_APPEARANCE: Record<CtaService, CtaServiceAppearance> = {
	boosty: {
		service: "boosty",
		displayName: "Boosty",
		panelColor: "rgba(14, 12, 10, 0.92)",
		panelBorderColor: "rgba(241, 95, 44, 0.9)",
		panelGlowColor: "rgba(241, 95, 44, 0.28)",
		badgeColor: "#F15F2C",
		badgeTextColor: "#ffffff",
		logoPlateColor: "#F15F2C",
		textColor: "#ffffff",
		logoDataUrl: svgDataUrl(`
			<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
				<rect width="96" height="96" rx="28" fill="#F15F2C"/>
				<path fill="#fff" d="M30 18h18l18 21-18 18H30l18-18-18-21Zm0 39h18l18 21H48L30 57Z"/>
			</svg>
		`),
	},
	telegram: {
		service: "telegram",
		displayName: "Telegram",
		panelColor: "rgba(8, 18, 27, 0.92)",
		panelBorderColor: "rgba(36, 161, 222, 0.9)",
		panelGlowColor: "rgba(36, 161, 222, 0.24)",
		badgeColor: "#24A1DE",
		badgeTextColor: "#ffffff",
		logoPlateColor: "#24A1DE",
		textColor: "#ffffff",
		logoDataUrl: svgDataUrl(`
			<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
				<circle cx="48" cy="48" r="44" fill="#24A1DE"/>
				<path fill="#fff" d="M70 28 23 46c-3 1-3 5 0 6l12 4 6 18c1 3 5 3 6 1l9-11 14 10c3 2 6 0 7-3l8-38c1-3-2-6-5-5ZM39 55l22-20-17 25-1 10-4-15Z"/>
			</svg>
		`),
	},
	youtube: {
		service: "youtube",
		displayName: "YouTube",
		panelColor: "rgba(22, 10, 12, 0.92)",
		panelBorderColor: "rgba(255, 0, 51, 0.92)",
		panelGlowColor: "rgba(255, 0, 51, 0.24)",
		badgeColor: "#FF0033",
		badgeTextColor: "#ffffff",
		logoPlateColor: "#FF0033",
		textColor: "#ffffff",
		logoDataUrl: svgDataUrl(`
			<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
				<rect x="10" y="20" width="76" height="56" rx="18" fill="#FF0033"/>
				<path fill="#fff" d="M41 34 64 48 41 62V34Z"/>
			</svg>
		`),
	},
	tiktok: {
		service: "tiktok",
		displayName: "TikTok",
		panelColor: "rgba(11, 11, 16, 0.94)",
		panelBorderColor: "rgba(255, 52, 110, 0.9)",
		panelGlowColor: "rgba(37, 244, 238, 0.16)",
		badgeColor: "#FF346E",
		badgeTextColor: "#ffffff",
		logoPlateColor: "#111111",
		textColor: "#ffffff",
		logoDataUrl: svgDataUrl(`
			<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
				<rect width="96" height="96" rx="28" fill="#111111"/>
				<path fill="#25F4EE" d="M55 20c4 8 10 13 20 15v12c-8-1-14-4-20-9v20a20 20 0 1 1-20-20c2 0 4 0 6 1v13a9 9 0 1 0 8 9V20h6Z"/>
				<path fill="#FE2C55" d="M49 24c4 8 10 13 20 15v8c-6-1-11-3-16-7v21a20 20 0 1 1-20-20h2v8a11 11 0 1 0 10 11V24h4Z"/>
				<path fill="#fff" d="M52 22c4 8 10 13 20 15v10c-7-1-13-4-20-9v22a17 17 0 1 1-17-17v10a7 7 0 1 0 7 7V22h10Z"/>
			</svg>
		`),
	},
	instagram: {
		service: "instagram",
		displayName: "Instagram",
		panelColor: "rgba(21, 8, 20, 0.93)",
		panelBorderColor: "rgba(225, 48, 108, 0.88)",
		panelGlowColor: "rgba(253, 89, 73, 0.18)",
		badgeColor: "#E1306C",
		badgeTextColor: "#ffffff",
		logoPlateColor: "#C13584",
		textColor: "#ffffff",
		logoDataUrl: svgDataUrl(`
			<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
				<defs>
					<linearGradient id="ig" x1="0" y1="0" x2="1" y2="1">
						<stop offset="0%" stop-color="#FEDA75"/>
						<stop offset="35%" stop-color="#FA7E1E"/>
						<stop offset="65%" stop-color="#D62976"/>
						<stop offset="100%" stop-color="#4F5BD5"/>
					</linearGradient>
				</defs>
				<rect width="96" height="96" rx="28" fill="url(#ig)"/>
				<rect x="24" y="24" width="48" height="48" rx="14" fill="none" stroke="#fff" stroke-width="8"/>
				<circle cx="48" cy="48" r="12" fill="none" stroke="#fff" stroke-width="8"/>
				<circle cx="64" cy="32" r="4" fill="#fff"/>
			</svg>
		`),
	},
};

export const CTA_TEMPLATES: readonly CtaTemplateDefinition[] = [
	{
		id: "boosty",
		labelKey: "cta.templates.boosty",
		durationMs: 3600,
		content: "Full preset chain and extras on Boosty",
		position: { x: 50, y: 14 },
		size: { width: 78, height: 16 },
		style: {
			color: "#ffffff",
			backgroundColor: "transparent",
			fontSize: 24,
			fontFamily: CTA_FONT,
			fontWeight: "bold",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "left",
		},
		animation: CTA_ANIMATION,
		ctaBlock: {
			service: "boosty",
			eyebrow: "BOOSTY EXTRAS",
			variant: "social-pill",
		},
	},
	{
		id: "telegram",
		labelKey: "cta.templates.telegram",
		durationMs: 3400,
		content: "Join the Telegram channel for daily patches",
		position: { x: 50, y: 14 },
		size: { width: 80, height: 16 },
		style: {
			color: "#ffffff",
			backgroundColor: "transparent",
			fontSize: 24,
			fontFamily: CTA_FONT,
			fontWeight: "bold",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "left",
		},
		animation: CTA_ANIMATION,
		ctaBlock: {
			service: "telegram",
			eyebrow: "TELEGRAM",
			variant: "social-pill",
		},
	},
	{
		id: "youtube",
		labelKey: "cta.templates.youtube",
		durationMs: 3400,
		content: "Subscribe on YouTube for full tutorials",
		position: { x: 50, y: 14 },
		size: { width: 80, height: 16 },
		style: {
			color: "#ffffff",
			backgroundColor: "transparent",
			fontSize: 24,
			fontFamily: CTA_FONT,
			fontWeight: "bold",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "left",
		},
		animation: CTA_ANIMATION,
		ctaBlock: {
			service: "youtube",
			eyebrow: "YOUTUBE",
			variant: "social-pill",
		},
	},
	{
		id: "tiktok",
		labelKey: "cta.templates.tiktok",
		durationMs: 3200,
		content: "Follow on TikTok for quick sound design tips",
		position: { x: 50, y: 14 },
		size: { width: 82, height: 16 },
		style: {
			color: "#ffffff",
			backgroundColor: "transparent",
			fontSize: 24,
			fontFamily: CTA_FONT,
			fontWeight: "bold",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "left",
		},
		animation: CTA_ANIMATION,
		ctaBlock: {
			service: "tiktok",
			eyebrow: "TIKTOK",
			variant: "social-pill",
		},
	},
	{
		id: "instagram",
		labelKey: "cta.templates.instagram",
		durationMs: 3200,
		content: "See the setup clips and reels on Instagram",
		position: { x: 50, y: 14 },
		size: { width: 82, height: 16 },
		style: {
			color: "#ffffff",
			backgroundColor: "transparent",
			fontSize: 24,
			fontFamily: CTA_FONT,
			fontWeight: "bold",
			fontStyle: "normal",
			textDecoration: "none",
			textAlign: "left",
		},
		animation: CTA_ANIMATION,
		ctaBlock: {
			service: "instagram",
			eyebrow: "INSTAGRAM",
			variant: "social-pill",
		},
	},
] as const;

export function getCtaTemplateDefinition(templateId: CtaTemplateId): CtaTemplateDefinition {
	return CTA_TEMPLATES.find((template) => template.id === templateId) ?? CTA_TEMPLATES[0];
}

export function getCtaServiceAppearance(service: CtaService): CtaServiceAppearance {
	return CTA_SERVICE_APPEARANCE[service];
}
