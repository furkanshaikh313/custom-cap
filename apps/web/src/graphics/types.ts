import type { ParamDefinition, ParamValues } from "@/params";

export const DEFAULT_GRAPHIC_SOURCE_SIZE = 512;

export interface GraphicRenderContext {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	params: ParamValues;
	width: number;
	height: number;
}

export interface GraphicDefinition {
	id: string;
	name: string;
	keywords: string[];
	/** Made by its own command, so it isn't offered as a shape. */
	isInternal?: boolean;
	params: ParamDefinition[];
	/** Size in shape units, for shapes that don't fill the standard square. */
	getSize?(context: { params: ParamValues }): { width: number; height: number };
	render(context: GraphicRenderContext): void;
}

export interface GraphicInstance {
	definitionId: string;
	params: ParamValues;
}
