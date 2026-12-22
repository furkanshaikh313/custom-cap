import { describe, expect, test } from "bun:test";
import type { SceneTracks, TimelineElement } from "@/timeline/types";
import {
	describeLayers,
	placeLayers,
	stackLayers,
	toStorable,
	usedMediaIds,
} from "../layers";

const element = (id: string, extra = {}) =>
	({
		id,
		name: id,
		type: "image",
		startTime: 5,
		duration: 10,
		params: {},
		...extra,
	}) as unknown as TimelineElement;
const track = (id: string, type: string, elements: TimelineElement[]) => ({
	id,
	type,
	name: id,
	elements,
});
const scene = (
	overlay: TimelineElement[][],
	main: TimelineElement[] = [],
	audio: TimelineElement[][] = [],
) =>
	({
		overlay: overlay.map((items, i) => track(`o${i}`, "graphic", items)),
		main: track("main", "video", main),
		audio: audio.map((items, i) => track(`a${i}`, "audio", items)),
	}) as unknown as SceneTracks;
const createIds = () => {
	let count = 0;
	return () => `new${count++}`;
};
const inGroup = (id: string, tracks: SceneTracks) =>
	element(id, { type: "graphic", group: { tracks } });

describe("saved layers", () => {
	const saved = scene(
		[
			[element("follower", { link: { parentId: "photo", bind: {} } })],
			[inGroup("group", scene([], [element("deep", { mediaId: "m2" })]))],
		],
		[element("photo", { mediaId: "m1" })],
		[[element("sound", { type: "audio", mediaId: "m3", buffer: {} })]],
	);

	test("finds media everywhere, also inside groups", () => {
		expect([...usedMediaIds(saved)].sort()).toEqual(["m1", "m2", "m3"]);
	});

	test("drops decoded sound before storing", () => {
		expect("buffer" in toStorable(saved).audio[0].elements[0]).toBe(false);
	});

	test("a placed copy has new ids, this project's media, and its links intact", () => {
		const placed = placeLayers({
			tracks: saved,
			time: 100,
			mediaIds: new Map([
				["m1", "here1"],
				["m2", "here2"],
			]),
			createId: createIds(),
		});
		const [photo] = placed.main.elements;
		const [follower] = placed.overlay[0].elements;
		expect(photo.id).not.toBe("photo");
		expect(photo.startTime as number).toBe(105);
		expect((photo as { mediaId?: string }).mediaId).toBe("here1");
		expect((follower as { link?: { parentId: string } }).link?.parentId).toBe(
			photo.id,
		);
		expect([...usedMediaIds(placed)].sort()).toEqual(["here1", "here2", "m3"]);
		expect(placed.overlay[0].id).not.toBe("o0");
		// The saved layers are used again, so they must not change.
		expect(saved.main.elements[0].id).toBe("photo");
	});

	test("go on top in their own order, leaving out empty tracks", () => {
		const timeline = scene([[element("old")]], [element("base")]);
		const { overlay, main, audio } = stackLayers({
			tracks: timeline,
			layers: saved,
		});
		expect(overlay.map(({ elements }) => elements[0].id)).toEqual([
			"follower",
			"group",
			"photo",
			"old",
		]);
		expect(main).toBe(timeline.main);
		expect(audio).toHaveLength(1);
	});

	test("are named after their first layer", () => {
		const title = element("t", {
			type: "text",
			params: { content: "  Hello\n there " },
		});
		expect(describeLayers(scene([[title]]))).toBe("Hello there");
		expect(describeLayers(saved)).toBe("follower + 3");
	});
});
