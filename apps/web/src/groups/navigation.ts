import type { EditorCore } from "@/core";
import type { SceneTracks } from "@/timeline";
import { roundMediaTime, type MediaTime } from "@/wasm";
import { measureLayers } from "./box";
import {
	allTracks,
	findGroup,
	fromGroupTime,
	groupLength,
	isGroup,
	mapElements,
	toGroupTime,
	tracksAt,
	type GroupPath,
} from "./tree";

/**
 * Brings a group up to date with what was changed inside it: the area it
 * covers, and how far it can be stretched. A group that showed everything
 * keeps doing so, as far as the clip after it allows.
 */
function refreshGroup({
	editor,
	tracks,
	elementId,
}: {
	editor: EditorCore;
	tracks: SceneTracks;
	elementId: string;
}): SceneTracks {
	const track = allTracks(tracks).find(({ elements }) =>
		elements.some(({ id }) => id === elementId),
	);
	const box = (inside: SceneTracks) =>
		measureLayers({
			tracks: inside,
			mediaAssets: editor.media.getAssets(),
			canvas: editor.project.getActive().settings.canvasSize,
		});
	return mapElements({
		tracks,
		update: (element) => {
			if (element.id !== elementId || !isGroup(element)) return element;
			const length = groupLength(element.group.tracks);
			const shown = element.trimStart + element.duration;
			const nextStart = Math.min(
				Number.POSITIVE_INFINITY,
				...(track?.elements ?? [])
					.map(({ startTime }) => startTime)
					.filter((startTime) => startTime >= element.startTime + element.duration),
			);
			const isWhole = shown >= (element.sourceDuration ?? shown);
			const duration = isWhole
				? Math.max(
						element.duration,
						Math.min(length - element.trimStart, nextStart - element.startTime),
					)
				: element.duration;
			const sourceDuration = Math.max(length, element.trimStart + duration);
			const nextBox = box(element.group.tracks);
			const isSame =
				duration === element.duration &&
				sourceDuration === element.sourceDuration &&
				JSON.stringify(nextBox) === JSON.stringify(element.group.box);
			if (isSame) return element;
			return {
				...element,
				duration: duration as MediaTime,
				sourceDuration: sourceDuration as MediaTime,
				trimEnd: (sourceDuration - element.trimStart - duration) as MediaTime,
				group: { ...element.group, box: nextBox },
			};
		},
	});
}

/** Shows the timeline inside a group, or an outer one, keeping the same moment in view. */
export function openGroupPath({
	editor,
	path,
}: {
	editor: EditorCore;
	path: GroupPath;
}): void {
	const { scenes, playback, selection, timeline } = editor;
	const current = scenes.getGroupPath();
	if (current.join() === path.join()) return;

	const root = scenes.getRootScene().tracks;
	if (!tracksAt({ tracks: root, path })) return;

	playback.pause();
	timeline.discardPreview();
	selection.clearSelection();

	let shared = 0;
	while (shared < path.length && path[shared] === current[shared]) shared++;
	let time: number = playback.getCurrentTime();
	let left: string | null = null;

	// Out to the timeline both have in common, one group at a time.
	for (let depth = current.length; depth > shared; depth--) {
		const elementId = current[depth - 1];
		scenes.setGroupPath({ path: current.slice(0, depth - 1) });
		const outer = scenes.getActiveScene().tracks;
		const refreshed = refreshGroup({ editor, tracks: outer, elementId });
		if (refreshed !== outer) timeline.updateTracks(refreshed);
		const group = findGroup({ tracks: refreshed, elementId });
		if (!group) continue;
		time = Math.max(
			group.startTime,
			Math.min(
				group.startTime + group.duration - 1,
				fromGroupTime({ group, time }),
			),
		);
		left = elementId;
	}
	// And in to the one that was asked for.
	for (let depth = shared; depth < path.length; depth++) {
		const group = findGroup({
			tracks: scenes.getActiveScene().tracks,
			elementId: path[depth],
		});
		if (!group) break;
		time = Math.max(
			group.trimStart,
			Math.min(
				group.trimStart + group.duration - 1,
				toGroupTime({ group, time }),
			),
		);
		scenes.setGroupPath({ path: path.slice(0, depth + 1) });
		left = null;
	}
	playback.seek({ time: roundMediaTime({ time }) });

	if (left) {
		const elementId = left;
		const track = scenes
			.getActiveScene()
			.tracks.overlay.find(({ elements }) =>
				elements.some(({ id }) => id === elementId),
			);
		if (track) {
			selection.setSelectedElements({
				elements: [{ trackId: track.id, elementId }],
			});
		}
	}
}

export function openGroup({
	editor,
	elementId,
}: {
	editor: EditorCore;
	elementId: string;
}): void {
	openGroupPath({
		editor,
		path: [...editor.scenes.getGroupPath(), elementId],
	});
}

export function leaveGroup({ editor }: { editor: EditorCore }): boolean {
	const path = editor.scenes.getGroupPath();
	if (path.length === 0) return false;
	openGroupPath({ editor, path: path.slice(0, -1) });
	return true;
}
