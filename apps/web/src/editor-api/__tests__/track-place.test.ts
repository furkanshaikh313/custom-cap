import { expect, test } from "bun:test";
import { findNewTrackIndex } from "../track-place";

const tracks = [["a"], ["b", "c"], []].map((ids) => ({
	elements: ids.map((id) => ({ id })),
}));
const find = (place: number, ...moved: string[]) =>
	findNewTrackIndex({ tracks, movedIds: new Set(moved), place });

test("counts only the tracks that stay", () => {
	expect([0, 1, 2].map((place) => find(place, "b"))).toEqual([0, 1, 2]);
	// The first track goes away.
	expect([0, 1].map((place) => find(place, "a"))).toEqual([0, 2]);
	expect(find(99, "a")).toBe(3);
});
