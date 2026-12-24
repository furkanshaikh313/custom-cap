import { mediaTimeToSeconds, roundMediaTime, TICKS_PER_SECOND } from "@/wasm";
import { getElementLocalTime } from "@/animation";
import {
	buildGaussianBlurPasses,
	intensityToSigma,
} from "@/effects/definitions/blur";
import { effectsRegistry, resolveEffectPasses } from "@/effects";
import { readEffectAt } from "@/effects/clock";
import { applyEffectMotion, canvasSpace, layerSpace } from "@/effects/scene";
import type { Effect, EffectPass, EffectSpace } from "@/effects/types";
import { getSourceTimeAtClipTime } from "@/retime";
import {
	getGraphicSize,
	getGraphicUnitScale,
	resolveGraphicElementParamsAtTime,
} from "@/graphics";
import {
	buildTextBackgroundFromElement,
	getTextMeasurementContext,
	measureTextElement,
} from "@/text/measure-element";
import { resolveColorAtTime, resolveOpacityAtTime } from "@/animation/values";
import { resolveTransformAtTime } from "@/rendering/animation-values";
import type { Transform } from "@/rendering";
import { placeLayer, type CameraLookup } from "@/scene3d/camera";
import { lensPasses } from "@/scene3d/lens";
import type { PlacedTransform } from "@/scene3d/projection";
import { sampleMotion } from "@/motion-blur/sample";
import { videoCache } from "@/services/video-cache/service";
import { getRenderRange, resolveTransitionModulation } from "@/transitions/resolve";
import type { CanvasRenderer } from "./canvas-renderer";
import type { AnyBaseNode } from "./nodes/base-node";
import {
	BlurBackgroundNode,
	type BackdropSource,
	type ResolvedBlurBackgroundNodeState,
} from "./nodes/blur-background-node";
import {
	EffectLayerNode,
	type ResolvedEffectLayerNodeState,
} from "./nodes/effect-layer-node";
import {
	GraphicNode,
	type ResolvedGraphicNodeState,
} from "./nodes/graphic-node";
import { GroupNode } from "./nodes/group-node";
import { RootNode } from "./nodes/root-node";
import { ImageNode, loadImageSource } from "./nodes/image-node";
import { StickerNode, loadStickerSource } from "./nodes/sticker-node";
import { TextNode, type ResolvedTextNodeState } from "./nodes/text-node";
import { VideoNode } from "./nodes/video-node";
import type {
	ResolvedVisualNodeState,
	ResolvedVisualSourceNodeState,
	VisualNodeParams,
} from "./nodes/visual-node";

type ResolveContext = {
	renderer: CanvasRenderer;
	time: number;
	/** The camera of the timeline the layers are on, if one is on screen. */
	cameraAt: ReturnType<CameraLookup>;
	/** Stands for this render, also inside groups. */
	pass: object;
	/** Rather a small frame that is close than waiting for the exact one. */
	isScrubbing: boolean;
};

export async function resolveRenderTree({
	node,
	renderer,
	time,
	isScrubbing = false,
}: {
	node: AnyBaseNode;
	renderer: CanvasRenderer;
	time: number;
	isScrubbing?: boolean;
}): Promise<void> {
	await resolveNode({
		node,
		context: {
			renderer,
			time,
			cameraAt:
				node instanceof RootNode
					? (node.params.cameraLookup?.(time) ?? null)
					: null,
			pass: {},
			isScrubbing,
		},
	});
}

async function resolveNode({
	node,
	context,
}: {
	node: AnyBaseNode;
	context: ResolveContext;
}): Promise<void> {
	if (node instanceof VideoNode) {
		node.resolved = await resolveVideoNode({ node, context });
	} else if (node instanceof ImageNode) {
		node.resolved = await resolveImageNode({ node, context });
	} else if (node instanceof StickerNode) {
		node.resolved = await resolveStickerNode({ node, context });
	} else if (node instanceof GraphicNode) {
		node.resolved = resolveGraphicNode({ node, context });
	} else if (node instanceof GroupNode) {
		node.resolved = await resolveGroupNode({ node, context });
	} else if (node instanceof TextNode) {
		node.resolved = resolveTextNode({ node, context });
	} else if (node instanceof BlurBackgroundNode) {
		node.resolved = await resolveBlurBackgroundNode({ node, context });
	} else if (node instanceof EffectLayerNode) {
		node.resolved = resolveEffectLayerNode({ node, context });
	}

	await Promise.all(
		node.children.map((child) => resolveNode({ node: child, context })),
	);
}

