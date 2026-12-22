import { describe, expect, test } from "bun:test";
import type { SceneTracks, TimelineElement } from "@/timeline/types";
import { spreadTracks, takeLayers } from "../build";
import {
	collectElementsDeep,
	fromGroupTime,
	groupLength,
	mapElementsDeep,
	replaceTracksAt,
	toGroupTime,
	tracksAt,
} from "../tree";

const element = (id: string, startTime: number, duration: number, extra = {}) =>
	({ id, type: "image", startTime, duration, trimStart: 0, trimEnd: 0, params: {}, ...extra }) as unknown as TimelineElement;
const track = (id: string, type: string, ...elements: TimelineElement[]) => ({
	id,
	type,
	name: id,
	hidden: false,
	muted: false,
	elements,
});
const scene = (parts: { overlay?: unknown[]; main?: TimelineElement[]; audio?: unknown[] }) =>
	({
		overlay: parts.overlay ?? [],
		main: track("main", "video", ...(parts.main ?? [])),
		audio: parts.audio ?? [],
	}) as unknown as SceneTracks;
const group = (id: string, inside: SceneTracks, startTime = 0, trimStart = 0) =>
	element(id, startTime, 100, {
		type: "graphic",
		trimStart,
		group: { tracks: inside, pivot: { x: 0, y: 0 }, box: { x: 0, y: 0, width: 1, height: 1 } },
	});
const ids = (tracks: SceneTracks) => collectElementsDeep(tracks).map(({ id }) => id).join(" ");
const createIds = () => {
	let count = 0;
	return () => `new${count++}`;
};
const ref = (elementId: string) => ({ trackId: "", elementId });

describe("groups inside groups", () => {
	const inner = scene({ main: [element("photo", 0, 10)] });
	const middle = scene({ overlay: [track("t2", "graphic", group("in", inner))], main: [element("clip", 0, 5)] });
	const outer = scene({ overlay: [track("t1", "graphic", group("out", middle))], main: [element("video", 0, 50)] });

	test("opens a path and refuses one that leads nowhere", () => {
		expect(tracksAt({ tracks: outer, path: [] })).toBe(outer);
		expect(tracksAt({ tracks: outer, path: ["out", "in"] })).toBe(inner);
		expect(tracksAt({ tracks: outer, path: ["in"] })).toBeNull();
		expect(tracksAt({ tracks: outer, path: ["video"] })).toBeNull();
	});

	test("puts a change back without touching anything else", () => {
		const next = scene({ main: [element("other", 0, 10)] });
		const result = replaceTracksAt({ tracks: outer, path: ["out", "in"], next });
		expect(tracksAt({ tracks: result, path: ["out", "in"] })).toBe(next);
		expect(result.main).toBe(outer.main);
		expect(tracksAt({ tracks: result, path: ["out"] })?.main).toBe(middle.main);
	});

	test("changes and removes elements at any depth", () => {
		const same = mapElementsDeep({ tracks: outer, update: (item) => item });
		expect(same).toBe(outer);
		const without = mapElementsDeep({ tracks: outer, update: (item) => (item.id === "photo" ? null : item) });
		expect(ids(without)).toBe("out in clip video");
	});
});

describe("grouping", () => {
	const tracks = scene({
		overlay: [
			track("top", "graphic", element("a", 30, 20), element("b", 60, 10)),
			track("effects", "effect", element("fx", 0, 100, { type: "effect" })),
			track("text", "text", element("c", 40, 40)),
		],
		main: [element("video", 20, 100)],
		audio: [track("sound", "audio", element("music", 25, 10, { type: "audio" }))],
	});

	test("moves layers to their own timeline in the same order", () => {
		const result = takeLayers({ tracks, elements: ["c", "a", "music"].map(ref), createId: createIds() });
		if (!result) throw new Error("no group");
		expect(result.startTime as number).toBe(25);
		expect(result.duration as number).toBe(55);
		expect(result.insertIndex).toBe(0);
		expect(ids(result.inside)).toBe("a c music");
		expect(result.inside.overlay[0].elements[0].startTime as number).toBe(5);
		expect(ids(result.remaining)).toBe("b fx video");
		expect(groupLength(result.inside)).toBe(55);
	});

	test("a group made from the main track goes right above it", () => {
		const result = takeLayers({ tracks, elements: [ref("video")], createId: createIds() });
		expect(result?.insertIndex).toBe(3);
		expect(result?.inside.main.elements.length).toBe(1);
	});

	test("sound alone can't be grouped", () => {
		expect(takeLayers({ tracks, elements: [ref("music")], createId: createIds() })).toBeNull();
	});

	test("ungrouping puts the tracks back in place of the group", () => {
		const inside = scene({
			overlay: [track("x", "text", element("t", 0, 5))],
			main: [element("v", 0, 5)],
			audio: [track("y", "audio", element("s", 0, 5, { type: "audio" }))],
		});
		const grouped = scene({
			overlay: [
				track("over", "text", element("o", 0, 5)),
				track("holder", "graphic", group("g", inside)),
				track("under", "text", element("u", 0, 5)),
			],
		});
		const result = spreadTracks({ tracks: grouped, groupTrackId: "holder", groupId: "g", inside, createId: createIds() });
		expect(ids(result.tracks)).toBe("o t v u s");
		expect(result.placed.map(({ elementId }) => elementId).join(" ")).toBe("t v s");
	});
});

test("times map in and out of a trimmed group", () => {
	const trimmed = { startTime: 100, trimStart: 30 } as unknown as Parameters<typeof toGroupTime>[0]["group"];
	expect(toGroupTime({ group: trimmed, time: 110 })).toBe(40);
	expect(fromGroupTime({ group: trimmed, time: 40 })).toBe(110);
});
