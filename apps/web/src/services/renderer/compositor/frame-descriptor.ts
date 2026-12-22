import { drawCssBackground } from "@/gradients";
import { getMaskDefinition } from "@/masks";
import { incrementCounter } from "@/diagnostics/render-perf";
import type { AnyBaseNode } from "../nodes/base-node";
import { CHROMA_KEY_SHADER } from "@/effects/definitions/chroma-key";
import type { EffectPass } from "@/effects/types";
import type { CanvasRenderer } from "../canvas-renderer";
import { createCanvasSurface } from "../canvas-utils";
import { BlurBackgroundNode } from "../nodes/blur-background-node";
import { ColorNode } from "../nodes/color-node";
import { EffectLayerNode } from "../nodes/effect-layer-node";
import { GraphicNode } from "../nodes/graphic-node";
import { ImageNode } from "../nodes/image-node";
import { RootNode } from "../nodes/root-node";
import { StickerNode } from "../nodes/sticker-node";
import { renderTextToContext, TextNode } from "../nodes/text-node";
import { VideoNode } from "../nodes/video-node";
import {
	VisualNode,
	type ResolvedVisualSourceNodeState,
} from "../nodes/visual-node";
import type {
	FrameDescriptor,
	FrameItemDescriptor,
	LayerMaskDescriptor,
	MotionBlurDescriptor,
	QuadTransformDescriptor,
	TextureCanvasDrawFn,
	TextureUploadDescriptor,
} from "./types";
import { getGraphicUnitScale } from "@/graphics";
import { canvasQuadForPose } from "@/motion-blur/sample";
import {
	canvasToCanvasTexture,
	canvasToTexture,
	sortByDepth,
	type LayerRect,
	type PlacedTransform,
} from "@/scene3d/projection";
import { resolveTextOutlineShadow } from "@/text/outline-shadow";
import { getCanvasVersion } from "@/services/video-cache/canvas-version";
import { GroupNode } from "../nodes/group-node";

type LayerItemDescriptor = Extract<FrameItemDescriptor, { type: "layer" }>;

export async function buildFrameDescriptor({
	node,
	renderer,
	transparent = false,
}: {
	node: AnyBaseNode;
	renderer: CanvasRenderer;
	transparent?: boolean;
}): Promise<{
	frame: FrameDescriptor;
	textures: TextureUploadDescriptor[];
}> {
	const items: FrameItemDescriptor[] = [];
	const textures = new Map<string, TextureUploadDescriptor>();

	await collectNode({
		node,
		renderer,
		path: "root",
		items,
		textures,
	});

	incrementCounter({ name: "frameItems", by: items.length });
	incrementCounter({ name: "frameTextures", by: textures.size });

	return {
		frame: {
			width: renderer.width,
			height: renderer.height,
			clear: {
				color: [0, 0, 0, transparent ? 0 : 1],
			},
			items,
		},
		textures: [...textures.values()],
	};
}

/** Where a node goes in depth. Null for things that keep their place in the list. */
function depthOrderOf({ node }: { node: AnyBaseNode }): number | null {
	if (node instanceof TextNode || node instanceof VisualNode) {
		if (node.params.isFixedToScreen) return null;
		return node.resolved?.transform.plane?.order ?? 0;
	}
	return null;
}

/** Collects the layers of one timeline, farthest first. */
async function collectNodes({
	nodes,
	renderer,
	path,
	items,
	textures,
}: {
	nodes: readonly AnyBaseNode[];
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}): Promise<void> {
	const sorted = sortByDepth({
		// Paths come from the timeline's order, so textures survive a new depth order.
		items: nodes.map((node, index) => ({ node, path: `${path}:${index}` })),
		orderOf: depthOrderOf,
	});
	for (const entry of sorted) {
		await collectNode({
			node: entry.node,
			renderer,
			path: entry.path,
			items,
			textures,
		});
	}
}

