import { AlertCircle, CheckCircle2, Loader2, RefreshCw, UploadCloud, Unplug } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	getSocialProviderCredentialHints,
	isSocialPublishableFile,
	SOCIAL_PUBLISH_STAGE_LABELS,
	SOCIAL_PROVIDER_IDS,
	SOCIAL_PROVIDER_LABELS,
	type SocialProviderConfigRecord,
	type SocialProviderId,
	type SocialPublishBatchResult,
	type SocialPublishLogEntry,
	type SocialPublishingState,
	type YouTubePrivacyStatus,
} from "@/lib/socialPublishing";

interface SocialPublishPanelProps {
	exportedFilePath?: string | null;
}

type ProviderSelectionState = Record<SocialProviderId, boolean>;
type ProviderDraftConfigState = Record<SocialProviderId, SocialProviderConfigRecord>;

const DEFAULT_PROVIDER_SELECTION: ProviderSelectionState = {
	youtube: true,
	tiktok: true,
	instagram: true,
	vk: true,
};

const DEFAULT_DRAFT_CONFIGS: ProviderDraftConfigState = {
	youtube: {},
	tiktok: {},
	instagram: { graphApiVersion: "v25.0" },
	vk: { apiVersion: "5.131" },
};

const DEFAULT_TIKTOK_PRIVACY_LEVELS = ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "SELF_ONLY"];

function formatPublishLogTime(entry: SocialPublishLogEntry): string {
	return new Date(entry.timestampMs).toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
}

