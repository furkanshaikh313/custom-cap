import type { EditorCore } from "@/core";
import type { BeatMarkers } from "@/timeline";
import type { AudioCapableElement } from "@/timeline/audio-state";
import { decodeElementAudio } from "@/media/audio";
import { detectBeats } from "./beats";

export type BeatMode = "none" | BeatMarkers["mode"];

const analysisCache = new Map<string, Promise<Omit<BeatMarkers, "mode">>>();

function sourceKey(element: AudioCapableElement): string {
	if (element.type === "video") return `media:${element.mediaId}`;
	return element.sourceType === "upload" ? `media:${element.mediaId}` : `url:${element.sourceUrl}`;
}

async function analyse(editor: EditorCore, element: AudioCapableElement): Promise<Omit<BeatMarkers, "mode">> {
	const key = sourceKey(element);
	const cached = analysisCache.get(key);
	if (cached) return cached;
	const promise = (async () => {
		const buffer = await decodeElementAudio({ element, mediaAssets: editor.media.getAssets() });
		if (!buffer) throw new Error("This clip has no audio to analyse.");
		const channels = Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
		const { bpm, beats, downbeats } = detectBeats(channels, buffer.sampleRate);
		return { bpm, beats, downbeats };
	})();
	promise.catch(() => analysisCache.delete(key));
	analysisCache.set(key, promise);
	return promise;
}

/**
 * CapCut's "Auto mark beats": None clears the markers; Beats 1 marks the first
 * beat of each bar, Beats 2 every beat. One undo step.
 */
export async function setBeatMode({
	editor,
	trackId,
	element,
	mode,
}: {
	editor: EditorCore;
	trackId: string;
	element: AudioCapableElement;
	mode: BeatMode;
}): Promise<BeatMarkers | null> {
	let beats: BeatMarkers | undefined;
	if (mode !== "none") {
		const analysis = element.beats ?? (await analyse(editor, element));
		beats = { bpm: analysis.bpm, beats: analysis.beats, downbeats: analysis.downbeats, mode };
	}
	editor.timeline.updateElements({
		updates: [{ trackId, elementId: element.id, patch: { beats } }],
	});
	return beats ?? null;
}
