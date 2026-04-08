import type {
	WebcamCutoutPostprocessParams,
	WebcamCutoutPostprocessResult,
} from "./webcamCutoutPostprocess";

interface PendingRequest {
	resolve: (result: WebcamCutoutPostprocessResult) => void;
	reject: (error: Error) => void;
}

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

export class WebcamCutoutWorkerClient {
	private worker: Worker | null = null;
	private requests = new Map<number, PendingRequest>();
	private nextRequestId = 1;
	private disabled = false;

	private getWorker(): Worker | null {
		if (this.disabled || typeof Worker === "undefined") {
			return null;
		}

		if (!this.worker) {
			try {
				this.worker = new Worker(new URL("./webcamCutout.worker.ts", import.meta.url), {
					type: "module",
				});
				this.worker.addEventListener("message", this.handleMessage);
				this.worker.addEventListener("error", this.handleError);
			} catch {
				this.disabled = true;
				this.worker = null;
			}
		}

		return this.worker;
	}

	private handleMessage = (event: MessageEvent<WebcamCutoutWorkerResponse>) => {
		const request = this.requests.get(event.data.requestId);
		if (!request) {
			return;
		}

		this.requests.delete(event.data.requestId);

		if ("error" in event.data) {
			request.reject(new Error(event.data.error));
			return;
		}

		request.resolve({
			alphaMask: event.data.alphaMask,
			compositedRgba: event.data.compositedRgba,
		});
	};

	private handleError = (event: ErrorEvent) => {
		const error = new Error(event.message || "Webcam cutout worker failed");
		for (const request of this.requests.values()) {
			request.reject(error);
		}
		this.requests.clear();
		this.dispose();
		this.disabled = true;
	};

	async postprocess(
		params: WebcamCutoutPostprocessParams,
	): Promise<WebcamCutoutPostprocessResult> {
		const worker = this.getWorker();
		if (!worker) {
			throw new Error("Webcam cutout worker is unavailable");
		}

		const requestId = this.nextRequestId++;
		const message = { requestId, ...params };
		const transferables: Transferable[] =
			params.maskType === "confidence"
				? [params.sourceRgba.buffer, params.maskValues.buffer]
				: [params.sourceRgba.buffer, params.maskValues.buffer];

		return await new Promise<WebcamCutoutPostprocessResult>((resolve, reject) => {
			this.requests.set(requestId, { resolve, reject });

			try {
				worker.postMessage(message, transferables);
			} catch (error) {
				this.requests.delete(requestId);
				reject(
					error instanceof Error
						? error
						: new Error("Failed to send webcam cutout work to the worker"),
				);
			}
		});
	}

	dispose(): void {
		if (this.worker) {
			this.worker.removeEventListener("message", this.handleMessage);
			this.worker.removeEventListener("error", this.handleError);
			this.worker.terminate();
			this.worker = null;
		}

		for (const request of this.requests.values()) {
			request.reject(new Error("Webcam cutout worker was disposed"));
		}
		this.requests.clear();
	}
}
