import { FilesetResolver, ImageSegmenter, type ImageSegmenterResult, type MPMask } from "@mediapipe/tasks-vision";
import getAssetPath from "@/lib/assetPath";
import {
	DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH,
	DEFAULT_WEBCAM_SEGMENTATION_WASM_PATH,
	resolveMediaFileUrl,
	resolveWebcamSegmentationScale,
} from "@/lib/webcamBackground";
import {
	postprocessWebcamCutout,
	type WebcamCutoutPostprocessParams,
} from "@/lib/webcamCutoutPostprocess";
import { WebcamCutoutWorkerClient } from "@/lib/webcamCutoutWorkerClient";

interface RenderSourceCrop {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface WebcamCutoutRenderParams {
	source: CanvasImageSource;
	targetCanvas: HTMLCanvasElement;
	timestampMs: number;
	cacheIdentity?: string | number | null;
	segmentationModelPath?: string | null;
	sourceCrop?: RenderSourceCrop;
	threshold?: number;
	feather?: number;
	blurStrength?: number;
	segmentationQuality?: import("@/components/video-editor/types").WebcamSegmentationQuality;
}

interface CachedCutoutFrame {
	width: number;
	height: number;
	alphaMask: Uint8ClampedArray;
	compositedRgba: Uint8ClampedArray;
}

const MAX_CACHED_CUTOUT_FRAMES = 6;

function ensureTrailingSlash(value: string): string {
	return value.endsWith("/") ? value : `${value}/`;
}

function tryFileUrlToWindowsPath(candidate: string): string | null {
	try {
		const url = new URL(candidate);
		if (url.protocol !== "file:") {
			return null;
		}

		const decodedPath = decodeURIComponent(url.pathname);
		return decodedPath.replace(/^\/([A-Za-z]:)/, "$1");
	} catch {
		return null;
	}
}

function isAbsoluteOrFileAssetPath(candidate: string): boolean {
	const normalized = candidate.trim().replace(/\\/g, "/");
	return (
		normalized.startsWith("file://") ||
		normalized.startsWith("/") ||
		/^[a-zA-Z]:\//.test(normalized) ||
		normalized.startsWith("//")
	);
}

function resolveForegroundConfidenceMask(
	result: ImageSegmenterResult,
): MPMask | null {
	if (!result.confidenceMasks?.length) {
		return null;
	}

	return result.confidenceMasks[result.confidenceMasks.length - 1] ?? null;
}

export class WebcamCutoutRenderer {
	private segmenterPromise: Promise<ImageSegmenter> | null = null;
	private segmenterModelKey: string | null = null;
	private sourceCanvas: HTMLCanvasElement;
	private sourceCtx: CanvasRenderingContext2D;
	private segmentationCanvas: HTMLCanvasElement;
	private segmentationCtx: CanvasRenderingContext2D;
	private lastTimestampMs = -1;
	private initializationFailed = false;
	private workerClient: WebcamCutoutWorkerClient | null = null;
	private cachedFrames = new Map<string, CachedCutoutFrame>();

	constructor() {
		this.sourceCanvas = document.createElement("canvas");
		const sourceCtx = this.sourceCanvas.getContext("2d");
		if (!sourceCtx) {
			throw new Error("Unable to initialize webcam cutout canvas");
		}

		sourceCtx.imageSmoothingEnabled = true;
		sourceCtx.imageSmoothingQuality = "high";
		this.sourceCtx = sourceCtx;

		this.segmentationCanvas = document.createElement("canvas");
		const segmentationCtx = this.segmentationCanvas.getContext("2d");
		if (!segmentationCtx) {
			throw new Error("Unable to initialize webcam cutout segmentation canvas");
		}

		segmentationCtx.imageSmoothingEnabled = true;
		segmentationCtx.imageSmoothingQuality = "high";
		this.segmentationCtx = segmentationCtx;
	}

	private normalizeRequestedModelPath(segmentationModelPath?: string | null): string {
		if (typeof segmentationModelPath !== "string") {
			return DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH;
		}

		const trimmed = segmentationModelPath.trim();
		return trimmed || DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH;
	}

	private async resolveModelAssetPath(modelPath: string): Promise<string> {
		if (isAbsoluteOrFileAssetPath(modelPath)) {
			return resolveMediaFileUrl(modelPath) ?? modelPath;
		}

		return await getAssetPath(modelPath);
	}

	private async createSegmenterForModel(modelPath: string): Promise<ImageSegmenter> {
		const wasmRoot = ensureTrailingSlash(await getAssetPath(DEFAULT_WEBCAM_SEGMENTATION_WASM_PATH));
		const vision = await FilesetResolver.forVisionTasks(wasmRoot);
		const modelAssetPath = await this.resolveModelAssetPath(modelPath);
		const modelFilePath = tryFileUrlToWindowsPath(modelAssetPath);
		let modelAssetBuffer: Uint8Array | undefined;

		if (modelFilePath && window.electronAPI?.readBinaryFile) {
			const modelReadResult = await window.electronAPI.readBinaryFile(modelFilePath);
			if (modelReadResult.success && modelReadResult.data) {
				modelAssetBuffer = new Uint8Array(modelReadResult.data);
			}
		}

		return ImageSegmenter.createFromOptions(vision, {
			baseOptions: {
				delegate: "CPU",
				...(modelAssetBuffer ? { modelAssetBuffer } : { modelAssetPath }),
			},
			runningMode: "VIDEO",
			outputConfidenceMasks: true,
			outputCategoryMask: true,
		});
	}

