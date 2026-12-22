"use client";

import { useRef, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { getGraphicUnitScale, PATH_GRAPHIC_ID } from "@/graphics";
import type { Point } from "@/graphics/outline";
import {
	cornerPoint,
	isSmooth,
	recenterPenPath,
	serializePenPath,
	smoothPoint,
	type PenPoint,
} from "@/graphics/pen-path";
import { PEN_CURSOR } from "@/preview/components/cursors";
import { usePreviewViewport } from "@/preview/components/preview-viewport";
import { buildGraphicElement } from "@/timeline/element-utils";
import {
	PenAnchor,
	PenHandle,
	PenLine,
	penPathData,
	PenSurface,
	usePenKeys,
} from "./pen-surface";
import { usePenStore } from "./pen-store";

/** How close, in screen pixels, a click counts as on a point. */
const SNAP_DISTANCE = 9;
/** Shorter drags are treated as clicks, so a shaky click stays a corner. */
const DRAG_DISTANCE = 4;

/** Drawing a new path. Points are in canvas pixels until it is finished. */
export function PenDrawOverlay() {
	const editor = useEditor();
	const viewport = usePreviewViewport();
	const setMode = usePenStore((state) => state.setMode);
	const canvas = useEditor((e) => e.project.getActive().settings.canvasSize);
	const [points, setPoints] = useState<PenPoint[]>([]);
	const [pointer, setPointer] = useState<Point | null>(null);
	const isPlacingRef = useRef(false);

	const toScreen = ({ x, y }: Point) =>
		viewport.canvasToOverlay({ canvasX: x, canvasY: y });
	const isOn = (a: Point, b: Point) => {
		const scale = viewport.getDisplayScale().x;
		return Math.hypot(a.x - b.x, a.y - b.y) * scale < SNAP_DISTANCE;
	};
	const canClose = points.length > 2;

	const finish = (closed: boolean) => {
		setMode(null);
		if (points.length < 2) return;
		const unit = getGraphicUnitScale(canvas);
		const divide = ({ x, y }: Point) => ({ x: x / unit, y: y / unit });
		const { path, moved } = recenterPenPath({
			closed,
			points: points.map((point) => ({
				...divide({
					x: point.x - canvas.width / 2,
					y: point.y - canvas.height / 2,
				}),
				in: divide(point.in),
				out: divide(point.out),
			})),
		});
		editor.timeline.insertElement({
			element: buildGraphicElement({
				definitionId: PATH_GRAPHIC_ID,
				name: "Pen path",
				startTime: editor.playback.getCurrentTime(),
				params: {
					path: serializePenPath(path),
					"transform.positionX": moved.x * unit,
					"transform.positionY": moved.y * unit,
				},
			}),
			placement: { mode: "auto" },
		});
	};

	usePenKeys((event) => {
		const key = event.key.toLowerCase();
		if (key === "enter" || key === "escape") {
			finish(false);
			return true;
		}
		const isUndo = key === "z" && (event.ctrlKey || event.metaKey);
		if (isUndo || key === "backspace" || key === "delete") {
			setPoints((current) => current.slice(0, -1));
			return true;
		}
		return false;
	});

	const last = points[points.length - 1];
	const isOverStart = canClose && pointer !== null && isOn(pointer, points[0]);

	return (
		<PenSurface
			hint={
				points.length === 0
					? "Click to add points, drag to curve"
					: canClose
						? "Click the first point to close, or press Enter"
						: "Click to add the next point"
			}
			cursor={PEN_CURSOR}
			onDone={() => finish(false)}
			onPress={({ point }) => {
				if (canClose && isOn(point, points[0])) {
					finish(true);
					return false;
				}
				// The second half of a double-click lands on the last point.
				if (last && isOn(point, last)) {
					if (points.length > 1) finish(false);
					return false;
				}
				isPlacingRef.current = true;
				setPoints([...points, cornerPoint(point)]);
				return true;
			}}
			onMove={({ point }) => {
				setPointer(point);
				if (!isPlacingRef.current || !last) return;
				const out = { x: point.x - last.x, y: point.y - last.y };
				const isDrag =
					Math.hypot(out.x, out.y) * viewport.getDisplayScale().x >
					DRAG_DISTANCE;
				setPoints([
					...points.slice(0, -1),
					isDrag ? smoothPoint(last, out) : cornerPoint(last),
				]);
			}}
			onRelease={() => {
				isPlacingRef.current = false;
			}}
		>
			<PenLine d={penPathData({ path: { points, closed: false }, toScreen })} />
			{last && pointer && !isPlacingRef.current && (
				<PenLine
					isFaint
					d={penPathData({
						path: {
							points: [last, isOverStart ? points[0] : cornerPoint(pointer)],
							closed: false,
						},
						toScreen,
					})}
				/>
			)}
			{last &&
				isSmooth(last) &&
				(["in", "out"] as const).map((side) => (
					<PenHandle
						key={side}
						side={side}
						from={toScreen(last)}
						at={toScreen({
							x: last.x + last[side].x,
							y: last.y + last[side].y,
						})}
					/>
				))}
			{points.map((point, index) => (
				<PenAnchor
					// biome-ignore lint/suspicious/noArrayIndexKey: points have no id
					key={index}
					index={index}
					at={toScreen(point)}
					isSelected={
						index === points.length - 1 || (index === 0 && isOverStart)
					}
					isSmooth={isSmooth(point)}
				/>
			))}
		</PenSurface>
	);
}
