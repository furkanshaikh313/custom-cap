import { describe, expect, test } from "bun:test";
import {
	ellipseOutline,
	outlineBounds,
	outlineLength,
	polygonOutline,
	trimOutline,
} from "../outline";
import {
	cornerPoint,
	findNearest,
	insertPoint,
	isSmooth,
	moveHandle,
	parsePenPath,
	penPathOutline,
	recenterPenPath,
	removePoint,
	serializePenPath,
	smoothPoint,
	toggleSmooth,
	type PenPath,
} from "../pen-path";

const square = polygonOutline({
	corners: [
		{ x: 0, y: 0 },
		{ x: 100, y: 0 },
		{ x: 100, y: 100 },
		{ x: 0, y: 100 },
	],
});
const curve: PenPath = {
	closed: false,
	points: [
		smoothPoint({ x: 0, y: 0 }, { x: 40, y: 60 }),
		smoothPoint({ x: 100, y: 0 }, { x: 30, y: -50 }),
		cornerPoint({ x: 200, y: 50 }),
	],
};
const total = (parts: ReturnType<typeof trimOutline>) =>
	parts.reduce((sum, part) => sum + outlineLength(part), 0);

describe("outlines", () => {
	test("measures straight and curved edges", () => {
		expect(outlineLength(square)).toBeCloseTo(400, 3);
		const circle = ellipseOutline({
			center: { x: 0, y: 0 },
			radiusX: 50,
			radiusY: 50,
		});
		expect(outlineLength(circle)).toBeCloseTo(Math.PI * 100, 0);
	});

	test("rounded corners match a true rounded square", () => {
		const rounded = polygonOutline({
			corners: square.segments.map(({ from }) => from),
			radius: 20,
		});
		expect(outlineLength(rounded)).toBeCloseTo(4 * 60 + Math.PI * 40, 0);
		expect(outlineBounds(rounded)).toEqual({ left: 0, top: 0, right: 100, bottom: 100 });
	});

	test("a radius that is too large still gives a closed shape", () => {
		const corners = square.segments.map(({ from }) => from);
		const pill = polygonOutline({ corners, radius: 500 });
		expect(outlineLength(pill)).toBeCloseTo(Math.PI * 100, 0);
	});

	test("draws the asked share of the line", () => {
		expect(total(trimOutline({ outline: square, start: 0, end: 0.25 }))).toBeCloseTo(100, 1);
		expect(total(trimOutline({ outline: square, start: 0.1, end: 0.6 }))).toBeCloseTo(200, 1);
		expect(trimOutline({ outline: square, start: 0.4, end: 0.4 })).toEqual([]);
		expect(trimOutline({ outline: square, start: 0, end: 1 })[0]).toBe(square);
	});

	test("an offset wraps a closed line without a gap, and cuts an open one", () => {
		const [wrapped] = trimOutline({ outline: square, start: 0, end: 0.5, offset: 0.75 });
		expect(total([wrapped])).toBeCloseTo(200, 1);
		wrapped.segments.slice(1).forEach((segment, index) => {
			expect(segment.from.x).toBeCloseTo(wrapped.segments[index].to.x, 3);
			expect(segment.from.y).toBeCloseTo(wrapped.segments[index].to.y, 3);
		});
		const open = { ...square, closed: false };
		expect(total(trimOutline({ outline: open, start: 0, end: 0.5, offset: 0.75 }))).toBeCloseTo(100, 1);
	});
});

describe("pen paths", () => {
	test("survive saving, and broken data gives an empty path", () => {
		expect(parsePenPath(serializePenPath(curve))).toEqual(curve);
		for (const bad of [undefined, "", "{}", '{"points":[[1,2]]}', "null"]) {
			expect(parsePenPath(bad)).toEqual({ points: [], closed: false });
		}
	});

	test("adding a point keeps the drawing the same", () => {
		const added = insertPoint({ path: curve, segmentIndex: 0, position: 0.3 });
		expect(added.points).toHaveLength(4);
		expect(outlineLength(penPathOutline(added))).toBeCloseTo(
			outlineLength(penPathOutline(curve)),
			0,
		);
		const nearest = findNearest({ path: curve, point: added.points[1] });
		expect(nearest?.segmentIndex).toBe(0);
		expect(nearest?.distance).toBeLessThan(1);
	});

	test("adding a point to a straight side adds a corner", () => {
		const path = { closed: true, points: square.segments.map(({ from }) => cornerPoint(from)) };
		const added = insertPoint({ path, segmentIndex: 3, position: 0.5 });
		expect(added.points[4].x).toBeCloseTo(0, 6);
		expect(added.points[4].y).toBeCloseTo(50, 6);
		expect(isSmooth(added.points[4])).toBe(false);
	});

	test("centres the drawing", () => {
		const { path, moved } = recenterPenPath({
			closed: false,
			points: [cornerPoint({ x: 10, y: 20 }), cornerPoint({ x: 110, y: 60 })],
		});
		expect(moved).toEqual({ x: 60, y: 40 });
		expect(path.points[0]).toMatchObject({ x: -50, y: -20 });
	});

	test("curves and corners swap, and handles stay in line unless broken", () => {
		const corner = toggleSmooth(curve, 1);
		expect(isSmooth(corner.points[1])).toBe(false);
		expect(isSmooth(toggleSmooth(corner, 1).points[1])).toBe(true);
		const point = smoothPoint({ x: 0, y: 0 }, { x: 10, y: 0 });
		expect(moveHandle({ point, side: "out", to: { x: 0, y: 20 }, isBroken: false }).in.y).toBeCloseTo(-10, 5);
		expect(moveHandle({ point, side: "out", to: { x: 0, y: 20 }, isBroken: true }).in).toEqual(point.in);
	});

	test("a closed path opens when too few points are left", () => {
		const triangle = { closed: true, points: curve.points };
		expect(removePoint(triangle, 0).closed).toBe(false);
	});
});
