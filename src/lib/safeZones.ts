import type { SafeZonePreset } from "@/components/video-editor/types";

export interface SafeZoneInsets {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export interface SafeZoneDefinition {
	label: string;
	insets: SafeZoneInsets;
}

export const SAFE_ZONE_DEFINITIONS: Record<Exclude<SafeZonePreset, "off">, SafeZoneDefinition> = {
	tiktok: {
		label: "TikTok",
		insets: {
			top: 108 / 1920,
			right: 120 / 1080,
			bottom: 320 / 1920,
			left: 60 / 1080,
		},
	},
	reels: {
		label: "Reels",
		insets: {
			top: 210 / 1920,
			right: 84 / 1080,
			bottom: 310 / 1920,
			left: 0,
		},
	},
	shorts: {
		label: "Shorts",
		insets: {
			top: 120 / 1920,
			right: 96 / 1080,
			bottom: 300 / 1920,
			left: 0,
		},
	},
};

export function resolveSafeZoneDefinition(
	preset: SafeZonePreset | undefined | null,
): SafeZoneDefinition | null {
	if (!preset || preset === "off") {
		return null;
	}

	return SAFE_ZONE_DEFINITIONS[preset];
}

