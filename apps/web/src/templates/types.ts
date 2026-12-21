/**
 * Templates are project fragments with replaceable media slots. Everything is
 * in seconds and relative positions so a template works at any canvas size;
 * `build.ts` turns one into concrete timeline elements.
 */

export type TemplateAspect = "16:9" | "9:16" | "1:1";

export type TemplateCategory =
	| "Vlog"
	| "Travel"
	| "Birthday"
	| "Love"
	| "Beat"
	| "Promo"
	| "Slideshow"
	| "Intro";

/** Camera move applied to a slot's clip with keyframes (Ken Burns style). */
export type SlotMotion =
	| "none"
	| "zoom-in"
	| "zoom-out"
	| "pan-left"
	| "pan-right"
	| "pan-up"
	| "pop";

export interface TemplateMediaSlot {
	/** Seconds this slot lasts on the timeline. */
	duration: number;
	/** Filter preset id (see effects/filters/presets.ts), without the "filter:" prefix. */
	filter?: string;
	motion?: SlotMotion;
	/** Transition from the previous slot into this one. Ignored on the first slot. */
	transitionIn?: { type: string; duration: number };
}

/** Text entrance/exit, done with opacity, scale and position keyframes. */
export type TextMotion = "fade" | "pop" | "rise" | "slide-left" | "none";

export interface TemplateTextSlot {
	/** Seconds from the template start. */
	start: number;
	duration: number;
	/** Placeholder text the user replaces. */
	text: string;
	/** Text style preset id (see text/presets.ts). */
	style: string;
	/** Vertical position as a share of half the canvas height: -1 top, 0 centre, 1 bottom. */
	y?: number;
	/** Font size override, in the editor's units (90 = full canvas height). */
	size?: number;
	motion?: TextMotion;
}

export interface TemplateDefinition {
	id: string;
	name: string;
	category: TemplateCategory;
	aspect: TemplateAspect;
	description: string;
	slots: TemplateMediaSlot[];
	texts: TemplateTextSlot[];
	/** Two colours for the card artwork. */
	palette: [string, string];
	/** Music suggestion: a category query for the audio library. */
	musicQuery?: string;
}

export function templateDuration(template: TemplateDefinition): number {
	const media = template.slots.reduce((sum, slot) => sum + slot.duration, 0);
	const text = template.texts.reduce(
		(end, slot) => Math.max(end, slot.start + slot.duration),
		0,
	);
	return Math.max(media, text);
}
