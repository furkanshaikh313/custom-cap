"use client";

import { useRef, useState, type ReactNode } from "react";
import type { ParamValue, ParamValues } from "@/params";
import type { Effect } from "@/effects/types";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/utils/ui";
import {
	COLOR_WHEELS,
	HSL_BANDS,
	HSL_CHANNELS,
	hslParamKey,
	wheelParamKey,
} from "@/effects/definitions/color-tools";
import { hasKeyColor } from "@/effects/definitions/chroma-key";
import {
	CURVE_CHANNELS,
	evaluateCurve,
	formatCurvePoints,
	parseCurvePoints,
	type CurveChannel,
	type CurvePoint,
} from "@/effects/color-tools/curves";
import { encodeLutTable, parseCubeFile, resampleCube } from "@/effects/color-tools/lut";
import { rgbToWheel, wheelToRgb } from "@/effects/color-tools/wheels";

export interface ColorToolPanelProps {
	effect: Effect;
	/** Current values (preview-aware), with defaults filled in. */
	params: ParamValues;
	/** The standard keyframable slider for one param. */
	renderField: (key: string) => ReactNode;
	/** Writes params; `commit` ends the gesture and records one undo step. */
	setParams: (values: Record<string, ParamValue>, options: { commit: boolean }) => void;
	/** Shows or hides this effect in the preview without recording history. */
	previewEnabled: (enabled: boolean) => void;
	discardPreview: () => void;
}

export function ColorToolPanel(props: ColorToolPanelProps & { panel: string }) {
	switch (props.panel) {
		case "hsl":
			return <HslPanel {...props} />;
		case "curves":
			return <CurvesPanel {...props} />;
		case "color-wheels":
			return <ColorWheelsPanel {...props} />;
		case "lut":
			return <LutPanel {...props} />;
		case "chroma-key":
			return <ChromaKeyPanel {...props} />;
		default:
			return null;
	}
}

// ---------------------------------------------------------------- eyedropper

interface EyeDropperResult {
	sRGBHex: string;
}
type EyeDropperConstructor = new () => { open: () => Promise<EyeDropperResult> };

/** Picks a colour from anywhere on screen (the preview included). Null when cancelled. */
async function pickScreenColor(): Promise<string | null> {
	const Ctor = (window as unknown as { EyeDropper?: EyeDropperConstructor }).EyeDropper;
	if (!Ctor) return null;
	try {
		const result = await new Ctor().open();
		return result.sRGBHex;
	} catch {
		return null;
	}
}

const eyeDropperSupported = () =>
	typeof window !== "undefined" && "EyeDropper" in window;

function hexToRgb(hex: string): [number, number, number] {
	const value = hex.replace("#", "");
	const full = value.length === 3 ? [...value].map((c) => c + c).join("") : value;
	const n = Number.parseInt(full.slice(0, 6), 16) || 0;
	return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function hueOf([r, g, b]: [number, number, number]): number | null {
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const d = max - min;
	if (d < 0.04) return null;
	let h = max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
	if (h < 0) h += 6;
	return h * 60;
}

function EyedropperButton({
	onPick,
	label,
	before,
	after,
}: {
	onPick: (hex: string) => void;
	label: string;
	before?: () => void;
	after?: (picked: boolean) => void;
}) {
	const inputRef = useRef<HTMLInputElement>(null);
	return (
		<>
			<Button
				type="button"
				variant="outline"
				size="sm"
				data-eyedropper
				onClick={async () => {
					if (!eyeDropperSupported()) {
						inputRef.current?.click();
						return;
					}
					before?.();
					const hex = await pickScreenColor();
					after?.(hex !== null);
					if (hex) onPick(hex);
				}}
			>
				<EyedropperIcon />
				{label}
			</Button>
			<input
				ref={inputRef}
				type="color"
				className="sr-only"
				tabIndex={-1}
				onChange={(event) => onPick(event.target.value)}
			/>
		</>
	);
}

function EyedropperIcon() {
	return (
		<svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.6}>
			<path d="M14.5 4.5l5 5M7 13l6.5-6.5 4 4L11 17l-4.5 1.5-1 1-1-1 1-1L7 13z" />
		</svg>
	);
}

