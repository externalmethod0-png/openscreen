import { useMemo, useRef } from "react";
import { Rnd } from "react-rnd";
import { resolveAnnotationMotionState } from "@/lib/annotationMotion";
import { getCtaServiceAppearance } from "@/lib/ctaTemplates";
import { cn } from "@/lib/utils";
import { getArrowComponent } from "./ArrowSvgs";
import type { AnnotationRegion } from "./types";

interface AnnotationOverlayProps {
	annotation: AnnotationRegion;
	isSelected: boolean;
	containerWidth: number;
	containerHeight: number;
	currentTimeMs: number;
	onPositionChange: (id: string, position: { x: number; y: number }) => void;
	onSizeChange: (id: string, size: { width: number; height: number }) => void;
	onClick: (id: string) => void;
	zIndex: number;
	isSelectedBoost: boolean; // Boost z-index when selected for easy editing
}

function clamp(value: number, min: number, max: number) {
	return Math.min(max, Math.max(min, value));
}

export function AnnotationOverlay({
	annotation,
	isSelected,
	containerWidth,
	containerHeight,
	currentTimeMs,
	onPositionChange,
	onSizeChange,
	onClick,
	zIndex,
	isSelectedBoost,
}: AnnotationOverlayProps) {
	const x = (annotation.position.x / 100) * containerWidth;
	const y = (annotation.position.y / 100) * containerHeight;
	const width = (annotation.size.width / 100) * containerWidth;
	const height = (annotation.size.height / 100) * containerHeight;

	const isDraggingRef = useRef(false);
	const motionState = useMemo(
		() =>
			resolveAnnotationMotionState(annotation, currentTimeMs, {
				forceVisible: isSelected,
			}),
		[annotation, currentTimeMs, isSelected],
	);

	const renderArrow = () => {
		const direction = annotation.figureData?.arrowDirection || "right";
		const color = annotation.figureData?.color || "#34B27B";
		const strokeWidth = annotation.figureData?.strokeWidth || 4;

		const ArrowComponent = getArrowComponent(direction);
		return <ArrowComponent color={color} strokeWidth={strokeWidth} />;
	};

	const renderTypingCaret = () => {
		if (!motionState.showTypingCaret) {
			return null;
		}

		return (
			<span
				aria-hidden="true"
				className="inline-block align-baseline"
				style={{
					marginLeft: "0.08em",
					width: "0.08em",
					minWidth: "0.08em",
					height: "1em",
					backgroundColor: annotation.style.color,
					boxShadow: `0 0 0.35em ${annotation.style.color}`,
				}}
			/>
		);
	};

	const renderCtaBlock = () => {
		if (!annotation.ctaBlock) {
			return null;
		}

		const appearance = getCtaServiceAppearance(annotation.ctaBlock.service);
		const iconSizePx = clamp(height * 0.46, 28, 64);
		const badgeFontSize = clamp(annotation.style.fontSize * 0.42, 10, 16);
		const mainFontSize = clamp(annotation.style.fontSize, 14, 34);

		return (
			<div
				className="w-full h-full overflow-hidden"
				style={{
					borderRadius: `${Math.max(14, height * 0.18)}px`,
					background: appearance.panelColor,
					border: `2px solid ${appearance.panelBorderColor}`,
					boxShadow: `0 18px 42px ${appearance.panelGlowColor}`,
					padding: `${Math.max(10, height * 0.14)}px ${Math.max(14, width * 0.04)}px`,
				}}
			>
				<div className="flex h-full w-full items-center gap-3">
					<div
						className="shrink-0 flex items-center justify-center"
						style={{
							width: `${iconSizePx}px`,
							height: `${iconSizePx}px`,
							borderRadius: `${Math.max(12, iconSizePx * 0.28)}px`,
							background: appearance.logoPlateColor,
							boxShadow: `0 8px 20px ${appearance.panelGlowColor}`,
						}}
					>
						<img
							src={appearance.logoDataUrl}
							alt={appearance.displayName}
							className="object-contain"
							draggable={false}
							style={{
								width: `${iconSizePx * 0.74}px`,
								height: `${iconSizePx * 0.74}px`,
							}}
						/>
					</div>
					<div className="min-w-0 flex-1 flex flex-col justify-center">
						<div
							className="self-start rounded-full font-semibold tracking-[0.16em] uppercase"
							style={{
								background: appearance.badgeColor,
								color: appearance.badgeTextColor,
								padding: `${Math.max(2, badgeFontSize * 0.28)}px ${Math.max(8, badgeFontSize * 0.75)}px`,
								fontSize: `${badgeFontSize}px`,
								lineHeight: 1,
								marginBottom: `${Math.max(6, height * 0.06)}px`,
							}}
						>
							{annotation.ctaBlock.eyebrow}
						</div>
						<div
							className="font-semibold leading-[1.15] break-words whitespace-pre-wrap"
							style={{
								color: appearance.textColor,
								fontSize: `${mainFontSize}px`,
								fontFamily: annotation.style.fontFamily,
								fontWeight: annotation.style.fontWeight,
								fontStyle: annotation.style.fontStyle,
								textDecoration: annotation.style.textDecoration,
								textAlign: annotation.style.textAlign,
							}}
						>
							{motionState.displayText}
							{renderTypingCaret()}
						</div>
					</div>
				</div>
			</div>
		);
	};

	const renderContent = () => {
		switch (annotation.type) {
			case "text":
				if (annotation.ctaBlock) {
					return renderCtaBlock();
				}

				return (
					<div
						className="w-full h-full flex items-center p-2 overflow-hidden"
						style={{
							justifyContent:
								annotation.style.textAlign === "left"
									? "flex-start"
									: annotation.style.textAlign === "right"
										? "flex-end"
										: "center",
							alignItems: "center",
						}}
					>
						<span
							style={{
								color: annotation.style.color,
								backgroundColor: annotation.style.backgroundColor,
								fontSize: `${annotation.style.fontSize}px`,
								fontFamily: annotation.style.fontFamily,
								fontWeight: annotation.style.fontWeight,
								fontStyle: annotation.style.fontStyle,
								textDecoration: annotation.style.textDecoration,
								textAlign: annotation.style.textAlign,
								wordBreak: "break-word",
								whiteSpace: "pre-wrap",
								boxDecorationBreak: "clone",
								WebkitBoxDecorationBreak: "clone",
								padding: "0.1em 0.2em",
								borderRadius: "4px",
								lineHeight: "1.4",
							}}
						>
							{motionState.displayText}
							{renderTypingCaret()}
						</span>
					</div>
				);

			case "image":
				if (annotation.content && annotation.content.startsWith("data:image")) {
					return (
						<img
							src={annotation.content}
							alt="Annotation"
							className="w-full h-full object-contain"
							draggable={false}
						/>
					);
				}
				return (
					<div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
						No image
					</div>
				);

			case "figure":
				if (!annotation.figureData) {
					return (
						<div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
							No arrow data
						</div>
					);
				}

				return (
					<div className="w-full h-full flex items-center justify-center p-2">{renderArrow()}</div>
				);

			default:
				return null;
		}
	};

	return (
		<Rnd
			position={{ x, y }}
			size={{ width, height }}
			onDragStart={() => {
				isDraggingRef.current = true;
			}}
			onDragStop={(_e, d) => {
				const xPercent = (d.x / containerWidth) * 100;
				const yPercent = (d.y / containerHeight) * 100;
				onPositionChange(annotation.id, { x: xPercent, y: yPercent });

				setTimeout(() => {
					isDraggingRef.current = false;
				}, 100);
			}}
			onResizeStop={(_e, _direction, ref, _delta, position) => {
				const xPercent = (position.x / containerWidth) * 100;
				const yPercent = (position.y / containerHeight) * 100;
				const widthPercent = (ref.offsetWidth / containerWidth) * 100;
				const heightPercent = (ref.offsetHeight / containerHeight) * 100;
				onPositionChange(annotation.id, { x: xPercent, y: yPercent });
				onSizeChange(annotation.id, { width: widthPercent, height: heightPercent });
			}}
			onClick={() => {
				if (isDraggingRef.current) return;
				onClick(annotation.id);
			}}
			bounds="parent"
			className={cn(
				"cursor-move transition-all",
				isSelected && "ring-2 ring-[#34B27B] ring-offset-2 ring-offset-transparent",
			)}
			style={{
				zIndex: isSelectedBoost ? zIndex + 1000 : zIndex,
				pointerEvents: isSelected ? "auto" : "none",
				border: isSelected ? "2px solid rgba(52, 178, 123, 0.8)" : "none",
				backgroundColor: isSelected ? "rgba(52, 178, 123, 0.1)" : "transparent",
				boxShadow: isSelected ? "0 0 0 1px rgba(52, 178, 123, 0.35)" : "none",
			}}
			enableResizing={isSelected}
			disableDragging={!isSelected}
			resizeHandleStyles={{
				topLeft: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #34B27B" : "none",
					borderRadius: "50%",
					left: "-6px",
					top: "-6px",
					cursor: "nwse-resize",
				},
				topRight: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #34B27B" : "none",
					borderRadius: "50%",
					right: "-6px",
					top: "-6px",
					cursor: "nesw-resize",
				},
				bottomLeft: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #34B27B" : "none",
					borderRadius: "50%",
					left: "-6px",
					bottom: "-6px",
					cursor: "nesw-resize",
				},
				bottomRight: {
					width: "12px",
					height: "12px",
					backgroundColor: isSelected ? "white" : "transparent",
					border: isSelected ? "2px solid #34B27B" : "none",
					borderRadius: "50%",
					right: "-6px",
					bottom: "-6px",
					cursor: "nwse-resize",
				},
			}}
		>
			<div
				className={cn(
					"w-full h-full rounded-lg",
					annotation.type === "text" && "bg-transparent",
					annotation.type === "image" && "bg-transparent",
					annotation.type === "figure" && "bg-transparent",
					isSelected && "shadow-lg",
				)}
				style={{
					opacity: motionState.opacity,
					transform: `translateY(${motionState.translateY}px) scale(${motionState.scale})`,
					transformOrigin: "center center",
				}}
			>
				{renderContent()}
			</div>
		</Rnd>
	);
}