async function collectGroupNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: GroupNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}): Promise<void> {
	const { resolved, params } = node;
	if (!resolved) return;

	const collect = async (nodes: readonly AnyBaseNode[], name: string) => {
		const inside: FrameItemDescriptor[] = [];
		await collectNodes({
			nodes,
			renderer,
			path: `${path}:${name}`,
			items: inside,
			textures,
		});
		return inside;
	};
	const { matte } = params;
	const content = {
		items: await collect(params.content, "content"),
		matte: matte
			? {
					items: await collect(matte.nodes, "matte"),
					inverted: matte.isInverted,
				}
			: null,
	};
	pushVisualLayer({
		node,
		renderer,
		path,
		items,
		textures,
		picture: { textureId: "", content },
		// The picture is the whole canvas, seen from the group's pivot.
		pictureRect: {
			x: -params.pivot.x,
			y: -params.pivot.y,
			width: renderer.width,
			height: renderer.height,
		},
		box: params.box,
	});
}

async function collectNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: AnyBaseNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}): Promise<void> {
	if (node instanceof RootNode) {
		await collectNodes({ nodes: node.children, renderer, path, items, textures });
		return;
	}

	if (node instanceof GroupNode) {
		await collectGroupNode({ node, renderer, path, items, textures });
		return;
	}

	if (node instanceof ColorNode) {
		const textureId = `${path}:color`;
		const { width, height } = renderer;
		textures.set(textureId, {
			kind: "rendered",
			id: textureId,
			contentHash: `color:${node.params.color}:${width}x${height}`,
			width,
			height,
			draw: (ctx) => {
				if (/gradient\(/i.test(node.params.color)) {
					drawCssBackground({ ctx, width, height, css: node.params.color });
				} else {
					ctx.fillStyle = node.params.color;
					ctx.fillRect(0, 0, width, height);
				}
			},
		});
		items.push({
			type: "layer",
			textureId,
			transform: fullCanvasTransform(renderer),
			opacity: 1,
			blendMode: "normal",
			effectPassGroups: [],
			mask: null,
		});
		return;
	}

	if (node instanceof EffectLayerNode) {
		if (!node.resolved || node.resolved.passes.length === 0) {
			return;
		}
		items.push({
			type: "sceneEffect",
			effectPassGroups: [node.resolved.passes],
		});
		return;
	}

	if (node instanceof BlurBackgroundNode) {
		if (!node.resolved) {
			return;
		}
		const textureId = `${path}:blur-background`;
		const { width, height } = renderer;
		const { backdropSource, passes } = node.resolved;
		// Backdrop pixels come from a decoded video/image frame whose identity
		// already changes when it changes. Hashing the source reference is
		// enough to let us skip redraws on frozen frames.
		const contentHash = `blur:${identityKey(backdropSource.source)}:${backdropSource.width}x${backdropSource.height}:${width}x${height}`;
		textures.set(textureId, {
			kind: "rendered",
			id: textureId,
			contentHash,
			width,
			height,
			draw: (ctx) => {
				const coverScale = Math.max(
					width / backdropSource.width,
					height / backdropSource.height,
				);
				const scaledWidth = backdropSource.width * coverScale;
				const scaledHeight = backdropSource.height * coverScale;
				const offsetX = (width - scaledWidth) / 2;
				const offsetY = (height - scaledHeight) / 2;
				ctx.drawImage(
					backdropSource.source,
					offsetX,
					offsetY,
					scaledWidth,
					scaledHeight,
				);
			},
		});
		items.push({
			type: "layer",
			textureId,
			transform: fullCanvasTransform(renderer),
			opacity: 1,
			blendMode: "normal",
			effectPassGroups: [passes],
			mask: null,
		});
		return;
	}

	if (
		node instanceof VideoNode ||
		node instanceof ImageNode ||
		node instanceof StickerNode ||
		node instanceof GraphicNode
	) {
		await collectVisualSourceNode({
			node,
			renderer,
			path,
			items,
			textures,
		});
		return;
	}

	if (node instanceof TextNode) {
		collectTextNode({
			node,
			renderer,
			path,
			items,
			textures,
		});
	}
}

async function collectVisualSourceNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: VideoNode | ImageNode | StickerNode | GraphicNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}) {
	if (!node.resolved) {
		return;
	}

	const source =
		node instanceof GraphicNode
			? node.getSource({
					resolvedParams: node.resolved.resolvedParams,
					pixelsPerUnit:
						getGraphicUnitScale(renderer) *
						Math.max(
							Math.abs(node.resolved.transform.scaleX),
							Math.abs(node.resolved.transform.scaleY),
						),
				})
			: node.resolved.source;
	if (!source) {
		return;
	}

	const { sourceWidth, sourceHeight } =
		node instanceof GraphicNode && source instanceof OffscreenCanvas
			? { sourceWidth: source.width, sourceHeight: source.height }
			: (node.resolved as ResolvedVisualSourceNodeState);
	const { size } = node.resolved;

	const textureId = `${path}:source`;
	textures.set(textureId, {
		kind: "external",
		id: textureId,
		source,
		width: sourceWidth,
		height: sourceHeight,
	});

	const rect = { x: 0, y: 0, ...size };
	pushVisualLayer({
		node,
		renderer,
		path,
		items,
		textures,
		picture: { textureId },
		pictureRect: rect,
		box: rect,
	});
}

