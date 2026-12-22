import {
	getElementLocalTime,
	resolveAnimationPathValueAtTime,
} from "@/animation";
import type { ElementAnimations } from "@/animation/types";
import { CAMERA_GRAPHIC_ID, resolveGraphicElementParamsAtTime } from "@/graphics";
import type { ElementIndex } from "@/linking/links";
import { indexElements, worldTransformAt } from "@/linking/resolve";
import type { ParamValues } from "@/params";
import type { Transform } from "@/rendering";
import type {
	GraphicElement,
	SceneTracks,
	TimelineElement,
} from "@/timeline/types";
import {
	FLAT_DEPTH,
	placeInDepth,
	STANDARD_VIEW,
	type CameraView,
	type LayerDepth,
	type PlacedTransform,
} from "./projection";

export const DEPTH_PARAM_KEYS = [
	"transform.positionZ",
	"transform.rotateX",
	"transform.rotateY",
] as const;

export const FIXED_TO_SCREEN_KEY = "fixedToScreen";

export interface CameraState extends CameraView {
	focus: { blur: number; depth: number; range: number };
	fog: { amount: number; color: string; start: number; end: number };
}

/** The camera on screen at a moment, as it is at any time near that moment. */
export type CameraLookup = (time: number) => ((time: number) => CameraState) | null;

export function isCamera(
	element: Pick<TimelineElement, "type"> & { definitionId?: string },
): boolean {
	return element.type === "graphic" && element.definitionId === CAMERA_GRAPHIC_ID;
}

function numberAt({
	params,
	animations,
	propertyPath,
	localTime,
}: {
	params: ParamValues;
	animations: ElementAnimations | undefined;
	propertyPath: (typeof DEPTH_PARAM_KEYS)[number];
	localTime: number;
}): number {
	const value = params[propertyPath];
	return resolveAnimationPathValueAtTime({
		animations,
		propertyPath,
		localTime: Math.max(0, localTime),
		fallbackValue: typeof value === "number" ? value : 0,
	});
}

export function depthAt({
	params,
	animations,
	localTime,
}: {
	params: ParamValues;
	animations: ElementAnimations | undefined;
	localTime: number;
}): LayerDepth {
	const read = (propertyPath: (typeof DEPTH_PARAM_KEYS)[number]) =>
		numberAt({ params, animations, propertyPath, localTime });
	return {
		z: read("transform.positionZ"),
		rotateX: read("transform.rotateX"),
		rotateY: read("transform.rotateY"),
	};
}

function cameraStateAt({
	element,
	time,
	index,
}: {
	element: GraphicElement;
	time: number;
	index: ElementIndex<TimelineElement>;
}): CameraState {
	const { startTime, duration, params, animations } = element;
	const during = Math.max(startTime, Math.min(startTime + duration - 1, time));
	const localTime = getElementLocalTime({
		timelineTime: during,
		elementStartTime: startTime,
		elementDuration: duration,
	});
	const settings = resolveGraphicElementParamsAtTime({ element, localTime });
	const place = worldTransformAt({ element, time: during, index });
	const depth = depthAt({ params, animations, localTime });
	return {
		position: { ...place.position, z: depth.z },
		rotate: { x: depth.rotateX, y: depth.rotateY, z: place.rotate },
		zoom: Math.max(0.01, Number(settings.zoom) / 100),
		isOrbiting: settings.orbit === "scene",
		focus: {
			blur: Number(settings.focusBlur) / 100,
			depth: Number(settings.focusDepth),
			range: Number(settings.focusRange),
		},
		fog: {
			amount: Number(settings.fog) / 100,
			color: String(settings.fogColor),
			start: Number(settings.fogStart),
			end: Number(settings.fogEnd),
		},
	};
}

export function createCameraLookup({
	tracks,
	index,
}: {
	tracks: SceneTracks;
	index: ElementIndex<TimelineElement>;
}): CameraLookup {
	// The first track is the top one, and the top camera wins.
	const cameras = tracks.overlay.flatMap((track) =>
		track.hidden
			? []
			: (track.elements as TimelineElement[]).filter(
					(element): element is GraphicElement =>
						isCamera(element) && !(element as GraphicElement).hidden,
				),
	);
	return (time) => {
		const element = cameras.find(
			({ startTime, duration }) =>
				time >= startTime && time < startTime + duration,
		);
		return element
			? (at) => cameraStateAt({ element, time: at, index })
			: null;
	};
}

/** Puts a flat placement in depth. Without a camera or any depth it stays flat. */
export function placeLayer({
	pose,
	depth,
	camera,
	isFixed,
	canvas,
}: {
	pose: Transform;
	depth: LayerDepth;
	camera: CameraView | null;
	isFixed: boolean;
	canvas: { width: number; height: number };
}): PlacedTransform {
	const isFlat =
		depth.z === 0 && depth.rotateX === 0 && depth.rotateY === 0;
	if (isFixed) return pose;
	if (isFlat && !camera) return pose;
	return placeInDepth({ pose, depth, view: camera ?? STANDARD_VIEW, canvas });
}

export function layerDepthAt({
	element,
	time,
}: {
	element: TimelineElement;
	time: number;
}): LayerDepth {
	if (element.type === "audio" || element.type === "effect") return FLAT_DEPTH;
	return depthAt({
		params: element.params,
		animations: element.animations,
		localTime: getElementLocalTime({
			timelineTime: time,
			elementStartTime: element.startTime,
			elementDuration: element.duration,
		}),
	});
}

/** Everything needed to say where layers of one timeline appear at a moment. */
export function createStage({
	tracks,
	time,
	canvas,
}: {
	tracks: SceneTracks;
	time: number;
	canvas: { width: number; height: number };
}) {
	const index = indexElements({ tracks });
	const camera = createCameraLookup({ tracks, index })(time)?.(time) ?? null;
	return {
		index,
		camera,
		place: (element: TimelineElement, pose: Transform): PlacedTransform =>
			placeLayer({
				pose,
				depth: layerDepthAt({ element, time }),
				camera,
				isFixed: element.params[FIXED_TO_SCREEN_KEY] === true,
				canvas,
			}),
	};
}