function resolveEffectPassGroups({
	effects,
	animations,
	localTime,
	width,
	height,
	space,
}: {
	effects: Effect[] | undefined;
	animations: VisualNodeParams["animations"];
	localTime: number;
	width: number;
	height: number;
	space: EffectSpace;
}): EffectPass[][] {
	return (effects ?? [])
		.filter((effect) => effect.enabled)
		.map((effect) => {
			const definition = effectsRegistry.get(effect.type);
			// Already part of the layer's placement.
			if (definition.motion) return [];
			const { params, time, phase } = readEffectAt({
				effect,
				animations,
				localTime,
			});
			return resolveEffectPasses({
				definition,
				effectParams: params,
				width,
				height,
				scene: { space, time, phase },
			});
		})
		// The GPU rejects a group without passes, such as a blur of 0.
		.filter((passes) => passes.length > 0);
}

/** Adds Shake, Spin and the other effects that move a layer to its placement. */
function applyMoveEffects({
	transform,
	effects,
	animations,
	localTime,
	canvas,
	size,
}: {
	transform: Transform;
	effects: Effect[] | undefined;
	animations: VisualNodeParams["animations"];
	localTime: number;
	canvas: { width: number; height: number };
	/** Layer size before its own scale. */
	size: { width: number; height: number };
}): Transform {
	let moved = transform;
	for (const effect of effects ?? []) {
		if (!effect.enabled) continue;
		const { motion } = effectsRegistry.get(effect.type);
		if (!motion) continue;
		const { params, time, phase } = readEffectAt({
			effect,
			animations,
			localTime,
		});
		moved = applyEffectMotion({
			transform: moved,
			motion: motion({
				effectParams: params,
				scene: {
					space: layerSpace({ canvas, transform: moved, size }),
					time,
					phase,
				},
			}),
			height: size.height,
		});
	}
	return moved;
}

function resolveVisualState({
	params,
	context,
	sourceWidth,
	sourceHeight,
	sourceScale,
	offset,
}: {
	params: VisualNodeParams;
	context: ResolveContext;
	sourceWidth: number;
	sourceHeight: number;
	/** Canvas pixels per source pixel. Fits the source to the canvas by default. */
	sourceScale?: number;
	/** Middle of the picture from the layer's position, before its scale. */
	offset?: { x: number; y: number };
}): ResolvedVisualNodeState | null {
	const clipTime = getActiveClipTime({ params, time: context.time });
	if (clipTime === null) {
		return null;
	}

	const localTime = getElementLocalTime({
		timelineTime: params.timeOffset + clipTime,
		elementStartTime: params.timeOffset,
		elementDuration: params.duration,
	});
	const baseOpacity = resolveOpacityAtTime({
		baseOpacity: params.opacity,
		animations: params.animations,
		localTime,
	});
	const modulation = resolveTransitionModulation({
		windows: params.transitions,
		time: context.time,
		width: context.renderer.width,
		height: context.renderer.height,
	});
	const range = getRenderRange({
		start: params.timeOffset,
		duration: params.duration,
		windows: params.transitions,
	});
	const { width: canvasWidth, height: canvasHeight } = context.renderer;
	const canvas = { width: canvasWidth, height: canvasHeight };
	const containScale =
		sourceScale ??
		Math.min(canvasWidth / sourceWidth, canvasHeight / sourceHeight);
	const size = {
		width: sourceWidth * containScale,
		height: sourceHeight * containScale,
	};
	const transformAt = (requestedTime: number) => {
		// Outside the clip there is nothing to blur into.
		const time = Math.max(range.start, Math.min(range.end - 1, requestedTime));
		const timeInClip = getElementLocalTime({
			timelineTime: time,
			elementStartTime: params.timeOffset,
			elementDuration: params.duration,
		});
		return placeLayer({
			pose: applyMoveEffects({
				transform: resolveVisualTransform({ params, time, context }),
				effects: params.effects,
				animations: params.animations,
				localTime: timeInClip,
				canvas,
				size,
			}),
			depth: params.depthAt(timeInClip),
			camera: context.cameraAt?.(time) ?? null,
			isFixed: params.isFixedToScreen,
			canvas,
		});
	};
	const transform = transformAt(context.time);
	const opacity = baseOpacity * (modulation?.opacity ?? 1);
	if (opacity <= 0) {
		return null;
	}
	const effectWidth = Math.round(Math.abs(size.width * transform.scaleX));
	const effectHeight = Math.round(Math.abs(size.height * transform.scaleY));

	const space = layerSpace({ canvas, transform, size, offset });
	const isAfterMask = (effect: Effect) =>
		effectsRegistry.get(effect.type).afterMask === true;
	const passesFor = (effects: Effect[] | undefined) =>
		resolveEffectPassGroups({
			effects,
			animations: params.animations,
			localTime,
			width: effectWidth,
			height: effectHeight,
			space,
		});
	// Without a mask every effect keeps its place in the list.
	const isMasked = (params.masks?.length ?? 0) > 0;
	const effectPasses = passesFor(
		isMasked
			? params.effects?.filter((effect) => !isAfterMask(effect))
			: params.effects,
	);
	const afterMaskPasses = isMasked
		? passesFor(params.effects?.filter(isAfterMask))
		: [];
	if (modulation && modulation.effectPasses.length > 0) {
		// Last, so a wipe hides the border too.
		(afterMaskPasses.length > 0 ? afterMaskPasses : effectPasses).push(
			modulation.effectPasses,
		);
	}
	const lens = resolveLensPasses({ transform, space, context });
	(isMasked ? afterMaskPasses : effectPasses).push(...lens);

	return {
		localTime,
		transform,
		size,
		opacity,
		effectPasses,
		afterMaskPasses,
		lensPasses: lens,
		motion: sampleMotion({
			poseAt: (offset) => transformAt(context.time + offset),
			shutter: getShutterTicks({ motionBlur: params.motionBlur, context }),
			size,
		}),
	};
}

