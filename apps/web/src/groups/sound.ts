import type {
	AudioElement,
	SceneTracks,
	TimelineElement,
	VideoElement,
} from "@/timeline";
import { placeOnOuterTimeline } from "./crop";
import { allTracks, isGroup, type GroupElement } from "./tree";

type AudibleElement = AudioElement | VideoElement;

function soundOf(group: GroupElement): AudibleElement[] {
	return allTracks(withGroupSound(group.group.tracks)).flatMap((track) =>
		"muted" in track && track.muted
			? []
			: (track.elements as TimelineElement[]).flatMap((element) => {
					if (element.type !== "audio" && element.type !== "video") return [];
					const placed = placeOnOuterTimeline({ element, group });
					// Copies of a group hold elements with the same ids.
					return placed
						? [{ ...placed, id: `${group.id}/${element.id}` } as AudibleElement]
						: [];
				}),
	);
}

/** Adds the sound of clips inside groups as ordinary clips. Only for reading sound. */
export function withGroupSound(tracks: SceneTracks): SceneTracks {
	const sounds = allTracks(tracks).flatMap((track) =>
		(track.elements as TimelineElement[]).filter(isGroup).flatMap(soundOf),
	);
	if (sounds.length === 0) return tracks;
	return {
		...tracks,
		overlay: [
			...tracks.overlay,
			{
				id: "group-video-sound",
				name: "",
				type: "video",
				muted: false,
				hidden: false,
				elements: sounds.filter(
					(element): element is VideoElement => element.type === "video",
				),
			},
		],
		audio: [
			...tracks.audio,
			{
				id: "group-sound",
				name: "",
				type: "audio",
				muted: false,
				elements: sounds.filter(
					(element): element is AudioElement => element.type === "audio",
				),
			},
		],
	};
}
