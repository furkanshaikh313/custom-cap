import type { Transform } from "@/rendering";

/** Must match MAX_SAMPLES in rust/crates/compositor/src/shaders/motion_blur.wgsl. */
export const MAX_MOTION_SAMPLES = 64;
const MIN_MOTION_SAMPLES = 4;
/** Farther apart than this and the blur starts to look like separate copies. */
const SAMPLE_SPACING_PX = 3;
/** Movement below this can't be seen, so the layer is drawn normally. */
const MIN_TRAVEL_PX = 0.5;
const PROBES = 8;

interface LayerSize {
	width: number;
	height: number;
}

function cornersOf({ pose, size }: { pose: Transform; size: LayerSize }) {
	const radians = (pose.rotate * Math.PI) / 180;
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	const halfWidth = (size.width * pose.scaleX) / 2;
	const halfHeight = (size.height * pose.scaleY) / 2;
	return [
		[-1, -1],
		[1, -1],
		[-1, 1],
		[1, 1],
	].map(([signX, signY]) => {
		const x = signX * halfWidth;
		const y = signY * halfHeight;
		return {
			x: pose.position.x + x * cos - y * sin,
			y: pose.position.y + x * sin + y * cos,
		};
	});
}

/** How far the fastest corner of the layer travels through the poses. */
export function measureTravel({
	poses,
	size,
}: {
	poses: readonly Transform[];
	size: LayerSize;
}): number {
	const corners = poses.map((pose) => cornersOf({ pose, size }));
	const travel = [0, 0, 0, 0];
	for (let index = 1; index < corners.length; index++) {
		for (let corner = 0; corner < 4; corner++) {
			const from = corners[index - 1][corner];
			const to = corners[index][corner];
			travel[corner] += Math.hypot(to.x - from.x, to.y - from.y);
		}
	}
	return Math.max(...travel);
}

/**
 * The poses a layer passes through while the shutter is open, centred on the
 * current frame. Null when it barely moves, so still layers cost nothing extra.
 */
export function sampleMotion<TPose extends Transform>({
	poseAt,
	shutter,
	size,
}: {
	/** Pose at an offset (same unit as `shutter`) from the current frame. */
	poseAt: (offset: number) => TPose;
	shutter: number;
	size: LayerSize;
}): TPose[] | null {
	if (shutter <= 0) return null;
	const posesAcrossShutter = (count: number) =>
		Array.from({ length: count }, (_, index) =>
			poseAt((index / (count - 1) - 0.5) * shutter),
		);

	const travel = measureTravel({ poses: posesAcrossShutter(PROBES + 1), size });
	if (travel < MIN_TRAVEL_PX) return null;
	return posesAcrossShutter(
		Math.min(
			MAX_MOTION_SAMPLES,
			Math.max(MIN_MOTION_SAMPLES, Math.ceil(travel / SAMPLE_SPACING_PX) + 1),
		),
	);
}

/**
 * Maps a picture of the whole canvas, drawn with the layer at `base`, to where
 * it would be with the layer at `pose`. For layers that are already flattened
 * (text, and anything with a mask).
 */
export function canvasQuadForPose({
	base,
	pose,
	canvas,
}: {
	base: Transform;
	pose: Transform;
	canvas: LayerSize;
}) {
	const ratioX = Math.abs(base.scaleX) < 1e-4 ? 1 : pose.scaleX / base.scaleX;
	const ratioY = Math.abs(base.scaleY) < 1e-4 ? 1 : pose.scaleY / base.scaleY;
	const undo = (-base.rotate * Math.PI) / 180;
	const localX =
		(-base.position.x * Math.cos(undo) + base.position.y * Math.sin(undo)) *
		ratioX;
	const localY =
		(-base.position.x * Math.sin(undo) - base.position.y * Math.cos(undo)) *
		ratioY;
	const redo = (pose.rotate * Math.PI) / 180;
	return {
		centerX:
			canvas.width / 2 +
			pose.position.x +
			localX * Math.cos(redo) -
			localY * Math.sin(redo),
		centerY:
			canvas.height / 2 +
			pose.position.y +
			localX * Math.sin(redo) +
			localY * Math.cos(redo),
		width: canvas.width * Math.abs(ratioX),
		height: canvas.height * Math.abs(ratioY),
		rotationDegrees: pose.rotate - base.rotate,
		flipX: ratioX < 0,
		flipY: ratioY < 0,
	};
}
