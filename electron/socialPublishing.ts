import { randomUUID } from "node:crypto";
import { openAsBlob } from "node:fs";
import { createServer } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { app, safeStorage, shell } from "electron";
import {
	buildCaptionWithHashtags,
	getDefaultSocialProviderConfig,
	getSocialRedirectUri,
	normalizeHashtags,
	normalizeSocialProviderConfig,
	SOCIAL_PROVIDER_IDS,
	SOCIAL_PROVIDER_LABELS,
	type SocialConnectedAccount,
	type SocialPublishLogEntry,
	type SocialPublishStage,
	type SocialMutationResult,
	type SocialProviderConfigRecord,
	type SocialProviderId,
	type SocialProviderState,
	type SocialPublishBatchResult,
	type SocialPublishProviderResult,
	type SocialPublishRequest,
	type SocialPublishingState,
	type YouTubePrivacyStatus,
} from "../src/lib/socialPublishing";

const SOCIAL_STORE_PATH = path.join(app.getPath("userData"), "social-publishing.json");
const SOCIAL_STORE_VERSION = 2;
const OAUTH_TIMEOUT_MS = 4 * 60 * 1000;
const REFRESH_GRACE_MS = 60 * 1000;

const SOCIAL_PROVIDER_NOTES: Record<SocialProviderId, string> = {
	youtube:
		"Register the redirect URI shown below in your Google OAuth app and enable the YouTube Data API.",
	tiktok:
		"Your TikTok app must be approved for user.info.basic, video.publish, and video.upload scopes.",
	instagram:
		"Requires an Instagram professional account connected to a Facebook Page, approved permissions, and PPA if Meta requires it.",
	vk: "VK can deny video publishing until your app is granted the video scope by VK support.",
};

const SOCIAL_PROVIDER_BLOCKERS: Partial<Record<SocialProviderId, string>> = {
	instagram:
		"Meta can refuse Instagram publishing until the app is reviewed and the connected Page satisfies professional-account and PPA requirements.",
	vk: "VK documents the video permission as a manually issued scope. Uploads can fail until VK support grants it to your app.",
};

interface PersistedProviderRecord {
	config: SocialProviderConfigRecord;
	accessToken?: string;
	refreshToken?: string;
	expiresAtMs?: number | null;
	accountLabel?: string | null;
	availableAccounts?: SocialConnectedAccount[];
	selectedAccountId?: string | null;
	lastError?: string | null;
	tiktokPrivacyLevels?: string[];
	tiktokCanDisableComment?: boolean;
	tiktokCanDisableDuet?: boolean;
	tiktokCanDisableStitch?: boolean;
	tiktokMaxVideoDurationSec?: number | null;
}

interface SerializedPersistedProviderRecord
	extends Omit<PersistedProviderRecord, "accessToken" | "refreshToken"> {
	accessToken?: string;
	refreshToken?: string;
	accessTokenEncrypted?: string;
	refreshTokenEncrypted?: string;
}

interface SocialPublishingStore {
	version: number;
	providers: Partial<Record<SocialProviderId, PersistedProviderRecord>>;
}

interface UploadPayload {
	filePath: string;
	size: number;
	fileName: string;
	mimeType: string;
	blobPromise?: Promise<Blob> | null;
}

interface SocialPublishErrorOptions {
	retryable?: boolean;
	platformCode?: string | null;
	statusCode?: number | null;
}

class SocialPublishError extends Error {
	retryable: boolean;
	platformCode: string | null;
	statusCode: number | null;

	constructor(message: string, options: SocialPublishErrorOptions = {}) {
		super(message);
		this.name = "SocialPublishError";
		this.retryable = options.retryable ?? false;
		this.platformCode = options.platformCode ?? null;
		this.statusCode = options.statusCode ?? null;
	}
}

let socialStoreCache: SocialPublishingStore | null = null;

