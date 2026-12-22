import { describe, expect, test } from "bun:test";
import type { Transform } from "@/rendering";
import { applyMatrix, invert, multiply } from "../matrix";
import {
	canvasToCanvasTexture,
	canvasToTexture,
	FLAT_DEPTH,
	placeInDepth,
	planeFor,
	positionFor,
	sortByDepth,
	STANDARD_VIEW,
	standardDistance,
	toCanvasMatrix,
	type CameraView,
} from "../projection";

const canvas = { width: 1920, height: 1080 };
const pose: Transform = {
	position: { x: 200, y: -100 },
	scaleX: 2,
	scaleY: 0.5,
	rotate: 30,
};
const upright: Transform = {
	position: { x: 0, y: 0 },
	scaleX: 1,
	scaleY: 1,
	rotate: 0,
};
const view = (extra: Partial<CameraView>): CameraView => ({ ...STANDARD_VIEW, ...extra });
const away = standardDistance(canvas);
const closeTo = (actual: number, expected: number) => expect(actual).toBeCloseTo(expected, 4);

describe("standard camera", () => {
	test("leaves a layer without depth exactly where it was", () => {
		const flat = toCanvasMatrix({ pose, canvas });
		const plane = planeFor({ pose, depth: FLAT_DEPTH, view: STANDARD_VIEW, canvas });
		plane.toCanvas.forEach((value, index) => closeTo(value, flat[index]));
		const placed = placeInDepth({ pose, depth: FLAT_DEPTH, view: STANDARD_VIEW, canvas });
		closeTo(placed.position.x, 200);
		closeTo(placed.scaleX, 2);
		closeTo(placed.scaleY, 0.5);
		closeTo(placed.rotate, 30);
	});

	test("keeps mirrored layers mirrored the same way", () => {
		const mirrored = { ...pose, scaleX: -2 };
		const placed = placeInDepth({ pose: mirrored, depth: FLAT_DEPTH, view: STANDARD_VIEW, canvas });
		closeTo(placed.scaleX, -2);
		closeTo(placed.scaleY, 0.5);
		closeTo(placed.rotate, 30);
	});

	test("shrinks distant layers towards the middle", () => {
		const placed = placeInDepth({
			pose,
			depth: { ...FLAT_DEPTH, z: away },
			view: STANDARD_VIEW,
			canvas,
		});
		closeTo(placed.position.x, 100);
		closeTo(placed.scaleX, 1);
	});

	test("turning the right side away makes it smaller", () => {
		const { toCanvas } = planeFor({
			pose: upright,
			depth: { ...FLAT_DEPTH, rotateY: 40 },
			view: STANDARD_VIEW,
			canvas,
		});
		const height = (x: number) =>
			applyMatrix(toCanvas, { x, y: 100 }).y - applyMatrix(toCanvas, { x, y: -100 }).y;
		expect(height(300)).toBeLessThan(200);
		expect(height(-300)).toBeGreaterThan(200);
	});

	test("tipping the top away makes it narrower", () => {
		const { toCanvas } = planeFor({
			pose: upright,
			depth: { ...FLAT_DEPTH, rotateX: 40 },
			view: STANDARD_VIEW,
			canvas,
		});
		const width = (y: number) =>
			applyMatrix(toCanvas, { x: 100, y }).x - applyMatrix(toCanvas, { x: -100, y }).x;
		expect(width(-300)).toBeLessThan(width(300));
	});

	test("shows a mirrored picture from behind", () => {
		const placed = placeInDepth({
			pose: upright,
			depth: { ...FLAT_DEPTH, rotateY: 180 },
			view: STANDARD_VIEW,
			canvas,
		});
		expect(placed.scaleX * placed.scaleY).toBeLessThan(0);
		// Still the right way up.
		const { toCanvas } = placed.plane as NonNullable<typeof placed.plane>;
		expect(applyMatrix(toCanvas, { x: 0, y: 100 }).y).toBeGreaterThan(540);
	});
});

