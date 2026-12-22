import type { Transform } from "@/rendering";
import type { Point } from "@/graphics/outline";

/** Converts between a path's own coordinates and the canvas. */
export function pathPlacement({
	transform,
	canvas,
	unit,
}: {
	transform: Transform;
	canvas: { width: number; height: number };
	/** Canvas pixels per shape unit. */
	unit: number;
}) {
	const angle = (transform.rotate * Math.PI) / 180;
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	const awayFromZero = (value: number) =>
		Math.abs(value) < 0.0001 ? 0.0001 : value;
	const scaleX = awayFromZero(transform.scaleX * unit);
	const scaleY = awayFromZero(transform.scaleY * unit);
	const center = {
		x: canvas.width / 2 + transform.position.x,
		y: canvas.height / 2 + transform.position.y,
	};
	/** For a distance rather than a place. */
	const directionToCanvas = ({ x, y }: Point): Point => ({
		x: x * scaleX * cos - y * scaleY * sin,
		y: x * scaleX * sin + y * scaleY * cos,
	});
	return {
		directionToCanvas,
		toCanvas: (point: Point): Point => {
			const offset = directionToCanvas(point);
			return { x: center.x + offset.x, y: center.y + offset.y };
		},
		toPath: (point: Point): Point => {
			const x = point.x - center.x;
			const y = point.y - center.y;
			return {
				x: (x * cos + y * sin) / scaleX,
				y: (y * cos - x * sin) / scaleY,
			};
		},
	};
}