function createEmptySocialStore(): SocialPublishingStore {
	return {
		version: SOCIAL_STORE_VERSION,
		providers: {},
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getString(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getNumber(value: unknown): number | null {
	if (typeof value === "number" && Number.isFinite(value)) {
		return value;
	}
	if (typeof value === "string") {
		const numericValue = Number(value);
		return Number.isFinite(numericValue) ? numericValue : null;
	}
	return null;
}

function encryptStoredSecret(secret: string | null | undefined): string | undefined {
	const trimmed = getString(secret);
	if (!trimmed || !safeStorage.isEncryptionAvailable()) {
		return undefined;
	}

	try {
		return safeStorage.encryptString(trimmed).toString("base64");
	} catch (error) {
		console.warn("Failed to encrypt social publishing secret:", error);
		return undefined;
	}
}

function decryptStoredSecret(value: unknown): string | undefined {
	const encoded = getString(value);
	if (!encoded || !safeStorage.isEncryptionAvailable()) {
		return undefined;
	}

	try {
		return safeStorage.decryptString(Buffer.from(encoded, "base64"));
	} catch (error) {
		console.warn("Failed to decrypt social publishing secret:", error);
		return undefined;
	}
}

function hasLegacyPlainTokens(value: unknown): boolean {
	return isRecord(value) && (Boolean(getString(value.accessToken)) || Boolean(getString(value.refreshToken)));
}

function serializePersistedProviderRecord(
	record: PersistedProviderRecord,
): SerializedPersistedProviderRecord {
	const serializedRecord: SerializedPersistedProviderRecord = {
		...record,
		accessToken: undefined,
		refreshToken: undefined,
	};

	const encryptedAccessToken = encryptStoredSecret(record.accessToken);
	if (encryptedAccessToken) {
		serializedRecord.accessTokenEncrypted = encryptedAccessToken;
	}

	const encryptedRefreshToken = encryptStoredSecret(record.refreshToken);
	if (encryptedRefreshToken) {
		serializedRecord.refreshTokenEncrypted = encryptedRefreshToken;
	}

	return serializedRecord;
}

function getBoolean(value: unknown): boolean | null {
	if (typeof value === "boolean") {
		return value;
	}
	if (value === "true" || value === "1") {
		return true;
	}
	if (value === "false" || value === "0") {
		return false;
	}
	return null;
}

function getErrorCode(payload: unknown): string | null {
	if (!isRecord(payload)) {
		return null;
	}
	const directCode =
		getString(payload.code) ??
		getString(payload.error_code) ??
		getString(payload.subcode) ??
		getString(payload.status_code);
	if (directCode) {
		return directCode;
	}
	if (isRecord(payload.error)) {
		return (
			getString(payload.error.code) ??
			getString(payload.error.error_subcode) ??
			getString(payload.error.type) ??
			getString(payload.error.status_code)
		);
	}
	if (isRecord(payload.data)) {
		return getErrorCode(payload.data);
	}
	return null;
}

function isRetryableHttpStatus(status: number): boolean {
	return status === 408 || status === 409 || status === 425 || status === 429 || status >= 500;
}

function isRetryableNetworkMessage(message: string): boolean {
	return /fetch failed|network|timeout|timed out|temporar|econn|socket|reset|enotfound|eai_again/i.test(
		message,
	);
}

function normalizePublishError(error: unknown): SocialPublishError {
	if (error instanceof SocialPublishError) {
		return error;
	}
	if (error instanceof Error) {
		return new SocialPublishError(error.message, {
			retryable: isRetryableNetworkMessage(error.message),
		});
	}
	return new SocialPublishError(String(error));
}

function createEmptyPublishResult(providerId: SocialProviderId): SocialPublishProviderResult {
	return {
		providerId,
		success: false,
		stage: "queued",
		attemptCount: 0,
		retryable: false,
		url: null,
		message: null,
		error: null,
		platformCode: null,
		logs: [
			{
				stage: "queued",
				message: "Queued for publish.",
				timestampMs: Date.now(),
			},
		],
	};
}

function pushPublishLog(
	result: SocialPublishProviderResult,
	stage: SocialPublishStage,
	message: string,
	attempt?: number,
): void {
	result.stage = stage;
	if (typeof attempt === "number" && Number.isFinite(attempt)) {
		result.attemptCount = Math.max(result.attemptCount, attempt);
	}
	const entry: SocialPublishLogEntry = {
		stage,
		message,
		timestampMs: Date.now(),
	};
	if (typeof attempt === "number" && Number.isFinite(attempt)) {
		entry.attempt = attempt;
	}
	result.logs.push(entry);
}

function finalizePublishSuccess(
	result: SocialPublishProviderResult,
	message: string,
	url?: string | null,
): SocialPublishProviderResult {
	pushPublishLog(result, "completed", message, Math.max(result.attemptCount, 1));
	result.success = true;
	result.retryable = false;
	result.message = message;
	result.url = url ?? null;
	result.error = null;
	result.platformCode = null;
	return result;
}

function appendDetail(prefix: string, detail: string): string {
	if (!detail || detail === prefix) {
		return prefix;
	}
	return `${prefix} Details: ${detail}`;
}

function getProviderErrorMessage(
	providerId: SocialProviderId,
	error: SocialPublishError,
): string {
	const detail = error.message.trim() || `${SOCIAL_PROVIDER_LABELS[providerId]} publish failed.`;
	const lowerDetail = detail.toLowerCase();
	switch (providerId) {
		case "youtube":
			if (lowerDetail.includes("quota")) {
				return appendDetail(
					"YouTube quota or channel permissions blocked the upload.",
					detail,
				);
			}
			if (error.statusCode === 401 || error.statusCode === 403) {
				return appendDetail(
					"YouTube rejected the upload. Reconnect Google OAuth and confirm youtube.upload access for the selected channel.",
					detail,
				);
			}
			return detail;
		case "tiktok":
			if (
				error.statusCode === 401 ||
				error.statusCode === 403 ||
				lowerDetail.includes("scope") ||
				lowerDetail.includes("privacy") ||
				lowerDetail.includes("video.publish") ||
				lowerDetail.includes("video.upload")
			) {
				return appendDetail(
					"TikTok rejected the post. Confirm the app has video.publish and video.upload scopes and that the chosen privacy level is allowed for this creator.",
					detail,
				);
			}
			return detail;
		case "instagram":
			if (
				error.statusCode === 401 ||
				error.statusCode === 403 ||
				lowerDetail.includes("professional") ||
				lowerDetail.includes("instagram_content_publish") ||
				lowerDetail.includes("ppa") ||
				lowerDetail.includes("page")
			) {
				return appendDetail(
					"Instagram Reels publish was rejected. Confirm the account is a professional Instagram profile linked to a Facebook Page and that Meta app review and PPA requirements are satisfied.",
					detail,
				);
			}
			return detail;
		case "vk":
			if (
				error.statusCode === 401 ||
				error.statusCode === 403 ||
				lowerDetail.includes("video.save") ||
				lowerDetail.includes("permission") ||
				lowerDetail.includes("scope")
			) {
				return appendDetail(
					"VK rejected video publishing. The app may be missing the VK video scope or VK may not have granted video uploads for this app yet.",
					detail,
				);
			}
			return detail;
	}
}

function finalizePublishFailure(
	result: SocialPublishProviderResult,
	providerId: SocialProviderId,
	error: unknown,
): SocialPublishProviderResult {
	const normalizedError = normalizePublishError(error);
	const message = getProviderErrorMessage(providerId, normalizedError);
	pushPublishLog(result, "failed", message, Math.max(result.attemptCount, 1));
	result.success = false;
	result.retryable = normalizedError.retryable;
	result.message = null;
	result.error = message;
	result.platformCode = normalizedError.platformCode;
	return result;
}

function getRetryDelayMs(attempt: number): number {
	return Math.min(1500 * 2 ** Math.max(0, attempt - 1), 6000);
}

function ensureProviderRecord(
	store: SocialPublishingStore,
	providerId: SocialProviderId,
): PersistedProviderRecord {
	const existingRecord = store.providers[providerId];
	if (existingRecord) {
		existingRecord.config = {
			...getDefaultSocialProviderConfig(providerId),
			...normalizeSocialProviderConfig(existingRecord.config),
		};
		return existingRecord;
	}
	const createdRecord: PersistedProviderRecord = {
		config: getDefaultSocialProviderConfig(providerId),
		availableAccounts: [],
		selectedAccountId: null,
		accountLabel: null,
		lastError: null,
		tiktokPrivacyLevels: [],
		tiktokCanDisableComment: false,
		tiktokCanDisableDuet: false,
		tiktokCanDisableStitch: false,
		tiktokMaxVideoDurationSec: null,
	};
	store.providers[providerId] = createdRecord;
	return createdRecord;
}

function normalizePersistedProviderRecord(
	providerId: SocialProviderId,
	value: unknown,
): PersistedProviderRecord {
	const defaultRecord = ensureProviderRecord(createEmptySocialStore(), providerId);
	if (!isRecord(value)) {
		return defaultRecord;
	}
	const availableAccounts = Array.isArray(value.availableAccounts)
		? value.availableAccounts
				.filter(isRecord)
				.map((account) => ({
					id: getString(account.id) ?? randomUUID(),
					label: getString(account.label) ?? "Connected account",
					subtitle: getString(account.subtitle),
				}))
		: [];
	return {
		config: {
			...getDefaultSocialProviderConfig(providerId),
			...normalizeSocialProviderConfig(value.config as SocialProviderConfigRecord | undefined),
		},
		accessToken:
			decryptStoredSecret(value.accessTokenEncrypted) ?? getString(value.accessToken) ?? undefined,
		refreshToken:
			decryptStoredSecret(value.refreshTokenEncrypted) ?? getString(value.refreshToken) ?? undefined,
		expiresAtMs: getNumber(value.expiresAtMs),
		accountLabel: getString(value.accountLabel),
		availableAccounts,
		selectedAccountId: getString(value.selectedAccountId),
		lastError: getString(value.lastError),
		tiktokPrivacyLevels: Array.isArray(value.tiktokPrivacyLevels)
			? value.tiktokPrivacyLevels
					.map((entry) => getString(entry))
					.filter((entry): entry is string => Boolean(entry))
			: [],
		tiktokCanDisableComment: getBoolean(value.tiktokCanDisableComment) ?? false,
		tiktokCanDisableDuet: getBoolean(value.tiktokCanDisableDuet) ?? false,
		tiktokCanDisableStitch: getBoolean(value.tiktokCanDisableStitch) ?? false,
		tiktokMaxVideoDurationSec: getNumber(value.tiktokMaxVideoDurationSec),
	};
}

async function loadSocialStore(): Promise<SocialPublishingStore> {
	if (socialStoreCache) {
		return socialStoreCache;
	}
	try {
		const rawContent = await fs.readFile(SOCIAL_STORE_PATH, "utf8");
		const parsedContent = JSON.parse(rawContent) as unknown;
		if (!isRecord(parsedContent)) {
			socialStoreCache = createEmptySocialStore();
			return socialStoreCache;
		}
		const providersRecord = isRecord(parsedContent.providers) ? parsedContent.providers : {};
		const store = createEmptySocialStore();
		let needsTokenMigration = false;
		for (const providerId of SOCIAL_PROVIDER_IDS) {
			needsTokenMigration =
				needsTokenMigration || hasLegacyPlainTokens(providersRecord[providerId]);
			store.providers[providerId] = normalizePersistedProviderRecord(
				providerId,
				providersRecord[providerId],
			);
		}
		socialStoreCache = store;
		if (needsTokenMigration && safeStorage.isEncryptionAvailable()) {
			await saveSocialStore(store);
		}
		return store;
	} catch {
		socialStoreCache = createEmptySocialStore();
		return socialStoreCache;
	}
}

async function saveSocialStore(store: SocialPublishingStore): Promise<void> {
	socialStoreCache = store;
	await fs.mkdir(path.dirname(SOCIAL_STORE_PATH), { recursive: true });
	const serializedStore = {
		version: SOCIAL_STORE_VERSION,
		providers: Object.fromEntries(
			Object.entries(store.providers).map(([providerId, record]) => [
				providerId,
				record ? serializePersistedProviderRecord(record) : record,
			]),
		),
	};
	await fs.writeFile(SOCIAL_STORE_PATH, JSON.stringify(serializedStore, null, 2), "utf8");
}

function buildSocialProviderState(
	providerId: SocialProviderId,
	record: PersistedProviderRecord,
): SocialProviderState {
	const availableAccounts = record.availableAccounts ?? [];
	const selectedAccountId =
		record.selectedAccountId && availableAccounts.some((account) => account.id === record.selectedAccountId)
			? record.selectedAccountId
			: availableAccounts[0]?.id ?? null;
	const selectedAccount =
		selectedAccountId !== null
			? availableAccounts.find((account) => account.id === selectedAccountId) ?? null
			: null;
	return {
		providerId,
		displayName: SOCIAL_PROVIDER_LABELS[providerId],
		redirectUri: getSocialRedirectUri(providerId),
		config: {
			...getDefaultSocialProviderConfig(providerId),
			...normalizeSocialProviderConfig(record.config),
		},
		connected: Boolean(record.accessToken),
		accountLabel: record.accountLabel ?? selectedAccount?.label ?? null,
		availableAccounts,
		selectedAccountId,
		connectionNote: SOCIAL_PROVIDER_NOTES[providerId],
		externalBlocker: SOCIAL_PROVIDER_BLOCKERS[providerId] ?? null,
		lastError: record.lastError ?? null,
		expiresAtMs: record.expiresAtMs ?? null,
		tiktokPrivacyLevels: record.tiktokPrivacyLevels ?? [],
		tiktokCanDisableComment: record.tiktokCanDisableComment ?? false,
		tiktokCanDisableDuet: record.tiktokCanDisableDuet ?? false,
		tiktokCanDisableStitch: record.tiktokCanDisableStitch ?? false,
		tiktokMaxVideoDurationSec: record.tiktokMaxVideoDurationSec ?? null,
	};
}

function buildSocialPublishingState(store: SocialPublishingStore): SocialPublishingState {
	return {
		providers: {
			youtube: buildSocialProviderState("youtube", ensureProviderRecord(store, "youtube")),
			tiktok: buildSocialProviderState("tiktok", ensureProviderRecord(store, "tiktok")),
			instagram: buildSocialProviderState("instagram", ensureProviderRecord(store, "instagram")),
			vk: buildSocialProviderState("vk", ensureProviderRecord(store, "vk")),
		},
	};
}

function successMutationResult(
	store: SocialPublishingStore,
	message?: string,
): SocialMutationResult {
	return {
		success: true,
		state: buildSocialPublishingState(store),
		message,
	};
}

function failureMutationResult(
	store: SocialPublishingStore,
	error: string,
): SocialMutationResult {
	return {
		success: false,
		state: buildSocialPublishingState(store),
		error,
	};
}

function buildErrorMessage(payload: unknown, fallback: string): string {
	if (isRecord(payload)) {
		const errorValue = payload.error;
		if (typeof errorValue === "string" && errorValue.trim()) {
			return errorValue.trim();
		}
		if (isRecord(errorValue)) {
			const nestedMessage =
				getString(errorValue.message) ??
				getString(errorValue.error_user_msg) ??
				getString(errorValue.error_msg) ??
				getString(errorValue.description);
			if (nestedMessage) {
				return nestedMessage;
			}
		}
		const topLevelMessage =
			getString(payload.message) ??
			getString(payload.error_description) ??
			getString(payload.description);
		if (topLevelMessage) {
			return topLevelMessage;
		}
	}
	return fallback;
}

async function parseResponseJson(response: Response, fallback: string): Promise<unknown> {
	const responseText = await response.text();
	let payload: unknown = null;
	if (responseText.trim()) {
		try {
			payload = JSON.parse(responseText);
		} catch {
			payload = responseText;
		}
	}
	if (!response.ok) {
		throw new SocialPublishError(
			buildErrorMessage(payload, `${fallback} (HTTP ${response.status})`),
			{
				retryable: isRetryableHttpStatus(response.status),
				platformCode: getErrorCode(payload),
				statusCode: response.status,
			},
		);
	}
	return payload;
}

async function postForm(
	url: string,
	fields: Record<string, string>,
	headers?: Record<string, string>,
): Promise<unknown> {
	const body = new URLSearchParams();
	for (const [key, value] of Object.entries(fields)) {
		body.set(key, value);
	}
	let response: Response;
	try {
		response = await fetch(url, {
			method: "POST",
			headers,
			body,
		});
	} catch (error) {
		throw normalizePublishError(error);
	}
	return await parseResponseJson(response, `Request to ${url} failed`);
}

async function getJson(
	url: string,
	headers?: Record<string, string>,
): Promise<unknown> {
	let response: Response;
	try {
		response = await fetch(url, { headers });
	} catch (error) {
		throw normalizePublishError(error);
	}
	return await parseResponseJson(response, `Request to ${url} failed`);
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

async function runOAuthBrowserFlow(
	providerId: SocialProviderId,
	authorizationUrl: string,
): Promise<URLSearchParams> {
	const callbackUrl = new URL(getSocialRedirectUri(providerId));
	return await new Promise((resolve, reject) => {
		let settled = false;
		const server = createServer((request, response) => {
			const requestUrl = request.url ?? "/";
			const parsedUrl = new URL(requestUrl, callbackUrl.origin);
			if (parsedUrl.pathname !== callbackUrl.pathname) {
				response.statusCode = 404;
				response.end("Not found");
				return;
			}
			const errorCode =
				parsedUrl.searchParams.get("error") ??
				parsedUrl.searchParams.get("error_reason") ??
				parsedUrl.searchParams.get("error_code");
			const errorDescription =
				parsedUrl.searchParams.get("error_description") ??
				parsedUrl.searchParams.get("error_message") ??
				errorCode ??
				"Authorization was rejected.";
			response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
			response.end(`
				<!doctype html>
				<html>
					<head>
						<meta charset="utf-8" />
						<title>OpenScreen authorization</title>
						<style>
							body { font-family: Segoe UI, sans-serif; background: #09090b; color: #f8fafc; display: grid; place-items: center; min-height: 100vh; margin: 0; }
							.panel { max-width: 520px; border: 1px solid rgba(255,255,255,0.08); background: rgba(255,255,255,0.04); border-radius: 18px; padding: 24px 28px; }
							h1 { margin: 0 0 12px 0; font-size: 24px; }
							p { margin: 0; color: rgba(248,250,252,0.78); line-height: 1.5; }
						</style>
					</head>
					<body>
						<div class="panel">
							<h1>${escapeHtml(
								errorCode ? `${SOCIAL_PROVIDER_LABELS[providerId]} authorization failed` : "Authorization complete",
							)}</h1>
							<p>${escapeHtml(
								errorCode
									? errorDescription
									: "You can close this tab and return to OpenScreen.",
							)}</p>
						</div>
					</body>
				</html>
			`);
			if (settled) {
				return;
			}
			settled = true;
			server.close();
			if (errorCode) {
				reject(new Error(errorDescription));
				return;
			}
			resolve(parsedUrl.searchParams);
		});

		const timeout = setTimeout(() => {
			if (settled) return;
			settled = true;
			server.close();
			reject(new Error("The authorization window timed out before the platform redirected back."));
		}, OAUTH_TIMEOUT_MS);

		server.on("error", (error) => {
			if (settled) return;
			settled = true;
			clearTimeout(timeout);
			reject(
				new Error(
					`Could not listen on ${callbackUrl.origin}. Another process may already be using port ${callbackUrl.port}.`,
				),
			);
			console.error("OAuth callback server error:", error);
		});

		server.listen(Number(callbackUrl.port), callbackUrl.hostname, async () => {
			try {
				await shell.openExternal(authorizationUrl);
			} catch (error) {
				if (settled) return;
				settled = true;
				clearTimeout(timeout);
				server.close();
				reject(new Error(`Failed to open the browser: ${String(error)}`));
			}
		});

		server.on("close", () => clearTimeout(timeout));
	});
}

function assertOAuthState(
	query: URLSearchParams,
	expectedState: string,
): string {
	const returnedState = query.get("state");
	if (!returnedState || returnedState !== expectedState) {
		throw new Error("The OAuth callback state did not match the request that was started.");
	}
	const code = query.get("code");
	if (!code) {
		throw new Error("The authorization callback did not include an authorization code.");
	}
	return code;
}

function ensureProviderCredentials(
	record: PersistedProviderRecord,
	requiredFields: Array<keyof SocialProviderConfigRecord>,
	providerLabel: string,
): void {
	for (const field of requiredFields) {
		const value = record.config[field];
		if (!value) {
			throw new Error(`${providerLabel} is missing ${field}. Save the app credentials first.`);
		}
	}
}

function getBearerTokenOrThrow(record: PersistedProviderRecord, providerLabel: string): string {
	if (!record.accessToken) {
		throw new Error(`${providerLabel} is not connected yet.`);
	}
	return record.accessToken;
}

function getCaptionTitle(title: string, description: string, hashtags: string[]): string {
	const candidate = [title.trim(), buildCaptionWithHashtags(description, hashtags)]
		.filter(Boolean)
		.join("\n\n")
		.trim();
	return candidate.slice(0, 2200);
}

function getYouTubeTags(hashtags: string[]): string[] {
	return normalizeHashtags(hashtags).map((entry) => entry.replace(/^#/, ""));
}

async function getUploadBlob(upload: UploadPayload): Promise<Blob> {
	if (!upload.blobPromise) {
		upload.blobPromise = openAsBlob(upload.filePath, { type: upload.mimeType });
	}

	return await upload.blobPromise;
}

async function connectYouTube(record: PersistedProviderRecord): Promise<void> {
	ensureProviderCredentials(record, ["clientId", "clientSecret"], SOCIAL_PROVIDER_LABELS.youtube);
	const state = randomUUID();
	const redirectUri = getSocialRedirectUri("youtube");
	const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
	authUrl.searchParams.set("client_id", record.config.clientId ?? "");
	authUrl.searchParams.set("redirect_uri", redirectUri);
	authUrl.searchParams.set("response_type", "code");
	authUrl.searchParams.set(
		"scope",
		"https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly",
	);
	authUrl.searchParams.set("access_type", "offline");
	authUrl.searchParams.set("prompt", "consent");
	authUrl.searchParams.set("state", state);

	const callback = await runOAuthBrowserFlow("youtube", authUrl.toString());
	const code = assertOAuthState(callback, state);
	const tokenPayload = (await postForm("https://oauth2.googleapis.com/token", {
		client_id: record.config.clientId ?? "",
		client_secret: record.config.clientSecret ?? "",
		code,
		grant_type: "authorization_code",
		redirect_uri: redirectUri,
	})) as Record<string, unknown>;
	const accessToken = getString(tokenPayload.access_token);
	if (!accessToken) {
		throw new Error("Google did not return an access token.");
	}
	record.accessToken = accessToken;
	record.refreshToken = getString(tokenPayload.refresh_token) ?? record.refreshToken;
	const expiresIn = getNumber(tokenPayload.expires_in);
	record.expiresAtMs = expiresIn ? Date.now() + expiresIn * 1000 : null;
	const channelPayload = (await getJson(
		"https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
		{ Authorization: `Bearer ${accessToken}` },
	)) as Record<string, unknown>;
	const items = Array.isArray(channelPayload.items) ? channelPayload.items : [];
	const firstChannel = items.find(isRecord);
	const snippet = firstChannel && isRecord(firstChannel.snippet) ? firstChannel.snippet : null;
	record.accountLabel = getString(snippet?.title) ?? "Connected YouTube channel";
	record.availableAccounts = firstChannel
		? [
				{
					id: getString(firstChannel.id) ?? "youtube-channel",
					label: record.accountLabel,
					subtitle: getString(snippet?.customUrl),
				},
			]
		: [];
	record.selectedAccountId = record.availableAccounts[0]?.id ?? null;
	record.lastError = null;
}

async function refreshYouTubeToken(record: PersistedProviderRecord): Promise<void> {
	if (!record.refreshToken) {
		return;
	}
	if (!record.expiresAtMs || record.expiresAtMs > Date.now() + REFRESH_GRACE_MS) {
		return;
	}
	ensureProviderCredentials(record, ["clientId", "clientSecret"], SOCIAL_PROVIDER_LABELS.youtube);
	const tokenPayload = (await postForm("https://oauth2.googleapis.com/token", {
		client_id: record.config.clientId ?? "",
		client_secret: record.config.clientSecret ?? "",
		refresh_token: record.refreshToken,
		grant_type: "refresh_token",
	})) as Record<string, unknown>;
	const accessToken = getString(tokenPayload.access_token);
	if (!accessToken) {
		throw new Error("Google did not return a refreshed access token.");
	}
	record.accessToken = accessToken;
	const expiresIn = getNumber(tokenPayload.expires_in);
	record.expiresAtMs = expiresIn ? Date.now() + expiresIn * 1000 : record.expiresAtMs ?? null;
}

async function connectTikTok(record: PersistedProviderRecord): Promise<void> {
	ensureProviderCredentials(record, ["clientKey", "clientSecret"], SOCIAL_PROVIDER_LABELS.tiktok);
	const state = randomUUID();
	const redirectUri = getSocialRedirectUri("tiktok");
	const authUrl = new URL("https://www.tiktok.com/v2/auth/authorize/");
	authUrl.searchParams.set("client_key", record.config.clientKey ?? "");
	authUrl.searchParams.set("redirect_uri", redirectUri);
	authUrl.searchParams.set("response_type", "code");
	authUrl.searchParams.set("scope", "user.info.basic,video.publish,video.upload");
	authUrl.searchParams.set("state", state);

	const callback = await runOAuthBrowserFlow("tiktok", authUrl.toString());
	const code = assertOAuthState(callback, state);
	const tokenPayload = (await postForm("https://open.tiktokapis.com/v2/oauth/token/", {
		client_key: record.config.clientKey ?? "",
		client_secret: record.config.clientSecret ?? "",
		code,
		grant_type: "authorization_code",
		redirect_uri: redirectUri,
	})) as Record<string, unknown>;
	const accessToken = getString(tokenPayload.access_token);
	if (!accessToken) {
		throw new Error("TikTok did not return an access token.");
	}
	record.accessToken = accessToken;
	record.refreshToken = getString(tokenPayload.refresh_token) ?? record.refreshToken;
	const expiresIn = getNumber(tokenPayload.expires_in);
	record.expiresAtMs = expiresIn ? Date.now() + expiresIn * 1000 : null;

	const creatorPayload = (await fetch("https://open.tiktokapis.com/v2/post/publish/creator_info/query/", {
		method: "POST",
		headers: {
			Authorization: `Bearer ${accessToken}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify({}),
	}).then((response) => parseResponseJson(response, "TikTok creator info query failed"))) as Record<
		string,
		unknown
	>;
	const creatorData = isRecord(creatorPayload.data) ? creatorPayload.data : creatorPayload;
	record.accountLabel =
		getString(creatorData.creator_username) ??
		getString(creatorData.display_name) ??
		getString(tokenPayload.open_id) ??
		"Connected TikTok creator";
	record.availableAccounts = [
		{
			id: getString(tokenPayload.open_id) ?? "tiktok-open-id",
			label: record.accountLabel,
			subtitle: getString(creatorData.creator_avatar_url),
		},
	];
	record.selectedAccountId = record.availableAccounts[0]?.id ?? null;
	record.tiktokPrivacyLevels = Array.isArray(creatorData.privacy_level_options)
		? creatorData.privacy_level_options
				.map((entry) => getString(entry))
				.filter((entry): entry is string => Boolean(entry))
		: [];
	record.tiktokCanDisableComment = getBoolean(creatorData.comment_disabled) ?? false;
	record.tiktokCanDisableDuet = getBoolean(creatorData.duet_disabled) ?? false;
	record.tiktokCanDisableStitch = getBoolean(creatorData.stitch_disabled) ?? false;
	record.tiktokMaxVideoDurationSec = getNumber(creatorData.max_video_post_duration_sec);
	record.lastError = null;
}

async function refreshTikTokToken(record: PersistedProviderRecord): Promise<void> {
	if (!record.refreshToken) {
		return;
	}
	if (!record.expiresAtMs || record.expiresAtMs > Date.now() + REFRESH_GRACE_MS) {
		return;
	}
	ensureProviderCredentials(record, ["clientKey", "clientSecret"], SOCIAL_PROVIDER_LABELS.tiktok);
	const tokenPayload = (await postForm("https://open.tiktokapis.com/v2/oauth/token/", {
		client_key: record.config.clientKey ?? "",
		client_secret: record.config.clientSecret ?? "",
		grant_type: "refresh_token",
		refresh_token: record.refreshToken,
	})) as Record<string, unknown>;
	const accessToken = getString(tokenPayload.access_token);
	if (!accessToken) {
		throw new Error("TikTok did not return a refreshed access token.");
	}
	record.accessToken = accessToken;
	record.refreshToken = getString(tokenPayload.refresh_token) ?? record.refreshToken;
	const expiresIn = getNumber(tokenPayload.expires_in);
	record.expiresAtMs = expiresIn ? Date.now() + expiresIn * 1000 : record.expiresAtMs ?? null;
}

async function connectInstagram(record: PersistedProviderRecord): Promise<void> {
	ensureProviderCredentials(record, ["appId", "appSecret"], SOCIAL_PROVIDER_LABELS.instagram);
	const state = randomUUID();
	const redirectUri = getSocialRedirectUri("instagram");
	const graphApiVersion = record.config.graphApiVersion ?? "v25.0";
	const authUrl = new URL(`https://www.facebook.com/${graphApiVersion}/dialog/oauth`);
	authUrl.searchParams.set("client_id", record.config.appId ?? "");
	authUrl.searchParams.set("redirect_uri", redirectUri);
	authUrl.searchParams.set("state", state);
	authUrl.searchParams.set(
		"scope",
		"pages_show_list,pages_read_engagement,instagram_basic,instagram_content_publish",
	);
	authUrl.searchParams.set("response_type", "code");

	const callback = await runOAuthBrowserFlow("instagram", authUrl.toString());
	const code = assertOAuthState(callback, state);
	const tokenPayload = (await getJson(
		`https://graph.facebook.com/${graphApiVersion}/oauth/access_token?${new URLSearchParams({
			client_id: record.config.appId ?? "",
			client_secret: record.config.appSecret ?? "",
			redirect_uri: redirectUri,
			code,
		}).toString()}`,
	)) as Record<string, unknown>;
	let accessToken = getString(tokenPayload.access_token);
	if (!accessToken) {
		throw new Error("Meta did not return an access token.");
	}
	const extendedTokenPayload = (await getJson(
		`https://graph.facebook.com/${graphApiVersion}/oauth/access_token?${new URLSearchParams({
			grant_type: "fb_exchange_token",
			client_id: record.config.appId ?? "",
			client_secret: record.config.appSecret ?? "",
			fb_exchange_token: accessToken,
		}).toString()}`,
	).catch(() => tokenPayload)) as Record<string, unknown>;
	accessToken = getString(extendedTokenPayload.access_token) ?? accessToken;
	record.accessToken = accessToken;
	const expiresIn = getNumber(extendedTokenPayload.expires_in) ?? getNumber(tokenPayload.expires_in);
	record.expiresAtMs = expiresIn ? Date.now() + expiresIn * 1000 : null;
	const accountsPayload = (await getJson(
		`https://graph.facebook.com/${graphApiVersion}/me/accounts?${new URLSearchParams({
			fields:
				"id,name,instagram_business_account{id,username,profile_picture_url},connected_instagram_account{id,username,profile_picture_url}",
			access_token: accessToken,
		}).toString()}`,
	)) as Record<string, unknown>;
	const accountItems = Array.isArray(accountsPayload.data) ? accountsPayload.data : [];
	const instagramAccounts: SocialConnectedAccount[] = [];
	for (const item of accountItems) {
		if (!isRecord(item)) continue;
		const pageName = getString(item.name);
		const instagramAccount =
			(isRecord(item.instagram_business_account) && item.instagram_business_account) ||
			(isRecord(item.connected_instagram_account) && item.connected_instagram_account) ||
			null;
		if (!instagramAccount) continue;
		const instagramId = getString(instagramAccount.id);
		if (!instagramId) continue;
		const username = getString(instagramAccount.username) ?? pageName ?? "Instagram account";
		instagramAccounts.push({
			id: instagramId,
			label: username.startsWith("@") ? username : `@${username}`,
			subtitle: pageName ? `Page: ${pageName}` : null,
		});
	}
	record.availableAccounts = instagramAccounts;
	record.selectedAccountId = instagramAccounts[0]?.id ?? null;
	record.accountLabel = instagramAccounts[0]?.label ?? "Connected Instagram account";
	record.lastError = null;
}

async function connectVk(record: PersistedProviderRecord): Promise<void> {
	ensureProviderCredentials(record, ["clientId", "clientSecret"], SOCIAL_PROVIDER_LABELS.vk);
	const state = randomUUID();
	const redirectUri = getSocialRedirectUri("vk");
	const apiVersion = record.config.apiVersion ?? "5.131";
	const authUrl = new URL("https://oauth.vk.ru/authorize");
	authUrl.searchParams.set("client_id", record.config.clientId ?? "");
	authUrl.searchParams.set("display", "page");
	authUrl.searchParams.set("redirect_uri", redirectUri);
	authUrl.searchParams.set("scope", "video");
	authUrl.searchParams.set("response_type", "code");
	authUrl.searchParams.set("v", apiVersion);
	authUrl.searchParams.set("state", state);

	const callback = await runOAuthBrowserFlow("vk", authUrl.toString());
	const code = assertOAuthState(callback, state);
	const tokenPayload = (await getJson(
		`https://oauth.vk.ru/access_token?${new URLSearchParams({
			client_id: record.config.clientId ?? "",
			client_secret: record.config.clientSecret ?? "",
			redirect_uri: redirectUri,
			code,
		}).toString()}`,
	)) as Record<string, unknown>;
	const accessToken = getString(tokenPayload.access_token);
	if (!accessToken) {
		throw new Error("VK did not return an access token.");
	}
	record.accessToken = accessToken;
	const expiresIn = getNumber(tokenPayload.expires_in);
	record.expiresAtMs = expiresIn ? Date.now() + expiresIn * 1000 : null;
	const userInfoPayload = (await getJson(
		`https://api.vk.com/method/users.get?${new URLSearchParams({
			access_token: accessToken,
			v: apiVersion,
		}).toString()}`,
	)) as Record<string, unknown>;
	const responseItems = Array.isArray(userInfoPayload.response) ? userInfoPayload.response : [];
	const firstUser = responseItems.find(isRecord);
	const firstName = getString(firstUser?.first_name) ?? "";
	const lastName = getString(firstUser?.last_name) ?? "";
	record.accountLabel = [firstName, lastName].filter(Boolean).join(" ") || "Connected VK profile";
	record.availableAccounts = [
		{
			id: getString(tokenPayload.user_id) ?? "vk-user",
			label: record.accountLabel,
			subtitle: getString(tokenPayload.email),
		},
	];
	record.selectedAccountId = record.availableAccounts[0]?.id ?? null;
	record.lastError = null;
}

async function ensureValidAccessToken(
	providerId: SocialProviderId,
	record: PersistedProviderRecord,
): Promise<string> {
	switch (providerId) {
		case "youtube":
			await refreshYouTubeToken(record);
			break;
		case "tiktok":
			await refreshTikTokToken(record);
			break;
		case "instagram":
		case "vk":
			if (record.expiresAtMs && record.expiresAtMs <= Date.now() + REFRESH_GRACE_MS) {
				throw new Error(`${SOCIAL_PROVIDER_LABELS[providerId]} token expired. Reconnect the account.`);
			}
			break;
	}
	return getBearerTokenOrThrow(record, SOCIAL_PROVIDER_LABELS[providerId]);
}

async function sleep(ms: number): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, ms));
}

async function runPublishOperation<T>(
	result: SocialPublishProviderResult,
	stage: SocialPublishStage,
	message: string,
	action: (attempt: number) => Promise<T>,
	maxAttempts = 3,
): Promise<T> {
	let attempt = 0;
	while (attempt < maxAttempts) {
		attempt += 1;
		pushPublishLog(
			result,
			stage,
			attempt === 1 ? message : `${message} (attempt ${attempt}/${maxAttempts}).`,
			attempt,
		);
		try {
			return await action(attempt);
		} catch (error) {
			const normalizedError = normalizePublishError(error);
			if (!normalizedError.retryable || attempt >= maxAttempts) {
				throw normalizedError;
			}
			const retryDelayMs = getRetryDelayMs(attempt);
			pushPublishLog(
				result,
				"retrying",
				`${normalizedError.message} Retrying in ${Math.ceil(retryDelayMs / 1000)}s.`,
				attempt,
			);
			await sleep(retryDelayMs);
		}
	}
	throw new SocialPublishError("Publish operation exhausted retries.");
}

async function publishToYouTube(
	record: PersistedProviderRecord,
	request: SocialPublishRequest,
	upload: UploadPayload,
	result: SocialPublishProviderResult,
): Promise<SocialPublishProviderResult> {
	const accessToken = await runPublishOperation(
		result,
		"auth",
		"Checking YouTube access token.",
		async () => await ensureValidAccessToken("youtube", record),
		2,
	);
	const initResponse = await runPublishOperation(
		result,
		"preparing",
		"Opening a YouTube resumable upload session.",
		async () => {
			let response: Response;
			try {
				response = await fetch(
					"https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
					{
						method: "POST",
						headers: {
							Authorization: `Bearer ${accessToken}`,
							"Content-Type": "application/json; charset=utf-8",
							"X-Upload-Content-Length": String(upload.size),
							"X-Upload-Content-Type": upload.mimeType,
						},
						body: JSON.stringify({
							snippet: {
								title:
									request.title.trim() ||
									path.basename(request.filePath, path.extname(request.filePath)),
								description: buildCaptionWithHashtags(request.description, request.hashtags),
								tags: getYouTubeTags(request.hashtags),
							},
							status: {
								privacyStatus: request.youtubePrivacyStatus satisfies YouTubePrivacyStatus,
								selfDeclaredMadeForKids: false,
								madeForKids: false,
							},
						}),
					},
				);
			} catch (error) {
				throw normalizePublishError(error);
			}
			if (!response.ok) {
				await parseResponseJson(response, "YouTube upload session init failed");
			}
			return response;
		},
	);
	const uploadUrl = initResponse.headers.get("location");
	if (!uploadUrl) {
		throw new SocialPublishError("YouTube did not return a resumable upload URL.");
	}
	const uploadPayload = (await runPublishOperation(
		result,
		"uploading",
		"Uploading the MP4 to YouTube.",
		async () => {
			let uploadResponse: Response;
			try {
				uploadResponse = await fetch(uploadUrl, {
					method: "PUT",
					headers: {
						"Content-Type": upload.mimeType,
						"Content-Length": String(upload.size),
					},
					body: await getUploadBlob(upload),
				});
			} catch (error) {
				throw normalizePublishError(error);
			}
			return (await parseResponseJson(
				uploadResponse,
				"YouTube upload failed",
			)) as Record<string, unknown>;
		},
	)) as Record<string, unknown>;
	const videoId = getString(uploadPayload.id);
	return finalizePublishSuccess(
		result,
		"Uploaded to YouTube.",
		videoId ? `https://www.youtube.com/watch?v=${videoId}` : null,
	);
}

async function publishToTikTok(
	record: PersistedProviderRecord,
	request: SocialPublishRequest,
	upload: UploadPayload,
	result: SocialPublishProviderResult,
): Promise<SocialPublishProviderResult> {
	const accessToken = await runPublishOperation(
		result,
		"auth",
		"Checking TikTok access token.",
		async () => await ensureValidAccessToken("tiktok", record),
		2,
	);
	const privacyLevels = record.tiktokPrivacyLevels ?? [];
	const privacyLevel =
		privacyLevels.includes(request.tiktokPrivacyLevel)
			? request.tiktokPrivacyLevel
			: privacyLevels[0] ?? request.tiktokPrivacyLevel ?? "SELF_ONLY";
	const initPayload = {
		post_info: {
			title: getCaptionTitle(request.title, request.description, request.hashtags),
			privacy_level: privacyLevel,
			disable_comment: request.tiktokDisableComment,
			disable_duet: request.tiktokDisableDuet,
			disable_stitch: request.tiktokDisableStitch,
			video_cover_timestamp_ms: 0,
			brand_content_toggle: false,
			brand_organic_toggle: false,
		},
		source_info: {
			source: "FILE_UPLOAD",
			video_size: upload.size,
			chunk_size: upload.size,
			total_chunk_count: 1,
		},
	};
	const initResponse = (await runPublishOperation(
		result,
		"preparing",
		"Creating the TikTok publish job.",
		async () => {
			let response: Response;
			try {
				response = await fetch("https://open.tiktokapis.com/v2/post/publish/video/init/", {
					method: "POST",
					headers: {
						Authorization: `Bearer ${accessToken}`,
						"Content-Type": "application/json",
					},
					body: JSON.stringify(initPayload),
				});
			} catch (error) {
				throw normalizePublishError(error);
			}
			return (await parseResponseJson(
				response,
				"TikTok upload init failed",
			)) as Record<string, unknown>;
		},
	)) as Record<string, unknown>;
	const initData = isRecord(initResponse.data) ? initResponse.data : initResponse;
	const uploadUrl = getString(initData.upload_url);
	const publishId = getString(initData.publish_id);
	if (!uploadUrl) {
		throw new SocialPublishError("TikTok did not return an upload URL.");
	}
	await runPublishOperation(
		result,
		"uploading",
		"Uploading the MP4 to TikTok.",
		async () => {
			let uploadResponse: Response;
			try {
				uploadResponse = await fetch(uploadUrl, {
					method: "PUT",
					headers: {
						"Content-Type": upload.mimeType,
						"Content-Length": String(upload.size),
					},
					body: await getUploadBlob(upload),
				});
			} catch (error) {
				throw normalizePublishError(error);
			}
			if (!uploadResponse.ok) {
				await parseResponseJson(uploadResponse, "TikTok binary upload failed");
			}
		},
	);
	pushPublishLog(
		result,
		"publishing",
		publishId
			? `TikTok accepted the upload and queued publish ${publishId}.`
			: "TikTok accepted the upload and queued publishing.",
		result.attemptCount || 1,
	);
	return finalizePublishSuccess(
		result,
		publishId
			? `TikTok accepted the upload and queued publish ${publishId}.`
			: "TikTok accepted the upload.",
		null,
	);
}

async function publishToInstagram(
	record: PersistedProviderRecord,
	request: SocialPublishRequest,
	upload: UploadPayload,
	result: SocialPublishProviderResult,
): Promise<SocialPublishProviderResult> {
	const accessToken = await runPublishOperation(
		result,
		"auth",
		"Checking Instagram access token.",
		async () => await ensureValidAccessToken("instagram", record),
		2,
	);
	const graphApiVersion = record.config.graphApiVersion ?? "v25.0";
	const instagramUserId = record.selectedAccountId ?? record.availableAccounts?.[0]?.id;
	if (!instagramUserId) {
		throw new SocialPublishError("No Instagram professional account is selected.");
	}
	const createResponse = (await runPublishOperation(
		result,
		"preparing",
		"Creating the Instagram Reels upload container.",
		async () =>
			(await postForm(`https://graph.facebook.com/${graphApiVersion}/${instagramUserId}/media`, {
				media_type: "REELS",
				upload_type: "resumable",
				caption: getCaptionTitle(request.title, request.description, request.hashtags),
				access_token: accessToken,
			})) as Record<string, unknown>,
	)) as Record<string, unknown>;
	const containerId = getString(createResponse.id);
	const uploadUrl = getString(createResponse.uri);
	if (!containerId || !uploadUrl) {
		throw new SocialPublishError("Instagram did not return a resumable reel container.");
	}
	await runPublishOperation(
		result,
		"uploading",
		"Uploading the MP4 to Instagram.",
		async () => {
			let uploadResponse: Response;
			try {
				uploadResponse = await fetch(uploadUrl, {
					method: "POST",
					headers: {
						Authorization: `OAuth ${accessToken}`,
						offset: "0",
						file_size: String(upload.size),
						"Content-Type": upload.mimeType,
					},
					body: await getUploadBlob(upload),
				});
			} catch (error) {
				throw normalizePublishError(error);
			}
			if (!uploadResponse.ok) {
				await parseResponseJson(uploadResponse, "Instagram binary upload failed");
			}
		},
	);
	for (let attempt = 0; attempt < 30; attempt += 1) {
		if (attempt === 0 || attempt === 4 || attempt === 9 || attempt === 19 || attempt === 29) {
			pushPublishLog(
				result,
				"processing",
				`Instagram is processing the reel container (${attempt + 1}/30).`,
				result.attemptCount || 1,
			);
		}
		const statusPayload = (await runPublishOperation(
			result,
			"processing",
			"Checking Instagram reel processing status.",
			async () =>
				(await getJson(
					`https://graph.facebook.com/${graphApiVersion}/${containerId}?${new URLSearchParams({
						fields: "status_code,status",
						access_token: accessToken,
					}).toString()}`,
				)) as Record<string, unknown>,
			2,
		)) as Record<string, unknown>;
		const statusCode = getString(statusPayload.status_code) ?? getString(statusPayload.status);
		if (statusCode === "FINISHED") {
			break;
		}
		if (statusCode === "ERROR" || statusCode === "EXPIRED") {
			throw new SocialPublishError(`Instagram reported upload status ${statusCode}.`);
		}
		await sleep(2000);
		if (attempt === 29) {
			throw new SocialPublishError(
				"Instagram did not finish processing the reel container in time.",
				{ retryable: true },
			);
		}
	}
	const publishPayload = (await runPublishOperation(
		result,
		"publishing",
		"Publishing the Instagram Reel.",
		async () =>
			(await postForm(
				`https://graph.facebook.com/${graphApiVersion}/${instagramUserId}/media_publish`,
				{
					creation_id: containerId,
					access_token: accessToken,
				},
			)) as Record<string, unknown>,
	)) as Record<string, unknown>;
	const mediaId = getString(publishPayload.id);
	let permalink: string | null = null;
	if (mediaId) {
		const mediaPayload = (await getJson(
			`https://graph.facebook.com/${graphApiVersion}/${mediaId}?${new URLSearchParams({
				fields: "permalink",
				access_token: accessToken,
			}).toString()}`,
		).catch(() => null)) as Record<string, unknown> | null;
		permalink = mediaPayload ? getString(mediaPayload.permalink) : null;
	}
	return finalizePublishSuccess(result, "Published to Instagram Reels.", permalink);
}

async function publishToVk(
	record: PersistedProviderRecord,
	request: SocialPublishRequest,
	upload: UploadPayload,
	result: SocialPublishProviderResult,
): Promise<SocialPublishProviderResult> {
	const accessToken = await runPublishOperation(
		result,
		"auth",
		"Checking VK access token.",
		async () => await ensureValidAccessToken("vk", record),
		2,
	);
	const apiVersion = record.config.apiVersion ?? "5.131";
	const savePayload = (await runPublishOperation(
		result,
		"preparing",
		"Requesting a VK upload slot.",
		async () =>
			(await postForm("https://api.vk.com/method/video.save", {
				access_token: accessToken,
				v: apiVersion,
				name:
					request.title.trim() || path.basename(request.filePath, path.extname(request.filePath)),
				description: buildCaptionWithHashtags(request.description, request.hashtags),
				is_private: request.vkIsPrivate ? "1" : "0",
				wallpost: request.vkWallpost ? "1" : "0",
			})) as Record<string, unknown>,
	)) as Record<string, unknown>;
	if (isRecord(savePayload.error)) {
		throw new SocialPublishError(buildErrorMessage(savePayload, "VK video.save failed"), {
			platformCode: getErrorCode(savePayload),
		});
	}
	const responseRecord = isRecord(savePayload.response) ? savePayload.response : null;
	const uploadUrl = getString(responseRecord?.upload_url);
	const ownerId = getString(responseRecord?.owner_id) ?? getString(responseRecord?.vkOwnerId);
	const videoId = getString(responseRecord?.video_id) ?? getString(responseRecord?.vkVideoId);
	if (!uploadUrl) {
		throw new SocialPublishError("VK did not return an upload URL from video.save.");
	}
	await runPublishOperation(
		result,
		"uploading",
		"Uploading the MP4 to VK.",
		async () => {
			const formData = new FormData();
			formData.set(
				"video_file",
				await getUploadBlob(upload),
				upload.fileName,
			);
			let uploadResponse: Response;
			try {
				uploadResponse = await fetch(uploadUrl.replace(/\\\//g, "/"), {
					method: "POST",
					body: formData,
				});
			} catch (error) {
				throw normalizePublishError(error);
			}
			if (!uploadResponse.ok) {
				await parseResponseJson(uploadResponse, "VK binary upload failed");
			}
		},
	);
	return finalizePublishSuccess(
		result,
		"Uploaded to VK.",
		ownerId && videoId ? `https://vk.com/video${ownerId}_${videoId}` : null,
	);
}

export async function getSocialPublishingState(): Promise<SocialPublishingState> {
	return buildSocialPublishingState(await loadSocialStore());
}

export async function saveSocialProviderConfig(
	providerId: SocialProviderId,
	config: SocialProviderConfigRecord,
): Promise<SocialMutationResult> {
	const store = await loadSocialStore();
	const record = ensureProviderRecord(store, providerId);
	record.config = {
		...getDefaultSocialProviderConfig(providerId),
		...normalizeSocialProviderConfig(config),
	};
	record.lastError = null;
	await saveSocialStore(store);
	return successMutationResult(store, `${SOCIAL_PROVIDER_LABELS[providerId]} credentials saved.`);
}

export async function connectSocialProvider(
	providerId: SocialProviderId,
): Promise<SocialMutationResult> {
	const store = await loadSocialStore();
	const record = ensureProviderRecord(store, providerId);
	try {
		switch (providerId) {
			case "youtube":
				await connectYouTube(record);
				break;
			case "tiktok":
				await connectTikTok(record);
				break;
			case "instagram":
				await connectInstagram(record);
				break;
			case "vk":
				await connectVk(record);
				break;
		}
		await saveSocialStore(store);
		return successMutationResult(store, `${SOCIAL_PROVIDER_LABELS[providerId]} connected.`);
	} catch (error) {
		record.lastError = error instanceof Error ? error.message : String(error);
		await saveSocialStore(store);
		return failureMutationResult(store, record.lastError);
	}
}

export async function disconnectSocialProvider(
	providerId: SocialProviderId,
): Promise<SocialMutationResult> {
	const store = await loadSocialStore();
	const record = ensureProviderRecord(store, providerId);
	record.accessToken = undefined;
	record.refreshToken = undefined;
	record.expiresAtMs = null;
	record.accountLabel = null;
	record.availableAccounts = [];
	record.selectedAccountId = null;
	record.lastError = null;
	if (providerId === "tiktok") {
		record.tiktokPrivacyLevels = [];
		record.tiktokCanDisableComment = false;
		record.tiktokCanDisableDuet = false;
		record.tiktokCanDisableStitch = false;
		record.tiktokMaxVideoDurationSec = null;
	}
	await saveSocialStore(store);
	return successMutationResult(store, `${SOCIAL_PROVIDER_LABELS[providerId]} disconnected.`);
}

export async function selectSocialProviderAccount(
	providerId: SocialProviderId,
	accountId: string,
): Promise<SocialMutationResult> {
	const store = await loadSocialStore();
	const record = ensureProviderRecord(store, providerId);
	const account = record.availableAccounts?.find((entry) => entry.id === accountId) ?? null;
	if (!account) {
		return failureMutationResult(
			store,
			`The selected ${SOCIAL_PROVIDER_LABELS[providerId]} account is not available anymore.`,
		);
	}
	record.selectedAccountId = account.id;
	record.accountLabel = account.label;
	record.lastError = null;
	await saveSocialStore(store);
	return successMutationResult(store, `${SOCIAL_PROVIDER_LABELS[providerId]} account updated.`);
}

export async function publishSocialExport(
	request: SocialPublishRequest,
): Promise<SocialPublishBatchResult> {
	const store = await loadSocialStore();
	const filePath = request.filePath.trim();
	const fileStats = await fs.stat(filePath);
	if (!fileStats.isFile()) {
		throw new SocialPublishError("The selected export is no longer available on disk.");
	}
	const upload: UploadPayload = {
		filePath,
		size: fileStats.size,
		fileName: path.basename(filePath),
		mimeType: "video/mp4",
	};
	const normalizedRequest: SocialPublishRequest = {
		...request,
		filePath,
		title: request.title.trim(),
		description: request.description.trim(),
		hashtags: normalizeHashtags(request.hashtags),
		providers: request.providers.filter(
			(providerId, index, array) => array.indexOf(providerId) === index,
		),
	};
	const results: SocialPublishProviderResult[] = [];
	for (const providerId of normalizedRequest.providers) {
		const record = ensureProviderRecord(store, providerId);
		const result = createEmptyPublishResult(providerId);
		try {
			switch (providerId) {
				case "youtube":
					await publishToYouTube(record, normalizedRequest, upload, result);
					break;
				case "tiktok":
					await publishToTikTok(record, normalizedRequest, upload, result);
					break;
				case "instagram":
					await publishToInstagram(record, normalizedRequest, upload, result);
					break;
				case "vk":
					await publishToVk(record, normalizedRequest, upload, result);
					break;
			}
			record.lastError = null;
			results.push(result);
		} catch (error) {
			const finalizedResult = finalizePublishFailure(result, providerId, error);
			record.lastError = finalizedResult.error ?? null;
			results.push(finalizedResult);
		}
	}
	await saveSocialStore(store);
	return {
		success: results.every((result) => result.success),
		results,
	};
}
