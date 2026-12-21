import { buildGaussianBlurPasses } from "@/effects/definitions/blur";
import type { EffectPass } from "@/effects/types";
import type { TransitionDefinition, TransitionRole } from "./types";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeInOut = (t: number) =>
	t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const smoothstep = (a: number, b: number, t: number) => {
	const x = clamp01((t - a) / (b - a));
	return x * x * (3 - 2 * x);
};

function fadeThroughColor(color: [number, number, number]): TransitionDefinition["modulate"] {
	return ({ role, progress }) => {
		const amount =
			role === "out" ? clamp01(progress * 2) : clamp01(2 - progress * 2);
		const visible = role === "out" ? progress < 0.5 : progress >= 0.5;
		return {
			opacity: visible ? 1 : 0,
			effectPasses: [
				{ shader: "color-fade", uniforms: { u_color: color, u_amount: amount } },
			],
		};
	};
}

function push(dx: number, dy: number): TransitionDefinition["modulate"] {
	return ({ role, progress, width, height }) => {
		const e = easeInOut(progress);
		const offset = role === "out" ? -e : 1 - e;
		return { translateX: dx * offset * width, translateY: dy * offset * height };
	};
}

function slide(dx: number, dy: number): TransitionDefinition["modulate"] {
	return ({ role, progress, width, height }) => {
		if (role === "out") return {};
		const offset = 1 - easeInOut(progress);
		return { translateX: dx * offset * width, translateY: dy * offset * height };
	};
}

function wipe(direction: [number, number]): TransitionDefinition["modulate"] {
	return ({ role, progress }) => {
		if (role === "out") return {};
		return {
			effectPasses: [
				{
					shader: "transition-wipe",
					uniforms: { u_wipe_direction: direction, u_progress: progress, u_softness: 0.08 },
				},
			],
		};
	};
}

function blurPasses(progress: number, width: number, height: number): EffectPass[] {
	const strength = Math.sin(Math.PI * progress);
	return buildGaussianBlurPasses({
		sigmaX: strength * width * 0.02,
		sigmaY: strength * height * 0.02,
	});
}

/** Shape ids understood by the `transition-shape` shader. */
const SHAPE = {
	box: 0, diamond: 1, cross: 2, star: 3, heart: 4, triangle: 5, pentagon: 6,
	hexagon: 7, x: 8, barnDoorVertical: 9, barnDoorHorizontal: 10, oval: 11,
	clock: 12, radial: 13, spiral: 14, blinds: 15, verticalBlinds: 16,
	checker: 17, band: 18, blocks: 19, dither: 20, luma: 21, split: 30,
} as const;

function shapeMask(
	shape: number,
	{ softness = 0.04, bands = 1, eased = true }: { softness?: number; bands?: number; eased?: boolean } = {},
): TransitionDefinition["modulate"] {
	return ({ role, progress, width, height }) => {
		if (role === "out") return {};
		const t = eased ? easeInOut(progress) : progress;
		return {
			effectPasses: [
				{
					shader: "transition-shape",
					uniforms: {
						u_shape: shape,
						u_progress: t,
						u_softness: softness,
						u_aspect: width / height,
						u_bands: bands,
						u_split: 1 - t,
					},
				},
			],
		};
	};
}

function whip(direction: 1 | -1): TransitionDefinition["modulate"] {
	return ({ role, progress, width, height }) => {
		const e = easeInOut(progress);
		const offset = role === "out" ? -e : 1 - e;
		const streak = Math.sin(Math.PI * progress);
		return {
			translateX: direction * offset * width,
			effectPasses: buildGaussianBlurPasses({
				sigmaX: streak * width * 0.04,
				sigmaY: 0.0001,
			}),
		};
	};
}

const incomingOnlyAfterMidpoint = (role: TransitionRole, progress: number) =>
	role === "in" ? (progress >= 0.5 ? 1 : 0) : 1;

