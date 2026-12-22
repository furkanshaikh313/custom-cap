import type { Transform } from "@/rendering";
import { applyMatrix, invert, multiply, type Matrix3, type Point } from "./matrix";

interface Size {
	width: number;
	height: number;
}

/** How a layer sits in depth, on top of its place on the canvas. Angles in degrees. */
export interface LayerDepth {
	/** Canvas pixels away from the viewer. */
	z: number;
	/** Positive tips the top away. */
	rotateX: number;
	/** Positive turns the right side away. */
	rotateY: number;
}

export const FLAT_DEPTH: LayerDepth = { z: 0, rotateX: 0, rotateY: 0 };

export interface CameraView {
	/** Offset from the standard spot, from which layers without depth look unchanged. */
	position: { x: number; y: number; z: number };
	/** x looks up, y looks right, z rolls clockwise. */
	rotate: { x: number; y: number; z: number };
	/** 1 is the standard lens. */
	zoom: number;
	/** Rotating moves the camera around the middle of the scene instead of turning it. */
	isOrbiting: boolean;
}

export const STANDARD_VIEW: CameraView = {
	position: { x: 0, y: 0, z: 0 },
	rotate: { x: 0, y: 0, z: 0 },
	zoom: 1,
	isOrbiting: false,
};

/** A layer's place on the canvas, with its exact plane when it is seen in depth. */
export interface PlacedTransform extends Transform {
	plane?: Plane;
}

export interface Plane {
	/**
	 * The layer's own pixels (from its position, before its scale) to canvas
	 * pixels. The third row is the distance from the camera, 1 being standard.
	 */
	toCanvas: Matrix3;
	/** The layer's own scale, before perspective. */
	scale: { x: number; y: number };
	/** Distance from the camera to the layer's position, in canvas pixels. */
	distance: number;
	/** Layers with a higher value are farther away and drawn first. */
	order: number;
}

type Vector = readonly [number, number, number];
/** Three columns: where the x, y and z axes point. */
type Rotation = readonly [Vector, Vector, Vector];

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const degrees = (value: number) => (value * 180) / Math.PI;
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Rolls, then tips, then turns. */
function rotation({ x, y, z }: { x: number; y: number; z: number }): Rotation {
	const turn = ([px, py, pz]: Vector): Vector => {
		const [cz, sz] = [Math.cos(radians(z)), Math.sin(radians(z))];
		const [cx, sx] = [Math.cos(radians(x)), Math.sin(radians(x))];
		const [cy, sy] = [Math.cos(radians(y)), Math.sin(radians(y))];
		const rolled: Vector = [px * cz - py * sz, px * sz + py * cz, pz];
		const tipped: Vector = [
			rolled[0],
			rolled[1] * cx + rolled[2] * sx,
			-rolled[1] * sx + rolled[2] * cx,
		];
		return [
			tipped[0] * cy - tipped[2] * sy,
			tipped[1],
			tipped[0] * sy + tipped[2] * cy,
		];
	};
	return [turn([1, 0, 0]), turn([0, 1, 0]), turn([0, 0, 1])];
}

/** How far the standard camera is from layers without depth. */
export function standardDistance({ width, height }: Size): number {
	return Math.hypot(width, height) * 1.25;
}

function lens({ view, canvas }: { view: CameraView; canvas: Size }) {
	const away = standardDistance(canvas);
	const axes = rotation({
		x: -view.rotate.x,
		y: -view.rotate.y,
		z: view.rotate.z,
	});
	const back: Vector = view.isOrbiting
		? [-axes[2][0] * away, -axes[2][1] * away, -axes[2][2] * away]
		: [0, 0, -away];
	const eye: Vector = [
		back[0] + view.position.x,
		back[1] + view.position.y,
		back[2] + view.position.z,
	];
	const center = { x: canvas.width / 2, y: canvas.height / 2 };
	/** A direction in the scene as a column of the plane's matrix. */
	const column = (vector: Vector): Vector => {
		const depth = dot(axes[2], vector) / away;
		return [
			view.zoom * dot(axes[0], vector) + center.x * depth,
			view.zoom * dot(axes[1], vector) + center.y * depth,
			depth,
		];
	};
	return { away, column, eye, isFacingBack: axes[2][2] < 0 };
}

function fromColumns(a: Vector, b: Vector, c: Vector): Matrix3 {
	return [a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]];
}

export function planeFor({
	pose,
	depth,
	view,
	canvas,
}: {
	pose: Transform;
	depth: LayerDepth;
	view: CameraView;
	canvas: Size;
}): Plane {
	const { away, column, eye, isFacingBack } = lens({ view, canvas });
	const [right, down] = rotation({
		x: depth.rotateX,
		y: depth.rotateY,
		z: pose.rotate,
	});
	const times = (vector: Vector, by: number): Vector => [
		vector[0] * by,
		vector[1] * by,
		vector[2] * by,
	];
	const toCanvas = fromColumns(
		column(times(right, pose.scaleX)),
		column(times(down, pose.scaleY)),
		column([
			pose.position.x - eye[0],
			pose.position.y - eye[1],
			depth.z - eye[2],
		]),
	);
	return {
		toCanvas,
		scale: { x: pose.scaleX, y: pose.scaleY },
		distance: toCanvas[8] * away,
		order: isFacingBack ? -depth.z : depth.z,
	};
}