export function SocialPublishPanel({ exportedFilePath = null }: SocialPublishPanelProps) {
	const [socialState, setSocialState] = useState<SocialPublishingState | null>(null);
	const [draftConfigs, setDraftConfigs] = useState<ProviderDraftConfigState>(DEFAULT_DRAFT_CONFIGS);
	const [selectedProviders, setSelectedProviders] =
		useState<ProviderSelectionState>(DEFAULT_PROVIDER_SELECTION);
	const [title, setTitle] = useState("");
	const [description, setDescription] = useState("");
	const [hashtagsText, setHashtagsText] = useState("");
	const [youtubePrivacyStatus, setYoutubePrivacyStatus] =
		useState<YouTubePrivacyStatus>("private");
	const [tiktokPrivacyLevel, setTikTokPrivacyLevel] = useState("SELF_ONLY");
	const [tiktokDisableComment, setTikTokDisableComment] = useState(false);
	const [tiktokDisableDuet, setTikTokDisableDuet] = useState(false);
	const [tiktokDisableStitch, setTikTokDisableStitch] = useState(false);
	const [vkIsPrivate, setVkIsPrivate] = useState(false);
	const [vkWallpost, setVkWallpost] = useState(true);
	const [savingProviderId, setSavingProviderId] = useState<SocialProviderId | null>(null);
	const [connectingProviderId, setConnectingProviderId] = useState<SocialProviderId | null>(null);
	const [disconnectingProviderId, setDisconnectingProviderId] =
		useState<SocialProviderId | null>(null);
	const [selectingAccountProviderId, setSelectingAccountProviderId] =
		useState<SocialProviderId | null>(null);
	const [isPublishing, setIsPublishing] = useState(false);
	const [publishResult, setPublishResult] = useState<SocialPublishBatchResult | null>(null);

	const publishableFilePath = isSocialPublishableFile(exportedFilePath) ? exportedFilePath : null;

	const loadSocialState = useCallback(async () => {
		const nextState = await window.electronAPI.getSocialPublishingState();
		setSocialState(nextState);
		setDraftConfigs({
			youtube: nextState.providers.youtube.config,
			tiktok: nextState.providers.tiktok.config,
			instagram: nextState.providers.instagram.config,
			vk: nextState.providers.vk.config,
		});
	}, []);

	useEffect(() => {
		void loadSocialState();
	}, [loadSocialState]);

	useEffect(() => {
		if (!publishableFilePath || title.trim()) {
			return;
		}
		const pieces = publishableFilePath.split(/[\\/]/);
		const fileName = pieces[pieces.length - 1] ?? "Export";
		const sanitized = fileName.replace(/\.mp4$/i, "").replace(/[-_]+/g, " ").trim();
		if (sanitized) {
			setTitle(sanitized);
		}
	}, [publishableFilePath, title]);

	const connectedProviders = useMemo(() => {
		if (!socialState) return [];
		return SOCIAL_PROVIDER_IDS.filter((providerId) => socialState.providers[providerId].connected);
	}, [socialState]);

	const selectedConnectedProviders = useMemo(() => {
		if (!socialState) return [];
		return SOCIAL_PROVIDER_IDS.filter(
			(providerId) => socialState.providers[providerId].connected && selectedProviders[providerId],
		);
	}, [selectedProviders, socialState]);

	const failedPublishResults = useMemo(
		() => publishResult?.results.filter((result) => !result.success) ?? [],
		[publishResult],
	);

	const effectiveTikTokPrivacyLevels =
		socialState?.providers.tiktok.tiktokPrivacyLevels.length
			? socialState.providers.tiktok.tiktokPrivacyLevels
			: DEFAULT_TIKTOK_PRIVACY_LEVELS;

	useEffect(() => {
		if (!effectiveTikTokPrivacyLevels.includes(tiktokPrivacyLevel)) {
			setTikTokPrivacyLevel(effectiveTikTokPrivacyLevels[0] ?? "SELF_ONLY");
		}
	}, [effectiveTikTokPrivacyLevels, tiktokPrivacyLevel]);

	const handleProviderDraftChange = useCallback(
		(providerId: SocialProviderId, key: keyof SocialProviderConfigRecord, value: string) => {
			setDraftConfigs((current) => ({
				...current,
				[providerId]: {
					...current[providerId],
					[key]: value,
				},
			}));
		},
		[],
	);

	const handleSaveProviderConfig = useCallback(async (providerId: SocialProviderId) => {
		setSavingProviderId(providerId);
		try {
			const result = await window.electronAPI.saveSocialProviderConfig(
				providerId,
				draftConfigs[providerId],
			);
			setSocialState(result.state);
			if (result.success) {
				toast.success(result.message ?? `${SOCIAL_PROVIDER_LABELS[providerId]} credentials saved.`);
			} else {
				toast.error(result.error ?? `Failed to save ${SOCIAL_PROVIDER_LABELS[providerId]} credentials.`);
			}
			return result;
		} finally {
			setSavingProviderId(null);
		}
	}, [draftConfigs]);

	const handleConnectProvider = useCallback(async (providerId: SocialProviderId) => {
		const saveResult = await handleSaveProviderConfig(providerId);
		if (!saveResult?.success) {
			return;
		}
		setConnectingProviderId(providerId);
		try {
			const result = await window.electronAPI.connectSocialProvider(providerId);
			setSocialState(result.state);
			if (result.success) {
				toast.success(result.message ?? `${SOCIAL_PROVIDER_LABELS[providerId]} connected.`);
			} else {
				toast.error(result.error ?? `Failed to connect ${SOCIAL_PROVIDER_LABELS[providerId]}.`);
			}
		} finally {
			setConnectingProviderId(null);
		}
	}, [handleSaveProviderConfig]);

	const handleDisconnectProvider = useCallback(async (providerId: SocialProviderId) => {
		setDisconnectingProviderId(providerId);
		try {
			const result = await window.electronAPI.disconnectSocialProvider(providerId);
			setSocialState(result.state);
			if (result.success) {
				toast.success(result.message ?? `${SOCIAL_PROVIDER_LABELS[providerId]} disconnected.`);
			} else {
				toast.error(result.error ?? `Failed to disconnect ${SOCIAL_PROVIDER_LABELS[providerId]}.`);
			}
		} finally {
			setDisconnectingProviderId(null);
		}
	}, []);

	const handleSelectAccount = useCallback(async (providerId: SocialProviderId, accountId: string) => {
		setSelectingAccountProviderId(providerId);
		try {
			const result = await window.electronAPI.selectSocialProviderAccount(providerId, accountId);
			setSocialState(result.state);
			if (!result.success) {
				toast.error(result.error ?? `Failed to switch ${SOCIAL_PROVIDER_LABELS[providerId]} account.`);
			}
		} finally {
			setSelectingAccountProviderId(null);
		}
	}, []);

	const runPublish = useCallback(async (providers: SocialProviderId[]) => {
		if (!publishableFilePath) {
			toast.error("Save an MP4 export first. Social publishing starts from the saved MP4 file.");
			return;
		}
		if (providers.length === 0) {
			toast.error("Connect at least one account and enable it for Publish everywhere.");
			return;
		}
		setIsPublishing(true);
		setPublishResult(null);
		try {
			const result = await window.electronAPI.publishSocialExport({
				filePath: publishableFilePath,
				providers,
				title,
				description,
				hashtags: hashtagsText.split(/[\s,]+/).filter(Boolean),
				youtubePrivacyStatus,
				tiktokPrivacyLevel,
				tiktokDisableComment,
				tiktokDisableDuet,
				tiktokDisableStitch,
				vkIsPrivate,
				vkWallpost,
			});
			setPublishResult(result);
			if (result.success) {
				toast.success("Publishing requests were sent to every selected platform.");
			} else {
				toast.error("Some platforms rejected the publish request. Check the per-platform status below.");
			}
			await loadSocialState();
		} finally {
			setIsPublishing(false);
		}
	}, [
		description,
		hashtagsText,
		loadSocialState,
		publishableFilePath,
		tiktokDisableComment,
		tiktokDisableDuet,
		tiktokDisableStitch,
		tiktokPrivacyLevel,
		title,
		vkIsPrivate,
		vkWallpost,
		youtubePrivacyStatus,
	]);

	const handlePublish = useCallback(async () => {
		await runPublish(selectedConnectedProviders);
	}, [runPublish, selectedConnectedProviders]);

	const handleRetryFailed = useCallback(async () => {
		const retryProviders = failedPublishResults.map((result) => result.providerId);
		if (retryProviders.length === 0) {
			toast.error("There are no failed platforms to retry.");
			return;
		}
		await runPublish(retryProviders);
	}, [failedPublishResults, runPublish]);

	if (!socialState) {
		return (
			<div className="mb-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-4 text-[11px] text-slate-400">
				<Loader2 className="mr-2 inline-block h-3.5 w-3.5 animate-spin" />
				Loading social publishing…
			</div>
		);
	}

	return (
		<div className="mb-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
			<div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-300">
				Publish Everywhere
			</div>
			<div className="mt-1 text-[11px] text-slate-400">
				Connect your accounts once, then push the saved MP4 to YouTube Shorts, TikTok, Instagram Reels, and VK at the same time.
			</div>

			{!publishableFilePath && (
				<div className="mt-3 rounded-lg border border-amber-300/15 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-100/80">
					Social publishing is enabled only for a saved MP4 export. Export and save an MP4 first.
				</div>
			)}

			<div className="mt-3 space-y-3">
				{SOCIAL_PROVIDER_IDS.map((providerId) => {
					const provider = socialState.providers[providerId];
					return (
						<div key={providerId} className="rounded-lg border border-white/8 bg-black/20 p-3">
							<div className="flex items-center justify-between gap-3">
								<label className="flex items-center gap-2 text-[11px] font-medium text-slate-100">
									<input
										type="checkbox"
										checked={selectedProviders[providerId]}
										onChange={(event) =>
											setSelectedProviders((current) => ({
												...current,
												[providerId]: event.target.checked,
											}))
										}
										className="h-3.5 w-3.5 rounded border-white/15 bg-transparent"
									/>
									{SOCIAL_PROVIDER_LABELS[providerId]}
								</label>
								<div className="text-[10px] text-slate-500">
									{provider.connected ? `Connected: ${provider.accountLabel ?? "account"}` : "Not connected"}
								</div>
							</div>

							<div className="mt-3 grid gap-2">
								{getSocialProviderCredentialHints(providerId).map((field) => (
									<label key={field.key} className="grid gap-1 text-[10px] text-slate-400">
										<span>{field.label}</span>
										<input
											value={draftConfigs[providerId][field.key] ?? ""}
											onChange={(event) =>
												handleProviderDraftChange(providerId, field.key, event.target.value)
											}
											placeholder={field.placeholder}
											className="h-9 rounded-md border border-white/10 bg-white/5 px-3 text-[11px] text-slate-100 outline-none transition focus:border-emerald-300/40 focus:bg-white/[0.07]"
										/>
									</label>
								))}
							</div>

							<div className="mt-2 rounded-md border border-white/5 bg-white/[0.03] px-3 py-2 text-[10px] text-slate-400">
								<div className="font-medium text-slate-300">Redirect URI</div>
								<div className="mt-1 break-all font-mono text-[10px] text-slate-400">{provider.redirectUri}</div>
								<div className="mt-2 text-[10px] text-slate-500">
									Authorize in browser uses the saved app credentials, opens the provider login page, and returns to OpenScreen automatically after approval.
								</div>
							</div>

							{provider.availableAccounts.length > 1 && (
								<label className="mt-2 grid gap-1 text-[10px] text-slate-400">
									<span>Account</span>
									<select
										value={provider.selectedAccountId ?? ""}
										onChange={(event) => void handleSelectAccount(providerId, event.target.value)}
										disabled={selectingAccountProviderId === providerId}
										className="h-9 rounded-md border border-white/10 bg-white/5 px-3 text-[11px] text-slate-100 outline-none"
									>
										{provider.availableAccounts.map((account) => (
											<option key={account.id} value={account.id} className="bg-[#09090b] text-slate-100">
												{account.label}
											</option>
										))}
									</select>
								</label>
							)}

							<div className="mt-2 space-y-2">
								{provider.connectionNote && <div className="text-[10px] text-slate-500">{provider.connectionNote}</div>}
								{provider.externalBlocker && (
									<div className="rounded-md border border-amber-300/15 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-100/85">
										{provider.externalBlocker}
									</div>
								)}
								{provider.lastError && (
									<div className="rounded-md border border-red-300/15 bg-red-500/10 px-3 py-2 text-[10px] text-red-100/85">
										{provider.lastError}
									</div>
								)}
							</div>

							<div className="mt-3 flex flex-wrap gap-2">
								<Button
									type="button"
									onClick={() => void handleConnectProvider(providerId)}
									disabled={connectingProviderId === providerId || savingProviderId === providerId}
									className="h-8 bg-[#34B27B] px-3 text-[10px] text-white hover:bg-[#34B27B]/90"
								>
									{connectingProviderId === providerId || savingProviderId === providerId ? (
										<Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
									) : (
										<CheckCircle2 className="mr-2 h-3.5 w-3.5" />
									)}
									{provider.connected ? "Re-authorize in browser" : "Authorize in browser"}
								</Button>
								<Button
									type="button"
									variant="outline"
									onClick={() => void handleSaveProviderConfig(providerId)}
									disabled={savingProviderId === providerId || connectingProviderId === providerId}
									className="h-8 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:bg-white/10"
								>
									{savingProviderId === providerId ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null}
									Save app setup
								</Button>
								{provider.connected && (
									<Button
										type="button"
										variant="outline"
										onClick={() => void handleDisconnectProvider(providerId)}
										disabled={disconnectingProviderId === providerId}
										className="h-8 border-red-300/20 bg-red-500/10 px-3 text-[10px] text-red-100 hover:bg-red-500/15"
									>
										{disconnectingProviderId === providerId ? (
											<Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
										) : (
											<Unplug className="mr-2 h-3.5 w-3.5" />
										)}
										Disconnect
									</Button>
								)}
							</div>
						</div>
					);
				})}
			</div>

			<div className="mt-4 space-y-3 rounded-lg border border-white/8 bg-black/20 p-3">
				<div className="text-[11px] font-semibold text-slate-200">Publish metadata</div>
				<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Title" className="h-9 w-full rounded-md border border-white/10 bg-white/5 px-3 text-[11px] text-slate-100 outline-none transition focus:border-emerald-300/40 focus:bg-white/[0.07]" />
				<textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Description / caption" rows={4} className="w-full rounded-md border border-white/10 bg-white/5 px-3 py-2 text-[11px] text-slate-100 outline-none transition focus:border-emerald-300/40 focus:bg-white/[0.07]" />
				<input value={hashtagsText} onChange={(event) => setHashtagsText(event.target.value)} placeholder="#tutorial #productivity" className="h-9 w-full rounded-md border border-white/10 bg-white/5 px-3 text-[11px] text-slate-100 outline-none transition focus:border-emerald-300/40 focus:bg-white/[0.07]" />

				<div className="grid gap-3 md:grid-cols-2">
					<label className="grid gap-1 text-[10px] text-slate-400">
						<span>YouTube privacy</span>
						<select value={youtubePrivacyStatus} onChange={(event) => setYoutubePrivacyStatus(event.target.value as YouTubePrivacyStatus)} className="h-9 rounded-md border border-white/10 bg-white/5 px-3 text-[11px] text-slate-100 outline-none">
							<option value="private" className="bg-[#09090b] text-slate-100">Private</option>
							<option value="unlisted" className="bg-[#09090b] text-slate-100">Unlisted</option>
							<option value="public" className="bg-[#09090b] text-slate-100">Public</option>
						</select>
					</label>
					<label className="grid gap-1 text-[10px] text-slate-400">
						<span>TikTok privacy</span>
						<select value={tiktokPrivacyLevel} onChange={(event) => setTikTokPrivacyLevel(event.target.value)} className="h-9 rounded-md border border-white/10 bg-white/5 px-3 text-[11px] text-slate-100 outline-none">
							{effectiveTikTokPrivacyLevels.map((entry) => (
								<option key={entry} value={entry} className="bg-[#09090b] text-slate-100">{entry}</option>
							))}
						</select>
					</label>
				</div>

				<div className="grid gap-2 text-[10px] text-slate-400">
					<label className="flex items-center gap-2">
						<input type="checkbox" checked={tiktokDisableComment} onChange={(event) => setTikTokDisableComment(event.target.checked)} className="h-3.5 w-3.5 rounded border-white/15 bg-transparent" />
						Disable TikTok comments
					</label>
					<label className="flex items-center gap-2">
						<input type="checkbox" checked={tiktokDisableDuet} onChange={(event) => setTikTokDisableDuet(event.target.checked)} className="h-3.5 w-3.5 rounded border-white/15 bg-transparent" />
						Disable TikTok duets
					</label>
					<label className="flex items-center gap-2">
						<input type="checkbox" checked={tiktokDisableStitch} onChange={(event) => setTikTokDisableStitch(event.target.checked)} className="h-3.5 w-3.5 rounded border-white/15 bg-transparent" />
						Disable TikTok stitch
					</label>
					<label className="flex items-center gap-2">
						<input type="checkbox" checked={vkIsPrivate} onChange={(event) => setVkIsPrivate(event.target.checked)} className="h-3.5 w-3.5 rounded border-white/15 bg-transparent" />
						VK private upload
					</label>
					<label className="flex items-center gap-2">
						<input type="checkbox" checked={vkWallpost} onChange={(event) => setVkWallpost(event.target.checked)} className="h-3.5 w-3.5 rounded border-white/15 bg-transparent" />
						Post VK upload to wall
					</label>
				</div>

				<Button type="button" onClick={() => void handlePublish()} disabled={isPublishing || selectedConnectedProviders.length === 0 || !publishableFilePath} className="h-10 w-full bg-[#34B27B] text-white hover:bg-[#34B27B]/90">
					{isPublishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
					Publish everywhere now
				</Button>

				<div className="text-[10px] text-slate-500">
					Connected now: {connectedProviders.length ? connectedProviders.map((providerId) => SOCIAL_PROVIDER_LABELS[providerId]).join(", ") : "none"}
				</div>
			</div>

			{publishResult && (
				<div className="mt-3 space-y-2 rounded-lg border border-white/8 bg-black/20 p-3">
					<div className="flex items-center justify-between gap-3">
						<div>
							<div className="text-[11px] font-semibold text-slate-200">Last publish run</div>
							<div className="mt-1 text-[10px] text-slate-500">
								{publishResult.results.filter((result) => result.success).length} of{" "}
								{publishResult.results.length} platform
								{publishResult.results.length === 1 ? "" : "s"} finished successfully.
							</div>
						</div>
						{failedPublishResults.length > 0 && (
							<Button
								type="button"
								variant="outline"
								onClick={() => void handleRetryFailed()}
								disabled={isPublishing || !publishableFilePath}
								className="h-8 border-white/10 bg-white/5 px-3 text-[10px] text-slate-200 hover:bg-white/10"
							>
								<RefreshCw className="mr-2 h-3.5 w-3.5" />
								Retry failed
							</Button>
						)}
					</div>
					{publishResult.results.map((result) => (
						<div
							key={result.providerId}
							className={`rounded-md border px-3 py-2 text-[10px] ${
								result.success
									? "border-emerald-300/15 bg-emerald-500/10 text-emerald-100/90"
									: "border-red-300/15 bg-red-500/10 text-red-100/90"
							}`}
						>
							<div className="flex items-start justify-between gap-3">
								<div className="font-medium">{SOCIAL_PROVIDER_LABELS[result.providerId]}</div>
								<div className="flex flex-wrap items-center justify-end gap-2 text-[9px] uppercase tracking-[0.14em]">
									<span className="rounded-full border border-white/10 bg-black/20 px-2 py-1 text-slate-100">
										{SOCIAL_PUBLISH_STAGE_LABELS[result.stage]}
									</span>
									<span className="rounded-full border border-white/10 bg-black/20 px-2 py-1 text-slate-300">
										{result.attemptCount > 1
											? `${result.attemptCount} attempts`
											: "1 attempt"}
									</span>
								</div>
							</div>
							<div className="mt-1">
								{result.success
									? result.message ?? "Publish request accepted."
									: result.error ?? "Publish failed."}
							</div>
							{result.platformCode && (
								<div className="mt-2 text-[10px] text-white/70">
									Platform code: <span className="font-mono">{result.platformCode}</span>
								</div>
							)}
							{!result.success && (
								<div className="mt-2 flex items-start gap-2 text-[10px] text-white/80">
									<AlertCircle className="mt-[1px] h-3.5 w-3.5 shrink-0" />
									<span>
										{result.retryable
											? "This looked like a temporary/platform-side failure. Retrying is safe."
											: "This looks like a permanent auth, account, scope, or metadata problem. Fix the platform setup before retrying."}
									</span>
								</div>
							)}
							{result.logs.length > 0 && (
								<div className="mt-3 space-y-1 rounded-md border border-white/8 bg-black/20 px-3 py-2 text-[10px] text-white/70">
									<div className="font-medium text-slate-200">Timeline</div>
									{result.logs.map((entry, index) => (
										<div key={`${result.providerId}-${entry.timestampMs}-${index}`} className="flex items-start justify-between gap-3">
											<div className="min-w-0">
												<span className="font-medium text-slate-200">
													{SOCIAL_PUBLISH_STAGE_LABELS[entry.stage]}
												</span>
												<span className="mx-1 text-white/35">•</span>
												<span>{entry.message}</span>
											</div>
											<div className="shrink-0 text-[9px] text-white/45">
												{formatPublishLogTime(entry)}
												{typeof entry.attempt === "number" ? ` · #${entry.attempt}` : ""}
											</div>
										</div>
									))}
								</div>
							)}
							{result.url && (
								<button type="button" onClick={() => void window.electronAPI.openExternalUrl(result.url ?? "")} className="mt-2 text-[10px] text-white underline underline-offset-2">
									Open published post
								</button>
							)}
						</div>
					))}
				</div>
			)}
		</div>
	);
}
