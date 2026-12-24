import { useRef } from "react";
import { useEditor } from "@/editor/use-editor";
import type { MediaTime } from "@/wasm";

const SCRUB_INTERVAL_MS = 100;

/**
 * The time at the playhead, for panels. While scrubbing they follow a few times
 * a second, so that drawing them doesn't hold up the playhead and the picture.
 */
export function usePlayheadTime(): MediaTime {
	const last = useRef<{ time: MediaTime; at: number } | null>(null);
	return useEditor((editor) => {
		const now = performance.now();
		if (
			last.current &&
			editor.playback.getIsScrubbing() &&
			now - last.current.at < SCRUB_INTERVAL_MS
		) {
			return last.current.time;
		}
		const time = editor.playback.getCurrentTime();
		if (time !== last.current?.time) last.current = { time, at: now };
		return time;
	});
}