function resolveLensPasses({
	transform,
	space,
	context,
}: {
	transform: PlacedTransform;
	space: EffectSpace;
	context: ResolveContext;
}): EffectPass[][] {
	const camera = context.cameraAt?.(context.time);
	return camera && transform.plane
		? lensPasses({
				camera,
				plane: transform.plane,
				canvas: { width: space.canvas.width, height: space.canvas.height },
				space,
			})
		: [];
}

function getShutterTicks({
	motionBlur = 0,
	context,
}: {
	motionBlur?: number;
	context: ResolveContext;
}): number {
	const { numerator, denominator } = context.renderer.fps;
	return ((TICKS_PER_SECOND * denominator) / numerator) * (motionBlur / 100);
}

/** Where a layer is drawn at a time: its own place, what it follows, and any transition. */
function resolveVisualTransform({
	params,
	time,
	context,
}: {
	params: VisualNodeParams;
	time: number;
	context: ResolveContext;
}): Transform {
	const base =
		params.worldTransformAt?.(time) ??
		resolveTransformAtTime({
			baseTransform: params.transform,
			animations: params.animations,
			localTime: getElementLocalTime({
				timelineTime: time,
				elementStartTime: params.timeOffset,
				elementDuration: params.duration,
			}),
		});
	const modulation = resolveTransitionModulation({
		windows: params.transitions,
		time,
		width: context.renderer.width,
		height: context.renderer.height,
	});
	if (!modulation) return base;
	return {
		scaleX: base.scaleX * modulation.scale,
		scaleY: base.scaleY * modulation.scale,
		position: {
			x: base.position.x + modulation.translateX,
			y: base.position.y + modulation.translateY,
		},
		rotate: base.rotate + modulation.rotate,
	};
}

/**
 * Clip-relative time to sample, or null when the clip is not on screen.
 * Inside a transition overhang (before the clip starts or after it ends) the
 * nearest edge frame is held.
 */
function getActiveClipTime({
	params,
	time,
}: {
	params: VisualNodeParams;
	time: number;
}): number | null {
	const range = getRenderRange({
		start: params.timeOffset,
		duration: params.duration,
		windows: params.transitions,
	});
	if (time < range.start || time >= range.end) {
		return null;
	}
	const clipTime = time - params.timeOffset;
	return Math.max(0, Math.min(params.duration - 1, clipTime));
}

function getVideoFrame({
	node,
	sourceTimeTicks,
	context,
}: {
	node: VideoNode | BlurBackgroundNode;
	sourceTimeTicks: number;
	context: ResolveContext;
}) {
	const { mediaId, file } = node.params;
	const time = mediaTimeToSeconds({
		time: roundMediaTime({ time: sourceTimeTicks }),
	});
	return context.isScrubbing
		? videoCache.getScrubFrameAt({ mediaId, file, time })
		: videoCache.getFrameAt({ mediaId, file, time, pass: context.pass });
}

