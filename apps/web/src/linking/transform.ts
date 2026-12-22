import type { Transform } from "@/rendering";

/** Scales closer to zero than this are treated as this, so a shrunk parent can be undone. */
const MIN_ABS_SCALE = 1e-4;

export const IDENTITY_TRANSFORM: Transform = {
	scaleX: 1,
	scaleY: 1,
	position: { x: 0, y: 0 },
	rotate: 0,
};

function safeScale(scale: number): number {
	if (Math.abs(scale) >= MIN_ABS_SCALE) return scale;
	return scale < 0 ? -MIN_ABS_SCALE : MIN_ABS_SCALE;
}

function rotatePoint({
	x,
	y,
	degrees,
}: {
	x: number;
	y: number;
	degrees: number;
}): { x: number; y: number } {
	if (degrees === 0) return { x, y };
	const radians = (degrees * Math.PI) / 180;
	const cos = Math.cos(radians);
	const sin = Math.sin(radians);
	return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** Mirroring a layer reverses the direction its children turn. */
function turnDirection(parent: Transform): 1 | -1 {
	return safeScale(parent.scaleX) * safeScale(parent.scaleY) < 0 ? -1 : 1;
}

/**
 * Places `local` (a transform measured from `parent`) on the canvas.
 *
 * Layers have no skew, so when the parent is stretched unevenly and the child
 * is turned, the child keeps its shape instead of shearing.
 */
export function composeTransforms({
	parent,
	local,
}: {
	parent: Transform;
	local: Transform;
}): Transform {
	const scaleX = safeScale(parent.scaleX);
	const scaleY = safeScale(parent.scaleY);
	const offset = rotatePoint({
		x: local.position.x * scaleX,
		y: local.position.y * scaleY,
		degrees: parent.rotate,
	});
	return {
		position: {
			x: parent.position.x + offset.x,
			y: parent.position.y + offset.y,
		},
		scaleX: scaleX * local.scaleX,
		scaleY: scaleY * local.scaleY,
		rotate: parent.rotate + turnDirection(parent) * local.rotate,
	};
}

/** The exact inverse of `composeTransforms`: `world` as measured from `parent`. */
export function relativeTransform({
	parent,
	world,
}: {
	parent: Transform;
	world: Transform;
}): Transform {
	const scaleX = safeScale(parent.scaleX);
	const scaleY = safeScale(parent.scaleY);
	const offset = rotatePoint({
		x: world.position.x - parent.position.x,
		y: world.position.y - parent.position.y,
		degrees: -parent.rotate,
	});
	return {
		position: { x: offset.x / scaleX, y: offset.y / scaleY },
		scaleX: world.scaleX / scaleX,
		scaleY: world.scaleY / scaleY,
		rotate: turnDirection(parent) * (world.rotate - parent.rotate),
	};
}

export function areTransformsClose({
	left,
	right,
	epsilon = 1e-6,
}: {
	left: Transform;
	right: Transform;
	epsilon?: number;
}): boolean {
	return (
		Math.abs(left.position.x - right.position.x) <= epsilon &&
		Math.abs(left.position.y - right.position.y) <= epsilon &&
		Math.abs(left.scaleX - right.scaleX) <= epsilon &&
		Math.abs(left.scaleY - right.scaleY) <= epsilon &&
		Math.abs(left.rotate - right.rotate) <= epsilon
	);
}