/** Adds a layer with its mask, effects and motion blur, wherever its picture comes from. */
function pushVisualLayer({
	node,
	renderer,
	path,
	items,
	textures,
	picture,
	pictureRect,
	box,
}: {
	node: VideoNode | ImageNode | StickerNode | GraphicNode | GroupNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
	picture: Pick<LayerItemDescriptor, "textureId" | "content">;
	/** What the picture covers, before the layer's own scale. */
	pictureRect: LayerRect;
	/** What the layer covers, for its mask. */
	box: LayerRect;
}) {
	const { resolved } = node;
	if (!resolved) return;

	const canvasMotionBlur = buildCanvasMotionBlur({
		renderer,
		resolved,
		stage: "layer",
	});
	const { mask, strokeLayer } = buildMaskArtifacts({
		node,
		renderer,
		path,
		transform: placeRect({ renderer, pose: resolved.transform, rect: box }),
		textures,
	});

	items.push({
		type: "layer",
		...picture,
		transform: placeRect({
			renderer,
			pose: resolved.transform,
			rect: pictureRect,
		}),
		opacity: resolved.opacity,
		blendMode: node.params.blendMode ?? "normal",
		effectPassGroups: resolved.effectPasses,
		mask,
		afterMaskPassGroups: resolved.afterMaskPasses,
		motionBlur:
			mask || usesChromaKey({ passes: resolved.effectPasses })
				? canvasMotionBlur
				: resolved.motion
					? {
							stage: "source",
							samples: resolved.motion.map((pose) =>
								placeRect({ renderer, pose, rect: pictureRect }),
							),
						}
					: undefined,
	});
	if (strokeLayer) {
		items.push({
			...strokeLayer,
			effectPassGroups: resolved.lensPasses,
			motionBlur: canvasMotionBlur,
		});
	}
}

function collectTextNode({
	node,
	renderer,
	path,
	items,
	textures,
}: {
	node: TextNode;
	renderer: CanvasRenderer;
	path: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}) {
	if (!node.resolved) {
		return;
	}

	const textureId = `${path}:text`;
	if (node.resolved.transform.plane) {
		collectTextInDepth({ node, renderer, textureId, items, textures });
		return;
	}
	const { width, height } = renderer;
	// Text output is fully determined by node.params + node.resolved. Both are
	// plain data we can stringify cheaply; the resolved measured layout is the
	// expensive part of text setup, so stringifying it here is orders of
	// magnitude cheaper than re-rasterizing when nothing changed.
	const contentHash = `text:${width}x${height}:${JSON.stringify({
		params: node.params,
		resolved: node.resolved,
	})}`;
	textures.set(textureId, {
		kind: "rendered",
		id: textureId,
		contentHash,
		width,
		height,
		draw: (ctx) => {
			renderTextToContext({ node, ctx });
		},
	});
	items.push({
		type: "layer",
		textureId,
		transform: fullCanvasTransform(renderer),
		opacity: node.resolved.opacity,
		blendMode: node.params.blendMode ?? "normal",
		effectPassGroups: node.resolved.effectPasses,
		mask: null,
		motionBlur: buildCanvasMotionBlur({
			renderer,
			resolved: node.resolved,
			stage: "source",
		}),
	});
}

const MAX_TEXT_TEXTURE_SIZE = 4096;