function PanelRow({ children, className }: { children: ReactNode; className?: string }) {
	return <div className={cn("flex flex-col gap-3 px-4 py-3", className)}>{children}</div>;
}

// ---------------------------------------------------------------------- HSL

function HslPanel({ params, renderField }: ColorToolPanelProps) {
	const [band, setBand] = useState<string>(HSL_BANDS[0].key);

	const pickBand = (hex: string) => {
		const hue = hueOf(hexToRgb(hex));
		if (hue === null) return;
		const centres = [0, 30, 60, 120, 180, 225, 270, 315];
		const distance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
		let best = 0;
		centres.forEach((centre, index) => {
			if (distance(hue, centre) < distance(hue, centres[best])) best = index;
		});
		setBand(HSL_BANDS[best].key);
	};

	return (
		<div data-color-panel="hsl">
			<PanelRow>
				<div className="flex items-center gap-2">
					{HSL_BANDS.map((entry) => {
						const edited = HSL_CHANNELS.some(
							(channel) => Number(params[hslParamKey(entry.key, channel.suffix)] ?? 0) !== 0,
						);
						return (
							<button
								key={entry.key}
								type="button"
								title={entry.label}
								aria-label={entry.label}
								aria-pressed={band === entry.key}
								data-hsl-band={entry.key}
								onClick={() => setBand(entry.key)}
								className={cn(
									"relative size-6 rounded-full ring-offset-background transition",
									band === entry.key && "ring-2 ring-primary ring-offset-2",
								)}
								style={{ background: entry.swatch }}
							>
								{edited && (
									<span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-foreground" />
								)}
							</button>
						);
					})}
				</div>
				<EyedropperButton label="Pick colour" onPick={pickBand} />
			</PanelRow>
			{HSL_CHANNELS.map((channel) => (
				<div key={channel.suffix} className="px-4 pb-3">
					{renderField(hslParamKey(band, channel.suffix))}
				</div>
			))}
		</div>
	);
}

// ------------------------------------------------------------------- Curves

const CHANNEL_COLOURS: Record<CurveChannel, string> = {
	luma: "#ffffff",
	red: "#ff5a5a",
	green: "#4cd964",
	blue: "#5a8dff",
};

