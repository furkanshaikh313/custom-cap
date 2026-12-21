import type { AudioCapableElement } from "@/timeline/audio-state";
import type { BeatMarkers } from "@/timeline";
import { getClipTimeAtSourceTime, retimeInSeconds } from "@/retime/resolve";
import { TICKS_PER_SECOND, addMediaTime, roundMediaTime, type MediaTime } from "@/wasm";

export function getBeatMarkers(element: { type: string; beats?: BeatMarkers }): BeatMarkers | null {
	return (element.type === "audio" || element.type === "video") && element.beats ? element.beats : null;
}

/** Times within the clip (seconds from its start) of the beats the clip's mode shows. */
export function getClipBeatTimes(element: AudioCapableElement): number[] {
	const markers = getBeatMarkers(element);
	if (!markers) return [];
	const source = markers.mode === "beats1" ? markers.downbeats : markers.beats;
	const trimStart = element.trimStart / TICKS_PER_SECOND;
	const duration = element.duration / TICKS_PER_SECOND;
	const retime = retimeInSeconds({ retime: element.retime, ticksPerSecond: TICKS_PER_SECOND });
	const times: number[] = [];
	for (const sourceTime of source) {
		if (sourceTime < trimStart) continue;
		const clipTime = getClipTimeAtSourceTime({ sourceTime: sourceTime - trimStart, retime });
		if (clipTime > duration + 1e-6) break;
		times.push(clipTime);
	}
	return times;
}

/** Timeline times of the clip's visible beat markers. */
export function getTimelineBeatTimes(element: AudioCapableElement): MediaTime[] {
	return getClipBeatTimes(element).map((clipTime) =>
		addMediaTime({ a: element.startTime, b: roundMediaTime({ time: clipTime * TICKS_PER_SECOND }) }),
	);
}
