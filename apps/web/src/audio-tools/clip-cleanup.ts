import type { AudioCapableElement } from "@/timeline/audio-state";
import { applyCleanup, isCleanupActive, type AudioCleanupSettings } from "./cleanup";

/** Reads a clip's cleanup options from its params (missing ones are off). */
export function readCleanupSettings(element: AudioCapableElement): AudioCleanupSettings {
	const intensity = element.params.enhanceVoiceIntensity;
	return {
		normalizeLoudness: element.params.normalizeLoudness === true,
		enhanceVoice: element.params.enhanceVoice === true,
		enhanceVoiceIntensity: typeof intensity === "number" ? intensity : 75,
		reduceNoise: element.params.reduceNoise === true,
	};
}

export function hasCleanup(element: AudioCapableElement): boolean {
	return isCleanupActive(readCleanupSettings(element));
}

export function cleanupCacheKey(settings: AudioCleanupSettings): string {
	if (!isCleanupActive(settings)) return "";
	return [
		settings.normalizeLoudness ? "n" : "",
		settings.enhanceVoice ? `e${Math.round(settings.enhanceVoiceIntensity)}` : "",
		settings.reduceNoise ? "r" : "",
	].join("");
}

let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, { resolve: (c: Float32Array[]) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
	if (workerFailed || typeof Worker === "undefined") return null;
	if (worker) return worker;
	try {
		worker = new Worker(new URL("./cleanup.worker.ts", import.meta.url), { type: "module" });
		worker.onmessage = (event: MessageEvent<{ id: number; channels?: Float32Array[]; error?: string }>) => {
			const request = pending.get(event.data.id);
			if (!request) return;
			pending.delete(event.data.id);
			if (event.data.channels) request.resolve(event.data.channels);
			else request.reject(new Error(event.data.error ?? "Audio cleanup failed"));
		};
		worker.onerror = () => {
			workerFailed = true;
			worker = null;
			for (const request of pending.values()) request.reject(new Error("Audio cleanup worker failed"));
			pending.clear();
		};
		return worker;
	} catch {
		workerFailed = true;
		return null;
	}
}

async function runCleanup(
	channels: Float32Array[],
	sampleRate: number,
	settings: AudioCleanupSettings,
): Promise<Float32Array[]> {
	const target = getWorker();
	if (target) {
		try {
			return await new Promise<Float32Array[]>((resolve, reject) => {
				const id = nextId++;
				pending.set(id, { resolve, reject });
				target.postMessage({ id, channels, sampleRate, settings });
			});
		} catch {
			// Fall through to the main thread.
		}
	}
	return applyCleanup(channels, sampleRate, settings);
}

const cache = new WeakMap<AudioBuffer, Map<string, Promise<AudioBuffer>>>();

/**
 * The source buffer with the clip's cleanup applied. Cached per decoded source
 * and settings, so trims, moves and replays reuse the work.
 */
export function getCleanedBuffer(buffer: AudioBuffer, settings: AudioCleanupSettings): Promise<AudioBuffer> {
	const key = cleanupCacheKey(settings);
	if (!key) return Promise.resolve(buffer);
	let entries = cache.get(buffer);
	if (!entries) {
		entries = new Map();
		cache.set(buffer, entries);
	}
	const existing = entries.get(key);
	if (existing) return existing;

	const promise = (async () => {
		// Copies: the worker takes ownership of what it is sent.
		const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c).slice());
		const cleaned = await runCleanup(channels, buffer.sampleRate, settings);
		const out = new AudioBuffer({
			length: buffer.length,
			numberOfChannels: buffer.numberOfChannels,
			sampleRate: buffer.sampleRate,
		});
		cleaned.forEach((channel, c) => out.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
		return out;
	})();
	promise.catch(() => entries?.delete(key));
	entries.set(key, promise);
	return promise;
}
