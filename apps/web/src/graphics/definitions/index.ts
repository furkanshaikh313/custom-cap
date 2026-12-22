import { graphicsRegistry } from "../registry";
import { CAMERA_GRAPHIC_ID, cameraGraphicDefinition } from "./camera";
import { ellipseGraphicDefinition } from "./ellipse";
import { GROUP_GRAPHIC_ID, groupGraphicDefinition } from "./group";
import { NULL_GRAPHIC_ID, nullGraphicDefinition } from "./null";
import { PATH_GRAPHIC_ID, pathGraphicDefinition } from "./path";
import { polygonGraphicDefinition } from "./polygon";
import { rectangleGraphicDefinition } from "./rectangle";
import { starGraphicDefinition } from "./star";

const defaultGraphicDefinitions = [
	rectangleGraphicDefinition,
	ellipseGraphicDefinition,
	polygonGraphicDefinition,
	starGraphicDefinition,
	pathGraphicDefinition,
	nullGraphicDefinition,
	groupGraphicDefinition,
	cameraGraphicDefinition,
];

export function registerDefaultGraphics(): void {
	for (const definition of defaultGraphicDefinitions) {
		if (graphicsRegistry.has(definition.id)) {
			continue;
		}
		graphicsRegistry.register({
			key: definition.id,
			definition,
		});
	}
}

export {
	CAMERA_GRAPHIC_ID,
	GROUP_GRAPHIC_ID,
	NULL_GRAPHIC_ID,
	PATH_GRAPHIC_ID,
	ellipseGraphicDefinition,
	polygonGraphicDefinition,
	rectangleGraphicDefinition,
	starGraphicDefinition,
};
export { STROKE_ALIGN_PARAM } from "./shared";
