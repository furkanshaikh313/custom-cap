import type { CameraLookup } from "@/scene3d/camera";
import type { AnyBaseNode } from "./base-node";
import {
	VisualNode,
	type ResolvedVisualNodeState,
	type VisualNodeParams,
} from "./visual-node";

export interface GroupNodeParams extends VisualNodeParams {
	/** The layers inside, bottom to top. */
	content: AnyBaseNode[];
	/** Layers whose shape cuts the content. */
	matte: { nodes: AnyBaseNode[]; isInverted: boolean } | null;
	cameraLookup: CameraLookup;
	/** Middle and size of what the group covers, from its pivot. */
	box: { x: number; y: number; width: number; height: number };
	/** The pivot, from the middle of the canvas. */
	pivot: { x: number; y: number };
}

/** Layers drawn together on a see-through canvas, then treated as one. */
export class GroupNode extends VisualNode<
	GroupNodeParams,
	ResolvedVisualNodeState
> {}
