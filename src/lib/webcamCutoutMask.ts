const DEFAULT_MASK_THRESHOLD = 0.55;
const DEFAULT_MASK_FEATHER = 0.18;

function clamp01(value: number): number {
	return Math.min(1, Math.max(0, value));
}

function resolveMaskSampleIndex(
	outputCoord: number,
	outputSize: number,
	maskSize: number,
): number {
	if (outputSize <= 1 || maskSize <= 1) {
		return 0;
	}

	const normalized = (outputCoord + 0.5) / outputSize;
	return Math.min(maskSize - 1, Math.max(0, Math.floor(normalized * maskSize)));
}

export function confidenceToAlpha(
	confidence: number,
	threshold = DEFAULT_MASK_THRESHOLD,
	feather = DEFAULT_MASK_FEATHER,
): number {
	const safeConfidence = clamp01(confidence);
	const safeThreshold = clamp01(threshold);
	const safeFeather = Math.max(0.0001, feather);
	const low = clamp01(safeThreshold - safeFeather / 2);
	const high = clamp01(safeThreshold + safeFeather / 2);

	if (safeConfidence <= low) {
		return 0;
	}

	if (safeConfidence >= high) {
		return 255;
	}

	return Math.round(((safeConfidence - low) / Math.max(0.0001, high - low)) * 255);
}

export function buildAlphaMaskFromConfidenceMask(params: {
	maskValues: Float32Array;
	maskWidth: number;
	maskHeight: number;
	outputWidth: number;
	outputHeight: number;
	threshold?: number;
	feather?: number;
}): Uint8ClampedArray {
	const {
		maskValues,
		maskWidth,
		maskHeight,
		outputWidth,
		outputHeight,
		threshold,
		feather,
	} = params;

	const alphaMask = new Uint8ClampedArray(outputWidth * outputHeight);

	for (let y = 0; y < outputHeight; y += 1) {
		const maskY = resolveMaskSampleIndex(y, outputHeight, maskHeight);

		for (let x = 0; x < outputWidth; x += 1) {
			const maskX = resolveMaskSampleIndex(x, outputWidth, maskWidth);
			const confidence = maskValues[maskY * maskWidth + maskX] ?? 0;
			alphaMask[y * outputWidth + x] = confidenceToAlpha(confidence, threshold, feather);
		}
	}

	return alphaMask;
}

export function buildAlphaMaskFromCategoryMask(params: {
	maskValues: Uint8Array;
	maskWidth: number;
	maskHeight: number;
	outputWidth: number;
	outputHeight: number;
	foregroundCategory?: number;
}): Uint8ClampedArray {
	const {
		maskValues,
		maskWidth,
		maskHeight,
		outputWidth,
		outputHeight,
		foregroundCategory = 1,
	} = params;

	const alphaMask = new Uint8ClampedArray(outputWidth * outputHeight);

	for (let y = 0; y < outputHeight; y += 1) {
		const maskY = resolveMaskSampleIndex(y, outputHeight, maskHeight);

		for (let x = 0; x < outputWidth; x += 1) {
			const maskX = resolveMaskSampleIndex(x, outputWidth, maskWidth);
			const category = maskValues[maskY * maskWidth + maskX] ?? 0;
			alphaMask[y * outputWidth + x] = category === foregroundCategory ? 255 : 0;
		}
	}

	return alphaMask;
}

export function applyAlphaMaskToRgbaBuffer(
	sourceRgba: Uint8ClampedArray,
	alphaMask: Uint8ClampedArray,
): Uint8ClampedArray {
	const output = new Uint8ClampedArray(sourceRgba.length);

	for (let pixelIndex = 0; pixelIndex < alphaMask.length; pixelIndex += 1) {
		const rgbaIndex = pixelIndex * 4;
		const maskAlpha = alphaMask[pixelIndex] ?? 0;
		output[rgbaIndex] = sourceRgba[rgbaIndex] ?? 0;
		output[rgbaIndex + 1] = sourceRgba[rgbaIndex + 1] ?? 0;
		output[rgbaIndex + 2] = sourceRgba[rgbaIndex + 2] ?? 0;
		output[rgbaIndex + 3] = Math.round(((sourceRgba[rgbaIndex + 3] ?? 255) * maskAlpha) / 255);
	}

	return output;
}

export function blurAlphaMask(
	sourceMask: Uint8ClampedArray,
	width: number,
	height: number,
	blurStrength: number,
): Uint8ClampedArray {
	const radius = Math.max(0, Math.round(blurStrength));
	if (radius <= 0 || width <= 0 || height <= 0) {
		return sourceMask;
	}

	const horizontal = new Uint8ClampedArray(sourceMask.length);
	const output = new Uint8ClampedArray(sourceMask.length);

	for (let y = 0; y < height; y += 1) {
		let sum = 0;
		for (let sampleX = -radius; sampleX <= radius; sampleX += 1) {
			const clampedX = Math.min(width - 1, Math.max(0, sampleX));
			sum += sourceMask[y * width + clampedX] ?? 0;
		}

		for (let x = 0; x < width; x += 1) {
			horizontal[y * width + x] = Math.round(sum / (radius * 2 + 1));

			const removeX = Math.min(width - 1, Math.max(0, x - radius));
			const addX = Math.min(width - 1, Math.max(0, x + radius + 1));
			sum += (sourceMask[y * width + addX] ?? 0) - (sourceMask[y * width + removeX] ?? 0);
		}
	}

	for (let x = 0; x < width; x += 1) {
		let sum = 0;
		for (let sampleY = -radius; sampleY <= radius; sampleY += 1) {
			const clampedY = Math.min(height - 1, Math.max(0, sampleY));
			sum += horizontal[clampedY * width + x] ?? 0;
		}

		for (let y = 0; y < height; y += 1) {
			output[y * width + x] = Math.round(sum / (radius * 2 + 1));

			const removeY = Math.min(height - 1, Math.max(0, y - radius));
			const addY = Math.min(height - 1, Math.max(0, y + radius + 1));
			sum += (horizontal[addY * width + x] ?? 0) - (horizontal[removeY * width + x] ?? 0);
		}
	}

	return output;
}
