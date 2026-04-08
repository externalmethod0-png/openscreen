const TARGET_WHISPER_SAMPLE_RATE = 16_000;

function clampPcmSample(value: number): number {
	return Math.max(-1, Math.min(1, value));
}

function writeAscii(view: DataView, offset: number, value: string) {
	for (let index = 0; index < value.length; index += 1) {
		view.setUint8(offset + index, value.charCodeAt(index));
	}
}

function encodeMono16BitWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
	const bytesPerSample = 2;
	const dataSize = samples.length * bytesPerSample;
	const buffer = new ArrayBuffer(44 + dataSize);
	const view = new DataView(buffer);

	writeAscii(view, 0, "RIFF");
	view.setUint32(4, 36 + dataSize, true);
	writeAscii(view, 8, "WAVE");
	writeAscii(view, 12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * bytesPerSample, true);
	view.setUint16(32, bytesPerSample, true);
	view.setUint16(34, 16, true);
	writeAscii(view, 36, "data");
	view.setUint32(40, dataSize, true);

	let offset = 44;
	for (let index = 0; index < samples.length; index += 1) {
		const sample = clampPcmSample(samples[index]);
		const pcmValue = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
		view.setInt16(offset, Math.round(pcmValue), true);
		offset += bytesPerSample;
	}

	return buffer;
}

function downmixToMono(audioBuffer: AudioBuffer): Float32Array {
	const { numberOfChannels, length } = audioBuffer;
	const mono = new Float32Array(length);

	for (let channelIndex = 0; channelIndex < numberOfChannels; channelIndex += 1) {
		const channelData = audioBuffer.getChannelData(channelIndex);
		for (let sampleIndex = 0; sampleIndex < length; sampleIndex += 1) {
			mono[sampleIndex] += channelData[sampleIndex] / numberOfChannels;
		}
	}

	return mono;
}

function resampleLinear(
	source: Float32Array,
	sourceSampleRate: number,
	targetSampleRate: number,
): Float32Array {
	if (sourceSampleRate === targetSampleRate) {
		return source.slice();
	}

	const ratio = sourceSampleRate / targetSampleRate;
	const targetLength = Math.max(1, Math.round(source.length / ratio));
	const output = new Float32Array(targetLength);

	for (let index = 0; index < targetLength; index += 1) {
		const sourcePosition = index * ratio;
		const leftIndex = Math.floor(sourcePosition);
		const rightIndex = Math.min(source.length - 1, leftIndex + 1);
		const mix = sourcePosition - leftIndex;
		output[index] = source[leftIndex] * (1 - mix) + source[rightIndex] * mix;
	}

	return output;
}

export async function extractWhisperAudioPcm(
	videoPath: string,
): Promise<{ samples: Float32Array; durationMs: number }> {
	const result = await window.electronAPI.readBinaryFile(videoPath);
	if (!result.success || !result.data) {
		throw new Error(result.message || result.error || "Failed to read the source video.");
	}

	const AudioContextCtor =
		window.AudioContext ||
		(window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
	if (!AudioContextCtor) {
		throw new Error("Audio decoding is not supported in this environment.");
	}

	const audioContext = new AudioContextCtor();

	try {
		const decoded = await audioContext.decodeAudioData(result.data.slice(0));
		const mono = downmixToMono(decoded);
		return {
			samples: resampleLinear(mono, decoded.sampleRate, TARGET_WHISPER_SAMPLE_RATE),
			durationMs: Math.round(decoded.duration * 1000),
		};
	} catch (error) {
		throw new Error(
			error instanceof Error
				? error.message
				: "Failed to decode the video's audio track for transcription.",
		);
	} finally {
		void audioContext.close().catch(() => undefined);
	}
}

export async function extractWhisperAudioWav(
	videoPath: string,
): Promise<{
	wavData: ArrayBuffer;
	durationMs: number;
	sampleRate: number;
	samples: Float32Array;
}> {
	const { samples, durationMs } = await extractWhisperAudioPcm(videoPath);

	return {
		wavData: encodeMono16BitWav(samples, TARGET_WHISPER_SAMPLE_RATE),
		durationMs,
		sampleRate: TARGET_WHISPER_SAMPLE_RATE,
		samples,
	};
}
