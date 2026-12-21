"use client";

import { useRef, useState } from "react";
import {
	MAX_CURVE_RATE,
	MIN_CURVE_RATE,
	evaluateCurveRate,
	normalizeCurvePoints,
	type SpeedCurvePoint,
} from "@/retime/curve";
import { cn } from "@/utils/ui";

const WIDTH = 280;
const HEIGHT = 150;
const PAD_X = 10;
const PAD_Y = 12;
const LOG_MIN = Math.log2(MIN_CURVE_RATE);
const LOG_MAX = Math.log2(MAX_CURVE_RATE);
const GRID_RATES = [0.1, 0.5, 1, 2, 5, 10];

export function rateToY(rate: number, height = HEIGHT, pad = PAD_Y): number {
	const t = (Math.log2(rate) - LOG_MIN) / (LOG_MAX - LOG_MIN);
	return pad + (1 - t) * (height - pad * 2);
}

function yToRate(y: number): number {
	const t = 1 - (y - PAD_Y) / (HEIGHT - PAD_Y * 2);
	const rate = 2 ** (LOG_MIN + Math.min(1, Math.max(0, t)) * (LOG_MAX - LOG_MIN));
	// Snap close to 1x so returning to normal speed is easy.
	return Math.abs(Math.log2(rate)) < 0.08 ? 1 : rate;
}

function xToPx(x: number, width = WIDTH, pad = PAD_X): number {
	return pad + x * (width - pad * 2);
}

function pxToX(px: number): number {
	return Math.min(1, Math.max(0, (px - PAD_X) / (WIDTH - PAD_X * 2)));
}

export function buildCurvePath(
	points: SpeedCurvePoint[],
	width = WIDTH,
	height = HEIGHT,
	padX = PAD_X,
	padY = PAD_Y,
): string {
	const steps = 64;
	let path = "";
	for (let i = 0; i <= steps; i++) {
		const x = i / steps;
		const px = xToPx(x, width, padX);
		const py = rateToY(evaluateCurveRate(points, x), height, padY);
		path += `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`;
	}
	return path;
}

function formatRate(rate: number): string {
	return `${rate < 1 ? rate.toFixed(2) : rate.toFixed(1)}x`;
}

/**
 * Speed curve graph. Drag a point to change its speed (up/down) and position
 * (left/right); double-click the graph to add a point; double-click a point,
 * or select it and press Delete, to remove it. The first and last points stay
 * at the clip's start and end.
 */
