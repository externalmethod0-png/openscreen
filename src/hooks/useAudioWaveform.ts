import { useEffect, useState } from "react";
import type { AudioWaveformOverview } from "@/lib/audioWaveform";
import { loadAudioWaveformOverview } from "@/lib/audioWaveform";

interface AudioWaveformState {
	data: AudioWaveformOverview | null;
	loading: boolean;
	error: string | null;
}

const EMPTY_STATE: AudioWaveformState = {
	data: null,
	loading: false,
	error: null,
};

export function useAudioWaveform(sourcePath?: string | null): AudioWaveformState {
	const [state, setState] = useState<AudioWaveformState>(EMPTY_STATE);

	useEffect(() => {
		const normalizedPath = typeof sourcePath === "string" ? sourcePath.trim() : "";
		if (!normalizedPath) {
			setState(EMPTY_STATE);
			return;
		}

		let cancelled = false;
		setState((previous) => ({
			data: previous.data?.sourcePath === normalizedPath ? previous.data : null,
			loading: true,
			error: null,
		}));

		void loadAudioWaveformOverview(normalizedPath)
			.then((data) => {
				if (cancelled) {
					return;
				}
				setState({
					data,
					loading: false,
					error: null,
				});
			})
			.catch((error) => {
				if (cancelled) {
					return;
				}
				setState({
					data: null,
					loading: false,
					error: error instanceof Error ? error.message : "Failed to load audio waveform.",
				});
			});

		return () => {
			cancelled = true;
		};
	}, [sourcePath]);

	return state;
}
