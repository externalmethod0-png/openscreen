import { resolveWebcamSourceCrop } from "@/lib/webcamBackground";

export interface CanvasSourceCrop {
	x: number;
	y: number;
	width: number;
	height: number;
}

export function drawCanvasSourceRect(params: {
	ctx: CanvasRenderingContext2D;
	source: CanvasImageSource | null;
	x: number;
	y: number;
	width: number;
	height: number;
	sourceCrop?: CanvasSourceCrop;
}): void {
	const { ctx, source, x, y, width, height, sourceCrop } = params;
	if (!source || width <= 0 || height <= 0) {
		return;
	}

	if (sourceCrop) {
		ctx.drawImage(
			source,
			sourceCrop.x,
			sourceCrop.y,
			sourceCrop.width,
			sourceCrop.height,
			x,
			y,
			width,
			height,
		);
		return;
	}

	ctx.drawImage(source, x, y, width, height);
}

export function drawBlurredCanvasSourceRect(params: {
	ctx: CanvasRenderingContext2D;
	source: CanvasImageSource | null;
	x: number;
	y: number;
	width: number;
	height: number;
	sourceCrop?: CanvasSourceCrop;
	blurPx: number;
}): void {
	const { ctx, source, x, y, width, height, sourceCrop, blurPx } = params;
	if (!source || width <= 0 || height <= 0) {
		return;
	}

	const safeBlur = Math.max(0, blurPx);
	const expansion = safeBlur > 0 ? Math.max(6, Math.round(safeBlur * 2)) : 0;

	ctx.save();
	ctx.filter = safeBlur > 0 ? `blur(${safeBlur}px)` : "none";
	drawCanvasSourceRect({
		ctx,
		source,
		sourceCrop,
		x: x - expansion,
		y: y - expansion,
		width: width + expansion * 2,
		height: height + expansion * 2,
	});
	ctx.restore();
}

export function resolveCanvasImageSourceSize(
	source: CanvasImageSource,
): { width: number; height: number } | null {
	if (source instanceof HTMLImageElement) {
		return {
			width: source.naturalWidth || source.width,
			height: source.naturalHeight || source.height,
		};
	}

	if (source instanceof HTMLVideoElement) {
		return {
			width: source.videoWidth || source.clientWidth,
			height: source.videoHeight || source.clientHeight,
		};
	}

	if (source instanceof HTMLCanvasElement || source instanceof ImageBitmap) {
		return { width: source.width, height: source.height };
	}

	if (typeof OffscreenCanvas !== "undefined" && source instanceof OffscreenCanvas) {
		return { width: source.width, height: source.height };
	}

	return null;
}

export function drawCanvasImageCover(params: {
	ctx: CanvasRenderingContext2D;
	image: CanvasImageSource | null;
	x: number;
	y: number;
	width: number;
	height: number;
}): void {
	const { ctx, image, x, y, width, height } = params;
	if (!image) {
		return;
	}

	const size = resolveCanvasImageSourceSize(image);
	const sourceWidth = size?.width ?? 0;
	const sourceHeight = size?.height ?? 0;
	if (!sourceWidth || !sourceHeight) {
		return;
	}

	const crop = resolveWebcamSourceCrop({
		sourceWidth,
		sourceHeight,
		targetWidth: width,
		targetHeight: height,
	});
	ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, x, y, width, height);
}
