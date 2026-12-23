/**
 * Where to put a new track so that it ends up at `place` in the list. Tracks
 * that the move leaves empty go away afterwards, so they don't count.
 */
export function findNewTrackIndex({
	tracks,
	movedIds,
	place,
}: {
	tracks: readonly { elements: readonly { id: string }[] }[];
	movedIds: ReadonlySet<string>;
	place: number;
}): number {
	let staying = 0;
	for (const [index, { elements }] of tracks.entries()) {
		if (staying === place) return index;
		const isEmptied =
			elements.length > 0 && elements.every(({ id }) => movedIds.has(id));
		if (!isEmptied) staying++;
	}
	return tracks.length;
}
