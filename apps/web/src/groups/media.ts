import { releaseOrphanedLinks } from "@/linking/resolve";
import type { SceneTracks } from "@/timeline";
import { hasMediaId } from "@/timeline/element-utils";
import { isGroup, mapElements, toGroupTime } from "./tree";

/** Takes every clip of a media file off a timeline, also inside groups. */
export function withoutMedia({
	tracks,
	mediaId,
	time,
}: {
	tracks: SceneTracks;
	mediaId: string;
	time: number;
}): SceneTracks {
	const after = mapElements({
		tracks,
		update: (element) => {
			if (hasMediaId(element) && element.mediaId === mediaId) return null;
			if (!isGroup(element)) return element;
			const inside = withoutMedia({
				tracks: element.group.tracks,
				mediaId,
				time: toGroupTime({ group: element, time }),
			});
			return inside === element.group.tracks
				? element
				: { ...element, group: { ...element.group, tracks: inside } };
		},
	});
	return after === tracks
		? tracks
		: releaseOrphanedLinks({ before: tracks, after, time });
}
