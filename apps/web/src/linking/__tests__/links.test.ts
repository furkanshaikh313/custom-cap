import { describe, expect, test } from "bun:test";
import type { Transform } from "@/rendering";
import {
	attach,
	canLink,
	detach,
	followsAny,
	remapLinkIds,
	removeLink,
	resolveMissingParent,
	resolveParentWorld,
	resolveWorldTransform,
	type LinkableElement,
} from "../links";
import {
	areTransformsClose,
	composeTransforms,
	relativeTransform,
} from "../transform";

type Layer = LinkableElement & { own: Transform | ((time: number) => Transform) };

const at = (x = 0, y = 0, rotate = 0, scaleX = 1, scaleY = scaleX): Transform => ({
	position: { x, y },
	rotate,
	scaleX,
	scaleY,
});
const layer = (id: string, own: Layer["own"], extra: Partial<Layer> = {}): Layer => ({
	id,
	startTime: 0,
	duration: 100,
	own,
	...extra,
});
const ownTransformAt = ({ element, time }: { element: Layer; time: number }) =>
	typeof element.own === "function" ? element.own(time) : element.own;
const indexOf = (...layers: Layer[]) => new Map(layers.map((item) => [item.id, item]));
const world = (element: Layer, index: Map<string, Layer>, time = 0) =>
	resolveWorldTransform({ element, index, time, ownTransformAt });
const expectClose = (left: Transform, right: Transform) => {
	if (!areTransformsClose({ left, right })) expect(left).toEqual(right);
	expect(areTransformsClose({ left, right })).toBe(true);
};
const link = (child: Layer, parent: Layer, index: Map<string, Layer>, time = 0, keyed = false) => {
	const change = attach({
		element: child,
		parentId: parent.id,
		newParentWorld: world(parent, index, time),
		ownTransform: ownTransformAt({ element: child, time }),
		parentWorld: resolveParentWorld({ element: child, index, time, ownTransformAt }),
		hasTransformKeyframes: keyed,
	});
	return { ...child, own: change.transform ?? child.own, link: change.link };
};

describe("transforms", () => {
	test("relative undoes compose, including mirrored, stretched and zero-scale parents", () => {
		for (const parent of [at(30, -20, 35, 2), at(5, 9, 70, -1.5, 0.5), at(1, 2, 10, 0)]) {
			const child = at(100, 40, 25, 0.8, 1.2);
			expectClose(
				composeTransforms({ parent, local: relativeTransform({ parent, world: child }) }),
				child,
			);
		}
	});
});

describe("linking", () => {
	test("does not move the child", () => {
		const parent = layer("p", at(50, 60, 30, 2));
		const child = layer("c", at(-100, 20, 15, 0.5));
		const index = indexOf(parent, child);
		expectClose(world(link(child, parent, index), index), at(-100, 20, 15, 0.5));
	});

	test("the child follows position, scale and rotation around the parent", () => {
		const child = link(layer("c", at(100, 0)), layer("p", at()), indexOf(layer("p", at())));
		expectClose(world(child, indexOf(child, layer("p", at(10, 20)))), at(110, 20));
		expectClose(world(child, indexOf(child, layer("p", at(0, 0, 90)))), at(0, 100, 90));
		expectClose(world(child, indexOf(child, layer("p", at(0, 0, 0, 2)))), at(200, 0, 0, 2));
	});

	test("follows through several layers", () => {
		const top = layer("a", at());
		const middle = link(layer("b", at(10, 0)), top, indexOf(top));
		const child = link(layer("c", at(20, 0)), middle, indexOf(top, middle));
		expectClose(world(child, indexOf(layer("a", at(5, 5)), middle, child)), at(25, 5));
	});

	test("refuses loops, self links and missing layers", () => {
		const a = layer("a", at());
		const b = link(layer("b", at()), a, indexOf(a));
		const c = link(layer("c", at()), b, indexOf(a, b));
		const index = indexOf(a, b, c);
		expect(canLink({ childId: "a", parentId: "c", index })).toBe(false);
		expect(canLink({ childId: "a", parentId: "a", index })).toBe(false);
		expect(canLink({ childId: "a", parentId: "gone", index })).toBe(false);
		expect(canLink({ childId: "c", parentId: "a", index })).toBe(true);
		expect(followsAny({ elementId: "c", ids: new Set(["a"]), index })).toBe(true);
		expect(followsAny({ elementId: "a", ids: new Set(["c"]), index })).toBe(false);
	});

	test("a damaged project with a loop still resolves", () => {
		const bind = at();
		const a = layer("a", at(1, 0), { link: { parentId: "b", bind } });
		const b = layer("b", at(2, 0), { link: { parentId: "a", bind } });
		expect(Number.isFinite(world(a, indexOf(a, b)).position.x)).toBe(true);
	});

	test("canvas positions convert back to own values", () => {
		const parent = layer("p", at(40, 10, 20, 1.5));
		const child = link(layer("c", at(5, 6, 7, 2)), parent, indexOf(parent));
		const parentWorld = at(-30, 80, -50, -0.7, 0.7);
		const target = at(12, 34, 56, 1.1);
		const own = removeLink({ element: child, world: target, parentWorld });
		const back = { ...child, own };
		expectClose(world(back, indexOf(back, layer("p", parentWorld))), target);
	});
});

