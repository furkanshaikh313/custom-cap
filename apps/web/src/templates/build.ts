import type { MediaTime } from "@/wasm";
import type { ElementAnimations, ScalarAnimationKey } from "@/animation/types";
import type { ParamValues } from "@/params";
import type { ClipTransition } from "@/transitions/types";
import { getTextStylePreset } from "@/text/presets";
import type {
	SlotMotion,
	TemplateDefinition,
	TemplateTextSlot,
	TextMotion,
} from "./types";

/** Same value as the wasm TICKS_PER_SECOND; kept here so this module has no wasm import. */
export const TEMPLATE_TICKS_PER_SECOND = 120_000;

const ticks = (seconds: number) =>
	Math.round(seconds * TEMPLATE_TICKS_PER_SECOND) as MediaTime;

export interface SlotMedia {
	mediaId: string;
	mediaType: "video" | "image";
	name: string;
	width?: number;
	height?: number;
	/** Source length in seconds (video only). */
	durationSeconds?: number;
}

export interface PlannedVisual {
	slotIndex: number;
	media: SlotMedia;
	startTime: MediaTime;
	duration: MediaTime;
	trimStart: MediaTime;
	trimEnd: MediaTime;
	sourceDuration?: MediaTime;
	params: ParamValues;
	animations?: ElementAnimations;
	filter?: string;
	transitionIn?: ClipTransition;
	/** The source video is shorter than the slot, so the clip ends early. */
	short: boolean;
}

export interface PlannedText {
	name: string;
	startTime: MediaTime;
	duration: MediaTime;
	params: ParamValues;
	animations?: ElementAnimations;
}

export interface TemplatePlan {
	visuals: PlannedVisual[];
	texts: PlannedText[];
	duration: MediaTime;
}

export function aspectToCanvas(aspect: TemplateDefinition["aspect"]): {
	width: number;
	height: number;
} {
	if (aspect === "9:16") return { width: 1080, height: 1920 };
	if (aspect === "1:1") return { width: 1080, height: 1080 };
	return { width: 1920, height: 1080 };
}

/**
 * Scale that makes media cover the canvas. The renderer fits media inside the
 * canvas at scale 1, so cover = (cover size) / (contain size).
 */
export function coverScale({
	mediaWidth,
	mediaHeight,
	canvasWidth,
	canvasHeight,
}: {
	mediaWidth?: number;
	mediaHeight?: number;
	canvasWidth: number;
	canvasHeight: number;
}): number {
	if (!mediaWidth || !mediaHeight) return 1;
	const contain = Math.min(canvasWidth / mediaWidth, canvasHeight / mediaHeight);
	const cover = Math.max(canvasWidth / mediaWidth, canvasHeight / mediaHeight);
	return cover / contain;
}

type IdFactory = () => string;

function scalarKeys({
	points,
	nextId,
}: {
	points: Array<[time: MediaTime, value: number]>;
	nextId: IdFactory;
}): { keys: ScalarAnimationKey[] } {
	return {
		keys: points.map(([time, value]) => ({
			id: nextId(),
			time,
			value,
			segmentToNext: "linear",
			tangentMode: "auto",
		})),
	};
}

/** Keyframes for a slot's camera move, on top of its base (cover) scale. */
export function slotMotionAnimations({
	motion,
	duration,
	baseScale,
	canvasWidth,
	canvasHeight,
	nextId,
}: {
	motion: SlotMotion | undefined;
	duration: MediaTime;
	baseScale: number;
	canvasWidth: number;
	canvasHeight: number;
	nextId: IdFactory;
}): ElementAnimations | undefined {
	if (!motion || motion === "none" || duration <= 0) return undefined;
	const end = duration;
	const scale = (from: number, to: number) => {
		const channel = (): { keys: ScalarAnimationKey[] } =>
			scalarKeys({ points: [[0 as MediaTime, baseScale * from], [end, baseScale * to]], nextId });
		return { "transform.scaleX": channel(), "transform.scaleY": channel() };
	};
	// Pans need headroom, so they also zoom in a little.
	const panScale = 1.12;
	const panX = canvasWidth * 0.04;
	const panY = canvasHeight * 0.04;
	switch (motion) {
		case "zoom-in":
			return scale(1, 1.15);
		case "zoom-out":
			return scale(1.15, 1);
		case "pop": {
			const popEnd = Math.min(end, ticks(0.25)) as MediaTime;
			const channel = () =>
				scalarKeys({
					points: [[0 as MediaTime, baseScale * 1.25], [popEnd, baseScale]],
					nextId,
				});
			return { "transform.scaleX": channel(), "transform.scaleY": channel() };
		}
		case "pan-left":
		case "pan-right":
		case "pan-up": {
			const fixed = (value: number) =>
				scalarKeys({ points: [[0 as MediaTime, value]], nextId });
			const animations: ElementAnimations = {
				"transform.scaleX": fixed(baseScale * panScale),
				"transform.scaleY": fixed(baseScale * panScale),
			};
			if (motion === "pan-up") {
				animations["transform.positionY"] = scalarKeys({ points: [[0 as MediaTime, panY], [end, -panY]], nextId });
			} else {
				const direction = motion === "pan-left" ? 1 : -1;
				animations["transform.positionX"] = scalarKeys({
					points: [[0 as MediaTime, panX * direction], [end, -panX * direction]],
					nextId,
				});
			}
			return animations;
		}
	}
}

const TEXT_IN = 0.35;
const TEXT_OUT = 0.3;

