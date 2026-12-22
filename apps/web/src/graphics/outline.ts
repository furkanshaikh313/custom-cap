export interface Point {
	x: number;
	y: number;
}

/** A cubic curve. Straight lines are curves with their handles on the line. */
export interface Segment {
	from: Point;
	c1: Point;
	c2: Point;
	to: Point;
}

/** The edge of a shape as curves, so it can be measured and partly drawn. */
export interface Outline {
	segments: Segment[];
	closed: boolean;
}

const mix = (a: Point, b: Point, t: number): Point => ({
	x: a.x + (b.x - a.x) * t,
	y: a.y + (b.y - a.y) * t,
});

export const line = (from: Point, to: Point): Segment => ({
	from,
	c1: mix(from, to, 1 / 3),
	c2: mix(from, to, 2 / 3),
	to,
});

export function pointOnSegment(segment: Segment, t: number): Point {
	const u = 1 - t;
	const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
	const points = [segment.from, segment.c1, segment.c2, segment.to];
	return {
		x: points.reduce((sum, point, index) => sum + point.x * weights[index], 0),
		y: points.reduce((sum, point, index) => sum + point.y * weights[index], 0),
	};
}

/** Cuts a curve in two at `t` without changing its shape. */
export function splitSegment(segment: Segment, t: number): [Segment, Segment] {
	const a = mix(segment.from, segment.c1, t);
	const b = mix(segment.c1, segment.c2, t);
	const c = mix(segment.c2, segment.to, t);
	const d = mix(a, b, t);
	const e = mix(b, c, t);
	const middle = mix(d, e, t);
	return [
		{ from: segment.from, c1: a, c2: d, to: middle },
		{ from: middle, c1: e, c2: c, to: segment.to },
	];
}

function sliceSegment(segment: Segment, start: number, end: number): Segment {
	const [, rest] = splitSegment(segment, start);
	return splitSegment(rest, start >= 1 ? 1 : (end - start) / (1 - start))[0];
}

const LENGTH_STEPS = 32;

/** Distance along the curve at evenly spaced values of `t`. */
function measureSegment(segment: Segment): number[] {
	const distances = [0];
	let previous = segment.from;
	for (let step = 1; step <= LENGTH_STEPS; step++) {
		const point = pointOnSegment(segment, step / LENGTH_STEPS);
		distances.push(
			distances[step - 1] + Math.hypot(point.x - previous.x, point.y - previous.y),
		);
		previous = point;
	}
	return distances;
}

function positionAtDistance(distances: number[], distance: number): number {
	if (distance <= 0) return 0;
	for (let step = 1; step < distances.length; step++) {
		if (distances[step] < distance) continue;
		const span = distances[step] - distances[step - 1];
		const part = span > 0 ? (distance - distances[step - 1]) / span : 0;
		return (step - 1 + part) / LENGTH_STEPS;
	}
	return 1;
}

export function outlineLength(outline: Outline): number {
	return outline.segments.reduce(
		(sum, segment) => sum + measureSegment(segment)[LENGTH_STEPS],
		0,
	);
}

/**
 * The part of an outline between two shares of its length (0 to 1), moved along
 * by `offset`. A closed outline wraps past its start; an open one is cut off.
 */
export function trimOutline({
	outline,
	start,
	end,
	offset = 0,
}: {
	outline: Outline;
	start: number;
	end: number;
	offset?: number;
}): Outline[] {
	const from = Math.max(0, Math.min(1, Math.min(start, end)));
	const to = Math.max(0, Math.min(1, Math.max(start, end)));
	if (to - from <= 1e-6) return [];
	if (to - from >= 1 - 1e-6 && (outline.closed || offset === 0)) return [outline];

	const ranges: Array<[number, number]> = [];
	if (outline.closed) {
		const first = from + offset - Math.floor(from + offset);
		const last = first + (to - from);
		ranges.push([first, Math.min(1, last)]);
		// Joined to the first part below, so there is no gap at the start point.
		if (last > 1) ranges.push([0, last - 1]);
	} else {
		ranges.push([Math.max(0, from + offset), Math.min(1, to + offset)]);
	}

	const measures = outline.segments.map(measureSegment);
	const total = measures.reduce((sum, entry) => sum + entry[LENGTH_STEPS], 0);
	if (total <= 0) return [];

	const segments: Segment[] = [];
	for (const [rangeStart, rangeEnd] of ranges) {
		let passed = 0;
		outline.segments.forEach((segment, index) => {
			const length = measures[index][LENGTH_STEPS];
			const low = rangeStart * total - passed;
			const high = rangeEnd * total - passed;
			passed += length;
			if (length <= 0 || high <= 1e-6 || low >= length - 1e-6) return;
			segments.push(
				sliceSegment(
					segment,
					positionAtDistance(measures[index], low),
					positionAtDistance(measures[index], Math.min(high, length)),
				),
			);
		});
	}
	return segments.length > 0 ? [{ segments, closed: false }] : [];
}

