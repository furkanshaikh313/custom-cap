import type { SceneTracks, TimelineElement, TimelineTrack } from "@/timeline";
import type { MediaAsset } from "@/media/types";
import { RootNode } from "./nodes/root-node";
import { VideoNode } from "./nodes/video-node";
import { ImageNode } from "./nodes/image-node";
import { TextNode } from "./nodes/text-node";
import { StickerNode } from "./nodes/sticker-node";
import { GraphicNode } from "./nodes/graphic-node";
import { ColorNode } from "./nodes/color-node";
import { BlurBackgroundNode } from "./nodes/blur-background-node";
import { EffectLayerNode } from "./nodes/effect-layer-node";
import type { AnyBaseNode } from "./nodes/base-node";
import type { TBackground, TCanvasSize } from "@/project/types";
import { DEFAULT_BACKGROUND_BLUR_INTENSITY } from "@/background/blur";
import {
	buildTransformFromParams,
	readBlendModeFromParams,
	readMotionBlurFromParams,
	readOpacityFromParams,
} from "@/rendering";

import { CAMERA_GRAPHIC_ID, NULL_GRAPHIC_ID } from "@/graphics";
import { readGroupMatte } from "@/graphics/definitions/group";
import { isGroup, type GroupElement } from "@/groups/tree";
import {
	createCameraLookup,
	depthAt,
	FIXED_TO_SCREEN_KEY,
} from "@/scene3d/camera";
import { GroupNode } from "./nodes/group-node";
import type { ElementIndex } from "@/linking/links";
import { indexElements, worldTransformAt } from "@/linking/resolve";
import { computeTrackTransitionWindows } from "@/transitions/resolve";

const PREVIEW_MAX_IMAGE_SIZE = 2048;

function getVisibleSortedElements({ track }: { track: TimelineTrack }) {
	return track.elements
		.filter((element) => !("hidden" in element && element.hidden))
		.slice()
		.sort((a, b) => {
			if (a.startTime !== b.startTime) return a.startTime - b.startTime;
			return a.id.localeCompare(b.id);
		});
}

function buildMotionParams({
	element,
	index,
}: {
	element: TimelineElement;
	index: ElementIndex<TimelineElement>;
}) {
	return {
		motionBlur: readMotionBlurFromParams({ params: element.params }),
		depthAt: (localTime: number) =>
			depthAt({
				params: element.params,
				animations: element.animations,
				localTime,
			}),
		isFixedToScreen: element.params[FIXED_TO_SCREEN_KEY] === true,
		...(element.link && {
			worldTransformAt: (time: number) =>
				worldTransformAt({ element, time, index }),
		}),
	};
}