function CurvesPanel({ params, setParams }: ColorToolPanelProps) {
	const [channel, setChannel] = useState<CurveChannel>("luma");
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const svgRef = useRef<SVGSVGElement>(null);
	const points = parseCurvePoints(params[channel]);
	const size = 220;

	const toPoint = (event: React.PointerEvent): CurvePoint => {
		const rect = svgRef.current?.getBoundingClientRect();
		if (!rect) return { x: 0, y: 0 };
		return {
			x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
			y: Math.max(0, Math.min(1, 1 - (event.clientY - rect.top) / rect.height)),
		};
	};

	const write = (next: CurvePoint[], commit: boolean) =>
		setParams({ [channel]: formatCurvePoints(next) }, { commit });

	const handlePointerDown = (event: React.PointerEvent) => {
		if (event.button !== 0) return;
		const at = toPoint(event);
		const hit = points.findIndex(
			(point) => Math.hypot(point.x - at.x, point.y - at.y) < 0.05,
		);
		(event.target as Element).setPointerCapture?.(event.pointerId);
		if (hit >= 0) {
			setDragIndex(hit);
			return;
		}
		// Click on the curve area: add a point there.
		const next = [...points, { x: at.x, y: at.y }].sort((a, b) => a.x - b.x);
		setDragIndex(next.findIndex((point) => point.x === at.x && point.y === at.y));
		write(next, false);
	};

	const handlePointerMove = (event: React.PointerEvent) => {
		if (dragIndex === null) return;
		const at = toPoint(event);
		const next = points.map((point) => ({ ...point }));
		const isEnd = dragIndex === 0 || dragIndex === next.length - 1;
		const lower = dragIndex > 0 ? next[dragIndex - 1].x + 0.01 : 0;
		const upper = dragIndex < next.length - 1 ? next[dragIndex + 1].x - 0.01 : 1;
		next[dragIndex] = {
			x: isEnd ? next[dragIndex].x : Math.max(lower, Math.min(upper, at.x)),
			y: at.y,
		};
		write(next, false);
	};

	const handlePointerUp = () => {
		if (dragIndex === null) return;
		setDragIndex(null);
		write(points, true);
	};

	const removePoint = (index: number) => {
		if (index === 0 || index === points.length - 1) return;
		write(points.filter((_, i) => i !== index), true);
	};

	const path = Array.from({ length: 65 }, (_, i) => {
		const x = i / 64;
		return `${i === 0 ? "M" : "L"}${x * size},${(1 - evaluateCurve(points, x)) * size}`;
	}).join(" ");

	const pickPoint = (hex: string) => {
		const rgb = hexToRgb(hex);
		const value =
			channel === "luma"
				? 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
				: rgb[CURVE_CHANNELS.indexOf(channel) - 1];
		if (points.some((point) => Math.abs(point.x - value) < 0.02)) return;
		write([...points, { x: value, y: evaluateCurve(points, value) }], true);
	};

	return (
		<div data-color-panel="curves">
			<PanelRow>
				<div className="flex items-center gap-1">
					{CURVE_CHANNELS.map((entry) => (
						<Button
							key={entry}
							type="button"
							size="sm"
							variant={entry === channel ? "secondary" : "ghost"}
							data-curve-channel={entry}
							onClick={() => setChannel(entry)}
						>
							<span
								className="size-2.5 rounded-full"
								style={{ background: CHANNEL_COLOURS[entry] }}
							/>
							{entry === "luma" ? "Luma" : entry[0].toUpperCase() + entry.slice(1)}
						</Button>
					))}
				</div>
				<svg
					ref={svgRef}
					viewBox={`-6 -6 ${size + 12} ${size + 12}`}
					className="aspect-square w-full touch-none select-none rounded-md bg-muted/40"
					data-curve-editor
					onPointerDown={handlePointerDown}
					onPointerMove={handlePointerMove}
					onPointerUp={handlePointerUp}
					onPointerCancel={handlePointerUp}
				>
					{[0.25, 0.5, 0.75].map((t) => (
						<g key={t} stroke="currentColor" strokeOpacity={0.12}>
							<line x1={t * size} x2={t * size} y1={0} y2={size} />
							<line y1={t * size} y2={t * size} x1={0} x2={size} />
						</g>
					))}
					<line x1={0} y1={size} x2={size} y2={0} stroke="currentColor" strokeOpacity={0.2} strokeDasharray="3 3" />
					<path d={path} fill="none" stroke={CHANNEL_COLOURS[channel]} strokeWidth={2} />
					{points.map((point, index) => (
						<circle
							key={`${index}-${point.x}`}
							cx={point.x * size}
							cy={(1 - point.y) * size}
							r={5}
							fill={index === dragIndex ? CHANNEL_COLOURS[channel] : "var(--background)"}
							stroke={CHANNEL_COLOURS[channel]}
							strokeWidth={2}
							data-curve-point={index}
							onDoubleClick={() => removePoint(index)}
							onContextMenu={(event) => {
								event.preventDefault();
								removePoint(index);
							}}
						/>
					))}
				</svg>
				<div className="flex items-center justify-between gap-2">
					<EyedropperButton label="Pick point" onPick={pickPoint} />
					<Button
						type="button"
						size="sm"
						variant="ghost"
						onClick={() => setParams({ [channel]: "0,0;1,1" }, { commit: true })}
					>
						Reset
					</Button>
				</div>
				<p className="text-muted-foreground text-xs">
					Click to add a point, drag to move it, double-click to remove it.
				</p>
			</PanelRow>
		</div>
	);
}

