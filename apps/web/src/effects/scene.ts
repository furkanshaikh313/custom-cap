import type { Transform } from "@/rendering";
import type { EffectMotion, EffectScene, EffectSpace } from "./types";

interface Size {
	width: number;
	height: number;
}

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

const turn = ({ x, y, degrees }: { x: number; y: number; degrees: number }) => {
	const cos = Math.cos(toRadians(degrees));
	const sin = Math.sin(toRadians(degrees));
	return { x: x * cos - y * sin, y: x * sin + y * cos };
};

/** Where a layer sits on the canvas, in the canvas's own pixels. */
export function layerSpace({
	canvas,
	transform,
	size,
	offset = { x: 0, y: 0 },
}: {
	canvas: Size;
	transform: Transform;
	/** Size before the layer's own scale. */
	size: Size;
	/** Middle of the content relative to the layer's position, before scale. */
	offset?: { x: number; y: number };
}): EffectSpace {
	const shift = turn({
		x: offset.x * transform.scaleX,
		y: offset.y * transform.scaleY,
		degrees: transform.rotate,
	});
	const center = {
		x: canvas.width / 2 + transform.position.x + shift.x,
		y: canvas.height / 2 + transform.position.y + shift.y,
	};
	const width = Math.abs(size.width * transform.scaleX);
	const height = Math.abs(size.height * transform.scaleY);
	const isUpright = Math.abs(transform.rotate % 180) < 0.01;
	return {
		canvas,
		center,
		size: { width, height },
		rotation: toRadians(transform.rotate),
		unit: Math.min(canvas.width, canvas.height) / 1080,
		fillsCanvas:
			isUpright &&
			center.x - width / 2 <= 0.5 &&
			center.y - height / 2 <= 0.5 &&
			center.x + width / 2 >= canvas.width - 0.5 &&
			center.y + height / 2 >= canvas.height - 0.5,
	};
}

/** The whole canvas, for effects that sit on the timeline by themselves. */
export function canvasSpace(canvas: Size): EffectSpace {
	return {
		canvas,
		center: { x: canvas.width / 2, y: canvas.height / 2 },
		size: canvas,
		rotation: 0,
		unit: Math.min(canvas.width, canvas.height) / 1080,
		fillsCanvas: true,
	};
}

export function stillScene(canvas: Size): EffectScene {
	return { space: canvasSpace(canvas), time: 0, phase: 0 };
}

/** Moves a layer by an effect, turning it about the effect's pivot. */
export function applyEffectMotion({
	transform,
	motion,
	height,
}: {
	transform: Transform;
	motion: EffectMotion;
	/** Layer height before its own scale. */
	height: number;
}): Transform {
	const pivotY = motion.pivotY * height * transform.scaleY;
	const before = turn({ x: 0, y: pivotY, degrees: transform.rotate });
	const after = turn({
		x: 0,
		y: pivotY * motion.scale,
		degrees: transform.rotate + motion.rotate,
	});
	return {
		position: {
			x: transform.position.x + motion.x + before.x - after.x,
			y: transform.position.y + motion.y + before.y - after.y,
		},
		rotate: transform.rotate + motion.rotate,
		scaleX: transform.scaleX * motion.scale,
		scaleY: transform.scaleY * motion.scale,
	};
}
