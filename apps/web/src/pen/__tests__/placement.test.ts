import { expect, test } from "bun:test";
import { pathPlacement } from "../placement";

test("a point goes to the canvas and back", () => {
	const { toCanvas, toPath } = pathPlacement({
		transform: { scaleX: 1.5, scaleY: -0.5, rotate: 37, position: { x: 120, y: -40 } },
		canvas: { width: 1920, height: 1080 },
		unit: 1080 / 512,
	});
	const back = toPath(toCanvas({ x: 33, y: -71 }));
	expect(back.x).toBeCloseTo(33, 6);
	expect(back.y).toBeCloseTo(-71, 6);
	expect(toCanvas({ x: 0, y: 0 })).toEqual({ x: 1080, y: 500 });
});
