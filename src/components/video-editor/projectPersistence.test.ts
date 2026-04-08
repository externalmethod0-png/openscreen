import { describe, expect, it } from "vitest";
import { NO_BACKGROUND_WALLPAPER } from "@/lib/background";
import {
	createProjectData,
	createProjectSnapshot,
	hasProjectUnsavedChanges,
	normalizeProjectEditor,
	PROJECT_VERSION,
	resolveProjectMedia,
	validateProjectData,
} from "./projectPersistence";

describe("projectPersistence media compatibility", () => {
	it("accepts legacy projects with a single videoPath", () => {
		const project = {
			version: 1,
			videoPath: "/tmp/screen.webm",
			editor: {},
		};

		expect(validateProjectData(project)).toBe(true);
		expect(resolveProjectMedia(project)).toEqual({
			screenVideoPath: "/tmp/screen.webm",
		});
	});

	it("creates version 2 projects with explicit media", () => {
		const project = createProjectData(
			{
				screenVideoPath: "/tmp/screen.webm",
				webcamVideoPath: "/tmp/webcam.webm",
				micAudioPath: "/tmp/mic.webm",
				systemAudioPath: "/tmp/system.webm",
			},
			{
				wallpaper: "/wallpapers/wallpaper1.jpg",
				shadowIntensity: 0,
				showBlur: false,
				mouseSpotlightEnabled: true,
				motionBlurAmount: 0,
				borderRadius: 0,
				padding: 50,
				screenFramingMode: "manual",
				screenPosition: { cx: 0.5, cy: 0.5 },
				safeZonePreset: "off",
				cropRegion: { x: 0, y: 0, width: 1, height: 1 },
				zoomRegions: [],
				trimRegions: [],
				speedRegions: [],
				annotationRegions: [],
				aspectRatio: "16:9",
				webcamLayoutPreset: "picture-in-picture",
				webcamBackgroundMode: "original",
				webcamCutoutBackend: "mediapipe",
				webcamBackgroundImagePath: null,
				webcamBackgroundVideoPath: null,
				webcamAiCutoutVideoPath: null,
				webcamSegmentationModelPath: null,
				webcamMaskShape: "circle",
				webcamPosition: null,
				webcamContentPosition: { cx: 0.5, cy: 0.5 },
				webcamScale: 1.4,
				webcamNoiseReduction: 32,
				webcamCutoutThreshold: 0.55,
				webcamCutoutFeather: 0.18,
				webcamCutoutBlurStrength: 0,
				webcamSegmentationQuality: "balanced",
				webcamStackPosition: "bottom",
				micAudio: {
					enabled: true,
					baseGain: 1,
					automationPoints: [],
					pluginChain: { enabled: true, plugins: [] },
				},
				systemAudio: {
					enabled: true,
					baseGain: 1,
					automationPoints: [],
					pluginChain: { enabled: true, plugins: [] },
				},
				audioDucking: {
					enabled: false,
					amount: 0.6,
					threshold: 0.035,
					attackMs: 90,
					releaseMs: 260,
				},
				exportQuality: "good",
				exportFormat: "mp4",
				gifFrameRate: 15,
				gifLoop: true,
				gifSizePreset: "medium",
			},
		);

		expect(project.version).toBe(PROJECT_VERSION);
		expect(project.media).toEqual({
			screenVideoPath: "/tmp/screen.webm",
			webcamVideoPath: "/tmp/webcam.webm",
			micAudioPath: "/tmp/mic.webm",
			systemAudioPath: "/tmp/system.webm",
		});
		expect(validateProjectData(project)).toBe(true);
	});

	it("normalizes separate raw audio paths from media", () => {
		expect(
			resolveProjectMedia({
				media: {
					screenVideoPath: "/tmp/screen.webm",
					micAudioPath: "/tmp/mic.webm",
					systemAudioPath: "/tmp/system.webm",
				},
			}),
		).toEqual({
			screenVideoPath: "/tmp/screen.webm",
			micAudioPath: "/tmp/mic.webm",
			systemAudioPath: "/tmp/system.webm",
		});
	});

	it("normalizes audio track mix settings and ducking safely", () => {
		const normalized = normalizeProjectEditor({
			micAudio: {
				enabled: true,
				baseGain: 1.4,
				automationPoints: [
					{ id: "mic-2", timeMs: 2400, gain: 0.8 },
					{ id: "mic-1", timeMs: 400, gain: 1.2 },
				],
			},
			systemAudio: {
				enabled: false,
				baseGain: 2.7,
				automationPoints: [{ id: "sys-1", timeMs: 1000, gain: -1 }],
			},
			audioDucking: {
				enabled: true,
				amount: 0.7,
				threshold: 0.04,
				attackMs: 120,
				releaseMs: 380,
			},
		});

		expect(normalized.micAudio.baseGain).toBe(1.4);
		expect(normalized.micAudio.automationPoints.map((point) => point.id)).toEqual([
			"mic-1",
			"mic-2",
		]);
		expect(normalized.systemAudio.baseGain).toBe(2);
		expect(normalized.systemAudio.automationPoints[0].gain).toBe(0);
		expect(normalized.audioDucking).toEqual({
			enabled: true,
			amount: 0.7,
			threshold: 0.04,
			attackMs: 120,
			releaseMs: 380,
		});
	});

	it("normalizes webcam mask shape values safely", () => {
		expect(normalizeProjectEditor({ webcamMaskShape: "rounded" }).webcamMaskShape).toBe("rounded");
		expect(
			normalizeProjectEditor({ webcamMaskShape: "not-a-real-shape" as never }).webcamMaskShape,
		).toBe("rectangle");
	});

	it("normalizes webcam background mode safely", () => {
		expect(normalizeProjectEditor({ webcamBackgroundMode: "cutout" }).webcamBackgroundMode).toBe(
			"cutout",
		);
		expect(
			normalizeProjectEditor({ webcamBackgroundMode: "cutout-blur" }).webcamBackgroundMode,
		).toBe("cutout-blur");
		expect(
			normalizeProjectEditor({ webcamBackgroundMode: "cutout-image" }).webcamBackgroundMode,
		).toBe("cutout-image");
		expect(
			normalizeProjectEditor({ webcamBackgroundMode: "cutout-video" }).webcamBackgroundMode,
		).toBe("cutout-video");
		expect(
			normalizeProjectEditor({ webcamBackgroundMode: "not-valid" as never }).webcamBackgroundMode,
		).toBe("original");
	});

	it("normalizes webcam cutout backend and AI cutout path safely", () => {
		expect(
			normalizeProjectEditor({ webcamCutoutBackend: "backgroundremover" }).webcamCutoutBackend,
		).toBe("backgroundremover");
		expect(
			normalizeProjectEditor({ webcamCutoutBackend: "broken" as never }).webcamCutoutBackend,
		).toBe("mediapipe");
		expect(
			normalizeProjectEditor({ webcamAiCutoutVideoPath: "C:\\cutouts\\webcam-alpha.webm" })
				.webcamAiCutoutVideoPath,
		).toBe("C:\\cutouts\\webcam-alpha.webm");
	});

	it("normalizes webcam segmentation model path safely", () => {
		expect(
			normalizeProjectEditor({
				webcamSegmentationModelPath: "C:\\models\\selfie_segmenter_custom.tflite",
			}).webcamSegmentationModelPath,
		).toBe("C:\\models\\selfie_segmenter_custom.tflite");
		expect(
			normalizeProjectEditor({ webcamSegmentationModelPath: "   " }).webcamSegmentationModelPath,
		).toBeNull();
	});

	it("normalizes webcam background image path safely", () => {
		expect(
			normalizeProjectEditor({ webcamBackgroundImagePath: "C:\\images\\studio-bg.png" })
				.webcamBackgroundImagePath,
		).toBe("C:\\images\\studio-bg.png");
		expect(normalizeProjectEditor({ webcamBackgroundImagePath: "   " }).webcamBackgroundImagePath).toBe(
			null,
		);
	});

	it("normalizes webcam background video path safely", () => {
		expect(
			normalizeProjectEditor({ webcamBackgroundVideoPath: "C:\\videos\\studio-loop.mp4" })
				.webcamBackgroundVideoPath,
		).toBe("C:\\videos\\studio-loop.mp4");
		expect(normalizeProjectEditor({ webcamBackgroundVideoPath: "   " }).webcamBackgroundVideoPath).toBe(
			null,
		);
	});

	it("normalizes webcam content position safely", () => {
		expect(
			normalizeProjectEditor({ webcamContentPosition: { cx: 0.2, cy: 0.8 } })
				.webcamContentPosition,
		).toEqual({
			cx: 0.2,
			cy: 0.8,
		});
		expect(
			normalizeProjectEditor({ webcamContentPosition: { cx: -1, cy: 2 } as never })
				.webcamContentPosition,
		).toEqual({ cx: 0, cy: 1 });
	});

	it("clamps webcam zoom to the supported range", () => {
		expect(normalizeProjectEditor({ webcamScale: 0.2 }).webcamScale).toBe(1);
		expect(normalizeProjectEditor({ webcamScale: 1.75 }).webcamScale).toBe(1.75);
		expect(normalizeProjectEditor({ webcamScale: 5 }).webcamScale).toBe(5);
		expect(normalizeProjectEditor({ webcamScale: 8 }).webcamScale).toBe(6);
	});

	it("clamps webcam noise reduction to the supported range", () => {
		expect(normalizeProjectEditor({ webcamNoiseReduction: -5 }).webcamNoiseReduction).toBe(0);
		expect(normalizeProjectEditor({ webcamNoiseReduction: 24 }).webcamNoiseReduction).toBe(24);
		expect(normalizeProjectEditor({ webcamNoiseReduction: 140 }).webcamNoiseReduction).toBe(100);
	});

	it("normalizes webcam cutout controls safely", () => {
		const normalized = normalizeProjectEditor({
			webcamCutoutThreshold: 2,
			webcamCutoutFeather: -1,
			webcamCutoutBlurStrength: 40,
			webcamSegmentationQuality: "fast",
		});

		expect(normalized.webcamCutoutThreshold).toBe(0.95);
		expect(normalized.webcamCutoutFeather).toBe(0);
		expect(normalized.webcamCutoutBlurStrength).toBe(16);
		expect(normalized.webcamSegmentationQuality).toBe("fast");
		expect(
			normalizeProjectEditor({ webcamSegmentationQuality: "broken" as never })
				.webcamSegmentationQuality,
		).toBe("balanced");
	});

	it("clamps playback speed regions to the supported range", () => {
		const normalized = normalizeProjectEditor({
			speedRegions: [
				{ id: "speed-low", startMs: 0, endMs: 1000, speed: 0.01 },
				{ id: "speed-high", startMs: 1200, endMs: 2000, speed: 1000 },
				{ id: "speed-good", startMs: 2200, endMs: 3000, speed: 24.5 },
			],
		});

		expect(normalized.speedRegions).toEqual([
			{ id: "speed-low", startMs: 0, endMs: 1000, speed: 0.25 },
			{ id: "speed-high", startMs: 1200, endMs: 2000, speed: 100 },
			{ id: "speed-good", startMs: 2200, endMs: 3000, speed: 24.5 },
		]);
	});

	it("normalizes vertical stack camera position safely", () => {
		expect(normalizeProjectEditor({ webcamStackPosition: "top" }).webcamStackPosition).toBe("top");
		expect(
			normalizeProjectEditor({ webcamStackPosition: "not-valid" as never }).webcamStackPosition,
		).toBe("bottom");
	});

	it("preserves explicit no-background mode and fullscreen defaults", () => {
		const normalized = normalizeProjectEditor({ wallpaper: NO_BACKGROUND_WALLPAPER });

		expect(normalized.wallpaper).toBe(NO_BACKGROUND_WALLPAPER);
		expect(normalized.mouseSpotlightEnabled).toBe(false);
		expect(normalized.padding).toBe(0);
		expect(normalized.aspectRatio).toBe("native");
	});

	it("preserves mouse spotlight state in normalized projects", () => {
		expect(normalizeProjectEditor({ mouseSpotlightEnabled: true }).mouseSpotlightEnabled).toBe(
			true,
		);
	});

	it("normalizes screen framing position safely", () => {
		expect(normalizeProjectEditor({ screenPosition: { cx: 0.2, cy: 0.5 } }).screenPosition).toEqual(
			{ cx: 0.2, cy: 0.5 },
		);
		expect(
			normalizeProjectEditor({ screenPosition: { cx: -1, cy: 2 } as never }).screenPosition,
		).toEqual({ cx: 0, cy: 1 });
	});

	it("normalizes screen framing mode safely", () => {
		expect(normalizeProjectEditor({ screenFramingMode: "cursor-follow" }).screenFramingMode).toBe(
			"cursor-follow",
		);
		expect(
			normalizeProjectEditor({ screenFramingMode: "not-valid" as never }).screenFramingMode,
		).toBe("manual");
	});

	it("normalizes safe zone preset safely", () => {
		expect(normalizeProjectEditor({ safeZonePreset: "tiktok" }).safeZonePreset).toBe("tiktok");
		expect(normalizeProjectEditor({ safeZonePreset: "reels" }).safeZonePreset).toBe("reels");
		expect(normalizeProjectEditor({ safeZonePreset: "shorts" }).safeZonePreset).toBe("shorts");
		expect(normalizeProjectEditor({ safeZonePreset: "broken" as never }).safeZonePreset).toBe(
			"off",
		);
	});

	it("strips legacy wallpaper choices from normalized projects", () => {
		expect(normalizeProjectEditor({ wallpaper: "/wallpapers/wallpaper1.jpg" }).wallpaper).toBe(
			NO_BACKGROUND_WALLPAPER,
		);
	});

	it("preserves CTA block and animation metadata on annotations", () => {
		const normalized = normalizeProjectEditor({
			annotationRegions: [
				{
					id: "annotation-1",
					startMs: 100,
					endMs: 2200,
					type: "text",
					content: "Subscribe on YouTube",
					position: { x: 40, y: 12 },
					size: { width: 80, height: 16 },
					style: {
						color: "#ffffff",
						backgroundColor: "transparent",
						fontSize: 24,
						fontFamily: "system-ui",
						fontWeight: "bold",
						fontStyle: "normal",
						textDecoration: "none",
						textAlign: "left",
					},
					zIndex: 5,
					ctaBlock: {
						service: "youtube",
						eyebrow: "YOUTUBE",
						variant: "social-pill",
					},
					animation: {
						enterPreset: "typewriter",
						exitPreset: "keyboard-delete",
						enterDurationMs: 700,
						exitDurationMs: 500,
					},
				},
			],
		});

		expect(normalized.annotationRegions[0].ctaBlock).toEqual({
			service: "youtube",
			eyebrow: "YOUTUBE",
			variant: "social-pill",
		});
		expect(normalized.annotationRegions[0].animation).toEqual({
			enterPreset: "typewriter",
			exitPreset: "keyboard-delete",
			enterDurationMs: 700,
			exitDurationMs: 500,
		});
	});
});

