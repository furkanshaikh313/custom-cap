import { getElementKeyframes, hasKeyframesForPath } from "@/animation";
import type { EditorCore } from "@/core";
import { frameRateToFloat } from "@/fps/utils";
import { allTracks, isGroup } from "@/groups/tree";
import type { MediaAsset } from "@/media/types";
import { isRetimableElement } from "@/timeline";
import type {
	SceneTracks,
	TimelineElement,
	TimelineTrack,
} from "@/timeline/types";
import { findElement } from "./lookup";
import { getSettings } from "./settings";
import { toSeconds } from "./time";

/** What an element is and where. Leaves out everything that is as usual. */
export function describeElement({
	element,
	isDeep = false,
}: {
	element: TimelineElement;
	/** Also lists what is inside groups. */
	isDeep?: boolean;
}): Record<string, unknown> {
	const keyframes = getElementKeyframes({ animations: element.animations });
	return {
		id: element.id,
		type: element.type,
		name: element.name,
		start: toSeconds(element.startTime),
		end: toSeconds(element.startTime + element.duration),
		duration: toSeconds(element.duration),
		...("mediaId" in element
			? { media: element.mediaId, sourceStart: toSeconds(element.trimStart) }
			: {}),
		...(element.type === "text" ? { text: element.params.content } : {}),
		...(element.type === "graphic" && !element.group
			? { shape: element.definitionId }
			: {}),
		...(element.type === "sticker" ? { sticker: element.stickerId } : {}),
		...(element.type === "effect" ? { effect: element.effectType } : {}),
		...(isRetimableElement(element) && element.retime
			? {
					speed: element.retime.rate,
					...(element.retime.curve ? { hasSpeedCurve: true } : {}),
				}
			: {}),
		...("hidden" in element && element.hidden ? { hidden: true } : {}),
		...(element.params.muted === true ? { muted: true } : {}),
		...("transitionIn" in element && element.transitionIn
			? {
					transitionIn: {
						type: element.transitionIn.type,
						duration: toSeconds(element.transitionIn.duration),
					},
				}
			: {}),
		...("effects" in element && element.effects?.length
			? { effects: element.effects.map(({ id, type }) => ({ id, type })) }
			: {}),
		...("masks" in element && element.masks?.length
			? { mask: element.masks[0].type }
			: {}),
		...(keyframes.length > 0 ? { keyframes: keyframes.length } : {}),
		...(element.link?.parentId ? { parent: element.link.parentId } : {}),
		...(isGroup(element)
			? {
					isGroup: true,
					...(isDeep
						? { tracks: describeTracks({ tracks: element.group.tracks, isDeep }) }
						: {}),
				}
			: {}),
	};
}

/** Everything about one element. */
export function describeElementFully(element: TimelineElement) {
	return {
		...describeElement({ element }),
		settings: Object.fromEntries(
			getSettings(element).map((setting) => [
				setting.key,
				element.params[setting.key] ?? setting.default,
			]),
		),
		...("effects" in element && element.effects
			? {
					effects: element.effects.map(({ id, type, enabled, params }) => ({
						id,
						type,
						enabled,
						settings: params,
					})),
				}
			: {}),
		...("masks" in element && element.masks?.[0]
			? {
					mask: {
						type: element.masks[0].type,
						settings: element.masks[0].params,
					},
				}
			: {}),
		...(isRetimableElement(element) && element.retime?.curve
			? { speedCurve: element.retime.curve.points }
			: {}),
		...("beats" in element && element.beats
			? {
					beats: {
						mode: element.beats.mode,
						bpm: element.beats.bpm,
						/** In seconds of the media, not of the timeline. */
						sourceTimes:
							element.beats.mode === "beats1"
								? element.beats.downbeats
								: element.beats.beats,
					},
				}
			: {}),
		...("credit" in element && element.credit ? { credit: element.credit } : {}),
		keyframes: getElementKeyframes({ animations: element.animations }).map(
			({ propertyPath, time, value, interpolation }) => ({
				property: propertyPath,
				time: toSeconds(time),
				value,
				interpolation,
			}),
		),
	};
}

export const isAnimated = ({
	element,
	property,
}: {
	element: TimelineElement;
	property: string;
}) => hasKeyframesForPath({ animations: element.animations, propertyPath: property });

function describeTrack({
	track,
	isMain,
	isDeep,
}: {
	track: TimelineTrack;
	isMain: boolean;
	isDeep: boolean;
}) {
	return {
		id: track.id,
		type: track.type,
		name: track.name,
		...(isMain ? { isMain: true } : {}),
		...("hidden" in track && track.hidden ? { hidden: true } : {}),
		...("muted" in track && track.muted ? { muted: true } : {}),
		elements: [...track.elements]
			.sort((a, b) => a.startTime - b.startTime)
			.map((element) => describeElement({ element, isDeep })),
	};
}

export const describeTracks = ({
	tracks,
	isDeep = false,
}: {
	tracks: SceneTracks;
	isDeep?: boolean;
}): unknown[] =>
	allTracks(tracks).map((track) =>
		describeTrack({ track, isMain: track === tracks.main, isDeep }),
	);

export function describeMedia(asset: MediaAsset) {
	return {
		id: asset.id,
		name: asset.name,
		type: asset.type,
		...(asset.duration ? { duration: asset.duration } : {}),
		...(asset.width ? { width: asset.width, height: asset.height } : {}),
		...(asset.fps ? { fps: asset.fps } : {}),
		...(asset.type === "video" ? { hasAudio: asset.hasAudio } : {}),
	};
}

export function describeProject(editor: EditorCore) {
	const { metadata, settings } = editor.project.getActive();
	return {
		id: metadata.id,
		name: metadata.name,
		width: settings.canvasSize.width,
		height: settings.canvasSize.height,
		fps: frameRateToFloat(settings.fps),
		background: settings.background,
		duration: toSeconds(editor.timeline.getTotalDuration()),
		playhead: toSeconds(editor.playback.getCurrentTime()),
		isPlaying: editor.playback.getIsPlaying(),
		scene: editor.scenes.getActiveScene().id,
		/** The groups that are open, from the outside in. */
		openGroups: editor.scenes.getGroupPath(),
		selected: editor.selection
			.getSelectedElements()
			.map(({ elementId }) => elementId),
	};
}

/** What commands that change elements answer with. */
export function answerWith({
	editor,
	ids,
}: {
	editor: EditorCore;
	ids: readonly string[];
}) {
	return {
		elements: ids.map((id) => {
			const { track, element } = findElement({ editor, id });
			return { ...describeElement({ element }), track: track.id };
		}),
	};
}

export function answerWithOne({ editor, id }: { editor: EditorCore; id: string }) {
	return { element: answerWith({ editor, ids: [id] }).elements[0] };
}