/** Original transition set, grouped like a typical editor library. */
export const TRANSITION_DEFINITIONS: TransitionDefinition[] = [
	// Basic
	{
		type: "dissolve",
		name: "Dissolve",
		group: "Basic",
		modulate: ({ role, progress }) => (role === "in" ? { opacity: progress } : {}),
	},
	{ type: "fade-black", name: "Fade to Black", group: "Basic", modulate: fadeThroughColor([0, 0, 0]) },
	{ type: "fade-white", name: "Fade to White", group: "Basic", modulate: fadeThroughColor([1, 1, 1]) },
	{
		type: "blur",
		name: "Blur",
		group: "Basic",
		modulate: ({ role, progress, width, height }) => ({
			opacity: role === "in" ? smoothstep(0.35, 0.65, progress) : 1,
			effectPasses: blurPasses(progress, width, height),
		}),
	},

	// Dissolve
	{
		type: "additive-dissolve",
		name: "Additive Dissolve",
		group: "Dissolve",
		modulate: ({ role, progress }) => {
			const glow = Math.sin(Math.PI * progress) * 0.25;
			return {
				opacity: role === "in" ? progress : 1,
				effectPasses: [{ shader: "color-fade", uniforms: { u_color: [1, 1, 1], u_amount: glow } }],
			};
		},
	},
	{
		type: "non-additive-dissolve",
		name: "Non-Additive Dissolve",
		group: "Dissolve",
		modulate: ({ role, progress }) =>
			role === "in" ? { opacity: smoothstep(0.15, 0.85, progress) } : {},
	},
	{ type: "luma-fade", name: "Luma Fade", group: "Dissolve", modulate: shapeMask(SHAPE.luma, { softness: 0.2, eased: false }) },
	{ type: "dither-dissolve", name: "Dither Dissolve", group: "Dissolve", modulate: shapeMask(SHAPE.dither, { softness: 0.001, eased: false }) },

	// Slide
	{ type: "push-left", name: "Push Left", group: "Slide", modulate: push(1, 0) },
	{ type: "push-right", name: "Push Right", group: "Slide", modulate: push(-1, 0) },
	{ type: "push-up", name: "Push Up", group: "Slide", modulate: push(0, 1) },
	{ type: "push-down", name: "Push Down", group: "Slide", modulate: push(0, -1) },
	{ type: "slide-left", name: "Slide Left", group: "Slide", modulate: slide(1, 0) },
	{ type: "slide-right", name: "Slide Right", group: "Slide", modulate: slide(-1, 0) },
	{ type: "slide-up", name: "Slide Up", group: "Slide", modulate: slide(0, 1) },
	{ type: "slide-down", name: "Slide Down", group: "Slide", modulate: slide(0, -1) },
	{ type: "split", name: "Split", group: "Slide", modulate: shapeMask(SHAPE.split) },
	{ type: "whip-left", name: "Whip Left", group: "Slide", modulate: whip(1) },
	{ type: "whip-right", name: "Whip Right", group: "Slide", modulate: whip(-1) },

	// Wipe
	{ type: "wipe-left", name: "Wipe Left", group: "Wipe", modulate: wipe([-1, 0]) },
	{ type: "wipe-right", name: "Wipe Right", group: "Wipe", modulate: wipe([1, 0]) },
	{ type: "wipe-up", name: "Wipe Up", group: "Wipe", modulate: wipe([0, -1]) },
	{ type: "wipe-down", name: "Wipe Down", group: "Wipe", modulate: wipe([0, 1]) },
	{ type: "wipe-diagonal", name: "Wipe Diagonal", group: "Wipe", modulate: wipe([Math.SQRT1_2, Math.SQRT1_2]) },
	{
		type: "iris",
		name: "Circle Iris",
		group: "Iris",
		modulate: ({ role, progress, width, height }) =>
			role === "in"
				? {
						effectPasses: [
							{
								shader: "transition-iris",
								uniforms: { u_progress: easeInOut(progress), u_softness: 0.04, u_aspect: width / height },
							},
						],
					}
				: {},
	},

	{ type: "barn-door-vertical", name: "Barn Door", group: "Wipe", modulate: shapeMask(SHAPE.barnDoorVertical) },
	{ type: "barn-door-horizontal", name: "Barn Door Horizontal", group: "Wipe", modulate: shapeMask(SHAPE.barnDoorHorizontal) },
	{ type: "clock-wipe", name: "Clock Wipe", group: "Wipe", modulate: shapeMask(SHAPE.clock, { softness: 0.02 }) },
	{ type: "radial-wipe", name: "Radial Wipe", group: "Wipe", modulate: shapeMask(SHAPE.radial, { softness: 0.03 }) },
	{ type: "spiral-wipe", name: "Spiral Wipe", group: "Wipe", modulate: shapeMask(SHAPE.spiral, { softness: 0.01, eased: false }) },
	{ type: "venetian-blinds", name: "Venetian Blinds", group: "Wipe", modulate: shapeMask(SHAPE.blinds, { softness: 0.05, bands: 8 }) },
	{ type: "vertical-blinds", name: "Vertical Blinds", group: "Wipe", modulate: shapeMask(SHAPE.verticalBlinds, { softness: 0.05, bands: 10 }) },
	{ type: "band-wipe", name: "Band Wipe", group: "Wipe", modulate: shapeMask(SHAPE.band, { softness: 0.03, bands: 6 }) },
	{ type: "checkerboard", name: "Checkerboard", group: "Wipe", modulate: shapeMask(SHAPE.checker, { softness: 0.02, bands: 6 }) },
	{ type: "x-wipe", name: "X Wipe", group: "Wipe", modulate: shapeMask(SHAPE.x) },
	{ type: "random-blocks", name: "Random Blocks", group: "Wipe", modulate: shapeMask(SHAPE.blocks, { softness: 0.001, bands: 9, eased: false }) },

	// Iris
	{ type: "iris-box", name: "Box Iris", group: "Iris", modulate: shapeMask(SHAPE.box) },
	{ type: "iris-diamond", name: "Diamond Iris", group: "Iris", modulate: shapeMask(SHAPE.diamond) },
	{ type: "iris-cross", name: "Cross Iris", group: "Iris", modulate: shapeMask(SHAPE.cross) },
	{ type: "iris-oval", name: "Oval Iris", group: "Iris", modulate: shapeMask(SHAPE.oval) },
	{ type: "iris-triangle", name: "Triangle Iris", group: "Iris", modulate: shapeMask(SHAPE.triangle) },
	{ type: "iris-pentagon", name: "Pentagon Iris", group: "Iris", modulate: shapeMask(SHAPE.pentagon) },
	{ type: "iris-hexagon", name: "Hexagon Iris", group: "Iris", modulate: shapeMask(SHAPE.hexagon) },

	// Shape
	{ type: "shape-star", name: "Star", group: "Shape", modulate: shapeMask(SHAPE.star, { softness: 0.03 }) },
	{ type: "shape-heart", name: "Heart", group: "Shape", modulate: shapeMask(SHAPE.heart, { softness: 0.03 }) },

	// Camera
	{
		type: "zoom-in",
		name: "Zoom In",
		group: "Camera",
		modulate: ({ role, progress }) => {
			const e = easeInOut(progress);
			return role === "out"
				? { scale: 1 + e * 0.8 }
				: { scale: 0.7 + 0.3 * e, opacity: smoothstep(0.3, 0.7, progress) };
		},
	},
	{
		type: "zoom-out",
		name: "Zoom Out",
		group: "Camera",
		modulate: ({ role, progress }) => {
			const e = easeInOut(progress);
			return role === "out"
				? { scale: 1 - e * 0.4 }
				: { scale: 1.6 - 0.6 * e, opacity: smoothstep(0.3, 0.7, progress) };
		},
	},
	{
		type: "spin",
		name: "Spin",
		group: "Camera",
		modulate: ({ role, progress }) => {
			const e = easeInOut(progress);
			return role === "out"
				? { rotate: e * 180, scale: Math.max(0.001, 1 - e) }
				: { rotate: (1 - e) * -180, scale: Math.max(0.001, e) };
		},
	},

	// Effects
	{
		type: "glitch",
		name: "Glitch",
		group: "Effects",
		modulate: ({ role, progress }) => ({
			opacity: incomingOnlyAfterMidpoint(role, progress),
			effectPasses: [
				{
					shader: "glitch",
					uniforms: { u_amount: Math.sin(Math.PI * progress), u_seed: Math.floor(progress * 12) },
				},
			],
		}),
	},
	{
		type: "flash",
		name: "Flash",
		group: "Effects",
		modulate: ({ role, progress }) => {
			const amount = Math.pow(Math.sin(Math.PI * progress), 0.5);
			return {
				opacity: incomingOnlyAfterMidpoint(role, progress),
				effectPasses: [
					{ shader: "color-fade", uniforms: { u_color: [1, 1, 1], u_amount: amount } },
				],
			};
		},
	},
];

const byType = new Map(TRANSITION_DEFINITIONS.map((definition) => [definition.type, definition]));

export function getTransitionDefinition(type: string): TransitionDefinition | undefined {
	return byType.get(type);
}