export function traceOutline(outlines: readonly Outline[]): Path2D {
	const path = new Path2D();
	for (const { segments, closed } of outlines) {
		if (segments.length === 0) continue;
		path.moveTo(segments[0].from.x, segments[0].from.y);
		for (const { c1, c2, to } of segments) {
			path.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, to.x, to.y);
		}
		if (closed) path.closePath();
	}
	return path;
}

export function outlineBounds(outline: Outline): {
	left: number;
	top: number;
	right: number;
	bottom: number;
} | null {
	if (outline.segments.length === 0) return null;
	const points = outline.segments.flatMap((segment) =>
		Array.from({ length: LENGTH_STEPS + 1 }, (_, step) =>
			pointOnSegment(segment, step / LENGTH_STEPS),
		),
	);
	const xs = points.map((point) => point.x);
	const ys = points.map((point) => point.y);
	return {
		left: Math.min(...xs),
		top: Math.min(...ys),
		right: Math.max(...xs),
		bottom: Math.max(...ys),
	};
}

export function ellipseOutline({
	center,
	radiusX,
	radiusY,
}: {
	center: Point;
	radiusX: number;
	radiusY: number;
}): Outline {
	const k = (4 / 3) * (Math.SQRT2 - 1);
	const at = (x: number, y: number): Point => ({
		x: center.x + x * radiusX,
		y: center.y + y * radiusY,
	});
	// Clockwise from the top, which is where a line starts drawing.
	return {
		closed: true,
		segments: [
			{ from: at(0, -1), c1: at(k, -1), c2: at(1, -k), to: at(1, 0) },
			{ from: at(1, 0), c1: at(1, k), c2: at(k, 1), to: at(0, 1) },
			{ from: at(0, 1), c1: at(-k, 1), c2: at(-1, k), to: at(-1, 0) },
			{ from: at(-1, 0), c1: at(-1, -k), c2: at(-k, -1), to: at(0, -1) },
		],
	};
}

/** Straight sides between the corners, each corner rounded by up to `radius`. */
export function polygonOutline({
	corners,
	radius = 0,
}: {
	corners: Point[];
	radius?: number;
}): Outline {
	const count = corners.length;
	if (radius <= 0) {
		return {
			closed: true,
			segments: corners.map((corner, index) =>
				line(corner, corners[(index + 1) % count]),
			),
		};
	}

	const rounded = corners.map((corner, index) => {
		const toward = (other: Point) => {
			const length = Math.hypot(other.x - corner.x, other.y - corner.y) || 1;
			return {
				length,
				x: (other.x - corner.x) / length,
				y: (other.y - corner.y) / length,
			};
		};
		const before = toward(corners[(index - 1 + count) % count]);
		const after = toward(corners[(index + 1) % count]);
		const angle = Math.acos(
			Math.max(-1, Math.min(1, before.x * after.x + before.y * after.y)),
		);
		const cut = Math.min(
			radius / Math.tan(angle / 2),
			before.length / 2,
			after.length / 2,
		);
		const arcRadius = cut * Math.tan(angle / 2);
		const handle = (4 / 3) * Math.tan((Math.PI - angle) / 4) * arcRadius;
		const along = (direction: Point, distance: number): Point => ({
			x: corner.x + direction.x * distance,
			y: corner.y + direction.y * distance,
		});
		return {
			from: along(before, cut),
			c1: along(before, cut - handle),
			c2: along(after, cut - handle),
			to: along(after, cut),
		};
	});
	return {
		closed: true,
		segments: rounded.flatMap((arc, index) => [
			arc,
			line(arc.to, rounded[(index + 1) % count].from),
		]),
	};
}
