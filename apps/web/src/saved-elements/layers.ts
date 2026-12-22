import { allTracks, mapElements, mapElementsDeep } from "@/groups/tree";
import { renameLinkIds } from "@/linking/links";
import type { SceneTracks, TimelineElement } from "@/timeline/types";

/** Ids of the media files the layers use, also inside groups. */
export function usedMediaIds(tracks: SceneTracks): Set<string> {
	const ids = new Set<string>();
	mapElementsDeep({
		tracks,
		update: (element) => {
			if ("mediaId" in element) ids.add(element.mediaId);
			return element;
		},
	});
	return ids;
}

/** Leaves out decoded sound, which can't be stored and is made again when needed. */
export function toStorable(tracks: SceneTracks): SceneTracks {
	return mapElementsDeep({
		tracks,
		update: (element) => {
			if (element.type !== "audio") return element;
			const { buffer: _buffer, ...rest } = element;
			return rest;
		},
	});
}

/** A fresh copy of saved layers for a timeline, starting at `time`. */
export function placeLayers({
	tracks,
	time,
	mediaIds,
	createId,
}: {
	tracks: SceneTracks;
	time: number;
	/** From the ids in the saved layers to the ids in this project. */
	mediaIds: ReadonlyMap<string, string>;
	createId: () => string;
}): SceneTracks {
	const renamed = new Map(
		allTracks(tracks).flatMap((track) =>
			track.elements.map(({ id }) => [id, createId()] as const),
		),
	);
	const withMedia = mapElementsDeep({
		tracks,
		update: (element) => {
			const mediaId =
				"mediaId" in element ? mediaIds.get(element.mediaId) : undefined;
			return mediaId === undefined
				? element
				: ({ ...element, mediaId } as TimelineElement);
		},
	});
	const placed = mapElements({
		tracks: withMedia,
		update: (element) =>
			renameLinkIds({
				element: {
					...element,
					id: renamed.get(element.id) ?? element.id,
					startTime: element.startTime + time,
				} as TimelineElement,
				renamed,
			}),
	});
	const withNewId = <TTrack extends { id: string }>(track: TTrack): TTrack => ({
		...track,
		id: createId(),
	});
	return {
		overlay: placed.overlay.map(withNewId),
		main: withNewId(placed.main),
		audio: placed.audio.map(withNewId),
	};
}

/** Adds layers above everything else, keeping their own order. */
export function stackLayers({
	tracks,
	layers,
}: {
	tracks: SceneTracks;
	layers: SceneTracks;
}): SceneTracks {
	const main = { ...layers.main, name: "Video track" };
	return {
		...tracks,
		overlay: [
			...[...layers.overlay, main].filter(({ elements }) => elements.length > 0),
			...tracks.overlay,
		],
		audio: [
			...tracks.audio,
			...layers.audio.filter(({ elements }) => elements.length > 0),
		],
	};
}

/** What to call it until the user gives it a name. */
export function describeLayers(tracks: SceneTracks): string {
	const elements = allTracks(tracks).flatMap(
		(track) => track.elements as TimelineElement[],
	);
	const [first] = elements;
	if (!first) return "Element";
	const text =
		first.type === "text" && typeof first.params.content === "string"
			? first.params.content.replace(/\s+/g, " ").trim()
			: "";
	const name = (text || first.name).slice(0, 40);
	return elements.length > 1 ? `${name} + ${elements.length - 1}` : name;
}
