import { mapSceneElements, indexElements, releaseOrphanedLinks } from "@/linking/resolve";
import type { ElementRef, SceneTracks, TimelineElement } from "@/timeline/types";
import { takeLayers } from "./build";
import { mapElements } from "./tree";

/**
 * Takes layers off a timeline to live on their own. Layers that followed
 * something that isn't coming along stay where they are at `time`.
 */
export function isolateLayers({
	tracks,
	elements,
	time,
	createId,
	allowAudioOnly,
}: {
	tracks: SceneTracks;
	elements: readonly ElementRef[];
	time: number;
	createId: () => string;
	allowAudioOnly?: boolean;
}): ReturnType<typeof takeLayers> {
	const taken = takeLayers({ tracks, elements, createId, allowAudioOnly });
	if (!taken) return null;
	const ids = new Set(elements.map(({ elementId }) => elementId));
	const released = indexElements({
		tracks: releaseOrphanedLinks({
			before: tracks,
			after: mapElements({
				tracks,
				update: (element) => (ids.has(element.id) ? element : null),
			}),
			time,
		}),
	});
	return {
		...taken,
		inside: mapSceneElements({
			tracks: taken.inside,
			update: (element) => {
				const free = released.get(element.id);
				return free
					? ({ ...free, startTime: element.startTime } as TimelineElement)
					: element;
			},
		}),
	};
}
