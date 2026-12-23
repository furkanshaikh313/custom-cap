import { z } from "zod";
import type { EditorCore } from "@/core";
import {
	type MediaTime,
	mediaTimeFromSeconds,
	roundFrameTime,
	TICKS_PER_SECOND,
} from "@/wasm";

export const seconds = z.number().min(0).max(360_000);

/** Seconds, exact enough to give the same moment back. */
export const toSeconds = (ticks: number) =>
	Math.round((ticks / TICKS_PER_SECOND) * 1e6) / 1e6;

export const toTicks = (value: number) => mediaTimeFromSeconds({ seconds: value });

/** The nearest frame, where everything on the timeline goes. */
export function toFrame({
	editor,
	value,
}: {
	editor: EditorCore;
	value: number;
}): MediaTime {
	return roundFrameTime({
		time: toTicks(value),
		fps: editor.project.getActive().settings.fps,
	});
}