/** Text seen in depth is drawn upright on its own texture, so nothing is cut off. */
function collectTextInDepth({
	node,
	renderer,
	textureId,
	items,
	textures,
}: {
	node: TextNode;
	renderer: CanvasRenderer;
	textureId: string;
	items: FrameItemDescriptor[];
	textures: Map<string, TextureUploadDescriptor>;
}) {
	const { resolved, params } = node;
	const plane = resolved?.transform.plane;
	if (!resolved || !plane) return;

	const { visualRect, scaledFontSize } = resolved.measuredText;
	const { stroke, shadow } = resolveTextOutlineShadow({
		params: params.params,
		scaledFontSize,
	});
	const margin =
		Math.ceil(
			(stroke ? stroke.width * 2 : 0) +
				(shadow
					? shadow.blur * 2 +
						Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY))
					: 0),
		) + 2;
	const rect = {
		x: visualRect.left + visualRect.width / 2,
		y: visualRect.top + visualRect.height / 2,
		width: visualRect.width + margin * 2,
		height: visualRect.height + margin * 2,
	};
	// Steps of two, so text the camera moves towards isn't redrawn on every frame.
	const closeness = Math.max(
		Math.abs(plane.scale.x),
		Math.abs(plane.scale.y),
		Math.abs(resolved.transform.scaleX),
		Math.abs(resolved.transform.scaleY),
	);
	const scale = Math.min(
		2 ** Math.ceil(Math.log2(Math.max(1, closeness))),
		MAX_TEXT_TEXTURE_SIZE / Math.max(rect.width, rect.height),
	);
	const width = Math.max(1, Math.round(rect.width * scale));
	const height = Math.max(1, Math.round(rect.height * scale));
	const { textColor, backgroundColor, measuredText } = resolved;
	textures.set(textureId, {
		kind: "rendered",
		id: textureId,
		contentHash: `text-in-depth:${width}x${height}:${JSON.stringify({
			params: params.params,
			textColor,
			backgroundColor,
			measuredText,
		})}`,
		width,
		height,
		draw: (ctx) => {
			renderTextToContext({
				node,
				ctx,
				origin: {
					x: (rect.width / 2 - rect.x) * scale,
					y: (rect.height / 2 - rect.y) * scale,
				},
				scale,
			});
		},
	});
	items.push({
		type: "layer",
		textureId,
		transform: placeRect({ renderer, pose: resolved.transform, rect }),
		opacity: resolved.opacity,
		blendMode: params.blendMode ?? "normal",
		effectPassGroups: resolved.effectPasses,
		mask: null,
		motionBlur: resolved.motion
			? {
					stage: "source",
					samples: resolved.motion.map((pose) =>
						placeRect({ renderer, pose, rect }),
					),
				}
			: undefined,
	});
}

/** Motion blur for a layer whose texture already covers the whole canvas. */
function buildCanvasMotionBlur({
	renderer,
	resolved,
	stage,
}: {
	renderer: CanvasRenderer;
	resolved: { transform: PlacedTransform; motion: PlacedTransform[] | null };
	stage: MotionBlurDescriptor["stage"];
}): MotionBlurDescriptor | undefined {
	if (!resolved.motion) return undefined;
	return {
		stage,
		samples: resolved.motion.map((pose) =>
			resolved.transform.plane || pose.plane
				? {
						...fullCanvasTransform(renderer),
						matrix: canvasToCanvasTexture({
							base: resolved.transform,
							pose,
							canvas: renderer,
						}),
					}
				: canvasQuadForPose({
						base: resolved.transform,
						pose,
						canvas: renderer,
					}),
		),
	};
}

/** Keying needs clean colours, so the blur has to come after it. */
function usesChromaKey({ passes }: { passes: EffectPass[][] }): boolean {
	return passes.some((group) =>
		group.some((pass) => pass.shader === CHROMA_KEY_SHADER),
	);
}

/** Puts a part of a layer on the canvas. `rect` is measured before the layer's own scale. */
function placeRect({
	renderer,
	pose,
	rect,
}: {
	renderer: CanvasRenderer;
	pose: PlacedTransform;
	rect: LayerRect;
}): QuadTransformDescriptor {
	const { scale } = pose.plane ?? {
		scale: { x: pose.scaleX, y: pose.scaleY },
	};
	const radians = (pose.rotate * Math.PI) / 180;
	const x = rect.x * scale.x;
	const y = rect.y * scale.y;

	return {
		centerX:
			renderer.width / 2 +
			pose.position.x +
			x * Math.cos(radians) -
			y * Math.sin(radians),
		centerY:
			renderer.height / 2 +
			pose.position.y +
			x * Math.sin(radians) +
			y * Math.cos(radians),
		width: Math.abs(rect.width * scale.x),
		height: Math.abs(rect.height * scale.y),
		rotationDegrees: pose.rotate,
		flipX: scale.x < 0,
		flipY: scale.y < 0,
		...(pose.plane && {
			matrix: canvasToTexture({ pose, rect, canvas: renderer }),
		}),
	};
}

