import { BaseNode } from "./base-node";
import type { Effect, EffectPass } from "@/effects/types";
import type { Mask } from "@/masks/types";
import type { BlendMode, Transform } from "@/rendering";
import type { RetimeConfig, VisualElement } from "@/timeline";
import type { TransitionWindow } from "@/transitions/types";

export interface VisualNodeParams {
	duration: number;
	timeOffset: number;
	trimStart: number;
	trimEnd: number;
	retime?: RetimeConfig;
	transform: Transform;
	animations?: VisualElement["animations"];
	opacity: number;
	blendMode?: BlendMode;
	effects?: Effect[];
	masks?: Mask[];
	/** Transition windows that extend and modulate this clip around its cuts. */
	transitions?: TransitionWindow[];
	/** Set for layers that follow another one: their place on the canvas at a timeline time. */
	worldTransformAt?: (time: number) => Transform;
	/** How long the shutter stays open, as a percentage of a frame. */
	motionBlur?: number;
}

export interface ResolvedVisualNodeState {
	localTime: number;
	transform: Transform;
	/** Size on the canvas before the layer's own scale. */
	size: { width: number; height: number };
	opacity: number;
	effectPasses: EffectPass[][];
	/** Passes drawn after the mask, such as a border. Only used on masked layers. */
	afterMaskPasses?: EffectPass[][];
	/** Poses to average for motion blur. Null when off or when the layer is still. */
	motion: Transform[] | null;
}

export interface ResolvedVisualSourceNodeState extends ResolvedVisualNodeState {
	source: CanvasImageSource;
	sourceWidth: number;
	sourceHeight: number;
}

export abstract class VisualNode<
	Params extends VisualNodeParams = VisualNodeParams,
	Resolved extends ResolvedVisualNodeState = ResolvedVisualNodeState,
> extends BaseNode<Params, Resolved> {}
