import { EditorCore } from "@/core";
import { Command, type CommandResult } from "@/commands/base-command";
import type { SceneTracks, TimelineElement } from "@/timeline";
import {
	findTrackInSceneTracks,
	updateElementInSceneTracks,
} from "@/timeline";
import { applyElementUpdate } from "@/timeline/update-pipeline";

export class UpdateElementsCommand extends Command {
	private savedState: SceneTracks | null = null;
	private readonly updates: Array<{
		trackId: string;
		elementId: string;
		patch: Partial<TimelineElement>;
	}>;

	constructor({
		updates,
	}: {
		updates: Array<{
			trackId: string;
			elementId: string;
			patch: Partial<TimelineElement>;
		}>;
	}) {
		super();
		this.updates = updates;
	}

	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		this.savedState = editor.scenes.getActiveScene().tracks;
		let updatedTracks = this.savedState;

		for (const updateEntry of this.updates) {
			const currentTrack = findTrackInSceneTracks({
				tracks: updatedTracks,
				trackId: updateEntry.trackId,
			});
			const currentElement = currentTrack?.elements.find(
				(element) => element.id === updateEntry.elementId,
			);
			if (!currentTrack || !currentElement) {
				continue;
			}

			const nextElement = applyElementUpdate({
				element: currentElement,
				patch: updateEntry.patch,
				context: {
					tracks: updatedTracks,
					trackId: updateEntry.trackId,
				},
			});

			updatedTracks = updateElementInSceneTracks({
				tracks: updatedTracks,
				trackId: updateEntry.trackId,
				elementId: updateEntry.elementId,
				update: () => nextElement,
			});

			if ("retime" in updateEntry.patch) {
				updatedTracks = pushLaterElementsAfterRetime({
					tracks: updatedTracks,
					trackId: updateEntry.trackId,
					before: currentElement,
					after: nextElement,
				});
			}
		}

		editor.timeline.updateTracks(updatedTracks);
		return undefined;
	}

	undo(): void {
		if (this.savedState) {
			const editor = EditorCore.getInstance();
			editor.timeline.updateTracks(this.savedState);
		}
	}
}

/**
 * When a speed change makes a clip longer and it would run into the next clip
 * on its track, move that clip and everything after it later by the extra
 * length, so slowing a clip never overlaps its neighbours.
 */
function pushLaterElementsAfterRetime({
	tracks,
	trackId,
	before,
	after,
}: {
	tracks: SceneTracks;
	trackId: string;
	before: TimelineElement;
	after: TimelineElement;
}): SceneTracks {
	const growth = after.duration - before.duration;
	if (growth <= 0) return tracks;
	const track = findTrackInSceneTracks({ tracks, trackId });
	if (!track) return tracks;
	const oldEnd = before.startTime + before.duration;
	const newEnd = after.startTime + after.duration;
	const later = track.elements.filter(
		(element) => element.id !== after.id && element.startTime >= oldEnd - 1,
	);
	if (later.length === 0) return tracks;
	const nextStart = Math.min(...later.map((element) => element.startTime));
	if (nextStart >= newEnd) return tracks;
	let result = tracks;
	for (const element of later) {
		result = updateElementInSceneTracks({
			tracks: result,
			trackId,
			elementId: element.id,
			update: (current) => ({
				...current,
				startTime: (current.startTime + growth) as typeof current.startTime,
			}),
		});
	}
	return result;
}