// ------------------------------------------------------------ Colour wheels

function ColorWheelsPanel({ params, renderField, setParams }: ColorToolPanelProps) {
	return (
		<div data-color-panel="color-wheels">
			<div className="px-4 pt-3">{renderField("intensity")}</div>
			<div className="grid grid-cols-2 gap-x-3 gap-y-4 px-4 py-3">
				{COLOR_WHEELS.map((wheel) => (
					<ColorWheel
						key={wheel.key}
						wheelKey={wheel.key}
						label={wheel.label}
						params={params}
						setParams={setParams}
					/>
				))}
			</div>
		</div>
	);
}

function ColorWheel({
	wheelKey,
	label,
	params,
	setParams,
}: {
	wheelKey: string;
	label: string;
	params: ParamValues;
	setParams: ColorToolPanelProps["setParams"];
}) {
	const discRef = useRef<HTMLDivElement>(null);
	const [dragging, setDragging] = useState(false);
	const keys = (["R", "G", "B"] as const).map((c) => wheelParamKey(wheelKey, c));
	const rgb = keys.map((key) => Number(params[key] ?? 0) / 100) as [number, number, number];
	const state = rgbToWheel(rgb);

	const write = (next: [number, number, number], commit: boolean) =>
		setParams(
			Object.fromEntries(keys.map((key, i) => [key, Math.round(next[i] * 100)])),
			{ commit },
		);

	const moveTo = (event: React.PointerEvent, commit: boolean) => {
		const rect = discRef.current?.getBoundingClientRect();
		if (!rect) return;
		let x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
		let y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
		const r = Math.hypot(x, y);
		if (r > 1) {
			x /= r;
			y /= r;
		}
		write(wheelToRgb({ x, y, luminance: state.luminance }), commit);
	};

	return (
		<div className="flex flex-col items-center gap-2" data-color-wheel={wheelKey}>
			<div className="flex w-full items-center justify-between text-xs">
				<span>{label}</span>
				<button
					type="button"
					className="text-muted-foreground hover:text-foreground"
					onClick={() => write([0, 0, 0], true)}
				>
					Reset
				</button>
			</div>
			<div
				ref={discRef}
				className="relative aspect-square w-full touch-none rounded-full"
				style={{
					background:
						"radial-gradient(circle, rgba(128,128,128,1) 0%, rgba(128,128,128,0) 70%), conic-gradient(from 90deg, #ff4040, #ff40ff, #4040ff, #40ffff, #40ff40, #ffff40, #ff4040)",
				}}
				onPointerDown={(event) => {
					(event.target as Element).setPointerCapture?.(event.pointerId);
					setDragging(true);
					moveTo(event, false);
				}}
				onPointerMove={(event) => dragging && moveTo(event, false)}
				onPointerUp={(event) => {
					if (!dragging) return;
					setDragging(false);
					moveTo(event, true);
				}}
				onDoubleClick={() => write([0, 0, 0], true)}
			>
				<span
					className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
					style={{
						left: `${50 + state.x * 50}%`,
						top: `${50 - state.y * 50}%`,
					}}
				/>
			</div>
			<input
				type="range"
				min={-100}
				max={100}
				step={1}
				aria-label={`${label} brightness`}
				value={Math.round(state.luminance * 100)}
				className="w-full"
				onChange={(event) =>
					write(wheelToRgb({ ...state, luminance: Number(event.target.value) / 100 }), false)
				}
				onPointerUp={() => write(rgb, true)}
				onKeyUp={() => write(rgb, true)}
			/>
			<div className="text-muted-foreground flex w-full justify-between font-mono text-[10px]">
				{keys.map((key, i) => (
					<span key={key}>
						{"RGB"[i]} {Math.round(rgb[i] * 100)}
					</span>
				))}
			</div>
		</div>
	);
}

