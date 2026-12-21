"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { getTransitionDefinition } from "@/transitions/definitions";
import type { EffectPass } from "@/effects/types";
import type { TransitionRole } from "@/transitions/types";

const PREVIEW_WIDTH = 160;
const PREVIEW_HEIGHT = 90;
const LOOP_MS = 1600;

/** CSS approximation of the GPU transition, used only for library thumbnails. */
function layerStyle({
	type,
	role,
	progress,
}: {
	type: string;
	role: TransitionRole;
	progress: number;
}): { style: CSSProperties; overlay?: CSSProperties } {
	const definition = getTransitionDefinition(type);
	const m = definition?.modulate({ role, progress, width: PREVIEW_WIDTH, height: PREVIEW_HEIGHT }) ?? {};
	const filters: string[] = [];
	let clipPath: string | undefined;
	let overlay: CSSProperties | undefined;
	let jitter = 0;

	for (const pass of (m.effectPasses ?? []) as EffectPass[]) {
		const u = pass.uniforms;
		if (pass.shader === "gaussian-blur") {
			filters.push(`blur(${Math.min(6, Number(u.u_sigma) / 4)}px)`);
		} else if (pass.shader === "color-fade") {
			const [r, g, b] = u.u_color as number[];
			overlay = { background: `rgb(${r * 255},${g * 255},${b * 255})`, opacity: Number(u.u_amount) };
		} else if (pass.shader === "transition-wipe") {
			const [dx, dy] = u.u_wipe_direction as number[];
			const p = (1 - Number(u.u_progress)) * 100;
			clipPath =
				Math.abs(dx) >= Math.abs(dy)
					? dx > 0 ? `inset(0 ${p}% 0 0)` : `inset(0 0 0 ${p}%)`
					: dy > 0 ? `inset(0 0 ${p}% 0)` : `inset(${p}% 0 0 0)`;
		} else if (pass.shader === "transition-iris") {
			clipPath = `circle(${Number(u.u_progress) * 75}% at 50% 50%)`;
		} else if (pass.shader === "glitch") {
			jitter = (Math.random() - 0.5) * 12 * Number(u.u_amount);
			filters.push(`hue-rotate(${Number(u.u_amount) * 90}deg)`);
		}
	}

	return {
		style: {
			opacity: m.opacity ?? 1,
			transform: `translate(${(m.translateX ?? 0) + jitter}px, ${m.translateY ?? 0}px) scale(${m.scale ?? 1}) rotate(${m.rotate ?? 0}deg)`,
			filter: filters.length ? filters.join(" ") : undefined,
			clipPath,
		},
		overlay,
	};
}

export function TransitionPreview({ type }: { type: string }) {
	const [progress, setProgress] = useState(0.5);
	const [hovering, setHovering] = useState(false);
	const frame = useRef<number | null>(null);

	useEffect(() => {
		if (!hovering) {
			setProgress(0.5);
			return;
		}
		const start = performance.now();
		const tick = (now: number) => {
			const t = ((now - start) % LOOP_MS) / LOOP_MS;
			// Hold each side briefly so the loop reads as A -> B.
			setProgress(Math.max(0, Math.min(1, (t - 0.15) / 0.7)));
			frame.current = requestAnimationFrame(tick);
		};
		frame.current = requestAnimationFrame(tick);
		return () => {
			if (frame.current !== null) cancelAnimationFrame(frame.current);
		};
	}, [hovering]);

	const outgoing = layerStyle({ type, role: "out", progress });
	const incoming = layerStyle({ type, role: "in", progress });

	return (
		<div
			className="relative size-full overflow-hidden bg-black"
			onMouseEnter={() => setHovering(true)}
			onMouseLeave={() => setHovering(false)}
		>
			<div className="absolute inset-0 origin-center" style={outgoing.style}>
				<div className="flex size-full items-center justify-center bg-gradient-to-br from-sky-500 to-indigo-700 text-lg font-bold text-white">A</div>
				{outgoing.overlay && <div className="absolute inset-0" style={outgoing.overlay} />}
			</div>
			<div className="absolute inset-0 origin-center" style={incoming.style}>
				<div className="flex size-full items-center justify-center bg-gradient-to-br from-amber-400 to-rose-600 text-lg font-bold text-white">B</div>
				{incoming.overlay && <div className="absolute inset-0" style={incoming.overlay} />}
			</div>
		</div>
	);
}
