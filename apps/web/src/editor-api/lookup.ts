import type { EditorCore } from "@/core";
import { allTracks, collectElementsDeep } from "@/groups/tree";
import type { MediaAsset } from "@/media/types";
import type { ElementRef, TimelineElement, TimelineTrack } from "@/timeline";
import { CommandError } from "./command";

export interface FoundElement {
	ref: ElementRef;
	track: TimelineTrack;
	element: TimelineElement;
}

export const openTracks = (editor: EditorCore) =>
	allTracks(editor.scenes.getActiveScene().tracks);

export function findElement({
	editor,
	id,
}: {
	editor: EditorCore;
	id: string;
}): FoundElement {
	for (const track of openTracks(editor)) {
		const element = track.elements.find((item) => item.id === id);
		if (element) {
			return { ref: { trackId: track.id, elementId: id }, track, element };
		}
	}
	const isElsewhere = collectElementsDeep(editor.scenes.getRootScene().tracks).some(
		(element) => element.id === id,
	);
	throw new CommandError(
		isElsewhere
			? `Element "${id}" isn't on the timeline that is open. Use groups.open or groups.leave to get to it.`
			: `There is no element "${id}". timeline.get lists them.`,
	);
}

export const findElements = ({
	editor,
	ids,
}: {
	editor: EditorCore;
	ids: readonly string[];
}): FoundElement[] => ids.map((id) => findElement({ editor, id }));

export function findTrack({
	editor,
	id,
}: {
	editor: EditorCore;
	id: string;
}): TimelineTrack {
	const track = openTracks(editor).find((item) => item.id === id);
	if (track) return track;
	throw new CommandError(`There is no track "${id}". timeline.get lists them.`);
}

export function findMedia({
	editor,
	id,
}: {
	editor: EditorCore;
	id: string;
}): MediaAsset {
	const asset = editor.media.getAssets().find((item) => item.id === id);
	if (asset) return asset;
	throw new CommandError(`There is no media "${id}". media.list lists it.`);
}

/** One of a fixed set, by id. */
export function pickById<T>({
	items,
	id,
	getId,
	what,
	listedBy,
}: {
	items: readonly T[];
	id: string;
	getId: (item: T) => string;
	what: string;
	listedBy: string;
}): T {
	const item = items.find((candidate) => getId(candidate) === id);
	if (item) return item;
	throw new CommandError(`There is no ${what} "${id}". ${listedBy} lists them.`);
}
