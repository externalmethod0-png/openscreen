import type { AnnotationRegion, ArrowDirection } from "@/components/video-editor/types";
import { resolveAnnotationMotionState } from "@/lib/annotationMotion";
import { getCtaServiceAppearance } from "@/lib/ctaTemplates";

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

// SVG path data for each arrow direction
const ARROW_PATHS: Record<ArrowDirection, string[]> = {
	up: ["M 50 20 L 50 80", "M 50 20 L 35 35", "M 50 20 L 65 35"],
	down: ["M 50 20 L 50 80", "M 50 80 L 35 65", "M 50 80 L 65 65"],
	left: ["M 80 50 L 20 50", "M 20 50 L 35 35", "M 20 50 L 35 65"],
	right: ["M 20 50 L 80 50", "M 80 50 L 65 35", "M 80 50 L 65 65"],
	"up-right": ["M 25 75 L 75 25", "M 75 25 L 60 30", "M 75 25 L 70 40"],
	"up-left": ["M 75 75 L 25 25", "M 25 25 L 40 30", "M 25 25 L 30 40"],
	"down-right": ["M 25 25 L 75 75", "M 75 75 L 70 60", "M 75 75 L 60 70"],
	"down-left": ["M 75 25 L 25 75", "M 25 75 L 30 60", "M 25 75 L 40 70"],
};

function loadImage(src: string): Promise<HTMLImageElement | null> {
	if (!src) {
		return Promise.resolve(null);
	}
	if (!imageCache.has(src)) {
		imageCache.set(
			src,
			new Promise((resolve) => {
				const img = new Image();
				img.onload = () => resolve(img);
				img.onerror = () => resolve(null);
				img.src = src;
			}),
		);
	}
	return imageCache.get(src)!;
}

