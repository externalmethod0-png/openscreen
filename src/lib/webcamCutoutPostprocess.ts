import {
	applyAlphaMaskToRgbaBuffer,
	blurAlphaMask,
	buildAlphaMaskFromCategoryMask,
	buildAlphaMaskFromConfidenceMask,
} from "./webcamCutoutMask";

interface WebcamCutoutSharedParams {
	sourceRgba: Uint8ClampedArray;
	maskWidth: number;
	maskHeight: number;
	outputWidth: number;
	outputHeight: number;
	blurStrength?: number;
}

export type WebcamCutoutPostprocessParams =
	| (WebcamCutoutSharedParams & {
			maskType: "confidence";
			maskValues: Float32Array;
			threshold?: number;
			feather?: number;
	  })
	| (WebcamCutoutSharedParams & {
			maskType: "category";
			maskValues: Uint8Array;
			foregroundCategory?: number;
	  });

export interface WebcamCutoutPostprocessResult {
	alphaMask: Uint8ClampedArray;
	compositedRgba: Uint8ClampedArray;
}

export function buildWebcamCutoutAlphaMask(
	params: WebcamCutoutPostprocessParams,
): Uint8ClampedArray {
	if (params.maskType === "confidence") {
		return buildAlphaMaskFromConfidenceMask({
			maskValues: params.maskValues,
			maskWidth: params.maskWidth,
			maskHeight: params.maskHeight,
			outputWidth: params.outputWidth,
			outputHeight: params.outputHeight,
			threshold: params.threshold,
			feather: params.feather,
		});
	}

	return buildAlphaMaskFromCategoryMask({
		maskValues: params.maskValues,
		maskWidth: params.maskWidth,
		maskHeight: params.maskHeight,
		outputWidth: params.outputWidth,
		outputHeight: params.outputHeight,
		foregroundCategory: params.foregroundCategory,
	});
}

export function postprocessWebcamCutout(
	params: WebcamCutoutPostprocessParams,
): WebcamCutoutPostprocessResult {
	let alphaMask = buildWebcamCutoutAlphaMask(params);

	if ((params.blurStrength ?? 0) > 0) {
		alphaMask = blurAlphaMask(
			alphaMask,
			params.outputWidth,
			params.outputHeight,
			params.blurStrength ?? 0,
		);
	}

	return {
		alphaMask,
		compositedRgba: applyAlphaMaskToRgbaBuffer(params.sourceRgba, alphaMask),
	};
}