const MIN_DISTANCE = 0.01;
const MIN_SCALE = 0.0001;

/**
 * The flat placement that comes closest to a plane: the right spot, with the
 * size and turn the layer has around its position. Used where a rough box is
 * enough, such as handles and the centre of an effect.
 */
export function flatten({
	plane,
	canvas,
}: {
	plane: Plane;
	canvas: Size;
}): Transform {
	const [a, b, c, d, e, f, g, h, i] = plane.toCanvas;
	const w = Math.max(MIN_DISTANCE, i);
	const x = c / w;
	const y = f / w;
	const signX = plane.scale.x < 0 ? -1 : 1;
	const signY = plane.scale.y < 0 ? -1 : 1;
	const across = { x: ((a - x * g) / w) * signX, y: ((d - y * g) / w) * signX };
	const along = { x: ((b - x * h) / w) * signY, y: ((e - y * h) / w) * signY };
	// Seen from behind, a layer is mirrored.
	const mirror = across.x * along.y - across.y * along.x < 0 ? -1 : 1;
	return {
		position: { x: x - canvas.width / 2, y: y - canvas.height / 2 },
		scaleX: Math.max(MIN_SCALE, Math.hypot(across.x, across.y)) * signX,
		scaleY: Math.max(MIN_SCALE, Math.hypot(along.x, along.y)) * signY * mirror,
		rotate: degrees(Math.atan2(across.y, across.x)),
	};
}

export function placeInDepth({
	pose,
	depth,
	view,
	canvas,
}: {
	pose: Transform;
	depth: LayerDepth;
	view: CameraView;
	canvas: Size;
}): PlacedTransform {
	const plane = planeFor({ pose, depth, view, canvas });
	return { ...flatten({ plane, canvas }), plane };
}

/** The position a layer needs, at a depth, to appear at a point of the canvas. */
export function positionFor({
	point,
	z,
	view,
	canvas,
}: {
	/** From the middle of the canvas. */
	point: Point;
	z: number;
	view: CameraView;
	canvas: Size;
}): Point | null {
	const { column, eye } = lens({ view, canvas });
	const toScene = invert(
		fromColumns(
			column([1, 0, 0]),
			column([0, 1, 0]),
			column([-eye[0], -eye[1], z - eye[2]]),
		),
	);
	if (!toScene) return null;
	const { x, y, w } = applyMatrix(toScene, {
		x: point.x + canvas.width / 2,
		y: point.y + canvas.height / 2,
	});
	return w > 0 && Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/** A layer's own pixels to canvas pixels, whether or not it is seen in depth. */
export function toCanvasMatrix({
	pose,
	canvas,
}: {
	pose: PlacedTransform;
	canvas: Size;
}): Matrix3 {
	if (pose.plane) return pose.plane.toCanvas;
	const cos = Math.cos(radians(pose.rotate));
	const sin = Math.sin(radians(pose.rotate));
	return [
		cos * pose.scaleX, -sin * pose.scaleY, canvas.width / 2 + pose.position.x,
		sin * pose.scaleX, cos * pose.scaleY, canvas.height / 2 + pose.position.y,
		0, 0, 1,
	];
}

const NOWHERE: Matrix3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];

export interface LayerRect extends Size {
	/** Middle of the picture, from the layer's position and before its scale. */
	x: number;
	y: number;
}

/** Canvas pixels to a place (0 to 1) on the picture that fills `rect`. */
export function canvasToTexture({
	pose,
	rect,
	canvas,
}: {
	pose: PlacedTransform;
	rect: LayerRect;
	canvas: Size;
}): Matrix3 {
	const toLayer = invert(toCanvasMatrix({ pose, canvas }));
	if (!toLayer) return NOWHERE;
	return multiply(
		[
			1 / rect.width, 0, 0.5 - rect.x / rect.width,
			0, 1 / rect.height, 0.5 - rect.y / rect.height,
			0, 0, 1,
		],
		toLayer,
	);
}

/**
 * For a finished picture of the whole canvas, drawn with the layer at `base`:
 * where each canvas pixel comes from with the layer at `pose`.
 */
export function canvasToCanvasTexture({
	base,
	pose,
	canvas,
}: {
	base: PlacedTransform;
	pose: PlacedTransform;
	canvas: Size;
}): Matrix3 {
	const toLayer = invert(toCanvasMatrix({ pose, canvas }));
	if (!toLayer) return NOWHERE;
	return multiply(
		[1 / canvas.width, 0, 0, 0, 1 / canvas.height, 0, 0, 0, 1],
		multiply(toCanvasMatrix({ pose: base, canvas }), toLayer),
	);
}

/**
 * Puts layers in drawing order, farthest first. Only neighbours are compared:
 * null marks things that stay put, such as effect layers and backgrounds.
 */
export function sortByDepth<TItem>({
	items,
	orderOf,
}: {
	items: readonly TItem[];
	orderOf: (item: TItem) => number | null;
}): TItem[] {
	const sorted: TItem[] = [];
	let run: { item: TItem; order: number }[] = [];
	const finishRun = () => {
		sorted.push(
			...run.sort((a, b) => b.order - a.order).map(({ item }) => item),
		);
		run = [];
	};
	for (const item of items) {
		const order = orderOf(item);
		if (order === null) {
			finishRun();
			sorted.push(item);
		} else {
			run.push({ item, order });
		}
	}
	finishRun();
	return sorted;
}
