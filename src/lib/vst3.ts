import type { AudioPluginInstance, Vst3PluginDescriptor } from "@/components/video-editor/types";

function normalizePluginNameFromPath(filePath: string): string {
	return filePath.split(/[\\/]/).pop()?.replace(/\.vst3$/i, "") || "VST3 Plugin";
}

export function createAudioPluginInstanceFromVst3Descriptor(
	descriptor: Vst3PluginDescriptor,
): AudioPluginInstance {
	return {
		id: `vst3-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		format: "vst3",
		name: descriptor.name?.trim() || normalizePluginNameFromPath(descriptor.filePath),
		filePath: descriptor.filePath,
		vendor: descriptor.vendor,
		version: descriptor.version ?? null,
		enabled: true,
		bypassed: false,
		supportsEditor: descriptor.supportsEditor ?? true,
		parameters: [],
	};
}

export function mergeVst3PluginDescriptors(
	existing: readonly Vst3PluginDescriptor[],
	next: readonly Vst3PluginDescriptor[],
): Vst3PluginDescriptor[] {
	const merged = new Map<string, Vst3PluginDescriptor>();

	for (const descriptor of existing) {
		merged.set(descriptor.filePath, descriptor);
	}

	for (const descriptor of next) {
		merged.set(descriptor.filePath, descriptor);
	}

	return [...merged.values()].sort((left, right) => left.name.localeCompare(right.name));
}