function buildTrackNodes({
	tracks,
	index,
	mediaMap,
	canvasSize,
	isPreview,
	showControllers,
}: {
	tracks: TimelineTrack[];
	index: ElementIndex<TimelineElement>;
	mediaMap: Map<string, MediaAsset>;
	canvasSize: TCanvasSize;
	isPreview?: boolean;
	/** Draws nulls, for the timeline that is being edited. */
	showControllers?: boolean;
}): AnyBaseNode[] {
	const nodes: AnyBaseNode[] = [];

	for (const track of tracks) {
		const elements = getVisibleSortedElements({ track });
		const transitionWindows =
			track.type === "video"
				? computeTrackTransitionWindows(track.elements.filter((element) => !element.hidden))
				: new Map();

		for (const element of elements) {
			if (element.type === "effect") {
				nodes.push(
					new EffectLayerNode({
						effectType: element.effectType,
						effectParams: element.params,
						effectCarry: element.carry,
						timeOffset: element.startTime,
						duration: element.duration,
					}),
				);
				continue;
			}

			if (element.type === "video" || element.type === "image") {
				const mediaAsset = mediaMap.get(element.mediaId);
				if (!mediaAsset?.file || !mediaAsset?.url) {
					continue;
				}

				if (element.type === "video" && mediaAsset.type === "video") {
					nodes.push(
						new VideoNode({
							mediaId: mediaAsset.id,
							url: mediaAsset.url,
							file: mediaAsset.file,
							duration: element.duration,
							timeOffset: element.startTime,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							retime: element.retime,
							transform: buildTransformFromParams({ params: element.params }),
						...buildMotionParams({ element, index }),
							animations: element.animations,
							opacity: readOpacityFromParams({ params: element.params }),
							blendMode: readBlendModeFromParams({ params: element.params }),
							effects: element.effects ?? [],
							masks: element.masks ?? [],
							transitions: transitionWindows.get(element.id),
						}),
					);
				}
				if (element.type === "image" && mediaAsset.type === "image") {
					nodes.push(
						new ImageNode({
							url: mediaAsset.url,
							duration: element.duration,
							timeOffset: element.startTime,
							trimStart: element.trimStart,
							trimEnd: element.trimEnd,
							transform: buildTransformFromParams({ params: element.params }),
						...buildMotionParams({ element, index }),
							animations: element.animations,
							opacity: readOpacityFromParams({ params: element.params }),
							blendMode: readBlendModeFromParams({ params: element.params }),
							effects: element.effects ?? [],
							masks: element.masks ?? [],
							transitions: transitionWindows.get(element.id),
							...(isPreview && {
								maxSourceSize: PREVIEW_MAX_IMAGE_SIZE,
							}),
						}),
					);
				}
			}

			if (element.type === "text") {
				nodes.push(
					new TextNode({
						...element,
						transform: buildTransformFromParams({ params: element.params }),
						...buildMotionParams({ element, index }),
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						canvasCenter: { x: canvasSize.width / 2, y: canvasSize.height / 2 },
						canvasHeight: canvasSize.height,
						textBaseline: "middle",
						effects: element.effects ?? [],
					}),
				);
			}

			if (element.type === "sticker") {
				nodes.push(
					new StickerNode({
						stickerId: element.stickerId,
						intrinsicWidth: element.intrinsicWidth,
						intrinsicHeight: element.intrinsicHeight,
						duration: element.duration,
						timeOffset: element.startTime,
						trimStart: element.trimStart,
						trimEnd: element.trimEnd,
						transform: buildTransformFromParams({ params: element.params }),
						...buildMotionParams({ element, index }),
						animations: element.animations,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						effects: element.effects ?? [],
					}),
				);
			}

			if (element.type === "graphic") {
				// Nulls are controllers: visible while editing, never in the result.
				if (element.definitionId === NULL_GRAPHIC_ID && !showControllers) {
					continue;
				}
				if (element.definitionId === CAMERA_GRAPHIC_ID) continue;
				if (isGroup(element)) {
					nodes.push(
						buildGroupNode({ element, index, mediaMap, canvasSize, isPreview }),
					);
					continue;
				}
				nodes.push(
					new GraphicNode({
						definitionId: element.definitionId,
						params: element.params,
						duration: element.duration,
						timeOffset: element.startTime,
						trimStart: element.trimStart,
						trimEnd: element.trimEnd,
						transform: buildTransformFromParams({ params: element.params }),
						...buildMotionParams({ element, index }),
						animations: element.animations,
						opacity: readOpacityFromParams({ params: element.params }),
						blendMode: readBlendModeFromParams({ params: element.params }),
						effects: element.effects ?? [],
						masks: element.masks ?? [],
					}),
				);
			}
		}
	}

	return nodes;
}

/** The visible tracks of a timeline, bottom to top. */
function getDrawnTracks({ tracks }: { tracks: SceneTracks }): TimelineTrack[] {
	return [
		...tracks.overlay.filter((track) => !("hidden" in track && track.hidden)),
		...(!tracks.main.hidden ? [tracks.main] : []),
	].reverse();
}