function parseSvgPath(
	pathString: string,
	scaleX: number,
	scaleY: number,
): Array<{ cmd: string; args: number[] }> {
	const commands: Array<{ cmd: string; args: number[] }> = [];
	const parts = pathString.trim().split(/\s+/);

	let i = 0;
	while (i < parts.length) {
		const cmd = parts[i];
		if (cmd === "M" || cmd === "L") {
			const x = parseFloat(parts[i + 1]) * scaleX;
			const y = parseFloat(parts[i + 2]) * scaleY;
			commands.push({ cmd, args: [x, y] });
			i += 3;
		} else {
			i++;
		}
	}

	return commands;
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

function wrapText(
	ctx: CanvasRenderingContext2D,
	text: string,
	availableWidth: number,
): string[] {
	const rawLines = (text || "").split("\n");
	const lines: string[] = [];

	for (const rawLine of rawLines) {
		if (!rawLine) {
			lines.push("");
			continue;
		}

		const words = rawLine.split(/(\s+)/);
		let current = "";
		for (const word of words) {
			const candidate = current + word;
			if (current && ctx.measureText(candidate).width > availableWidth) {
				lines.push(current);
				current = word.trimStart();
			} else {
				current = candidate;
			}
		}
		if (current) {
			lines.push(current);
		}
	}

	return lines;
}

function renderArrow(
	ctx: CanvasRenderingContext2D,
	direction: ArrowDirection,
	color: string,
	strokeWidth: number,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
) {
	const paths = ARROW_PATHS[direction];
	if (!paths) return;

	ctx.save();
	ctx.translate(x, y);

	const padding = 8 * scaleFactor;
	const availableWidth = Math.max(0, width - padding * 2);
	const availableHeight = Math.max(0, height - padding * 2);
	const scale = Math.min(availableWidth / 100, availableHeight / 100);
	const offsetX = padding + (availableWidth - 100 * scale) / 2;
	const offsetY = padding + (availableHeight - 100 * scale) / 2;

	ctx.translate(offsetX, offsetY);
	ctx.shadowColor = "rgba(0, 0, 0, 0.3)";
	ctx.shadowBlur = 8 * scale;
	ctx.shadowOffsetX = 0;
	ctx.shadowOffsetY = 4 * scale;
	ctx.strokeStyle = color;
	ctx.lineWidth = strokeWidth * scale;
	ctx.lineCap = "round";
	ctx.lineJoin = "round";
	ctx.beginPath();

	for (const pathString of paths) {
		const commands = parseSvgPath(pathString, scale, scale);
		for (const { cmd, args } of commands) {
			if (cmd === "M") {
				ctx.moveTo(args[0], args[1]);
			} else if (cmd === "L") {
				ctx.lineTo(args[0], args[1]);
			}
		}
	}

	ctx.stroke();
	ctx.restore();
}

function renderTypingCaret(
	ctx: CanvasRenderingContext2D,
	color: string,
	x: number,
	y: number,
	height: number,
	width: number,
) {
	ctx.save();
	ctx.fillStyle = color;
	ctx.shadowColor = color;
	ctx.shadowBlur = Math.max(2, width * 0.35);
	ctx.fillRect(x, y - height / 2, width, height);
	ctx.restore();
}

function renderText(
	ctx: CanvasRenderingContext2D,
	annotation: AnnotationRegion,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
	displayText: string,
	showTypingCaret: boolean,
) {
	const style = annotation.style;

	ctx.save();
	ctx.beginPath();
	ctx.rect(x, y, width, height);
	ctx.clip();

	const fontWeight = style.fontWeight === "bold" ? "bold" : "normal";
	const fontStyle = style.fontStyle === "italic" ? "italic" : "normal";
	const scaledFontSize = style.fontSize * scaleFactor;
	ctx.font = `${fontStyle} ${fontWeight} ${scaledFontSize}px ${style.fontFamily}`;
	ctx.textBaseline = "middle";

	const containerPadding = 8 * scaleFactor;
	let textX = x;
	const textY = y + height / 2;

	if (style.textAlign === "center") {
		textX = x + width / 2;
		ctx.textAlign = "center";
	} else if (style.textAlign === "right") {
		textX = x + width - containerPadding;
		ctx.textAlign = "right";
	} else {
		textX = x + containerPadding;
		ctx.textAlign = "left";
	}

	const availableWidth = width - containerPadding * 2;
	const lines = wrapText(ctx, displayText, availableWidth);
	const lineHeight = scaledFontSize * 1.4;
	const startY = textY - ((lines.length - 1) * lineHeight) / 2;

	lines.forEach((line, index) => {
		const currentY = startY + index * lineHeight;

		if (style.backgroundColor && style.backgroundColor !== "transparent") {
			const metrics = ctx.measureText(line);
			const verticalPadding = scaledFontSize * 0.1;
			const horizontalPadding = scaledFontSize * 0.2;
			const borderRadius = 4 * scaleFactor;

			let bgX = textX - horizontalPadding;
			const bgWidth = metrics.width + horizontalPadding * 2;
			const contentHeight = scaledFontSize * 1.4;
			const bgHeight = contentHeight + verticalPadding * 2;
			const bgY = currentY - bgHeight / 2;

			if (style.textAlign === "center") {
				bgX = textX - bgWidth / 2;
			} else if (style.textAlign === "right") {
				bgX = textX - bgWidth;
			}

			ctx.fillStyle = style.backgroundColor;
			ctx.beginPath();
			ctx.roundRect(bgX, bgY, bgWidth, bgHeight, borderRadius);
			ctx.fill();
		}

		ctx.fillStyle = style.color;
		ctx.fillText(line, textX, currentY);

		if (style.textDecoration === "underline") {
			const metrics = ctx.measureText(line);
			let underlineX = textX;
			const underlineY = currentY + scaledFontSize * 0.15;

			if (style.textAlign === "center") {
				underlineX = textX - metrics.width / 2;
			} else if (style.textAlign === "right") {
				underlineX = textX - metrics.width;
			}

			ctx.strokeStyle = style.color;
			ctx.lineWidth = Math.max(1, scaledFontSize / 16);
			ctx.beginPath();
			ctx.moveTo(underlineX, underlineY);
			ctx.lineTo(underlineX + metrics.width, underlineY);
			ctx.stroke();
		}

		if (showTypingCaret && index === lines.length - 1) {
			const lineMetrics = ctx.measureText(line);
			const caretHeight = scaledFontSize * 0.88;
			let caretX = textX + lineMetrics.width + scaledFontSize * 0.08;
			if (style.textAlign === "center") {
				caretX = textX + lineMetrics.width / 2 + scaledFontSize * 0.08;
			} else if (style.textAlign === "right") {
				caretX = textX + scaledFontSize * 0.08;
			}
			renderTypingCaret(
				ctx,
				style.color,
				caretX,
				currentY,
				caretHeight,
				Math.max(1, scaledFontSize * 0.08),
			);
		}
	});

	ctx.restore();
}

async function renderCtaBlock(
	ctx: CanvasRenderingContext2D,
	annotation: AnnotationRegion,
	x: number,
	y: number,
	width: number,
	height: number,
	scaleFactor: number,
	displayText: string,
	showTypingCaret: boolean,
): Promise<void> {
	if (!annotation.ctaBlock) {
		return;
	}

	const appearance = getCtaServiceAppearance(annotation.ctaBlock.service);
	const radius = Math.max(16 * scaleFactor, height * 0.18);
	const paddingX = Math.max(14 * scaleFactor, width * 0.04);
	const paddingY = Math.max(10 * scaleFactor, height * 0.14);
	const iconSize = clamp(height * 0.46, 28 * scaleFactor, 64 * scaleFactor);
	const gap = Math.max(10 * scaleFactor, width * 0.015);
	const iconX = x + paddingX;
	const iconY = y + (height - iconSize) / 2;
	const textX = iconX + iconSize + gap;
	const textWidth = Math.max(0, x + width - paddingX - textX);
	const badgeFontSize = clamp(annotation.style.fontSize * scaleFactor * 0.42, 10, 18);
	const mainFontSize = clamp(annotation.style.fontSize * scaleFactor, 14, 34);

	ctx.save();
	ctx.shadowColor = appearance.panelGlowColor;
	ctx.shadowBlur = 24 * scaleFactor;
	ctx.shadowOffsetX = 0;
	ctx.shadowOffsetY = 12 * scaleFactor;
	ctx.fillStyle = appearance.panelColor;
	ctx.strokeStyle = appearance.panelBorderColor;
	ctx.lineWidth = Math.max(2, 2 * scaleFactor);
	ctx.beginPath();
	ctx.roundRect(x, y, width, height, radius);
	ctx.fill();
	ctx.stroke();
	ctx.restore();

	ctx.save();
	ctx.fillStyle = appearance.logoPlateColor;
	ctx.shadowColor = appearance.panelGlowColor;
	ctx.shadowBlur = 16 * scaleFactor;
	ctx.shadowOffsetX = 0;
	ctx.shadowOffsetY = 6 * scaleFactor;
	ctx.beginPath();
	ctx.roundRect(iconX, iconY, iconSize, iconSize, Math.max(12 * scaleFactor, iconSize * 0.28));
	ctx.fill();
	ctx.restore();

	const logo = await loadImage(appearance.logoDataUrl);
	if (logo) {
		const logoPadding = iconSize * 0.13;
		ctx.drawImage(
			logo,
			iconX + logoPadding,
			iconY + logoPadding,
			iconSize - logoPadding * 2,
			iconSize - logoPadding * 2,
		);
	}

	const badgeText = annotation.ctaBlock.eyebrow;
	ctx.save();
	ctx.font = `700 ${badgeFontSize}px ${annotation.style.fontFamily}`;
	ctx.textBaseline = "middle";
	const badgePaddingX = Math.max(8 * scaleFactor, badgeFontSize * 0.75);
	const badgePaddingY = Math.max(2 * scaleFactor, badgeFontSize * 0.28);
	const badgeTextWidth = ctx.measureText(badgeText).width;
	const badgeWidth = badgeTextWidth + badgePaddingX * 2;
	const badgeHeight = badgeFontSize + badgePaddingY * 2;
	const badgeX = textX;
	const badgeY = y + paddingY;
	ctx.fillStyle = appearance.badgeColor;
	ctx.beginPath();
	ctx.roundRect(badgeX, badgeY, badgeWidth, badgeHeight, badgeHeight / 2);
	ctx.fill();
	ctx.fillStyle = appearance.badgeTextColor;
	ctx.textAlign = "left";
	ctx.fillText(badgeText, badgeX + badgePaddingX, badgeY + badgeHeight / 2);
	ctx.restore();

	ctx.save();
	const fontWeight = annotation.style.fontWeight === "bold" ? "bold" : "normal";
	const fontStyle = annotation.style.fontStyle === "italic" ? "italic" : "normal";
	ctx.font = `${fontStyle} ${fontWeight} ${mainFontSize}px ${annotation.style.fontFamily}`;
	ctx.textBaseline = "top";
	ctx.fillStyle = appearance.textColor;
	const textTop = badgeY + badgeHeight + Math.max(6 * scaleFactor, height * 0.05);
	const lines = wrapText(ctx, displayText, textWidth);
	const lineHeight = mainFontSize * 1.15;
	lines.forEach((line, index) => {
		ctx.fillText(line, textX, textTop + index * lineHeight);
	});
	if (showTypingCaret) {
		const lastLine = lines[lines.length - 1] ?? "";
		const caretX = textX + ctx.measureText(lastLine).width + mainFontSize * 0.08;
		const caretY = textTop + Math.max(lines.length - 1, 0) * lineHeight + mainFontSize * 0.55;
		renderTypingCaret(
			ctx,
			appearance.textColor,
			caretX,
			caretY,
			mainFontSize * 0.88,
			Math.max(1, mainFontSize * 0.08),
		);
	}
	ctx.restore();
}

async function renderImage(
	ctx: CanvasRenderingContext2D,
	annotation: AnnotationRegion,
	x: number,
	y: number,
	width: number,
	height: number,
): Promise<void> {
	if (!annotation.content || !annotation.content.startsWith("data:image")) {
		return;
	}

	const img = await loadImage(annotation.content);
	if (!img) {
		return;
	}

	const imgAspect = img.width / img.height;
	const boxAspect = width / height;
	let drawWidth = width;
	let drawHeight = height;
	let drawX = x;
	let drawY = y;

	if (imgAspect > boxAspect) {
		drawHeight = width / imgAspect;
		drawY = y + (height - drawHeight) / 2;
	} else {
		drawWidth = height * imgAspect;
		drawX = x + (width - drawWidth) / 2;
	}

	ctx.drawImage(img, drawX, drawY, drawWidth, drawHeight);
}

export async function renderAnnotations(
	ctx: CanvasRenderingContext2D,
	annotations: AnnotationRegion[],
	canvasWidth: number,
	canvasHeight: number,
	currentTimeMs: number,
	scaleFactor: number = 1.0,
): Promise<void> {
	const activeAnnotations = annotations.filter(
		(ann) => currentTimeMs >= ann.startMs && currentTimeMs <= ann.endMs,
	);
	const sortedAnnotations = [...activeAnnotations].sort((a, b) => a.zIndex - b.zIndex);

	for (const annotation of sortedAnnotations) {
		const x = (annotation.position.x / 100) * canvasWidth;
		const y = (annotation.position.y / 100) * canvasHeight;
		const width = (annotation.size.width / 100) * canvasWidth;
		const height = (annotation.size.height / 100) * canvasHeight;
		const motion = resolveAnnotationMotionState(annotation, currentTimeMs);

		if (motion.opacity <= 0.01) {
			continue;
		}

		ctx.save();
		ctx.globalAlpha *= motion.opacity;
		const centerX = x + width / 2;
		const centerY = y + height / 2;
		ctx.translate(centerX, centerY + motion.translateY);
		ctx.scale(motion.scale, motion.scale);
		ctx.translate(-centerX, -centerY);

		switch (annotation.type) {
			case "text":
				if (annotation.ctaBlock) {
					await renderCtaBlock(
						ctx,
						annotation,
						x,
						y,
						width,
						height,
						scaleFactor,
						motion.displayText,
						motion.showTypingCaret,
					);
				} else {
					renderText(
						ctx,
						annotation,
						x,
						y,
						width,
						height,
						scaleFactor,
						motion.displayText,
						motion.showTypingCaret,
					);
				}
				break;

			case "image":
				await renderImage(ctx, annotation, x, y, width, height);
				break;

			case "figure":
				if (annotation.figureData) {
					renderArrow(
						ctx,
						annotation.figureData.arrowDirection,
						annotation.figureData.color,
						annotation.figureData.strokeWidth,
						x,
						y,
						width,
						height,
						scaleFactor,
					);
				}
				break;
		}

		ctx.restore();
	}
}
