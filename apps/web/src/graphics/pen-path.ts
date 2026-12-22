import {
	line,
	outlineBounds,
	pointOnSegment,
	splitSegment,
	type Outline,
	type Point,
	type Segment,
} from "./outline";

/** A point drawn with the pen. Handles are relative to the point. */
export interface PenPoint extends Point {
	in: Point;
	out: Point;
}

/** Coordinates are shape units (512 across the canvas's shorter side) from the layer's middle. */
export interface PenPath {
	points: PenPoint[];
	closed: boolean;
}

const NO_HANDLE: Point = { x: 0, y: 0 };
const round = (value: number) => Math.round(value * 100) / 100;

export const cornerPoint = ({ x, y }: Point): PenPoint => ({
	x,
	y,
	in: NO_HANDLE,
	out: NO_HANDLE,
});

export const smoothPoint = (point: Point, out: Point): PenPoint => ({
	x: point.x,
	y: point.y,
	in: { x: -out.x, y: -out.y },
	out,
});

export const isSmooth = (point: PenPoint) =>
	point.in.x !== 0 || point.in.y !== 0 || point.out.x !== 0 || point.out.y !== 0;

export function serializePenPath({ points, closed }: PenPath): string {
	return JSON.stringify({
		closed,
		points: points.map((point) =>
			[point.x, point.y, point.in.x, point.in.y, point.out.x, point.out.y].map(
				round,
			),
		),
	});
}

export function parsePenPath(value: unknown): PenPath {
	try {
		const data = JSON.parse(String(value));
		const points = (data.points as unknown[]).flatMap((entry) => {
			if (!Array.isArray(entry) || entry.length !== 6) return [];
			if (!entry.every(Number.isFinite)) return [];
			const [x, y, inX, inY, outX, outY] = entry as number[];
			return [{ x, y, in: { x: inX, y: inY }, out: { x: outX, y: outY } }];
		});
		return { points, closed: data.closed === true && points.length > 2 };
	} catch {
		return { points: [], closed: false };
	}
}

export function penSegment(from: PenPoint, to: PenPoint): Segment {
	const isStraight =
		from.out.x === 0 && from.out.y === 0 && to.in.x === 0 && to.in.y === 0;
	if (isStraight) return line(from, to);
	return {
		from: { x: from.x, y: from.y },
		c1: { x: from.x + from.out.x, y: from.y + from.out.y },
		c2: { x: to.x + to.in.x, y: to.y + to.in.y },
		to: { x: to.x, y: to.y },
	};
}

export function penPathOutline({ points, closed }: PenPath): Outline {
	const count = points.length;
	const segments = points
		.slice(0, closed ? count : Math.max(0, count - 1))
		.map((point, index) => penSegment(point, points[(index + 1) % count]));
	return { segments, closed };
}

/** Moves the points so the drawing's middle is the layer's middle. */
export function recenterPenPath(path: PenPath): { path: PenPath; moved: Point } {
	const bounds = outlineBounds(penPathOutline(path));
	if (!bounds) return { path, moved: NO_HANDLE };
	const moved = {
		x: (bounds.left + bounds.right) / 2,
		y: (bounds.top + bounds.bottom) / 2,
	};
	return {
		moved,
		path: {
			...path,
			points: path.points.map((point) => ({
				...point,
				x: point.x - moved.x,
				y: point.y - moved.y,
			})),
		},
	};
}

export function replacePoint(
	path: PenPath,
	index: number,
	update: (point: PenPoint) => PenPoint,
): PenPath {
	return {
		...path,
		points: path.points.map((point, at) => (at === index ? update(point) : point)),
	};
}

export function removePoint(path: PenPath, index: number): PenPath {
	const points = path.points.filter((_, at) => at !== index);
	return { points, closed: path.closed && points.length > 2 };
}

/** Drags one handle. The other stays opposite unless the point is being broken. */
export function moveHandle({
	point,
	side,
	to,
	isBroken,
}: {
	point: PenPoint;
	side: "in" | "out";
	to: Point;
	isBroken: boolean;
}): PenPoint {
	const other = side === "in" ? "out" : "in";
	if (isBroken) return { ...point, [side]: to };
	const length = Math.hypot(to.x, to.y);
	const kept = Math.hypot(point[other].x, point[other].y);
	const ratio = length > 0 ? -kept / length : 0;
	return {
		...point,
		[side]: to,
		[other]: length > 0 ? { x: to.x * ratio, y: to.y * ratio } : point[other],
	};
}

/** Turns a corner into a curve that follows its neighbours, or a curve into a corner. */
export function toggleSmooth(path: PenPath, index: number): PenPath {
	const point = path.points[index];
	if (!point) return path;
	if (isSmooth(point)) return replacePoint(path, index, cornerPoint);

	const count = path.points.length;
	const at = (offset: number) => {
		const wanted = index + offset;
		return path.closed
			? path.points[(wanted + count) % count]
			: (path.points[wanted] ?? point);
	};
	const before = at(-1);
	const after = at(1);
	const direction = { x: after.x - before.x, y: after.y - before.y };
	const length = Math.hypot(direction.x, direction.y) || 1;
	const reach = (other: Point) =>
		Math.hypot(other.x - point.x, other.y - point.y) / 3 / length;
	return replacePoint(path, index, () => ({
		...point,
		in: { x: -direction.x * reach(before), y: -direction.y * reach(before) },
		out: { x: direction.x * reach(after), y: direction.y * reach(after) },
	}));
}

/** Adds a point on the line without changing the line's shape. */
export function insertPoint({
	path,
	segmentIndex,
	position,
}: {
	path: PenPath;
	segmentIndex: number;
	position: number;
}): PenPath {
	const from = path.points[segmentIndex];
	const nextIndex = (segmentIndex + 1) % path.points.length;
	const to = path.points[nextIndex];
	if (!from || !to) return path;
	const isStraight = !isSmooth({ ...from, in: NO_HANDLE }) && !isSmooth({ ...to, out: NO_HANDLE });
	const [first, second] = splitSegment(penSegment(from, to), position);
	const relative = (handle: Point, point: Point): Point => ({
		x: handle.x - point.x,
		y: handle.y - point.y,
	});
	const added: PenPoint = isStraight
		? cornerPoint(first.to)
		: {
				...first.to,
				in: relative(first.c2, first.to),
				out: relative(second.c1, first.to),
			};
	const points = path.points.map((point, index) => {
		if (isStraight) return point;
		if (index === segmentIndex) return { ...point, out: relative(first.c1, point) };
		if (index === nextIndex) return { ...point, in: relative(second.c2, point) };
		return point;
	});
	points.splice(segmentIndex + 1, 0, added);
	return { ...path, points };
}

/** The place on the path nearest to a point. */
export function findNearest({
	path,
	point,
}: {
	path: PenPath;
	point: Point;
}): { segmentIndex: number; position: number; distance: number } | null {
	let nearest: { segmentIndex: number; position: number; distance: number } | null =
		null;
	penPathOutline(path).segments.forEach((segment, segmentIndex) => {
		const steps = 100;
		for (let step = 1; step < steps; step++) {
			const candidate = pointOnSegment(segment, step / steps);
			const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
			if (!nearest || distance < nearest.distance) {
				nearest = { segmentIndex, position: step / steps, distance };
			}
		}
	});
	return nearest;
}
