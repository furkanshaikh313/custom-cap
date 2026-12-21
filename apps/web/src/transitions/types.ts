import type { EffectPass } from "@/effects/types";
import type { MediaTime } from "@/wasm";

/** A transition stored on the incoming clip; it straddles the cut before it. */
export interface ClipTransition {
	type: string;
	/** Total length in ticks, centred on the cut. */
	duration: MediaTime;
}

export type TransitionRole = "out" | "in";

/** How a transition changes one clip at a given progress. */
export interface TransitionModulation {
	opacity: number;
	translateX: number;
	translateY: number;
	scale: number;
	rotate: number;
	effectPasses: EffectPass[];
}

export interface TransitionDefinition {
	type: string;
	name: string;
	group: "Basic" | "Slide" | "Wipe" | "Camera" | "Effects";
	modulate(args: {
		role: TransitionRole;
		/** 0 at the start of the transition window, 1 at the end. */
		progress: number;
		width: number;
		height: number;
	}): Partial<TransitionModulation>;
}

/** Transition window attached to a render node (absolute timeline ticks). */
export interface TransitionWindow {
	type: string;
	role: TransitionRole;
	start: number;
	end: number;
}
