import { describe, expect, test } from "bun:test";
import type { Transform } from "@/rendering";
import { MAX_MOTION_SAMPLES, canvasQuadForPose, sampleMotion } from "../sample";

const at = (x = 0, y = 0, rotate = 0, scale = 1): Transform => ({
	position: { x, y },
	rotate,
	scaleX: scale,
	scaleY: scale,
});
const size = { width: 200, height: 100 };

describe("motion sampling", () => {
	test("still layers and a closed shutter need no extra drawing", () => {
		expect(sampleMotion({ poseAt: () => at(5, 5), shutter: 10, size })).toBeNull();
		expect(sampleMotion({ poseAt: (t) => at(t * 99), shutter: 0, size })).toBeNull();
	});

	test("samples span the shutter, centred on the frame", () => {
		const poses = sampleMotion({ poseAt: (t) => at(t * 6), shutter: 10, size }) ?? [];
		expect(poses[0].position.x).toBe(-30);
		expect(poses[poses.length - 1].position.x).toBe(30);
		expect(poses.length).toBe(21);
	});

	test("faster movement uses more samples, up to the limit", () => {
		const count = (speed: number) =>
			sampleMotion({ poseAt: (t) => at(t * speed), shutter: 1, size })?.length ?? 0;
		expect(count(100)).toBeGreaterThan(count(20));
		expect(count(100_000)).toBe(MAX_MOTION_SAMPLES);
	});

	test("turning and growing on the spot count as movement", () => {
		expect(sampleMotion({ poseAt: (t) => at(0, 0, t * 20), shutter: 1, size })).not.toBeNull();
		expect(sampleMotion({ poseAt: (t) => at(0, 0, 0, 1 + t / 5), shutter: 1, size })).not.toBeNull();
	});
});

describe("whole-canvas quads", () => {
	const canvas = { width: 1000, height: 500 };

	test("the base pose leaves the canvas alone", () => {
		const base = at(40, -30, 25, 1.5);
		const quad = canvasQuadForPose({ base, pose: base, canvas });
		expect(quad.centerX).toBeCloseTo(500);
		expect(quad.centerY).toBeCloseTo(250);
		expect(quad.width).toBe(1000);
		expect(quad.rotationDegrees).toBe(0);
	});

	test("the layer's centre lands where the pose puts it", () => {
		const base = at(40, -30, 25, 2);
		const pose = at(-70, 90, 65, 3);
		const quad = canvasQuadForPose({ base, pose, canvas });
		const turn = (quad.rotationDegrees * Math.PI) / 180;
		const x = base.position.x * 1.5;
		const y = base.position.y * 1.5;
		expect(quad.centerX + x * Math.cos(turn) - y * Math.sin(turn)).toBeCloseTo(430);
		expect(quad.centerY + x * Math.sin(turn) + y * Math.cos(turn)).toBeCloseTo(340);
	});
});