export function SpeedCurveEditor({
	points,
	playheadX,
	onChange,
	onCommit,
}: {
	points: SpeedCurvePoint[];
	/** Playhead position along the curve (0 - 1), if it is over the clip. */
	playheadX?: number;
	onChange: (points: SpeedCurvePoint[]) => void;
	onCommit: (points: SpeedCurvePoint[]) => void;
}) {
	const svgRef = useRef<SVGSVGElement>(null);
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
	const draftRef = useRef<SpeedCurvePoint[]>(points);
	const normalized = normalizeCurvePoints(points);

	const toLocal = (event: { clientX: number; clientY: number }) => {
		const rect = svgRef.current?.getBoundingClientRect();
		if (!rect) return { px: 0, py: 0 };
		return {
			px: ((event.clientX - rect.left) / rect.width) * WIDTH,
			py: ((event.clientY - rect.top) / rect.height) * HEIGHT,
		};
	};

	const moveDragged = (event: React.PointerEvent) => {
		if (dragIndex === null) return;
		const { px, py } = toLocal(event);
		const next = normalized.map((point) => ({ ...point }));
		const isEdge = dragIndex === 0 || dragIndex === next.length - 1;
		const minX = isEdge ? next[dragIndex].x : next[dragIndex - 1].x + 0.02;
		const maxX = isEdge ? next[dragIndex].x : next[dragIndex + 1].x - 0.02;
		next[dragIndex] = {
			x: Math.min(maxX, Math.max(minX, pxToX(px))),
			rate: yToRate(py),
		};
		draftRef.current = next;
		onChange(next);
	};

	const removePoint = (index: number) => {
		if (index <= 0 || index >= normalized.length - 1) return;
		const next = normalized.filter((_, i) => i !== index);
		setSelectedIndex(null);
		onCommit(next);
	};

	const addPointAt = (event: React.MouseEvent) => {
		const { px } = toLocal(event);
		const x = pxToX(px);
		if (normalized.some((point) => Math.abs(point.x - x) < 0.03)) return;
		const next = normalizeCurvePoints([
			...normalized,
			{ x, rate: evaluateCurveRate(normalized, x) },
		]);
		setSelectedIndex(next.findIndex((point) => point.x === x));
		onCommit(next);
	};

	const dragged = dragIndex !== null ? normalized[dragIndex] : null;

	return (
		<div className="flex flex-col gap-1">
			<svg
				ref={svgRef}
				viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
				className="bg-muted/40 w-full touch-none rounded-md border outline-none select-none"
				data-speed-curve-editor
				tabIndex={0}
				onDoubleClick={addPointAt}
				onPointerMove={moveDragged}
				onPointerUp={() => {
					if (dragIndex === null) return;
					setDragIndex(null);
					onCommit(draftRef.current);
				}}
				onKeyDown={(event) => {
					if ((event.key === "Delete" || event.key === "Backspace") && selectedIndex !== null) {
						event.preventDefault();
						event.stopPropagation();
						removePoint(selectedIndex);
					}
				}}
			>
				{GRID_RATES.map((rate) => (
					<g key={rate}>
						<line
							x1={PAD_X}
							x2={WIDTH - PAD_X}
							y1={rateToY(rate)}
							y2={rateToY(rate)}
							className={rate === 1 ? "stroke-foreground/40" : "stroke-foreground/10"}
							strokeDasharray={rate === 1 ? "3 3" : undefined}
						/>
						<text
							x={WIDTH - PAD_X - 2}
							y={rateToY(rate) - 2}
							textAnchor="end"
							className="fill-muted-foreground text-[8px]"
						>
							{rate}x
						</text>
					</g>
				))}
				{playheadX !== undefined && (
					<line
						x1={xToPx(playheadX)}
						x2={xToPx(playheadX)}
						y1={PAD_Y / 2}
						y2={HEIGHT - PAD_Y / 2}
						className="stroke-primary"
						strokeWidth={1}
						data-speed-curve-playhead
					/>
				)}
				<path d={buildCurvePath(normalized)} className="stroke-primary fill-none" strokeWidth={2} />
				{normalized.map((point, index) => (
					<circle
						key={`${index}-${normalized.length}`}
						cx={xToPx(point.x)}
						cy={rateToY(point.rate)}
						r={dragIndex === index || selectedIndex === index ? 6 : 5}
						data-speed-curve-point={index}
						className={cn(
							"stroke-primary cursor-grab",
							selectedIndex === index ? "fill-primary" : "fill-background",
						)}
						strokeWidth={2}
						onPointerDown={(event) => {
							event.stopPropagation();
							svgRef.current?.setPointerCapture(event.pointerId);
							draftRef.current = normalized;
							setSelectedIndex(index);
							setDragIndex(index);
						}}
						onDoubleClick={(event) => {
							event.stopPropagation();
							removePoint(index);
						}}
					/>
				))}
				{dragged && (
					<text
						x={Math.min(WIDTH - 30, Math.max(20, xToPx(dragged.x)))}
						y={Math.max(10, rateToY(dragged.rate) - 10)}
						textAnchor="middle"
						className="fill-foreground text-[10px] font-medium"
					>
						{formatRate(dragged.rate)}
					</text>
				)}
			</svg>
			<p className="text-muted-foreground text-[11px] leading-tight">
				Drag points to change speed. Double-click to add a point, double-click a point to remove it.
			</p>
		</div>
	);
}

/** Small static thumbnail of a curve for preset buttons. */
export function SpeedCurveThumbnail({ points }: { points: SpeedCurvePoint[] }) {
	const w = 64;
	const h = 32;
	return (
		<svg viewBox={`0 0 ${w} ${h}`} className="h-8 w-16">
			<line x1={2} x2={w - 2} y1={rateToY(1, h, 3)} y2={rateToY(1, h, 3)} className="stroke-foreground/20" strokeDasharray="2 2" />
			<path d={buildCurvePath(points, w, h, 2, 3)} className="stroke-primary fill-none" strokeWidth={1.5} />
		</svg>
	);
}
