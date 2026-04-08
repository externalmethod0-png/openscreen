export const SOCIAL_OAUTH_HOST = "127.0.0.1";
export const SOCIAL_OAUTH_PORT = 43198;

export const SOCIAL_PROVIDER_IDS = ["youtube", "tiktok", "instagram", "vk"] as const;

export type SocialProviderId = (typeof SOCIAL_PROVIDER_IDS)[number];

export type YouTubePrivacyStatus = "private" | "unlisted" | "public";

export const SOCIAL_PUBLISH_STAGES = [
	"queued",
	"auth",
	"preparing",
	"uploading",
	"processing",
	"publishing",
	"retrying",
	"completed",
	"failed",
] as const;

export type SocialPublishStage = (typeof SOCIAL_PUBLISH_STAGES)[number];

export interface SocialPublishLogEntry {
	stage: SocialPublishStage;
	message: string;
	timestampMs: number;
	attempt?: number;
}

export interface SocialConnectedAccount {
	id: string;
	label: string;
	subtitle?: string | null;
}

export interface SocialProviderConfigRecord {
	clientId?: string;
	clientSecret?: string;
	clientKey?: string;
	appId?: string;
	appSecret?: string;
	graphApiVersion?: string;
	apiVersion?: string;
}

export interface SocialProviderState {
	providerId: SocialProviderId;
	displayName: string;
	redirectUri: string;
	config: SocialProviderConfigRecord;
	connected: boolean;
	accountLabel: string | null;
	availableAccounts: SocialConnectedAccount[];
	selectedAccountId: string | null;
	connectionNote: string | null;
	externalBlocker: string | null;
	lastError: string | null;
	expiresAtMs: number | null;
	tiktokPrivacyLevels: string[];
	tiktokCanDisableComment: boolean;
	tiktokCanDisableDuet: boolean;
	tiktokCanDisableStitch: boolean;
	tiktokMaxVideoDurationSec: number | null;
}

export interface SocialPublishingState {
	providers: Record<SocialProviderId, SocialProviderState>;
}

export interface SocialMutationResult {
	success: boolean;
	state: SocialPublishingState;
	message?: string;
	error?: string;
}

export interface SocialPublishRequest {
	filePath: string;
	providers: SocialProviderId[];
	title: string;
	description: string;
	hashtags: string[];
	youtubePrivacyStatus: YouTubePrivacyStatus;
	tiktokPrivacyLevel: string;
	tiktokDisableComment: boolean;
	tiktokDisableDuet: boolean;
	tiktokDisableStitch: boolean;
	vkIsPrivate: boolean;
	vkWallpost: boolean;
}

export interface SocialPublishProviderResult {
	providerId: SocialProviderId;
	success: boolean;
	stage: SocialPublishStage;
	attemptCount: number;
	retryable: boolean;
	url?: string | null;
	message?: string | null;
	error?: string | null;
	platformCode?: string | null;
	logs: SocialPublishLogEntry[];
}

export interface SocialPublishBatchResult {
	success: boolean;
	results: SocialPublishProviderResult[];
}

export const SOCIAL_PROVIDER_LABELS: Record<SocialProviderId, string> = {
	youtube: "YouTube Shorts",
	tiktok: "TikTok",
	instagram: "Instagram Reels",
	vk: "VK Clips",
};

export const SOCIAL_PUBLISH_STAGE_LABELS: Record<SocialPublishStage, string> = {
	queued: "Queued",
	auth: "Auth",
	preparing: "Preparing",
	uploading: "Uploading",
	processing: "Processing",
	publishing: "Publishing",
	retrying: "Retrying",
	completed: "Completed",
	failed: "Failed",
};

export function getSocialRedirectUri(providerId: SocialProviderId): string {
	return `http://${SOCIAL_OAUTH_HOST}:${SOCIAL_OAUTH_PORT}/oauth/${providerId}/callback`;
}

export function normalizeSocialProviderConfig(
	config: SocialProviderConfigRecord | null | undefined,
): SocialProviderConfigRecord {
	return {
		clientId: config?.clientId?.trim() || undefined,
		clientSecret: config?.clientSecret?.trim() || undefined,
		clientKey: config?.clientKey?.trim() || undefined,
		appId: config?.appId?.trim() || undefined,
		appSecret: config?.appSecret?.trim() || undefined,
		graphApiVersion: config?.graphApiVersion?.trim() || undefined,
		apiVersion: config?.apiVersion?.trim() || undefined,
	};
}

export function getDefaultSocialProviderConfig(
	providerId: SocialProviderId,
): SocialProviderConfigRecord {
	switch (providerId) {
		case "instagram":
			return { graphApiVersion: "v25.0" };
		case "vk":
			return { apiVersion: "5.131" };
		default:
			return {};
	}
}

export function getSocialProviderCredentialHints(
	providerId: SocialProviderId,
): Array<{ key: keyof SocialProviderConfigRecord; label: string; placeholder: string }> {
	switch (providerId) {
		case "youtube":
			return [
				{ key: "clientId", label: "Client ID", placeholder: "Google OAuth client ID" },
				{ key: "clientSecret", label: "Client secret", placeholder: "Google OAuth client secret" },
			];
		case "tiktok":
			return [
				{ key: "clientKey", label: "Client key", placeholder: "TikTok client key" },
				{ key: "clientSecret", label: "Client secret", placeholder: "TikTok client secret" },
			];
		case "instagram":
			return [
				{ key: "appId", label: "App ID", placeholder: "Meta app ID" },
				{ key: "appSecret", label: "App secret", placeholder: "Meta app secret" },
				{ key: "graphApiVersion", label: "Graph API version", placeholder: "v25.0" },
			];
		case "vk":
			return [
				{ key: "clientId", label: "App ID", placeholder: "VK app ID" },
				{ key: "clientSecret", label: "Secure key", placeholder: "VK secure key" },
				{ key: "apiVersion", label: "API version", placeholder: "5.131" },
			];
	}
}

export function isSocialPublishableFile(filePath: string | null | undefined): boolean {
	if (typeof filePath !== "string" || !filePath.trim()) {
		return false;
	}
	const normalizedPath = filePath.replace(/\\/g, "/");
	const extensionIndex = normalizedPath.lastIndexOf(".");
	if (extensionIndex < 0) {
		return false;
	}
	return normalizedPath.slice(extensionIndex).toLowerCase() === ".mp4";
}

export function normalizeHashtags(input: string[] | string): string[] {
	const values = Array.isArray(input) ? input : input.split(/[\s,]+/);
	const unique = new Set<string>();
	for (const rawValue of values) {
		const trimmed = rawValue.trim();
		if (!trimmed) continue;
		const normalized = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
		unique.add(normalized.replace(/^#+/, "#"));
	}
	return Array.from(unique);
}

export function buildCaptionWithHashtags(description: string, hashtags: string[]): string {
	const trimmedDescription = description.trim();
	const normalizedHashtags = normalizeHashtags(hashtags);
	if (normalizedHashtags.length === 0) {
		return trimmedDescription;
	}
	return [trimmedDescription, normalizedHashtags.join(" ")].filter(Boolean).join("\n\n");
}