async function resolveVideoNode({
	node,
	context,
}: {
	node: VideoNode;
	context: ResolveContext;
}): Promise<ResolvedVisualSourceNodeState | null> {
	const clipTime = getActiveClipTime({ params: node.params, time: context.time });
	if (clipTime === null) {
		return null;
	}

	const sourceTimeTicks =
		node.params.trimStart +
		getSourceTimeAtClipTime({
			clipTime,
			retime: node.params.retime,
		});
	const frame = await getVideoFrame({ node, sourceTimeTicks, context });
	if (!frame) {
		return null;
	}

	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: frame.canvas.width,
		sourceHeight: frame.canvas.height,
	});
	if (!visualState) {
		return null;
	}

	return {
		...visualState,
		source: frame.canvas,
		sourceWidth: frame.canvas.width,
		sourceHeight: frame.canvas.height,
	};
}

async function resolveImageNode({
	node,
	context,
}: {
	node: ImageNode;
	context: ResolveContext;
}): Promise<ResolvedVisualSourceNodeState | null> {
	const source = await loadImageSource({
		url: node.params.url,
		maxSourceSize: node.params.maxSourceSize,
	});
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: source.width,
		sourceHeight: source.height,
	});
	if (!visualState) {
		return null;
	}

	return {
		...visualState,
		source: source.source,
		sourceWidth: source.width,
		sourceHeight: source.height,
	};
}

async function resolveStickerNode({
	node,
	context,
}: {
	node: StickerNode;
	context: ResolveContext;
}): Promise<ResolvedVisualSourceNodeState | null> {
	const source = await loadStickerSource({ stickerId: node.params.stickerId });
	const sourceWidth = node.params.intrinsicWidth ?? source.width;
	const sourceHeight = node.params.intrinsicHeight ?? source.height;
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth,
		sourceHeight,
	});
	if (!visualState) {
		return null;
	}

	return {
		...visualState,
		source: source.source,
		sourceWidth,
		sourceHeight,
	};
}

function resolveGraphicNode({
	node,
	context,
}: {
	node: GraphicNode;
	context: ResolveContext;
}): ResolvedGraphicNodeState | null {
	const clipTime = getActiveClipTime({ params: node.params, time: context.time });
	if (clipTime === null) {
		return null;
	}
	const resolvedParams = resolveGraphicElementParamsAtTime({
		element: node.params,
		localTime: clipTime,
	});
	const size = getGraphicSize({
		definitionId: node.params.definitionId,
		params: resolvedParams,
	});
	const visualState = resolveVisualState({
		params: node.params,
		context,
		sourceWidth: size.width,
		sourceHeight: size.height,
		sourceScale: getGraphicUnitScale(context.renderer),
	});
	if (!visualState) {
		return null;
	}

	return { ...visualState, resolvedParams };
}

async function resolveGroupNode({
	node,
	context,
}: {
	node: GroupNode;
	context: ResolveContext;
}): Promise<ResolvedVisualNodeState | null> {
	const { params } = node;
	const clipTime = getActiveClipTime({ params, time: context.time });
	if (clipTime === null) return null;
	const visualState = resolveVisualState({
		params,
		context,
		sourceWidth: params.box.width,
		sourceHeight: params.box.height,
		sourceScale: 1,
		offset: params.box,
	});
	if (!visualState) return null;

	// The layers inside run on the group's own time, with their own camera.
	const time = params.trimStart + clipTime;
	const inside = {
		renderer: context.renderer,
		time,
		cameraAt: params.cameraLookup(time),
		pass: context.pass,
		isScrubbing: context.isScrubbing,
	};
	await Promise.all(
		[...params.content, ...(params.matte?.nodes ?? [])].map((child) =>
			resolveNode({ node: child, context: inside }),
		),
	);
	return visualState;
}