// ---------------------------------------------------------------------- LUT

function LutPanel({ params, renderField, setParams }: ColorToolPanelProps) {
	const fileRef = useRef<HTMLInputElement>(null);
	const [error, setError] = useState<string | null>(null);
	const name = String(params.lutName ?? "");

	const importCube = async (file: File) => {
		try {
			const cube = parseCubeFile(await file.text());
			setParams(
				{
					lutName: cube.title ?? file.name.replace(/\.cube$/i, ""),
					lutTable: encodeLutTable(resampleCube(cube)),
				},
				{ commit: true },
			);
			setError(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Could not read that LUT.");
		}
	};

	return (
		<div data-color-panel="lut">
			<PanelRow>
				<div className="flex items-center justify-between gap-2">
					<span className="truncate text-sm" data-lut-name>
						{name || "No LUT"}
					</span>
					<div className="flex gap-1">
						<Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
							Import .cube
						</Button>
						{name && (
							<Button
								type="button"
								size="sm"
								variant="ghost"
								onClick={() => setParams({ lutName: "", lutTable: "" }, { commit: true })}
							>
								Remove
							</Button>
						)}
					</div>
				</div>
				{error && <p className="text-destructive text-xs">{error}</p>}
				<input
					ref={fileRef}
					type="file"
					accept=".cube"
					className="hidden"
					data-lut-input
					onChange={(event) => {
						const file = event.target.files?.[0];
						if (file) void importCube(file);
						event.target.value = "";
					}}
				/>
			</PanelRow>
			<div className="px-4 pb-3">{renderField("intensity")}</div>
			<label className="flex items-center justify-between px-4 pb-3 text-sm">
				Protect skin tone
				<Switch
					checked={params.protectSkin === true}
					onCheckedChange={(checked) => setParams({ protectSkin: checked }, { commit: true })}
				/>
			</label>
		</div>
	);
}

// --------------------------------------------------------------- Chroma key

function ChromaKeyPanel({
	params,
	renderField,
	setParams,
	previewEnabled,
	discardPreview,
}: ColorToolPanelProps) {
	const picked = hasKeyColor(params.keyColor);
	const colour = picked ? String(params.keyColor) : undefined;

	return (
		<div data-color-panel="chroma-key">
			<PanelRow>
				<div className="flex items-center justify-between gap-2">
					<span className="text-sm">Color picker</span>
					<div className="flex items-center gap-2">
						<span
							className={cn(
								"size-6 rounded border",
								!picked && "bg-[repeating-conic-gradient(#888_0_25%,transparent_0_50%)] bg-[length:8px_8px]",
							)}
							style={colour ? { background: colour } : undefined}
							data-chroma-swatch
							title={colour ?? "No colour picked"}
						/>
						<EyedropperButton
							label={picked ? "Re-pick" : "Pick"}
							// Show the clip un-keyed while picking, so the original backdrop is sampled.
							before={() => previewEnabled(false)}
							after={() => discardPreview()}
							onPick={(hex) => setParams({ keyColor: hex }, { commit: true })}
						/>
					</div>
				</div>
				{!picked && (
					<p className="text-muted-foreground text-xs">
						Pick the backdrop colour in the preview to start removing it.
					</p>
				)}
			</PanelRow>
			<div
				className={cn(!picked && "pointer-events-none opacity-40")}
				aria-disabled={!picked}
				data-chroma-sliders
			>
				{["intensity", "shadow", "edgeFeather", "cleanup", "spill"].map((key) => (
					<div key={key} className="px-4 pb-3">
						{renderField(key)}
					</div>
				))}
			</div>
		</div>
	);
}
