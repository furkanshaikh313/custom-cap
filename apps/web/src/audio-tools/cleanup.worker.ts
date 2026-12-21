/// <reference lib="webworker" />
import { applyCleanup, type AudioCleanupSettings } from "./cleanup";

interface CleanupRequest {
	id: number;
	channels: Float32Array[];
	sampleRate: number;
	settings: AudioCleanupSettings;
}

self.onmessage = (event: MessageEvent<CleanupRequest>) => {
	const { id, channels, sampleRate, settings } = event.data;
	try {
		const result = applyCleanup(channels, sampleRate, settings);
		(self as unknown as Worker).postMessage(
			{ id, channels: result },
			result.map((channel) => channel.buffer as ArrayBuffer),
		);
	} catch (error) {
		(self as unknown as Worker).postMessage({ id, error: String(error) });
	}
};