function resolveTextNode({
	node,
	context,
}: {
	node: TextNode;
	context: ResolveContext;
}): ResolvedTextNodeState | null {
	if (
		context.time < node.params.startTime ||
		context.time >= node.params.startTime + node.params.duration
	) {
		return null;
	}

	const localTime = getElementLocalTime({
		timelineTime: context.time,
		elementStartTime: node.params.startTime,
		elementDuration: node.params.duration,
	});
	const background = buildTextBackgroundFromElement({ element: node.params });
	const { startTime, duration } = node.params;
	const measuredText = measureTextElement({
		element: node.params,
		canvasHeight: node.params.canvasHeight,
		localTime,
		ctx: getTextMeasurementContext(),
	});
	const { width: canvasWidth, height: canvasHeight } = context.renderer;
	const canvas = { width: canvasWidth, height: canvasHeight };
	const { visualRect } = measuredText;
	const transformAt = (time: number) => {
		const clamped = Math.max(startTime, Math.min(startTime + duration - 1, time));
		return placeLayer({
			pose: applyMoveEffects({
				transform:
					node.params.worldTransformAt?.(clamped) ??
					resolveTransformAtTime({
						baseTransform: node.params.transform,
						animations: node.params.animations,
						localTime: clamped - startTime,
					}),
				effects: node.params.effects,
				animations: node.params.animations,
				localTime: clamped - startTime,
				canvas,
				size: visualRect,
			}),
			depth: node.params.depthAt(clamped - startTime),
			camera: context.cameraAt?.(clamped) ?? null,
			isFixed: node.params.isFixedToScreen,
			canvas,
		});
	};
	const transform = transformAt(context.time);
	const space = layerSpace({
		canvas,
		transform,
		size: visualRect,
		offset: {
			x: visualRect.left + visualRect.width / 2,
			y: visualRect.top + visualRect.height / 2,
		},
	});

	return {
		transform,
		motion: sampleMotion({
			poseAt: (offset) => transformAt(context.time + offset),
			shutter: getShutterTicks({
				motionBlur: node.params.motionBlur,
				context,
			}),
			size: visualRect,
		}),
		opacity: resolveOpacityAtTime({
			baseOpacity: node.params.opacity,
			animations: node.params.animations,
			localTime,
		}),
		textColor: resolveColorAtTime({
			baseColor:
				typeof node.params.params.color === "string"
					? node.params.params.color
					: "#ffffff",
			animations: node.params.animations,
			propertyPath: "color",
			localTime,
		}),
		backgroundColor: resolveColorAtTime({
			baseColor: background.color,
			animations: node.params.animations,
			propertyPath: "background.color",
			localTime,
		}),
		effectPasses: [
			...resolveEffectPassGroups({
				effects: node.params.effects,
				animations: node.params.animations,
				localTime,
				width: context.renderer.width,
				height: context.renderer.height,
				space,
			}),
			...resolveLensPasses({ transform, space, context }),
		],
		measuredText,
	};
}

async function resolveBlurBackgroundNode({
	node,
	context,
}: {
	node: BlurBackgroundNode;
	context: ResolveContext;
}): Promise<ResolvedBlurBackgroundNodeState | null> {
	const clipTime = context.time - node.params.timeOffset;
	if (clipTime < 0 || clipTime >= node.params.duration) {
		return null;
	}

	const backdropSource = await resolveBackdropSource({ node, clipTime, context });
	if (!backdropSource) {
		return null;
	}

	return {
		backdropSource,
		passes: buildGaussianBlurPasses({
			sigmaX: intensityToSigma({
				intensity: node.params.blurIntensity,
				resolution: context.renderer.width,
				reference: 1920,
			}),
			sigmaY: intensityToSigma({
				intensity: node.params.blurIntensity,
				resolution: context.renderer.height,
				reference: 1080,
			}),
		}),
	};
}

async function resolveBackdropSource({
	node,
	clipTime,
	context,
}: {
	node: BlurBackgroundNode;
	clipTime: number;
	context: ResolveContext;
}): Promise<BackdropSource | null> {
	if (node.params.mediaType === "video") {
		const sourceTimeTicks =
			node.params.trimStart +
			getSourceTimeAtClipTime({
				clipTime,
				retime: node.params.retime,
			});
		const frame = await getVideoFrame({ node, sourceTimeTicks, context });
		if (!frame) {
			return null;
		}

		return {
			source: frame.canvas,
			width: frame.canvas.width,
			height: frame.canvas.height,
		};
	}

	const source = await loadImageSource({ url: node.params.url });
	return {
		source: source.source,
		width: source.width,
		height: source.height,
	};
}

function resolveEffectLayerNode({
	node,
	context,
}: {
	node: EffectLayerNode;
	context: ResolveContext;
}): ResolvedEffectLayerNodeState | null {
	const time = context.time;
	if (
		time < node.params.timeOffset - 1e-6 ||
		time >= node.params.timeOffset + node.params.duration + 1e-6
	) {
		return null;
	}

	const definition = effectsRegistry.get(node.params.effectType);
	const { width, height } = context.renderer;
	const {
		params: effectParams,
		time: effectTime,
		phase,
	} = readEffectAt({
		effect: {
			id: "",
			params: node.params.effectParams,
			carry: node.params.effectCarry,
		},
		animations: undefined,
		localTime: Math.max(0, time - node.params.timeOffset),
	});
	const passes = resolveEffectPasses({
		definition,
		effectParams,
		width,
		height,
		scene: { space: canvasSpace({ width, height }), time: effectTime, phase },
	});
	if (passes.length === 0) {
		return null;
	}

	return {
		passes,
	};
}
