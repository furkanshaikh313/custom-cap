import type { EffectDefinition, EffectMotion } from "@/effects/types";
import {
	choice,
	defineLayerEffect,
	layerEffectContext,
	layerPass,
	radians,
	slider,
	speedSlider,
	type LayerEffectContext,
} from "./layer-effect";

const STILL: EffectMotion = { x: 0, y: 0, rotate: 0, scale: 1, pivotY: 0 };

const hash = (n: number) => {
	const value = Math.sin(n * 127.1) * 43758.5453;
	return value - Math.floor(value);
};

/** Smooth random movement between -1 and 1. The same time always gives the same value. */
export function smoothNoise({ time, seed }: { time: number; seed: number }): number {
	const whole = Math.floor(time);
	const part = time - whole;
	const eased = part * part * part * (part * (part * 6 - 15) + 10);
	const from = hash(whole + seed * 57.3);
	const to = hash(whole + 1 + seed * 57.3);
	return (from + (to - from) * eased) * 2 - 1;
}

function defineMoveEffect({
	move,
	...definition
}: Pick<EffectDefinition, "type" | "name" | "keywords" | "params"> & {
	move: (context: LayerEffectContext) => Partial<EffectMotion>;
}): EffectDefinition {
	const motionFrom = (context: LayerEffectContext): EffectMotion => ({
		...STILL,
		...move(context),
	});
	return {
		...defineLayerEffect({
			...definition,
			group: "Move",
			isAnimated: true,
			passes: (context) => {
				const { x, y, rotate, scale, pivotY } = motionFrom(context);
				return [
					layerPass({
						shader: "warp",
						mode: 0,
						space: context.space,
						a: [x, y, radians(rotate), scale],
						b: [pivotY * context.space.size.height, 0, 0, 0],
					}),
				];
			},
		}),
		motion: ({ effectParams, scene }) =>
			motionFrom(layerEffectContext({ effectParams, scene })),
	};
}

const zoom = slider("zoom", "Zoom in", 0, 0, 50);

/** Random movement. Shake is quick and rough, Wiggle slow and smooth. */
const jitter =
	({ rate, detail }: { rate: number; detail: number }) =>
	({ number, length, phase }: LayerEffectContext): Partial<EffectMotion> => {
		const at = (seed: number) =>
			smoothNoise({ time: phase * rate, seed }) * (1 - detail) +
			smoothNoise({ time: phase * rate * 2.3, seed: seed + 9 }) * detail;
		return {
			x: at(1) * length("horizontal"),
			y: at(2) * length("vertical"),
			rotate: at(3) * number("turn"),
			scale: 1 + number("zoom") / 100,
		};
	};

export const moveEffectDefinitions: EffectDefinition[] = [
	defineMoveEffect({
		type: "shake",
		name: "Shake",
		keywords: ["shake", "camera", "impact", "earthquake"],
		params: [
			slider("horizontal", "Horizontal", 40, 0, 300),
			slider("vertical", "Vertical", 40, 0, 300),
			slider("turn", "Rotation", 2, 0, 45, 0.5),
			speedSlider(1),
			zoom,
		],
		move: jitter({ rate: 14, detail: 0.35 }),
	}),
	defineMoveEffect({
		type: "wiggle",
		name: "Wiggle",
		keywords: ["wiggle", "drift", "handheld", "float"],
		params: [
			slider("horizontal", "Horizontal", 60, 0, 500),
			slider("vertical", "Vertical", 60, 0, 500),
			slider("turn", "Rotation", 4, 0, 90, 0.5),
			speedSlider(1),
			zoom,
		],
		move: jitter({ rate: 1.6, detail: 0 }),
	}),
	defineMoveEffect({
		type: "swing",
		name: "Swing",
		keywords: ["swing", "pendulum", "rock", "sway"],
		params: [
			slider("angle", "Angle", 15, 0, 180),
			speedSlider(1),
			choice("pivot", "Turn about", [
				["top", "Top"],
				["middle", "Middle"],
				["bottom", "Bottom"],
			]),
		],
		move: ({ number, phase, params }) => ({
			rotate: Math.sin(phase * Math.PI * 2) * number("angle"),
			pivotY: params.pivot === "top" ? -0.5 : params.pivot === "bottom" ? 0.5 : 0,
		}),
	}),
	defineMoveEffect({
		type: "spin",
		name: "Spin",
		keywords: ["spin", "rotate", "turn"],
		// Whole turns per second. Negative goes the other way.
		params: [speedSlider(0.5, -5)],
		move: ({ phase }) => ({ rotate: phase * 360 }),
	}),
	defineMoveEffect({
		type: "pulse",
		name: "Pulse",
		keywords: ["pulse", "beat", "zoom", "heartbeat"],
		params: [
			slider("amount", "Amount", 15, -100, 200),
			speedSlider(1),
			choice("shape", "Movement", [
				["smooth", "Smooth"],
				["beat", "Beat"],
			]),
		],
		move: ({ number, phase, params }) => {
			const cycle = phase - Math.floor(phase);
			const level =
				params.shape === "beat"
					? Math.exp(-5 * cycle) * Math.min(1, cycle * 20)
					: (1 - Math.cos(cycle * Math.PI * 2)) / 2;
			return { scale: Math.max(0, 1 + (number("amount") / 100) * level) };
		},
	}),
];
