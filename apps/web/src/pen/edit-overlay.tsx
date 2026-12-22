"use client";

import { useEffect, useRef, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { getGraphicUnitScale } from "@/graphics";
import type { Point } from "@/graphics/outline";
import {
	findNearest,
	insertPoint,
	isSmooth,
	moveHandle,
	parsePenPath,
	recenterPenPath,
	removePoint,
	replacePoint,
	serializePenPath,
	toggleSmooth,
	type PenPath,
} from "@/graphics/pen-path";
import { indexElements, worldTransformAt } from "@/linking/resolve";
import { usePreviewViewport } from "@/preview/components/preview-viewport";
import type { GraphicElement } from "@/timeline";
import {
	PenAnchor,
	PenHandle,
	PenLine,
	penPathData,
	PenSurface,
	usePenKeys,
} from "./pen-surface";
import { pathPlacement } from "./placement";
import { usePenStore } from "./pen-store";

type Drag = {
	index: number;
	/** Where the button went down, on the canvas. */
	from: Point;
	hasMoved: boolean;
} & (
	| { kind: "anchor"; grab: Point }
	| { kind: "handle"; side: "in" | "out" }
);

/** Smaller movements, in screen pixels, count as a click. */
const DRAG_DISTANCE = 2;

const DOUBLE_CLICK_MS = 350;

/** Moving, adding and removing the points of a path that is already a layer. */
export function PenEditOverlay({
	trackId,
	elementId,
}: {
	trackId: string;
	elementId: string;
}) {
	const editor = useEditor();
	const viewport = usePreviewViewport();
	const setMode = usePenStore((state) => state.setMode);
	const tracks = useEditor(
		(e) => e.timeline.getPreviewTracks() ?? e.scenes.getActiveScene().tracks,
	);
	const canvas = useEditor((e) => e.project.getActive().settings.canvasSize);
	const time = useEditor((e) => e.playback.getCurrentTime());
	const selected = useEditor((e) => e.selection.getSelectedElements());
	const [selectedPoint, setSelectedPoint] = useState<number | null>(null);
	const dragRef = useRef<Drag | null>(null);
	const lastPressRef = useRef<{ index: number; at: number } | null>(null);

	const index = indexElements({ tracks });
	const element = index.get(elementId) as GraphicElement | undefined;
	const isStillSelected =
		element !== undefined &&
		selected.length === 1 &&
		selected[0].elementId === elementId;
	useEffect(() => {
		if (!isStillSelected) setMode(null);
	}, [isStillSelected, setMode]);
	// A drag that is cut short must not leave a half-made change behind.
	useEffect(
		() => () => {
			if (dragRef.current) editor.timeline.discardPreview();
		},
		[editor],
	);

	const path = parsePenPath(element?.params.path);
	const point = selectedPoint === null ? undefined : path.points[selectedPoint];

	const write = (next: PenPath, extra: Record<string, number> = {}) => {
		if (!element) return;
		editor.timeline.previewElements({
			updates: [
				{
					trackId,
					elementId,
					updates: {
						params: {
							...element.params,
							...extra,
							path: serializePenPath(next),
						},
					},
				},
			],
		});
	};

	/** Saves one undo step, putting the layer's middle back on the drawing. */
	const commit = (next: PenPath) => {
		if (!element) return;
		const isPositionFree =
			!element.link &&
			!Object.keys(element.animations ?? {}).some((key) =>
				key.startsWith("transform."),
			);
		if (isPositionFree) {
			const { path: centered, moved } = recenterPenPath(next);
			const offset = placement.directionToCanvas(moved);
			write(centered, {
				"transform.positionX":
					Number(element.params["transform.positionX"] ?? 0) + offset.x,
				"transform.positionY":
					Number(element.params["transform.positionY"] ?? 0) + offset.y,
			});
		} else {
			write(next);
		}
		editor.timeline.commitPreview();
	};

	usePenKeys((event) => {
		if (event.key === "Enter" || event.key === "Escape") {
			setMode(null);
			return true;
		}
		if (event.key === "Backspace" || event.key === "Delete") {
			if (selectedPoint !== null && path.points.length > 2) {
				commit(removePoint(path, selectedPoint));
				setSelectedPoint(null);
			}
			// Never falls through, or it would delete the layer.
			return true;
		}
		return false;
	});

	const placement = pathPlacement({
		transform: element
			? worldTransformAt({
					element,
					time: Math.max(
						element.startTime,
						Math.min(element.startTime + element.duration - 1, time),
					),
					index,
				})
			: { scaleX: 1, scaleY: 1, rotate: 0, position: { x: 0, y: 0 } },
		canvas,
		unit: getGraphicUnitScale(canvas),
	});
	const toScreen = (value: Point) => {
		const { x, y } = placement.toCanvas(value);
		return viewport.canvasToOverlay({ canvasX: x, canvasY: y });
	};

	if (!element) return null;
	const line = penPathData({ path, toScreen });

	return (
		<PenSurface
			hint="Drag points. Double-click for a curve. Click the line to add. Delete removes."
			onDone={() => setMode(null)}
			onPress={({ point: pressed, target }) => {
				const local = placement.toPath(pressed);
				const handle = target.closest("[data-pen-handle]");
				if (handle && selectedPoint !== null) {
					dragRef.current = {
						kind: "handle",
						index: selectedPoint,
						from: pressed,
						hasMoved: false,
						side: handle.getAttribute("data-pen-handle") as "in" | "out",
					};
					return true;
				}

				const anchor = target.closest("[data-pen-anchor]");
				if (anchor) {
					const at = Number(anchor.getAttribute("data-pen-anchor"));
					const previous = lastPressRef.current;
					const now = performance.now();
					lastPressRef.current = { index: at, at: now };
					setSelectedPoint(at);
					if (previous?.index === at && now - previous.at < DOUBLE_CLICK_MS) {
						lastPressRef.current = null;
						commit(toggleSmooth(path, at));
						return false;
					}
					const { x, y } = path.points[at];
					dragRef.current = {
						kind: "anchor",
						index: at,
						from: pressed,
						hasMoved: false,
						grab: { x: x - local.x, y: y - local.y },
					};
					return true;
				}

				if (target.closest("[data-pen-line]")) {
					const nearest = findNearest({ path, point: local });
					if (nearest) {
						commit(insertPoint({ path, ...nearest }));
						setSelectedPoint(nearest.segmentIndex + 1);
					}
					return false;
				}
				setSelectedPoint(null);
				return false;
			}}
			onMove={({ point: moved, event }) => {
				const drag = dragRef.current;
				if (!drag) return;
				const distance = Math.hypot(
					moved.x - drag.from.x,
					moved.y - drag.from.y,
				);
				if (
					!drag.hasMoved &&
					distance * viewport.getDisplayScale().x < DRAG_DISTANCE
				) {
					return;
				}
				drag.hasMoved = true;
				const local = placement.toPath(moved);
				write(
					replacePoint(path, drag.index, (current) =>
						drag.kind === "anchor"
							? {
									...current,
									x: local.x + drag.grab.x,
									y: local.y + drag.grab.y,
								}
							: moveHandle({
									point: current,
									side: drag.side,
									to: { x: local.x - current.x, y: local.y - current.y },
									isBroken: event.altKey,
								}),
					),
				);
			}}
			onRelease={() => {
				const hasMoved = dragRef.current?.hasMoved;
				dragRef.current = null;
				if (hasMoved) commit(path);
			}}
		>
			<PenLine d={line} />
			<path
				d={line}
				data-pen-line
				fill="none"
				stroke="transparent"
				strokeWidth={14}
				style={{ cursor: "copy", pointerEvents: "stroke" }}
			/>
			{point &&
				isSmooth(point) &&
				(["in", "out"] as const).map((side) => (
					<PenHandle
						key={side}
						side={side}
						from={toScreen(point)}
						at={toScreen({
							x: point.x + point[side].x,
							y: point.y + point[side].y,
						})}
					/>
				))}
			{path.points.map((entry, at) => (
				<PenAnchor
					// biome-ignore lint/suspicious/noArrayIndexKey: points have no id
					key={at}
					index={at}
					at={toScreen(entry)}
					isSelected={at === selectedPoint}
					isSmooth={isSmooth(entry)}
				/>
			))}
		</PenSurface>
	);
}
