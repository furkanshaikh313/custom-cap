import { getElementLocalTime, hasKeyframesForPath } from "@/animation";
import type { ParamValues } from "@/params";
import { buildTransformFromParams, type Transform } from "@/rendering";
import { resolveTransformAtTime } from "@/rendering/animation-values";
import type {
	SceneTracks,
	TimelineElement,
	TimelineTrack,
} from "@/timeline/types";
import {
	applyLink,
	removeLink,
	resolveMissingParent,
	resolveParentWorld,
	resolveWorldTransform,
	type ElementIndex,
	type LinkChange,
} from "./links";

const TRANSFORM_PATHS = [
	"transform.positionX",
	"transform.positionY",
	"transform.scaleX",
	"transform.scaleY",
	"transform.rotate",
] as const;

export function indexElements({
	tracks,
}: {
	tracks: SceneTracks;
}): Map<string, TimelineElement> {
	const index = new Map<string, TimelineElement>();
	for (const track of [...tracks.overlay, tracks.main]) {
		for (const element of track.elements) index.set(element.id, element);
	}
	return index;
}

export function hasTransformKeyframes({
	element,
}: {
	element: TimelineElement;
}): boolean {
	return TRANSFORM_PATHS.some((propertyPath) =>
		hasKeyframesForPath({ animations: element.animations, propertyPath }),
	);
}

/** A layer's own position, scale and rotation at a timeline time, ignoring links. */
export function ownTransformAt({
	element,
	time,
}: {
	element: TimelineElement;
	time: number;
}): Transform {
	return resolveTransformAtTime({
		baseTransform: buildTransformFromParams({ params: element.params }),
		animations: element.animations,
		localTime: getElementLocalTime({
			timelineTime: time,
			elementStartTime: element.startTime,
			elementDuration: element.duration,
		}),
	});
}

/** Where a layer is on the canvas at a timeline time, including everything it follows. */
export function worldTransformAt({
	element,
	time,
	index,
}: {
	element: TimelineElement;
	time: number;
	index: ElementIndex<TimelineElement>;
}): Transform {
	return element.link
		? resolveWorldTransform({ element, time, index, ownTransformAt })
		: ownTransformAt({ element, time });
}

export function parentWorldAt({
	element,
	time,
	index,
}: {
	element: TimelineElement;
	time: number;
	index: ElementIndex<TimelineElement>;
}): Transform | null {
	return resolveParentWorld({ element, time, index, ownTransformAt });
}

/** Converts between a layer's own values and its place on the canvas at one moment. */
export function createLinkConverter({
	element,
	time,
	tracks,
}: {
	element: TimelineElement;
	time: number;
	tracks: SceneTracks;
}): {
	toWorld: (own: Transform) => Transform;
	toOwn: (world: Transform) => Transform;
} {
	if (!element.link) {
		return { toWorld: (own) => own, toOwn: (world) => world };
	}
	const parentWorld = parentWorldAt({
		element,
		time,
		index: indexElements({ tracks }),
	});
	return {
		toWorld: (transform) => applyLink({ element, transform, parentWorld }),
		toOwn: (world) => removeLink({ element, world, parentWorld }),
	};
}

export function transformToParams({
	params,
	transform,
}: {
	params: ParamValues;
	transform: Transform;
}): ParamValues {
	return {
		...params,
		"transform.positionX": transform.position.x,
		"transform.positionY": transform.position.y,
		"transform.scaleX": transform.scaleX,
		"transform.scaleY": transform.scaleY,
		"transform.rotate": transform.rotate,
	};
}

export function linkChangeToPatch({
	element,
	change,
}: {
	element: TimelineElement;
	change: LinkChange;
}): Partial<TimelineElement> {
	return {
		link: change.link,
		...(change.transform
			? {
					params: transformToParams({
						params: element.params,
						transform: change.transform,
					}),
				}
			: {}),
	};
}

/**
 * Keeps layers in place when an edit removes what they follow. Runs on every
 * track change, so deleting a layer, a track or a media file all behave alike.
 */
export function releaseOrphanedLinks({
	before,
	after,
	time,
}: {
	before: SceneTracks;
	after: SceneTracks;
	time: number;
}): SceneTracks {
	const afterIndex = indexElements({ tracks: after });
	const hasOrphan = [...afterIndex.values()].some(
		({ link }) => link?.parentId && !afterIndex.has(link.parentId),
	);
	if (!hasOrphan) return after;

	const beforeIndex = indexElements({ tracks: before });
	const releaseTrack = <TTrack extends TimelineTrack>(track: TTrack): TTrack =>
		({
			...track,
			elements: track.elements.map((element) => {
				const change = resolveMissingParent<TimelineElement>({
					element,
					before: beforeIndex,
					after: afterIndex,
					time,
					ownTransformAt,
					hasTransformKeyframes: hasTransformKeyframes({ element }),
				});
				return change
					? { ...element, ...linkChangeToPatch({ element, change }) }
					: element;
			}),
		}) as TTrack;
	return {
		...after,
		overlay: after.overlay.map(releaseTrack),
		main: releaseTrack(after.main),
	};
}

export function mapSceneElements({
	tracks,
	update,
}: {
	tracks: SceneTracks;
	update: (element: TimelineElement) => TimelineElement;
}): SceneTracks {
	const mapTrack = <TTrack extends TimelineTrack>(track: TTrack): TTrack =>
		({ ...track, elements: track.elements.map(update) }) as TTrack;
	return {
		overlay: tracks.overlay.map(mapTrack),
		main: mapTrack(tracks.main),
		audio: tracks.audio.map(mapTrack),
	};
}
