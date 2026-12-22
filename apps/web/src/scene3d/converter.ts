import { createLinkConverter, ownTransformAt } from "@/linking/resolve";
import type { Transform } from "@/rendering";
import type { SceneTracks, TimelineElement } from "@/timeline/types";
import { createStage, layerDepthAt } from "./camera";
import { positionFor, STANDARD_VIEW } from "./projection";

/**
 * Converts between a layer's own values and where it appears on the canvas at
 * one moment, through what it follows and the camera. In depth the position is
 * exact; size and turn are measured around the layer's position.
 */
export function createCanvasConverter({
	element,
	time,
	tracks,
	canvas,
}: {
	element: TimelineElement;
	time: number;
	tracks: SceneTracks;
	canvas: { width: number; height: number };
}): {
	toWorld: (own: Transform) => Transform;
	toOwn: (world: Transform) => Transform;
} {
	const link = createLinkConverter({ element, time, tracks });
	const stage = createStage({ tracks, time, canvas });
	const start = link.toWorld(ownTransformAt({ element, time }));
	const seen = stage.place(element, start);
	if (!seen.plane) return link;

	const { z } = layerDepthAt({ element, time });
	const growX = seen.scaleX / start.scaleX || 1;
	const growY = seen.scaleY / start.scaleY || 1;
	const direction = growX * growY < 0 ? -1 : 1;
	return {
		toWorld: (own) => {
			const { plane: _plane, ...flat } = stage.place(element, link.toWorld(own));
			return flat;
		},
		toOwn: (world) =>
			link.toOwn({
				position:
					positionFor({
						point: world.position,
						z,
						view: stage.camera ?? STANDARD_VIEW,
						canvas,
					}) ?? start.position,
				scaleX: world.scaleX / growX,
				scaleY: world.scaleY / growY,
				rotate: start.rotate + direction * (world.rotate - seen.rotate),
			}),
	};
}
