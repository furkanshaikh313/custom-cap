import { describe, expect, test } from "bun:test";
import {
	computeTrackTransitionWindows,
	getRenderRange,
	resolveTransitionModulation,
} from "@/transitions/resolve";
import { TRANSITION_DEFINITIONS } from "@/transitions/definitions";
import { findCutsOnTrack, findTargetCut } from "@/transitions/cuts";
import type { MediaTime } from "@/wasm";

const S = 120_000;
const clip = (id: string, start: number, duration: number, transitionIn?: { type: string; duration: number }) => ({
	id,
	startTime: (start * S) as MediaTime,
	duration: (duration * S) as MediaTime,
	...(transitionIn ? { transitionIn } : {}),
});

describe("transition windows", () => {
	test("centres the window on the cut and gives both clips a role", () => {
		const windows = computeTrackTransitionWindows([
			clip("a", 0, 4),
			clip("b", 4, 4, { type: "dissolve", duration: 1 * S }),
		]);
		expect(windows.get("a")).toEqual([{ type: "dissolve", role: "out", start: 3.5 * S, end: 4.5 * S }]);
		expect(windows.get("b")).toEqual([{ type: "dissolve", role: "in", start: 3.5 * S, end: 4.5 * S }]);
	});

	test("clamps to half of the shorter clip", () => {
		const windows = computeTrackTransitionWindows([
			clip("a", 0, 0.4),
			clip("b", 0.4, 4, { type: "dissolve", duration: 2 * S }),
		]);
		const [w] = windows.get("b")!;
		expect(w.end - w.start).toBe(0.4 * S);
	});

	test("ignores unknown transition types", () => {
		const windows = computeTrackTransitionWindows([
			clip("a", 0, 4),
			clip("b", 4, 4, { type: "nope", duration: S }),
		]);
		expect(windows.size).toBe(0);
	});

	test("render range extends into the overhang", () => {
		const range = getRenderRange({
			start: 4 * S,
			duration: 4 * S,
			windows: [{ type: "dissolve", role: "in", start: 3.5 * S, end: 4.5 * S }],
		});
		expect(range).toEqual({ start: 3.5 * S, end: 8 * S });
	});
});

describe("modulation", () => {
	const win = (role: "in" | "out", type = "dissolve") => [{ type, role, start: 0, end: 100 }];

	test("dissolve fades the incoming clip in", () => {
		expect(resolveTransitionModulation({ windows: win("in"), time: 25, width: 100, height: 100 })?.opacity).toBeCloseTo(0.25);
		expect(resolveTransitionModulation({ windows: win("out"), time: 25, width: 100, height: 100 })?.opacity).toBe(1);
	});

	test("no modulation outside the window", () => {
		expect(resolveTransitionModulation({ windows: win("in"), time: 150, width: 100, height: 100 })).toBeNull();
	});

	test("push moves clips a full frame", () => {
		const start = resolveTransitionModulation({ windows: win("in", "push-left"), time: 0, width: 1920, height: 1080 });
		expect(start?.translateX).toBeCloseTo(1920);
		const end = resolveTransitionModulation({ windows: win("out", "push-left"), time: 99.999, width: 1920, height: 1080 });
		expect(end?.translateX).toBeCloseTo(-1920, 0);
	});

	test("every definition produces finite values across the window", () => {
		for (const definition of TRANSITION_DEFINITIONS) {
			for (const role of ["in", "out"] as const) {
				for (const progress of [0, 0.25, 0.5, 0.75, 0.999]) {
					const m = definition.modulate({ role, progress, width: 1920, height: 1080 });
					for (const value of [m.opacity, m.translateX, m.translateY, m.scale, m.rotate]) {
						if (value !== undefined) expect(Number.isFinite(value)).toBe(true);
					}
					if (m.opacity !== undefined) {
						expect(m.opacity).toBeGreaterThanOrEqual(0);
						expect(m.opacity).toBeLessThanOrEqual(1);
					}
				}
			}
		}
	});

	test("types are unique", () => {
		const types = TRANSITION_DEFINITIONS.map((d) => d.type);
		expect(new Set(types).size).toBe(types.length);
	});
});

describe("cuts", () => {
	const track = { id: "t", elements: [clip("a", 0, 2), clip("b", 2, 3), clip("c", 6, 1)] };

	test("finds only touching clips", () => {
		expect(findCutsOnTrack(track as never).map((cut) => cut.incomingElementId)).toEqual(["b"]);
	});

	test("prefers the selected clip, else nearest to the playhead", () => {
		const tracks = { main: { ...track, type: "video" }, overlay: [] } as never;
		expect(findTargetCut({ tracks, time: 0 })?.incomingElementId).toBe("b");
		expect(findTargetCut({ tracks, time: 0, selectedElementIds: ["c"] })?.incomingElementId).toBe("b");
	});
});

describe("shader registry", () => {
	test("every shader the editor requests exists in the Rust shader table", async () => {
		const { readFileSync } = await import("node:fs");
		const { join } = await import("node:path");
		const rust = readFileSync(
			join(import.meta.dir, "../../../../../rust/crates/effects/src/pipeline.rs"),
			"utf8",
		);
		const registered = new Set([...rust.matchAll(/id: "([^"]+)"/g)].map((match) => match[1]));
		registered.add("gaussian-blur"); // registered through a constant

		const requested = new Set<string>();
		for (const definition of TRANSITION_DEFINITIONS) {
			for (const role of ["in", "out"] as const) {
				for (const progress of [0.1, 0.5, 0.9]) {
					for (const pass of definition.modulate({ role, progress, width: 1920, height: 1080 }).effectPasses ?? []) {
						requested.add(pass.shader);
					}
				}
			}
		}
		const { chromaKeyEffectDefinition } = await import("@/effects/definitions/chroma-key");
		const { adjustEffectDefinition } = await import("@/effects/definitions/adjust");
		const { filterEffectDefinitions } = await import("@/effects/definitions/filters");
		for (const definition of [chromaKeyEffectDefinition, adjustEffectDefinition, ...filterEffectDefinitions]) {
			for (const pass of definition.renderer.passes) requested.add(pass.shader);
		}

		for (const shader of requested) {
			expect(registered.has(shader)).toBe(true);
		}
	});
});

describe("transition library", () => {
	const VALID_SHAPES = new Set([...Array.from({ length: 22 }, (_, i) => i), 30]);

	test("every transition type is unique and has a name and group", () => {
		const types = TRANSITION_DEFINITIONS.map((definition) => definition.type);
		expect(new Set(types).size).toBe(types.length);
		for (const definition of TRANSITION_DEFINITIONS) {
			expect(definition.name.length).toBeGreaterThan(0);
			expect(definition.group.length).toBeGreaterThan(0);
		}
	});

	test("shape transitions only use shapes the shader implements, at every progress", () => {
		for (const definition of TRANSITION_DEFINITIONS) {
			for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
				const modulation = definition.modulate({ role: "in", progress, width: 1920, height: 1080 });
				for (const pass of modulation.effectPasses ?? []) {
					if (pass.shader !== "transition-shape") continue;
					expect(VALID_SHAPES.has(pass.uniforms.u_shape as number)).toBe(true);
					const t = pass.uniforms.u_progress as number;
					expect(t).toBeGreaterThanOrEqual(0);
					expect(t).toBeLessThanOrEqual(1);
				}
			}
		}
	});
});