it("creates stable snapshots for identical project state", () => {
	const media = {
		screenVideoPath: "/tmp/screen.webm",
		webcamVideoPath: "/tmp/webcam.webm",
		micAudioPath: "/tmp/mic.webm",
		systemAudioPath: "/tmp/system.webm",
	};
	const editor = normalizeProjectEditor({
		wallpaper: "/wallpapers/wallpaper1.jpg",
		shadowIntensity: 0,
		showBlur: false,
		mouseSpotlightEnabled: true,
		motionBlurAmount: 0,
		borderRadius: 0,
		padding: 50,
		screenFramingMode: "manual",
		screenPosition: { cx: 0.5, cy: 0.5 },
		cropRegion: { x: 0, y: 0, width: 1, height: 1 },
		zoomRegions: [],
		trimRegions: [],
		speedRegions: [],
		annotationRegions: [],
		aspectRatio: "16:9",
		webcamLayoutPreset: "picture-in-picture",
		webcamBackgroundMode: "original",
		webcamCutoutBackend: "mediapipe",
		webcamBackgroundImagePath: null,
		webcamBackgroundVideoPath: null,
		webcamAiCutoutVideoPath: null,
		webcamSegmentationModelPath: null,
		webcamMaskShape: "circle",
		webcamContentPosition: { cx: 0.5, cy: 0.5 },
		webcamScale: 1.4,
		webcamNoiseReduction: 32,
		webcamStackPosition: "bottom",
		micAudio: {
			enabled: true,
			baseGain: 1,
			automationPoints: [],
			pluginChain: { enabled: true, plugins: [] },
		},
		systemAudio: {
			enabled: true,
			baseGain: 1,
			automationPoints: [],
			pluginChain: { enabled: true, plugins: [] },
		},
		audioDucking: {
			enabled: false,
			amount: 0.6,
			threshold: 0.035,
			attackMs: 90,
			releaseMs: 260,
		},
		exportQuality: "good",
		exportFormat: "mp4",
		gifFrameRate: 15,
		gifLoop: true,
		gifSizePreset: "medium",
	});

	expect(createProjectSnapshot(media, editor)).toBe(createProjectSnapshot(media, editor));
});

it("detects unsaved changes from differing snapshots", () => {
	expect(hasProjectUnsavedChanges(null, null)).toBe(false);
	expect(hasProjectUnsavedChanges("same", "same")).toBe(false);
	expect(hasProjectUnsavedChanges("current", "baseline")).toBe(true);
});
