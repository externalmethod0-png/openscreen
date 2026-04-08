function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

export const MAX_WEBCAM_NOISE_REDUCTION = 100;
export const DEFAULT_WEBCAM_NOISE_REDUCTION = 0;

export function clampWebcamNoiseReduction(value?: number | null): number {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		return DEFAULT_WEBCAM_NOISE_REDUCTION;
	}

	return Math.min(MAX_WEBCAM_NOISE_REDUCTION, Math.max(0, value));
}

export function resolveWebcamNoiseReductionStrength(value?: number | null): number {
	return clampWebcamNoiseReduction(value) / MAX_WEBCAM_NOISE_REDUCTION;
}

export function isWebcamNoiseReductionEnabled(value?: number | null): boolean {
	return resolveWebcamNoiseReductionStrength(value) > 0.01;
}

interface TemporalDenoiseParams {
	currentFrame: Uint8ClampedArray;
	previousFrame: Uint8ClampedArray | null;
	historyFrame: Float32Array | null;
	strength: number;
}

interface TemporalDenoiseResult {
	outputFrame: Uint8ClampedArray;
	nextPreviousFrame: Uint8ClampedArray;
	nextHistoryFrame: Float32Array;
}

function computeLuma(r: number, g: number, b: number): number {
	return r * 0.299 + g * 0.587 + b * 0.114;
}

export function applyTemporalWebcamDenoise(
	params: TemporalDenoiseParams,
): TemporalDenoiseResult {
	const { currentFrame, previousFrame, historyFrame, strength } = params;
	const safeStrength = clamp01(strength);
	const outputFrame = new Uint8ClampedArray(currentFrame.length);
	const nextPreviousFrame = new Uint8ClampedArray(currentFrame);
	const nextHistoryFrame = new Float32Array(currentFrame.length);

	if (!previousFrame || !historyFrame || safeStrength <= 0) {
		for (let i = 0; i < currentFrame.length; i += 1) {
			outputFrame[i] = currentFrame[i] ?? 0;
			nextHistoryFrame[i] = currentFrame[i] ?? 0;
		}

		return {
			outputFrame,
			nextPreviousFrame,
			nextHistoryFrame,
		};
	}

	const motionThreshold = 26 + (1 - safeStrength) * 18;
	const maxBlend = 0.22 + safeStrength * 0.56;
	const historyAdaptBase = 0.08 + safeStrength * 0.1;

	for (let i = 0; i < currentFrame.length; i += 4) {
		const currentR = currentFrame[i] ?? 0;
		const currentG = currentFrame[i + 1] ?? 0;
		const currentB = currentFrame[i + 2] ?? 0;
		const currentA = currentFrame[i + 3] ?? 255;

		const previousR = previousFrame[i] ?? currentR;
		const previousG = previousFrame[i + 1] ?? currentG;
		const previousB = previousFrame[i + 2] ?? currentB;

		const historyR = historyFrame[i] ?? currentR;
		const historyG = historyFrame[i + 1] ?? currentG;
		const historyB = historyFrame[i + 2] ?? currentB;

		const currentLuma = computeLuma(currentR, currentG, currentB);
		const previousLuma = computeLuma(previousR, previousG, previousB);
		const motionAmount = Math.abs(currentLuma - previousLuma);
		const stability = clamp01(1 - motionAmount / motionThreshold);
		const blend = maxBlend * stability;

		outputFrame[i] = Math.round(currentR * (1 - blend) + historyR * blend);
		outputFrame[i + 1] = Math.round(currentG * (1 - blend) + historyG * blend);
		outputFrame[i + 2] = Math.round(currentB * (1 - blend) + historyB * blend);
		outputFrame[i + 3] = currentA;

		const historyAdapt = historyAdaptBase + (1 - stability) * 0.55;
		nextHistoryFrame[i] = historyR * (1 - historyAdapt) + currentR * historyAdapt;
		nextHistoryFrame[i + 1] = historyG * (1 - historyAdapt) + currentG * historyAdapt;
		nextHistoryFrame[i + 2] = historyB * (1 - historyAdapt) + currentB * historyAdapt;
		nextHistoryFrame[i + 3] = currentA;
	}

	return {
		outputFrame,
		nextPreviousFrame,
		nextHistoryFrame,
	};
}

interface RenderSourceCrop {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface WebcamDenoiseRenderParams {
	source: CanvasImageSource;
	targetCanvas: HTMLCanvasElement;
	timestampMs: number;
	sourceCrop?: RenderSourceCrop;
	noiseReduction?: number;
}

export class WebcamDenoiseRenderer {
	private workingCanvas: HTMLCanvasElement;
	private workingCtx: CanvasRenderingContext2D;
	private previousFrame: Uint8ClampedArray | null = null;
	private historyFrame: Float32Array | null = null;
	private lastTimestampMs = -1;
	private lastWidth = 0;
	private lastHeight = 0;

	constructor() {
		this.workingCanvas = document.createElement("canvas");
		const workingCtx = this.workingCanvas.getContext("2d");
		if (!workingCtx) {
			throw new Error("Unable to initialize webcam denoise canvas");
		}

		workingCtx.imageSmoothingEnabled = true;
		workingCtx.imageSmoothingQuality = "high";
		this.workingCtx = workingCtx;
	}

	reset() {
		this.previousFrame = null;
		this.historyFrame = null;
		this.lastTimestampMs = -1;
		this.lastWidth = 0;
		this.lastHeight = 0;
	}

	async render(params: WebcamDenoiseRenderParams): Promise<void> {
		const { source, targetCanvas, timestampMs, sourceCrop, noiseReduction } = params;
		const width = Math.max(1, Math.round(targetCanvas.width));
		const height = Math.max(1, Math.round(targetCanvas.height));
		const strength = resolveWebcamNoiseReductionStrength(noiseReduction);
		const targetCtx = targetCanvas.getContext("2d");
		if (!targetCtx) {
			throw new Error("Unable to get webcam denoise target context");
		}

		targetCtx.imageSmoothingEnabled = true;
		targetCtx.imageSmoothingQuality = "high";

		if (this.workingCanvas.width !== width || this.workingCanvas.height !== height) {
			this.workingCanvas.width = width;
			this.workingCanvas.height = height;
		}

		const timestampDelta =
			this.lastTimestampMs >= 0 ? Math.abs(timestampMs - this.lastTimestampMs) : 0;
		if (
			width !== this.lastWidth ||
			height !== this.lastHeight ||
			timestampMs < this.lastTimestampMs ||
			timestampDelta > 250
		) {
			this.reset();
			this.lastWidth = width;
			this.lastHeight = height;
		}

		this.workingCtx.clearRect(0, 0, width, height);
		if (sourceCrop) {
			this.workingCtx.drawImage(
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
		} else {
			this.workingCtx.drawImage(source, 0, 0, width, height);
		}

		const currentImage = this.workingCtx.getImageData(0, 0, width, height);
		const { outputFrame, nextPreviousFrame, nextHistoryFrame } = applyTemporalWebcamDenoise({
			currentFrame: currentImage.data,
			previousFrame: this.previousFrame,
			historyFrame: this.historyFrame,
			strength,
		});
		const outputImage = targetCtx.createImageData(width, height);
		outputImage.data.set(outputFrame);
		targetCtx.putImageData(outputImage, 0, 0);

		this.previousFrame = nextPreviousFrame;
		this.historyFrame = nextHistoryFrame;
		this.lastTimestampMs = timestampMs;
		this.lastWidth = width;
		this.lastHeight = height;
	}

	dispose() {
		this.reset();
	}
}
