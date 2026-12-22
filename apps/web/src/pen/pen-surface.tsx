"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { Point } from "@/graphics/outline";
import { penPathOutline, type PenPath } from "@/graphics/pen-path";
import { useCommittedRef } from "@/hooks/use-committed-ref";
import { usePreviewViewport } from "@/preview/components/preview-viewport";
import { isTypableDOMElement } from "@/utils/browser";

/**
 * Keys the pen handles itself. They are caught before the editor's shortcuts,
 * so Delete removes a point instead of the whole layer.
 */
export function usePenKeys(onKey: (event: KeyboardEvent) => boolean) {
	const onKeyRef = useCommittedRef(onKey);
	useEffect(() => {
		const handle = (event: KeyboardEvent) => {
			const active = document.activeElement;
			if (
				active instanceof HTMLElement &&
				isTypableDOMElement({ element: active })
			) {
				return;
			}
			if (!onKeyRef.current(event)) return;
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		window.addEventListener("keydown", handle, { capture: true });
		return () =>
			window.removeEventListener("keydown", handle, { capture: true });
	}, [onKeyRef]);
}

/** The drawing area over the preview, with a hint and a Done button. */
export function PenSurface({
	hint,
	cursor,
	onDone,
	onPress,
	onMove,
	onRelease,
	children,
}: {
	hint: string;
	cursor?: string;
	onDone: () => void;
	/** Return true to keep getting moves until the button is let go. */
	onPress: (params: { point: Point; target: Element }) => boolean;
	onMove: (params: { point: Point; event: React.PointerEvent }) => void;
	onRelease: () => void;
	children: ReactNode;
}) {
	const viewport = usePreviewViewport();
	const isPressedRef = useRef(false);
	const release = (event: React.PointerEvent) => {
		if (viewport.handlePanPointerUp({ event })) return;
		if (!isPressedRef.current) return;
		isPressedRef.current = false;
		onRelease();
	};

	return (
		<div className="absolute inset-0">
			<svg
				className="absolute inset-0 size-full touch-none overflow-visible"
				role="application"
				aria-label="Pen"
				data-pen-surface
				style={{ cursor }}
				onPointerDown={(event) => {
					if (viewport.handlePanPointerDown({ event })) return;
					if (event.button !== 0) return;
					const point = viewport.screenToCanvas(event);
					if (!point) return;
					// Focus would otherwise stay in a text field and keep its keys.
					if (document.activeElement instanceof HTMLElement) {
						document.activeElement.blur();
					}
					event.currentTarget.setPointerCapture(event.pointerId);
					isPressedRef.current = onPress({
						point,
						target: event.target as Element,
					});
				}}
				onPointerMove={(event) => {
					if (viewport.handlePanPointerMove({ event })) return;
					const point = viewport.screenToCanvas(event);
					if (point) onMove({ point, event });
				}}
				onPointerUp={release}
				onPointerCancel={release}
			>
				{children}
			</svg>
			<div className="bg-background/90 pointer-events-none absolute top-2 select-none left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md border py-1 pr-1 pl-3 text-xs whitespace-nowrap shadow">
				<span>{hint}</span>
				<Button
					size="sm"
					className="pointer-events-auto h-6"
					onClick={onDone}
					data-pen-done
				>
					Done
				</Button>
			</div>
		</div>
	);
}

/** SVG path data for a path whose points are mapped to the screen. */
export function penPathData({
	path,
	toScreen,
}: {
	path: PenPath;
	toScreen: (point: Point) => Point;
}): string {
	const { segments, closed } = penPathOutline(path);
	const at = (point: Point) => {
		const { x, y } = toScreen(point);
		return `${x} ${y}`;
	};
	const [first] = segments;
	if (!first) return "";
	const curves = segments.map(
		({ c1, c2, to }) => `C${at(c1)} ${at(c2)} ${at(to)}`,
	);
	return `M${at(first.from)}${curves.join("")}${closed ? "Z" : ""}`;
}

/** A line that shows up on any picture. */
export function PenLine({ d, isFaint }: { d: string; isFaint?: boolean }) {
	return (
		<g className="pointer-events-none" fill="none" opacity={isFaint ? 0.5 : 1}>
			<path d={d} stroke="black" strokeOpacity={0.5} strokeWidth={3} />
			<path d={d} stroke="var(--primary)" strokeWidth={1.5} />
		</g>
	);
}

export function PenAnchor({
	at,
	index,
	isSelected,
	isSmooth,
}: {
	at: Point;
	index: number;
	isSelected: boolean;
	isSmooth: boolean;
}) {
	const size = 9;
	return (
		<g data-pen-anchor={index} style={{ cursor: "move" }}>
			<circle cx={at.x} cy={at.y} r={10} fill="transparent" />
			<rect
				x={at.x - size / 2}
				y={at.y - size / 2}
				width={size}
				height={size}
				rx={isSmooth ? size / 2 : 1}
				fill={isSelected ? "var(--primary)" : "white"}
				stroke={isSelected ? "white" : "var(--primary)"}
				strokeWidth={1.5}
			/>
		</g>
	);
}

export function PenHandle({
	from,
	at,
	side,
}: {
	from: Point;
	at: Point;
	side: "in" | "out";
}) {
	return (
		<g data-pen-handle={side} style={{ cursor: "move" }}>
			<line
				x1={from.x}
				y1={from.y}
				x2={at.x}
				y2={at.y}
				stroke="var(--primary)"
				className="pointer-events-none"
			/>
			<circle cx={at.x} cy={at.y} r={9} fill="transparent" />
			<circle
				cx={at.x}
				cy={at.y}
				r={4}
				fill="white"
				stroke="var(--primary)"
				strokeWidth={1.5}
			/>
		</g>
	);
}
