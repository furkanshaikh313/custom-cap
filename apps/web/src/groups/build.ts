import type {
	ElementRef,
	OverlayTrack,
	SceneTracks,
	TimelineElement,
	TimelineTrack,
	VideoTrack,
} from "@/timeline/types";
import type { MediaTime } from "@/wasm";
import { allTracks, mapElements } from "./tree";

/** Takes layers off a timeline and gives them one of their own, starting at zero. */
export function takeLayers({
	tracks,
	elements,
	createId,
	allowAudioOnly = false,
}: {
	tracks: SceneTracks;
	elements: readonly ElementRef[];
	createId: () => string;
	allowAudioOnly?: boolean;
}): {
	/** The timeline without the layers. */
	remaining: SceneTracks;
	inside: SceneTracks;
	startTime: MediaTime;
	duration: MediaTime;
	/** Where the group goes among the overlay tracks. */
	insertIndex: number;
} | null {
	const ids = new Set(elements.map(({ elementId }) => elementId));
	const isTaken = (element: TimelineElement) => ids.has(element.id);
	const taken = allTracks(tracks).flatMap((track) =>
		(track.elements as TimelineElement[]).filter(isTaken),
	);
	if (!taken.some(({ type }) => allowAudioOnly || type !== "audio")) return null;

	const startTime = Math.min(...taken.map((element) => element.startTime));
	const endTime = Math.max(
		...taken.map((element) => element.startTime + element.duration),
	);
	const moveTrack = <TTrack extends TimelineTrack>(track: TTrack): TTrack =>
		({
			...track,
			id: createId(),
			elements: (track.elements as TimelineElement[])
				.filter(isTaken)
				.map((element) => ({
					...element,
					startTime: element.startTime - startTime,
				})),
		}) as TTrack;
	const hasTaken = (track: TimelineTrack) =>
		(track.elements as TimelineElement[]).some(isTaken);
	const topmost = tracks.overlay.findIndex(hasTaken);

	return {
		remaining: mapElements({
			tracks,
			update: (element) => (isTaken(element) ? null : element),
		}),
		inside: {
			overlay: tracks.overlay.filter(hasTaken).map(moveTrack),
			main: moveTrack(tracks.main),
			audio: tracks.audio.filter(hasTaken).map(moveTrack),
		},
		startTime: startTime as MediaTime,
		duration: (endTime - startTime) as MediaTime,
		insertIndex: topmost === -1 ? tracks.overlay.length : topmost,
	};
}

/** Puts a group's tracks back where the group was. */
export function spreadTracks({
	tracks,
	groupTrackId,
	groupId,
	inside,
	createId,
}: {
	tracks: SceneTracks;
	groupTrackId: string;
	groupId: string;
	/** The group's timeline, already moved to the outer timeline's times. */
	inside: SceneTracks;
	createId: () => string;
}): { tracks: SceneTracks; placed: ElementRef[] } {
	const withNewId = <TTrack extends TimelineTrack>(track: TTrack): TTrack => ({
		...track,
		id: createId(),
	});
	const main: VideoTrack = { ...inside.main, name: "Video track" };
	const overlay = ([...inside.overlay, main] as OverlayTrack[])
		.filter((track) => track.elements.length > 0)
		.map(withNewId);
	const audio = inside.audio
		.filter((track) => track.elements.length > 0)
		.map(withNewId);
	const without = mapElements({
		tracks,
		update: (element) => (element.id === groupId ? null : element),
	});
	const index = tracks.overlay.findIndex(({ id }) => id === groupTrackId);
	return {
		tracks: {
			...without,
			overlay: [
				...without.overlay.slice(0, index),
				...overlay,
				...without.overlay.slice(index),
			],
			audio: [...without.audio, ...audio],
		},
		placed: [...overlay, ...audio].flatMap((track) =>
			track.elements.map((element) => ({
				trackId: track.id,
				elementId: element.id,
			})),
		),
	};
}