describe("moving the camera", () => {
	const at = (camera: CameraView, z = 0) =>
		placeInDepth({ pose: upright, depth: { ...FLAT_DEPTH, z }, view: camera, canvas });

	test("near layers move more than far ones", () => {
		const camera = view({ position: { x: 100, y: 0, z: 0 } });
		closeTo(at(camera).position.x, -100);
		closeTo(at(camera, away).position.x, -50);
	});

	test("moving in and zooming both enlarge, only zooming keeps the depth", () => {
		const moved = view({ position: { x: 0, y: 0, z: away / 2 } });
		const zoomed = view({ zoom: 2 });
		closeTo(at(moved).scaleX, 2);
		closeTo(at(zoomed).scaleX, 2);
		closeTo(at(moved, away).scaleX, 2 / 3);
		closeTo(at(zoomed, away).scaleX, 1);
	});

	test("looking right moves the scene left, looking up moves it down", () => {
		expect(at(view({ rotate: { x: 0, y: 10, z: 0 } })).position.x).toBeLessThan(0);
		expect(at(view({ rotate: { x: 10, y: 0, z: 0 } })).position.y).toBeGreaterThan(0);
		closeTo(at(view({ rotate: { x: 0, y: 0, z: 10 } })).rotate, -10);
	});

	test("orbiting keeps the middle in the middle", () => {
		const placed = at(view({ rotate: { x: 20, y: 50, z: 0 }, isOrbiting: true }));
		closeTo(placed.position.x, 0);
		closeTo(placed.position.y, 0);
		closeTo(placed.plane?.distance ?? 0, away);
	});

	test("layers behind the camera have a negative distance", () => {
		expect(at(STANDARD_VIEW, -away * 2).plane?.distance).toBeLessThan(0);
	});

	test("finds the position that shows up at a point", () => {
		const camera = view({
			position: { x: 50, y: 20, z: 300 },
			rotate: { x: 5, y: -12, z: 8 },
			zoom: 1.3,
		});
		const position = positionFor({ point: { x: 321, y: -123 }, z: 400, view: camera, canvas });
		if (!position) throw new Error("no position");
		const placed = placeInDepth({
			pose: { ...upright, position },
			depth: { ...FLAT_DEPTH, z: 400 },
			view: camera,
			canvas,
		});
		closeTo(placed.position.x, 321);
		closeTo(placed.position.y, -123);
	});
});

describe("textures", () => {
	test("maps the picture's corners, also off centre", () => {
		const rect = { x: 40, y: -10, width: 300, height: 200 };
		const matrix = canvasToTexture({ pose, rect, canvas });
		const corner = applyMatrix(toCanvasMatrix({ pose, canvas }), { x: 40 + 150, y: -10 - 100 });
		const place = applyMatrix(matrix, corner);
		closeTo(place.x, 1);
		closeTo(place.y, 0);
	});

	test("a finished picture stays put when the layer does", () => {
		const place = applyMatrix(canvasToCanvasTexture({ base: pose, pose, canvas }), { x: 480, y: 810 });
		closeTo(place.x, 0.25);
		closeTo(place.y, 0.75);
	});

	test("a layer seen edge-on is not drawn", () => {
		const placed = placeInDepth({
			pose: upright,
			depth: { ...FLAT_DEPTH, rotateY: 90 },
			view: STANDARD_VIEW,
			canvas,
		});
		const rect = { x: 0, y: 0, width: 10, height: 10 };
		expect(canvasToTexture({ pose: placed, rect, canvas }).every((value) => value === 0)).toBe(true);
	});

	test("matrices undo each other", () => {
		const { toCanvas } = planeFor({ pose, depth: { z: 50, rotateX: 20, rotateY: 30 }, view: STANDARD_VIEW, canvas });
		const back = invert(toCanvas);
		if (!back) throw new Error("not invertible");
		multiply(back, toCanvas).forEach((value, index) => closeTo(value, index % 4 === 0 ? 1 : 0));
	});
});

test("sorts far to near without crossing fixed items, keeping ties in order", () => {
	const items = ["a0", "b5", "c0", "|", "d1", "e9"];
	expect(
		sortByDepth({ items, orderOf: (item) => (item === "|" ? null : Number(item[1])) }).join(" "),
	).toBe("b5 a0 c0 | e9 d1");
});