function buildGroupNode({
	element,
	index,
	mediaMap,
	canvasSize,
	isPreview,
}: {
	element: GroupElement;
	index: ElementIndex<TimelineElement>;
	mediaMap: Map<string, MediaAsset>;
	canvasSize: TCanvasSize;
	isPreview?: boolean;
}): GroupNode {
	const { tracks: inside, box, pivot } = element.group;
	const insideIndex = indexElements({ tracks: inside });
	const drawnTracks = getDrawnTracks({ tracks: inside });
	const matte = readGroupMatte(element.params.matte);
	const matteTrack =
		matte === "none"
			? undefined
			: drawnTracks.findLast(
					(track) =>
						track.type !== "effect" &&
						track.elements.some(
							(layer) =>
								layer.type !== "graphic" ||
								(layer.definitionId !== CAMERA_GRAPHIC_ID &&
									layer.definitionId !== NULL_GRAPHIC_ID),
						),
				);
	const build = (tracks: TimelineTrack[]) =>
		buildTrackNodes({
			tracks,
			index: insideIndex,
			mediaMap,
			canvasSize,
			isPreview,
		});
	return new GroupNode({
		content: build(drawnTracks.filter((track) => track !== matteTrack)),
		matte: matteTrack
			? { nodes: build([matteTrack]), isInverted: matte === "outside" }
			: null,
		cameraLookup: createCameraLookup({ tracks: inside, index: insideIndex }),
		box: {
			x: box.x - pivot.x,
			y: box.y - pivot.y,
			width: box.width,
			height: box.height,
		},
		pivot,
		duration: element.duration,
		timeOffset: element.startTime,
		trimStart: element.trimStart,
		trimEnd: element.trimEnd,
		transform: buildTransformFromParams({ params: element.params }),
		...buildMotionParams({ element, index }),
		animations: element.animations,
		opacity: readOpacityFromParams({ params: element.params }),
		blendMode: readBlendModeFromParams({ params: element.params }),
		effects: element.effects ?? [],
		masks: element.masks ?? [],
	});
}

function buildBlurBackgroundNodes({
	track,
	mediaMap,
	blurIntensity,
}: {
	track: TimelineTrack | undefined;
	mediaMap: Map<string, MediaAsset>;
	blurIntensity: number;
}): AnyBaseNode[] {
	if (!track) {
		return [];
	}

	const nodes: AnyBaseNode[] = [];
	const elements = getVisibleSortedElements({ track });

	for (const element of elements) {
		if (element.type !== "video" && element.type !== "image") {
			continue;
		}

		const mediaAsset = mediaMap.get(element.mediaId);
		if (
			!mediaAsset?.file ||
			!mediaAsset?.url ||
			(mediaAsset.type !== "video" && mediaAsset.type !== "image")
		) {
			continue;
		}

		nodes.push(
			new BlurBackgroundNode({
				mediaId: mediaAsset.id,
				url: mediaAsset.url,
				file: mediaAsset.file,
				mediaType: mediaAsset.type,
				duration: element.duration,
				timeOffset: element.startTime,
				trimStart: element.trimStart,
				trimEnd: element.trimEnd,
				retime: element.type === "video" ? element.retime : undefined,
				blurIntensity,
			}),
		);
	}

	return nodes;
}

export type BuildSceneParams = {
	canvasSize: TCanvasSize;
	tracks: SceneTracks;
	mediaAssets: MediaAsset[];
	duration: number;
	background: TBackground;
	isPreview?: boolean;
};

export function buildScene({
	canvasSize,
	tracks,
	mediaAssets,
	duration,
	background,
	isPreview,
}: BuildSceneParams) {
	// Hidden layers still count: other layers may follow them.
	const index = indexElements({ tracks });
	const rootNode = new RootNode({
		duration,
		cameraLookup: createCameraLookup({ tracks, index }),
	});
	const mediaMap = new Map(mediaAssets.map((m) => [m.id, m]));

	const mainTrack = tracks.main.hidden ? undefined : tracks.main;

	const allNodes = buildTrackNodes({
		tracks: getDrawnTracks({ tracks }),
		index,
		mediaMap,
		canvasSize,
		isPreview,
		showControllers: isPreview,
	});

	if (background.type === "blur") {
		const blurNodes = buildBlurBackgroundNodes({
			track: mainTrack,
			mediaMap,
			blurIntensity:
				background.blurIntensity ?? DEFAULT_BACKGROUND_BLUR_INTENSITY,
		});
		for (const node of blurNodes) {
			rootNode.add(node);
		}
	} else if (
		background.type === "color" &&
		background.color !== "transparent"
	) {
		rootNode.add(new ColorNode({ color: background.color }));
	}

	for (const node of allNodes) {
		rootNode.add(node);
	}

	return rootNode;
}
