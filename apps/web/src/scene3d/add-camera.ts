import { InsertElementCommand } from "@/commands/timeline/element/insert-element";
import type { EditorCore } from "@/core";
import { CAMERA_GRAPHIC_ID } from "@/graphics";
import { buildGraphicElement } from "@/timeline/element-utils";
import { type MediaTime, ZERO_MEDIA_TIME } from "@/wasm";
import { isCamera } from "./camera";

/** Adds a camera for the whole timeline, or selects the one that is already there. */
export function addCamera({ editor }: { editor: EditorCore }): void {
	const time = editor.playback.getCurrentTime();
	for (const track of editor.scenes.getActiveScene().tracks.overlay) {
		for (const element of track.elements) {
			const isHere =
				time >= element.startTime &&
				time < element.startTime + element.duration;
			if (isHere && isCamera(element)) {
				editor.selection.setSelectedElements({
					elements: [{ trackId: track.id, elementId: element.id }],
				});
				return;
			}
		}
	}
	const element = buildGraphicElement({
		definitionId: CAMERA_GRAPHIC_ID,
		startTime: ZERO_MEDIA_TIME,
	});
	const length = editor.timeline.getTotalDuration();
	editor.command.execute({
		command: new InsertElementCommand({
			element: {
				...element,
				duration: (length > 0 ? length : element.duration) as MediaTime,
			},
			placement: { mode: "auto" },
		}),
	});
}