function fullCanvasTransform(
	renderer: CanvasRenderer,
): QuadTransformDescriptor {
	return {
		centerX: renderer.width / 2,
		centerY: renderer.height / 2,
		width: renderer.width,
		height: renderer.height,
		rotationDegrees: 0,
		flipX: false,
		flipY: false,
	};
}

function buildMaskArtifacts({
	node,
	renderer,
	path,
	transform,
	textures,
}: {
	node: VideoNode | ImageNode | StickerNode | GraphicNode | GroupNode;
	renderer: CanvasRenderer;
	path: string;
	transform: QuadTransformDescriptor;
	textures: Map<string, TextureUploadDescriptor>;
}): {
	mask: LayerMaskDescriptor | null;
	strokeLayer: LayerItemDescriptor | null;
} {
	const mask = node.params.masks?.[0];
	if (!mask) {
		return { mask: null, strokeLayer: null };
	}

	const definition = getMaskDefinition(mask.type);

	if (definition.isActive?.(mask.params) === false) {
		return { mask: null, strokeLayer: null };
	}

	const { body } = definition.renderer;
	const usesOpaqueFastPath =
		body.kind === "drawWithFeather" &&
		mask.params.feather === 0 &&
		Boolean(body.opaqueFastPath);
	// drawWithFeather renderers encode feathering analytically in their canvas output
	// (e.g. split mask uses a linear gradient instead of JFA). The descriptor feather is
	// zeroed so the GPU compositor copies the mask texture as-is and does not run a second
	// JFA feather pass on top of an already-soft texture.
	const feather = body.kind === "drawWithFeather" ? 0 : mask.params.feather;

	const maskTextureId = `${path}:mask`;
	// In depth, the engine puts the mask in perspective instead of the canvas.
	const isInDepth = transform.matrix !== undefined;
	const { width: canvasWidth, height: canvasHeight } = isInDepth
		? {
				width: Math.max(1, Math.round(transform.width)),
				height: Math.max(1, Math.round(transform.height)),
			}
		: renderer;
	const placement = isInDepth ? "in-depth" : transformHash(transform);
	const maskContentHash = `mask:${mask.type}:${JSON.stringify(mask.params)}:${placement}:${canvasWidth}x${canvasHeight}:body=${body.kind}:fastPath=${usesOpaqueFastPath}`;
	const drawMask: TextureCanvasDrawFn = (ctx) => {
		const { canvas: elementMaskCanvas, context: elementMaskCtx } =
			createCanvasSurface({
				width: Math.round(transform.width),
				height: Math.round(transform.height),
			});

		switch (body.kind) {
			case "fillPath": {
				const path2d = body.buildPath({
					resolvedParams: mask.params,
					width: transform.width,
					height: transform.height,
				});
				elementMaskCtx.fillStyle = "white";
				elementMaskCtx.fill(path2d);
				break;
			}
			case "drawOpaque":
				body.drawOpaque({
					resolvedParams: mask.params,
					ctx: elementMaskCtx,
					width: Math.round(transform.width),
					height: Math.round(transform.height),
				});
				break;
			case "drawWithFeather":
				if (usesOpaqueFastPath && body.opaqueFastPath) {
					const path2d = body.opaqueFastPath.buildPath({
						resolvedParams: mask.params,
						width: transform.width,
						height: transform.height,
					});
					elementMaskCtx.fillStyle = "white";
					elementMaskCtx.fill(path2d);
				} else {
					body.drawWithFeather({
						resolvedParams: mask.params,
						ctx: elementMaskCtx,
						width: Math.round(transform.width),
						height: Math.round(transform.height),
						feather: mask.params.feather,
					});
				}
				break;
		}

		if (isInDepth) ctx.drawImage(elementMaskCanvas, 0, 0);
		else drawTransformedCanvas({ ctx, source: elementMaskCanvas, transform });
	};
	textures.set(maskTextureId, {
		kind: "rendered",
		id: maskTextureId,
		contentHash: maskContentHash,
		width: canvasWidth,
		height: canvasHeight,
		draw: drawMask,
	});

	const stroke = definition.renderer.stroke;
	const hasStroke = mask.params.strokeWidth > 0 && Boolean(stroke);
	let strokeLayer: LayerItemDescriptor | null = null;
	if (hasStroke && stroke) {
		const strokeTextureId = `${path}:mask-stroke`;
		const strokeContentHash = `stroke:${mask.type}:${JSON.stringify(mask.params)}:${placement}:${canvasWidth}x${canvasHeight}:stroke=${stroke.kind}`;
		const drawStroke: TextureCanvasDrawFn = (ctx) => {
			const { canvas: strokeCanvas, context: strokeCtx } = createCanvasSurface({
				width: Math.round(transform.width),
				height: Math.round(transform.height),
			});

			switch (stroke.kind) {
				case "renderStroke":
					stroke.renderStroke({
						resolvedParams: mask.params,
						ctx: strokeCtx,
						width: transform.width,
						height: transform.height,
					});
					break;
				case "strokeFromPath": {
					const strokePath = stroke.buildStrokePath({
						resolvedParams: mask.params,
						width: transform.width,
						height: transform.height,
					});
					strokeCtx.strokeStyle = mask.params.strokeColor;
					strokeCtx.lineWidth = mask.params.strokeWidth;
					strokeCtx.stroke(strokePath);
					break;
				}
			}

			if (isInDepth) ctx.drawImage(strokeCanvas, 0, 0);
			else drawTransformedCanvas({ ctx, source: strokeCanvas, transform });
		};
		textures.set(strokeTextureId, {
			kind: "rendered",
			id: strokeTextureId,
			contentHash: strokeContentHash,
			width: canvasWidth,
			height: canvasHeight,
			draw: drawStroke,
		});
		strokeLayer = {
			type: "layer",
			textureId: strokeTextureId,
			transform: isInDepth ? transform : fullCanvasTransform(renderer),
			opacity: 1,
			blendMode: "normal",
			effectPassGroups: [],
			mask: null,
		};
	}

	return {
		mask: {
			textureId: maskTextureId,
			feather,
			inverted: mask.params.inverted,
			...(isInDepth && { transform }),
		},
		strokeLayer,
	};
}

