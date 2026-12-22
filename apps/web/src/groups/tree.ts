import type {
	GraphicElement,
	SceneTracks,
	TimelineElement,
	TimelineTrack,
} from "@/timeline/types";
import type { LayerGroup } from "./types";

export type GroupElement = GraphicElement & { group: LayerGroup };

/** Ids of the groups to open, from the outside in. */
export type GroupPath = readonly string[];

export function isGroup(
	element: TimelineElement | undefined | null,
): element is GroupElement {
	return element?.type === "graphic" && element.group !== undefined;
}

export function allTracks(tracks: SceneTracks): TimelineTrack[] {
	return [...tracks.overlay, tracks.main, ...tracks.audio];
}

export function findGroup({
	tracks,
	elementId,
}: {
	tracks: SceneTracks;
	elementId: string;
}): GroupElement | null {
	for (const track of tracks.overlay) {
		for (const element of track.elements) {
			if (element.id === elementId && isGroup(element)) return element;
		}
	}
	return null;
}

/** The timeline inside a group. Null when the path no longer leads anywhere. */
export function tracksAt({
	tracks,
	path,
}: {
	tracks: SceneTracks;
	path: GroupPath;
}): SceneTracks | null {
	let current = tracks;
	for (const elementId of path) {
		const group = findGroup({ tracks: current, elementId });
		if (!group) return null;
		current = group.group.tracks;
	}
	return current;
}

/** Changes every element of a timeline, leaving untouched tracks as they are. */
export function mapElements({
	tracks,
	update,
}: {
	tracks: SceneTracks;
	/** Null removes the element. */
	update: (element: TimelineElement) => TimelineElement | null;
}): SceneTracks {
	const mapTrack = <TTrack extends TimelineTrack>(track: TTrack): TTrack => {
		const elements = track.elements.flatMap((element) => update(element) ?? []);
		const isSame =
			elements.length === track.elements.length &&
			elements.every((element, index) => element === track.elements[index]);
		return isSame ? track : ({ ...track, elements } as TTrack);
	};
	const next = {
		overlay: tracks.overlay.map(mapTrack),
		main: mapTrack(tracks.main),
		audio: tracks.audio.map(mapTrack),
	};
	const isSame =
		next.main === tracks.main &&
		next.overlay.every((track, index) => track === tracks.overlay[index]) &&
		next.audio.every((track, index) => track === tracks.audio[index]);
	return isSame ? tracks : next;
}

/** The same, reaching into groups. Layers inside a group are changed first. */
export function mapElementsDeep({
	tracks,
	update,
}: {
	tracks: SceneTracks;
	update: (element: TimelineElement) => TimelineElement | null;
}): SceneTracks {
	return mapElements({
		tracks,
		update: (element) => {
			if (!isGroup(element)) return update(element);
			const inside = mapElementsDeep({ tracks: element.group.tracks, update });
			return update(
				inside === element.group.tracks
					? element
					: { ...element, group: { ...element.group, tracks: inside } },
			);
		},
	});
}

/** Puts a changed timeline back into the group it came from. */
export function replaceTracksAt({
	tracks,
	path,
	next,
}: {
	tracks: SceneTracks;
	path: GroupPath;
	next: SceneTracks;
}): SceneTracks {
	const [elementId, ...rest] = path;
	if (elementId === undefined) return next;
	return mapElements({
		tracks,
		update: (element) =>
			element.id === elementId && isGroup(element)
				? {
						...element,
						group: {
							...element.group,
							tracks: replaceTracksAt({
								tracks: element.group.tracks,
								path: rest,
								next,
							}),
						},
					}
				: element,
	});
}

/** Every element, including the ones inside groups. */
export function collectElementsDeep(tracks: SceneTracks): TimelineElement[] {
	return allTracks(tracks).flatMap((track) =>
		track.elements.flatMap((element) =>
			isGroup(element)
				? [element, ...collectElementsDeep(element.group.tracks)]
				: [element],
		),
	);
}

/** A moment outside a group as a moment on its own timeline, and back. */
export function toGroupTime({
	group,
	time,
}: {
	group: Pick<GroupElement, "startTime" | "trimStart">;
	time: number;
}): number {
	return time - group.startTime + group.trimStart;
}

export function fromGroupTime({
	group,
	time,
}: {
	group: Pick<GroupElement, "startTime" | "trimStart">;
	time: number;
}): number {
	return time - group.trimStart + group.startTime;
}

/** Everything a group's own timeline lasts. */
export function groupLength(tracks: SceneTracks): number {
	return Math.max(
		0,
		...allTracks(tracks).flatMap((track) =>
			track.elements.map((element) => element.startTime + element.duration),
		),
	);
}
