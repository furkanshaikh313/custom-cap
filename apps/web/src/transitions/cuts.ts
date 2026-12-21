import type { SceneTracks, VideoTrack } from "@/timeline";
import { ADJACENCY_TOLERANCE_TICKS } from "./resolve";

export interface TransitionCut {
	trackId: string;
	/** The clip that starts at the cut; the transition is stored on it. */
	incomingElementId: string;
	outgoingElementId: string;
	time: number;
	/** Longest transition (ticks) that fits both clips. */
	maxDuration: number;
}

/** Every cut between two touching clips on a video track. */
export function findCutsOnTrack(track: Pick<VideoTrack, "id" | "elements">): TransitionCut[] {
	const sorted = [...track.elements].sort((a, b) => a.startTime - b.startTime);
	const cuts: TransitionCut[] = [];
	for (const incoming of sorted) {
		const outgoing = sorted.find(
			(candidate) =>
				candidate.id !== incoming.id &&
				Math.abs(candidate.startTime + candidate.duration - incoming.startTime) <=
					ADJACENCY_TOLERANCE_TICKS,
		);
		if (!outgoing) continue;
		cuts.push({
			trackId: track.id,
			incomingElementId: incoming.id,
			outgoingElementId: outgoing.id,
			time: incoming.startTime,
			maxDuration: Math.min(incoming.duration, outgoing.duration),
		});
	}
	return cuts;
}

/**
 * The cut a newly added transition should go to: the cut at the start of the
 * selected clip if there is one, otherwise the cut nearest the playhead.
 */
export function findTargetCut({
	tracks,
	time,
	selectedElementIds = [],
}: {
	tracks: Pick<SceneTracks, "main" | "overlay">;
	time: number;
	selectedElementIds?: string[];
}): TransitionCut | null {
	const videoTracks = [tracks.main, ...tracks.overlay].filter(
		(track): track is VideoTrack => track.type === "video",
	);
	const cuts = videoTracks.flatMap((track) => findCutsOnTrack(track));
	if (cuts.length === 0) return null;

	const selectedCut = cuts.find((cut) => selectedElementIds.includes(cut.incomingElementId));
	if (selectedCut) return selectedCut;

	return cuts.reduce((best, cut) =>
		Math.abs(cut.time - time) < Math.abs(best.time - time) ? cut : best,
	);
}
