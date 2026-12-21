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

	// Slide
	{ type: "push-left", name: "Push Left", group: "Slide", modulate: push(1, 0) },
	{ type: "push-right", name: "Push Right", group: "Slide", modulate: push(-1, 0) },
	{ type: "push-up", name: "Push Up", group: "Slide", modulate: push(0, 1) },
	{ type: "push-down", name: "Push Down", group: "Slide", modulate: push(0, -1) },
	{ type: "slide-left", name: "Slide Left", group: "Slide", modulate: slide(1, 0) },
	{ type: "slide-right", name: "Slide Right", group: "Slide", modulate: slide(-1, 0) },

	// Wipe
	{ type: "wipe-left", name: "Wipe Left", group: "Wipe", modulate: wipe([-1, 0]) },
	{ type: "wipe-right", name: "Wipe Right", group: "Wipe", modulate: wipe([1, 0]) },
	{ type: "wipe-up", name: "Wipe Up", group: "Wipe", modulate: wipe([0, -1]) },
	{ type: "wipe-down", name: "Wipe Down", group: "Wipe", modulate: wipe([0, 1]) },
	{ type: "wipe-diagonal", name: "Wipe Diagonal", group: "Wipe", modulate: wipe([Math.SQRT1_2, Math.SQRT1_2]) },
	{
		type: "iris",
		name: "Circle Open",
		group: "Wipe",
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
