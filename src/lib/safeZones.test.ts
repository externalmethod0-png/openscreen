import { describe, expect, it } from "vitest";
import { resolveSafeZoneDefinition } from "./safeZones";

describe("safeZones", () => {
	it("returns null when safe zones are disabled", () => {
		expect(resolveSafeZoneDefinition("off")).toBeNull();
	});

	it("returns platform definitions for supported presets", () => {
		expect(resolveSafeZoneDefinition("tiktok")?.label).toBe("TikTok");
		expect(resolveSafeZoneDefinition("reels")?.label).toBe("Reels");
		expect(resolveSafeZoneDefinition("shorts")?.label).toBe("Shorts");
	});
});