describe("letting go", () => {
	const moving = (time: number) => at(time, 0, time);

	test("unlinking keeps a plain layer in place and drops the link", () => {
		const parent = layer("p", moving);
		const child = link(layer("c", at(50, 0)), parent, indexOf(parent));
		const change = detach({
			element: child,
			ownTransform: child.own as Transform,
			parentWorld: moving(40),
			hasTransformKeyframes: false,
		});
		expect(change.link).toBeUndefined();
		expectClose(change.transform as Transform, world(child, indexOf(parent, child), 40));
	});

	test("unlinking an animated layer keeps its place and its keyframes", () => {
		const parent = layer("p", moving);
		const child = link(layer("c", (time) => at(0, time)), parent, indexOf(parent), 0, true);
		const before = world(child, indexOf(parent, child), 40);
		const change = detach({
			element: child,
			ownTransform: at(0, 40),
			parentWorld: moving(40),
			hasTransformKeyframes: true,
		});
		expect(change.transform).toBeUndefined();
		const freed = { ...child, link: change.link };
		expectClose(world(freed, indexOf(freed), 40), before);
	});

	test("switching an animated layer to another parent does not move it", () => {
		const first = layer("p", moving);
		const second = layer("q", at(7, 8, 9, 3));
		const index = indexOf(first, second);
		const child = link(layer("c", (time) => at(0, time)), first, index, 0, true);
		const before = world(child, index, 40);
		expectClose(world(link(child, second, index, 40, true), index, 40), before);
	});

	test("deleting a parent leaves the child where it was", () => {
		const parent = layer("p", moving);
		const child = link(layer("c", at(50, 0)), parent, indexOf(parent));
		const before = indexOf(parent, child);
		const change = resolveMissingParent({
			element: child,
			before,
			after: indexOf(child),
			time: 40,
			ownTransformAt,
			hasTransformKeyframes: false,
		});
		expect(change?.link).toBeUndefined();
		expectClose(change?.transform as Transform, world(child, before, 40));
	});
});

describe("split and copied layers", () => {
	test("a child carries on with the second half of a split parent", () => {
		const left = layer("l", at(), { duration: 50, continuesInto: "r" });
		const right = layer("r", at(30, 0), { startTime: 50, duration: 50 });
		const child = layer("c", at(), { link: { parentId: "l", bind: at() } });
		const index = indexOf(left, right, child);
		expectClose(world(child, index, 49), at());
		expectClose(world(child, index, 50), at(30, 0));
		const change = resolveMissingParent({
			element: child,
			before: index,
			after: indexOf(right, child),
			time: 0,
			ownTransformAt,
			hasTransformKeyframes: false,
		});
		expect(change?.link?.parentId).toBe("r");
	});

	test("copies follow the copied parent, or the original if it was not copied", () => {
		const child = layer("c", at(), { link: { parentId: "p", bind: at() }, continuesInto: "x" });
		const copied = remapLinkIds({ element: child, idMap: new Map([["p", "p2"]]) });
		expect(copied.link?.parentId).toBe("p2");
		expect(copied.continuesInto).toBeUndefined();
		expect(remapLinkIds({ element: child, idMap: new Map() }).link?.parentId).toBe("p");
	});
});