/** Entrance and exit keyframes for a text slot. */
export function textMotionAnimations({
	motion,
	duration,
	baseY,
	canvasWidth,
	canvasHeight,
	nextId,
}: {
	motion: TextMotion | undefined;
	duration: MediaTime;
	baseY: number;
	canvasWidth: number;
	canvasHeight: number;
	nextId: IdFactory;
}): ElementAnimations | undefined {
	if (!motion || motion === "none") return undefined;
	const inEnd = Math.min(ticks(TEXT_IN), Math.floor(duration / 2)) as MediaTime;
	const outStart = Math.max(duration - ticks(TEXT_OUT), Math.ceil(duration / 2)) as MediaTime;
	const end = duration;
	const opacity = scalarKeys({
		points: [[0 as MediaTime, 0], [inEnd, 1], [outStart, 1], [end, 0]],
		nextId,
	});
	const animations: ElementAnimations = { opacity };
	if (motion === "pop") {
		const settle = Math.min(inEnd + ticks(0.12), outStart) as MediaTime;
		const points: Array<[MediaTime, number]> =
			settle > inEnd
				? [[0 as MediaTime, 0.6], [inEnd, 1.08], [settle, 1]]
				: [[0 as MediaTime, 0.6], [inEnd, 1]];
		const channel = () => scalarKeys({ points, nextId });
		animations["transform.scaleX"] = channel();
		animations["transform.scaleY"] = channel();
	} else if (motion === "rise") {
		animations["transform.positionY"] = scalarKeys({
			points: [[0 as MediaTime, baseY + canvasHeight * 0.04], [inEnd, baseY]],
			nextId,
		});
	} else if (motion === "slide-left") {
		animations["transform.positionX"] = scalarKeys({
			points: [[0 as MediaTime, canvasWidth * 0.08], [inEnd, 0]],
			nextId,
		});
	}
	return animations;
}

export function buildTextParams({
	slot,
	content,
	canvasHeight,
}: {
	slot: TemplateTextSlot;
	content?: string;
	canvasHeight: number;
}): ParamValues {
	const preset = getTextStylePreset(slot.style);
	return {
		...(preset?.params ?? {}),
		content: content ?? slot.text,
		...(slot.size !== undefined ? { fontSize: slot.size } : {}),
		"transform.positionY": Math.round((slot.y ?? 0) * (canvasHeight / 2)),
	};
}

/**
 * Lays a template out on the timeline from `startSeconds`. Media fills the
 * slots in order (cover-scaled, with the slot's move and filter); a missing
 * media entry skips its slot. Text uses `textOverrides[i]` when given.
 */
export function planTemplate({
	template,
	media,
	textOverrides = [],
	canvas,
	startSeconds = 0,
	nextId,
}: {
	template: TemplateDefinition;
	media: Array<SlotMedia | null>;
	textOverrides?: Array<string | undefined>;
	canvas: { width: number; height: number };
	startSeconds?: number;
	nextId: IdFactory;
}): TemplatePlan {
	const visuals: PlannedVisual[] = [];
	let cursor = startSeconds;
	template.slots.forEach((slot, slotIndex) => {
		const slotStart = cursor;
		cursor += slot.duration;
		const item = media[slotIndex];
		if (!item) return;

		const sourceSeconds =
			item.mediaType === "video" ? item.durationSeconds ?? slot.duration : undefined;
		const seconds =
			sourceSeconds !== undefined ? Math.min(slot.duration, sourceSeconds) : slot.duration;
		const duration = ticks(seconds);
		const baseScale = coverScale({
			mediaWidth: item.width,
			mediaHeight: item.height,
			canvasWidth: canvas.width,
			canvasHeight: canvas.height,
		});
		const sourceDuration = sourceSeconds !== undefined ? ticks(sourceSeconds) : undefined;
		const previous = visuals[visuals.length - 1];
		const followsPrevious =
			previous !== undefined &&
			previous.startTime + previous.duration === ticks(slotStart);

		visuals.push({
			slotIndex,
			media: item,
			startTime: ticks(slotStart),
			duration,
			trimStart: 0 as MediaTime,
			trimEnd: (sourceDuration !== undefined ? sourceDuration - duration : 0) as MediaTime,
			sourceDuration,
			params: {
				"transform.scaleX": baseScale,
				"transform.scaleY": baseScale,
			},
			animations: slotMotionAnimations({
				motion: slot.motion,
				duration,
				baseScale,
				canvasWidth: canvas.width,
				canvasHeight: canvas.height,
				nextId,
			}),
			filter: slot.filter,
			transitionIn:
				slot.transitionIn && followsPrevious
					? { type: slot.transitionIn.type, duration: ticks(slot.transitionIn.duration) }
					: undefined,
			short: sourceSeconds !== undefined && sourceSeconds < slot.duration,
		});
	});

	const texts: PlannedText[] = template.texts.map((slot, index) => {
		const duration = ticks(slot.duration);
		const params = buildTextParams({
			slot,
			content: textOverrides[index],
			canvasHeight: canvas.height,
		});
		return {
			name: textOverrides[index] ?? slot.text,
			startTime: ticks(startSeconds + slot.start),
			duration,
			params,
			animations: textMotionAnimations({
				motion: slot.motion,
				duration,
				baseY: params["transform.positionY"] as number,
				canvasWidth: canvas.width,
				canvasHeight: canvas.height,
				nextId,
			}),
		};
	});

	const mediaEnd = startSeconds + template.slots.reduce((sum, slot) => sum + slot.duration, 0);
	const textEnd = Math.max(
		startSeconds,
		...template.texts.map((slot) => startSeconds + slot.start + slot.duration),
	);
	return { visuals, texts, duration: ticks(Math.max(mediaEnd, textEnd) - startSeconds) };
}