	private resetSegmenter(): void {
		if (this.segmenterPromise) {
			void this.segmenterPromise
				.then((segmenter) => segmenter.close())
				.catch(() => {
					// Ignore cleanup errors after failed initialization.
				});
		}

		this.segmenterPromise = null;
		this.initializationFailed = false;
		this.lastTimestampMs = -1;
		this.cachedFrames.clear();
	}

	private async getSegmenter(segmentationModelPath?: string | null): Promise<ImageSegmenter> {
		const requestedModelPath = this.normalizeRequestedModelPath(segmentationModelPath);
		if (this.segmenterModelKey !== requestedModelPath) {
			this.resetSegmenter();
			this.segmenterModelKey = requestedModelPath;
		}

		if (this.initializationFailed) {
			throw new Error("Webcam cutout initialization previously failed");
		}

		if (!this.segmenterPromise) {
			this.segmenterPromise = (async () => {
				try {
					return await this.createSegmenterForModel(requestedModelPath);
				} catch (error) {
					if (requestedModelPath === DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH) {
						throw error;
					}

					console.warn(
						"[WebcamCutoutRenderer] Failed to initialize custom segmentation model, falling back to bundled model:",
						error,
					);
					return await this.createSegmenterForModel(DEFAULT_WEBCAM_SEGMENTATION_MODEL_PATH);
				}
			})().catch((error) => {
				this.initializationFailed = true;
				throw error;
			});
		}

		return this.segmenterPromise;
	}

	private getWorkerClient(): WebcamCutoutWorkerClient {
		if (!this.workerClient) {
			this.workerClient = new WebcamCutoutWorkerClient();
		}

		return this.workerClient;
	}

	private buildCacheKey(params: {
		width: number;
		height: number;
		timestampMs: number;
		cacheIdentity?: string | number | null;
		segmentationModelPath?: string | null;
		sourceCrop?: RenderSourceCrop;
		threshold?: number;
		feather?: number;
		blurStrength?: number;
		segmentationQuality?: import("@/components/video-editor/types").WebcamSegmentationQuality;
	}): string {
		const {
			width,
			height,
			timestampMs,
			cacheIdentity,
			segmentationModelPath,
			sourceCrop,
			threshold,
			feather,
			blurStrength,
			segmentationQuality = "balanced",
		} = params;
		const modelKey = this.normalizeRequestedModelPath(segmentationModelPath);
		const cropKey = sourceCrop
			? [
					sourceCrop.x.toFixed(3),
					sourceCrop.y.toFixed(3),
					sourceCrop.width.toFixed(3),
					sourceCrop.height.toFixed(3),
				].join(":")
			: "full";

		return [
			cacheIdentity ?? Math.round(timestampMs),
			width,
			height,
			modelKey,
			cropKey,
			(threshold ?? 0.55).toFixed(3),
			(feather ?? 0.18).toFixed(3),
			(blurStrength ?? 0).toFixed(2),
			segmentationQuality,
		].join("|");
	}

	private getCachedFrame(cacheKey: string): CachedCutoutFrame | null {
		const cached = this.cachedFrames.get(cacheKey) ?? null;
		if (!cached) {
			return null;
		}

		this.cachedFrames.delete(cacheKey);
		this.cachedFrames.set(cacheKey, cached);
		return cached;
	}

	private setCachedFrame(cacheKey: string, frame: CachedCutoutFrame): void {
		if (this.cachedFrames.has(cacheKey)) {
			this.cachedFrames.delete(cacheKey);
		}

		this.cachedFrames.set(cacheKey, frame);

		while (this.cachedFrames.size > MAX_CACHED_CUTOUT_FRAMES) {
			const oldestKey = this.cachedFrames.keys().next().value;
			if (!oldestKey) {
				break;
			}
			this.cachedFrames.delete(oldestKey);
		}
	}

	private paintCachedFrame(
		targetCtx: CanvasRenderingContext2D,
		width: number,
		height: number,
		compositedRgba: Uint8ClampedArray,
	): void {
		const outputImage = targetCtx.createImageData(width, height);
		outputImage.data.set(compositedRgba);
		targetCtx.putImageData(outputImage, 0, 0);
	}

	private async postprocessFrame(
		params: WebcamCutoutPostprocessParams,
	): Promise<CachedCutoutFrame> {
		try {
			const result = await this.getWorkerClient().postprocess(params);
			return {
				width: params.outputWidth,
				height: params.outputHeight,
				alphaMask: result.alphaMask,
				compositedRgba: result.compositedRgba,
			};
		} catch {
			const result = postprocessWebcamCutout(params);
			return {
				width: params.outputWidth,
				height: params.outputHeight,
				alphaMask: result.alphaMask,
				compositedRgba: result.compositedRgba,
			};
		}
	}

