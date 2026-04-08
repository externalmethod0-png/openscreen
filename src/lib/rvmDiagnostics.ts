export type RvmBackgroundStatus = "ready" | "cpu-fallback" | "unavailable";

export interface RvmBackgroundDiagnostics {
	status: RvmBackgroundStatus;
	pythonPath: string | null;
	scriptPath: string | null;
	modelPath: string | null;
	modelFound: boolean;
	availableProviders: string[];
	activeProvider: string | null;
	cudaReady: boolean;
	message: string;
	error?: string | null;
}
