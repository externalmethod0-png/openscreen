/// <reference lib="webworker" />

import {
	postprocessWebcamCutout,
	type WebcamCutoutPostprocessParams,
} from "./webcamCutoutPostprocess";

type WebcamCutoutWorkerRequest = WebcamCutoutPostprocessParams & {
	requestId: number;
};

type WebcamCutoutWorkerResponse =
	| {
			requestId: number;
			alphaMask: Uint8ClampedArray;
			compositedRgba: Uint8ClampedArray;
	  }
	| {
			requestId: number;
			error: string;
	  };

const workerScope: DedicatedWorkerGlobalScope = self as DedicatedWorkerGlobalScope;

workerScope.addEventListener("message", (event: MessageEvent<WebcamCutoutWorkerRequest>) => {
	const { requestId, ...params } = event.data;

	try {
		const result = postprocessWebcamCutout(params);
		const response: WebcamCutoutWorkerResponse = {
			requestId,
			alphaMask: result.alphaMask,
			compositedRgba: result.compositedRgba,
		};
		workerScope.postMessage(response, [
			result.alphaMask.buffer,
			result.compositedRgba.buffer,
		]);
	} catch (error) {
		const response: WebcamCutoutWorkerResponse = {
			requestId,
			error: error instanceof Error ? error.message : String(error),
		};
		workerScope.postMessage(response);
	}
});

export {};
