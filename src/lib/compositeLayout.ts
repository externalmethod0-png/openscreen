export interface RenderRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface StyledRenderRect extends RenderRect {
	borderRadius: number;
	maskShape?: import("@/components/video-editor/types").WebcamMaskShape;
}

export interface Size {
	width: number;
	height: number;
}

export interface LayoutInsets {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export type WebcamLayoutPreset = "picture-in-picture" | "vertical-stack";

export interface WebcamLayoutShadow {
	color: string;
	blur: number;
	offsetX: number;
	offsetY: number;
}

interface BorderRadiusRule {
	max: number;
	min: number;
	fraction: number;
}

interface OverlayTransform {
	type: "overlay";
	maxStageFraction: number;
	marginFraction: number;
	minMargin: number;
	minSize: number;
}

interface StackTransform {
	type: "stack";
	gap: number;
}

export interface WebcamLayoutPresetDefinition {
	label: string;
	transform: OverlayTransform | StackTransform;
	borderRadius: BorderRadiusRule;
	shadow: WebcamLayoutShadow | null;
}

export interface WebcamCompositeLayout {
	screenRect: RenderRect;
	webcamRect: StyledRenderRect | null;
	screenCover?: boolean;
}

export type ScreenFillMode = "contain" | "cover";

const MAX_STAGE_FRACTION = 0.18;
const MARGIN_FRACTION = 0.02;
const MAX_BORDER_RADIUS = 24;

const WEBCAM_LAYOUT_PRESET_MAP: Record<WebcamLayoutPreset, WebcamLayoutPresetDefinition> = {
	"picture-in-picture": {
		label: "Picture in Picture",
		transform: {
			type: "overlay",
			maxStageFraction: MAX_STAGE_FRACTION,
			marginFraction: MARGIN_FRACTION,
			minMargin: 0,
			minSize: 0,
		},
		borderRadius: {
			max: MAX_BORDER_RADIUS,
			min: 12,
			fraction: 0.12,
		},
		shadow: {
			color: "rgba(0,0,0,0.35)",
			blur: 24,
			offsetX: 0,
			offsetY: 10,
		},
	},
	"vertical-stack": {
		label: "Vertical Stack",
		transform: {
			type: "stack",
			gap: 0,
		},
		borderRadius: {
			max: 0,
			min: 0,
			fraction: 0,
		},
		shadow: null,
	},
};

export const WEBCAM_LAYOUT_PRESETS = Object.entries(WEBCAM_LAYOUT_PRESET_MAP).map(
	([value, preset]) => ({
		value: value as WebcamLayoutPreset,
		label: preset.label,
	}),
);

export function getWebcamLayoutPresetDefinition(
	preset: WebcamLayoutPreset = "picture-in-picture",
): WebcamLayoutPresetDefinition {
	return WEBCAM_LAYOUT_PRESET_MAP[preset];
}

export function getWebcamLayoutCssBoxShadow(
	preset: WebcamLayoutPreset = "picture-in-picture",
): string {
	const shadow = getWebcamLayoutPresetDefinition(preset).shadow;
	return shadow
		? `${shadow.offsetX}px ${shadow.offsetY}px ${shadow.blur}px ${shadow.color}`
		: "none";
}

export function computeCompositeLayout(params: {
	canvasSize: Size;
	maxContentSize?: Size;
	screenSize: Size;
	webcamSize?: Size | null;
	layoutPreset?: WebcamLayoutPreset;
	webcamPosition?: { cx: number; cy: number } | null;
	webcamScale?: number;
	webcamStackPosition?: import("@/components/video-editor/types").WebcamStackPosition;
	webcamMaskShape?: import("@/components/video-editor/types").WebcamMaskShape;
	screenFillMode?: ScreenFillMode;
	safeAreaInsets?: LayoutInsets | null;
}): WebcamCompositeLayout | null {
	const {
		canvasSize,
		maxContentSize = canvasSize,
		screenSize,
		webcamSize,
		layoutPreset = "picture-in-picture",
		webcamPosition,
		webcamScale = 1,
		webcamStackPosition = "bottom",
		webcamMaskShape = "rectangle",
		screenFillMode = "contain",
		safeAreaInsets = null,
	} = params;

	const { width: canvasWidth, height: canvasHeight } = canvasSize;
	const { width: screenWidth, height: screenHeight } = screenSize;
	const webcamWidth = webcamSize?.width;
	const webcamHeight = webcamSize?.height;
	const preset = getWebcamLayoutPresetDefinition(layoutPreset);
	const safeArea = resolveSafeAreaRect(canvasSize, safeAreaInsets);

	if (
		canvasWidth <= 0 ||
		canvasHeight <= 0 ||
		screenWidth <= 0 ||
		screenHeight <= 0 ||
		safeArea.width <= 0 ||
		safeArea.height <= 0
	) {
		return null;
	}

	if (preset.transform.type === "stack") {
		if (!webcamWidth || !webcamHeight || webcamWidth <= 0 || webcamHeight <= 0) {
			return {
				screenRect: safeArea,
				webcamRect: null,
				screenCover: true,
			};
		}

		const webcamAspect = webcamWidth / webcamHeight;
		let resolvedWebcamWidth = safeArea.width;
		let resolvedWebcamHeight = Math.round(resolvedWebcamWidth / webcamAspect);
		if (resolvedWebcamHeight > safeArea.height) {
			resolvedWebcamHeight = safeArea.height;
			resolvedWebcamWidth = Math.max(1, Math.round(resolvedWebcamHeight * webcamAspect));
		}

		const screenRectHeight = Math.max(0, safeArea.height - resolvedWebcamHeight);
		const webcamY =
			webcamStackPosition === "top"
				? safeArea.y
				: safeArea.y + Math.max(0, safeArea.height - resolvedWebcamHeight);
		const screenY =
			webcamStackPosition === "top"
				? safeArea.y + Math.min(safeArea.height, resolvedWebcamHeight)
				: safeArea.y;

		return {
			screenRect: {
				x: safeArea.x,
				y: screenY,
				width: safeArea.width,
				height: screenRectHeight,
			},
			webcamRect: {
				x: safeArea.x + Math.max(0, Math.round((safeArea.width - resolvedWebcamWidth) / 2)),
				y: webcamY,
				width: resolvedWebcamWidth,
				height: resolvedWebcamHeight,
				borderRadius: 0,
			},
			screenCover: true,
		};
	}

	const transform = preset.transform;
	const constrainedMaxContentSize = {
		width: Math.min(maxContentSize.width, safeArea.width),
		height: Math.min(maxContentSize.height, safeArea.height),
	};
	const screenRect =
		screenFillMode === "cover"
			? centerSizedRect({
					area: safeArea,
					size: constrainedMaxContentSize,
				})
			: centerRect({
					area: safeArea,
					size: screenSize,
					maxSize: constrainedMaxContentSize,
				});

	if (!webcamWidth || !webcamHeight || webcamWidth <= 0 || webcamHeight <= 0) {
		return { screenRect, webcamRect: null, screenCover: screenFillMode === "cover" };
	}

	const margin = Math.max(
		transform.minMargin,
		Math.round(Math.min(safeArea.width, safeArea.height) * transform.marginFraction),
	);
	const resolvedWebcamScale =
		layoutPreset === "picture-in-picture" ? Math.min(6, Math.max(1, webcamScale)) : 1;
	const maxWidth = Math.min(
		Math.max(1, safeArea.width - margin * 2),
		Math.max(transform.minSize, safeArea.width * transform.maxStageFraction * resolvedWebcamScale),
	);
	const maxHeight = Math.min(
		Math.max(1, safeArea.height - margin * 2),
		Math.max(transform.minSize, safeArea.height * transform.maxStageFraction * resolvedWebcamScale),
	);
	const scale = Math.min(maxWidth / webcamWidth, maxHeight / webcamHeight);
	let width = Math.round(webcamWidth * scale);
	let height = Math.round(webcamHeight * scale);

	if (webcamMaskShape === "circle" || webcamMaskShape === "square") {
		const side = Math.min(width, height);
		width = side;
		height = side;
	}

	let webcamX: number;
	let webcamY: number;

	if (webcamPosition) {
		webcamX = Math.round(webcamPosition.cx * canvasWidth - width / 2);
		webcamY = Math.round(webcamPosition.cy * canvasHeight - height / 2);
		webcamX = Math.max(safeArea.x, Math.min(safeArea.x + safeArea.width - width, webcamX));
		webcamY = Math.max(safeArea.y, Math.min(safeArea.y + safeArea.height - height, webcamY));
	} else {
		webcamX = Math.max(safeArea.x, Math.round(safeArea.x + safeArea.width - margin - width));
		webcamY = Math.max(safeArea.y, Math.round(safeArea.y + safeArea.height - margin - height));
	}

	let borderRadius: number;
	if (webcamMaskShape === "rounded") {
		borderRadius = Math.round(Math.min(width, height) * 0.3);
	} else if (webcamMaskShape === "circle") {
		borderRadius = Math.round(Math.min(width, height) / 2);
	} else {
		borderRadius = Math.min(
			preset.borderRadius.max,
			Math.max(
				preset.borderRadius.min,
				Math.round(Math.min(width, height) * preset.borderRadius.fraction),
			),
		);
	}

	return {
		screenRect,
		webcamRect: {
			x: webcamX,
			y: webcamY,
			width,
			height,
			borderRadius,
			maskShape: webcamMaskShape,
		},
		screenCover: screenFillMode === "cover",
	};
}

function centerSizedRect(params: { area: RenderRect; size: Size }): RenderRect {
	const { area, size } = params;
	const { width, height } = size;

	return {
		x: Math.max(area.x, area.x + Math.floor((area.width - width) / 2)),
		y: Math.max(area.y, area.y + Math.floor((area.height - height) / 2)),
		width: Math.max(0, Math.round(width)),
		height: Math.max(0, Math.round(height)),
	};
}

function centerRect(params: { area: RenderRect; size: Size; maxSize: Size }): RenderRect {
	const { area, size, maxSize } = params;
	const { width, height } = size;
	const { width: maxWidth, height: maxHeight } = maxSize;
	const scale = Math.min(maxWidth / width, maxHeight / height, 1);
	const resolvedWidth = Math.round(width * scale);
	const resolvedHeight = Math.round(height * scale);

	return {
		x: Math.max(area.x, area.x + Math.floor((area.width - resolvedWidth) / 2)),
		y: Math.max(area.y, area.y + Math.floor((area.height - resolvedHeight) / 2)),
		width: resolvedWidth,
		height: resolvedHeight,
	};
}

function resolveSafeAreaRect(canvasSize: Size, safeAreaInsets?: LayoutInsets | null): RenderRect {
	const { width, height } = canvasSize;
	if (!safeAreaInsets) {
		return { x: 0, y: 0, width, height };
	}

	const left = clampInset(safeAreaInsets.left);
	const right = clampInset(safeAreaInsets.right);
	const top = clampInset(safeAreaInsets.top);
	const bottom = clampInset(safeAreaInsets.bottom);

	const x = Math.round(width * left);
	const y = Math.round(height * top);
	const safeWidth = Math.max(1, Math.round(width * Math.max(0, 1 - left - right)));
	const safeHeight = Math.max(1, Math.round(height * Math.max(0, 1 - top - bottom)));

	return {
		x,
		y,
		width: Math.min(width - x, safeWidth),
		height: Math.min(height - y, safeHeight),
	};
}

function clampInset(value: number): number {
	if (!Number.isFinite(value)) {
		return 0;
	}
	return Math.max(0, Math.min(1, value));
}
