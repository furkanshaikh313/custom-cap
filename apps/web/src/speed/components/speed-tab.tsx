import { useRef, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { NumberField } from "@/components/ui/number-field";
import { Switch } from "@/components/ui/switch";
import { HugeiconsIcon } from "@hugeicons/react";
import { DashboardSpeed02Icon } from "@hugeicons/core-free-icons";
import {
	buildConstantRetime,
	getCurveAverageRate,
	getCurveDurationForSourceSpan,
	getSourceSpanAtClipTime,
	getVisibleSourceSpan,
	normalizeCurvePoints,
	SPEED_CURVE_PRESETS,
	type SpeedCurvePoint,
} from "@/retime";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/utils/ui";
import { TICKS_PER_SECOND } from "@/wasm";
import { SpeedCurveEditor, SpeedCurveThumbnail } from "./speed-curve-editor";
import {
	DEFAULT_RETIME_RATE,
	MIN_RETIME_RATE,
	MAX_RETIME_RATE,
	clampRetimeRate,
	canMaintainPitch,
} from "@/retime/rate";
import type { AudioElement, VideoElement } from "@/timeline";
import {
	Section,
	SectionContent,
	SectionField,
	SectionFields,
	SectionHeader,
	SectionTitle,
} from "@/components/section";
import { usePropertyDraft } from "@/components/editor/panels/properties/hooks/use-property-draft";
import {
	formatNumberForDisplay,
	getFractionDigitsForStep,
	snapToStep,
} from "@/utils/math";

const SPEED_STEP = 0.01;
const SPEED_FRACTION_DIGITS = getFractionDigitsForStep({ step: SPEED_STEP });

function rateToDisplay({ rate }: { rate: number }): string {
	return formatNumberForDisplay({
		value: rate,
		fractionDigits: SPEED_FRACTION_DIGITS,
	});
}

function parseSpeedInput({ input }: { input: string }): number | null {
	const parsed = parseFloat(input);
	if (Number.isNaN(parsed)) return null;
	return clampRetimeRate({
		rate: snapToStep({ value: parsed, step: SPEED_STEP }),
	});
}

function buildRetime({
	rate,
	maintainPitch,
}: {
	rate: number;
	maintainPitch: boolean;
}) {
	if (rate === DEFAULT_RETIME_RATE && !maintainPitch) return undefined;
	return buildConstantRetime({ rate, maintainPitch });
}

export function SpeedTab({
	element,
	trackId,
}: {
	element: AudioElement | VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const rate = clampRetimeRate({
		rate: element.retime?.rate ?? DEFAULT_RETIME_RATE,
	});
	const isPitchPreserveAvailable = canMaintainPitch({ rate });
	const maintainPitch = element.retime?.maintainPitch ?? false;
	const pendingRateRef = useRef(rate);

	const commitRetime = ({
		rate: nextRate,
		maintainPitch: nextMaintainPitch,
	}: {
		rate: number;
		maintainPitch: boolean;
	}) => {
		editor.timeline.updateElementRetime({
			trackId,
			elementId: element.id,
			retime: buildRetime({ rate: nextRate, maintainPitch: nextMaintainPitch }),
		});
	};

	const speedDraft = usePropertyDraft({
		displayValue: rateToDisplay({ rate }),
		parse: (input) => parseSpeedInput({ input }),
		onPreview: (nextRate) => {
			pendingRateRef.current = nextRate;
			editor.timeline.previewElements({
				updates: [
					{
						trackId,
						elementId: element.id,
						updates: {
							retime: buildRetime({ rate: nextRate, maintainPitch }),
						},
					},
				],
			});
		},
		onCommit: () => {
			commitRetime({ rate: pendingRateRef.current, maintainPitch });
		},
	});

	const hasCurve = !!element.retime?.curve;
	const [mode, setMode] = useState<"normal" | "curve">(hasCurve ? "curve" : "normal");

	return (
		<Section collapsible sectionKey={`${element.id}:speed`}>
			<SectionHeader>
				<SectionTitle>Speed</SectionTitle>
			</SectionHeader>
			<SectionContent>
				<SectionFields>
					<ToggleGroup
						type="single"
						variant="outline"
						className="w-full"
						value={mode}
						onValueChange={(value) => {
							if (value === "normal" || value === "curve") setMode(value);
						}}
					>
						<ToggleGroupItem value="normal" className="flex-1" data-speed-mode="normal">
							Normal
						</ToggleGroupItem>
						<ToggleGroupItem value="curve" className="flex-1" data-speed-mode="curve">
							Curve
						</ToggleGroupItem>
					</ToggleGroup>
					{mode === "curve" ? (
						<SpeedCurveSection element={element} trackId={trackId} />
					) : (
					<>
					{hasCurve && (
						<p className="text-muted-foreground text-xs">
							This clip uses a speed curve. Changing the speed here replaces it.
						</p>
					)}
					<SectionField label="Speed">
						<NumberField
							icon={<HugeiconsIcon icon={DashboardSpeed02Icon} />}
							value={speedDraft.displayValue}
							suffix="x"
							scrubRanges={[
								{ from: 0.01, to: 1, pixelsPerUnit: 160 },
								{ from: 1, to: 5, pixelsPerUnit: 48 },
							]}
							scrubClamp={{ min: MIN_RETIME_RATE, max: MAX_RETIME_RATE }}
							onFocus={() => {
								pendingRateRef.current = rate;
								speedDraft.onFocus();
							}}
							onChange={speedDraft.onChange}
							onBlur={speedDraft.onBlur}
							onScrub={speedDraft.scrubTo}
							onScrubEnd={speedDraft.commitScrub}
							onReset={() =>
								commitRetime({ rate: DEFAULT_RETIME_RATE, maintainPitch })
							}
							isDefault={rate === DEFAULT_RETIME_RATE}
						/>
					</SectionField>
					<div className="flex items-center justify-between">
						<span className="text-sm">Change pitch</span>
						<Switch
							checked={!maintainPitch}
							disabled={!isPitchPreserveAvailable}
							onCheckedChange={(checked) =>
								commitRetime({ rate, maintainPitch: !checked })
							}
						/>
					</div>
					</>
					)}
				</SectionFields>
			</SectionContent>
		</Section>
	);
}

function SpeedCurveSection({
	element,
	trackId,
}: {
	element: AudioElement | VideoElement;
	trackId: string;
}) {
	const editor = useEditor();
	const curve = element.retime?.curve;
	const sourceSpan = getVisibleSourceSpan({
		duration: element.duration,
		trimStart: element.trimStart,
		trimEnd: element.trimEnd,
		sourceDuration: element.sourceDuration,
		retime: element.retime,
	});
	const playheadX = useEditor((current) => {
		const clipTime = current.playback.getCurrentTime() - element.startTime;
		if (!curve || clipTime < 0 || clipTime > element.duration || sourceSpan <= 0) {
			return undefined;
		}
		const x = getSourceSpanAtClipTime({ clipTime, retime: element.retime }) / sourceSpan;
		return Math.round(Math.min(1, Math.max(0, x)) * 500) / 500;
	});

	const buildCurveRetime = (points: SpeedCurvePoint[], preset?: string) => {
		const normalized = normalizeCurvePoints(points);
		return {
			rate: getCurveAverageRate(normalized),
			maintainPitch: false,
			curve: { points: normalized, sourceSpan, ...(preset ? { preset } : {}) },
		};
	};

	const previewPoints = (points: SpeedCurvePoint[]) => {
		const retime = buildCurveRetime(points);
		editor.timeline.previewElements({
			updates: [
				{
					trackId,
					elementId: element.id,
					updates: {
						retime,
						duration: Math.round(
							getCurveDurationForSourceSpan(retime.curve, sourceSpan),
						) as typeof element.duration,
					},
				},
			],
		});
	};

	const commitPoints = (points: SpeedCurvePoint[] | null, preset?: string) => {
		if (editor.timeline.isPreviewActive()) editor.timeline.discardPreview();
		editor.timeline.updateElementRetime({
			trackId,
			elementId: element.id,
			retime: points ? buildCurveRetime(points, preset) : undefined,
		});
	};

	const activePreset = curve ? (curve.preset ?? "custom") : "none";
	const originalSeconds = sourceSpan / TICKS_PER_SECOND;
	const currentSeconds = element.duration / TICKS_PER_SECOND;

	return (
		<div className="flex flex-col gap-3" data-speed-curve-section>
			<div className="grid grid-cols-3 gap-1.5">
				<CurvePresetButton
					label="None"
					active={activePreset === "none"}
					onClick={() => commitPoints(null)}
				/>
				{SPEED_CURVE_PRESETS.map((preset) => (
					<CurvePresetButton
						key={preset.id}
						label={preset.name}
						points={preset.points}
						active={activePreset === preset.id}
						onClick={() => commitPoints(preset.points, preset.id)}
					/>
				))}
				<CurvePresetButton
					label="Custom"
					active={activePreset === "custom"}
					onClick={() =>
						commitPoints(
							curve?.points ?? [
								{ x: 0, rate: 1 },
								{ x: 0.25, rate: 1 },
								{ x: 0.5, rate: 1 },
								{ x: 0.75, rate: 1 },
								{ x: 1, rate: 1 },
							],
						)
					}
				/>
			</div>
			{curve && (
				<>
					<SpeedCurveEditor
						points={curve.points}
						playheadX={playheadX}
						onChange={previewPoints}
						onCommit={(points) => commitPoints(points)}
					/>
					<div className="text-muted-foreground flex justify-between text-xs" data-speed-curve-duration>
						<span>Duration {originalSeconds.toFixed(1)}s → {currentSeconds.toFixed(1)}s</span>
						<span>Avg {element.retime?.rate.toFixed(2)}x</span>
					</div>
				</>
			)}
		</div>
	);
}

function CurvePresetButton({
	label,
	points,
	active,
	onClick,
}: {
	label: string;
	points?: SpeedCurvePoint[];
	active: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			data-speed-curve-preset={label}
			className={cn(
				"hover:bg-accent flex flex-col items-center gap-0.5 rounded-md border p-1 text-[11px]",
				active && "border-primary bg-accent",
			)}
		>
			{points ? (
				<SpeedCurveThumbnail points={points} />
			) : (
				<span className="text-muted-foreground flex h-8 items-center text-base">{label === "None" ? "⊘" : "✎"}</span>
			)}
			<span className="truncate">{label}</span>
		</button>
	);
}
