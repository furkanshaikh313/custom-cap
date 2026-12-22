/** Eases a cubic curve can't draw. They replace the curve between two keyframes. */
export type SegmentEasingType = "bounce" | "elastic" | "overshoot" | "steps";

export interface SegmentEasing {
	type: SegmentEasingType;
	/** Number of bounces, swings or steps, or how far an overshoot goes. */
	amount: number;
}

export interface SegmentEasingDefinition {
	type: SegmentEasingType;
	label: string;
	amountLabel: string;
	min: number;
	max: number;
	step: number;
	default: number;
}

export const SEGMENT_EASINGS: readonly SegmentEasingDefinition[] = [
	{ type: "bounce", label: "Bounce", amountLabel: "Bounces", min: 1, max: 6, step: 1, default: 3 },
	{ type: "elastic", label: "Elastic", amountLabel: "Swings", min: 1, max: 8, step: 1, default: 3 },
	{ type: "overshoot", label: "Overshoot", amountLabel: "Strength", min: 0.5, max: 6, step: 0.1, default: 1.7 },
	{ type: "steps", label: "Steps", amountLabel: "Steps", min: 2, max: 24, step: 1, default: 6 },
];

/** Speed kept after each bounce. */
const BOUNCE_REBOUND = 0.5;
const BAKED_SAMPLES = 48;

function bounce({ progress, bounces }: { progress: number; bounces: number }): number {
	// Time is measured in "first drops": the drop takes 1, bounce k takes 2 * rebound^k.
	let total = 1;
	for (let k = 1; k <= bounces; k++) total += 2 * BOUNCE_REBOUND ** k;
	let time = progress * total;
	if (time <= 1) return time * time;
	time -= 1;
	for (let k = 1; k <= bounces; k++) {
		const half = BOUNCE_REBOUND ** k;
		if (time <= 2 * half) {
			const height = half * half * (1 - (time / half - 1) ** 2);
			return 1 - height;
		}
		time -= 2 * half;
	}
	return 1;
}

/** Eased progress: exactly 0 at the first keyframe and 1 at the second. */
export function easeProgress({
	easing,
	progress,
}: {
	easing: SegmentEasing;
	progress: number;
}): number {
	if (progress <= 0) return 0;
	if (progress >= 1) return 1;
	switch (easing.type) {
		case "bounce":
			return bounce({ progress, bounces: Math.max(1, Math.round(easing.amount)) });
		case "elastic": {
			const swings = Math.max(1, Math.round(easing.amount));
			const fade = 2 ** (-8 * progress) * (1 - progress);
			return 1 - fade * Math.cos(2 * Math.PI * swings * progress);
		}
		case "overshoot": {
			const back = progress - 1;
			return 1 + (easing.amount + 1) * back ** 3 + easing.amount * back ** 2;
		}
		case "steps": {
			const count = Math.max(1, Math.round(easing.amount));
			return Math.floor(progress * count) / count;
		}
	}
}

/**
 * The points strictly between two keyframes that redraw an ease with plain
 * keyframes. Used when a clip is split partway through one.
 */
export function bakeEasing({
	easing,
}: {
	easing: SegmentEasing;
}): { points: { progress: number; value: number }[]; isStepped: boolean } {
	const isStepped = easing.type === "steps";
	const count = isStepped
		? Math.max(1, Math.round(easing.amount))
		: BAKED_SAMPLES;
	const points = Array.from({ length: count - 1 }, (_, index) => {
		const progress = (index + 1) / count;
		return {
			progress,
			value: isStepped ? progress : easeProgress({ easing, progress }),
		};
	});
	return { points, isStepped };
}
