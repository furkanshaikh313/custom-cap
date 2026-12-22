import type { SceneTracks } from "@/timeline/types";

/** Middle and size of an area, in canvas pixels from the middle of the canvas. */
export interface GroupBox {
	x: number;
	y: number;
	width: number;
	height: number;
}

/** Layers that move, fade and take effects as one. They keep their own timeline. */
export interface LayerGroup {
	tracks: SceneTracks;
	/** The point the group turns and grows around. The group's position places it. */
	pivot: { x: number; y: number };
	/** What the layers cover, for handles, masks and effects. */
	box: GroupBox;
}