function drawTransformedCanvas({
	ctx,
	source,
	transform,
}: {
	ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
	source: CanvasImageSource;
	transform: QuadTransformDescriptor;
}) {
	const x = transform.centerX - transform.width / 2;
	const y = transform.centerY - transform.height / 2;
	const flipX = transform.flipX ? -1 : 1;
	const flipY = transform.flipY ? -1 : 1;
	const requiresTransform =
		transform.rotationDegrees !== 0 || flipX !== 1 || flipY !== 1;

	ctx.save();
	if (requiresTransform) {
		ctx.translate(transform.centerX, transform.centerY);
		ctx.rotate((transform.rotationDegrees * Math.PI) / 180);
		ctx.scale(flipX, flipY);
		ctx.translate(-transform.centerX, -transform.centerY);
	}
	ctx.drawImage(source, x, y, transform.width, transform.height);
	ctx.restore();
}

function transformHash(transform: QuadTransformDescriptor): string {
	return `${transform.centerX}:${transform.centerY}:${transform.width}:${transform.height}:${transform.rotationDegrees}:${transform.flipX ? 1 : 0}:${transform.flipY ? 1 : 0}`;
}

// Identity key for what a CanvasImageSource shows. Using a WeakMap → counter keeps
// hash string length bounded and avoids holding sources alive.
const identityKeys = new WeakMap<object, number>();
let nextIdentity = 1;
function identityKey(source: CanvasImageSource): string {
	if (typeof source === "object" && source !== null) {
		let key = identityKeys.get(source);
		if (key === undefined) {
			key = nextIdentity++;
			identityKeys.set(source, key);
		}
		return `@${key}.${getCanvasVersion(source)}`;
	}
	return "@?";
}