	async render(params: WebcamCutoutRenderParams): Promise<void> {
		const {
			source,
			targetCanvas,
			timestampMs,
			cacheIdentity,
			segmentationModelPath,
			sourceCrop,
			threshold,
			feather,
			blurStrength = 0,
			segmentationQuality = "balanced",
		} = params;
		const width = Math.max(1, Math.round(targetCanvas.width));
		const height = Math.max(1, Math.round(targetCanvas.height));
		const segmentationScale = resolveWebcamSegmentationScale(segmentationQuality);
		const segmentationWidth = Math.max(1, Math.round(width * segmentationScale));
		const segmentationHeight = Math.max(1, Math.round(height * segmentationScale));
		const cacheKey = this.buildCacheKey({
			width,
			height,
			timestampMs,
			cacheIdentity,
			segmentationModelPath,
			sourceCrop,
			threshold,
			feather,
			blurStrength,
			segmentationQuality,
		});
		const targetCtx = targetCanvas.getContext("2d");
		if (!targetCtx) {
			throw new Error("Unable to get webcam cutout target context");
		}

		targetCtx.imageSmoothingEnabled = true;
		targetCtx.imageSmoothingQuality = "high";

		if (this.sourceCanvas.width !== width || this.sourceCanvas.height !== height) {
			this.sourceCanvas.width = width;
			this.sourceCanvas.height = height;
		}

		if (
			this.segmentationCanvas.width !== segmentationWidth ||
			this.segmentationCanvas.height !== segmentationHeight
		) {
			this.segmentationCanvas.width = segmentationWidth;
			this.segmentationCanvas.height = segmentationHeight;
		}

		this.sourceCtx.clearRect(0, 0, width, height);
		this.segmentationCtx.clearRect(0, 0, segmentationWidth, segmentationHeight);

		if (sourceCrop) {
			this.sourceCtx.drawImage(
				source,
				sourceCrop.x,
				sourceCrop.y,
				sourceCrop.width,
				sourceCrop.height,
				0,
				0,
				width,
				height,
			);
			this.segmentationCtx.drawImage(
				source,
				sourceCrop.x,
				sourceCrop.y,
				sourceCrop.width,
				sourceCrop.height,
				0,
				0,
				segmentationWidth,
				segmentationHeight,
			);
		} else {
			this.sourceCtx.drawImage(source, 0, 0, width, height);
			this.segmentationCtx.drawImage(source, 0, 0, segmentationWidth, segmentationHeight);
		}

		targetCtx.clearRect(0, 0, width, height);
		const cachedFrame = this.getCachedFrame(cacheKey);
		if (cachedFrame) {
			this.paintCachedFrame(targetCtx, width, height, cachedFrame.compositedRgba);
			return;
		}

		try {
			const segmenter = await this.getSegmenter(segmentationModelPath);
			const safeTimestamp =
				timestampMs > this.lastTimestampMs ? timestampMs : this.lastTimestampMs + 1;
			this.lastTimestampMs = safeTimestamp;
			const result = segmenter.segmentForVideo(this.segmentationCanvas, safeTimestamp);

			try {
				const sourceImage = this.sourceCtx.getImageData(0, 0, width, height);
				const foregroundMask = resolveForegroundConfidenceMask(result);
				const postprocessParams = foregroundMask
					? ({
							maskType: "confidence",
							sourceRgba: new Uint8ClampedArray(sourceImage.data),
							maskValues: new Float32Array(foregroundMask.getAsFloat32Array()),
							maskWidth: foregroundMask.width,
							maskHeight: foregroundMask.height,
							outputWidth: width,
							outputHeight: height,
							threshold,
							feather,
							blurStrength,
						} satisfies WebcamCutoutPostprocessParams)
					: result.categoryMask
						? ({
								maskType: "category",
								sourceRgba: new Uint8ClampedArray(sourceImage.data),
								maskValues: new Uint8Array(result.categoryMask.getAsUint8Array()),
								maskWidth: result.categoryMask.width,
								maskHeight: result.categoryMask.height,
								outputWidth: width,
								outputHeight: height,
								blurStrength,
							} satisfies WebcamCutoutPostprocessParams)
						: null;

				if (!postprocessParams) {
					targetCtx.drawImage(this.sourceCanvas, 0, 0, width, height);
					return;
				}

				const processedFrame = await this.postprocessFrame(postprocessParams);
				this.setCachedFrame(cacheKey, processedFrame);
				this.paintCachedFrame(targetCtx, width, height, processedFrame.compositedRgba);
			} finally {
				result.close();
			}
		} catch (error) {
			console.warn("Failed to render webcam cutout, falling back to original webcam frame", error);
			targetCtx.drawImage(this.sourceCanvas, 0, 0, width, height);
		}
	}

	dispose() {
		this.resetSegmenter();
		this.segmenterModelKey = null;
		this.workerClient?.dispose();
		this.workerClient = null;
	}
}
