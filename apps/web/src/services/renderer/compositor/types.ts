import type { BlendMode } from "@/rendering";
import type { Matrix3 } from "@/scene3d/matrix";
import type { EffectPass } from "@/effects/types";

export type FrameDescriptor = {
	width: number;
	height: number;
	clear: {
		color: [number, number, number, number];
	};
	items: FrameItemDescriptor[];
};

export type FrameItemDescriptor =
	| {
			type: "layer";
			textureId: string;
			transform: QuadTransformDescriptor;
			opacity: number;
			blendMode: BlendMode;
			effectPassGroups: EffectPass[][];
			/** Effects that follow the masked shape, such as a border. */
			afterMaskPassGroups?: EffectPass[][];
			mask: LayerMaskDescriptor | null;
			motionBlur?: MotionBlurDescriptor;
			/** Set on groups: the layers to draw instead of `textureId`. */
			content?: {
				items: FrameItemDescriptor[];
				/** Layers whose shape cuts the others. */
				matte: { items: FrameItemDescriptor[]; inverted: boolean } | null;
			};
	  }
	| {
			type: "sceneEffect";
			effectPassGroups: EffectPass[][];
	  };

export type QuadTransformDescriptor = {
	centerX: number;
	centerY: number;
	width: number;
	height: number;
	rotationDegrees: number;
	flipX: boolean;
	flipY: boolean;
	/** For layers in depth: canvas pixels to a place (0 to 1) on the texture, row by row. */
	matrix?: Matrix3;
};

export type MotionBlurDescriptor = {
	samples: QuadTransformDescriptor[];
	/**
	 * "source": samples place the layer's own texture, so nothing is cropped at
	 * the canvas edge. "layer": samples move the finished layer, for when the
	 * blur has to come after a mask or chroma key.
	 */
	stage: "source" | "layer";
};

export type LayerMaskDescriptor = {
	textureId: string;
	feather: number;
	inverted: boolean;
	/** Where the texture goes. Without it the texture covers the canvas. */
	transform?: QuadTransformDescriptor;
};

export type TextureCanvasDrawFn = (
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
) => void;

/**
 * A layer texture whose pixels come from somewhere outside the renderer —
 * typically a decoded video/image frame or a sticker. Cached by reference
 * identity of the source object and the version of what it shows.
 */
export type ExternalTextureDescriptor = {
	kind: "external";
	id: string;
	source: CanvasImageSource;
	width: number;
	height: number;
};

/**
 * A layer texture that the renderer rasterizes from scene state (color fill,
 * text layout, mask shape, blur backdrop). Cached by `contentHash`: when it
 * matches the previous frame's hash for this id, the upload is skipped
 * entirely and the persistent canvas is not even cleared.
 */
export type RenderedTextureDescriptor = {
	kind: "rendered";
	id: string;
	contentHash: string;
	width: number;
	height: number;
	draw: TextureCanvasDrawFn;
};

export type TextureUploadDescriptor =
	| ExternalTextureDescriptor
	| RenderedTextureDescriptor;
