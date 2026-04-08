import { describe, expect, it } from "vitest";
import { parseBackgroundRemoverInstallProgressLine } from "./backgroundRemover";

describe("parseBackgroundRemoverInstallProgressLine", () => {
	it("parses valid progress markers", () => {
		expect(
			parseBackgroundRemoverInstallProgressLine(
				"::progress::55|torch|Installing torch with CUDA 11.8",
			),
		).toEqual({
			stage: "torch",
			percent: 55,
			message: "Installing torch with CUDA 11.8",
		});
	});

	it("rejects non-marker lines", () => {
		expect(parseBackgroundRemoverInstallProgressLine("Collecting torch")).toBeNull();
	});

	it("rejects malformed markers", () => {
		expect(parseBackgroundRemoverInstallProgressLine("::progress::abc|torch|Bad")).toBeNull();
		expect(parseBackgroundRemoverInstallProgressLine("::progress::15|unknown|Bad")).toBeNull();
		expect(parseBackgroundRemoverInstallProgressLine("::progress::15|torch|")).toBeNull();
	});
});
